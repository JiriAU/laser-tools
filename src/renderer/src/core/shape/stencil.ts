/**
 * Stencils: what is drawn is cut out of a sheet. A part of the sheet that the
 * cut goes all the way around, such as the middle of an O, would fall out, so
 * it is held by bridges: thin strips that are left standing across the cut.
 *
 * A bridge is kept as the line it runs along, from one edge of a cut-out to
 * the other. Its width is given when the stencil is made, so changing the
 * width does not move any bridge.
 */

import type { Pt } from '../bezier/cubic'
import { cutStyle } from '../svg/laser'
import type { FlatGroup, FlatNode, Rect } from '../svg/types'
import { thinAndWide } from './cutOutline'
import { regionToCurves } from './fitCurves'
import { type Region, type Ring, grow, holesOf, joinsOf, overlap, piecesOf, regionArea, regionBounds, regionToSubpaths, ringContains, subtract, unite } from './region'

/** A strip of material left standing across a cut-out, from edge to edge. */
export interface Bridge {
  a: Pt
  b: Pt
}

const along = (p: Pt, u: Pt, t: number): Pt => ({ x: p.x + u.x * t, y: p.y + u.y * t })
const dist = (p: Pt, q: Pt): number => Math.hypot(p.x - q.x, p.y - q.y)

/** The point of a ring nearest to p. */
function nearestOn(ring: Ring, p: Pt): { at: Pt; d: number } {
  let best = Infinity
  let at = ring[0]
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]
    const b = ring[i]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const len2 = ex * ex + ey * ey
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / len2)) : 0
    const x = a.x + ex * t
    const y = a.y + ey * t
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y)
    if (d < best) {
      best = d
      at = { x, y }
    }
  }
  return { at, d: Math.sqrt(best) }
}

/** How far along a ray the first edge of any of the rings lies. Null when the ray meets none. */
function rayHit(rings: Ring[], from: Pt, dir: Pt): number | null {
  let best = Infinity
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j]
      const ex = ring[i].x - a.x
      const ey = ring[i].y - a.y
      const den = dir.x * ey - dir.y * ex
      if (Math.abs(den) < 1e-12) continue
      const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / den
      const s = ((a.x - from.x) * dir.y - (a.y - from.y) * dir.x) / den
      if (t > 1e-6 && s >= 0 && s <= 1 && t < best) best = t
    }
  }
  return Number.isFinite(best) ? best : null
}

/** Whether a point lies in the cut-out: inside its outer edge and in none of its islands. */
function inPiece(piece: Region, p: Pt): boolean {
  return ringContains(piece[0], p) && !piece.slice(1).some((hole) => ringContains(hole, p))
}

/** How far a strip can run on from an edge of the cut-out, up to `most`, and stay in material. */
function clearRun(piece: Region, from: Pt, dir: Pt, most: number): number {
  for (let run = most; run > 0.02; run /= 2) {
    if (!inPiece(piece, along(from, dir, run)) && !inPiece(piece, along(from, dir, run / 2))) return run
  }
  return 0.02
}

/** Points along a ring a set distance apart, each with how far round the ring it lies. */
function walk(ring: Ring, step: number): { at: Pt; t: number }[] {
  const out: { at: Pt; t: number }[] = []
  let t = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const len = dist(a, b)
    const n = Math.max(1, Math.ceil(len / step))
    for (let k = 0; k < n; k++) out.push({ at: { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }, t: t + (len * k) / n })
    t += len
  }
  return out
}

function perimeter(ring: Ring): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) sum += dist(ring[i], ring[(i + 1) % ring.length])
  return sum
}

/** How many islands the cut-outs go around: the middles of an O, an A and a B (two). */
export function countIslands(cut: Region): number {
  return holesOf(unite(cut)).length
}

/**
 * Bridges for every island, placed where the cut around it is narrowest. An
 * island gets `perIsland` of them, spread round it, so that it cannot twist;
 * a tiny island gets one. Where two places are nearly as narrow, the one that
 * makes an upright bridge is taken, as stencil lettering has them.
 *
 * `width` is the width the bridges will have; it only tells how small an
 * island is too small for more than one.
 */
