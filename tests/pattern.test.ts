import { describe, expect, it } from 'vitest'
import {
  type LayoutInput,
  type PatternCopy,
  type PatternInput,
  type ProfileModel,
  buildMap,
  buildProfile,
  computeLayout,
  coneProfile,
  countOverlaps,
  createLevelMap,
  createStickerMap,
  diameterAt,
  generatePattern,
  offsetMap,
  separation,
  travelAt,
  wrapAngle
} from '../src/renderer/src/core/geometry'
import { PATTERN } from './patternInput'

// Reference tumbler: 90 mm rim, 70 mm base, 200 mm tall.
const cone = coneProfile(90, 70, 200)
const CONE_POINTS = [
  { z: 0, d: 90 },
  { z: 200, d: 70 }
]
// Straight upper body with a tapered base.
const STEPPED_POINTS = [
  { z: 0, d: 90 },
  { z: 120, d: 90 },
  { z: 200, d: 70 }
]
const stepped = buildProfile(STEPPED_POINTS)

const TOP = 10
const bottomOf = (p: ProfileModel): number => p.length - 10

function make(over: Partial<PatternInput> = {}, profile: ProfileModel = cone): ReturnType<typeof generatePattern> {
  return generatePattern(profile, TOP, bottomOf(profile), { ...PATTERN, ...over })
}

function rowsOf(copies: PatternCopy[]): PatternCopy[][] {
  const rows = new Map<number, PatternCopy[]>()
  for (const c of copies) {
    const r = Math.floor(c.slot / 4096)
    rows.set(r, [...(rows.get(r) ?? []), c])
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])
}

describe('pattern: grid layouts', () => {
  it('spaces a row evenly all the way round, across the seam too', () => {
    const { copies, requested } = make({ columns: 9, rows: 3 })
    expect(requested).toBe(27)
    for (const row of rowsOf(copies)) {
      expect(row.length).toBe(9)
      const phis = row.map((c) => c.phi).sort((a, b) => a - b)
      for (let i = 0; i < phis.length; i++) {
        const next = i + 1 < phis.length ? phis[i + 1] : phis[0] + 2 * Math.PI
        expect(next - phis[i]).toBeCloseTo((2 * Math.PI) / 9, 9)
      }
    }
  })

  it('puts the seam in the middle of a gap', () => {
    for (const c of make({ columns: 8, rows: 2 }).copies) {
      // nearest centres are half a pitch from the seam
      expect(Math.abs(wrapAngle(c.phi - Math.PI))).toBeGreaterThanOrEqual(Math.PI / 8 - 1e-9)
    }
  })

  it('makes the first and the last row touch the band', () => {
    const { copies, gaps } = make({ rows: 5 })
    expect(Math.min(...copies.map((c) => c.s - c.cellH / 2))).toBeCloseTo(TOP, 9)
    expect(Math.max(...copies.map((c) => c.s + c.cellH / 2))).toBeCloseTo(bottomOf(cone), 9)
    // 5 rows of 20 mm in a band of length L - 20
    expect(gaps?.rows).toBeCloseTo((bottomOf(cone) - TOP - 5 * 20) / 4, 9)
  })

  it('centres a single row', () => {
    const { copies, gaps } = make({ rows: 1 })
    for (const c of copies) expect(c.s).toBeCloseTo((TOP + bottomOf(cone)) / 2, 9)
    expect(gaps?.rows).toBeNull()
  })

  it('reports the free space between neighbours in the widest and the narrowest row', () => {
    const { copies, gaps } = make({ columns: 8, rows: 4 })
    const ds = copies.map((c) => c.d)
    expect(gaps?.aroundWide).toBeCloseTo((Math.PI * Math.max(...ds)) / 8 - 20, 9)
    expect(gaps?.aroundNarrow).toBeCloseTo((Math.PI * Math.min(...ds)) / 8 - 20, 9)
    expect(gaps?.aroundNarrow).toBeLessThan(gaps?.aroundWide ?? 0)
  })

  it('brick: every other row is moved by the shift, and the seam stays clear in both', () => {
    const { copies } = make({ layout: 'brick', columns: 8, rows: 4, shift: 0.5 })
    const pitch = (2 * Math.PI) / 8
    const rows = rowsOf(copies)
    const first = (row: PatternCopy[]): number => Math.min(...row.map((c) => wrapAngle(c.phi + Math.PI)))
    expect(Math.abs(first(rows[1]) - first(rows[0]))).toBeCloseTo(pitch / 2, 9)
    expect(first(rows[2])).toBeCloseTo(first(rows[0]), 9)
    for (const c of copies) {
      expect(Math.abs(wrapAngle(c.phi - Math.PI))).toBeGreaterThanOrEqual(pitch / 4 - 1e-9)
    }
  })

  it('half-drop: every other column sits lower, and an odd count is made even', () => {
    const { copies, requested } = make({ layout: 'halfDrop', columns: 7, rows: 3, shift: 0.5 })
    expect(requested).toBe(8 * 3)
    const row = rowsOf(copies)[0].sort((a, b) => a.slot - b.slot)
    const pitch = row[0].s - rowsOf(copies)[1].sort((a, b) => a.slot - b.slot)[0].s
    for (let j = 0; j < row.length; j++) {
      expect(row[j].s - row[0].s).toBeCloseTo(j % 2 === 1 ? -pitch / 2 : 0, 9)
    }
    // the lowest shapes still end at the band
    expect(Math.max(...copies.map((c) => c.s + c.cellH / 2))).toBeCloseTo(bottomOf(cone), 9)
  })

  it('same spacing: narrower rows hold fewer shapes', () => {
    const steep = coneProfile(100, 50, 200)
    const { copies } = make({ columns: 12, rows: 5, rowFill: 'spacing', size: 10 }, steep)
    const rows = rowsOf(copies)
    const dWide = Math.max(...rows.map((r) => r[0].d))
    for (const row of rows) {
      expect(row.length).toBe(Math.max(1, Math.round((12 * row[0].d) / dWide)))
    }
    expect(rows[rows.length - 1].length).toBeLessThan(rows[0].length)
    // the gap along the surface stays within one shape's worth of the widest row's
    const pitches = rows.map((r) => (Math.PI * r[0].d) / r.length)
    expect(Math.max(...pitches) - Math.min(...pitches)).toBeLessThan(pitches[0] * 0.1)
  })

  it('refuses a pattern with too many shapes', () => {
    expect(() => make({ columns: 100, rows: 100 })).toThrow(/most a pattern can have/)
  })
})

