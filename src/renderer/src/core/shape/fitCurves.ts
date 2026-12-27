/**
 * Turning the straight-sided rings that shape maths works on back into smooth
 * curves, so a saved outline has a few clean curves instead of thousands of
 * tiny lines. Sharp corners and straight sides are kept as they are; the runs
 * between them are fitted with curves (Schneider's method, from Graphics Gems).
 */

import { type CubicPts, type Pt, type Seg, type Subpath, evalCubic, lerp, lineSeg } from '../bezier/cubic'
import type { Region, Ring } from './region'

/** How far a fitted curve may stray from the points it replaces, in millimetres. */
export const FIT_TOLERANCE = 0.02
/** A turn sharper than this many degrees is kept as a corner. */
const CORNER_DEGREES = 35
/**
 * A side is a straight side, not a piece of a curve, when a curve bending as
 * much as its ends suggest would bow out from it by more than this. Sides cut
 * from a true curve bow by no more than the tolerance they were cut with.
 */
const STRAIGHT_BOW = 0.06
/**
 * Between two points the true shape may already be this far from the straight
 * side that stands in for it (the tolerance curves were cut up with), so a
 * fitted curve is allowed that much more there.
 */
const SIDE_SLACK = 0.02

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y })
const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y })
const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k })
const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y
const len = (a: Pt): number => Math.hypot(a.x, a.y)
function unit(a: Pt): Pt {
  const l = len(a)
  return l > 0 ? { x: a.x / l, y: a.y / l } : { x: 1, y: 0 }
}

function chordParams(d: Pt[], first: number, last: number): number[] {
  const u = [0]
  for (let i = first + 1; i <= last; i++) u.push(u[i - first - 1] + len(sub(d[i], d[i - 1])))
  const total = u[u.length - 1]
  return total > 0 ? u.map((v) => v / total) : u.map((_, i) => i / (u.length - 1))
}

/** Least-squares curve through the points with fixed end directions. */
function generate(d: Pt[], first: number, last: number, u: number[], t1: Pt, t2: Pt): CubicPts {
  const p0 = d[first]
  const p3 = d[last]
  let c00 = 0
  let c01 = 0
  let c11 = 0
  let x0 = 0
  let x1 = 0
  for (let i = 0; i < u.length; i++) {
    const t = u[i]
    const s = 1 - t
    const b0 = s * s * s
    const b1 = 3 * t * s * s
    const b2 = 3 * t * t * s
    const b3 = t * t * t
    const a0 = mul(t1, b1)
    const a1 = mul(t2, b2)
    c00 += dot(a0, a0)
    c01 += dot(a0, a1)
    c11 += dot(a1, a1)
    const rest = sub(d[first + i], add(mul(p0, b0 + b1), mul(p3, b2 + b3)))
    x0 += dot(a0, rest)
    x1 += dot(a1, rest)
  }
  const det = c00 * c11 - c01 * c01
  const chord = len(sub(p3, p0))
  let l = det !== 0 ? (x0 * c11 - x1 * c01) / det : 0
  let r = det !== 0 ? (c00 * x1 - c01 * x0) / det : 0
  const eps = 1e-6 * chord
  if (!(l > eps) || !(r > eps)) {
    // the solve failed or bent the curve back on itself: fall back to a plain guess
    l = chord / 3
    r = chord / 3
  }
  return [p0, add(p0, mul(t1, l)), add(p3, mul(t2, r)), p3]
}

/** Distance squared from a point to the straight side a-b. */
function toSide2(p: Pt, a: Pt, b: Pt): number {
  const e = sub(b, a)
  const l2 = dot(e, e)
  const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), e) / l2)) : 0
  const v = sub(p, add(a, mul(e, t)))
  return dot(v, v)
}

/**
 * The worst miss of a curve, as a fraction of what is allowed (squared).
 * Points must be met within the tolerance; half-way between two points the
 * curve is checked against the side joining them, so it cannot bulge unseen.
 */
