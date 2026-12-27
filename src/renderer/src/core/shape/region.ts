/**
 * Regions: flat shapes as closed rings of straight segments, which is what
 * growing, shrinking and joining shapes need. Curves are cut into short
 * straight pieces on the way in. Outer rings and holes are told apart by the
 * direction they run, as the Clipper library returns them.
 *
 * This is the one place that knows about Clipper. Everything that offsets or
 * joins shapes (cut outlines, inlays, stencil bridges, layers) goes through it.
 */

import { ClipType, ClipperD, EndType, FillRule, JoinType, areaD, booleanOpD, inflatePathsD } from 'clipper2-ts'
import { type Pt, type Subpath, cubicsOf, evalCubic, lineSeg } from '../bezier/cubic'
import { applyMatrix } from '../svg/transform'
import type { FlatGroup, FlatNode, Rect } from '../svg/types'
import { BoxIndex, boxOfPoints, boxesMeet, cellFor, paddedBox } from './boxIndex'

export type Ring = Pt[]
/** Rings that together bound an area: outer rings, and holes running the other way. */
export type Region = Ring[]

/** Clipper works in whole numbers; this many decimals of a millimetre are kept. */
const PRECISION = 3
/** How far a straight piece may stray from the true curve, in millimetres. */
export const CURVE_TOLERANCE = 0.02

/** A subpath as a run of points, its curves cut finely enough to stay within the tolerance. */
export function flattenSubpath(sp: Subpath, tolerance = CURVE_TOLERANCE): Pt[] {
  const out: Pt[] = [{ x: sp.start.x, y: sp.start.y }]
  for (const c of cubicsOf(sp)) {
    // Wang's bound on the pieces a cubic needs
    const m = Math.max(Math.hypot(c[0].x - 2 * c[1].x + c[2].x, c[0].y - 2 * c[1].y + c[2].y), Math.hypot(c[1].x - 2 * c[2].x + c[3].x, c[1].y - 2 * c[2].y + c[3].y))
    const n = Math.max(1, Math.ceil(Math.sqrt((0.75 * m) / tolerance)))
    for (let i = 1; i <= n; i++) out.push(i === n ? { x: c[3].x, y: c[3].y } : evalCubic(c, i / n))
  }
  return out
}

function rule(r: 'nonzero' | 'evenodd'): FillRule {
  return r === 'evenodd' ? FillRule.EvenOdd : FillRule.NonZero
}

/** The area that filled subpaths cover, as a clean region. */
export function regionOf(subpaths: Subpath[], fillRule: 'nonzero' | 'evenodd' = 'nonzero', tolerance = CURVE_TOLERANCE): Region {
  const rings = subpaths.map((sp) => flattenSubpath(sp, tolerance)).filter((r) => r.length >= 3)
  return booleanOpD(ClipType.Union, rings, null, rule(fillRule), PRECISION)
}

/** The area rings enclose, filled even-odd: a ring inside another is a hole, whichever way either runs. */
export function evenOddRegion(rings: Ring[]): Region {
  return booleanOpD(ClipType.Union, rings.filter((r) => r.length >= 3), null, FillRule.EvenOdd, PRECISION)
}

/**
 * A ring turned to run the way outer rings do. Rings from elsewhere run
 * either way, and `unite` counts one that runs backwards against the others.
 */
export function outward(ring: Ring): Ring {
  return areaD(ring) < 0 ? [...ring].reverse() : ring
}

/** Everything covered by any of the regions. */
export function unite(...regions: Region[]): Region {
  return booleanOpD(ClipType.Union, regions.flat(), null, FillRule.NonZero, PRECISION)
}

/** The first region with the second taken out of it. */
export function subtract(a: Region, b: Region): Region {
  return booleanOpD(ClipType.Difference, a, b, FillRule.NonZero, PRECISION)
}

/** Where the two regions overlap. */
export function overlap(a: Region, b: Region): Region {
  return booleanOpD(ClipType.Intersection, a, b, FillRule.NonZero, PRECISION)
}

/**
 * The part of a clean region inside a box: `overlap` with the box, for a region as the functions
 * here return them, whose rings do not cross. Only the rings that the edge of the box cuts are
 * worked on; those wholly inside are taken as they are and those wholly beyond are left out,
 * which is most of them when artwork of thousands of shapes is cut into bands.
 */
export function overlapBox(region: Region, box: Rect): Region {
  const x1 = box.x + box.width
  const y1 = box.y + box.height
  const inside: Region = []
  const cut: Region = []
  for (const ring of region) {
    const b = boxOfPoints(ring)
    if (!b || b.x > x1 || b.y > y1 || b.x + b.width < box.x || b.y + b.height < box.y) continue
    if (b.x >= box.x && b.y >= box.y && b.x + b.width <= x1 && b.y + b.height <= y1) inside.push(ring)
    else cut.push(ring)
  }
  if (cut.length === 0) return inside
  const frame: Ring = [
    { x: box.x, y: box.y },
    { x: x1, y: box.y },
    { x: x1, y: y1 },
    { x: box.x, y: y1 }
  ]
  return [...inside, ...overlap(cut, [frame])]
}