describe('pattern: several shapes', () => {
  const shapes = [
    { aspect: 1, scale: 1 },
    { aspect: 2, scale: 1 },
    { aspect: 0.5, scale: 0.5 }
  ]

  it('sizes each shape by its longest side and its own multiplier', () => {
    const { copies } = make({ shapes, order: 'rows', rows: 3 })
    const byShape = (k: number): PatternCopy => copies.find((c) => c.shape === k) as PatternCopy
    expect([byShape(0).width, byShape(0).height]).toEqual([20, 20])
    expect([byShape(1).width, byShape(1).height]).toEqual([20, 10])
    expect([byShape(2).width, byShape(2).height]).toEqual([5, 10])
  })

  it('takes the shapes in turn, by row, or at random', () => {
    const turn = rowsOf(make({ shapes, order: 'sequence', columns: 6, rows: 2 }).copies)
    expect(turn[0].sort((a, b) => a.slot - b.slot).map((c) => c.shape)).toEqual([0, 1, 2, 0, 1, 2])
    expect(turn[1].sort((a, b) => a.slot - b.slot).map((c) => c.shape)).toEqual([1, 2, 0, 1, 2, 0])
    const byRow = rowsOf(make({ shapes, order: 'rows', columns: 6, rows: 4 }).copies)
    expect(byRow.map((r) => new Set(r.map((c) => c.shape)))).toEqual([new Set([0]), new Set([1]), new Set([2]), new Set([0])])
    const random = make({ shapes, order: 'random', columns: 20, rows: 5 }).copies.map((c) => c.shape)
    expect(new Set(random)).toEqual(new Set([0, 1, 2]))
  })
})

describe('pattern: randomness', () => {
  const jitter = { seed: 3, position: 4, rotation: 30, size: 20, skip: 25 }

  it('gives the same pattern for the same seed and another one for another seed', () => {
    const a = make({ random: jitter })
    expect(make({ random: jitter }).copies).toEqual(a.copies)
    expect(make({ random: { ...jitter, seed: 4 } }).copies).not.toEqual(a.copies)
  })

  it('keeps places, shapes and left-out copies when only the rotation changes', () => {
    const shapes = [
      { aspect: 1, scale: 1 },
      { aspect: 1.5, scale: 1 }
    ]
    const a = make({ shapes, order: 'random', random: { ...jitter, rotation: 0, position: 0 } }).copies
    const b = make({ shapes, order: 'random', random: { ...jitter, rotation: 45, position: 0 } }).copies
    expect(b.map((c) => c.slot)).toEqual(a.map((c) => c.slot))
    expect(b.map((c) => c.shape)).toEqual(a.map((c) => c.shape))
    expect(b.map((c) => c.phi)).toEqual(a.map((c) => c.phi))
    expect(b.map((c) => c.width)).toEqual(a.map((c) => c.width))
    expect(b.some((c, i) => c.rotation !== a[i].rotation)).toBe(true)
  })

  it('only removes more copies when more are left out', () => {
    const kept = (skip: number): Set<number> =>
      new Set(make({ columns: 20, rows: 10, size: 8, random: { ...jitter, skip } }).copies.map((c) => c.slot))
    const all = kept(0)
    const some = kept(10)
    const fewer = kept(40)
    expect(all.size).toBe(200)
    // about a tenth and about four tenths are gone
    expect(Math.abs(some.size - 180)).toBeLessThan(15)
    expect(Math.abs(fewer.size - 120)).toBeLessThan(25)
    expect(some.size).toBeLessThan(all.size)
    expect(fewer.size).toBeLessThan(some.size)
    for (const slot of fewer) expect(some.has(slot)).toBe(true)
  })

  it('never moves or grows a copy out of the band', () => {
    for (const layout of ['grid', 'brick', 'halfDrop', 'scatter', 'spiral'] as const) {
      const { copies } = make({ layout, random: { seed: 9, position: 60, rotation: 180, size: 50, skip: 0 } })
      expect(copies.length).toBeGreaterThan(0)
      for (const c of copies) {
        expect(c.s - c.cellH / 2).toBeGreaterThanOrEqual(TOP - 1e-9)
        expect(c.s + c.cellH / 2).toBeLessThanOrEqual(bottomOf(cone) + 1e-9)
        expect(c.phi).toBeGreaterThanOrEqual(-Math.PI)
        expect(c.phi).toBeLessThan(Math.PI)
      }
    }
  })

  it('turns and resizes within the limits asked for', () => {
    const { copies } = make({ rotation: 10, random: { seed: 5, position: 0, rotation: 15, size: 20, skip: 0 } })
    for (const c of copies) {
      const deg = (c.rotation * 180) / Math.PI
      expect(deg).toBeGreaterThanOrEqual(-5 - 1e-9)
      expect(deg).toBeLessThanOrEqual(25 + 1e-9)
      expect(c.width).toBeGreaterThanOrEqual(16 - 1e-9)
      expect(c.width).toBeLessThanOrEqual(24 + 1e-9)
    }
    expect(new Set(copies.map((c) => c.rotation)).size).toBeGreaterThan(20)
  })

  it('shrinks shapes with the diameter when asked to', () => {
    const { copies } = make({ shrink: true })
    const dFull = diameterAt(cone, TOP)
    for (const c of copies) {
      expect(c.width).toBeLessThanOrEqual(20 + 1e-9)
      // sized by the diameter of the row the copy belongs to
      expect(c.width / 20).toBeGreaterThan(diameterAt(cone, bottomOf(cone)) / dFull - 1e-9)
    }
    const rows = rowsOf(copies)
    expect(rows[3][0].width).toBeLessThan(rows[0][0].width)
  })
})

