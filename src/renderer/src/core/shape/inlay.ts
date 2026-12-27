/**
 * Inlays: a design in a few colours becomes a pocket in the base material and
 * a plug for every colour, each drawn larger or smaller by half the kerf of
 * its own material so that the cut parts press together.
 *
 * Two things follow from the beam being round and having a width:
 *
 * - It cannot cut a corner sharper than its own radius. The pocket's corners
 *   come out round where the plug's would be sharp, and the other way round,
 *   so every corner of the design is rounded first, to at least half the
 *   widest kerf, and both parts are made from the rounded design.
 * - The beam's middle runs along the drawn line and burns half its width to
 *   each side. A part comes out the right size when its line is drawn half a
 *   kerf outside the material that is to stay.
 */

import type { Pt, Subpath } from '../bezier/cubic'
import { digitText, textWidth } from '../svg/digits'
import { cutStyle, engraveStyle, guideStyle, normalizeColor, scoreStyle } from '../svg/laser'
import type { FlatGroup, FlatNode, Rect } from '../svg/types'
import { thinParts } from './cutOutline'
import { regionToCurves } from './fitCurves'
import { type Region, grow, holesOf, mirrorRegion, overlap, piecesOf, regionArea, regionBounds, regionOf, regionToSubpaths, roomyPoint, subtract, subtractNear, unite, uniteNear, withoutHoles } from './region'

/** One colour of the design, as much of it as is seen from above. */
export interface InlayColour {
  /** as #rrggbb where the file's way of writing it is known */
  color: string
  region: Region
}

export interface ReadColours {
  colours: InlayColour[]
  /** what in the artwork cannot be part of an inlay */
  skipped: { images: number; openLines: number }
}

/**
 * How far a straight piece may stray from a true curve here, in millimetres.
 * Finer than elsewhere: the parts have to meet, and the corners are rounded to
 * a tenth of a millimetre or so.
 */
const FINE = 0.004

/** More colours than this is not a design for an inlay. */
export const MAX_COLOURS = 12

/**
 * The colours of a drawing as they are seen from above: a shape drawn later
 * covers what is under it. Filled shapes count by their fill; an outline
 * without a fill counts as the shape it encloses, in the outline's colour.
 * Outlines on filled shapes are not parts of their own.
 */
export function visibleColours(group: FlatGroup): ReadColours {
  const colours: InlayColour[] = []
  const skipped = { images: 0, openLines: 0 }
  // A drawing can be thousands of shapes. Those of one colour that follow each other are taken together,
  // and each lot changes only what is drawn near it, so that the work does not grow with the square of their number.
  let run: { color: string; shapes: Region[] } | null = null
  const settle = (): void => {
    if (!run) return
    const { color, shapes } = run
    run = null
    const shape = shapes.length === 1 ? shapes[0] : unite(...shapes)
    for (const c of colours) if (c.color !== color) c.region = subtractNear(c.region, shape)
    const same = colours.find((c) => c.color === color)
    if (same) same.region = uniteNear(same.region, shape)
    else colours.push({ color, region: shape })
  }
  const visit = (n: FlatNode): void => {
    if (n.type === 'group') {
      n.children.forEach(visit)
      return
    }
    if (n.type === 'image') {
      skipped.images++
      return
    }
    let shape: Region
    let color: string
    if (n.style.fill) {
      shape = regionOf(n.subpaths, n.style.fillRule, FINE)
      color = normalizeColor(n.style.fill)
    } else if (n.style.stroke) {
      const closed = n.subpaths.filter((sp) => sp.closed)
      skipped.openLines += n.subpaths.length - closed.length
      // an outline inside an outline of the same path is an opening, as in the letter O
      shape = regionOf(closed, 'evenodd', FINE)
      color = normalizeColor(n.style.stroke)
    } else {
      return
    }
    if (regionArea(shape) <= 0) return
    if (run && run.color !== color) settle()
    if (!run) run = { color, shapes: [] }
    run.shapes.push(shape)
  }
  visit(group)
  settle()
  return { colours: colours.filter((c) => regionArea(c.region) > 0), skipped }
}