function worst(d: Pt[], first: number, last: number, bez: CubicPts, u: number[], tol: number, exact: boolean): number {
  const tol2 = tol * tol
  // An outline that is the shape itself, and not a curve cut into sides, is given no slack, and is looked at in more places along a side.
  const side2 = exact ? tol2 : (tol + SIDE_SLACK) * (tol + SIDE_SLACK)
  const cuts = exact ? EXACT_CUTS : HALF
  let error = 0
  for (let i = first + 1; i < last; i++) {
    const v = sub(evalCubic(bez, u[i - first]), d[i])
    error = Math.max(error, dot(v, v) / tol2)
  }
  for (let i = first; i < last; i++) {
    const from = u[i - first]
    const to = u[i + 1 - first]
    for (const cut of cuts) error = Math.max(error, toSide2(evalCubic(bez, from + (to - from) * cut), d[i], d[i + 1]) / side2)
  }
  return error
}

const HALF = [0.5]
const EXACT_CUTS = [0.2, 0.4, 0.6, 0.8]

/** One Newton step that moves each point's parameter to the nearest place on the curve. */
function reparameterize(d: Pt[], first: number, u: number[], bez: CubicPts): number[] {
  const q1 = [mul(sub(bez[1], bez[0]), 3), mul(sub(bez[2], bez[1]), 3), mul(sub(bez[3], bez[2]), 3)]
  const q2 = [mul(sub(q1[1], q1[0]), 2), mul(sub(q1[2], q1[1]), 2)]
  return u.map((t, i) => {
    const s = 1 - t
    const q = evalCubic(bez, t)
    const d1 = add(add(mul(q1[0], s * s), mul(q1[1], 2 * s * t)), mul(q1[2], t * t))
    const d2 = add(mul(q2[0], s), mul(q2[1], t))
    const diff = sub(q, d[first + i])
    const den = dot(d1, d1) + dot(diff, d2)
    if (den === 0) return t
    return Math.min(1, Math.max(0, t - dot(diff, d1) / den))
  })
}

function fit(d: Pt[], first: number, last: number, t1: Pt, t2: Pt, tol: number, out: CubicPts[], exact = false): void {
  if (last - first === 1) {
    const k = len(sub(d[last], d[first])) / 3
    const bez: CubicPts = [d[first], add(d[first], mul(t1, k)), add(d[last], mul(t2, k)), d[last]]
    // one side, bent to leave and arrive the way its neighbours run: where that strays too far from it, the side as it is
    if (exact && worst(d, first, last, bez, [0, 1], tol, true) >= 1) out.push([d[first], lerp(d[first], d[last], 1 / 3), lerp(d[first], d[last], 2 / 3), d[last]])
    else out.push(bez)
    return
  }
  let u = chordParams(d, first, last)
  let bez = generate(d, first, last, u, t1, t2)
  let w = worst(d, first, last, bez, u, tol, exact)
  if (w < 1) {
    out.push(bez)
    return
  }
  if (w < 16) {
    for (let i = 0; i < 4; i++) {
      u = reparameterize(d, first, u, bez)
      bez = generate(d, first, last, u, t1, t2)
      w = worst(d, first, last, bez, u, tol, exact)
      if (w < 1) {
        out.push(bez)
        return
      }
    }
  }
  // Split in the middle. The corners are already out of the run, so what is left bends evenly, and
  // halves need fewer curves than splitting wherever the miss happens to be largest.
  let c = first + 1
  while (c < last - 1 && u[c - first] < 0.5) c++
  const tc = unit(sub(d[c - 1], d[c + 1]))
  fit(d, first, c, t1, tc, tol, out, exact)
  fit(d, c, last, mul(tc, -1), t2, tol, out, exact)
}

function toSeg(c: CubicPts): Seg {
  return { c1: c[1], c2: c[2], p: c[3] }
}

/**
 * A closed ring as a closed path of curves and straight lines that stays within the tolerance of it.
 *
 * A ring is taken for a smooth outline cut into sides, which the curves may round off a little
 * more than the tolerance says. `exact` is for a ring that is the shape itself: the curves then
 * keep to its sides, at the price of a few more of them.
 */
