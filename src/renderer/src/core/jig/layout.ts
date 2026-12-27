/**
 * Jigs for flat items made in batches. A jig is a sheet fixed to the bed with
 * a pocket cut for every item. The items drop into the pockets, so each one
 * lies exactly where the artwork expects it.
 *
 * From an item shape and a bed size this works out a grid of pockets, and
 * makes the files: the jig to cut, a template that marks every position for
 * drawing the artwork, and both in one file with a colour for each job.
 */

import { type Subpath, emptyBox, extendBox, lineSeg, mapSubpath } from '../bezier/cubic'
import { regionToCurves } from '../shape/fitCurves'
import { grow as growRegion, regionOf, withoutHoles } from '../shape/region'
import { digitText, textWidth } from '../svg/digits'
import { cutStyle, guideStyle, scoreStyle } from '../svg/laser'
import { ellipsePath, rectPath } from '../svg/shapes'
import type { FlatGroup, FlatNode, FlatPath } from '../svg/types'

/** The working area of a laser, in millimetres. */
export interface Bed {
  width: number
  height: number
}

/**
 * Working areas from xTool's S1 user guide (support.xtool.com/article/1106):
 * 498 x 319 mm with the 40 W module and 498 x 330 mm with the 20 W module.
 */
export const BED_PRESETS = {
  's1-40w': { label: 'xTool S1, 40 W', bed: { width: 498, height: 319 } },
  's1-20w': { label: 'xTool S1, 20 W', bed: { width: 498, height: 330 } }
} as const
export type BedPreset = keyof typeof BED_PRESETS | 'custom'
/** Every bed there is to choose, for checking one read from a file. */
export const BED_CHOICES = { ...(Object.fromEntries(Object.keys(BED_PRESETS).map((k) => [k, true])) as Record<keyof typeof BED_PRESETS, true>), custom: true as const }

export type ItemShape =
  | { kind: 'rect'; width: number; height: number; radius: number }
  | { kind: 'circle'; diameter: number }
  /** a drawn outline in millimetres, its box starting at (0, 0) */
  | { kind: 'outline'; subpaths: Subpath[]; width: number; height: number }

export interface JigOptions {
  bed: Bed
  item: ItemShape
  /** room around the item inside its pocket, on every side */
  clearance: number
  /** kerf of the jig material; the pocket is drawn smaller by this so it comes out the intended size */
  kerf: number
  /** material left between two pockets */
  spacing: number
  /** distance kept from the edges of the bed */
  margin: number
  /** stop after this many items; null fills the bed */
  maxCount: number | null
}

export interface JigPosition {
  /** number of the pocket, from 1, row by row */
  n: number
  /** top-left corner of the item's box on the bed */
  x: number
  y: number
  /** centre of the item */
  cx: number
  cy: number
}

export interface JigLayout {
  cols: number
  rows: number
  positions: JigPosition[]
  /** size of one item's box */
  itemW: number
  itemH: number
  /** how much bigger than the item the finished pocket is, on every side */
  grow: number
  /** how far the drawn pocket line is from the item's edge (grow less half the kerf) */
  drawnGrow: number
  warnings: string[]
}

export function itemSize(item: ItemShape): { width: number; height: number } {
  if (item.kind === 'circle') return { width: item.diameter, height: item.diameter }
  return { width: item.width, height: item.height }
}

/** Work out the grid. Throws a readable message when nothing can fit. */
export function layoutJig(o: JigOptions): JigLayout {
  const { width: itemW, height: itemH } = itemSize(o.item)
  if (!(itemW > 0) || !(itemH > 0)) throw new Error('Enter the size of the item.')
  if (!(o.bed.width > 0) || !(o.bed.height > 0)) throw new Error('Enter the size of the bed.')
  if (o.spacing < 0 || o.margin < 0 || o.clearance < 0) throw new Error('Clearance, spacing and margin cannot be negative.')
  const warnings: string[] = []
  const grow = o.clearance
  const drawnGrow = o.clearance - o.kerf / 2
  if (Math.min(itemW, itemH) + 2 * drawnGrow <= 0) throw new Error('The kerf is larger than the pocket. Check the item size and the jig material.')
  const pocketW = itemW + 2 * grow
  const pocketH = itemH + 2 * grow
  const fit = (bed: number, pocket: number): number => Math.floor((bed - 2 * o.margin + o.spacing + 1e-9) / (pocket + o.spacing))
  let cols = fit(o.bed.width, pocketW)
  let rows = fit(o.bed.height, pocketH)
  if (cols < 1 || rows < 1) throw new Error('The item does not fit on the bed with these margins.')
  if (o.maxCount !== null) {
    const want = Math.max(1, Math.floor(o.maxCount))
    if (want < cols * rows) {
      // keep full rows across the bed, and no more rows than needed
      rows = Math.ceil(want / cols)
      if (rows === 1) cols = want
    }
  }
  if (o.spacing < 3) warnings.push('Less than 3 mm between pockets leaves a weak strip that may burn through or break.')

  // The block of pockets sits in the middle of the bed.
  const pitchX = pocketW + o.spacing
  const pitchY = pocketH + o.spacing
  const blockW = cols * pitchX - o.spacing
  const blockH = rows * pitchY - o.spacing
  const x0 = (o.bed.width - blockW) / 2 + grow
  const y0 = (o.bed.height - blockH) / 2 + grow
  const limit = o.maxCount === null ? cols * rows : Math.min(cols * rows, Math.max(1, Math.floor(o.maxCount)))
  const positions: JigPosition[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (positions.length >= limit) break
      const x = x0 + c * pitchX
      const y = y0 + r * pitchY
      positions.push({ n: positions.length + 1, x, y, cx: x + itemW / 2, cy: y + itemH / 2 })
    }
  }
  return { cols, rows, positions, itemW, itemH, grow, drawnGrow, warnings }
}