describe('pattern: scatter', () => {
  it('keeps every pair at least the minimum gap apart, across the seam too', () => {
    const { copies, unplaced } = make({ layout: 'scatter', count: 60, minGap: 4, size: 15 })
    expect(unplaced).toBe(0)
    expect(copies.length).toBe(60)
    let closest = Infinity
    for (let i = 0; i < copies.length; i++) {
      for (let j = i + 1; j < copies.length; j++) closest = Math.min(closest, separation(copies[i], copies[j]))
    }
    expect(closest).toBeGreaterThanOrEqual(4 - 1e-9)
    // spread over the whole turn, not gathered at the front
    expect(copies.some((c) => c.phi > 2.5)).toBe(true)
    expect(copies.some((c) => c.phi < -2.5)).toBe(true)
  })

  it('keeps the shapes already placed when more are asked for', () => {
    const few = make({ layout: 'scatter', count: 20 }).copies
    const more = make({ layout: 'scatter', count: 35 }).copies
    expect(more.slice(0, 20)).toEqual(few)
  })

  it('places what fits and counts the rest', () => {
    const { copies, requested, unplaced } = make({ layout: 'scatter', count: 400, minGap: 5, size: 30 })
    expect(requested).toBe(400)
    expect(unplaced).toBeGreaterThan(0)
    expect(copies.length + unplaced).toBe(400)
    expect(countOverlaps(copies)).toBe(0)
  })

  it('stays quick when the band is nearly full', () => {
    const started = performance.now()
    const { copies, unplaced } = make({ layout: 'scatter', count: 1500, minGap: 0.5, size: 3 })
    expect(copies.length + unplaced).toBe(1500)
    expect(copies.length).toBeGreaterThan(1400)
    expect(countOverlaps(copies)).toBe(0)
    // comparing every shape with every other one took over twenty seconds here
    expect(performance.now() - started).toBeLessThan(3000)
  })

  it('puts more shapes where the tumbler is wider', () => {
    const steep = coneProfile(120, 40, 200)
    const { copies } = make({ layout: 'scatter', count: 300, minGap: 0, size: 4 }, steep)
    const mid = (TOP + bottomOf(steep)) / 2
    const upper = copies.filter((c) => c.s < mid).length
    expect(upper).toBeGreaterThan(copies.length * 0.58)
  })
})

describe('pattern: spiral', () => {
  it('spaces the shapes evenly along the line, from the top of the band to the bottom', () => {
    const { copies } = make({ layout: 'spiral', count: 40, turns: 3 })
    expect(copies.length).toBe(40)
    expect(copies[0].s - copies[0].cellH / 2).toBeCloseTo(TOP, 9)
    expect(copies[39].s + copies[39].cellH / 2).toBeCloseTo(bottomOf(cone), 9)
    const steps: number[] = []
    for (let i = 1; i < copies.length; i++) {
      const a = copies[i - 1]
      const b = copies[i]
      steps.push(Math.hypot(b.s - a.s, (wrapAngle(b.phi - a.phi) * (a.d + b.d)) / 4))
    }
    const mean = steps.reduce((x, y) => x + y, 0) / steps.length
    for (const s of steps) expect(Math.abs(s - mean) / mean).toBeLessThan(0.005)
  })

  it('winds the asked number of turns, either way', () => {
    const total = (dir: 'left' | 'right'): number => {
      const { copies } = make({ layout: 'spiral', count: 60, turns: 2, spiralDir: dir })
      let sum = 0
      for (let i = 1; i < copies.length; i++) sum += wrapAngle(copies[i].phi - copies[i - 1].phi)
      return sum
    }
    expect(total('right')).toBeCloseTo(4 * Math.PI, 6)
    expect(total('left')).toBeCloseTo(-4 * Math.PI, 6)
  })
})

describe('pattern: overlap', () => {
  const copy = (over: Partial<PatternCopy>): PatternCopy => ({
    slot: 0,
    shape: 0,
    phi: 0,
    s: 100,
    d: 80,
    width: 20,
    height: 10,
    rotation: 0,
    cellW: 20,
    cellH: 10,
    ...over
  })

  it('measures the free distance between two rectangles on the surface', () => {
    const a = copy({})
    // 25 mm along the surface to the right: phi = 2 * 25 / 80
    expect(separation(a, copy({ phi: 25 / 40 }))).toBeCloseTo(5, 9)
    expect(separation(a, copy({ s: 118 }))).toBeCloseTo(8, 9)
    expect(separation(a, copy({ phi: 15 / 40 }))).toBeCloseTo(-5, 9)
    // across the seam the short way round counts
    expect(separation(copy({ phi: Math.PI - 0.2 }), copy({ phi: -Math.PI + 0.2 }))).toBeCloseTo(0.4 * 40 - 20, 9)
  })

  it('allows for rotation', () => {
    // two 20 x 10 rectangles turned 90 degrees are 10 wide
    const a = copy({ rotation: Math.PI / 2 })
    expect(separation(a, copy({ rotation: Math.PI / 2, phi: 15 / 40 }))).toBeCloseTo(5, 9)
    // a diamond next to a square: the corner reaches 10 * sqrt(2) from its centre
    const diamond = copy({ width: 20, height: 20, rotation: Math.PI / 4 })
    const square = copy({ width: 20, height: 20, phi: 30 / 40 })
    expect(separation(diamond, square)).toBeCloseTo(30 - 10 - 10 * Math.SQRT2, 9)
  })

  it('counts the copies that overlap another one', () => {
    expect(countOverlaps(make({ columns: 8, rows: 4, size: 20 }).copies)).toBe(0)
    // 8 x 40 mm does not fit round a 220 to 280 mm circumference
    expect(countOverlaps(make({ columns: 8, rows: 2, size: 40 }).copies)).toBe(16)
    // only the narrow rows are too tight
    const partly = countOverlaps(make({ columns: 8, rows: 6, size: 30 }).copies)
    expect(partly).toBeGreaterThan(0)
    expect(partly).toBeLessThan(48)
  })
})

const LAYOUTS = ['grid', 'brick', 'halfDrop', 'scatter', 'spiral'] as const
const GRIDS = ['grid', 'brick', 'halfDrop'] as const

/** The smallest free distance between any two copies. */
function closest(copies: PatternCopy[]): number {
  let least = Infinity
  for (let i = 0; i < copies.length; i++) {
    for (let j = i + 1; j < copies.length; j++) least = Math.min(least, separation(copies[i], copies[j]))
  }
  return least
}

function expectInBand(copies: PatternCopy[], profile: ProfileModel = cone): void {
  for (const c of copies) {
    expect(c.s - c.cellH / 2).toBeGreaterThanOrEqual(TOP - 1e-9)
    expect(c.s + c.cellH / 2).toBeLessThanOrEqual(bottomOf(profile) + 1e-9)
  }
}

