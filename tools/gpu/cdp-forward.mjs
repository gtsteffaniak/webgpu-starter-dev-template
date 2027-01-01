// Exposes a localhost-only Chrome CDP port to Docker containers without exposing it to the network.
//
// Chrome binds --remote-debugging-port to 127.0.0.1 and rejects requests whose Host header is not
// localhost/127.0.0.1. Containers reach the host as host.docker.internal, which is neither.
// This forwarder listens on the Docker bridge gateway (default) and rewrites Host to localhost.
//
//   npm run gpu:cdp-forward
//   GPU_FORWARD_LISTEN=172.17.0.1 GPU_FORWARD_PORT=9223 GPU_CDP_URL=http://127.0.0.1:9222 npm run gpu:cdp-forward

import { execSync } from 'node:child_process'
import net from 'node:net'

function dockerBridgeIp() {
  try {
    const out = execSync('docker network inspect bridge -f "{{(index .IPAM.Config 0).Gateway}}"', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    if (net.isIP(out)) return out
  } catch {}
  return '172.17.0.1'
}

const listenHost = process.env.GPU_FORWARD_LISTEN || dockerBridgeIp()
const listenPort = Number(process.env.GPU_FORWARD_PORT) || 9223
const target = new URL(process.env.GPU_CDP_URL || 'http://127.0.0.1:9222')
const targetHost = target.hostname
const targetPort = Number(target.port) || 9222

if (listenHost === '0.0.0.0' || listenHost === '::') {
  console.error('Refusing to listen on all interfaces: CDP gives full control of the browser.')
  process.exit(2)
}

function rewriteHost(buffer) {
  const text = buffer.toString('latin1')
  const end = text.indexOf('\r\n\r\n')
  if (end < 0) return null
  const head = text.slice(0, end).replace(/\r\nHost:[^\r\n]*/i, `\r\nHost: localhost:${targetPort}`)
  return {
    head: text.slice(0, end),
    bytes: Buffer.concat([Buffer.from(head, 'latin1'), buffer.subarray(end)]),
  }
}

function decodeChunked(body) {
  const parts = []
  let offset = 0
  while (offset < body.length) {
    const lineEnd = body.indexOf('\r\n', offset, 'latin1')
    if (lineEnd < 0) return null
    const size = Number.parseInt(
      body.subarray(offset, lineEnd).toString('latin1').split(';')[0],
      16,
    )
    if (size === 0) return Buffer.concat(parts)
    parts.push(body.subarray(lineEnd + 2, lineEnd + 2 + size))
    offset = lineEnd + 2 + size + 2
  }
  return null
}

/**
 * Chrome puts the request Host into webSocketDebuggerUrl (e.g. ws://localhost:9222/...), which a
 * container cannot reach. Rewrite those URLs to the authority the client used and fix framing.
 */
function rewriteResponse(buffer, clientAuthority) {
  const text = buffer.toString('latin1')
  const end = text.indexOf('\r\n\r\n')
  if (end < 0) return null
  let head = text.slice(0, end)
  let body = buffer.subarray(end + 4)
  if (/^HTTP\/1\.1 101/i.test(head)) return { bytes: buffer, done: true, upgraded: true }
  const chunked = /transfer-encoding:\s*chunked/i.test(head)
  const lengthMatch = head.match(/content-length:\s*(\d+)/i)
  if (chunked) {
    const decoded = decodeChunked(body)
    if (!decoded) return null
    body = decoded
  } else if (lengthMatch) {
    if (body.length < Number(lengthMatch[1])) return null
  } else if (/content-length|transfer-encoding/i.test(head) === false && body.length === 0) {
    // No body.
  }
  let out = body
  if (clientAuthority && /application\/json/i.test(head)) {
    const rewritten = body
      .toString('utf8')
      .replace(/(\bwss?:\/\/)([^/"]+)(\/devtools\/)/g, `$1${clientAuthority}$3`)
    out = Buffer.from(rewritten, 'utf8')
  }
  head = head
    .replace(/transfer-encoding:\s*chunked\r\n/i, '')
    .replace(/content-length:\s*\d+/i, `Content-Length: ${out.length}`)
  if (!/content-length:/i.test(head)) head += `\r\nContent-Length: ${out.length}`
  return { bytes: Buffer.concat([Buffer.from(`${head}\r\n\r\n`, 'latin1'), out]), done: true }
}

const server = net.createServer((client) => {
  const upstream = net.connect(targetPort, targetHost)
  let pending = Buffer.alloc(0)
  let ready = false
  let clientAuthority = null
  let response = Buffer.alloc(0)
  let responseDone = false
  client.on('data', (chunk) => {
    if (ready) return upstream.write(chunk)
    pending = Buffer.concat([pending, chunk])
    const rewritten = rewriteHost(pending)
    if (!rewritten) return
    ready = true
    clientAuthority = rewritten.head.match(/\r\nHost:[ \t]*([^\r\n]+)/i)?.[1]?.trim() ?? null
    upstream.write(rewritten.bytes)
  })
  upstream.on('data', (chunk) => {
    if (responseDone) return client.write(chunk)
    response = Buffer.concat([response, chunk])
    const result = rewriteResponse(response, clientAuthority)
    if (!result) return
    responseDone = true
    client.write(result.bytes)
  })
  const close = () => {
    client.destroy()
    upstream.destroy()
  }
  client.on('error', close)
  upstream.on('error', close)
  client.on('close', close)
  upstream.on('close', close)
})

server.listen(listenPort, listenHost, () => {
  console.log(
    `CDP forwarder listening on ${listenHost}:${listenPort} -> ${targetHost}:${targetPort} (Host rewritten to localhost).\n` +
      `From a container use GPU_CDP_URL=http://host.docker.internal:${listenPort}`,
  )
})
