import { describe, expect, it } from 'vitest'
import {
  type LayoutInput,
  type MapContext,
  type ProfileModel,
  type WarpMap,
  bestTilt,
  buildProfile,
  computeLayout,
  coneProfile,
  conformalHeight,
  createAngularMap,
  createConformalMap,
  createLevelMap,
  createStickerMap,
  dRefFromClosure,
  diameterAt,
  embraceTrapezoid,
  focusInfo,
  heightAt,
  integrateInvDiameter,
  pointsFromSlant,
  sAtTravel,
  sAtZ,
  stickerFits,
  travelAt,
  zAt
} from '../src/renderer/src/core/geometry'
import { PATTERN } from './patternInput'

/** Small deterministic random generator so failures are reproducible. */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Reference tumbler used throughout: 90 mm rim, 70 mm base, 200 mm tall.
const cone = coneProfile(90, 70, 200)
const beta = Math.atan(10 / 200)
// Wider at the base than at the rim.
const flared = coneProfile(70, 90, 200)
// Straight upper body with a tapered base.
const stepped = buildProfile([
  { z: 0, d: 90 },
  { z: 120, d: 90 },
  { z: 200, d: 70 }
])
const cylinder = coneProfile(80, 80, 150)

function ctxFor(profile: ProfileModel, over: Partial<MapContext> = {}): MapContext {
  return { profile, dRef: 85, tilt: 0.03, sTop: 30, ...over }
}

function mapsFor(profile: ProfileModel, tilt = 0.03): { name: string; map: WarpMap }[] {
  const ctx = ctxFor(profile, { tilt })
  const single = profile.sections.length === 1
  const list = [
    { name: 'level', map: createLevelMap(ctx, 120, 140) },
    { name: 'angular', map: createAngularMap(ctx, { width: 260, sBottom: 180 }) },
    { name: 'conformal', map: createConformalMap(ctx, { width: 260, sBottom: 180, seamAdjust: 1.5 }) }
  ]
  if (single) list.push({ name: 'sticker', map: createStickerMap(ctx, 90, 70) })
  return list
}

const profiles: { name: string; profile: ProfileModel }[] = [
  { name: 'cone', profile: cone },
  { name: 'flared', profile: flared },
  { name: 'stepped', profile: stepped },
  { name: 'cylinder', profile: cylinder }
]

describe('profile', () => {
  it('computes slant length and half-angle of a cone', () => {
    expect(cone.length).toBeCloseTo(Math.hypot(200, 10), 10)
    expect(cone.sections[0].beta).toBeCloseTo(beta, 12)
    expect((cone.sections[0].beta * 180) / Math.PI).toBeCloseTo(2.862, 3)
    expect(diameterAt(cone, cone.length)).toBeCloseTo(70, 10)
    expect(diameterAt(cone, cone.length / 2)).toBeCloseTo(80, 10)
  })

  it('gives a negative half-angle when the tumbler widens away from the rim', () => {
    expect(flared.sections[0].sigma).toBeLessThan(0)
    expect(diameterAt(flared, flared.length)).toBeCloseTo(90, 10)
  })

  it('converts between axial and surface distance', () => {
    for (const { profile } of profiles) {
      for (const z of [0, 10, 119.999, 120, 150, profile.height]) {
        if (z > profile.height) continue
        expect(zAt(profile, sAtZ(profile, z))).toBeCloseTo(z, 9)
      }
    }
  })

  it('accepts a slant height and surface-measured points', () => {
    const p = coneProfile(90, 70, Math.hypot(200, 10), 'slant')
    expect(p.height).toBeCloseTo(200, 9)
    const pts = pointsFromSlant([
      { s: 0, d: 90 },
      { s: 120, d: 90 },
      { s: 120 + Math.hypot(80, 10), d: 70 }
    ])
    expect(pts[1].z).toBeCloseTo(120, 9)
    expect(pts[2].z).toBeCloseTo(200, 9)
  })

  it('rejects impossible profiles', () => {
    expect(() => buildProfile([{ z: 0, d: 90 }])).toThrow()
    expect(() => coneProfile(90, 0, 200)).toThrow()
    expect(() => coneProfile(90, 20, 10, 'slant')).toThrow()
  })

  it('integrates 1/D in closed form', () => {
    // numeric check with the midpoint rule
    for (const { profile } of profiles) {
      const a = 12
      const b = profile.length - 7
      const N = 20000
      let sum = 0
      for (let i = 0; i < N; i++) sum += 1 / diameterAt(profile, a + ((b - a) * (i + 0.5)) / N)
      expect(integrateInvDiameter(profile, a, b)).toBeCloseTo((sum * (b - a)) / N, 7)
    }
  })
})

