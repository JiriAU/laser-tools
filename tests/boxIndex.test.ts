import { areaD } from 'clipper2-ts'
import { describe, expect, it } from 'vitest'
import { BoxIndex, boxOfPoints, boxesMeet, cellFor, paddedBox } from '../src/renderer/src/core/shape/boxIndex'
import { type Region, type Ring, circle, grow, joinsOf, overlap, overlapBox, piecesOf, regionArea, regionOf, ringContains, subtract, subtractNear, unite, uniteNear } from '../src/renderer/src/core/shape/region'
import { rectPath } from '../src/renderer/src/core/svg/shapes'
import type { Rect } from '../src/renderer/src/core/svg/types'

/** The same numbers every run. */
function numbers(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const square = (x: number, y: number, s: number): Region => regionOf(rectPath(x, y, s, s))
const sorted = (list: number[]): number[] => [...list].sort((a, b) => a - b)

describe('boxes in a grid', () => {
  it('finds the boxes that meet a box, as looking at every one would', () => {
    const r = numbers(11)
    const boxes: Rect[] = Array.from({ length: 400 }, () => ({ x: r() * 200 - 50, y: r() * 120 - 30, width: r() * 6, height: r() * 6 }))
    // a few that lie over much of the sheet, and one of no size
    boxes.push({ x: -40, y: 10, width: 180, height: 2 }, { x: 0, y: 0, width: 150, height: 90 }, { x: 20, y: 20, width: 0, height: 0 })
    const index = new BoxIndex(cellFor(boxes))
    boxes.forEach((box, i) => index.add(i, box))
    const asked: Rect[] = [...Array.from({ length: 60 }, () => ({ x: r() * 200 - 50, y: r() * 120 - 30, width: r() * 20, height: r() * 20 })), { x: -100, y: -100, width: 500, height: 500 }, { x: 20, y: 20, width: 0, height: 0 }, { x: 900, y: 900, width: 1, height: 1 }]
    for (const box of asked) {
      const plain = boxes.flatMap((b, i) => (boxesMeet(b, box) ? [i] : []))
      expect(sorted(index.meeting(box))).toEqual(plain)
      expect(index.meets(box)).toBe(plain.length > 0)
    }
  })

  it('measures and pads boxes', () => {
    expect(boxOfPoints([])).toBeNull()
    expect(boxOfPoints([{ x: 3, y: -1 }, { x: -2, y: 4 }])).toEqual({ x: -2, y: -1, width: 5, height: 5 })
    expect(paddedBox({ x: 1, y: 2, width: 3, height: 4 }, 0.5)).toEqual({ x: 0.5, y: 1.5, width: 4, height: 5 })
    // boxes that only touch meet
    expect(boxesMeet({ x: 0, y: 0, width: 1, height: 1 }, { x: 1, y: 1, width: 1, height: 1 })).toBe(true)
    expect(boxesMeet({ x: 0, y: 0, width: 1, height: 1 }, { x: 1.01, y: 0, width: 1, height: 1 })).toBe(false)
    expect(cellFor([])).toBe(1)
    expect(cellFor([{ x: 0, y: 0, width: 0, height: 0 }])).toBe(0.01)
  })
})

describe('many shapes at once', () => {
  /** Rings and dots scattered over a sheet, some inside the holes of others. */
  function scattered(count: number, seed: number): Region {
    const r = numbers(seed)
    let all: Region = []
    for (let i = 0; i < count; i++) {
      const at = { x: r() * 180, y: r() * 100 }
      const size = 1 + r() * 5
      const disc = [circle(at.x, at.y, size)]
      // every third one is a ring, and some of those have a dot in the middle
      const shape = i % 3 === 0 ? subtract(disc, [circle(at.x, at.y, size * 0.6)]) : disc
      all = unite(all, shape, i % 6 === 0 ? [circle(at.x, at.y, size * 0.25)] : [])
    }
    return all
  }

  it('sorts the holes of thousands of rings to the pieces they lie in', () => {
    const region = scattered(300, 5)
    const pieces = piecesOf(region)
    // the plain way: every hole held against every outer ring, smallest first
    const area = (ring: Ring): number => areaD(ring)
    const outers = region.filter((ring) => area(ring) > 0).sort((a, b) => area(a) - area(b))
    const plain = outers.map((ring) => [ring])
    for (const hole of region) {
      if (area(hole) >= 0) continue
      const at = outers.findIndex((ring) => ringContains(ring, hole[0]))
      if (at >= 0) plain[at].push(hole)
    }
    expect(pieces.length).toBe(plain.length)
    expect(pieces.some((p) => p.length > 1)).toBe(true)
    expect(pieces.map((p) => regionArea(p))).toEqual(plain.map((p) => regionArea(p)))
    expect(pieces.reduce((sum, p) => sum + regionArea(p), 0)).toBeCloseTo(regionArea(region), 6)
  })

  it('cuts a box out of a clean region as the plain overlap does', () => {
    const region = scattered(200, 9)
    const boxes: Rect[] = [
      { x: 20, y: 10, width: 90, height: 40 },
      { x: -10, y: 30, width: 400, height: 5 },
      { x: 60, y: 60, width: 3, height: 3 },
      { x: 500, y: 500, width: 10, height: 10 },
      { x: -50, y: -50, width: 600, height: 600 }
    ]
    for (const box of boxes) {
      const plain = overlap(region, regionOf(rectPath(box.x, box.y, box.width, box.height)))
      const fast = overlapBox(region, box)
      expect(regionArea(fast)).toBeCloseTo(regionArea(plain), 6)
      expect(piecesOf(fast).length).toBe(piecesOf(plain).length)
    }
    // all of it, when the box is round all of it: the rings themselves
    expect(overlapBox(region, { x: -50, y: -50, width: 600, height: 600 })).toHaveLength(region.length)
    expect(overlapBox(region, { x: 500, y: 500, width: 10, height: 10 })).toEqual([])
  })

  it('builds a region up shape by shape, near each shape only, as going through all of it each time does', () => {
    const r = numbers(17)
    let plain: Region = []
    let near: Region = []
    for (let i = 0; i < 160; i++) {
      const at = { x: r() * 120, y: r() * 80 }
      const size = i % 7 === 0 ? 12 + r() * 10 : 0.5 + r() * 4
      // large rings with room inside for small shapes, and small discs
      const shape = i % 7 === 0 ? subtract([circle(at.x, at.y, size)], [circle(at.x, at.y, size * 0.8)]) : unite([circle(at.x, at.y, size)])
      if (i % 3 === 2) {
        plain = subtract(plain, shape)
        near = subtractNear(near, shape)
      } else {
        plain = unite(plain, shape)
        near = uniteNear(near, shape)
      }
      if (i % 20 === 19) expect(regionArea(near)).toBeCloseTo(regionArea(plain), 3)
    }
    const areas = (region: Region): number[] => piecesOf(region).map((piece) => +regionArea(piece).toFixed(3))
    expect(areas(near)).toEqual(areas(plain))
    expect(piecesOf(near).some((piece) => piece.length > 1)).toBe(true)
    // it is a clean region still: nothing in it lies on anything else of it
    expect(regionArea(unite(near))).toBeCloseTo(regionArea(near), 6)
    // nothing near: the region itself, and the two side by side
    const apart = unite([circle(500, 500, 3)])
    expect(subtractNear(near, apart)).toBe(near)
    expect(uniteNear(near, apart)).toHaveLength(near.length + 1)
    expect(uniteNear([], apart)).toBe(apart)
  })

  it('counts where grown pieces lie on a region as asking one at a time does', () => {
    const r = numbers(3)
    const region = scattered(70, 21)
    // small pieces: some on the region, some beside it, many close to one another
    const pieces: Region[] = Array.from({ length: 180 }, (_, i) => {
      const at = { x: r() * 180, y: r() * 100 }
      return i % 4 === 0 ? square(at.x, at.y, 0.2 + r()) : [circle(at.x, at.y, 0.1 + r() * 0.8)]
    })
    const seen = new Set<number>()
    for (const reach of [0.05, 0.4, 2.5]) {
      const plain = pieces.map((piece) => piecesOf(overlap(grow(piece, reach), region)).length)
      expect(joinsOf(pieces, reach, region)).toEqual(plain)
      plain.forEach((n) => seen.add(Math.min(n, 2)))
    }
    // pieces beside the region, on it in one place, and on it in several were all among them
    expect([...seen].sort()).toEqual([0, 1, 2])
    expect(joinsOf([], 1, region)).toEqual([])
    expect(joinsOf(pieces.slice(0, 3), 1, [])).toEqual([0, 0, 0])
  })
})
