import { describe, expect, it } from 'vitest'
import type { Pt, Subpath } from '../src/renderer/src/core/bezier/cubic'
import { FIXABLE, addCounts, fixCount, fixDrawing, fixable, isPaper } from '../src/renderer/src/core/preflight/fix'
import { type FindingKind, type PreflightOptions, leaves, preflight } from '../src/renderer/src/core/preflight/preflight'
import { regionArea, regionBounds, regionOf, unite } from '../src/renderer/src/core/shape/region'
import { transformGroup } from '../src/renderer/src/core/svg/document'
import { ellipsePath } from '../src/renderer/src/core/svg/shapes'
import { IDENTITY, type Matrix } from '../src/renderer/src/core/svg/transform'
import type { FlatGroup, FlatImage, FlatPath } from '../src/renderer/src/core/svg/types'

const line = (from: Pt, to: Pt): Subpath['segs'][number] => ({
  c1: { x: from.x + (to.x - from.x) / 3, y: from.y + (to.y - from.y) / 3 },
  c2: { x: from.x + ((to.x - from.x) * 2) / 3, y: from.y + ((to.y - from.y) * 2) / 3 },
  p: to
})

function poly(points: Pt[], closed = true): Subpath {
  return { start: points[0], segs: points.slice(1).map((p, i) => line(points[i], p)), closed }
}

const rect = (x: number, y: number, w: number, h: number): Subpath =>
  poly([
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h }
  ])

function path(subpaths: Subpath[], style: Partial<FlatPath['style']> = {}): FlatPath {
  return { type: 'path', subpaths, style: { fill: '#000000', stroke: null, strokeWidth: 0, fillRule: 'nonzero', opacity: 1, extra: {}, ...style } }
}
const image = (x: number, y: number, w: number, h: number): FlatImage => ({ type: 'image', href: 'data:image/png;base64,AAAA', matrix: [w, 0, 0, h, x, y], opacity: 1 })
const group = (...children: FlatGroup['children']): FlatGroup => ({ type: 'group', children })

const OPTIONS: PreflightOptions = { minLine: 0.1, dpi: 254 }
const kinds = (art: FlatGroup, more: Partial<PreflightOptions> = {}): FindingKind[] => preflight(art, { ...OPTIONS, ...more }).findings.map((f) => f.kind)
const fix = (art: FlatGroup, more: Partial<PreflightOptions> = {}, matrix: Matrix = IDENTITY): ReturnType<typeof fixDrawing> => fixDrawing(art, matrix, { ...OPTIONS, ...more })
const paths = (art: FlatGroup): FlatPath[] => leaves(art).filter((n): n is FlatPath => n.type === 'path')
const areaOf = (n: FlatPath): number => regionArea(regionOf(n.subpaths, n.style.fillRule, 0.002))
/** the area everything filled covers, counted once */
const inked = (art: FlatGroup): number =>
  regionArea(
    unite(
      ...paths(art)
        .filter((n) => n.style.fill)
        .map((n) => regionOf(n.subpaths, n.style.fillRule, 0.002))
    )
  )

describe('quick fix: what it leaves alone', () => {
  it('gives back the very drawing when nothing is wrong with it', () => {
    const art = group(path([rect(0, 0, 20, 10)]), group(path([rect(30, 0, 5, 5)], { fill: '#ff0000' })))
    const fixed = fix(art)
    expect(fixed.root).toBe(art)
    expect(fixed.done).toEqual({})
    expect(fixCount(fixed.done)).toBe(0)
  })

  it('does not touch the shapes that need no repair', () => {
    const fine = path(ellipsePath(50, 50, 8, 5))
    const inGroup = group(path([rect(70, 0, 5, 5)]))
    const art = group(fine, inGroup, path([rect(0, 0, 10, 10)]), path([rect(5, 5, 10, 10)]))
    const fixed = fix(art)
    expect(fixed.root).not.toBe(art)
    expect(fixed.root.children[0]).toBe(fine)
    expect(fixed.root.children[1]).toBe(inGroup)
  })

  it('leaves lines and pictures as they are', () => {
    const scored = path([rect(0, 0, 10, 10)], { fill: null, stroke: '#0000ff', strokeWidth: 0.02 })
    const photo = image(20, 0, 10, 10)
    const art = group(scored, photo, path([rect(40, 0, 5, 5)]), path([rect(40, 0, 5, 5)]))
    const fixed = fix(art)
    expect(fixed.done).toEqual({ duplicate: 1 })
    expect(fixed.root.children).toEqual([scored, photo, art.children[2]])
    expect(fixed.root.children[0]).toBe(scored)
    expect(fixed.root.children[1]).toBe(photo)
  })

  it('knows which findings it repairs', () => {
    expect(FIXABLE.map((k) => fixable(k))).toEqual([true, true, true, true, true])
    expect(fixable('image')).toBe(false)
    expect(fixable('stroke')).toBe(false)
    expect(addCounts({ thin: 2, overlap: 1 }, { thin: 3, duplicate: 1 })).toEqual({ duplicate: 1, overlap: 1, thin: 5 })
  })
})