export function fitRing(ring: Ring, tolerance = FIT_TOLERANCE, exact = false): Subpath {
  const pts = ring.filter((p, i) => {
    const q = ring[(i + ring.length - 1) % ring.length]
    return ring.length < 2 || Math.hypot(p.x - q.x, p.y - q.y) > 1e-9
  })
  const n = pts.length
  if (n < 4) return { start: { ...pts[0] }, segs: pts.slice(1).map((p, i) => lineSeg(pts[i], p)), closed: true }

  // side i runs from point i to point i + 1
  const side = pts.map((p, i) => len(sub(pts[(i + 1) % n], p)))
  const dir = pts.map((p, i) => unit(sub(pts[(i + 1) % n], p)))
  const limit = Math.cos((CORNER_DEGREES * Math.PI) / 180)
  const corner = pts.map((_, i) => dot(dir[(i + n - 1) % n], dir[i]) < limit)
  // how sharply the outline bends at each point, per millimetre of the sides around it
  const bend = pts.map((_, i) => {
    const before = (i + n - 1) % n
    return Math.acos(Math.min(1, Math.max(-1, dot(dir[before], dir[i])))) / ((side[before] + side[i]) / 2)
  })
  const straight = side.map((l, i) => {
    const next = (i + 1) % n
    if (corner[i] && corner[next]) return true
    return (Math.max(corner[i] ? 0 : bend[i], corner[next] ? 0 : bend[next]) * l * l) / 8 > (exact ? Math.min(tolerance, STRAIGHT_BOW) : STRAIGHT_BOW)
  })
  // a run of curve ends at every corner and at both ends of every straight side
  const stops: number[] = []
  for (let i = 0; i < n; i++) if (corner[i] || straight[i] || straight[(i + n - 1) % n]) stops.push(i)

  const cubics: CubicPts[] = []
  if (stops.length === 0) {
    // smooth all the way round: one run that ends where it starts, heading the same way at both ends
    const t = unit(sub(pts[1], pts[n - 1]))
    fit([...pts, pts[0]], 0, n, t, mul(t, -1), tolerance, cubics, exact)
    return { start: { ...pts[0] }, segs: cubics.map(toSeg), closed: true }
  }
  const segs: Seg[] = []
  let closingLine = false
  for (let k = 0; k < stops.length; k++) {
    const from = stops[k]
    const to = stops[(k + 1) % stops.length]
    const count = (to - from + n) % n || n
    closingLine = count === 1 && straight[from]
    if (closingLine) {
      segs.push(lineSeg(pts[from], pts[to]))
      continue
    }
    const run: Pt[] = []
    for (let i = 0; i <= count; i++) run.push(pts[(from + i) % n])
    // where the run meets a straight side without a corner, it leaves along that side
    const t1 = corner[from] ? dir[from] : dir[(from + n - 1) % n]
    const t2 = mul(corner[to] ? dir[(to + n - 1) % n] : dir[to], -1)
    cubics.length = 0
    fit(run, 0, run.length - 1, t1, t2, tolerance, cubics, exact)
    for (const c of cubics) segs.push(toSeg(c))
  }
  // closing the path draws a last straight side by itself
  if (closingLine && segs.length > 1) segs.pop()
  return { start: { ...pts[stops[0]] }, segs, closed: true }
}

/** An open run of points along a smooth line, as a few curves that stay within the tolerance of it. */
export function fitLine(points: Pt[], tolerance = FIT_TOLERANCE): Subpath {
  const pts = points.filter((p, i) => i === 0 || len(sub(p, points[i - 1])) > 1e-9)
  const n = pts.length
  if (n < 3) return { start: { ...pts[0] }, segs: pts.slice(1).map((p, i) => lineSeg(pts[i], p)), closed: false }
  // the direction at each end, read off the first and the last three points
  const t1 = unit(sub(mul(pts[1], 4), add(mul(pts[0], 3), pts[2])))
  const t2 = unit(sub(mul(pts[n - 2], 4), add(mul(pts[n - 1], 3), pts[n - 3])))
  const cubics: CubicPts[] = []
  fit(pts, 0, n - 1, t1, t2, tolerance, cubics)
  return { start: { ...pts[0] }, segs: cubics.map(toSeg), closed: false }
}

/** Every ring of a region as curves, for drawing and saving. For `exact`, see fitRing. */
export function regionToCurves(region: Region, tolerance = FIT_TOLERANCE, exact = false): Subpath[] {
  return region.filter((ring) => ring.length >= 3).map((ring) => fitRing(ring, tolerance, exact))
}
