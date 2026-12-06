// Draws an icon glyph straight into an existing <svg> with DOM calls: the same shapes createIcon renders, for icons
// that were drawn by a server component and so cannot re-render when the theme switches drawings (see IconStyleSync).
import { isMasked, isSolid, type IconGlyph, type SolidGlyph } from './create-icon'

const NS = 'http://www.w3.org/2000/svg'
let seq = 0

function el(tag: string, attrs: Record<string, string | number | undefined>, ...kids: (Element | null)[]) {
  const e = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, String(v))
  for (const k of kids) if (k) e.appendChild(k)
  return e
}

/** A <g data-styled> holding `glyph`, drawn the way createIcon would for this svg's (or sprite symbol's) colour and stroke. */
export function drawGlyph(svg: SVGElement, glyph: IconGlyph): SVGGElement {
  const color = svg.getAttribute('stroke') || 'currentColor'
  const width = Number(svg.getAttribute('stroke-width')) || 1.45
  // createIcon draws a screen-constant line unless the call site chose a weight (it then sets data-sw).
  const effect = svg.hasAttribute('data-sw') ? undefined : 'non-scaling-stroke'
  const path = (d: string, extra: Record<string, string | number | undefined> = {}) => el('path', { d, 'vector-effect': effect, ...extra })
  const id = `fx-s${++seq}`
  const out = el('g', { 'data-styled': '' }) as SVGGElement
  const mask = (...holes: (Element | null)[]) =>
    el('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 24, height: 24 }, el('rect', { width: 24, height: 24, fill: '#fff', stroke: 'none' }), ...holes)
  if (isSolid(glyph)) {
    const g = glyph as SolidGlyph
    const filled = g.f.map((d) => path(d, { fill: color }))
    const holes = [
      ...(g.k ?? []).map((d) => path(d, { stroke: '#000', 'stroke-width': g.kw ? width * g.kw : undefined })),
      ...(g.kf ?? []).map((d) => el('path', { d, fill: '#000', stroke: 'none' })),
    ]
    if (isMasked(glyph)) out.append(mask(...holes), el('g', { mask: `url(#${id})` }, ...filled))
    else out.append(...filled)
    for (const d of g.l ?? []) out.append(el('g', {}, path(d)))
  } else if (!isMasked(glyph)) {
    out.append(...(glyph as readonly string[]).map((d) => path(d)))
  } else {
    const g = glyph as Exclude<IconGlyph, readonly string[] | SolidGlyph>
    const hole = g.cut
      ? el('circle', { cx: g.cut[0], cy: g.cut[1], r: g.cut[2], fill: '#000', stroke: 'none' })
      : g.cutLine
        ? el('line', { x1: g.cutLine[0], y1: g.cutLine[1], x2: g.cutLine[2], y2: g.cutLine[3], stroke: '#000', 'stroke-width': g.cutLine[4], 'stroke-linecap': 'round' })
        : null
    out.append(mask(hole), el('g', { mask: `url(#${id})` }, ...g.p.map((d) => path(d))))
    for (const d of g.b) out.append(el('g', {}, path(d)))
  }
  return out
}