describe('pattern: partial wrap', () => {
  const wild = { seed: 9, position: 40, rotation: 180, size: 50, skip: 0 }

  /** How far the copy reaches from the front, as an angle: it is widest where the tumbler is narrowest under it. */
  const reach = (c: PatternCopy, profile: ProfileModel = cone): number =>
    Math.abs(c.phi) + c.cellW / Math.min(diameterAt(profile, c.s - c.cellH / 2), diameterAt(profile, c.s + c.cellH / 2))

  it('keeps every shape inside the covered part, whatever the layout and the random settings', () => {
    for (const layout of LAYOUTS) {
      for (const arc of [90, 180, 300]) {
        for (const keepApart of [false, true]) {
          for (const random of [PATTERN.random, wild]) {
            const { copies, tooWide } = make({ layout, arc, keepApart, random, columns: 5, rows: 4, count: 12, size: 14 })
            expect(tooWide).toBe(false)
            expect(copies.length).toBeGreaterThan(0)
            expectInBand(copies)
            for (const c of copies) expect(reach(c)).toBeLessThan((arc * Math.PI) / 360)
          }
        }
      }
    }
  })

  it('spaces a grid like the front of a full wrap with proportionally more shapes', () => {
    const key = (c: PatternCopy): number => c.s * 1000 + c.phi
    const part = make({ arc: 180, columns: 4, rows: 3 }).copies.sort((a, b) => key(a) - key(b))
    const front = make({ columns: 8, rows: 3 })
      .copies.filter((c) => Math.abs(c.phi) < Math.PI / 2)
      .sort((a, b) => key(a) - key(b))
    expect(part.length).toBe(12)
    expect(front.length).toBe(12)
    part.forEach((c, i) => {
      expect(c.phi).toBeCloseTo(front[i].phi, 9)
      expect(c.s).toBeCloseTo(front[i].s, 9)
    })
    // and reports the gaps of that spacing
    const { gaps } = make({ arc: 180, columns: 4, rows: 3 })
    expect(gaps?.aroundWide).toBeCloseTo(make({ columns: 8, rows: 3 }).gaps?.aroundWide ?? 0, 9)
  })

  it('brick: a moved row starts a whole space in and holds one shape fewer', () => {
    const rows = rowsOf(make({ layout: 'brick', arc: 180, columns: 5, rows: 4, shift: 0.5, size: 12 }).copies)
    expect(rows.map((r) => r.length)).toEqual([5, 4, 5, 4])
    const pitch = Math.PI / 5
    for (const [r, row] of rows.entries()) {
      const phis = row.map((c) => c.phi).sort((a, b) => a - b)
      // both kinds of row are centred on the front
      expect(phis[0]).toBeCloseTo(-phis[phis.length - 1], 9)
      expect(phis[0]).toBeCloseTo(-Math.PI / 2 + (r % 2 === 1 ? 1 : 0.5) * pitch, 9)
      for (let i = 1; i < phis.length; i++) expect(phis[i] - phis[i - 1]).toBeCloseTo(pitch, 9)
    }
  })

  it('half-drop needs no even count without a seam', () => {
    expect(make({ layout: 'halfDrop', arc: 200, columns: 5, rows: 3, size: 12 }).requested).toBe(15)
    expect(make({ layout: 'halfDrop', columns: 5, rows: 3, size: 12 }).requested).toBe(18)
  })

  it('spiral: one turn is one pass across the covered part', () => {
    const { copies } = make({ layout: 'spiral', arc: 180, count: 60, turns: 3, size: 6 })
    expect(copies.length).toBe(60)
    const span = Math.max(...copies.map((c) => c.phi)) - Math.min(...copies.map((c) => c.phi))
    // from end to end, less the room the shapes need at both ends
    expect(span).toBeGreaterThan(Math.PI - 0.5)
    expect(span).toBeLessThan(Math.PI)
    // the line jumps back to the other end between passes
    let jumps = 0
    for (let i = 1; i < copies.length; i++) if (copies[i].phi < copies[i - 1].phi) jumps++
    expect(jumps).toBe(3)
  })

  it('scatter spreads over the covered part and keeps its gap', () => {
    const { copies, unplaced } = make({ layout: 'scatter', arc: 120, count: 30, minGap: 4, size: 12 })
    expect(unplaced).toBe(0)
    expect(copies.length).toBe(30)
    expect(closest(copies)).toBeGreaterThanOrEqual(4 - 1e-9)
    for (const c of copies) expect(reach(c)).toBeLessThan(Math.PI / 3)
    expect(copies.some((c) => c.phi > 0.7)).toBe(true)
    expect(copies.some((c) => c.phi < -0.7)).toBe(true)
  })

  it('is a full wrap at 360 degrees and beyond, and when the setting is missing', () => {
    const whole = make({ layout: 'brick', random: wild })
    expect(make({ layout: 'brick', random: wild, arc: 400 })).toEqual(whole)
    expect(make({ layout: 'brick', random: wild, arc: undefined as unknown as number })).toEqual(whole)
  })

  it('says when a shape is wider than the covered part', () => {
    for (const layout of LAYOUTS) {
      const made = make({ layout, arc: 20, size: 30, count: 3 })
      expect(made.tooWide).toBe(true)
      // what there is of it sits at the front
      for (const c of made.copies) expect(c.phi).toBe(0)
    }
    expect(make({ arc: 180 }).tooWide).toBe(false)
  })
})