export function placeBridges(cut: Region, perIsland: number, width: number): Bridge[] {
  const bridges: Bridge[] = []
  const wanted = Math.max(1, Math.min(4, Math.round(perIsland)))
  for (const piece of piecesOf(unite(cut))) {
    const outer = piece[0]
    for (const hole of piece.slice(1)) {
      const length = perimeter(hole)
      const samples = walk(hole, Math.max(0.05, Math.min(0.5, length / 300)))
      const box = regionBounds([hole]) ?? { x: 0, y: 0, width: 0, height: 0 }
      const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      const size = Math.max(Math.hypot(box.width, box.height) / 2, 1e-6)
      const reach = samples.map((s) => {
        const near = nearestOn(outer, s.at)
        const u = near.d > 0 ? { x: (near.at.x - s.at.x) / near.d, y: (near.at.y - s.at.y) / near.d } : { x: 0, y: 1 }
        // how far the line of the bridge passes from the middle of the island: one through the middle holds it best
        const off = Math.abs((middle.x - s.at.x) * u.y - (middle.y - s.at.y) * u.x) / size
        return { from: s.at, to: near.at, t: s.t, d: near.d, cost: near.d * (1 + 0.25 * (1 - Math.abs(u.y)) + 0.1 * Math.min(1, off)) }
      })
      // A bridge is as wide as it is: a place is only as good as the worst spot under the strip, which keeps bridges off corners.
      const spread = Math.max(1, Math.round((width / 2 / length) * samples.length))
      const worst = reach.map((_, i) => {
        let cost = 0
        for (let k = -spread; k <= spread; k++) cost = Math.max(cost, reach[(i + k + reach.length * (spread + 1)) % reach.length].cost)
        return cost
      })
      reach.forEach((r, i) => (r.cost = worst[i]))
      const order = reach.map((_, i) => i).sort((i, j) => reach[i].cost - reach[j].cost)
      const count = length < 4 * width ? 1 : wanted
      const apart = length / (count + 1)
      const taken: number[] = []
      for (let n = 0; n < count; n++) {
        const next = order.find((i) => {
          const r = reach[i]
          if (!(r.d > 1e-6)) return false
          if (taken.some((j) => Math.min(Math.abs(r.t - reach[j].t), length - Math.abs(r.t - reach[j].t)) < apart)) return false
          // it has to set out across the cut, not back through the island itself
          const u = { x: (r.to.x - r.from.x) / r.d, y: (r.to.y - r.from.y) / r.d }
          return !ringContains(hole, along(r.from, u, Math.min(0.02, r.d / 2)))
        })
        if (next === undefined) break
        taken.push(next)
        bridges.push({ a: reach[next].from, b: reach[next].to })
      }
    }
  }
  return bridges
}

/**
 * A bridge through a point of a cut-out, straight across it from the nearest
 * edge to the edge opposite. Null when the point is not in a cut-out.
 */
export function bridgeAt(cut: Region, p: Pt): Bridge | null {
  const piece = piecesOf(unite(cut)).find((q) => inPiece(q, p))
  if (!piece) return null
  let near: { at: Pt; d: number } | null = null
  for (const ring of piece) {
    const n = nearestOn(ring, p)
    if (!near || n.d < near.d) near = n
  }
  if (!near || !(near.d > 1e-6)) return null
  const u = { x: (p.x - near.at.x) / near.d, y: (p.y - near.at.y) / near.d }
  const t = rayHit(piece, p, u)
  return t === null ? null : { a: near.at, b: along(p, u, t) }
}

/** Whether a point is on a bridge of this width, give or take `slack`. For picking one with the mouse. */
export function onBridge(bridge: Bridge, width: number, p: Pt, slack = 0): boolean {
  return nearestOn([bridge.a, bridge.b], p).d <= width / 2 + slack
}

export interface StencilOptions {
  /** width of the bridges as they are to come out */
  width: number
  /** kerf of the material: the strips are drawn this much wider, as the beam takes half of it from each side */
  kerf: number
  /** material between cut-outs narrower than this is reported */
  minWidth: number
  /** an edge to cut the stencil out by: this far from the design, with corners of this radius. Null for none. */
  border: { margin: number; radius: number } | null
}