/**
 * A plain rectangle that lies behind everything else is the board the design
 * was drawn on, not a part to inlay. Its place among the colours, or null.
 */
export function backgroundColour(colours: InlayColour[]): number | null {
  if (colours.length < 2) return null
  for (let i = 0; i < colours.length; i++) {
    // Its outer edge; what shows of it inside an O drawn on top is a ring of its own and does not count.
    const outer = withoutHoles(colours[i].region).reduce<Region>((best, ring) => (regionArea([ring]) > regionArea(best) ? [ring] : best), [])
    const box = regionBounds(outer)
    if (!box || Math.abs(regionArea(outer) - box.width * box.height) > 1e-3 * box.width * box.height) continue
    const others = unite(...colours.filter((_, j) => j !== i).map((c) => c.region))
    if (regionArea(subtract(others, outer)) < 1e-3 * regionArea(others)) return i
  }
  return null
}

export interface InlayOptions {
  /** kerf of the base material */
  baseKerf: number
  /** kerf of each colour's material, in the order of the colours; null leaves the colour to the base */
  kerfs: (number | null)[]
  /** corner radius asked for; half the widest kerf is the least that is used */
  radius: number
  /** how much tighter than size for size every edge is made; negative leaves a gap, for glue */
  fit: number
  /** parts narrower than this are reported */
  minWidth: number
}

export interface PieceLabel {
  x: number
  y: number
  /** height of the digits */
  height: number
}

export interface InlayPiece {
  /** counted through the whole design, from 1 */
  number: number
  /** the finished piece: an outer edge and the openings in it */
  shape: Region
  /** where its number fits; null when the piece is too small for one */
  label: PieceLabel | null
}

export interface InlayPart {
  /** place of its colour among the design's colours */
  colour: number
  color: string
  kerf: number
  /** the finished part, all its pieces */
  finished: Region
  /** the line the laser follows */
  cut: Region
  pieces: InlayPiece[]
  /** places narrower than the limit */
  thin: Region
}

export interface Inlay {
  /** the corner radius that was used */
  radius: number
  /** the finished opening in the base */
  pocket: Region
  /** the line the laser follows for it */
  pocketCut: Region
  parts: InlayPart[]
  /** pieces of the base that the pocket goes all the way around, such as the middle of an O: they come loose when the pocket is cut through */
  islands: number
  /** base material between pockets that is narrower than the limit */
  thinBase: Region
  /** colours with detail finer than the laser cuts, which was smoothed away or closed up: their place among the colours */
  lostDetail: number[]
  /** the area all files share, so that they lie on top of each other */
  page: Rect
}

/** Room left around the design on the saved pages. */
export const INLAY_MARGIN = 3
/** Heights tried for a piece's number, largest first. */
const LABEL_HEIGHTS = [6, 4.5, 3.5, 2.5, 2]

/** Round every corner, inward and outward, to the radius: fill what a disc that size cannot reach, then drop what it cannot fill. */
export function roundCorners(region: Region, radius: number): Region {
  if (!(radius > 0)) return unite(region)
  return grow(grow(grow(region, radius, FINE), -2 * radius, FINE), radius, FINE)
}

function labelFor(piece: Region, text: string): PieceLabel | null {
  for (const height of LABEL_HEIGHTS) {
    const room = Math.hypot(textWidth(text, height), height) / 2 + 0.5
    const at = roomyPoint(piece, room)
    if (at) return { x: at.x, y: at.y, height }
  }
  return null
}

/** Top to bottom in rows, and left to right along a row. */
function readingOrder(pieces: Region[]): Region[] {
  const keyed = pieces.map((piece) => {
    const b = regionBounds([piece[0]]) ?? { x: 0, y: 0, width: 0, height: 0 }
    return { piece, x: b.x + b.width / 2, y: b.y + b.height / 2 }
  })
  return keyed.sort((a, b) => Math.round(a.y / 5) - Math.round(b.y / 5) || a.x - b.x).map((k) => k.piece)
}