describe('quick fix: each repair', () => {
  it('takes out a shape that lies exactly on another', () => {
    const art = group(path([rect(0, 0, 10, 10)]), path([rect(0, 0, 10, 10)]), path([rect(0, 0, 10, 10)]), path([rect(20, 0, 4, 4)]))
    expect(kinds(art)).toContain('duplicate')
    const fixed = fix(art)
    expect(fixed.done).toEqual({ duplicate: 2 })
    expect(fixed.root.children).toHaveLength(2)
    expect(kinds(fixed.root)).toEqual([])
  })

  it('takes out a filled rectangle behind the whole design', () => {
    const art = group(path([rect(0, 0, 100, 60)], { fill: '#dddddd' }), path(ellipsePath(30, 30, 10, 10)), path(ellipsePath(70, 30, 10, 10)))
    expect(kinds(art)).toContain('background')
    const fixed = fix(art)
    expect(fixed.done).toEqual({ background: 1 })
    expect(fixed.root.children).toEqual([art.children[1], art.children[2]])
    expect(kinds(fixed.root)).toEqual([])
  })

  it('keeps the line of a background rectangle that has one', () => {
    const art = group(path([rect(0, 0, 100, 60)], { fill: '#dddddd', stroke: '#ff0000', strokeWidth: 0.1 }), path(ellipsePath(30, 30, 10, 10)), path(ellipsePath(70, 30, 10, 10)))
    const fixed = fix(art)
    expect(fixed.done).toEqual({ background: 1 })
    const [frame] = paths(fixed.root)
    expect(frame.style.fill).toBeNull()
    expect(frame.style.stroke).toBe('#ff0000')
    expect(frame.subpaths).toBe((art.children[0] as FlatPath).subpaths)
  })

  it('closes a filled shape that was left open', () => {
    const open = poly(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 }
      ],
      false
    )
    const art = group(path([open, rect(20, 0, 5, 5)]))
    expect(kinds(art)).toEqual(['open-fill'])
    const fixed = fix(art)
    expect(fixed.done).toEqual({ 'open-fill': 1 })
    const [shape] = paths(fixed.root)
    expect(shape.subpaths.map((sp) => sp.closed)).toEqual([true, true])
    // the points are the ones that were drawn
    expect(shape.subpaths[0].segs).toBe(open.segs)
    expect(shape.subpaths[1]).toBe((art.children[0] as FlatPath).subpaths[1])
    expect(kinds(fixed.root)).toEqual([])
  })

  it('does not draw a line along the side it closes', () => {
    const open = poly(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 }
      ],
      false
    )
    const art = group(path([open], { stroke: '#0000ff', strokeWidth: 0.2 }))
    const fixed = fix(art)
    const [fill, stroke] = paths(fixed.root)
    expect(fill.style.stroke).toBeNull()
    expect(fill.subpaths[0].closed).toBe(true)
    expect(stroke.style.fill).toBeNull()
    expect(stroke.subpaths[0].closed).toBe(false)
  })

  it('joins shapes of one colour that lie on each other', () => {
    const art = group(path([rect(0, 0, 10, 10)]), path([rect(6, 6, 10, 10)]), path([rect(40, 0, 5, 5)]))
    expect(kinds(art)).toEqual(['overlap'])
    const fixed = fix(art)
    expect(fixed.done).toEqual({ overlap: 1 })
    const shapes = paths(fixed.root)
    expect(shapes).toHaveLength(2)
    expect(areaOf(shapes[0])).toBeCloseTo(200 - 16, 1)
    expect(shapes[1]).toBe(art.children[2])
    expect(kinds(fixed.root)).toEqual([])
  })

  it('lets every colour keep what is seen of it', () => {
    // a red square on a black one: the black one loses the corner the red one covers
    const art = group(path([rect(0, 0, 10, 10)]), path([rect(6, 6, 10, 10)], { fill: '#ff0000' }))
    const fixed = fix(art)
    expect(fixed.done).toEqual({ overlap: 1 })
    const [black, red] = paths(fixed.root)
    expect(black.style.fill).toBe('#000000')
    expect(areaOf(black)).toBeCloseTo(100 - 16, 1)
    expect(red.style.fill).toBe('#ff0000')
    expect(areaOf(red)).toBeCloseTo(100, 1)
    expect(inked(fixed.root)).toBeCloseTo(184, 1)
    expect(kinds(fixed.root)).toEqual([])
  })

  it('takes a white shape for bare material: it cuts out what is under it and goes', () => {
    const art = group(path(ellipsePath(20, 20, 15, 15)), path([rect(15, 15, 10, 10)], { fill: '#ffffff' }))
    expect(kinds(art)).toEqual(['overlap'])
    const fixed = fix(art)
    const shapes = paths(fixed.root)
    expect(shapes).toHaveLength(1)
    expect(shapes[0].style.fill).toBe('#000000')
    expect(areaOf(shapes[0])).toBeCloseTo(Math.PI * 225 - 100, 0)
    // the opening is an opening whichever way the laser program fills
    expect(regionArea(regionOf(shapes[0].subpaths, 'evenodd', 0.002))).toBeCloseTo(Math.PI * 225 - 100, 0)
    expect(kinds(fixed.root)).toEqual([])
  })

  it('knows white from a colour', () => {
    expect(['#ffffff', 'white', '#FFF', 'rgb(255, 255, 255)', '#f8f8f8'].map(isPaper)).toEqual([true, true, true, true, true])
    expect(['#000000', '#eeeeee', '#ff0000', 'url(#grad)', 'currentColor'].map(isPaper)).toEqual([false, false, false, false, false])
  })

  it('keeps the lots apart: only shapes that lie on each other are joined', () => {
    const art = group(path([rect(0, 0, 10, 10)]), path([rect(50, 0, 10, 10)]), path([rect(5, 5, 10, 10)]), path([rect(55, 5, 10, 10)]), path([rect(100, 0, 3, 3)]))
    const fixed = fix(art)
    expect(fixed.done).toEqual({ overlap: 2 })
    const shapes = paths(fixed.root)
    expect(shapes).toHaveLength(3)
    expect(shapes.map((s) => Math.round(areaOf(s)))).toEqual([175, 175, 9])
    expect(regionBounds(regionOf(shapes[0].subpaths))).toMatchObject({ x: 0, y: 0 })
    expect(regionBounds(regionOf(shapes[1].subpaths))?.x).toBeCloseTo(50, 2)
  })

  it('makes thin parts as wide as the line of the laser', () => {
    // a hairline between two squares, a hairline of its own and a dot
    const art = group(path([rect(0, 0, 10, 10), rect(10, 4.97, 10, 0.06), rect(20, 0, 10, 10)]), path([rect(0, 20, 30, 0.05)]), path(ellipsePath(40, 20, 0.03, 0.03)))
    expect(kinds(art)).toEqual(['thin'])
    const before = inked(art)
    const fixed = fix(art)
    expect(fixed.done).toEqual({ thin: 3 })
    expect(kinds(fixed.root)).toEqual([])
    const shapes = paths(fixed.root)
    expect(shapes).toHaveLength(3)
    // wider, and not by much: each hairline to about an eighth of a millimetre
    const after = inked(fixed.root)
    expect(after).toBeGreaterThan(before)
    expect(after - before).toBeLessThan(10 * 0.1 + 30 * 0.1 + 0.1)
    const hair = regionBounds(regionOf(shapes[1].subpaths))
    expect(hair?.height).toBeGreaterThan(0.1)
    expect(hair?.height).toBeLessThan(0.16)
    const dot = regionBounds(regionOf(shapes[2].subpaths))
    expect(dot?.width).toBeGreaterThan(0.1)
    expect(dot?.width).toBeLessThan(0.2)
  })

  it('widens to the line the laser draws at the size the artwork has on the tumbler', () => {
    // 0.15 wide is enough as drawn, and too thin where the artwork is half its size
    const art = group(path([rect(0, 0, 30, 0.15)]), path([rect(0, 5, 30, 5)]))
    expect(kinds(art)).toEqual([])
    expect(fix(art).root).toBe(art)
    const half = { scaleAt: () => 0.5 }
    expect(kinds(art, half)).toEqual(['thin'])
    const fixed = fix(art, half)
    expect(fixed.done).toEqual({ thin: 1 })
    expect(kinds(fixed.root, half)).toEqual([])
    const height = regionBounds(regionOf(paths(fixed.root)[0].subpaths))?.height ?? 0
    expect(height).toBeGreaterThan(0.2)
    expect(height).toBeLessThan(0.3)
    expect(fixed.root.children[1]).toBe(art.children[1])
  })

  it('widens a thin shape into the bare material, not into the shape beside it', () => {
    // a red hairline that ends on a black square
    const art = group(path([rect(0, 0, 10, 10)]), path([rect(10, 4.97, 10, 0.06)], { fill: '#ff0000' }))
    const fixed = fix(art)
    expect(fixed.done).toEqual({ thin: 1 })
    expect(fixed.root.children[0]).toBe(art.children[0])
    expect(kinds(fixed.root)).toEqual([])
    expect(inked(fixed.root)).toBeCloseTo(100 + areaOf(paths(fixed.root)[1]), 2)
  })

  it('repairs everything in one go', () => {
    const art = group(
      path([rect(-5, -5, 110, 70)], { fill: '#eeeeee' }),
      path([rect(0, 0, 20, 20)]),
      path([rect(0, 0, 20, 20)]),
      path([rect(10, 10, 20, 20)]),
      path([rect(40, 0, 30, 0.04)]),
      path([
        poly(
          [
            { x: 60, y: 20 },
            { x: 80, y: 20 },
            { x: 80, y: 40 }
          ],
          false
        )
      ]),
      image(85, 45, 10, 10)
    )
    expect(kinds(art)).toEqual(['background', 'duplicate', 'overlap', 'open-fill', 'thin'])
    const fixed = fix(art)
    expect(fixed.done).toEqual({ background: 1, duplicate: 1, overlap: 1, 'open-fill': 1, thin: 1 })
    expect(fixCount(fixed.done)).toBe(5)
    expect(kinds(fixed.root)).toEqual([])
    // and there is nothing left to do a second time
    expect(fix(fixed.root).root).toBe(fixed.root)
  })
})