/**
 * The item's outline with its box at (0, 0), grown outward by `grow` on every
 * side. A drawn outline is grown as one solid shape: an island inside a pocket
 * would fall out, so only its outside counts.
 */
function shapeOf(item: ItemShape, grow: number): Subpath[] {
  if (item.kind === 'circle') {
    const r = item.diameter / 2
    return ellipsePath(r, r, r + grow, r + grow)
  }
  if (item.kind === 'rect') {
    // a grown rounded corner keeps its centre, so its radius grows too; a square corner stays square
    const radius = item.radius > 0 ? Math.max(0, item.radius + grow) : 0
    return rectPath(-grow, -grow, item.width + 2 * grow, item.height + 2 * grow, radius, radius)
  }
  if (grow === 0) return item.subpaths
  const grown = regionToCurves(growRegion(withoutHoles(regionOf(item.subpaths)), grow))
  if (grown.length === 0) throw new Error('The kerf is larger than the pocket. Check the item size and the jig material.')
  return grown
}

function moved(subpaths: Subpath[], x: number, y: number): Subpath[] {
  return subpaths.map((sp) => mapSubpath(sp, (p) => ({ x: p.x + x, y: p.y + y })))
}

function cross(cx: number, cy: number, arm: number): Subpath[] {
  const l = (ax: number, ay: number, bx: number, by: number): Subpath => ({ start: { x: ax, y: ay }, segs: [lineSeg({ x: ax, y: ay }, { x: bx, y: by })], closed: false })
  return [l(cx - arm, cy, cx + arm, cy), l(cx, cy - arm, cx, cy + arm)]
}

function path(id: string, subpaths: Subpath[], style: FlatPath['style']): FlatPath {
  return { type: 'path', id, subpaths, style }
}

export interface JigFiles {
  /** the pockets to cut, with their numbers scored beside them */
  jig: FlatGroup
  /** every position marked, for placing artwork in a drawing program */
  template: FlatGroup
  /** both, for placing artwork straight in the laser software */
  combined: FlatGroup
}

/**
 * The three files, all the size of the bed so they line up when opened at the
 * same place. Pocket numbers are scored between the pockets when there is
 * room for them.
 */
export function jigFiles(o: JigOptions, layout: JigLayout, numbered: boolean): JigFiles {
  const pockets: Subpath[] = []
  const outlines: Subpath[] = []
  const centres: Subpath[] = []
  const scored: Subpath[] = []
  const guideNumbers: Subpath[] = []
  const arm = Math.min(3, layout.itemW / 6, layout.itemH / 6)
  // Scored numbers go in the strip above each pocket; they need the strip to be tall enough.
  const labelH = Math.min(3, o.spacing - 1.5, layout.positions.length > 0 ? layout.positions[0].y - layout.grow - 1.5 : 0)
  const canScore = numbered && labelH >= 1.5
  const pocket = shapeOf(o.item, layout.drawnGrow)
  const item = shapeOf(o.item, 0)
  for (const p of layout.positions) {
    pockets.push(...moved(pocket, p.x, p.y))
    outlines.push(...moved(item, p.x, p.y))
    centres.push(...cross(p.cx, p.cy, arm))
    const label = String(p.n)
    if (canScore) scored.push(...digitText(label, p.cx, p.y - layout.grow - 0.75 - labelH, labelH, 'center'))
    // In the template the number sits inside the item, small, near the top-left corner.
    const h = Math.min(3, layout.itemH / 5, layout.itemW / 3 / textWidth(label, 1))
    if (numbered && h >= 0.8) guideNumbers.push(...digitText(label, p.cx, p.cy + arm + h * 0.6, h, 'center'))
  }
  const bed = path('bed', rectPath(0, 0, o.bed.width, o.bed.height), guideStyle())
  const guides = (): FlatNode[] => [bed, path('item-outlines', outlines, guideStyle()), path('centres', [...centres, ...guideNumbers], guideStyle())]
  const cutting = (): FlatNode[] => [...(scored.length > 0 ? [path('pocket-numbers', scored, scoreStyle())] : []), path('pockets', pockets, cutStyle())]
  return {
    jig: { type: 'group', id: 'jig', children: cutting() },
    template: { type: 'group', id: 'artwork-template', children: guides() },
    combined: { type: 'group', id: 'jig-and-template', children: [...guides(), ...cutting()] }
  }
}

/**
 * An item outline from drawn paths: moved so its box starts at (0, 0) and
 * scaled by `unitsToMm`. Returns null when there is nothing to use.
 */
export function outlineItem(subpaths: Subpath[], unitsToMm: number): ItemShape | null {
  const box = extendBox(emptyBox(), subpaths)
  if (subpaths.length === 0 || !(box.maxX > box.minX) || !(box.maxY > box.minY)) return null
  return {
    kind: 'outline',
    subpaths: subpaths.map((sp) => mapSubpath(sp, (p) => ({ x: (p.x - box.minX) * unitsToMm, y: (p.y - box.minY) * unitsToMm }))),
    width: (box.maxX - box.minX) * unitsToMm,
    height: (box.maxY - box.minY) * unitsToMm
  }
}

/** The same outline at another width, keeping its proportions. */
export function resizeOutline(item: Extract<ItemShape, { kind: 'outline' }>, width: number): ItemShape {
  const k = width / item.width
  return { kind: 'outline', subpaths: item.subpaths.map((sp) => mapSubpath(sp, (p) => ({ x: p.x * k, y: p.y * k }))), width, height: item.height * k }
}
