/**
 * Preflight: what in a drawing will not engrave the way it looks, found before
 * the file is saved. The reader (svg/flatten.ts) already reports what it had to
 * skip or change; these are the checks of what it read.
 *
 * The artwork is looked at in millimetres at the size it is engraved. Every
 * finding says where it is, as outlines to draw over the artwork.
 *
 * What a laser does with a drawing, as far as these checks go:
 * - every filled shape is engraved, whatever its colour and whatever lies on top of it;
 * - a stroke is followed once along its middle, as a thin line, whatever width it is drawn at;
 * - nothing narrower than the beam can be drawn.
 */

import type { Pt, Subpath } from '../bezier/cubic'
import { CURVE_TOLERANCE, type Region, doubled, grow, joinsOf, overlap, overlapBox, piecesOf, regionArea, regionBounds, regionOf, subtract, unite } from '../shape/region'
import { applyMatrix } from '../svg/transform'
import type { FlatGroup, FlatImage, FlatNode, FlatPath, Rect } from '../svg/types'

export type FindingKind = 'background' | 'duplicate' | 'overlap' | 'open-fill' | 'thin' | 'image' | 'stroke'

export interface Finding {
  kind: FindingKind
  /** warn: the engraving will differ from the drawing. note: how the laser will take it, for the user to know. */
  level: 'warn' | 'note'
  /** how many shapes or places */
  count: number
  /** where: closed outlines over the artwork, in its own millimetres. No more than MAX_MARKS of them. */
  marks: Pt[][]
  /** thin: the narrowest line the laser draws. stroke: the narrowest stroke drawn */
  narrowest?: number
  /** stroke: the widest stroke drawn */
  widest?: number
  /** thin: how large the artwork is on the tumbler where it is smallest, 1 being as drawn; only given when not 1 */
  scale?: number
  /** image: the lowest resolution found, in pixels per inch at the engraved size */
  dpi?: number
  /** image: the resolution below which a picture is reported */
  wanted?: number
}

export interface Preflight {
  findings: Finding[]
  /** the artwork has too many shapes to look for overlaps and thin parts in */
  partial: boolean
}

export interface PreflightOptions {
  /** the narrowest line the laser can draw, in millimetres */
  minLine: number
  /** pixels per inch the file is made at; pictures are measured against it */
  dpi: number
  /**
   * How large the artwork is on the tumbler at a point of the drawing, 1 being as drawn.
   * Left out, it is as drawn everywhere.
   */
  scaleAt?: ((x: number, y: number) => number) | null
  /** the pixels of a picture, when they are known */
  pixelsOf?: (image: FlatImage) => { width: number; height: number } | null
  /**
   * For artwork that goes right round a tumbler: its width. The left edge (x = 0)
   * carries on at the right edge, so a part that is thin only because that edge
   * cuts it is whole on the tumbler, and is not reported.
   */
  wrapWidth?: number
}

/** A finding lists no more places than this; its count is still the full number. */
export const MAX_MARKS = 200
/** Above this many curve segments in filled shapes, overlaps and thin parts are not looked for. */
export const MAX_SEGMENTS = 120000
/** A picture is reported below this resolution, or below half of what the file is made at if that is lower. */
export const IMAGE_DPI = 150

const ORDER: FindingKind[] = ['background', 'duplicate', 'overlap', 'open-fill', 'thin', 'image', 'stroke']

export type Leaf = FlatPath | FlatImage

/** Everything drawn in a group, in the order it is drawn. */
export function leaves(group: FlatGroup): Leaf[] {
  const out: Leaf[] = []
  const visit = (n: FlatNode): void => {
    if (n.type === 'group') n.children.forEach(visit)
    else out.push(n)
  }
  visit(group)
  return out
}

export const filled = (n: FlatPath): boolean => !!n.style.fill
export const stroked = (n: FlatPath): boolean => !!n.style.stroke && n.style.strokeWidth > 0

export function boxRing(b: Rect): Pt[] {
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
    { x: b.x, y: b.y + b.height }
  ]
}

function boxOf(points: Pt[], pad = 0): Rect | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return minX <= maxX ? { x: minX - pad, y: minY - pad, width: maxX - minX + 2 * pad, height: maxY - minY + 2 * pad } : null
}

function subpathPoints(sp: Subpath): Pt[] {
  const points = [sp.start]
  for (const seg of sp.segs) points.push(seg.c1, seg.c2, seg.p)
  return points
}