/** The box round a ring, worked out once: rings are not changed after they are made. */
const ringBoxes = new WeakMap<Ring, Rect | null>()
function boxOfRing(ring: Ring): Rect | null {
  let box = ringBoxes.get(ring)
  if (box === undefined) {
    box = boxOfPoints(ring)
    ringBoxes.set(ring, box)
  }
  return box
}

/** The rings of a region whose boxes meet a box, and the rest. */
function ringsNear(region: Region, box: Rect): { near: Region; far: Region } {
  const near: Region = []
  const far: Region = []
  for (const ring of region) {
    const b = boxOfRing(ring)
    if (b && boxesMeet(b, box)) near.push(ring)
    else far.push(ring)
  }
  return { near, far }
}

/**
 * `subtract(region, shape)` for a clean region, worked out only on the rings that come near the
 * shape. A region built up from thousands of shapes, one at a time, is slow when every step goes
 * through all of it again; the rings far from the shape are the same before and after.
 *
 * (A hole lies in the box of the ring it is a hole of. So a ring is never taken without the ring
 * around it, and a hole left out is one the shape does not reach: it still counts out of
 * whatever its ring has become.)
 */
export function subtractNear(region: Region, shape: Region): Region {
  const box = regionBounds(shape)
  if (!box || region.length === 0) return region
  const { near, far } = ringsNear(region, box)
  if (near.length === 0) return region
  return far.length === 0 ? subtract(near, shape) : [...far, ...subtract(near, shape)]
}

/** `unite(region, shape)` for two clean regions, worked out only on the rings that come near the shape. */
export function uniteNear(region: Region, shape: Region): Region {
  const box = regionBounds(shape)
  if (!box) return region
  if (region.length === 0) return shape
  const { near, far } = ringsNear(region, box)
  if (near.length === 0) return [...region, ...shape]
  return far.length === 0 ? unite(near, shape) : [...far, ...unite(near, shape)]
}

/**
 * The parts of lines that lie inside a region, as open lines. A closed line
 * is given with its first point again at its end.
 */
export function linesWithin(lines: Pt[][], region: Region): Pt[][] {
  const paths = lines.filter((line) => line.length >= 2)
  if (paths.length === 0 || region.length === 0) return []
  const clipper = new ClipperD(PRECISION)
  clipper.addOpenSubjectPaths(paths)
  clipper.addClipPaths(region)
  const closed: Ring[] = []
  const open: Pt[][] = []
  clipper.execute(ClipType.Intersection, FillRule.NonZero, closed, open)
  return open
}

/**
 * What two or more of the regions cover. Each region has to be clean, as the
 * functions here return them, so that it counts once wherever it lies.
 */
export function doubled(regions: Region[]): Region {
  const all = regions.filter((r) => r.length > 0).flat()
  const box = regionBounds(all)
  if (!box || regions.length < 2) return []
  // A frame around everything, running the way holes do, takes one from every count: what is still inside was covered twice.
  const m = 1
  const frame: Ring = [
    { x: box.x - m, y: box.y - m },
    { x: box.x + box.width + m, y: box.y - m },
    { x: box.x + box.width + m, y: box.y + box.height + m },
    { x: box.x - m, y: box.y + box.height + m }
  ]
  if (areaD(frame) > 0) frame.reverse()
  return booleanOpD(ClipType.Union, [...all, frame], null, FillRule.Positive, PRECISION)
}

/** Grow a region outward by a distance, with round corners. A negative distance shrinks it. */
export function grow(region: Region, distance: number, tolerance = CURVE_TOLERANCE): Region {
  if (distance === 0) return unite(region)
  return inflatePathsD(region, distance, JoinType.Round, EndType.Polygon, 2, PRECISION, tolerance)
}

/** The area a stroked line covers. */
export function strokeRegion(points: Pt[], closed: boolean, width: number, roundCaps = false, tolerance = CURVE_TOLERANCE): Region {
  if (!(width > 0) || points.length < 2) return []
  const end = closed ? EndType.Joined : roundCaps ? EndType.Round : EndType.Butt
  return inflatePathsD([points], width / 2, JoinType.Round, end, 2, PRECISION, tolerance)
}

/**
 * The area that many lines of one width cover together, in one pass. Open and
 * closed lines go in separate calls. Corners are round, or pointed up to twice
 * the width and cut off beyond that.
 */
