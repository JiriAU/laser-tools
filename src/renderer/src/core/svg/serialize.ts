import { mapSubpath } from '../bezier/cubic'
import type { Bounds } from '../geometry/mappings/types'
import { toPathData, formatNumber } from './pathData'
import { type Matrix, IDENTITY, applyMatrix, meanScale, multiply, scale } from './transform'
import type { FlatDoc, FlatGroup, FlatNode } from './types'
import { MM_PER_INCH } from './units'

/** Which way the rim of the tumbler points on the laser canvas. */
export type RimDirection = 'up' | 'left' | 'right' | 'down'

export interface Orientation {
  /** from output space (u, v) to canvas millimetres */
  matrix: Matrix
  width: number
  height: number
}

/**
 * Canvas placement of the output. "up" is the artwork the right way up, with
 * the rotation along canvas X. For a rotary that replaces the Y axis the
 * tumbler lies along X, so the rim points left or right.
 */
export function orient(bounds: Bounds, rim: RimDirection, mirror: boolean): Orientation {
  const { uMin, uMax, vMin, vMax } = bounds
  const w = uMax - uMin
  const h = vMax - vMin
  // u' = mirror ? uMin + uMax - u : u
  const flip: Matrix = mirror ? [-1, 0, 0, 1, uMin + uMax, 0] : [1, 0, 0, 1, 0, 0]
  let rot: Matrix
  let width = w
  let height = h
  switch (rim) {
    case 'left':
      // x = v - vMin, y = uMax - u
      rot = [0, -1, 1, 0, -vMin, uMax]
      width = h
      height = w
      break
    case 'right':
      // x = vMax - v, y = u - uMin
      rot = [0, 1, -1, 0, vMax, -uMin]
      width = h
      height = w
      break
    case 'down':
      rot = [-1, 0, 0, -1, uMax, vMax]
      break
    default:
      rot = [1, 0, 0, 1, -uMin, -vMin]
  }
  return { matrix: multiply(rot, flip), width, height }
}

export interface ContentOptions {
  decimals?: number
  /** strokes are drawn at least this wide, in the units being written (previews only) */
  minStroke?: number
  /** replace every colour with this one (previews only) */
  recolor?: string
}

export interface SerializeOptions extends ContentOptions {
  /** canvas size in millimetres */
  widthMm: number
  heightMm: number
  /** from the group's coordinates to canvas millimetres */
  toCanvas: Matrix
  /** user units per inch: 96 for xTool Studio and browsers, 72 for Illustrator */
  dpi: number
  title?: string
  /** written as a comment at the top of the file */
  comment?: string
}

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function attr(name: string, value: string | undefined): string {
  return value === undefined || value === '' ? '' : ` ${name}="${esc(value)}"`
}

