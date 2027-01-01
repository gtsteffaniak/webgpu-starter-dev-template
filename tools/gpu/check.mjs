// gpu:check - report which WebGPU adapter a browser uses.
//
//   npm run gpu:check                      attach to the CDP browser (GPU_CDP_URL / CDP_ENDPOINT, default http://127.0.0.1:9222)
//   npm run gpu:check -- --launch          launch this machine's Chrome instead (headless when SOFTWARE_GPU=1)
//   npm run gpu:check -- --require         strict: exit 1 on a software/fallback adapter (same as REQUIRE_GPU=1)
//   npm run gpu:check -- --url <url>       page to open (default: GPU_DEV_URL / DEV_URL / http://127.0.0.1:5173)
//   npm run gpu:check -- --json            print the JSON report only
//
// Exit codes: 0 = checked (software adapters print a WARNING), 1 = strict mode and software adapter,
// 2 = could not reach or check the browser.
import { chromium } from '@playwright/test'
import settings from '../../tests/e2e/software.json' with { type: 'json' }
import { browserDevUrl, cdpHelp, cdpUrl, connectCdp, probeCdp, resolveCdpUrl } from './cdp.mjs'

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const value = (name) => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}
const strict = flag('--require') || process.env.REQUIRE_GPU === '1'
const softwareTestMode = process.env.SOFTWARE_GPU === '1'
const launch = flag('--launch')
const jsonOnly = flag('--json')
const log = (...a) => {
  if (!jsonOnly) console.log(...a)
}

const SOFTWARE_PATTERN =
  /swiftshader|llvmpipe|softpipe|lavapipe|software|microsoft basic render|basic render driver/i

function classify(info, legacyFallback) {
  if (!info)
    return { available: false, software: true, realGpu: false, reasons: ['no WebGPU adapter'] }
  const reasons = []
  const isFallbackAdapter = info.isFallbackAdapter === true || legacyFallback === true
  if (isFallbackAdapter) reasons.push('isFallbackAdapter')
  for (const key of ['vendor', 'architecture', 'device', 'description']) {
    if (SOFTWARE_PATTERN.test(info[key] ?? '')) reasons.push(`${key}="${info[key]}"`)
  }
  return {
    available: true,
    vendor: info.vendor ?? '',
    architecture: info.architecture ?? '',
    device: info.device ?? '',
    description: info.description ?? '',
    isFallbackAdapter,
    software: reasons.length > 0,
    realGpu: reasons.length === 0,
    reasons,
  }
}

async function readAdapter(page) {
  return page.evaluate(async () => {
    if (!navigator.gpu) return { info: null, legacy: false, error: 'navigator.gpu is unavailable' }
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) return { info: null, legacy: false, error: 'requestAdapter returned null' }
    const i = adapter.info ?? {}
    return {
      info: {
        vendor: i.vendor ?? '',
        architecture: i.architecture ?? '',
        device: i.device ?? '',
        description: i.description ?? '',
        isFallbackAdapter: i.isFallbackAdapter,
      },
      legacy: adapter.isFallbackAdapter === true,
    }
  })
}

let browser
let page
let launched = false
let target
let exitCode = 0
try {
  if (launch) {
    target = 'launched browser'
    browser = await chromium.launch({
      executablePath: process.env.CHROME || chromium.executablePath(),
      headless: softwareTestMode,
      args: softwareTestMode ? settings.browser.launchOptions.args : [],
    })
    launched = true
    page = await browser.newPage()
  } else {
    const endpoint = await resolveCdpUrl(cdpUrl())
    target = `CDP ${endpoint}`
    const probe = await probeCdp(endpoint)
    if (!probe.ok) {
      console.error(cdpHelp(endpoint, probe.error))
      process.exit(2)
    }
    log(`Attached to ${probe.info.Browser} at ${endpoint}`)
    browser = await connectCdp(endpoint)
    const context = browser.contexts()[0] ?? (await browser.newContext())
    page = await context.newPage()
  }

  const wanted = value('--url') || browserDevUrl()
  let pageUrl = 'about:blank (secure context fallback)'
  try {
    const res = await page.goto(wanted, { waitUntil: 'domcontentloaded', timeout: 15000 })
    if (res?.ok()) pageUrl = wanted
  } catch {
    // The dev server may not be running or reachable from this browser; localhost is still secure.
  }
  if (pageUrl !== wanted) await page.goto('http://localhost:1/').catch(() => {})

  const raw = await readAdapter(page)
  const adapter = classify(raw.info, raw.legacy)
  let appReport = null
  if (pageUrl === wanted) {
    appReport = await page
      .waitForFunction(() => window.gameLab?.inspect().gpu ?? null, null, { timeout: 20000 })
      .then((h) => h.jsonValue())
      .catch(() => null)
  }
  await page.close().catch(() => {})

  const report = { target, page: pageUrl, adapter, appGpu: appReport, strict, softwareTestMode }
  if (jsonOnly) console.log(JSON.stringify(report, null, 2))
  else {
    console.log(`gpu:check target: ${target}`)
    console.log(`page: ${pageUrl}`)
    console.log('adapter:', JSON.stringify(adapter))
    if (appReport) console.log('gameLab.inspect().gpu:', JSON.stringify(appReport))
    if (raw.error) console.log('note:', raw.error)
  }

  if (adapter.realGpu) {
    log('PASS: real GPU adapter. Visual quality and FPS judgements are valid on this browser.')
  } else if (strict && !softwareTestMode) {
    console.error(
      'FAIL: software/fallback WebGPU adapter in strict mode (--require / REQUIRE_GPU=1). ' +
        'Attach a real-GPU browser, or drop strict mode to continue with a warning.',
    )
    exitCode = 1
  } else if (strict && softwareTestMode) {
    log(
      'WARNING: software/fallback adapter, allowed because SOFTWARE_GPU=1 (software test mode). ' +
        'Do not judge visual quality or FPS from this browser.',
    )
  } else {
    log(
      'WARNING: software/fallback WebGPU adapter. Fine for tests and machines without a GPU; ' +
        'state that any visual-quality or FPS judgement was made on software rendering. ' +
        'Use --require or REQUIRE_GPU=1 to make this a failure.',
    )
  }
} catch (e) {
  console.error('gpu:check could not check the browser:', e.message)
  exitCode = 2
} finally {
  // Never close a user's attached browser; only close one this script launched.
  if (launched) await browser?.close().catch(() => {})
}
process.exit(exitCode)
