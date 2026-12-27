import { describe, expect, it } from 'vitest'
import { type Pt, cubicsOf, evalCubic } from '../src/renderer/src/core/bezier/cubic'
import { fitRing, regionToCurves } from '../src/renderer/src/core/shape/fitCurves'
import { type Ring, circle, flattenSubpath, grow, regionOf, unite } from '../src/renderer/src/core/shape/region'
import { toPathData } from '../src/renderer/src/core/svg/pathData'
import { rectPath } from '../src/renderer/src/core/svg/shapes'

/** Distance from a point to the nearest side of a ring. */
function distanceTo(ring: Ring, p: Pt): number {
  let best = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const l2 = ex * ex + ey * ey
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2)) : 0
    best = Math.min(best, Math.hypot(p.x - a.x - ex * t, p.y - a.y - ey * t))
  }
  return best
}

/** The furthest a fitted path strays from the ring it was fitted to, either way. */
function deviation(ring: Ring, sp = fitRing(ring)): { away: number; segs: number } {
  let away = 0
  for (const c of cubicsOf(sp)) for (let i = 0; i <= 40; i++) away = Math.max(away, distanceTo(ring, evalCubic(c, i / 40)))
  const curve = flattenSubpath(sp, 0.0005)
  for (const p of ring) away = Math.max(away, distanceTo(curve, p))
  return { away, segs: sp.segs.length }
}

describe('curve fitting', () => {
  it('turns a many-sided circle into a few curves that stay on it', () => {
    const ring = circle(0, 0, 10)
    expect(ring.length).toBeGreaterThan(40)
    const { away, segs } = deviation(ring)
    expect(segs).toBeLessThanOrEqual(10)
    expect(away).toBeLessThan(0.03)
    // and on the true circle, not just on its many-sided stand-in
    for (const c of cubicsOf(fitRing(ring))) {
      for (let i = 0; i <= 10; i++) {
        const p = evalCubic(c, i / 10)
        expect(Math.abs(Math.hypot(p.x, p.y) - 10)).toBeLessThan(0.045)
      }
    }
  })

  it('keeps a square as four straight sides', () => {
    const [ring] = regionOf(rectPath(0, 0, 20, 10))
    const sp = fitRing(ring)
    expect(toPathData([sp])).toMatch(/^M[-\d. ]+(L[-\d. ]+){3}Z$/)
    expect(deviation(ring).away).toBeLessThan(1e-9)
  })

  it('keeps the straight sides of a rounded shape straight and its corners round', () => {
    const [ring] = grow(regionOf(rectPath(0, 0, 30, 20)), 3)
    const { away, segs } = deviation(ring)
    expect(away).toBeLessThan(0.03)
    expect(segs).toBeLessThan(ring.length / 2)
    expect(segs).toBeLessThanOrEqual(24)
  })

  it('keeps sharp inside corners sharp', () => {
    // an L shape: grown and shrunk back, its inside corner stays a corner
    const l = regionOf([...rectPath(0, 0, 30, 10), ...rectPath(0, 0, 10, 30)])
    const [ring] = grow(l, 2)
    const sp = fitRing(ring)
    const corner = { x: 12, y: 12 }
    const hit = [sp.start, ...sp.segs.map((s) => s.p)].some((p) => Math.hypot(p.x - corner.x, p.y - corner.y) < 0.01)
    expect(hit).toBe(true)
    expect(deviation(ring).away).toBeLessThan(0.03)
  })

  it('keeps to the sides of a ring that is the shape itself, where it is asked to', () => {
    // a line 60 mm long with turns too shallow to see, widened to an eighth of a millimetre with round ends
    const middle = [{ x: 0, y: 0 }, { x: 20, y: 0.1 }, { x: 45, y: 0 }, { x: 60, y: 0.2 }]
    const [ring] = grow(unite([[...middle, ...middle.slice().reverse().map((p) => ({ x: p.x, y: p.y + 0.002 }))]]), 0.0625, 0.004)
    // taken for a smooth outline, its long sides are bent by a third of its width
    expect(deviation(ring, fitRing(ring, 0.005)).away).toBeGreaterThan(0.02)
    // taken as it is, the curves stay on it, and it costs no more of them
    const exact = fitRing(ring, 0.005, true)
    expect(deviation(ring, exact).away).toBeLessThan(0.005)
    expect(exact.segs.length).toBeLessThanOrEqual(fitRing(ring, 0.005).segs.length)
    // a circle is as round either way
    const round = circle(0, 0, 10)
    expect(deviation(round, fitRing(round, 0.005, true)).away).toBeLessThan(0.005)
    expect(regionToCurves([ring, round], 0.005, true).map((sp) => sp.segs.length)).toEqual([exact.segs.length, fitRing(round, 0.005, true).segs.length])
  })

  it('fits every ring of a region, holes included', () => {
    const frame = regionOf([...rectPath(0, 0, 30, 30), ...rectPath(10, 10, 10, 10)], 'evenodd')
    const paths = regionToCurves(grow(frame, 2))
    expect(paths).toHaveLength(2)
    expect(paths.every((p) => p.closed)).toBe(true)
  })
})