/** Throws when nothing is left to inlay. */
export function inlay(colours: InlayColour[], o: InlayOptions): Inlay {
  const used = colours.map((c, i) => ({ c, i, kerf: o.kerfs[i] ?? null })).filter((p): p is { c: InlayColour; i: number; kerf: number } => p.kerf !== null)
  if (used.length === 0) throw new Error('No colour is set to be inlaid. Give at least one colour a material.')
  const kerfs = [o.baseKerf, ...used.map((p) => p.kerf)]
  if (kerfs.some((k) => !(k >= 0) || k > 2)) throw new Error('A kerf has to be between 0 and 2 mm.')
  const tight = Math.max(0, o.fit) / 2
  const radius = Math.max(o.radius, Math.max(...kerfs) / 2 + tight, 0)

  const lostDetail: number[] = []
  let number = 0
  let taken: Region = []
  const parts: InlayPart[] = []
  for (const { c, i, kerf } of used) {
    let finished = roundCorners(c.region, radius)
    // Where two colours are laced together more finely than the laser cuts, rounding gives the same ground to both. The first keeps it.
    if (regionArea(overlap(finished, taken)) > 1e-4) finished = subtract(grow(grow(subtract(finished, taken), -radius, FINE), radius, FINE), taken)
    // Rounding a corner takes or adds a sliver; a whole stroke going missing, or a gap closing up, is worth telling.
    const changed = withoutHoles([...subtract(c.region, grow(finished, 0.02)), ...subtract(finished, grow(c.region, 0.02))])
    if (changed.some((ring) => regionArea([ring]) > Math.max(2.5 * radius * radius, 0.05))) lostDetail.push(i)
    if (regionArea(finished) <= 0) continue
    taken = unite(taken, finished)
    const pieces = readingOrder(piecesOf(finished)).map((shape): InlayPiece => {
      number++
      return { number, shape, label: labelFor(shape, String(number)) }
    })
    parts.push({ colour: i, color: c.color, kerf, finished, cut: grow(finished, kerf / 2 + o.fit / 2, FINE), pieces, thin: thinParts(finished, o.minWidth) })
  }
  if (parts.length === 0) throw new Error('Nothing is left of the design at this size: every part is finer than the laser can cut.')

  // The pocket takes every part at once. Rounded as one shape, it is never smaller than the parts rounded one by one.
  const pocket = roundCorners(unite(...used.map((p) => p.c.region)), radius)
  const pocketCut = grow(pocket, -(o.baseKerf / 2 + o.fit / 2), FINE)
  const b = regionBounds(unite(pocket, ...parts.map((p) => p.cut))) ?? { x: 0, y: 0, width: 0, height: 0 }
  const page = { x: b.x - INLAY_MARGIN, y: b.y - INLAY_MARGIN, width: b.width + 2 * INLAY_MARGIN, height: b.height + 2 * INLAY_MARGIN }
  // the base around and between the pockets, far enough out that the edge of the page is not taken for a thin place
  const far = Math.max(o.minWidth, 1) * 3
  const around: Region = [
    [
      { x: b.x - far, y: b.y - far },
      { x: b.x + b.width + far, y: b.y - far },
      { x: b.x + b.width + far, y: b.y + b.height + far },
      { x: b.x - far, y: b.y + b.height + far }
    ]
  ]
  const thinBase = thinParts(subtract(around, pocket), o.minWidth)
  return { radius, pocket, pocketCut, parts, islands: holesOf(pocket).length, thinBase, lostDetail, page }
}

export interface InlayFileOptions {
  /** cut the plugs turned over, to go in upside down */
  mirror: boolean
  /** the piece numbers: as guides that are not lasered, scored onto the plugs, or left out */
  numbers: 'guide' | 'score' | 'none'
  /** cut the pocket right through, or engrave it to a depth */
  pocket: 'cut' | 'engrave'
}

export interface InlayFiles {
  base: FlatGroup
  /** one for every part, in the order of `inlay.parts` */
  parts: FlatGroup[]
}

