import {
  createElement,
  forwardRef,
  useId,
  type ForwardRefExoticComponent,
  type ReactNode,
  type RefAttributes,
  type SVGProps,
} from 'react'
import * as ReactNS from 'react'
import { iconStyleServerSnapshot, iconStyleSnapshot, subscribeIconStyle } from './icon-style'

/**
 * FoxReach icon set. The drawings are ours (scripts/icons, spec in
 * memory/design-system/icons.md); this file turns one drawing into a component
 * with the same props lucide-react took, so call sites did not change.
 *
 * Line weight: without a `strokeWidth` prop the stroke is 1.45 px on screen at
 * every size (non-scaling stroke), so a 14 px chip icon and a 24 px tile icon
 * read the same weight. Passing `strokeWidth` opts back into a stroke measured
 * in the 24-unit grid, which is what lucide did.
 *
 * Plain .ts with createElement (no JSX) so the node test runner can load the
 * nav modules that import icons.
 */
export type IconGlyph =
  | readonly string[]
  | {
      readonly p: readonly string[]
      readonly b: readonly string[]
      readonly cut?: readonly number[]
      readonly cutLine?: readonly number[]
    }
  | SolidGlyph

/** A solid icon: filled shapes with lines or shapes cut out of the fill. */
export interface SolidGlyph {
  /** Filled and stroked, so the outer edge matches the outline icon. */
  readonly f: readonly string[]
  /** Lines cut out of the fill, at the outline stroke weight. */
  readonly k?: readonly string[]
  /** Shapes cut out of the fill. */
  readonly kf?: readonly string[]
  /** Lines kept as plain strokes. */
  readonly l?: readonly string[]
  /** Width factor for the k cut-outs, e.g. the gap around an 'off' slash. */
  readonly kw?: number
}

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'ref'> {
  size?: number | string
  strokeWidth?: number | string
  absoluteStrokeWidth?: boolean
  color?: string
}

export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>> & { iconName?: string; glyph?: IconGlyph }

const SCREEN_STROKE = 1.45

function strokeOf(size: number | string, strokeWidth: number | string | undefined, absolute: boolean | undefined) {
  if (strokeWidth == null) return { width: SCREEN_STROKE, effect: 'non-scaling-stroke' }
  const w = Number(strokeWidth)
  return { width: absolute ? (w * 24) / Number(size) : w, effect: undefined }
}

const paths = (d: readonly string[], effect: string | undefined): ReactNode[] =>
  d.map((path, i) => createElement('path', { key: i, d: path, vectorEffect: effect }))

// The theme's drawing for this icon (icon-style.ts). The react-server build has no
// useSyncExternalStore, so in server components this is a constant null and the
// icon keeps its default drawing; the choice is made once per environment, so
// hook order never changes between renders.
const useSyncStore = (ReactNS as unknown as Record<string, unknown>)['useSyncExternalStore'] as
  | typeof ReactNS.useSyncExternalStore
  | undefined
const useIconStyle = useSyncStore
  ? () => useSyncStore(subscribeIconStyle, iconStyleSnapshot, iconStyleServerSnapshot)
  : () => null

/**
 * True in the react-server build (server components). Icons drawn there cannot follow the theme's drawing on
 * their own; callers that want them to (ToolIcon) mark them with data-ssr-icon and IconStyleSync redraws them.
 */
export const IN_SERVER_COMPONENT = !useSyncStore

export const isSolid = (g: IconGlyph): g is SolidGlyph => !Array.isArray(g) && 'f' in g
export const isMasked = (g: IconGlyph) =>
  !Array.isArray(g) && (!isSolid(g) || Boolean((g as SolidGlyph).k?.length || (g as SolidGlyph).kf?.length))

/**
 * The shapes of one glyph, drawn for a colour and line setting. `id` names the mask for masked glyphs (cut-outs);
 * callers make it unique. Shared by createIcon and the server sprite (icons/sprite.tsx).
 */
export function glyphBody(glyph: IconGlyph, color: string, s: { width: number; effect: string | undefined }, id: string): ReactNode[] {
  const solid = isSolid(glyph)
  const masked = isMasked(glyph)
  let body: ReactNode[]
  if (solid) {
    const g = glyph as SolidGlyph
    const filled = (g.f).map((d, i) => createElement('path', { key: i, d, fill: color, vectorEffect: s.effect }))
    const holes = [
      ...(g.k ?? []).map((d, i) => createElement('path', { key: `k${i}`, d, stroke: '#000', strokeWidth: g.kw ? s.width * g.kw : undefined, vectorEffect: s.effect })),
      ...(g.kf ?? []).map((d, i) => createElement('path', { key: `kf${i}`, d, fill: '#000', stroke: 'none' })),
    ]
    body = [
      ...(masked
        ? [
            createElement('mask', { key: 'm', id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 24, height: 24 },
              createElement('rect', { width: 24, height: 24, fill: '#fff', stroke: 'none' }), ...holes),
            createElement('g', { key: 'g', mask: `url(#${id})` }, ...filled),
          ]
        : filled),
      ...paths(g.l ?? [], s.effect).map((el, i) => createElement('g', { key: `l${i}` }, el)),
    ]
  } else if (!masked) {
    body = paths(glyph as readonly string[], s.effect)
  } else {
    const g = glyph as Exclude<IconGlyph, readonly string[] | SolidGlyph>
    const hole = g.cut
      ? createElement('circle', { cx: g.cut[0], cy: g.cut[1], r: g.cut[2], fill: '#000', stroke: 'none' })
      : g.cutLine
        ? createElement('line', { x1: g.cutLine[0], y1: g.cutLine[1], x2: g.cutLine[2], y2: g.cutLine[3], stroke: '#000', strokeWidth: g.cutLine[4], strokeLinecap: 'round' })
        : null
    body = [
      createElement('mask', { key: 'm', id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 24, height: 24 },
        createElement('rect', { width: 24, height: 24, fill: '#fff', stroke: 'none' }), hole),
      createElement('g', { key: 'g', mask: `url(#${id})` }, ...paths(g.p, s.effect)),
      ...paths(g.b, s.effect).map((el, i) => createElement('g', { key: `b${i}` }, el)),
    ]
  }
  return body
}

export function createIcon(name: string, defaultGlyph: IconGlyph): IconComponent {
  const base = `fx-icon fx-${name}`

  const Icon = forwardRef<SVGSVGElement, IconProps>(function FoxIcon(
    { size = 24, strokeWidth, absoluteStrokeWidth, color = 'currentColor', className, children, ...rest },
    ref,
  ) {
    // useId also runs in server components (react-server build exports it).
    const uid = useId()
    const styled = useIconStyle()
    const glyph = (styled && styled[name]) || defaultGlyph
    const masked = isMasked(glyph)
    const id = masked ? `fx-m${uid.replace(/[^a-zA-Z0-9_-]/g, '')}` : ''
    const s = strokeOf(size, strokeWidth, absoluteStrokeWidth)
    const body = glyphBody(glyph, color, s, id)
    return createElement(
      'svg',
      {
        ref,
        xmlns: 'http://www.w3.org/2000/svg',
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: color,
        strokeWidth: s.width,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': rest['aria-label'] ? undefined : true,
        ...rest,
        className: className ? `${base} ${className}` : base,
        // Themes set their own line weight (globals.css) only where no call site chose one.
        'data-sw': strokeWidth == null ? undefined : '',
      },
      ...body,
      children,
    )
  })
  Icon.displayName = name
  // Read by the server sprite (icons/sprite.tsx), which draws each glyph once per page.
  Object.assign(Icon, { iconName: name, glyph: defaultGlyph })
  return Icon
}
