/**
 * A cut line a set distance around artwork, with a place to hang it from:
 * the basis of keyrings, ornaments, earrings and badges.
 */

import { type Pt, boxIsEmpty } from '../bezier/cubic'
import { transformGroup } from '../svg/document'
import { contentBox } from '../svg/flatten'
import { cutStyle } from '../svg/laser'
import type { FlatDoc, FlatGroup, Rect } from '../svg/types'
import { MM_PER_INCH, PX_PER_INCH } from '../svg/units'
import { regionToCurves } from './fitCurves'
import { type Region, type Ring, circle, grow, holesOf, overlap, regionArea, regionBounds, regionToSubpaths, ringArea, subtract, unite, withoutHoles } from './region'

export type Hanger =
  | { kind: 'none' }
  | {
      /** hole: a hole inside the outline. tab: a round ear with a hole, joined to the outline. */
      kind: 'hole' | 'tab'
      /** diameter of the hole */
      diameter: number
      /** material left around the hole */
      rim: number
      /** where it sits: degrees clockwise from the top */
      angle: number
    }

export interface CutOutlineOptions {
  /** gap between the artwork and the cut line */
  distance: number
  /** closes gaps and rounds inside corners narrower than about twice this */
  smooth: number
  /** openings inside the outline: cut them out, or leave the piece solid */
  holes: 'keep' | 'fill'
  hanger: Hanger
  /** parts of the piece narrower than this are reported */
  minWidth: number
}

export interface CutOutline {
  /** everything to cut: the outer line, any openings, and the hanging hole */
  cut: Region
  /** parts of the piece narrower than the minimum width */
  thin: Region
  /** centre of the hanging hole, when there is one */
  hole: Pt | null
  bounds: Rect
  warnings: string[]
}

/** Where a ray from `from` along `dir` last leaves the region. Null when it never crosses it. */
function lastCrossing(region: Region, from: Pt, dir: Pt): Pt | null {
  let best = -Infinity
  for (const ring of region) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      const ex = b.x - a.x
      const ey = b.y - a.y
      const den = dir.x * ey - dir.y * ex
      if (Math.abs(den) < 1e-12) continue
      const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / den
      const s = ((a.x - from.x) * dir.y - (a.y - from.y) * dir.x) / den
      if (t > 0 && s >= 0 && s <= 1 && t > best) best = t
    }
  }
  return Number.isFinite(best) ? { x: from.x + dir.x * best, y: from.y + dir.y * best } : null
}

/** The point of the region furthest along `dir`. */
function furthest(region: Region, dir: Pt): Pt {
  let best: Pt = region[0][0]
  let score = -Infinity
  for (const ring of region) {
    for (const p of ring) {
      const d = p.x * dir.x + p.y * dir.y
      if (d > score) {
        score = d
        best = p
      }
    }
  }
  return best
}

/**
 * Parts of a piece narrower than `width`: what is lost when the piece is
 * shrunk by half the width and grown back. Sharp corners always lose a sliver
 * that way, so only parts of some size are kept.
 */
export function thinParts(piece: Region, width: number): Region {
  return thinAndWide(piece, width).thin
}

/**
 * The same parts, with what is left of the piece after shrinking and growing back: its wide
 * parts. Working that out is most of the work, so whoever needs both asks for both at once.
 */
export function thinAndWide(piece: Region, width: number): { thin: Region; wide: Region } {
  if (!(width > 0)) return { thin: [], wide: piece }
  const wide = grow(grow(piece, -width / 2), width / 2)
  const lost = subtract(piece, wide)
  const outer = withoutHoles(lost)
  const keep = new Set<Ring>(outer.filter((ring) => ringArea(ring) > 0.6 * width * width))
  return { thin: lost.filter((ring) => keep.has(ring)), wide }
}