/** The SVG elements for a group, without the surrounding <svg>. */
export function serializeGroupContent(group: FlatGroup, m: Matrix, opts: ContentOptions = {}, indent = '  '): string {
  const decimals = opts.decimals ?? 3
  const k = meanScale(m)
  const f = (n: number): string => formatNumber(n, decimals)
  const lines: string[] = []

  const visit = (n: FlatNode, pad: string): void => {
    if (n.type === 'group') {
      if (n.children.length === 0) return
      lines.push(`${pad}<g${attr('id', n.id)}${attr('data-name', n.label)}>`)
      for (const c of n.children) visit(c, pad + '  ')
      lines.push(`${pad}</g>`)
      return
    }
    if (n.type === 'image') {
      const mm = multiply(m, n.matrix)
      const axisAligned = Math.abs(mm[1]) < 1e-9 && Math.abs(mm[2]) < 1e-9 && mm[0] > 0 && mm[3] > 0
      // an image made of dots is drawn pixel for pixel, so the dots do not smear into greys
      const op = (n.opacity < 1 ? attr('opacity', f(n.opacity)) : '') + (n.crisp ? ' style="image-rendering:pixelated"' : '')
      if (axisAligned) {
        lines.push(
          `${pad}<image${attr('id', n.id)} x="${f(mm[4])}" y="${f(mm[5])}" width="${f(mm[0])}" height="${f(mm[3])}" preserveAspectRatio="none"${op} href="${n.href}"/>`
        )
      } else {
        const t = mm.map((v) => formatNumber(v, 6)).join(' ')
        lines.push(
          `${pad}<image${attr('id', n.id)} x="0" y="0" width="1" height="1" preserveAspectRatio="none" transform="matrix(${t})"${op} href="${n.href}"/>`
        )
      }
      return
    }
    const d = toPathData(
      n.subpaths.map((sp) => mapSubpath(sp, (p) => applyMatrix(m, p))),
      decimals
    )
    if (!d) return
    const s = n.style
    const fill = s.fill ? (opts.recolor ?? s.fill) : 'none'
    let out = `${pad}<path${attr('id', n.id)} d="${d}" fill="${esc(fill)}"`
    if (s.fill && s.fillRule === 'evenodd') out += ' fill-rule="evenodd"'
    if (s.stroke) {
      let w = s.strokeWidth * k
      if (opts.minStroke !== undefined) w = Math.max(w, opts.minStroke)
      out += ` stroke="${esc(opts.recolor ?? s.stroke)}" stroke-width="${formatNumber(w, 4)}"`
      for (const [name, value] of Object.entries(s.extra)) {
        if (name === 'stroke-dasharray') {
          out += attr(
            name,
            value
              .split(' ')
              .map((v) => formatNumber(Number(v) * k, 4))
              .join(' ')
          )
        } else {
          out += attr(name, value)
        }
      }
    }
    if (s.opacity < 1) out += ` opacity="${formatNumber(s.opacity, 3)}"`
    lines.push(out + '/>')
  }

  for (const c of group.children) visit(c, indent)
  return lines.join('\n')
}

/** A complete SVG file. The size is written in millimetres with a viewBox at the requested DPI. */
export function serializeSvg(group: FlatGroup, opts: SerializeOptions): string {
  const unitsPerMm = opts.dpi / MM_PER_INCH
  const m = multiply(scale(unitsPerMm), opts.toCanvas)
  const w = opts.widthMm * unitsPerMm
  const h = opts.heightMm * unitsPerMm
  const head =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    (opts.comment ? `<!-- ${opts.comment.replace(/--/g, '- -')} -->\n` : '') +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${formatNumber(opts.widthMm, 4)}mm" height="${formatNumber(opts.heightMm, 4)}mm" viewBox="0 0 ${formatNumber(w, 4)} ${formatNumber(h, 4)}">`
  const title = opts.title ? `\n  <title>${esc(opts.title)}</title>` : ''
  const body = serializeGroupContent(group, m, opts)
  return `${head}${title}\n${body}\n</svg>\n`
}

/**
 * A drawing written out in its own coordinates, so that reading the file (flattenSvg) gives the
 * same drawing on the same page. For a drawing the app has changed and has to keep: the file it
 * was opened from no longer says what it is.
 */
export function serializeDoc(doc: FlatDoc): string {
  const { x, y, width, height } = doc.artboard
  // a millionth of the page is finer than anything that is made of the drawing
  const decimals = Math.min(8, Math.max(2, Math.ceil(6 - Math.log10(Math.max(width, height, 1e-6)))))
  const n = (v: number): string => formatNumber(v, decimals)
  const size = doc.physicalMm ? ` width="${formatNumber(doc.physicalMm.width, 4)}mm" height="${formatNumber(doc.physicalMm.height, 4)}mm"` : ''
  const body = serializeGroupContent(doc.root, IDENTITY, { decimals })
  return `<svg xmlns="http://www.w3.org/2000/svg"${size} viewBox="${n(x)} ${n(y)} ${n(width)} ${n(height)}">\n${body}\n</svg>\n`
}
