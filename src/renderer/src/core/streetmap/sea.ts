/**
 * The sea on a street map. OpenStreetMap does not draw the sea as an area:
 * it draws the coast as lines, each with the land on its left and the sea on
 * its right, and whoever draws a map has to work the sea out from them.
 *
 * Here the coast is cut to a frame round the map. Every piece of it then
 * comes in over the frame's edge and leaves over it again, and the sea is
 * what lies between a piece and the edge on the piece's right: follow a
 * piece to where it leaves, go on along the edge with the clock to where the
 * next piece comes in, follow that one, and so on back to the start. Islands
 * wholly inside the frame are rings of coast that run against the clock; they
 * are taken out of the sea afterwards.
 *
 * Points are the map's millimetres, y downward, so "with the clock" is as
 * the map is looked at.
 */

import type { Pt } from '../bezier/cubic'
import { type Region, type Ring, evenOddRegion, subtract, unite } from '../shape/region'
import type { Rect } from '../svg/types'

export interface Sea {
  region: Region
  /** false when a coast stops inside the frame, as it does where the map data ends: the sea is then not known everywhere */
  whole: boolean
}

const same = (a: Pt, b: Pt): boolean => a.x === b.x && a.y === b.y
const key = (p: Pt): string => `${p.x} ${p.y}`

/** Lines that each start where another ends, joined into longer ones. None is turned round: the side the sea is on depends on the way a line runs. */
export function joinCoast(lines: Pt[][]): Pt[][] {
  const all = lines.filter((l) => l.length >= 2)
  const startsAt = new Map<string, number[]>()
  const ends = new Set<string>()
  all.forEach((l, i) => {
    const k = key(l[0])
    startsAt.set(k, [...(startsAt.get(k) ?? []), i])
    ends.add(key(l[l.length - 1]))
  })
  const used = all.map(() => false)
  const follow = (first: number): Pt[] => {
    const chain = [...all[first]]
    used[first] = true
    for (;;) {
      const next = (startsAt.get(key(chain[chain.length - 1])) ?? []).find((i) => !used[i])
      if (next === undefined) return chain
      used[next] = true
      chain.push(...all[next].slice(1))
    }
  }
  const chains: Pt[][] = []
  // first the lines nothing leads into, then what is left, which runs in rings
  all.forEach((l, i) => {
    if (!used[i] && !ends.has(key(l[0]))) chains.push(follow(i))
  })
  all.forEach((_, i) => {
    if (!used[i]) chains.push(follow(i))
  })
  return chains
}

/** Twice the area of a ring, above zero when it runs with the clock as the map is looked at. */
function turn(ring: Pt[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    sum += a.x * b.y - b.x * a.y
  }
  return sum
}

/** A piece of coast inside the frame: whether it came in over the edge at its start and left over it at its end. */
interface Piece {
  points: Pt[]
  cameIn: boolean
  left: boolean
}

/** The part of the segment from a to b inside the frame, as two fractions of the way along it, or null when none of it is. */
function inside(a: Pt, b: Pt, f: Rect): [number, number] | null {
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const edges: [number, number][] = [
    [-dx, a.x - f.x],
    [dx, f.x + f.width - a.x],
    [-dy, a.y - f.y],
    [dy, f.y + f.height - a.y]
  ]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null
    } else if (p < 0) t0 = Math.max(t0, q / p)
    else t1 = Math.min(t1, q / p)
  }
  return t0 <= t1 ? [t0, t1] : null
}

/** A line cut to the frame, in the pieces that lie inside it. */
function cutToFrame(line: Pt[], f: Rect): Piece[] {
  const pieces: Piece[] = []
  let now: Piece | null = null
  const along = (a: Pt, b: Pt, t: number): Pt => (t <= 0 ? a : t >= 1 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]
    const b = line[i + 1]
    const part = inside(a, b, f)
    if (!part) {
      if (now) pieces.push(now)
      now = null
      continue
    }
    const [t0, t1] = part
    // the line's very first point inside the frame is a coast that starts there, not one that came in
    if (!now) now = { points: [along(a, b, t0)], cameIn: t0 > 0 || i > 0, left: false }
    const end = along(a, b, t1)
    if (!same(now.points[now.points.length - 1], end)) now.points.push(end)
    if (t1 < 1) {
      now.left = true
      pieces.push(now)
      now = null
    }
  }
  if (now) pieces.push(now)
  return pieces.filter((p) => p.points.length >= 2)
}