export function strokeAll(lines: Pt[][], closed: boolean, width: number, corners: 'round' | 'pointed' = 'round', roundCaps = true, tolerance = CURVE_TOLERANCE): Region {
  const paths = lines.filter((points) => points.length >= 2)
  if (!(width > 0) || paths.length === 0) return []
  const end = closed ? EndType.Joined : roundCaps ? EndType.Round : EndType.Butt
  return inflatePathsD(paths, width / 2, corners === 'pointed' ? JoinType.Miter : JoinType.Round, end, 4, PRECISION, tolerance)
}

/** Net area: holes count against it. */
export function regionArea(region: Region): number {
  return Math.abs(region.reduce((a, ring) => a + areaD(ring), 0))
}

/** Only the outer rings, which fills every hole. */
export function withoutHoles(region: Region): Region {
  return region.filter((ring) => areaD(ring) > 0)
}

export function holesOf(region: Region): Region {
  return region.filter((ring) => areaD(ring) < 0)
}

export function ringArea(ring: Ring): number {
  return Math.abs(areaD(ring))
}

/** Whether a point lies inside a ring, whichever way the ring runs. */
export function ringContains(ring: Ring, p: Pt): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/**
 * Whether a ring lies inside another. The rings of a clean region do not cross, but they may
 * touch, and a point where they touch counts either way: so a few points are asked about.
 */
function ringInside(inner: Ring, outer: Ring): boolean {
  const n = inner.length
  const asked = n <= 5 ? inner : [0, 1, 2, 3, 4].map((k) => inner[Math.floor((k * n) / 5)])
  let inside = 0
  for (const p of asked) if (ringContains(outer, p)) inside++
  return 2 * inside > asked.length
}

/**
 * The separate pieces of a region: each outer ring with the holes that lie in
 * it. A shape inside a hole of another is a piece of its own.
 */
export function piecesOf(region: Region): Region[] {
  // Areas and boxes are worked out once: a fine pattern or a traced picture has tens of thousands of rings.
  const outers: { ring: Ring; area: number; box: Rect }[] = []
  const holes: Ring[] = []
  for (const ring of region) {
    if (ring.length < 3) continue
    const area = areaD(ring)
    const box = area !== 0 ? boxOfPoints(ring) : null
    if (area > 0 && box) outers.push({ ring, area, box })
    else if (area < 0) holes.push(ring)
  }
  outers.sort((a, b) => a.area - b.area)
  const pieces = outers.map((o) => [o.ring])
  if (holes.length === 0) return pieces
  // the outer rings are in a grid, so that a hole is held against those round it only
  const boxes = outers.map((o) => o.box)
  const index = new BoxIndex(cellFor(boxes))
  boxes.forEach((box, i) => index.add(i, box))
  for (const hole of holes) {
    const p = hole[0]
    // the smallest outer ring around the hole is the one it belongs to
    let at = -1
    for (const i of index.meeting({ x: p.x, y: p.y, width: 0, height: 0 })) {
      if ((at < 0 || i < at) && ringInside(hole, outers[i].ring)) at = i
    }
    if (at < 0) {
      // A hole that follows the edge of its ring so closely that no point of it is clear of the edge: the
      // smallest ring whose box holds the hole's. (Left out, the ring would count as filled right through.)
      const within = boxOfPoints(hole)
      if (within) {
        for (const i of index.meeting(within)) {
          const b = outers[i].box
          const holds = b.x <= within.x + 1e-6 && b.y <= within.y + 1e-6 && b.x + b.width >= within.x + within.width - 1e-6 && b.y + b.height >= within.y + within.height - 1e-6
          if ((at < 0 || i < at) && holds) at = i
        }
      }
    }
    if (at >= 0) pieces[at].push(hole)
  }
  return pieces
}

/**
 * In how many separate places each piece, grown by `reach`, lies on a region.
 *
 * Artwork of many shapes loses thousands of small pieces, and holding each against the whole
 * region takes minutes. So pieces that keep clear of one another are asked about together, in
 * one step for all of them, and only against the rings of the region that come near them.
 */
