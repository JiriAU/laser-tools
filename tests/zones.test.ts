import { describe, expect, it } from 'vitest'
import type { Pt, Subpath } from '../src/renderer/src/core/bezier/cubic'
import { type LayoutInput, type PatternCopy, buildProfile, computeLayout, coneProfile, diameterAt, generatePattern, separation, travelAt } from '../src/renderer/src/core/geometry'
import {
  MAX_ZONES,
  ZONE_KINDS,
  type Zone,
  type ZoneFrame,
  readZone,
  readZones,
  turnNeeded,
  turnShortfalls,
  wrapDegrees,
  zoneBlocks,
  zoneName,
  zoneRings,
  zoneSpan
} from '../src/renderer/src/core/geometry/zones'
import { artworkOnZones, frameThrough } from '../src/renderer/src/core/shape/keepOut'
import type { FlatGroup, FlatImage, FlatPath } from '../src/renderer/src/core/svg/types'
import { BLANK_PROJECT, readProjectSettings } from '../src/renderer/src/tools/tapered-tumbler/projectData'
import { DEFAULTS } from '../src/renderer/src/tools/tapered-tumbler/settings'
import { SETTINGS_VERSION } from '../src/renderer/src/tools/tapered-tumbler/settingsMigration'
import { toLayoutInput } from '../src/renderer/src/tools/tapered-tumbler/store'
import { PATTERN } from './patternInput'

// A straight tumbler, 80 mm across and 150 mm long, and the reference cone.
const straight = buildProfile([
  { z: 0, d: 80 },
  { z: 150, d: 80 }
])
const cone = coneProfile(90, 70, 200)

const zone = (over: Partial<Zone> = {}): Zone => ({ name: 'Handle', at: 180, width: 30, top: 20, height: 100, turn: 0, ...over })

/** The straight tumbler laid out flat at its own size, uncut. */
const FLAT: ZoneFrame = { perRadian: 40, turn: 80 * Math.PI, tilt: 0, origin: 0, within: null }