describe('pattern: keeping shapes apart', () => {
  const wild = { seed: 11, position: 12, rotation: 60, size: 40, skip: 0 }
  const apart = { keepApart: true, minGap: 3 }

  it('keeps every pair the gap apart whatever the random settings, across the seam too', () => {
    for (const layout of ['grid', 'brick', 'halfDrop', 'spiral'] as const) {
      for (const seed of [1, 2, 3]) {
        for (const arc of [360, 200]) {
          const made = make({ ...apart, layout, arc, columns: 9, rows: 5, count: 30, random: { ...wild, seed } })
          expect(made.copies.length).toBeGreaterThan(5)
          expect(closest(made.copies)).toBeGreaterThanOrEqual(3 - 2e-6)
          expect(countOverlaps(made.copies)).toBe(0)
          expectInBand(made.copies)
        }
      }
    }
  })

  it('does so on a tumbler with a change of shape, with several shapes and with shrinking', () => {
    const shapes = [
      { aspect: 1, scale: 1 },
      { aspect: 2.5, scale: 1.2 },
      { aspect: 0.6, scale: 0.7 }
    ]
    for (const layout of ['grid', 'brick', 'halfDrop', 'spiral'] as const) {
      for (const shrink of [false, true]) {
        const made = make(
          { ...apart, layout, shapes, shrink, order: 'random', rotation: 25, columns: 7, rows: 6, count: 25, random: wild },
          stepped
        )
        expect(made.copies.length).toBeGreaterThan(5)
        expect(closest(made.copies)).toBeGreaterThanOrEqual(3 - 2e-6)
        expectInBand(made.copies, stepped)
      }
    }
  })

  it('grid layouts lose no shape: where there is no room, the random changes are held back', () => {
    for (const layout of GRIDS) {
      const calm = make({ ...apart, layout, columns: 9, rows: 5 })
      const shaken = make({ ...apart, layout, columns: 9, rows: 5, random: wild })
      expect(calm.unplaced).toBe(0)
      expect(calm.heldBack).toBe(0)
      expect(shaken.unplaced).toBe(0)
      expect(shaken.copies.map((c) => c.slot)).toEqual(calm.copies.map((c) => c.slot))
      expect(shaken.heldBack).toBeGreaterThan(0)
      expect(shaken.heldBack).toBeLessThanOrEqual(shaken.copies.length)
      // and they are not simply all put back in their places
      expect(shaken.copies.filter((c, i) => c.phi !== calm.copies[i].phi).length).toBeGreaterThan(calm.copies.length / 4)
    }
  })

  it('leaves a pattern with room to spare exactly as it was', () => {
    for (const layout of LAYOUTS) {
      const roomy = { layout, columns: 6, rows: 3, count: 8, size: 15, random: { seed: 4, position: 1, rotation: 5, size: 5, skip: 10 } }
      const kept = make({ ...roomy, ...apart })
      expect(kept.copies).toEqual(make({ ...roomy, minGap: 3, keepApart: false }).copies)
      expect(kept.heldBack).toBe(0)
      expect(kept.limited).toBeNull()
      expect(kept.unplaced).toBe(0)
    }
  })

  it('holds a copy back toward its own place, never further away or larger than asked', () => {
    const calm = make({ ...apart, columns: 9, rows: 5 }).copies
    const moved = make({ ...apart, columns: 9, rows: 5, random: { seed: 6, position: 15, rotation: 0, size: 0, skip: 0 } }).copies
    expect(moved.some((c, i) => c.phi !== calm[i].phi)).toBe(true)
    moved.forEach((c, i) => {
      const along = (wrapAngle(c.phi - calm[i].phi) * c.d) / 2
      expect(Math.hypot(along, c.s - calm[i].s)).toBeLessThanOrEqual(15 * 1.02)
    })
    const loose = { columns: 8, rows: 5, rotation: 10, random: { seed: 6, position: 0, rotation: 50, size: 30, skip: 0 } }
    const turned = make({ ...apart, ...loose })
    expect(turned.limited).toBeNull()
    expect(turned.heldBack).toBeGreaterThan(0)
    for (const c of turned.copies) {
      const deg = (c.rotation * 180) / Math.PI
      expect(deg).toBeGreaterThanOrEqual(-40 - 1e-9)
      expect(deg).toBeLessThanOrEqual(60 + 1e-9)
      expect(c.width).toBeGreaterThanOrEqual(14 - 1e-9)
      expect(c.width).toBeLessThanOrEqual(26 + 1e-9)
    }
    // a copy made smaller stays smaller: only growth is held back
    const plain = make(loose)
    expect(plain.copies.map((c) => c.slot)).toEqual(turned.copies.map((c) => c.slot))
    turned.copies.forEach((c, i) => {
      if (plain.copies[i].width < 20) expect(c.width).toBe(plain.copies[i].width)
      else expect(c.width).toBeLessThanOrEqual(plain.copies[i].width)
    })
  })

  it('holds no more shapes around than fit with the gap, evenly spaced', () => {
    const made = make({ ...apart, columns: 12, rows: 4 })
    const dNarrow = Math.min(...made.copies.map((c) => c.d))
    // 12 shapes of 20 with 3 between them need 276 mm; the narrowest row is about 228 mm round
    const fit = Math.floor((Math.PI * dNarrow) / 23)
    expect(fit).toBe(9)
    expect(made.limited).toEqual({ columns: fit })
    expect(made.requested).toBe(fit * 4)
    for (const row of rowsOf(made.copies)) {
      const phis = row.map((c) => c.phi).sort((a, b) => a - b)
      expect(phis.length).toBe(fit)
      for (let i = 1; i < phis.length; i++) expect(phis[i] - phis[i - 1]).toBeCloseTo((2 * Math.PI) / fit, 9)
    }
    expect(made.gaps?.aroundNarrow).toBeGreaterThanOrEqual(3)
    // one more would not have kept the gap
    expect((Math.PI * dNarrow) / (fit + 1) - 20).toBeLessThan(3)
    expect(make({ ...apart, columns: fit, rows: 4 }).limited).toBeNull()
    // the shapes may touch when no gap is asked for
    expect(make({ keepApart: true, minGap: 0, columns: 12, rows: 4 }).limited).toEqual({ columns: 11 })
  })

  it('and no more rows', () => {
    const height = bottomOf(cone) - TOP
    const fit = Math.floor((height - 20) / 23) + 1
    const made = make({ ...apart, columns: 6, rows: 20 })
    expect(made.limited).toEqual({ rows: fit })
    expect(rowsOf(made.copies).length).toBe(fit)
    expect(made.gaps?.rows).toBeGreaterThanOrEqual(3)
    expect((height - 20) / fit - 20).toBeLessThan(3)
    // the first and the last row still touch the band
    expect(Math.min(...made.copies.map((c) => c.s - c.cellH / 2))).toBeCloseTo(TOP, 9)
    expect(Math.max(...made.copies.map((c) => c.s + c.cellH / 2))).toBeCloseTo(bottomOf(cone), 9)
    // shapes taller than the band make one row
    expect(rowsOf(make({ ...apart, columns: 3, rows: 5, size: 250 }).copies).length).toBe(1)
  })

  it('half-drop keeps an even count and allows for the drop', () => {
    const made = make({ ...apart, layout: 'halfDrop', columns: 12, rows: 20, shift: 0.5 })
    expect(made.limited?.columns).toBe(8)
    const height = bottomOf(cone) - TOP
    const rows = Math.floor((height - 20) / 23 - 0.5) + 1
    expect(made.limited?.rows).toBe(rows)
    expect(made.requested).toBe(8 * rows)
    expect(made.gaps?.rows).toBeGreaterThanOrEqual(3)
    expect(Math.max(...made.copies.map((c) => c.s + c.cellH / 2))).toBeCloseTo(bottomOf(cone), 9)
    expect(closest(made.copies)).toBeGreaterThanOrEqual(3 - 2e-6)
  })

  it('same spacing: every row is limited by its own width', () => {
    const steep = coneProfile(100, 50, 200)
    const made = make({ ...apart, columns: 40, rows: 5, rowFill: 'spacing', size: 10 }, steep)
    const rows = rowsOf(made.copies)
    for (const row of rows) expect(row.length).toBe(Math.floor((Math.PI * row[0].d) / 13))
    expect(rows[rows.length - 1].length).toBeLessThan(rows[0].length)
    expect(made.limited).toEqual({ columns: rows[0].length })
    expect(closest(made.copies)).toBeGreaterThanOrEqual(3 - 2e-6)
  })

  it('on a partly covered turn the shapes at both ends lie inside it', () => {
    const made = make({ ...apart, arc: 120, columns: 12, rows: 3 })
    // a third of the narrowest row is about 76 mm: three shapes of 20 with 3 between them
    expect(made.limited).toEqual({ columns: 3 })
    expect(make({ ...apart, arc: 120, columns: 12, rows: 3, random: wild }).unplaced).toBe(0)
    // the gap alone would allow one more, but half a space would not take half a shape
    const tight = make({ keepApart: true, minGap: 0, arc: 36, columns: 5, rows: 2, size: 22 })
    expect(tight.limited).toEqual({ columns: 1 })
    expect(tight.tooWide).toBe(false)
  })

  it('a larger gap never gives more shapes', () => {
    for (const layout of ['grid', 'brick', 'halfDrop', 'spiral'] as const) {
      const counts = [0, 1, 3, 6, 12, 30].map(
        (minGap) => make({ keepApart: true, minGap, layout, columns: 14, rows: 12, count: 80, turns: 3 }).copies.length
      )
      for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1])
      expect(counts[counts.length - 1]).toBeLessThan(counts[0])
      expect(counts[counts.length - 1]).toBeGreaterThan(0)
    }
  })

  it('spiral: holds no more shapes than fit along the line, still evenly spaced', () => {
    const made = make({ ...apart, layout: 'spiral', count: 60, turns: 2 })
    const fit = made.limited?.count ?? 0
    expect(fit).toBeGreaterThan(10)
    expect(fit).toBeLessThan(60)
    expect(made.copies.length).toBe(fit)
    expect(made.unplaced).toBe(0)
    expect(closest(made.copies)).toBeGreaterThanOrEqual(3 - 2e-6)
    // one more would have come too close
    expect(closest(make({ layout: 'spiral', count: fit + 1, turns: 2 }).copies)).toBeLessThan(3)
    expect(made.copies[0].s - 10).toBeCloseTo(TOP, 9)
    expect(made.copies[fit - 1].s + 10).toBeCloseTo(bottomOf(cone), 9)
    const steps: number[] = []
    for (let i = 1; i < fit; i++) {
      const a = made.copies[i - 1]
      const b = made.copies[i]
      steps.push(Math.hypot(b.s - a.s, (wrapAngle(b.phi - a.phi) * (a.d + b.d)) / 4))
    }
    const mean = steps.reduce((x, y) => x + y, 0) / steps.length
    for (const s of steps) expect(Math.abs(s - mean) / mean).toBeLessThan(0.005)
  })

  it('spiral: turns that lie too close leave shapes out', () => {
    // 12 turns down a band of about 180 mm are 15 mm apart, less than a shape of 20
    const made = make({ ...apart, layout: 'spiral', count: 200, turns: 12 })
    expect(made.unplaced).toBeGreaterThan(0)
    expect(made.copies.length).toBeGreaterThan(5)
    expect(made.copies.length + made.unplaced).toBe(made.requested)
    expect(closest(made.copies)).toBeGreaterThanOrEqual(3 - 2e-6)
    // a line straight down has nothing beside it
    const column = make({ ...apart, layout: 'spiral', count: 200, turns: 0 })
    expect(column.unplaced).toBe(0)
    expect(column.copies.length).toBe(column.limited?.count)
  })

  it('leaves scatter as it is, which keeps its gap by itself', () => {
    const over = { layout: 'scatter' as const, count: 40, minGap: 3, random: wild }
    expect(make({ ...over, keepApart: true })).toEqual(make({ ...over, keepApart: false }))
  })

  it('gives the same pattern every time, and one that does not depend on the shapes left out', () => {
    const over = { ...apart, layout: 'brick' as const, columns: 9, rows: 5, random: { ...wild, skip: 30 } }
    const a = make(over)
    expect(make(over)).toEqual(a)
    expect(a.copies.length).toBeLessThan(a.requested)
    expect(closest(a.copies)).toBeGreaterThanOrEqual(3 - 2e-6)
  })

  it('stays quick with as many shapes as a pattern can have', () => {
    const started = performance.now()
    const made = make({
      keepApart: true,
      minGap: 0.5,
      layout: 'brick',
      columns: 50,
      rows: 40,
      size: 3,
      random: { seed: 2, position: 3, rotation: 90, size: 40, skip: 0 }
    })
    expect(made.copies.length).toBe(2000)
    expect(made.heldBack).toBeGreaterThan(100)
    expect(countOverlaps(made.copies)).toBe(0)
    expect(performance.now() - started).toBeLessThan(1500)
  })
})