describe('quick fix: a drawing in its own coordinates', () => {
  // the drawing is in points of its own and is engraved at a quarter of a millimetre to the point, moved along
  const toMm: Matrix = [0.25, 0, 0, 0.25, 12, 7]

  it('measures in millimetres at the engraved size and answers in the drawing own coordinates', () => {
    // 0.3 points wide is 0.075 mm engraved
    const art = group(path([rect(0, 0, 100, 0.3)]), path([rect(0, 20, 40, 40)]), path([rect(20, 40, 40, 40)]))
    const placed = transformGroup(art, toMm)
    expect(kinds(placed)).toEqual(['overlap', 'thin'])
    const fixed = fix(art, {}, toMm)
    expect(fixed.done).toEqual({ overlap: 1, thin: 1 })
    expect(kinds(transformGroup(fixed.root, toMm))).toEqual([])
    const [hair, joined] = paths(fixed.root)
    const box = regionBounds(regionOf(hair.subpaths))
    expect(box?.width).toBeGreaterThan(99.9)
    expect(box?.width).toBeLessThan(100.6)
    // 0.125 mm is half a point
    expect(box?.height).toBeGreaterThan(0.4)
    expect(box?.height).toBeLessThan(0.62)
    expect(areaOf(joined)).toBeCloseTo(1600 + 1600 - 400, -1)
  })

  it('keeps the width of a line whose fill it draws again', () => {
    const art = group(path([rect(0, 0, 40, 40)], { stroke: '#0000ff', strokeWidth: 2 }), path([rect(20, 20, 40, 40)]))
    const fixed = fix(art, {}, toMm)
    const [, stroke] = paths(fixed.root)
    expect(stroke.style.fill).toBeNull()
    expect(stroke.style.strokeWidth).toBe(2)
    expect(stroke.subpaths).toBe((art.children[0] as FlatPath).subpaths)
  })
})

describe('quick fix: a wrap right round', () => {
  it('does not widen what is thin only because the seam cuts it', () => {
    // a bar 0.3 wide that the seam cuts 0.04 from its edge, and goes on at the other side
    const art = group(path([rect(0, 10, 0.04, 20)]), path([rect(99.74, 10, 0.26, 20)]), path([rect(40, 0, 20, 20)]))
    expect(kinds(art)).toEqual(['thin'])
    expect(kinds(art, { wrapWidth: 100 })).toEqual([])
    expect(fix(art, { wrapWidth: 100 }).root).toBe(art)
  })

  it('keeps inside the sheet what it widens at the seam', () => {
    const art = group(path([rect(0, 10, 30, 0.05)]), path([rect(40, 0, 20, 20)]))
    const fixed = fix(art, { wrapWidth: 100 })
    expect(fixed.done).toEqual({ thin: 1 })
    const box = regionBounds(regionOf(paths(fixed.root)[0].subpaths))
    expect(box?.x).toBeGreaterThanOrEqual(-0.011)
    expect(kinds(fixed.root, { wrapWidth: 100 })).toEqual([])
  })
})