function box(points: Pt[]): { minX: number; maxX: number; minY: number; maxY: number } {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

describe('keep-out zones: reading', () => {
  it('brings an angle into the half turn either side of the front', () => {
    expect(wrapDegrees(0)).toBe(0)
    expect(wrapDegrees(180)).toBe(180)
    expect(wrapDegrees(190)).toBe(-170)
    expect(wrapDegrees(-190)).toBe(170)
    expect(wrapDegrees(540)).toBe(180)
    expect(wrapDegrees(-90)).toBe(-90)
  })

  it('makes every number of a zone usable', () => {
    expect(readZone({ name: 'Plate', at: 270, width: 40, top: -5, height: 20, turn: 900 })).toEqual({ name: 'Plate', at: -90, width: 40, top: 0, height: 20, turn: 360 })
    expect(readZone({ width: 10, height: 10 })).toEqual({ name: '', at: 180, width: 10, top: 0, height: 10, turn: 0 })
    expect(readZone({ width: -4, height: Number.NaN, at: 'back', name: 7 })).toEqual({ name: '', at: 180, width: 0, top: 0, height: 0, turn: 0 })
    expect(readZone({ name: 'x'.repeat(200), width: 1, height: 1 })?.name.length).toBe(60)
  })

  it('drops what is not a zone', () => {
    expect(readZone(null)).toBeNull()
    expect(readZone('handle')).toBeNull()
    expect(readZone([1, 2])).toBeNull()
    expect(readZone({ name: 'No size' })).toBeNull()
    expect(readZones('none')).toEqual([])
    expect(readZones(undefined)).toEqual([])
    expect(readZones([zone(), null, 5, { width: 'wide', height: 3 }, zone({ name: 'Second' })]).map((z) => z.name)).toEqual(['Handle', 'Second'])
  })

  it('keeps no more zones than a tumbler can have', () => {
    expect(readZones(Array.from({ length: 40 }, () => zone())).length).toBe(MAX_ZONES)
  })

  it('names a zone by its place in the list when it has no name', () => {
    expect(zoneName(zone({ name: '  Logo plate ' }), 3)).toBe('Logo plate')
    expect(zoneName(zone({ name: '   ' }), 3)).toBe('Zone 4')
  })

  it('offers a handle, a logo plate and a weld seam to start from, each a usable zone', () => {
    expect(ZONE_KINDS.map((k) => k.value)).toEqual(['handle', 'plate', 'seam'])
    for (const kind of ZONE_KINDS) expect(readZone(kind.zone)).toEqual(kind.zone)
    // only the handle sticks out
    expect(ZONE_KINDS.filter((k) => k.zone.turn > 0).map((k) => k.value)).toEqual(['handle'])
  })
})

describe('keep-out zones: on the tumbler', () => {
  it('keeps the part of a zone that is on the tumbler', () => {
    expect(zoneSpan(straight, zone({ top: 20, height: 100 }))).toEqual({ top: 20, bottom: 120 })
    expect(zoneSpan(straight, zone({ top: 100, height: 500 }))).toEqual({ top: 100, bottom: 150 })
    expect(zoneSpan(straight, zone({ top: 150, height: 20 }))).toBeNull()
    expect(zoneSpan(straight, zone({ top: 400, height: 20 }))).toBeNull()
    expect(zoneSpan(straight, zone({ width: 0 }))).toBeNull()
    expect(zoneSpan(straight, zone({ height: 0 }))).toBeNull()
  })

  it('cuts a zone into low rectangles that cover it without a break', () => {
    const blocks = zoneBlocks(straight, zone({ at: 90, width: 30, top: 20, height: 100 }))
    expect(blocks.length).toBe(9)
    let s = 20
    for (const b of blocks) {
      expect(b.height).toBeLessThanOrEqual(12 + 1e-9)
      expect(b.s - b.height / 2).toBeCloseTo(s, 9)
      expect(b.phi).toBeCloseTo(Math.PI / 2, 12)
      expect(b.width).toBe(30)
      expect(b.d).toBe(80)
      expect(b.rotation).toBe(0)
      expect(b.slot).toBeLessThan(0)
      s += b.height
    }
    expect(s).toBeCloseTo(120, 9)
    expect(zoneBlocks(straight, zone({ top: 400 }))).toEqual([])
  })

  it('gives each rectangle the diameter where it lies, and never more width than the tumbler is around', () => {
    const blocks = zoneBlocks(cone, zone({ width: 1000, top: 0, height: 1000 }))
    for (const b of blocks) {
      expect(b.d).toBeCloseTo(diameterAt(cone, b.s), 9)
      expect(b.width).toBeCloseTo(Math.PI * b.d, 9)
    }
    expect(blocks[0].d).toBeGreaterThan(blocks[blocks.length - 1].d)
  })
})

describe('keep-out zones: laid out flat', () => {
  it('is a rectangle on a straight tumbler', () => {
    const rings = zoneRings(straight, zone({ at: 0, width: 20, top: 10, height: 30 }), FLAT)
    expect(rings.length).toBe(1)
    const b = box(rings[0])
    expect(b.minX).toBeCloseTo(-10, 9)
    expect(b.maxX).toBeCloseTo(10, 9)
    expect(b.minY).toBeCloseTo(10, 9)
    expect(b.maxY).toBeCloseTo(40, 9)
  })

  it('lies to the right of the front for a positive angle, and measures from the top of the band', () => {
    const rings = zoneRings(straight, zone({ at: 90, width: 20, top: 30, height: 30 }), { ...FLAT, origin: 25 })
    const b = box(rings[0])
    expect((b.minX + b.maxX) / 2).toBeCloseTo((Math.PI / 2) * 40, 9)
    expect(b.minY).toBeCloseTo(5, 9)
    expect(zoneRings(straight, zone({ at: -90, width: 20 }), FLAT)[0][0].x).toBeLessThan(0)
  })

  it('takes more of the turn where a tapered tumbler is narrower', () => {
    // one radian is as long in the file as at the rim, so the zone is 30 wide at the rim and wider below
    const frame: ZoneFrame = { perRadian: 45, turn: 90 * Math.PI, tilt: 0, origin: 0, within: null }
    const ring = zoneRings(cone, zone({ at: 0, width: 30, top: 0, height: cone.length }), frame)[0]
    const b = box(ring)
    const atTop = ring.filter((p) => Math.abs(p.y - b.minY) < 1e-6).map((p) => p.x)
    const atBottom = ring.filter((p) => Math.abs(p.y - b.maxY) < 1e-6).map((p) => p.x)
    expect(Math.max(...atTop) - Math.min(...atTop)).toBeCloseTo(30, 6)
    expect(Math.max(...atBottom) - Math.min(...atBottom)).toBeCloseTo((30 * 90) / 70, 6)
  })

  it('follows the travel of the laser when the tumbler is tilted', () => {
    const tilt = 0.05
    const ring = zoneRings(cone, zone({ at: 0, top: 20, height: 50 }), { perRadian: 45, turn: 90 * Math.PI, tilt, origin: travelAt(cone, 10, tilt), within: null })[0]
    const b = box(ring)
    expect(b.minY).toBeCloseTo(travelAt(cone, 20, tilt) - travelAt(cone, 10, tilt), 9)
    expect(b.maxY).toBeCloseTo(travelAt(cone, 70, tilt) - travelAt(cone, 10, tilt), 9)
  })

  it('is cut in two at the seam of a wrap, one half at each end', () => {
    const half = FLAT.turn / 2
    const rings = zoneRings(straight, zone({ at: 180, width: 30 }), { ...FLAT, within: { uMin: -half, uMax: half } })
    expect(rings.length).toBe(2)
    const boxes = rings.map(box).sort((a, b) => a.minX - b.minX)
    expect(boxes[0].minX).toBeCloseTo(-half, 9)
    expect(boxes[0].maxX).toBeCloseTo(-half + 15, 9)
    expect(boxes[1].minX).toBeCloseTo(half - 15, 9)
    expect(boxes[1].maxX).toBeCloseTo(half, 9)
  })

  it('stays whole when it is clear of the seam, and uncut when the picture is', () => {
    const half = FLAT.turn / 2
    expect(zoneRings(straight, zone({ at: 60 }), { ...FLAT, within: { uMin: -half, uMax: half } }).length).toBe(1)
    expect(zoneRings(straight, zone({ at: 180 }), FLAT).length).toBe(1)
    expect(zoneRings(straight, zone({ top: 400 }), FLAT)).toEqual([])
  })
})

describe('keep-out zones: how far the tumbler turns', () => {
  it('works out the turn a design needs from its width in the file', () => {
    expect(turnNeeded(100, 400)).toBe(90)
    expect(turnNeeded(400, 400)).toBe(360)
    expect(turnNeeded(900, 400)).toBe(360)
    expect(turnNeeded(100, 0)).toBe(0)
  })

  it('names the zones that do not let the tumbler turn far enough', () => {
    const zones = [zone({ turn: 270 }), zone({ turn: 0 }), zone({ turn: 120 }), zone({ turn: 360 })]
    expect(turnShortfalls(zones, 300)).toEqual([
      { index: 0, allowed: 270 },
      { index: 2, allowed: 120 }
    ])
    expect(turnShortfalls(zones, 270.2)).toEqual([{ index: 2, allowed: 120 }])
    expect(turnShortfalls(zones, 90)).toEqual([])
  })
})

describe('keep-out zones: patterns', () => {
  const TOP = 10
  const BOTTOM = straight.length - 10
  const handle = zone({ at: 180, width: 30, top: 0, height: 150 })
  const blocks = zoneBlocks(straight, handle)
  const onZone = (c: PatternCopy, gap = 0): boolean => blocks.some((b) => separation(c, b) < gap - 1e-6)

  it('leaves out the shapes whose place is in a zone, and counts them', () => {
    // nine columns: the two nearest the back of every row reach onto the zone
    const input = { ...PATTERN, columns: 9, rows: 4, shift: 0, size: 14 }
    const free = generatePattern(straight, TOP, BOTTOM, input)
    const made = generatePattern(straight, TOP, BOTTOM, input, blocks)
    expect(free.copies.length).toBe(36)
    expect(free.blocked).toBe(0)
    expect(free.copies.filter((c) => onZone(c)).length).toBeGreaterThan(0)
    expect(made.blocked).toBe(free.copies.filter((c) => onZone(c)).length)
    expect(made.copies.length).toBe(36 - made.blocked)
    expect(made.copies.some((c) => onZone(c))).toBe(false)
    // the others are where they were
    for (const c of made.copies) expect(free.copies.find((f) => f.slot === c.slot)).toEqual(c)
  })

  it('keeps the shapes as far from a zone as from each other when they are kept apart', () => {
    // eight columns: the two nearest the back are 15.7 mm from it, so their edges are 8.7 mm away
    const beside = zoneBlocks(straight, zone({ at: 180, width: 13.4, top: 0, height: 150 }))
    const left = (minGap: number, keepApart: boolean): number =>
      generatePattern(straight, TOP, BOTTOM, { ...PATTERN, columns: 8, rows: 4, shift: 0, size: 14, minGap, keepApart }, beside).blocked
    // the zone ends 2 mm from those shapes: fine while they may touch, too close once they keep 5 mm
    expect(left(5, false)).toBe(0)
    expect(left(1, true)).toBe(0)
    expect(left(5, true)).toBe(8)
    const made = generatePattern(straight, TOP, BOTTOM, { ...PATTERN, columns: 9, rows: 4, shift: 0, size: 14, minGap: 5, keepApart: true }, blocks)
    expect(made.copies.some((c) => onZone(c, 5))).toBe(false)
  })

  it('gives a shape less of its random changes before leaving it out', () => {
    const input = { ...PATTERN, columns: 9, rows: 4, shift: 0.5, size: 12, random: { seed: 11, position: 100, rotation: 100, size: 30, skip: 0 } }
    const loose = generatePattern(straight, TOP, BOTTOM, input)
    const made = generatePattern(straight, TOP, BOTTOM, input, blocks)
    const plain = generatePattern(straight, TOP, BOTTOM, { ...input, random: { ...input.random, position: 0, rotation: 0, size: 0 } }, blocks)
    // left to themselves some shapes wander onto the zone
    expect(loose.copies.filter((c) => onZone(c)).length).toBeGreaterThan(made.blocked)
    expect(made.copies.some((c) => onZone(c))).toBe(false)
    expect(made.copies.length).toBe(36 - made.blocked)
    // a shape whose own place is free is never lost to the zone
    for (const c of plain.copies) expect(made.copies.some((m) => m.slot === c.slot)).toBe(true)
    expect(made.heldBack).toBeGreaterThan(0)
  })

  it('scatters the shapes clear of a zone and still places them all', () => {
    const made = generatePattern(straight, TOP, BOTTOM, { ...PATTERN, layout: 'scatter', count: 24, size: 12, minGap: 3 }, blocks)
    expect(made.copies.length).toBe(24)
    expect(made.unplaced).toBe(0)
    expect(made.copies.some((c) => onZone(c, 3))).toBe(false)
  })

  it('places fewer scattered shapes when zones leave no room for them all', () => {
    // three quarters of the way round is taken
    const most = zoneBlocks(straight, zone({ at: 180, width: 0.75 * 80 * Math.PI, top: 0, height: 150 }))
    const made = generatePattern(straight, TOP, BOTTOM, { ...PATTERN, layout: 'scatter', count: 60, size: 16, minGap: 3 }, most)
    const free = generatePattern(straight, TOP, BOTTOM, { ...PATTERN, layout: 'scatter', count: 60, size: 16, minGap: 3 })
    expect(made.copies.length).toBeLessThan(free.copies.length)
    expect(made.unplaced).toBe(60 - made.copies.length)
    expect(made.copies.some((c) => most.some((b) => separation(c, b) < 3 - 1e-6))).toBe(false)
  })

  it('changes nothing for a zone that the pattern does not reach', () => {
    const off = zoneBlocks(straight, zone({ at: 180, width: 30, top: 0, height: 4 }))
    const input = { ...PATTERN, top: 30, columns: 9, rows: 3, shift: 0, size: 14 }
    expect(generatePattern(straight, 30, BOTTOM, input, off)).toEqual(generatePattern(straight, 30, BOTTOM, input))
  })
})

describe('keep-out zones: in a layout', () => {
  const base: LayoutInput = {
    profilePoints: [
      { z: 0, d: 80 },
      { z: 150, d: 80 }
    ],
    variant: 'logo',
    logo: { width: 60, height: 40, top: 30, mapping: 'level' },
    pattern: { ...PATTERN, columns: 9, rows: 4, shift: 0, size: 14 },
    continuous: { top: 10, bottom: 10, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
    machine: { dRefMode: 'large', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
  }

  it('has no zones unless the tumbler has some', () => {
    const l = computeLayout(base)
    expect(l.zones).toEqual([])
    expect(l.warnings).toEqual([])
    expect(l.turnNeeded).toBeCloseTo((60 / (80 * Math.PI)) * 360, 6)
  })

  it('places every zone in the file, in the order of the list, with its name', () => {
    const l = computeLayout({ ...base, zones: [zone({ at: 0, width: 20, top: 30, height: 40 }), zone({ name: '', top: 400 })] })
    expect(l.zones.map((z) => z.name)).toEqual(['Handle', 'Zone 2'])
    expect(l.zones[1].rings).toEqual([])
    // the logo starts 30 mm below the rim, and so does the zone: both start at the top of the file
    const b = box(l.zones[0].rings[0])
    expect(b.minX).toBeCloseTo(-10, 6)
    expect(b.maxX).toBeCloseTo(10, 6)
    expect(b.minY).toBeCloseTo(l.bounds.vMin, 6)
    expect(b.maxY - b.minY).toBeCloseTo(40, 6)
  })

  it('places for a logo only what lies across its width', () => {
    // the logo is 60 mm wide at the front
    const l = computeLayout({ ...base, zones: [zone({ at: 180 }), zone({ at: 60, width: 20 }), zone({ at: 40, width: 20 }), zone({ at: -35, width: 30 })] })
    expect(l.zones.map((z) => z.rings.length)).toEqual([0, 0, 1, 1])
    // a zone that reaches into the logo from outside is cut at its edge
    const b = box(l.zones[3].rings[0])
    expect(b.maxX).toBeCloseTo((-35 * Math.PI * 40) / 180 + 15, 6)
    expect(b.minX).toBeCloseTo(l.bounds.uMin, 6)
  })

  it('finds a zone that reaches a wide logo from the far side of the back', () => {
    // a logo 300° wide, and a zone centred 170° to the right that is wide enough to come round to the left end
    const width = (300 / 360) * 80 * Math.PI
    const l = computeLayout({ ...base, logo: { ...base.logo, width }, zones: [zone({ at: 170, width: 70 })] })
    expect(l.zones[0].rings.length).toBe(2)
    const boxes = l.zones[0].rings.map(box).sort((a, b) => a.minX - b.minX)
    expect(boxes[0].minX).toBeCloseTo(l.bounds.uMin, 6)
    expect(boxes[0].maxX).toBeGreaterThan(l.bounds.uMin + 1)
    expect(boxes[1].maxX).toBeCloseTo(l.bounds.uMax, 6)
    expect(boxes[1].minX).toBeLessThan(l.bounds.uMax - 1)
  })

  it('cuts a zone at the back in two for a wrap', () => {
    const zones = [zone({ at: 180, width: 30 })]
    const wrap = computeLayout({ ...base, variant: 'continuous', zones })
    expect(wrap.zones[0].rings.length).toBe(2)
    for (const ring of wrap.zones[0].rings) {
      const b = box(ring)
      expect(b.minX).toBeGreaterThanOrEqual(wrap.bounds.uMin - 1e-6)
      expect(b.maxX).toBeLessThanOrEqual(wrap.bounds.uMax + 1e-6)
    }
  })

  it('leaves the shapes of a pattern out of a zone', () => {
    const free = computeLayout({ ...base, variant: 'pattern' })
    const l = computeLayout({ ...base, variant: 'pattern', zones: [zone({ at: 180, width: 30, top: 0, height: 150 })] })
    expect(free.pattern?.blocked).toBe(0)
    // nine columns: the two nearest the back of each of the four rows
    expect(l.pattern?.blocked).toBe(8)
    expect(l.pattern?.copies.length).toBe((free.pattern?.copies.length ?? 0) - 8)
  })

  it('warns when a handle does not let the tumbler turn as far as the design needs', () => {
    const handle = zone({ name: 'Handle', turn: 270 })
    expect(computeLayout({ ...base, zones: [handle] }).warnings).toEqual([])
    const wrap = computeLayout({ ...base, variant: 'continuous', zones: [handle, zone({ name: 'Plate', turn: 0 })] })
    expect(wrap.turnNeeded).toBeCloseTo(360, 6)
    expect(wrap.warnings).toEqual(['With “Handle” in the way the tumbler turns 270°, and this design needs 360°.'])
    // a logo wider than the handle allows
    const wide = computeLayout({ ...base, logo: { ...base.logo, width: 200 }, zones: [zone({ name: '', turn: 180 })] })
    expect(wide.warnings).toEqual([`With “Zone 1” in the way the tumbler turns 180°, and this design needs ${Math.round((200 / (80 * Math.PI)) * 360)}°.`])
  })

  it('counts the turn of a pattern from its shapes, not from the whole band', () => {
    // a third of the way round, at the front
    const part = computeLayout({ ...base, variant: 'pattern', pattern: { ...base.pattern, arc: 120, columns: 4 } })
    expect(part.turnNeeded).toBeGreaterThan(90)
    expect(part.turnNeeded).toBeLessThan(125)
    // all the way round, but a wide handle takes the back
    const handle = zone({ at: 180, width: 80, top: 0, height: 150, turn: 300 })
    const round = computeLayout({ ...base, variant: 'pattern', zones: [handle] })
    // the columns left are those up to 80° either side of the front
    expect(round.turnNeeded).toBeGreaterThan(160)
    expect(round.turnNeeded).toBeLessThan(200)
    expect(round.warnings.filter((w) => w.includes('in the way'))).toEqual([])
    const tight = computeLayout({ ...base, variant: 'pattern', zones: [{ ...handle, turn: 150 }] })
    expect(tight.warnings.filter((w) => w.includes('in the way')).length).toBe(1)
  })

  it('takes the zones from the tumbler in the settings', () => {
    const zones = [zone({ at: 90 })]
    const input = toLayoutInput({ ...DEFAULTS, profile: { ...DEFAULTS.profile, zones } }, [])
    expect(input.zones).toEqual(zones)
    expect(DEFAULTS.profile.zones).toEqual([])
  })
})

describe('keep-out zones: artwork that runs into one', () => {
  const rect = (x: number, y: number, w: number, h: number): Subpath => ({
    start: { x, y },
    segs: [
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h }
    ].map((p, i, all) => {
      const from = i === 0 ? { x, y } : all[i - 1]
      return { c1: { x: from.x + (p.x - from.x) / 3, y: from.y + (p.y - from.y) / 3 }, c2: { x: from.x + ((p.x - from.x) * 2) / 3, y: from.y + ((p.y - from.y) * 2) / 3 }, p }
    }),
    closed: true
  })
  const path = (subpaths: Subpath[], style: Partial<FlatPath['style']> = {}): FlatPath => ({
    type: 'path',
    subpaths,
    style: { fill: '#000000', stroke: null, strokeWidth: 0, fillRule: 'nonzero', opacity: 1, extra: {}, ...style }
  })
  const group = (...children: FlatGroup['children']): FlatGroup => ({ type: 'group', children })
  // a zone from 100 to 130 across, 0 to 50 down
  const ZONE: Pt[][] = [
    [
      { x: 100, y: 0 },
      { x: 130, y: 0 },
      { x: 130, y: 50 },
      { x: 100, y: 50 }
    ]
  ]

  it('tells for every zone whether filled artwork lies on it', () => {
    const far: Pt[][] = [ZONE[0].map((p) => ({ x: p.x + 200, y: p.y }))]
    expect(artworkOnZones(group(path([rect(90, 10, 20, 20)])), [ZONE, far, []])).toEqual([true, false, false])
    expect(artworkOnZones(group(path([rect(10, 10, 20, 20)])), [ZONE])).toEqual([false])
    expect(artworkOnZones(group(), [ZONE])).toEqual([false])
    expect(artworkOnZones(group(path([rect(90, 10, 20, 20)])), [])).toEqual([])
  })

  it('does not count artwork that only touches a zone', () => {
    expect(artworkOnZones(group(path([rect(80, 10, 20, 20)])), [ZONE])).toEqual([false])
    expect(artworkOnZones(group(path([rect(80, 10, 20.5, 20)])), [ZONE])).toEqual([true])
  })

  it('looks inside groups, and at every part', () => {
    const art = group(path([rect(10, 10, 20, 20)]), group(group(path([rect(120, 40, 30, 30)]))))
    expect(artworkOnZones(art, [ZONE])).toEqual([true])
  })

  it('counts a line by its width, and nothing that would not be drawn', () => {
    const line: Subpath = { start: { x: 50, y: 25 }, segs: [{ c1: { x: 70, y: 25 }, c2: { x: 130, y: 25 }, p: { x: 150, y: 25 } }], closed: false }
    expect(artworkOnZones(group(path([line], { fill: null, stroke: '#000000', strokeWidth: 1 })), [ZONE])).toEqual([true])
    expect(artworkOnZones(group(path([line], { fill: null, stroke: null })), [ZONE])).toEqual([false])
    // a frame drawn around the zone does not lie on it, though the zone is inside it
    const frame = path([rect(90, -10, 50, 70)], { fill: null, stroke: '#000000', strokeWidth: 1 })
    expect(artworkOnZones(group(frame), [ZONE])).toEqual([false])
    // filled, the same shape covers it
    expect(artworkOnZones(group(path([rect(90, -10, 50, 70)])), [ZONE])).toEqual([true])
  })

  it('counts a picture by its frame', () => {
    const image = (x: number, y: number, w: number, h: number): FlatImage => ({ type: 'image', href: 'data:,', matrix: [w, 0, 0, h, x, y], opacity: 1 })
    expect(artworkOnZones(group(image(110, 10, 40, 40)), [ZONE])).toEqual([true])
    expect(artworkOnZones(group(image(10, 10, 40, 40)), [ZONE])).toEqual([false])
  })

  it('asks where a picture will be when it has still to be warped', () => {
    const image: FlatImage = { type: 'image', href: 'data:,', matrix: [40, 0, 0, 40, 0, 0], opacity: 1 }
    // the warp moves everything 105 to the right
    const moved = (img: FlatImage): Pt[] => frameThrough(img, (x, y) => ({ x: x + 105, y }))
    expect(artworkOnZones(group(image), [ZONE])).toEqual([false])
    expect(artworkOnZones(group(image), [ZONE], moved)).toEqual([true])
    expect(artworkOnZones(group(image), [ZONE], () => null)).toEqual([false])
  })

  it('walks the frame of a picture through a warp side by side', () => {
    const image: FlatImage = { type: 'image', href: 'data:,', matrix: [20, 0, 0, 10, 5, 5], opacity: 1 }
    const ring = frameThrough(image, (x, y) => ({ x, y: y * 2 }), 4)
    expect(ring.length).toBe(16)
    expect(ring[0]).toEqual({ x: 5, y: 10 })
    expect(ring[4]).toEqual({ x: 25, y: 10 })
    expect(ring[8]).toEqual({ x: 25, y: 30 })
    expect(ring[12]).toEqual({ x: 5, y: 30 })
    expect(ring[1]).toEqual({ x: 10, y: 10 })
  })
})

describe('keep-out zones: in a project', () => {
  it('keeps the zones of the tumbler, and drops what is not one', () => {
    const back = readProjectSettings({ profile: { zones: [zone({ at: 200, turn: 270 }), 'weld', { width: 4 }] } }, SETTINGS_VERSION)
    expect(back.profile.zones).toEqual([zone({ at: -160, turn: 270 })])
  })

  it('has none when the file names none', () => {
    expect(BLANK_PROJECT.profile.zones).toEqual([])
    expect(readProjectSettings({ profile: { rimD: 90 } }, SETTINGS_VERSION).profile.zones).toEqual([])
    expect(readProjectSettings({ profile: { zones: 'all of it' } }, SETTINGS_VERSION).profile.zones).toEqual([])
  })
})