export interface Stencil {
  /** everything that is cut out, with the bridges left standing */
  cut: Region
  /** the bridges themselves */
  strips: Region
  /** how many bridges took effect; one that no longer lies in a cut-out is dropped */
  bridges: number
  /** islands in the design */
  islands: number
  /** islands that are still not held, each as its outline */
  loose: Region
  /** islands held by a single bridge, which can twist */
  single: number
  /** material narrower than the limit, not counting the bridges */
  thin: Region
  /** the edge of the sheet, when one was asked for */
  border: Region | null
  /** the area of the file */
  bounds: Rect
}

/** Throws when nothing is drawn. */
export function stencil(design: Region, bridges: Bridge[], o: StencilOptions): Stencil {
  const pieces = piecesOf(unite(design))
  const box = regionBounds(pieces.map((p) => p[0]))
  if (!box) throw new Error('There is nothing to cut out.')
  if (!(o.width > 0)) throw new Error('The bridges need a width.')

  const half = (o.width + Math.max(0, o.kerf)) / 2
  const strips: Region[] = pieces.map(() => [])
  /** bridges that end on each island, by piece and by the island's place in it */
  const held = pieces.map((p) => p.slice(1).map(() => 0))
  let used = 0
  for (const bridge of bridges) {
    const d = dist(bridge.a, bridge.b)
    if (!(d > 1e-6)) continue
    const u = { x: (bridge.b.x - bridge.a.x) / d, y: (bridge.b.y - bridge.a.y) / d }
    const k = pieces.findIndex((p) => [0.5, 0.25, 0.75].some((t) => inPiece(p, along(bridge.a, u, d * t))))
    if (k < 0) continue
    used++
    const piece = pieces[k]
    // The strip reaches past both edges, so that it meets a curved edge over its whole width, but not so far
    // that it comes out into the cut again on the far side of a narrow island.
    const from = along(bridge.a, u, -clearRun(piece, bridge.a, { x: -u.x, y: -u.y }, o.width))
    const to = along(bridge.b, u, clearRun(piece, bridge.b, u, o.width))
    const n = { x: -u.y * half, y: u.x * half }
    strips[k].push([
      { x: from.x + n.x, y: from.y + n.y },
      { x: to.x + n.x, y: to.y + n.y },
      { x: to.x - n.x, y: to.y - n.y },
      { x: from.x - n.x, y: from.y - n.y }
    ])
    piece.slice(1).forEach((hole, h) => {
      if (nearestOn(hole, bridge.a).d < 0.05 || nearestOn(hole, bridge.b).d < 0.05) held[k][h]++
    })
  }

  const kept: Region[] = []
  const left: Region[] = []
  pieces.forEach((piece, k) => {
    if (strips[k].length === 0) {
      left.push(piece)
      return
    }
    const strip = unite(strips[k])
    kept.push(overlap(piece, strip))
    left.push(subtract(piece, strip))
  })
  const cut = unite(...left)
  const stripsRegion = unite(...kept)
  // What the cut still goes all the way around is not held, however many bridges were meant for it.
  const loose = holesOf(cut).map((ring) => [...ring].reverse())
  const isLoose = (hole: Ring): boolean => loose.some((ring) => ringContains(ring, hole[0]) || nearestOn(ring, hole[0]).d < 0.01)
  let single = 0
  pieces.forEach((piece, k) => piece.slice(1).forEach((hole, h) => held[k][h] === 1 && !isLoose(hole) && single++))

  const border = o.border ? roundedBox(box, Math.max(0, o.border.margin), Math.max(0, o.border.radius)) : null
  const bounds = (border && regionBounds(border)) || box
  // The material around and between the cut-outs. Without an edge of its own, the sheet is taken to go on well past the design.
  const far = Math.max(o.minWidth, 1) * 3
  const sheet = border ?? [
    [
      { x: box.x - far, y: box.y - far },
      { x: box.x + box.width + far, y: box.y - far },
      { x: box.x + box.width + far, y: box.y + box.height + far },
      { x: box.x - far, y: box.y + box.height + far }
    ]
  ]
  const thin = thinMaterial(subtract(sheet, cut), stripsRegion, o.minWidth)

  return { cut, strips: stripsRegion, bridges: used, islands: pieces.reduce((n, p) => n + p.length - 1, 0), loose, single, thin, border, bounds }
}

