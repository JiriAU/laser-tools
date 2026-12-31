import { describe, expect, it } from 'vitest'
import { type LayoutInput, buildProfile, computeLayout, diameterAt } from '../src/renderer/src/core/geometry'
import { sizeFileName, sizeFor } from '../src/renderer/src/core/geometry/sizeSet'
import { PATTERN } from './patternInput'

const machine: LayoutInput['machine'] = { dRefMode: 'large', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }

function tumbler(rim: number, base: number, height: number): LayoutInput['profilePoints'] {
  return [
    { z: 0, d: rim },
    { z: height, d: base }
  ]
}

// a 20 oz and a 40 oz, roughly, both tapered
const small: LayoutInput = {
  profilePoints: tumbler(76, 66, 170),
  variant: 'logo',
  logo: { width: 60, height: 40, top: 30, mapping: 'level' },
  pattern: { ...PATTERN, size: 14, top: 10, bottom: 10, minGap: 2 },
  continuous: { top: 10, bottom: 12, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
  machine
}
const large: LayoutInput = { ...small, profilePoints: tumbler(98, 76, 255), logo: { width: 1, height: 1, top: 0, mapping: 'level' } }

describe('size sets', () => {
  it('keeps the same millimetres with "same size", and takes the target tumbler', () => {
    const r = sizeFor(small, large, 'same')
    expect(r.factor).toBe(1)
    expect(r.input.logo).toEqual(small.logo)
    expect(r.input.profilePoints).toBe(large.profilePoints)
    expect(r.warnings).toEqual([])
    const layout = computeLayout(r.input)
    expect(layout.designW).toBeCloseTo(60, 6)
    expect(layout.designH).toBeCloseTo(40, 6)
  })

  it('grows size and place with the height', () => {
    const r = sizeFor(small, large, 'height')
    const k = buildProfile(large.profilePoints).length / buildProfile(small.profilePoints).length
    expect(r.factor).toBeCloseTo(k, 6)
    expect(r.input.logo.width).toBeCloseTo(60 * k, 2)
    expect(r.input.logo.height).toBeCloseTo(40 * k, 2)
    expect(r.input.logo.top).toBeCloseTo(30 * k, 2)
    expect(r.input.continuous.bottom).toBeCloseTo(12 * k, 2)
    expect(r.input.pattern.size).toBeCloseTo(14 * k, 2)
  })

  it('covers the same angle with "same share of the way round"', () => {
    const r = sizeFor(small, large, 'around')
    const from = buildProfile(small.profilePoints)
    const to = buildProfile(large.profilePoints)
    const sFrom = 30 + 20
    const dFrom = diameterAt(from, sFrom)
    const dTo = diameterAt(to, r.input.logo.top + r.input.logo.height / 2)
    // the share of the way round is width over circumference at the middle of the logo
    expect(r.input.logo.width / dTo).toBeCloseTo(60 / dFrom, 2)
    // the place follows the height, so the middle is at the same share of the tumbler
    expect(r.input.logo.top / to.length).toBeCloseTo(30 / from.length, 3)
  })

  it('warns when the design runs off a shorter tumbler', () => {
    const tall = { ...small, logo: { width: 60, height: 120, top: 40, mapping: 'level' as const } }
    const short = { ...small, profilePoints: tumbler(80, 70, 120) }
    const r = sizeFor(tall, short, 'same')
    expect(r.warnings[0]).toMatch(/past the bottom/)
    expect(sizeFor(tall, short, 'height').warnings).toEqual([])
  })

  it('warns when the margins leave no band', () => {
    const wrap = { ...small, variant: 'continuous' as const, continuous: { ...small.continuous, top: 60, bottom: 60 } }
    const short = { ...small, profilePoints: tumbler(80, 70, 110) }
    expect(sizeFor(wrap, short, 'same').warnings[0]).toMatch(/no room/)
  })

  it('names files after the tumbler', () => {
    expect(sizeFileName('rose', '30 oz Stanley')).toBe('rose 30 oz Stanley')
    expect(sizeFileName('rose', 'a/b: c')).toBe('rose a_b_ c')
    expect(sizeFileName('rose', '  ')).toBe('rose tumbler')
  })
})
