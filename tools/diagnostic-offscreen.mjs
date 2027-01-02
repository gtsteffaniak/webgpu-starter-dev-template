import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Test-only plugin: keeps production assets and bundling, but presents through the
// existing offscreen canvas because headless SwiftShader has no WebGPU swap chain.
export function diagnosticOffscreen() {
  let replaced = false
  return {
    name: 'test-diagnostic-offscreen',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/main.ts')) return null
      const original = "import.meta.env.DEV && location.search.includes('offscreen')"
      if (!code.includes(original)) throw Error('Offscreen diagnostic condition not found')
      replaced = true
      return { code: code.replace(original, "location.search.includes('offscreen')"), map: null }
    },
    buildEnd(error) {
      if (!error && !replaced)
        throw Error('Offscreen diagnostic plugin did not transform src/main.ts')
    },
  }
}

// Run in a separate process because Vite dev servers set NODE_ENV=development.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { build } = await import('vite')
  const outDir = process.argv[2]
  if (!outDir) throw Error('Usage: node tools/diagnostic-offscreen.mjs <outDir>')
  await build({
    mode: 'production',
    logLevel: 'error',
    plugins: process.env.SOFTWARE_GPU === '1' ? [diagnosticOffscreen()] : [],
    build: { outDir: resolve(outDir), emptyOutDir: true },
  })
}