describe('pattern: maps', () => {
  const machine: LayoutInput['machine'] = { dRefMode: 'large', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
  const base: LayoutInput = {
    profilePoints: CONE_POINTS,
    variant: 'pattern',
    logo: { width: 80, height: 60, top: 40, mapping: 'level' },
    pattern: PATTERN,
    continuous: { top: 10, bottom: 10, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
    machine
  }
  const withPattern = (over: Partial<PatternInput>, points = CONE_POINTS): LayoutInput => ({
    ...base,
    profilePoints: points,
    pattern: { ...PATTERN, ...over }
  })

  it('a moved map is the same map somewhere else', () => {
    const ctx = { profile: stepped, dRef: 84, tilt: 0.03, sTop: 100 }
    for (const inner of [createLevelMap(ctx, 30, 40), createStickerMap({ ...ctx, sTop: 20 }, 30, 40)]) {
      const moved = offsetMap(inner, 55, 12, 1.25)
      expect(moved.breaksY).toEqual(inner.breaksY)
      for (const [X, Y] of [
        [0, 0],
        [30, 40],
        [7, 19],
        [22, 33]
      ]) {
        const a = inner.eval(X, Y)
        const b = moved.eval(X, Y)
        expect(b.u).toBeCloseTo(a.u + 55, 12)
        expect(b.v).toBeCloseTo(a.v + 12, 12)
        expect([b.ux, b.uy, b.vx, b.vy]).toEqual([a.ux, a.uy, a.vx, a.vy])
        expect(moved.bandOf(Y)).toBe(inner.bandOf(Y))
        const back = moved.inverse(b.u, b.v)
        expect(back.X).toBeCloseTo(X, 9)
        expect(back.Y).toBeCloseTo(Y, 9)
        expect(moved.surface(X, Y).phi).toBeCloseTo(inner.surface(X, Y).phi + 1.25, 12)
        expect(moved.surface(X, Y).s).toBeCloseTo(inner.surface(X, Y).s, 12)
      }
    }
    // at a change of section both sides give the same point
    const level = offsetMap(createLevelMap(ctx, 30, 40), 55, 12, 1.25)
    expect(level.breaksY.length).toBe(1)
    const y = level.breaksY[0]
    const above = level.eval(4, y, 0)
    const below = level.eval(4, y, 1)
    expect(above.u).toBeCloseTo(below.u, 9)
    expect(above.v).toBeCloseTo(below.v, 9)
    expect(above.uy).not.toBeCloseTo(below.uy, 6)
  })

  it('every copy lands where its place on the tumbler says, for both placements', () => {
    for (const points of [CONE_POINTS, STEPPED_POINTS]) {
      for (const mapping of ['level', 'sticker'] as const) {
        const input = withPattern({ mapping, layout: 'brick', columns: 7, rows: 5 }, points)
        const layout = computeLayout(input)
        const profile = layout.profile
        const origin = travelAt(profile, layout.sTop, layout.tilt)
        expect(layout.pattern?.copies.length).toBeGreaterThan(20)
        for (const c of layout.pattern?.copies ?? []) {
          for (const [fx, fy] of [
            [0.5, 0.5],
            [0, 0],
            [1, 1],
            [0.2, 0.9]
          ]) {
            const X = fx * c.cellW
            const Y = fy * c.cellH
            const e = c.map.eval(X, Y)
            const on = c.map.surface(X, Y)
            // the rotary turns canvas distance u into the angle 2u / dRef
            expect(e.u).toBeCloseTo((on.phi * layout.dRef) / 2, 9)
            expect(e.v).toBeCloseTo(travelAt(profile, on.s, layout.tilt) - origin, 9)
            const back = c.map.inverse(e.u, e.v)
            expect(back.X).toBeCloseTo(X, 7)
            expect(back.Y).toBeCloseTo(Y, 7)
          }
          // the centre of the rectangle is the copy's place (half of a cut copy sits one turn away)
          const centre = c.map.surface(c.cellW / 2, c.cellH / 2)
          expect(centre.s).toBeCloseTo(c.s, 9)
          expect(centre.phi).toBeCloseTo(c.phi + c.turn * 2 * Math.PI, 9)
          // the plain-data form builds the same map
          const again = buildMap(c.spec).eval(c.cellW * 0.3, c.cellH * 0.7)
          const direct = c.map.eval(c.cellW * 0.3, c.cellH * 0.7)
          expect(again.u).toBeCloseTo(direct.u, 12)
          expect(again.v).toBeCloseTo(direct.v, 12)
        }
      }
    }
  })

  it('a circle measures the same in every copy, wherever it sits on the taper', () => {
    for (const points of [CONE_POINTS, STEPPED_POINTS]) {
      const layout = computeLayout(withPattern({ columns: 6, rows: 6, size: 24 }, points))
      const profile = layout.profile
      const r = 9
      for (const c of layout.pattern?.copies ?? []) {
        const cx = c.cellW / 2
        const cy = c.cellH / 2
        // across: distance along the surface between the left and the right point
        const left = c.map.surface(cx - r, cy)
        const right = c.map.surface(cx + r, cy)
        expect(((right.phi - left.phi) * diameterAt(profile, left.s)) / 2).toBeCloseTo(2 * r, 9)
        // along: distance from the top point to the bottom point
        expect(c.map.surface(cx, cy + r).s - c.map.surface(cx, cy - r).s).toBeCloseTo(2 * r, 9)
        // and at every other height the chord has its true length
        for (const dy of [-6, 3, 8]) {
          const half = Math.sqrt(r * r - dy * dy)
          const a = c.map.surface(cx - half, cy + dy)
          const b = c.map.surface(cx + half, cy + dy)
          expect(((b.phi - a.phi) * diameterAt(profile, a.s)) / 2).toBeCloseTo(2 * half, 9)
        }
      }
    }
  })

  it('does not move the rotary settings or the file size with the random settings', () => {
    const calm = computeLayout(base)
    const wild = computeLayout(
      withPattern({ layout: 'scatter', count: 50, random: { seed: 99, position: 9, rotation: 80, size: 40, skip: 30 } })
    )
    expect(wild.dRef).toBe(calm.dRef)
    expect(wild.tilt).toBe(calm.tilt)
    expect(wild.bounds).toEqual(calm.bounds)
    expect(wild.designW).toBe(calm.designW)
  })

  it('gives the same copies after the input has been sent as plain data', () => {
    const input = withPattern({ layout: 'scatter', count: 25, random: { seed: 5, position: 0, rotation: 20, size: 10, skip: 5 } })
    const a = computeLayout(input).pattern?.copies.map((c) => [c.phi, c.s, c.rotation, c.spec])
    const b = computeLayout(JSON.parse(JSON.stringify(input)) as LayoutInput).pattern?.copies.map((c) => [
      c.phi,
      c.s,
      c.rotation,
      c.spec
    ])
    expect(b).toEqual(a)
  })

  it('cuts a copy that crosses the seam into two, one turn apart', () => {
    // one shape, half a turn round: its centre is exactly on the seam
    const input = withPattern({ layout: 'spiral', count: 1, turns: 1, size: 30 })
    const p = computeLayout(input).pattern
    const turn = Math.PI * computeLayout(input).dRef
    expect(p?.count).toBe(1)
    expect(p?.split).toBe(1)
    expect(p?.copies.length).toBe(2)
    const [a, b] = p?.copies ?? []
    expect(a.number).toBe(b.number)
    expect(Math.abs(a.spec.du - b.spec.du)).toBeCloseTo(turn, 9)
    expect(Math.abs(a.bounds.uMin - b.bounds.uMin)).toBeCloseTo(turn, 9)
    // one of the two is the copy itself, the other the half moved by a turn
    expect([Math.abs(a.turn), Math.abs(b.turn)].sort()).toEqual([0, 1])
    expect(Math.sign(b.spec.du - a.spec.du)).toBe(b.turn - a.turn)
  })

  it('or leaves it out when asked to keep the seam clear', () => {
    const tight = withPattern({ layout: 'brick', columns: 8, rows: 4, size: 28 })
    const split = computeLayout(tight).pattern
    expect(split?.split).toBeGreaterThan(0)
    expect(split?.count).toBe(32)
    expect(split?.copies.length).toBe(32 + (split?.split ?? 0))

    const layout = computeLayout({ ...tight, pattern: { ...tight.pattern, seam: 'skip' } })
    const clear = layout.pattern
    expect(clear?.split).toBe(0)
    expect(clear?.leftAtSeam).toBe(split?.split)
    expect(clear?.count).toBe(32 - (split?.split ?? 0))
    const turn = Math.PI * layout.dRef
    for (const c of clear?.copies ?? []) {
      expect(c.bounds.uMin).toBeGreaterThanOrEqual(-turn / 2 - 1e-6)
      expect(c.bounds.uMax).toBeLessThanOrEqual(turn / 2 + 1e-6)
    }
  })

  it('keeps the seam clear by itself while the shapes are narrow enough', () => {
    for (const layout of ['grid', 'brick'] as const) {
      const p = computeLayout(withPattern({ layout, columns: 8, rows: 4, size: 12 })).pattern
      expect(p?.split).toBe(0)
    }
  })

  it('warns about overlaps, shapes that do not fit and sticker shapes across a section', () => {
    const overlap = computeLayout(withPattern({ columns: 8, rows: 2, size: 40 }))
    expect(overlap.pattern?.overlaps).toBe(16)
    expect(overlap.warnings.some((w) => w.startsWith('16 shapes overlap'))).toBe(true)

    const full = computeLayout(withPattern({ layout: 'scatter', count: 400, minGap: 5, size: 30 }))
    expect(full.warnings.some((w) => /^Only \d+ of 400 shapes fit/.test(w))).toBe(true)

    const sticker = computeLayout(withPattern({ mapping: 'sticker', columns: 6, rows: 7, size: 20 }, STEPPED_POINTS))
    expect(sticker.stickerFallback).toBe(true)
    expect(sticker.warnings.some((w) => w.includes('change of section'))).toBe(true)
    const kinds = new Set(sticker.pattern?.copies.map((c) => c.spec.kind))
    expect(kinds).toEqual(new Set(['level', 'sticker']))

    const tall = computeLayout(withPattern({ size: 250 }))
    expect(tall.warnings.some((w) => w.includes('taller than the band'))).toBe(true)
  })

  it('makes the file as wide as the covered part, with every copy whole inside it', () => {
    const random = { seed: 2, position: 30, rotation: 40, size: 30, skip: 0 }
    for (const points of [CONE_POINTS, STEPPED_POINTS]) {
      for (const mapping of ['level', 'sticker'] as const) {
        for (const layout of LAYOUTS) {
          const l = computeLayout(withPattern({ arc: 150, mapping, layout, columns: 5, rows: 5, count: 14, size: 18, random }, points))
          const turn = Math.PI * l.dRef
          expect(l.bounds.uMax - l.bounds.uMin).toBeCloseTo((turn * 150) / 360, 9)
          expect(l.bounds.uMin).toBeCloseTo(-l.bounds.uMax, 12)
          expect(l.clip).toEqual(l.bounds)
          const p = l.pattern
          expect(p?.count).toBeGreaterThan(5)
          expect(p?.split).toBe(0)
          expect(p?.leftAtSeam).toBe(0)
          for (const c of p?.copies ?? []) {
            expect(c.turn).toBe(0)
            expect(c.bounds.uMin).toBeGreaterThan(l.bounds.uMin)
            expect(c.bounds.uMax).toBeLessThan(l.bounds.uMax)
          }
        }
      }
    }
  })

  it('does not move the rotary settings with the covered part, nor the file size with the random settings', () => {
    const whole = computeLayout(base)
    const part = computeLayout(withPattern({ arc: 120 }))
    expect(part.dRef).toBe(whole.dRef)
    expect(part.tilt).toBe(whole.tilt)
    expect(part.designW).toBe(whole.designW)
    expect(part.bounds.vMax).toBe(whole.bounds.vMax)
    expect(part.bounds.uMax).toBeCloseTo(whole.bounds.uMax / 3, 12)
    const wild = computeLayout(
      withPattern({ arc: 120, layout: 'brick', keepApart: true, random: { seed: 99, position: 9, rotation: 80, size: 40, skip: 30 } })
    )
    expect(wild.bounds).toEqual(part.bounds)
  })

  it('reports what keeping the shapes apart did', () => {
    const limited = computeLayout(withPattern({ keepApart: true, minGap: 3, columns: 12, rows: 20 }))
    expect(limited.pattern?.limited).toEqual({ columns: 9, rows: 7 })
    expect(limited.pattern?.count).toBe(63)
    expect(limited.pattern?.overlaps).toBe(0)
    expect(limited.warnings).toEqual([])

    const held = computeLayout(
      withPattern({ keepApart: true, minGap: 3, columns: 9, rows: 5, random: { seed: 11, position: 12, rotation: 60, size: 40, skip: 0 } })
    )
    expect(held.pattern?.heldBack).toBeGreaterThan(0)
    expect(held.pattern?.overlaps).toBe(0)
    expect(held.warnings).toEqual([])

    const crowded = computeLayout(withPattern({ keepApart: true, minGap: 3, layout: 'spiral', count: 200, turns: 12 }))
    expect(crowded.pattern?.unplaced).toBeGreaterThan(1)
    expect(crowded.warnings.some((w) => /^\d+ shapes had no room and were left out\.$/.test(w))).toBe(true)

    const narrow = computeLayout(withPattern({ arc: 20, size: 30 }))
    expect(narrow.warnings.some((w) => w.includes('wider than the part of the tumbler'))).toBe(true)
  })
})