describe('machine model', () => {
  it('tilting a cone by its half-angle levels the surface', () => {
    const h0 = heightAt(cone, 0, beta)
    for (const s of [0, 40, 111, cone.length]) {
      expect(heightAt(cone, s, beta)).toBeCloseTo(h0, 10)
      // laser travel then equals distance along the surface
      expect(travelAt(cone, s, beta) - travelAt(cone, 0, beta)).toBeCloseTo(s, 10)
    }
    expect(focusInfo(cone, 0, cone.length, beta).deviation).toBeCloseTo(0, 10)
  })

  it('without tilt the laser travel is the axial distance', () => {
    for (const s of [0, 40, 111, cone.length]) {
      expect(travelAt(cone, s, 0)).toBeCloseTo(zAt(cone, s), 10)
    }
  })

  it('inverts laser travel on every profile and tilt', () => {
    for (const { profile } of profiles) {
      for (const tilt of [0, 0.03, -0.05, 0.12]) {
        for (const s of [0, 17, 119, 121, profile.length]) {
          if (s > profile.length) continue
          expect(sAtTravel(profile, travelAt(profile, s, tilt), tilt)).toBeCloseTo(s, 9)
        }
      }
    }
  })

  it('reports focus deviation for a stepped tumbler', () => {
    // level the straight body: the tapered base then drops by 10 mm radius over its length
    const info = focusInfo(stepped, 0, stepped.length, 0)
    expect(info.deviation).toBeCloseTo(5, 9)
    // the best tilt is a compromise that beats levelling either section
    const tBest = bestTilt(stepped, 0, stepped.length)
    const dBest = focusInfo(stepped, 0, stepped.length, tBest).deviation
    expect(dBest).toBeLessThan(info.deviation)
    expect(dBest).toBeLessThan(focusInfo(stepped, 0, stepped.length, stepped.sections[1].beta).deviation)
    expect(tBest).toBeGreaterThan(0)
    expect(tBest).toBeLessThan(stepped.sections[1].beta)
  })

  it('recovers the reference diameter from a closure test', () => {
    const dRef = 83.4
    const d = 76
    const lCmd = 230
    // commanded length lCmd turns the tumbler by 2 lCmd / dRef; arc at diameter d:
    const arc = (lCmd * d) / dRef
    const gap = Math.PI * d - arc
    expect(dRefFromClosure(lCmd, d, gap)).toBeCloseTo(dRef, 10)
  })
})