export function cutOutline(art: Region, o: CutOutlineOptions): CutOutline {
  if (art.length === 0) throw new Error('There is nothing in the artwork to draw a line around.')
  if (o.distance < 0) throw new Error('The distance cannot be negative.')
  const warnings: string[] = []
  const smooth = Math.max(0, o.smooth)
  // growing by more and shrinking back closes gaps and rounds inside corners
  const close = (r: Region): Region => (smooth > 0 ? grow(grow(r, smooth), -smooth) : r)
  let piece = smooth > 0 ? grow(grow(art, o.distance + smooth), -smooth) : grow(art, o.distance)

  let hole: Pt | null = null
  let punch: Region = []
  if (o.hanger.kind !== 'none') {
    const { diameter, rim, angle } = o.hanger
    if (!(diameter > 0)) throw new Error('Enter the size of the hanging hole.')
    const outer = withoutHoles(piece)
    const box = regionBounds(outer)
    if (!box) throw new Error('There is nothing in the artwork to draw a line around.')
    const rad = (angle * Math.PI) / 180
    // y runs down the page, so "up" is negative y
    const dir = { x: Math.sin(rad), y: -Math.cos(rad) }
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const edge = lastCrossing(outer, centre, dir) ?? furthest(outer, dir)
    const r = diameter / 2
    if (o.hanger.kind === 'tab') {
      // The hole just touches the old edge, so the tab adds material and takes none from around the artwork.
      hole = { x: edge.x + dir.x * r, y: edge.y + dir.y * r }
      // closing again rounds the notches where the tab meets the outline
      piece = close(unite(piece, [circle(hole.x, hole.y, r + rim)]))
    } else {
      hole = { x: edge.x - dir.x * (rim + r), y: edge.y - dir.y * (rim + r) }
      if (regionArea(overlap([circle(hole.x, hole.y, r)], art)) > 0.01) {
        warnings.push('The hanging hole runs into the artwork. Move it, make it smaller, use a tab, or increase the distance.')
      }
    }
    punch = [circle(hole.x, hole.y, r)]
    if (rim < 1.5) warnings.push('Less than 1.5 mm of material around the hanging hole tears out easily.')
  }

  if (o.holes === 'fill') piece = withoutHoles(piece)
  const parts = withoutHoles(piece).length
  if (parts > 1) {
    warnings.push(`The cut line makes ${parts} separate pieces. Use a larger distance or more smoothing to join them into one.`)
  }
  if (punch.length > 0) piece = subtract(piece, punch)

  const thin = thinParts(piece, o.minWidth)
  if (thin.length > 0) {
    const n = withoutHoles(thin).length
    warnings.push(`${n === 1 ? 'One part is' : `${n} parts are`} narrower than ${+o.minWidth.toFixed(2)} mm and may not survive cutting. They are marked in the preview.`)
  }
  const bounds = regionBounds(piece)
  if (!bounds) throw new Error('Nothing is left of the piece with these settings.')
  return { cut: piece, thin, hole, bounds, warnings }
}

/** The openings of a cut region: the hanging hole and any kept holes. */
export function openings(cut: Region): Region {
  return holesOf(cut)
}

export interface PlacedArtwork {
  /** the artwork in millimetres, the top-left corner of what is drawn at 0,0 */
  group: FlatGroup
  width: number
  height: number
  /** the width the file itself gives the artwork */
  fileWidth: number
}

/**
 * Artwork from a file, in millimetres at the size asked for. The size is that
 * of what is drawn, not of the page around it. Null when nothing is drawn.
 */
export function placeArtwork(doc: FlatDoc, width: number | null): PlacedArtwork | null {
  const box = contentBox(doc.root)
  if (boxIsEmpty(box) || !(box.maxX > box.minX) || !(box.maxY > box.minY)) return null
  const toMm = doc.physicalMm && doc.artboard.width > 0 ? doc.physicalMm.width / doc.artboard.width : MM_PER_INCH / PX_PER_INCH
  const fileWidth = (box.maxX - box.minX) * toMm
  const k = width && width > 0 ? width / (box.maxX - box.minX) : toMm
  return {
    group: transformGroup(doc.root, [k, 0, 0, k, -box.minX * k, -box.minY * k]),
    width: (box.maxX - box.minX) * k,
    height: (box.maxY - box.minY) * k,
    fileWidth
  }
}

/** Room left around the piece on the saved page. */
export const PAGE_MARGIN = 1

/**
 * The file to save: the artwork as it was, and the cut line on top in the cut
 * colour, as smooth curves. `page` is the area of the file, in the artwork's
 * millimetres.
 */
export function cutFile(artwork: FlatGroup, outline: CutOutline): { group: FlatGroup; page: Rect } {
  const b = outline.bounds
  return {
    group: {
      type: 'group',
      children: [
        { type: 'group', id: 'artwork', label: 'Artwork', children: artwork.children },
        { type: 'group', id: 'cut', label: 'Cut', children: [{ type: 'path', subpaths: regionToCurves(outline.cut), style: cutStyle() }] }
      ]
    },
    page: { x: b.x - PAGE_MARGIN, y: b.y - PAGE_MARGIN, width: b.width + 2 * PAGE_MARGIN, height: b.height + 2 * PAGE_MARGIN }
  }
}

/** Colour that marks parts too thin to survive, in previews. */
export const THIN_COLOR = '#ff9500'

/** The saved file's drawing with the thin parts marked, for the preview only. */
export function cutPreview(file: FlatGroup, outline: CutOutline): FlatGroup {
  if (outline.thin.length === 0) return file
  return {
    type: 'group',
    children: [
      ...file.children,
      {
        type: 'path',
        subpaths: regionToSubpaths(outline.thin),
        style: { fill: THIN_COLOR, stroke: THIN_COLOR, strokeWidth: 0.2, fillRule: 'nonzero', opacity: 0.7, extra: {} }
      }
    ]
  }
}