/** A box that holds a path: its control points, and half its line width around them. */
function pathBox(n: FlatPath): Rect | null {
  return boxOf(n.subpaths.flatMap(subpathPoints), stroked(n) ? n.style.strokeWidth / 2 : 0)
}

const frameOf = (image: FlatImage): Pt[] => boxRing({ x: 0, y: 0, width: 1, height: 1 }).map((p) => applyMatrix(image.matrix, p))

function union(a: Rect | null, b: Rect | null): Rect | null {
  if (!a || !b) return a ?? b
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
}

/** Shapes can only be the same when they are built the same way: this many parts, of this many curves. */
function buildKey(node: Leaf): string {
  if (node.type === 'image') return `i${node.href.length}:${node.href.slice(-48)}`
  return node.subpaths.map((sp) => `${sp.closed ? 'z' : 'o'}${sp.segs.length}`).join(',')
}

/** Closer than this, in millimetres, two points are the same point. */
const SAME = 0.01

const near = (a: Pt, b: Pt): boolean => Math.abs(a.x - b.x) <= SAME && Math.abs(a.y - b.y) <= SAME

/** Whether two shapes built the same way lie on each other point for point. */
function sameShape(a: Leaf, b: Leaf): boolean {
  if (a.type === 'image' || b.type === 'image') {
    return a.type === 'image' && b.type === 'image' && a.href === b.href && a.matrix.every((v, i) => Math.abs(v - b.matrix[i]) <= SAME)
  }
  return a.subpaths.every((sp, i) => {
    const other = b.subpaths[i]
    return near(sp.start, other.start) && sp.segs.every((seg, k) => near(seg.p, other.segs[k].p) && near(seg.c1, other.segs[k].c1) && near(seg.c2, other.segs[k].c2))
  })
}

/**
 * Shapes that lie exactly on an earlier one and are drawn the same way, filled on
 * filled or line on line. A fill with a separate line around it is not a duplicate.
 */
export function findDuplicates(nodes: Leaf[]): Set<Leaf> {
  const seen = new Map<string, { node: Leaf; fill: boolean; stroke: boolean; image: boolean }[]>()
  const extra = new Set<Leaf>()
  for (const node of nodes) {
    const fill = node.type === 'path' && filled(node)
    const stroke = node.type === 'path' && stroked(node)
    const image = node.type === 'image'
    if (!fill && !stroke && !image) continue
    const key = buildKey(node)
    const alike = seen.get(key) ?? []
    if (alike.length === 0) seen.set(key, alike)
    const before = alike.find((other) => sameShape(other.node, node))
    if (!before) {
      alike.push({ node, fill, stroke, image })
      continue
    }
    if ((fill && before.fill) || (stroke && before.stroke) || (image && before.image)) extra.add(node)
    before.fill ||= fill
    before.stroke ||= stroke
    before.image ||= image
  }
  return extra
}

/** Whether a part of a filled path is left open: its ends do not meet and it is not closed. */
export function leftOpen(sp: Subpath): boolean {
  if (sp.closed || sp.segs.length < 2) return false
  const end = sp.segs[sp.segs.length - 1].p
  return Math.hypot(end.x - sp.start.x, end.y - sp.start.y) > 0.01
}

/** Parts of a path that are filled but not closed, with the gap between their ends. */
function openFills(n: FlatPath): { box: Rect; gap: [Pt, Pt] }[] {
  if (!filled(n)) return []
  const out: { box: Rect; gap: [Pt, Pt] }[] = []
  for (const sp of n.subpaths) {
    if (!leftOpen(sp)) continue
    const box = boxOf(subpathPoints(sp))
    if (box) out.push({ box, gap: [sp.segs[sp.segs.length - 1].p, sp.start] })
  }
  return out
}

function ringLength(ring: Pt[]): number {
  let length = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    length += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return length
}

/**
 * About how wide a thin piece is. A long strip is twice its area over the length of its edge
 * wide, a round dot four times: the rounder the piece, the nearer to the dot.
 */
export function widthOf(piece: Region): number {
  const area = regionArea(piece)
  const edge = piece.reduce((n, ring) => n + ringLength(ring), 0)
  if (!(edge > 0)) return 0
  const round = Math.min(1, (4 * Math.PI * area) / (edge * edge))
  return ((2 + 2 * round) * area) / edge
}