describe('mappings: inverse and Jacobian', () => {
  for (const { name: pName, profile } of profiles) {
    for (const tilt of [0, 0.03, -0.04]) {
      for (const { name, map } of mapsFor(profile, tilt)) {
        it(`${name} on ${pName}, tilt ${tilt}: inverse(forward(p)) = p`, () => {
          const r = rng(7)
          for (let i = 0; i < 200; i++) {
            const X = r() * map.width
            const Y = r() * map.height
            const f = map.eval(X, Y)
            const back = map.inverse(f.u, f.v)
            expect(back.X).toBeCloseTo(X, 8)
            expect(back.Y).toBeCloseTo(Y, 8)
          }
        })

        it(`${name} on ${pName}, tilt ${tilt}: analytic Jacobian matches finite differences`, () => {
          const r = rng(11)
          const h = 1e-5
          for (let i = 0; i < 100; i++) {
            const X = h + r() * (map.width - 2 * h)
            let Y = h + r() * (map.height - 2 * h)
            // stay away from kinks, where the derivative is one-sided
            if (map.breaksY.some((b) => Math.abs(b - Y) < 1e-3)) Y += 0.01
            const band = map.bandOf(Y)
            const f = map.eval(X, Y, band)
            const fx1 = map.eval(X + h, Y, band)
            const fx0 = map.eval(X - h, Y, band)
            const fy1 = map.eval(X, Y + h, band)
            const fy0 = map.eval(X, Y - h, band)
            expect(f.ux).toBeCloseTo((fx1.u - fx0.u) / (2 * h), 5)
            expect(f.vx).toBeCloseTo((fx1.v - fx0.v) / (2 * h), 5)
            expect(f.uy).toBeCloseTo((fy1.u - fy0.u) / (2 * h), 5)
            expect(f.vy).toBeCloseTo((fy1.v - fy0.v) / (2 * h), 5)
          }
        })
      }
    }
  }

  it('is continuous across a section boundary', () => {
    const ctx = ctxFor(stepped)
    for (const map of [
      createLevelMap(ctx, 120, 140),
      createAngularMap(ctx, { width: 260, sBottom: 180 }),
      createConformalMap(ctx, { width: 260, sBottom: 180 })
    ]) {
      expect(map.breaksY.length).toBe(1)
      const y = map.breaksY[0]
      const band = map.bandOf(y)
      for (const X of [0, 40, map.width]) {
        const a = map.eval(X, y, band - 1)
        const b = map.eval(X, y, band)
        expect(a.u).toBeCloseTo(b.u, 9)
        expect(a.v).toBeCloseTo(b.v, 9)
      }
    }
  })
})

/** Jacobian of the design -> surface map, in physical units: rows are (arc, along-surface). */
function surfaceJacobian(map: WarpMap, profile: ProfileModel, X: number, Y: number): number[] {
  const h = 1e-5
  const c = map.surface(X, Y)
  const r = diameterAt(profile, c.s) / 2
  const px = map.surface(X + h, Y)
  const mx = map.surface(X - h, Y)
  const py = map.surface(X, Y + h)
  const my = map.surface(X, Y - h)
  return [
    (r * (px.phi - mx.phi)) / (2 * h),
    (r * (py.phi - my.phi)) / (2 * h),
    (px.s - mx.s) / (2 * h),
    (py.s - my.s) / (2 * h)
  ]
}

