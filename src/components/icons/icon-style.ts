import type { IconGlyph } from './create-icon'

/**
 * Which drawing each icon uses, following the theme preset. FoxReach and Plum
 * use the default drawings (nothing loads). Ocean, Forest and Mono load their
 * own shapes from ./styles/<style>.ts, a separate chunk fetched only once a
 * workspace picks that theme, so the default bundle does not grow.
 *
 * Icons read this through useSyncExternalStore (create-icon.ts). Server
 * components cannot subscribe, so the few icons rendered there keep the
 * default drawings; every client component follows the theme.
 */
export type IconStyle = 'round' | 'ocean' | 'forest' | 'mono'

type Glyphs = Readonly<Record<string, IconGlyph>>

const STYLE_OF_PRESET: Record<string, IconStyle> = { ocean: 'ocean', forest: 'forest', mono: 'mono' }

let current: Glyphs | null = null
let wanted: IconStyle = 'round'
const listeners = new Set<() => void>()

function load(style: Exclude<IconStyle, 'round'>): Promise<{ default: Glyphs }> {
  // Static strings so the bundler emits one chunk per theme.
  if (style === 'ocean') return import( './styles/ocean')
  if (style === 'forest') return import( './styles/forest')
  return import( './styles/mono')
}

export function iconStyleOfPreset(preset: string | null | undefined): IconStyle {
  return (preset && STYLE_OF_PRESET[preset]) || 'round'
}

/** Called by ThemeContext whenever the preset is applied. */
export function setIconStyle(style: IconStyle): void {
  if (style === wanted) return
  wanted = style
  if (style === 'round') {
    current = null
    listeners.forEach((l) => l())
    return
  }
  load(style)
    .then((m) => {
      if (wanted !== style) return
      current = m.default
      listeners.forEach((l) => l())
    })
    .catch(() => {
      // A failed chunk keeps the default drawings; nothing else depends on it.
    })
}

export function subscribeIconStyle(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const iconStyleSnapshot = (): Glyphs | null => current
export const iconStyleServerSnapshot = (): Glyphs | null => null