/**
 * Shape maths keeps three decimals of a millimetre. Shrinking a shape and growing it back leaves
 * slivers of about that width along its edges, which are no part of the drawing: along a long
 * edge they add up to an area that would otherwise count as a thin part, by themselves or with
 * the point of a corner they hang on. What is lost is shrunk by this much and grown back, which
 * takes away whatever is no wider than twice that.
 */
const SLIVER = 0.002

/**
 * Parts of the filled area narrower than a width, as far as they matter: what is
 * lost when the area is shrunk by half the width and grown back. Every sharp corner
 * loses its point that way and nothing is wrong with it, so a part counts when it
 * is a neck between two wider parts, a long tongue, or a whole shape of its own.
 */
export function thinDetails(fills: Region, width: number): Region[] {
  if (!(width > 0) || fills.length === 0) return []
  const opened = grow(grow(fills, -width / 2), width / 2)
  const rough = subtract(fills, opened)
  if (rough.length === 0) return []
  const lost = grow(grow(rough, -SLIVER), SLIVER)
  if (lost.length === 0) return []
  const unit = width * width
  const reach = Math.max(0.02, width * 0.2)
  const pieces = piecesOf(lost)
  const areas = pieces.map(regionArea)
  // only a piece of a middling size has to be looked at more closely: how it joins the wide part
  const unsure = pieces.flatMap((_, i) => (areas[i] >= 0.2 * unit && areas[i] <= 2.5 * unit ? [i] : []))
  const joins = joinsOf(unsure.map((i) => pieces[i]), reach, opened)
  const joinsAt = new Map(unsure.map((i, k) => [i, joins[k]]))
  return pieces.filter((_, i) => {
    const area = areas[i]
    if (area < 0.2 * unit) return false
    if (area > 2.5 * unit) return true
    const n = joinsAt.get(i) ?? 0
    // a point joins the wide part in one place, a neck in two, a shape of its own in none
    return n !== 1 && (n === 0 || area > 0.3 * unit)
  })
}

interface Band {
  y0: number
  y1: number
  scale: number
}

/** The artwork cut into bands from top to bottom, in each of which it is about equally large on the tumbler. */
function scaleBands(box: Rect, scaleAt: PreflightOptions['scaleAt']): Band[] {
  const whole = { y0: box.y, y1: box.y + box.height, scale: 1 }
  if (!scaleAt || !(box.height > 0)) return [whole]
  const ROWS = 24
  const rows: Band[] = []
  for (let i = 0; i < ROWS; i++) {
    const y0 = box.y + (box.height * i) / ROWS
    const y1 = box.y + (box.height * (i + 1)) / ROWS
    let scale = Infinity
    for (let k = 0; k <= 4; k++) {
      for (const y of [y0, y1]) {
        const v = scaleAt(box.x + (box.width * k) / 4, y)
        if (Number.isFinite(v) && v > 0) scale = Math.min(scale, v)
      }
    }
    rows.push({ y0, y1, scale: Number.isFinite(scale) ? scale : 1 })
  }
  // rows that differ by less than a twentieth go together, at the smaller size
  const bands: Band[] = []
  let first = rows[0].scale
  for (const row of rows) {
    const last = bands[bands.length - 1]
    if (last && Math.max(first, row.scale) / Math.min(first, row.scale, last.scale) <= 1.05) {
      last.y1 = row.y1
      last.scale = Math.min(last.scale, row.scale)
    } else {
      bands.push({ ...row })
      first = row.scale
    }
  }
  return bands
}

/** A thin part of the filled area, with the width it was measured against where it lies. */
export interface ThinPlace {
  place: Region
  /** the narrowest line the laser draws there, in the artwork's millimetres */
  width: number
}

/** Thin parts of the filled area, each measured at the size it has on the tumbler where it lies. */
function findThin(fills: Region, minLine: number, scaleAt: PreflightOptions['scaleAt']): { places: ThinPlace[]; scale: number } {
  const box = regionBounds(fills)
  if (!box) return { places: [], scale: 1 }
  const bands = scaleBands(box, scaleAt)
  const smallest = bands.reduce((m, b) => Math.min(m, b.scale), Infinity)
  // Nothing is thin anywhere when nothing is thin where the artwork is smallest.
  const coarse = thinDetails(fills, minLine / smallest)
  if (coarse.length === 0 || bands.length === 1) return { places: coarse.map((place) => ({ place, width: minLine / smallest })), scale: smallest }
  const places: ThinPlace[] = []
  for (const band of bands) {
    const width = minLine / band.scale
    // some of the artwork beyond the band is looked at with it, so that the cut makes nothing look thin
    const m = 3 * width
    const rect = (pad: number): Rect => ({ x: box.x - m, y: band.y0 - pad, width: box.width + 2 * m, height: band.y1 - band.y0 + 2 * pad })
    for (const piece of thinDetails(overlapBox(fills, rect(m)), width)) {
      const inBand = overlap(piece, [boxRing(rect(0))])
      if (regionArea(inBand) > 0.2 * width * width) places.push({ place: inBand, width })
    }
  }
  return { places, scale: smallest }
}