describe('mappings: what they preserve', () => {
  it('level keeps true row width and area', () => {
    for (const profile of [cone, flared]) {
      const map = createLevelMap(ctxFor(profile), 120, 140)
      const r = rng(3)
      for (let i = 0; i < 50; i++) {
        const [a, b, c, d] = surfaceJacobian(map, profile, r() * 120, 1 + r() * 138)
        expect(a).toBeCloseTo(1, 6)
        expect(c).toBeCloseTo(0, 6)
        expect(a * d - b * c).toBeCloseTo(1, 6)
      }
    }
  })

  it('sticker has no stretch or shear anywhere', () => {
    for (const profile of [cone, flared, cylinder]) {
      const map = createStickerMap(ctxFor(profile), 90, 70)
      const r = rng(5)
      for (let i = 0; i < 50; i++) {
        const [a, b, c, d] = surfaceJacobian(map, profile, r() * 90, r() * 70)
        // J^T J = I
        expect(a * a + c * c).toBeCloseTo(1, 6)
        expect(b * b + d * d).toBeCloseTo(1, 6)
        expect(a * b + c * d).toBeCloseTo(0, 6)
      }
    }
  })

  it('conformal scales equally in both directions, by D / D_true', () => {
    for (const profile of [cone, flared, stepped]) {
      const width = 260
      const map = createConformalMap(ctxFor(profile), { width, sBottom: 180 })
      const r = rng(9)
      for (let i = 0; i < 50; i++) {
        const X = r() * width
        let Y = 0.01 + r() * (map.height - 0.02)
        if (map.breaksY.some((b) => Math.abs(b - Y) < 1e-3)) Y += 0.01
        const [a, b, c, d] = surfaceJacobian(map, profile, X, Y)
        const scale = (Math.PI * diameterAt(profile, map.surface(X, Y).s)) / width
        expect(a).toBeCloseTo(scale, 6)
        expect(d).toBeCloseTo(scale, 6)
        expect(b).toBeCloseTo(0, 6)
        expect(c).toBeCloseTo(0, 6)
      }
    }
  })

  it('wrap mappings span exactly one turn at every height', () => {
    for (const profile of [cone, stepped]) {
      for (const map of [
        createAngularMap(ctxFor(profile), { width: 260, sBottom: 180 }),
        createConformalMap(ctxFor(profile), { width: 260, sBottom: 180 })
      ]) {
        for (const Y of [0, map.height / 3, map.height]) {
          expect(map.surface(map.width, Y).phi - map.surface(0, Y).phi).toBeCloseTo(2 * Math.PI, 12)
        }
        // and the output is a rectangle one reference circumference wide
        const l = map.eval(0, map.height / 2)
        const rr = map.eval(map.width, map.height / 2)
        expect(rr.u - l.u).toBeCloseTo(Math.PI * 85, 9)
      }
    }
  })

  it('on a cylinder at its own diameter nothing is distorted', () => {
    const ctx: MapContext = { profile: cylinder, dRef: 80, tilt: 0, sTop: 20 }
    for (const map of [createLevelMap(ctx, 100, 60), createStickerMap(ctx, 100, 60)]) {
      const r = rng(13)
      for (let i = 0; i < 20; i++) {
        const X = r() * 100
        const Y = r() * 60
        const f = map.eval(X, Y)
        expect(f.u).toBeCloseTo(X - 50, 9)
        expect(f.v).toBeCloseTo(Y, 9)
      }
    }
  })

  it('conformal stays continuous as the taper goes to zero', () => {
    const at = (dBase: number): number => {
      const p = coneProfile(80, dBase, 150)
      const map = createConformalMap({ profile: p, dRef: 80, tilt: 0, sTop: 10 }, { width: 250, sBottom: 140 })
      return map.eval(60, map.height * 0.7).v
    }
    const flat = at(80)
    expect(at(80 - 1e-12)).toBeCloseTo(flat, 8)
    expect(at(80 - 1e-9)).toBeCloseTo(flat, 8)
    expect(at(80 - 1e-6)).toBeCloseTo(flat, 5)
  })

  it('sticker and level agree for a small logo', () => {
    const ctx = ctxFor(cone)
    const a = createLevelMap(ctx, 10, 10)
    const b = createStickerMap(ctx, 10, 10)
    for (const [X, Y] of [
      [0, 0],
      [10, 0],
      [5, 5],
      [10, 10]
    ]) {
      // they differ only at second order: the corners droop by (W/2)^2 / (2 rho), about 0.015 mm here
      expect(a.eval(X, Y).u).toBeCloseTo(b.eval(X, Y).u, 1)
      expect(a.eval(X, Y).v).toBeCloseTo(b.eval(X, Y).v, 1)
    }
  })

  it('sticker is refused when the logo crosses a section', () => {
    expect(stickerFits(cone, 30, 90, 70)).toBe(true)
    expect(stickerFits(stepped, 90, 60, 60)).toBe(false)
    expect(stickerFits(stepped, 10, 60, 60)).toBe(true)
  })
})

