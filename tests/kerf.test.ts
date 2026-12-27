import { describe, expect, it } from 'vitest'
import { type Subpath, emptyBox, extendBox } from '../src/renderer/src/core/bezier/cubic'
import { gaugeSlots, kerfGauge } from '../src/renderer/src/core/kerf/gauge'
import { type Material, kerfDiffers, parseMaterials, serializeMaterials, slotWidthFor, upsertMaterial } from '../src/renderer/src/core/materials'
import { canDraw } from '../src/renderer/src/core/svg/digits'
import { CUT_COLOR, SCORE_COLOR } from '../src/renderer/src/core/svg/laser'
import type { FlatPath } from '../src/renderer/src/core/svg/types'

const OPTS = { thickness: 3, from: 0, to: 0.4, step: 0.05 }

function corners(sp: Subpath): { x: number; y: number }[] {
  return [sp.start, ...sp.segs.map((s) => s.p)]
}

describe('kerf gauge slots', () => {
  it('steps the allowance from the smallest to the largest', () => {
    const slots = gaugeSlots(OPTS)
    expect(slots).toHaveLength(9)
    expect(slots.map((s) => s.allowance)).toEqual([0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4])
    expect(slots[3]).toEqual({ label: 4, allowance: 0.15, width: 2.85 })
  })

  it('explains settings that cannot work', () => {
    expect(() => gaugeSlots({ ...OPTS, thickness: 0 })).toThrow(/thickness/)
    expect(() => gaugeSlots({ ...OPTS, step: 0 })).toThrow(/step/)
    expect(() => gaugeSlots({ ...OPTS, to: 0 })).toThrow(/largest allowance/)
    expect(() => gaugeSlots({ ...OPTS, step: 0.001 })).toThrow(/slots/)
    expect(() => gaugeSlots({ thickness: 0.5, from: 0, to: 0.4, step: 0.1 })).toThrow(/smaller than the material/)
  })
})

describe('kerf gauge test piece', () => {
  const g = kerfGauge(OPTS)
  const [marks, tab, plate] = g.group.children as FlatPath[]

  it('cuts in red and marks in blue, marks first', () => {
    expect(marks.style.stroke).toBe(SCORE_COLOR)
    expect(tab.style.stroke).toBe(CUT_COLOR)
    expect(plate.style.stroke).toBe(CUT_COLOR)
    expect(marks.subpaths.length).toBeGreaterThan(2 * g.slots.length)
  })

  it('draws the plate as one closed outline with every slot at its width, both ways', () => {
    expect(plate.subpaths).toHaveLength(1)
    const p = corners(plate.subpaths[0])
    expect(plate.subpaths[0].closed).toBe(true)
    // notch floors: horizontal edges at the slot depth (top row), vertical edges at the slot depth in from the right (side row)
    const top: number[] = []
    const side: number[] = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i]
      const b = p[(i + 1) % p.length]
      if (a.y === g.depth && b.y === g.depth && Math.max(a.x, b.x) < g.plate.width - g.depth) top.push(Math.abs(b.x - a.x))
      if (a.x === g.plate.width - g.depth && b.x === g.plate.width - g.depth) side.push(Math.abs(b.y - a.y))
    }
    const widths = g.slots.map((s) => s.width)
    expect(top.map((w) => +w.toFixed(4))).toEqual(widths)
    expect(side.map((w) => +w.toFixed(4))).toEqual(widths)
  })

  it('leaves solid teeth between slots and keeps everything inside the file', () => {
    const p = corners(plate.subpaths[0])
    const xs = p.filter((q) => q.y === g.depth && q.x < g.plate.width - g.depth).map((q) => q.x)
    for (let i = 1; i + 1 < xs.length; i += 2) expect(xs[i + 1] - xs[i]).toBeGreaterThanOrEqual(6)
    const box = extendBox(emptyBox(), [...marks.subpaths, ...tab.subpaths, ...plate.subpaths])
    expect(box.minX).toBeGreaterThanOrEqual(0)
    expect(box.minY).toBeGreaterThanOrEqual(0)
    expect(box.maxX).toBeLessThanOrEqual(g.bounds.width + 1e-9)
    expect(box.maxY).toBeLessThanOrEqual(g.bounds.height + 1e-9)
    // the tab is clear of the plate
    expect(g.tab.x).toBeGreaterThan(g.plate.width)
  })

  it('keeps the marks on the plate and out of the slots', () => {
    const box = extendBox(emptyBox(), marks.subpaths)
    expect(box.maxX).toBeLessThan(g.plate.width - g.depth)
    expect(box.maxY).toBeLessThan(g.plate.height)
    expect(canDraw('XY')).toBe(true)
  })

  it('scales teeth and depth for thick material', () => {
    const thick = kerfGauge({ thickness: 9, from: 0, to: 0.3, step: 0.1 })
    expect(thick.depth).toBe(20)
    expect(thick.slots).toHaveLength(4)
    expect(thick.plate.width).toBeGreaterThan(thick.plate.height)
  })
})

describe('materials list', () => {
  const ply: Omit<Material, 'id'> = { name: 'Birch ply', thickness: 3, kerfX: 0.15, kerfY: 0.2, note: '100% 8 mm/s', measured: '2026-12-18' }

  it('survives a round trip through its file', () => {
    const list = upsertMaterial([], ply, 'a')
    expect(parseMaterials(serializeMaterials(list))).toEqual(list)
  })

  it('reads nothing from a missing or broken file, and drops broken entries', () => {
    expect(parseMaterials(null)).toEqual([])
    expect(parseMaterials('not json')).toEqual([])
    expect(parseMaterials('{"materials": 5}')).toEqual([])
    const text = JSON.stringify({ materials: [{ id: 'a', name: 'Ok', thickness: 3, kerfX: 0.1, kerfY: 0.1 }, { id: 'b', name: 'No thickness', kerfX: 0.1, kerfY: 0.1 }] })
    expect(parseMaterials(text)).toEqual([{ id: 'a', name: 'Ok', thickness: 3, kerfX: 0.1, kerfY: 0.1, note: '', measured: '' }])
  })

  it('replaces a measurement of the same material and thickness, and keeps other thicknesses', () => {
    let list = upsertMaterial([], ply, 'a')
    list = upsertMaterial(list, { ...ply, name: ' birch PLY ', kerfX: 0.18 }, 'b')
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: 'a', name: 'birch PLY', kerfX: 0.18 })
    list = upsertMaterial(list, { ...ply, thickness: 6 }, 'c')
    list = upsertMaterial(list, { ...ply, name: 'Acrylic' }, 'd')
    expect(list.map((m) => `${m.name} ${m.thickness}`)).toEqual(['Acrylic 3', 'birch PLY 3', 'Birch ply 6'])
  })

  it('gives the slot width other tools should draw', () => {
    expect(slotWidthFor(ply, 'x')).toBeCloseTo(2.85, 12)
    expect(slotWidthFor(ply, 'y')).toBeCloseTo(2.8, 12)
    expect(kerfDiffers(ply)).toBe(true)
    expect(kerfDiffers({ kerfX: 0.15, kerfY: 0.16 })).toBe(false)
  })
})