function numbers(pieces: InlayPiece[], flip: ((p: Pt) => Pt) | null): Subpath[] {
  return pieces.flatMap((piece) => {
    if (!piece.label) return []
    const at = flip ? flip(piece.label) : piece.label
    // the digits read the right way round on a part that is cut turned over; only their place moves
    return digitText(String(piece.number), at.x, at.y - piece.label.height / 2, piece.label.height, 'center')
  })
}

/**
 * The files to save: the base with its pocket and a map of where the pieces
 * go, and one file for each part. All share the inlay's page.
 */
export function inlayFiles(made: Inlay, o: InlayFileOptions): InlayFiles {
  const axis = made.page.x + made.page.width / 2
  const all = made.parts.flatMap((p) => p.pieces)
  const base: FlatNode[] = [
    o.pocket === 'cut'
      ? { type: 'group', id: 'cut', label: 'Cut', children: [{ type: 'path', subpaths: regionToCurves(made.pocketCut), style: cutStyle() }] }
      : { type: 'group', id: 'engrave', label: 'Engrave', children: [{ type: 'path', subpaths: regionToCurves(made.pocketCut), style: engraveStyle() }] }
  ]
  // A map of the finished work, which is not lasered: the edge of every piece, and its number. Pieces that lie
  // inside each other share one pocket, so the cut line alone does not show where they go.
  const map: FlatNode[] = [{ type: 'path', subpaths: regionToCurves(all.flatMap((p) => p.shape)), style: guideStyle() }]
  if (o.numbers !== 'none') map.push({ type: 'path', subpaths: numbers(all, null), style: guideStyle() })
  base.push({ type: 'group', id: 'guide', label: 'Guide', children: map })

  const parts = made.parts.map((part): FlatGroup => {
    const line = o.mirror ? mirrorRegion(part.cut, axis) : part.cut
    const children: FlatNode[] = [{ type: 'group', id: 'cut', label: 'Cut', children: [{ type: 'path', subpaths: regionToCurves(line), style: cutStyle() }] }]
    if (o.numbers !== 'none') {
      const marks = numbers(part.pieces, o.mirror ? (p) => ({ x: 2 * axis - p.x, y: p.y }) : null)
      if (marks.length > 0) {
        children.push(
          o.numbers === 'score'
            ? { type: 'group', id: 'score', label: 'Score', children: [{ type: 'path', subpaths: marks, style: scoreStyle() }] }
            : { type: 'group', id: 'guide', label: 'Guide', children: [{ type: 'path', subpaths: marks, style: guideStyle() }] }
        )
      }
    }
    return { type: 'group', children }
  })
  return { base: { type: 'group', children: base }, parts }
}

/** Colour that marks places too thin to last, in the preview. */
export const INLAY_THIN_COLOR = '#ff9500'

/** The finished piece as it will look: every part in its colour, in place, with the piece numbers. For the preview only. */
export function inlayPreview(made: Inlay, showNumbers: boolean): FlatGroup {
  const children: FlatNode[] = made.parts.map((part) => ({
    type: 'path',
    subpaths: regionToSubpaths(part.finished),
    style: { fill: part.color, stroke: '#2b2f36', strokeWidth: 0.12, fillRule: 'nonzero', opacity: 1, extra: {} }
  }))
  const thin = unite(made.thinBase, ...made.parts.map((p) => p.thin))
  if (thin.length > 0) {
    children.push({ type: 'path', subpaths: regionToSubpaths(thin), style: { fill: INLAY_THIN_COLOR, stroke: INLAY_THIN_COLOR, strokeWidth: 0.2, fillRule: 'nonzero', opacity: 0.75, extra: {} } })
  }
  if (showNumbers) {
    const marks = numbers(made.parts.flatMap((p) => p.pieces), null)
    // a light line under a dark one, so the digits read on any colour
    children.push({ type: 'path', subpaths: marks, style: { fill: null, stroke: '#ffffff', strokeWidth: 0.7, fillRule: 'nonzero', opacity: 0.9, extra: { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } } })
    children.push({ type: 'path', subpaths: marks, style: { fill: null, stroke: '#14161a', strokeWidth: 0.25, fillRule: 'nonzero', opacity: 1, extra: { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } } })
  }
  return { type: 'group', children }
}