export function joinsOf(pieces: Region[], reach: number, region: Region): number[] {
  const counts = pieces.map(() => 0)
  if (pieces.length === 0 || region.length === 0) return counts
  // a grown piece stays inside its box made larger by the reach, and a little for the rounding
  const pad = reach + 0.01
  const boxes = pieces.map((piece) => paddedBox(regionBounds(piece) ?? { x: 0, y: 0, width: 0, height: 0 }, pad))
  const cell = cellFor(boxes)

  // Pieces whose boxes keep clear of each other go into one batch: what is found in a box then belongs to its piece alone.
  const batches: { members: number[]; index: BoxIndex }[] = []
  boxes.forEach((box, i) => {
    let batch = batches.find((b) => !b.index.meets(box))
    if (!batch) {
      batch = { members: [], index: new BoxIndex(cell) }
      batches.push(batch)
    }
    batch.members.push(i)
    batch.index.add(i, box)
  })

  const ringBoxes = region.map((ring) => boxOfPoints(ring))
  const rings = new BoxIndex(cellFor(ringBoxes.flatMap((b) => (b ? [b] : []))))
  ringBoxes.forEach((box, i) => {
    if (box) rings.add(i, box)
  })

  for (const batch of batches) {
    const near = new Set<number>()
    for (const i of batch.members) for (const r of rings.meeting(boxes[i])) near.add(r)
    if (near.size === 0) continue
    const grown = grow(
      batch.members.flatMap((i) => pieces[i]),
      reach
    )
    // the rings in the order the region has them, so that the answer does not depend on how they were found
    const local = [...near].sort((a, b) => a - b).map((r) => region[r])
    for (const part of piecesOf(overlap(grown, local))) {
      const at = part[0][0]
      const point = { x: at.x, y: at.y, width: 0, height: 0 }
      const owner = batch.index.meeting(point).find((i) => boxesMeet(boxes[i], point))
      if (owner !== undefined) counts[owner]++
    }
  }
  return counts
}

/**
 * A point inside the region with at least `clearance` of room to every edge,
 * in the roomiest piece. Null when no place has that much room.
 */
export function roomyPoint(region: Region, clearance: number, tolerance = CURVE_TOLERANCE): Pt | null {
  if (clearance > 0) {
    // A disc of that radius has to fit: a region too small for it is told without shrinking it, which is
    // slow work and adds up when a design is hundreds of small pieces.
    const size = regionBounds(region)
    if (!size || Math.min(size.width, size.height) < 2 * clearance || regionArea(region) < Math.PI * clearance * clearance) return null
  }
  const inner = clearance > 0 ? grow(region, -clearance, tolerance) : unite(region)
  let best: Region | null = null
  let bestArea = 0
  for (const piece of piecesOf(inner)) {
    const area = regionArea(piece)
    if (area > bestArea) {
      best = piece
      bestArea = area
    }
  }
  const box = best ? regionBounds([best[0]]) : null
  if (!best || !box) return null
  // Along a level line through the piece, the middle of the widest stretch inside it. The line is
  // put a little off the middle so that it does not run exactly through corner points.
  const y = box.y + box.height * 0.5173
  const xs: number[] = []
  for (const ring of best) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]
      const b = ring[j]
      if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x))
    }
  }
  xs.sort((a, b) => a - b)
  let from = NaN
  let width = -1
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > width) {
      width = xs[i + 1] - xs[i]
      from = xs[i]
    }
  }
  return width >= 0 ? { x: from + width / 2, y } : null
}

/** A region turned over left to right about the upright line at `axisX`. */
export function mirrorRegion(region: Region, axisX: number): Region {
  // turning a ring over reverses the way it runs, so its points are taken in the other order
  return region.map((ring) => ring.map((p) => ({ x: 2 * axisX - p.x, y: p.y })).reverse())
}

/** A circle as a ring fine enough to stay within the tolerance. */
export function circle(cx: number, cy: number, r: number, tolerance = CURVE_TOLERANCE): Ring {
  const n = Math.max(12, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - tolerance / r))))
  const ring: Ring = []
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n
    ring.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) })
  }
  return ring
}

export function regionBounds(region: Region): Rect | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const ring of region) {
    for (const p of ring) {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x > maxX) maxX = p.x
      if (p.y > maxY) maxY = p.y
    }
  }
  return minX <= maxX ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null
}

/** Rings as closed subpaths of straight lines, for drawing and saving. */
export function regionToSubpaths(region: Region): Subpath[] {
  return region
    .filter((ring) => ring.length >= 3)
    .map((ring) => ({ start: { ...ring[0] }, segs: ring.slice(1).map((p, i) => lineSeg(ring[i], p)), closed: true }))
}

/**
 * The area artwork covers: its fills, its strokes at their width, and the
 * rectangle of each image (a picture's see-through parts are not traced).
 */
export function regionOfArtwork(group: FlatGroup, tolerance = CURVE_TOLERANCE): Region {
  const parts: Region[] = []
  const visit = (n: FlatNode): void => {
    if (n.type === 'group') {
      n.children.forEach(visit)
    } else if (n.type === 'image') {
      parts.push([
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 }
        ].map((p) => applyMatrix(n.matrix, p))
      ])
    } else {
      if (n.style.fill) parts.push(regionOf(n.subpaths, n.style.fillRule, tolerance))
      if (n.style.stroke && n.style.strokeWidth > 0) {
        const round = n.style.extra['stroke-linecap'] === 'round'
        for (const sp of n.subpaths) parts.push(strokeRegion(flattenSubpath(sp, tolerance), sp.closed, n.style.strokeWidth, round, tolerance))
      }
    }
  }
  visit(group)
  return unite(...parts)
}