const outerOf = (piece: Region): Pt[] => piece[0]

/**
 * The filled area of a wrap with a strip of what lies at one edge added beyond
 * the other, as it is on the tumbler, where the two edges meet.
 */
function acrossJoin(fills: Region, wrapWidth: number, strip: number): Region {
  const box = regionBounds(fills)
  if (!box) return fills
  const rect = (x: number): Region => [boxRing({ x, y: box.y - 1, width: strip, height: box.height + 2 })]
  const moved = (region: Region, dx: number): Region => region.map((ring) => ring.map((p) => ({ x: p.x + dx, y: p.y })))
  const atLeft = overlap(fills, rect(0))
  const atRight = overlap(fills, rect(wrapWidth - strip))
  if (atLeft.length === 0 && atRight.length === 0) return fills
  return unite(fills, moved(atLeft, wrapWidth), moved(atRight, -wrapWidth))
}

/** How closely curves are followed: enough to tell a line just over the laser's width from one just under it. */
export function fillTolerance(minLine: number): number {
  return Math.min(CURVE_TOLERANCE, minLine / 25)
}

/** A box that holds everything that is drawn: the paths with a fill or a line, and the pictures. */
export function drawnBox(paths: FlatPath[], images: FlatImage[]): Rect | null {
  let all: Rect | null = null
  for (const n of paths) if (filled(n) || stroked(n)) all = union(all, pathBox(n))
  for (const n of images) all = union(all, boxOf(frameOf(n)))
  return all
}

/**
 * The filled rectangle that lies behind a whole design, as its place among the filled areas, or
 * -1 when there is none. `all` holds everything drawn, and `drawn` is how many things that is: a
 * rectangle that is the whole drawing is the design itself.
 */
export function backgroundAmong(regions: Region[], all: Rect | null, drawn: number): number {
  if (!all || drawn <= 1) return -1
  return regions.findIndex((region) => {
    const box = regionBounds(region)
    if (!box || box.width < 0.97 * all.width || box.height < 0.97 * all.height) return false
    return regionArea(region) >= 0.97 * box.width * box.height
  })
}

/** The places where filled areas lie on each other, as far as they matter: the laser would burn them twice. */
export function overlapPlaces(regions: Region[], minLine: number): Region[] {
  if (regions.length < 2) return []
  const sliver = Math.max(0.02, minLine / 4)
  const twice = grow(grow(doubled(regions), -sliver), sliver)
  return piecesOf(twice).filter((piece) => regionArea(piece) > Math.max(0.05, 2 * minLine * minLine))
}

/**
 * The parts of the whole filled area that are thinner than the laser's line, at the size they
 * have on the tumbler. For a wrap right round, what the seam cuts is looked at as it is on the
 * tumbler, where the two edges meet.
 */
export function thinPlaces(fills: Region, minLine: number, options: Pick<PreflightOptions, 'scaleAt' | 'wrapWidth'>): { places: ThinPlace[]; scale: number } {
  const wrap = options.wrapWidth !== undefined && options.wrapWidth > 0 ? options.wrapWidth : 0
  const thin = findThin(wrap > 0 ? acrossJoin(fills, wrap, Math.min(wrap / 4, 2 + 20 * minLine)) : fills, minLine, options.scaleAt)
  if (wrap <= 0) return thin
  // what was found in the strips added beyond the edges belongs to the other edge, where it is found too
  const sheet: Region = [boxRing({ x: 0, y: -1e6, width: wrap, height: 2e6 })]
  const places = thin.places.map((t) => ({ ...t, place: overlap(t.place, sheet) })).filter((t) => regionArea(t.place) > 0.2 * minLine * minLine)
  return { places, scale: thin.scale }
}