/** How far round the frame's edge a point on it lies, going with the clock from the top left corner. */
function along(p: Pt, f: Rect): number {
  const right = f.x + f.width
  const bottom = f.y + f.height
  const off = [Math.abs(p.y - f.y), Math.abs(p.x - right), Math.abs(p.y - bottom), Math.abs(p.x - f.x)]
  const edge = off.indexOf(Math.min(...off))
  if (edge === 0) return p.x - f.x
  if (edge === 1) return f.width + (p.y - f.y)
  if (edge === 2) return f.width + f.height + (right - p.x)
  return 2 * f.width + f.height + (bottom - p.y)
}

/** The sea inside the frame, from the lines of coast. */
export function seaWithin(coast: Pt[][], frame: Rect): Sea {
  if (!(frame.width > 0 && frame.height > 0)) return { region: [], whole: true }
  const within = (p: Pt): boolean => p.x >= frame.x && p.x <= frame.x + frame.width && p.y >= frame.y && p.y <= frame.y + frame.height
  const crossing: Piece[] = []
  const islands: Ring[] = []
  const basins: Ring[] = []
  let whole = true
  for (const chain of joinCoast(coast)) {
    let line = chain
    if (chain.length >= 4 && same(chain[0], chain[chain.length - 1])) {
      const outside = chain.findIndex((p) => !within(p))
      if (outside < 0) {
        // a ring wholly inside: an island against the clock, water with it
        const ring = chain.slice(0, -1)
        ;(turn(ring) < 0 ? islands : basins).push(ring)
        continue
      }
      // start the ring outside the frame, so that every piece of it both comes in and leaves
      const open = chain.slice(0, -1)
      line = [...open.slice(outside), ...open.slice(0, outside), open[outside]]
    }
    for (const piece of cutToFrame(line, frame)) {
      if (piece.cameIn && piece.left) crossing.push(piece)
      else whole = false
    }
  }

  const round = 2 * (frame.width + frame.height)
  const corners = [
    { at: frame.width, p: { x: frame.x + frame.width, y: frame.y } },
    { at: frame.width + frame.height, p: { x: frame.x + frame.width, y: frame.y + frame.height } },
    { at: 2 * frame.width + frame.height, p: { x: frame.x, y: frame.y + frame.height } },
    { at: round, p: { x: frame.x, y: frame.y } }
  ]
  const enters = crossing.map((piece) => along(piece.points[0], frame))
  const leaves = crossing.map((piece) => along(piece.points[piece.points.length - 1], frame))
  const used = crossing.map(() => false)
  const rings: Ring[] = []
  for (let first = 0; first < crossing.length; first++) {
    if (used[first]) continue
    const ring: Ring = []
    let now = first
    for (let guard = 0; guard <= crossing.length; guard++) {
      used[now] = true
      ring.push(...crossing[now].points)
      // on along the edge to the next piece that comes in
      const from = leaves[now]
      let next = -1
      let gap = Infinity
      enters.forEach((t, i) => {
        const d = (((t - from) % round) + round) % round
        if (d < gap) {
          gap = d
          next = i
        }
      })
      for (const c of [...corners, ...corners.map((k) => ({ at: k.at + round, p: k.p }))]) if (c.at > from && c.at < from + gap) ring.push(c.p)
      if (next === first || used[next]) break
      now = next
    }
    if (ring.length >= 3) rings.push(ring)
  }

  const box: Ring = [
    { x: frame.x, y: frame.y },
    { x: frame.x + frame.width, y: frame.y },
    { x: frame.x + frame.width, y: frame.y + frame.height },
    { x: frame.x, y: frame.y + frame.height }
  ]
  // no coast runs through, yet there are islands: the frame lies in the sea
  const open: Region[] = rings.length ? rings.map((r) => evenOddRegion([r])) : islands.length ? [[box]] : []
  const sea = unite(...open, ...basins.map((r) => evenOddRegion([r])))
  return { region: islands.length ? subtract(sea, unite(...islands.map((r) => evenOddRegion([r])))) : sea, whole }
}