describe('reference numbers', () => {
  it('reproduces the Embrace Making calculator', () => {
    const r = embraceTrapezoid(90, 70, 200, 50, 100, 100)
    expect(r.x1).toBeCloseTo(105.8824, 4)
    expect(r.x2).toBeCloseTo(119.1176, 4)
    expect(r.x2Exact).toBeCloseTo(120.0, 4)
  })

  it('level mapping gives the same edge widths as the exact trapezoid', () => {
    // Same case, with positions converted from vertical to along-the-surface.
    const sTop = sAtZ(cone, 50)
    const height = sAtZ(cone, 150) - sTop
    const map = createLevelMap({ profile: cone, dRef: 90, tilt: beta, sTop }, 100, height)
    const top = map.eval(100, 0).u - map.eval(0, 0).u
    const bottom = map.eval(100, height).u - map.eval(0, height).u
    expect(top).toBeCloseTo(105.8824, 4)
    expect(bottom).toBeCloseTo(120.0, 4)
  })

  it('gives the conformal artwork height for the reference tumbler', () => {
    const width = Math.PI * 90
    expect(width).toBeCloseTo(282.743, 3)
    expect(conformalHeight(cone, 0, cone.length, width)).toBeCloseTo(226.466, 3)
    const map = createConformalMap({ profile: cone, dRef: 90, tilt: beta, sTop: 0 }, { width, sBottom: cone.length })
    expect(map.height).toBeCloseTo(226.466, 3)
    // closed form for a single cone: H = W / (pi k) * ln(Da / Db)
    const k = cone.sections[0].k
    expect(map.height).toBeCloseTo((width / (Math.PI * k)) * Math.log(90 / 70), 9)
  })
})