export function preflight(group: FlatGroup, options: PreflightOptions): Preflight {
  const minLine = options.minLine > 0 ? options.minLine : 0.1
  const nodes = leaves(group)
  const found = new Map<FindingKind, Finding>()
  const add = (kind: FindingKind, level: Finding['level'], count: number, marks: Pt[][], more: Partial<Finding> = {}): void => {
    if (count > 0) found.set(kind, { kind, level, count, marks: marks.slice(0, MAX_MARKS), ...more })
  }

  // 1. The same shape stacked twice.
  const extra = findDuplicates(nodes)
  add(
    'duplicate',
    'warn',
    extra.size,
    [...extra].flatMap((n) => {
      const box = n.type === 'image' ? boxOf(frameOf(n)) : pathBox(n)
      return box ? [boxRing(box)] : []
    })
  )

  // What is drawn, and how large it all is.
  const paths = nodes.filter((n): n is FlatPath => n.type === 'path' && !extra.has(n))
  const images = nodes.filter((n): n is FlatImage => n.type === 'image' && !extra.has(n))
  const all = drawnBox(paths, images)

  // 2. Lines: followed once, whatever width they are drawn at.
  const lines = paths.filter(stroked)
  if (lines.length > 0) {
    const widths = lines.map((n) => n.style.strokeWidth)
    add(
      'stroke',
      'note',
      lines.length,
      lines.flatMap((n) => {
        const box = pathBox(n)
        return box ? [boxRing(box)] : []
      }),
      { narrowest: Math.min(...widths), widest: Math.max(...widths) }
    )
  }

  // 3. Filled, but not closed.
  const open = paths.flatMap(openFills)
  add(
    'open-fill',
    'warn',
    open.length,
    open.flatMap((o) => [boxRing(o.box), o.gap])
  )

  // 4. Pictures with too few pixels for their size.
  const wanted = Math.min(IMAGE_DPI, options.dpi / 2)
  const coarse: { image: FlatImage; dpi: number }[] = []
  for (const image of images) {
    const px = options.pixelsOf?.(image)
    if (!px || !(px.width > 0) || !(px.height > 0)) continue
    const [a, b, c, d] = image.matrix
    const w = Math.hypot(a, b)
    const h = Math.hypot(c, d)
    if (!(w > 0) || !(h > 0)) continue
    const dpi = Math.min(px.width / w, px.height / h) * 25.4
    if (dpi < wanted - 0.5) coarse.push({ image, dpi })
  }
  if (coarse.length > 0) {
    add(
      'image',
      'warn',
      coarse.length,
      coarse.map((c) => frameOf(c.image)),
      { dpi: Math.min(...coarse.map((c) => c.dpi)), wanted }
    )
  }

  // The checks from here on work with the filled areas themselves.
  const fills = paths.filter(filled)
  const segments = fills.reduce((n, p) => n + p.subpaths.reduce((m, sp) => m + sp.segs.length, 0), 0)
  if (fills.length === 0 || segments > MAX_SEGMENTS) return { findings: ORDER.flatMap((k) => found.get(k) ?? []), partial: fills.length > 0 }
  const closely = fillTolerance(minLine)
  let regions = fills.map((n) => ({ node: n, region: regionOf(n.subpaths, n.style.fillRule, closely) })).filter((r) => r.region.length > 0)

  // 5. A filled rectangle behind the whole design would be engraved from edge to edge.
  const back = regions[backgroundAmong(regions.map((r) => r.region), all, regions.length + lines.length + images.length)]
  if (back) {
    const box = regionBounds(back.region)
    add('background', 'warn', 1, box ? [boxRing(box)] : [])
    regions = regions.filter((r) => r !== back)
  }

  // 6. Filled shapes that lie on each other: the laser engraves each, so the crossing burns twice.
  const crossings = overlapPlaces(regions.map((r) => r.region), minLine)
  add('overlap', 'warn', crossings.length, crossings.map(outerOf))

  // 7. Parts thinner than the laser's line, at the size they have on the tumbler.
  if (regions.length > 0) {
    const thin = thinPlaces(unite(...regions.map((r) => r.region)), minLine, options)
    add('thin', 'warn', thin.places.length, thin.places.map((t) => outerOf(t.place)), { narrowest: minLine, ...(Math.abs(thin.scale - 1) > 0.03 ? { scale: thin.scale } : {}) })
  }

  return { findings: ORDER.flatMap((k) => found.get(k) ?? []), partial: false }
}

/** How many of the findings are warnings. */
export function warningCount(check: Preflight | null): number {
  return check ? check.findings.filter((f) => f.level === 'warn').length : 0
}