/** A rectangle this far around a box, its corners rounded. */
function roundedBox(box: Rect, margin: number, radius: number): Region {
  const r = Math.min(radius, margin + Math.min(box.width, box.height) / 2)
  const m = margin - r
  const core: Region = [
    [
      { x: box.x - m, y: box.y - m },
      { x: box.x + box.width + m, y: box.y - m },
      { x: box.x + box.width + m, y: box.y + box.height + m },
      { x: box.x - m, y: box.y + box.height + m }
    ]
  ]
  return r > 0 ? grow(core, r) : core
}

/**
 * Material narrower than a width, as far as it matters in a stencil. Bridges
 * are narrow on purpose and are left out. So is the point of a corner: every
 * sharp corner of the material thins to nothing, as inside an N or a V, and
 * nothing breaks there. What counts is a narrow neck between two wider parts,
 * and a long narrow tongue.
 */
function thinMaterial(material: Region, bridges: Region, width: number): Region {
  if (!(width > 0)) return []
  const found = thinAndWide(material, width)
  let thin = found.thin
  if (thin.length === 0) return []
  if (bridges.length > 0) thin = subtract(thin, grow(bridges, 0.05))
  // A bridge that lands on a point is not a second wide part for that point to join.
  const wide = bridges.length > 0 ? subtract(found.wide, grow(bridges, 0.1)) : found.wide
  const unit = width * width
  const pieces = piecesOf(thin)
  const areas = pieces.map(regionArea)
  // a neck joins the wide material in two places, a point in one: asked of all the pieces of a middling size at once
  const unsure = pieces.flatMap((_, i) => (areas[i] > 0.3 * unit && areas[i] <= 2.5 * unit ? [i] : []))
  const joins = joinsOf(unsure.map((i) => pieces[i]), 0.05, wide)
  const necks = new Set(unsure.filter((_, k) => joins[k] >= 2))
  return pieces.filter((_, i) => areas[i] > 2.5 * unit || necks.has(i)).flat()
}

/** The file to save: every cut-out in the cut colour, and the edge of the sheet after them. */
export function stencilFile(made: Stencil): FlatGroup {
  const children: FlatNode[] = [{ type: 'group', id: 'cut', label: 'Cut', children: [{ type: 'path', subpaths: regionToCurves(made.cut), style: cutStyle() }] }]
  if (made.border) children.push({ type: 'group', id: 'edge', label: 'Edge', children: [{ type: 'path', subpaths: regionToCurves(made.border), style: cutStyle() }] })
  return { type: 'group', children }
}

export const STENCIL_COLORS = { sheet: '#c3ccd8', hole: '#20242b', bridge: '#3b82f6', loose: '#e5484d', thin: '#ff9500' }

/**
 * The stencil as it will look: the sheet, what is cut out of it, the bridges
 * picked out, and what is still loose or too thin marked. For the preview only.
 */
export function stencilPreview(made: Stencil, margin: number): FlatGroup {
  const fill = (region: Region, color: string, opacity = 1): FlatNode => ({
    type: 'path',
    subpaths: regionToSubpaths(region),
    style: { fill: color, stroke: null, strokeWidth: 0, fillRule: 'nonzero', opacity, extra: {} }
  })
  const b = made.bounds
  const sheet: Region = made.border ?? [
    [
      { x: b.x - margin, y: b.y - margin },
      { x: b.x + b.width + margin, y: b.y - margin },
      { x: b.x + b.width + margin, y: b.y + b.height + margin },
      { x: b.x - margin, y: b.y + b.height + margin }
    ]
  ]
  const children: FlatNode[] = [fill(sheet, STENCIL_COLORS.sheet), fill(made.cut, STENCIL_COLORS.hole)]
  // an island that is not held: its own outline, less what is cut out inside it
  if (made.loose.length > 0) children.push(fill(subtract(made.loose, made.cut), STENCIL_COLORS.loose, 0.9))
  if (made.strips.length > 0) children.push(fill(made.strips, STENCIL_COLORS.bridge, 0.85))
  if (made.thin.length > 0) children.push(fill(made.thin, STENCIL_COLORS.thin, 0.8))
  return { type: 'group', children }
}
