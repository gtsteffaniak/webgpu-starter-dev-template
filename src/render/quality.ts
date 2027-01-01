export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra'
export type AoMode = 'none' | 'ssao' | 'gtvbao'

export interface QualitySettings {
  level: QualityLevel
  shadows: boolean
  shadowMapSize: number
  csm: boolean
  bloom: boolean
  ao: boolean
  aoMode: AoMode
  ssr: boolean
  gi: boolean
  antialias: 'none' | 'fxaa' | 'taau'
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
    aoMode: 'none',
    ssr: false,
    gi: false,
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
    aoMode: 'none',
    ssr: false,
    gi: false,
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
    aoMode: 'gtvbao',
    ssr: false,
    gi: false,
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
    aoMode: 'gtvbao',
    ssr: true,
    gi: true,
    antialias: 'taau',
    pixelRatio: 2,
  },
}

export function isQualityLevel(value: unknown): value is QualityLevel {
  return typeof value === 'string' && value in QUALITY_PRESETS
}

export function isAoMode(value: unknown): value is AoMode {
  return value === 'none' || value === 'ssao' || value === 'gtvbao'
}

/** `?quality=low|medium|high|ultra`; defaults to medium. */
export function qualityFromSearch(search: string): QualityLevel {
  const value = new URLSearchParams(search).get('quality')
  return isQualityLevel(value) ? value : 'medium'
}

/** `?ao=none|ssao|gtvbao`; returns undefined to use the quality preset default. */
export function aoModeFromSearch(search: string): AoMode | undefined {
  const value = new URLSearchParams(search).get('ao')
  return isAoMode(value) ? value : undefined
}
