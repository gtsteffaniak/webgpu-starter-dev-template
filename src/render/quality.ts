export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra'

export interface QualitySettings {
  level: QualityLevel
  shadows: boolean
  shadowMapSize: number
  csm: boolean
  bloom: boolean
  ao: boolean
  ssr: boolean
  antialias: 'none' | 'fxaa' | 'traa'
  pixelRatio: number
}

export const QUALITY_PRESETS: Record<QualityLevel, QualitySettings> = {
  low: {
    level: 'low',
    shadows: false,
    shadowMapSize: 512,
    csm: false,
    bloom: false,
    ao: false,
    ssr: false,
    antialias: 'none',
    pixelRatio: 1,
  },
  medium: {
    level: 'medium',
    shadows: true,
    shadowMapSize: 1024,
    csm: false,
    bloom: true,
    ao: false,
    ssr: false,
    antialias: 'fxaa',
    pixelRatio: 1.25,
  },
  high: {
    level: 'high',
    shadows: true,
    shadowMapSize: 2048,
    csm: false,
    bloom: true,
    ao: true,
    ssr: false,
    antialias: 'fxaa',
    pixelRatio: 1.5,
  },
  ultra: {
    level: 'ultra',
    shadows: true,
    shadowMapSize: 2048,
    csm: true,
    bloom: true,
    ao: true,
    ssr: true,
    antialias: 'traa',
    pixelRatio: 2,
  },
}

export function isQualityLevel(value: unknown): value is QualityLevel {
  return typeof value === 'string' && value in QUALITY_PRESETS
}

/** `?quality=low|medium|high|ultra`; defaults to medium. */
export function qualityFromSearch(search: string): QualityLevel {
  const value = new URLSearchParams(search).get('quality')
  return isQualityLevel(value) ? value : 'medium'
}
