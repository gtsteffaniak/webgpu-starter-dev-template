// WebGPU adapter reporting shared by the HUD, the software-adapter banner and gameLab.
// Reporting only; nothing here changes how the renderer picks its adapter.

export interface GpuAdapterReport {
  available: boolean
  vendor: string
  architecture: string
  device: string
  description: string
  isFallbackAdapter: boolean
  software: boolean
  realGpu: boolean
  reasons: string[]
}

const SOFTWARE_PATTERN =
  /swiftshader|llvmpipe|softpipe|lavapipe|software|microsoft basic render|basic render driver/i

export function classifyAdapter(
  info: Partial<GPUAdapterInfo> | null | undefined,
  legacyFallback?: boolean,
): GpuAdapterReport {
  if (!info) {
    return {
      available: false,
      vendor: '',
      architecture: '',
      device: '',
      description: '',
      isFallbackAdapter: false,
      software: true,
      realGpu: false,
      reasons: ['no WebGPU adapter'],
    }
  }
  const report: GpuAdapterReport = {
    available: true,
    vendor: info.vendor ?? '',
    architecture: info.architecture ?? '',
    device: info.device ?? '',
    description: info.description ?? '',
    isFallbackAdapter: info.isFallbackAdapter === true || legacyFallback === true,
    software: false,
    realGpu: true,
    reasons: [],
  }
  if (report.isFallbackAdapter) report.reasons.push('isFallbackAdapter')
  for (const key of ['vendor', 'architecture', 'device', 'description'] as const) {
    if (SOFTWARE_PATTERN.test(report[key])) report.reasons.push(`${key}="${report[key]}"`)
  }
  report.software = report.reasons.length > 0
  report.realGpu = !report.software
  return report
}

/** Reads the adapter behind the renderer's device (device.adapterInfo), falling back to requestAdapter. */
export async function detectGpuAdapter(device?: GPUDevice): Promise<GpuAdapterReport> {
  try {
    const fromDevice = (device as (GPUDevice & { adapterInfo?: GPUAdapterInfo }) | undefined)
      ?.adapterInfo
    if (fromDevice) return classifyAdapter(fromDevice)
    if (typeof navigator === 'undefined' || !navigator.gpu) return classifyAdapter(null)
    const adapter = await navigator.gpu.requestAdapter()
    if (!adapter) return classifyAdapter(null)
    const legacy = (adapter as GPUAdapter & { isFallbackAdapter?: boolean }).isFallbackAdapter
    return classifyAdapter(adapter.info, legacy)
  } catch {
    return classifyAdapter(null)
  }
}

export function describeGpuAdapter(report: GpuAdapterReport): string {
  if (!report.available) return 'no adapter'
  const name = [report.vendor, report.architecture, report.description].filter(Boolean).join(' ')
  return name || 'unknown adapter'
}

/** Dev-only, dismissible warning shown when the page runs on a software/fallback adapter. */
export function showSoftwareGpuBanner(report: GpuAdapterReport) {
  if (document.getElementById('gpu-warning')) return
  const banner = document.createElement('div')
  banner.id = 'gpu-warning'
  banner.setAttribute('role', 'status')
  banner.style.cssText =
    'position:fixed;top:0;left:0;right:0;z-index:9999;display:flex;gap:12px;align-items:center;' +
    'justify-content:center;padding:8px 14px;background:#7a4b00ee;color:#fff;font:14px system-ui'
  const text = document.createElement('span')
  text.textContent =
    `Software WebGPU adapter (${describeGpuAdapter(report)}). Fine for tests and machines without a GPU, ` +
    'but visual quality and FPS judgements need a real-GPU browser (gpu mode).'
  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = 'Dismiss'
  close.setAttribute('aria-label', 'Dismiss software GPU warning')
  close.style.cssText =
    'background:#fff2;color:#fff;border:1px solid #fff8;border-radius:6px;padding:2px 10px;cursor:pointer'
  close.addEventListener('click', () => banner.remove())
  banner.append(text, close)
  document.body.append(banner)
}