describe('layout', () => {
  const base: LayoutInput = {
    profilePoints: [
      { z: 0, d: 90 },
      { z: 200, d: 70 }
    ],
    variant: 'logo',
    logo: { width: 80, height: 60, top: 40, mapping: 'level' },
    pattern: PATTERN,
    continuous: { top: 10, bottom: 10, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
    machine: { dRefMode: 'large', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
  }

  it('logo: works from the largest diameter and levels the cone', () => {
    const l = computeLayout(base)
    expect(l.dRef).toBe(90)
    expect(l.tilt).toBeCloseTo(beta, 9)
    expect(l.designW).toBe(80)
    // the file is made for the largest diameter, so the logo is wider in it than on the tumbler,
    // and widest where the tumbler is narrowest
    expect(l.frameTopWidth).toBeGreaterThan(80)
    expect(l.frameBottomWidth).toBeGreaterThan(l.frameTopWidth)
    expect(l.focus.deviation).toBeCloseTo(0, 9)
    expect(l.warnings).toEqual([])
  })

  it('pattern: the file is one turn by the band and the artwork is one shape', () => {
    const l = computeLayout({ ...base, variant: 'pattern' })
    expect(l.designW).toBe(PATTERN.size)
    expect(l.designH).toBe(PATTERN.size)
    expect(l.dRef).toBe(90)
    expect(l.tilt).toBeCloseTo(beta, 9)
    expect(l.bounds.uMax - l.bounds.uMin).toBeCloseTo(Math.PI * l.dRef, 9)
    expect(l.bounds.vMin).toBe(0)
    expect(l.bounds.vMax).toBeCloseTo(travelAt(cone, cone.length - 10, l.tilt) - travelAt(cone, 10, l.tilt), 9)
    expect(l.clip).toEqual(l.bounds)
    expect(l.pattern?.count).toBe(32)
    expect(l.warnings).toEqual([])
  })

  it('the largest diameter does not move with the design, nor with which end of the tumbler is wider', () => {
    expect(computeLayout({ ...base, logo: { ...base.logo, top: 130 } }).dRef).toBe(90)
    expect(computeLayout({ ...base, variant: 'continuous' }).dRef).toBe(90)
    const widerBase = [
      { z: 0, d: 70 },
      { z: 200, d: 90 }
    ]
    expect(computeLayout({ ...base, profilePoints: widerBase }).dRef).toBe(90)
  })

  it('a roller works from where its wheels touch, or from a measured diameter', () => {
    expect(computeLayout({ ...base, machine: { ...base.machine, dRefMode: 'at', dRefAt: 50 } }).dRef).toBeCloseTo(diameterAt(cone, 50), 9)
    expect(computeLayout({ ...base, machine: { ...base.machine, dRefMode: 'custom', dRefCustom: 77.5 } }).dRef).toBe(77.5)
  })

  it('engraves the same on the tumbler whichever diameter the file is made for', () => {
    // The rotary turns the distance u in the file into the angle 2u / dRef. As long as the file
    // and the laser software use the same diameter, every point lands at the same angle and the
    // same place along the tumbler. This is why a chuck needs no choice of diameters.
    const other = { ...base.machine, dRefMode: 'custom' as const, dRefCustom: 75 }
    for (const variant of ['logo', 'continuous'] as const) {
      const a = computeLayout({ ...base, variant })
      const b = computeLayout({ ...base, variant, machine: other })
      expect(b.dRef).toBe(75)
      expect(b.designW).toBeCloseTo(a.designW, 9)
      expect(b.designH).toBeCloseTo(a.designH, 9)
      for (const [fx, fy] of [[0, 0], [1, 0], [0.2, 0.5], [0.5, 0.75], [1, 1]]) {
        const pa = a.map.eval(fx * a.designW, fy * a.designH)
        const pb = b.map.eval(fx * b.designW, fy * b.designH)
        expect((2 * pb.u) / b.dRef).toBeCloseTo((2 * pa.u) / a.dRef, 9)
        expect(pb.v).toBeCloseTo(pa.v, 9)
      }
    }
  })

  it('only a pattern has copies', () => {
    expect(computeLayout(base).pattern).toBeNull()
    expect(computeLayout({ ...base, variant: 'continuous' }).pattern).toBeNull()
  })

  it('continuous wrap: rectangle output, size varies with diameter', () => {
    const l = computeLayout({ ...base, variant: 'continuous' })
    expect(l.mapping).toBe('conformal')
    expect(l.frameTopWidth).toBeCloseTo(Math.PI * l.dRef, 9)
    expect(l.frameBottomWidth).toBeCloseTo(Math.PI * l.dRef, 9)
    expect(l.sizeMax).toBeCloseTo(1, 9)
    expect(l.sizeMin).toBeCloseTo(diameterAt(cone, cone.length - 10) / diameterAt(cone, 10), 9)
    // cut to exactly one turn, so artwork that overhangs the artboard cannot overlap itself
    expect(l.clip).not.toBeNull()
    expect((l.clip?.uMax ?? 0) - (l.clip?.uMin ?? 0)).toBeCloseTo(Math.PI * l.dRef, 9)
  })

  it('falls back to level when a sticker logo crosses a section', () => {
    const l = computeLayout({
      ...base,
      profilePoints: [
        { z: 0, d: 90 },
        { z: 120, d: 90 },
        { z: 200, d: 70 }
      ],
      logo: { width: 60, height: 60, top: 90, mapping: 'sticker' }
    })
    expect(l.mapping).toBe('level')
    expect(l.stickerFallback).toBe(true)
    expect(l.warnings.length).toBeGreaterThan(0)
  })

  it('reports errors for impossible inputs', () => {
    expect(() => computeLayout({ ...base, variant: 'pattern', pattern: { ...PATTERN, top: 150, bottom: 150 } })).toThrow()
    expect(() => computeLayout({ ...base, variant: 'pattern', pattern: { ...PATTERN, size: 0 } })).toThrow()
    expect(() => computeLayout({ ...base, logo: { ...base.logo, width: 0 } })).toThrow()
  })
})
