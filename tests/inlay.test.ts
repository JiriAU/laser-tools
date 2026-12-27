import { describe, expect, it } from 'vitest'
import { type InlayColour, type InlayOptions, MAX_COLOURS, backgroundColour, inlay, inlayFiles, inlayPreview, roundCorners, visibleColours } from '../src/renderer/src/core/shape/inlay'
import { circle, grow, holesOf, overlap, regionArea, regionBounds, regionOf, ringContains, subtract, unite } from '../src/renderer/src/core/shape/region'
import { contentBox } from '../src/renderer/src/core/svg/flatten'
import { CUT_COLOR, ENGRAVE_COLOR, GUIDE_COLOR, SCORE_COLOR, usesColor } from '../src/renderer/src/core/svg/laser'
import { ellipsePath, rectPath } from '../src/renderer/src/core/svg/shapes'
import type { FlatGroup, FlatNode, PathStyle } from '../src/renderer/src/core/svg/types'
import type { Subpath } from '../src/renderer/src/core/bezier/cubic'

const style = (fill: string | null, stroke: string | null = null): PathStyle => ({ fill, stroke, strokeWidth: stroke ? 0.5 : 0, fillRule: 'nonzero', opacity: 1, extra: {} })
const filled = (subpaths: Subpath[], fill: string): FlatNode => ({ type: 'path', subpaths, style: style(fill) })
const drawing = (...children: FlatNode[]): FlatGroup => ({ type: 'group', children })
const square = (x: number, y: number, s: number) => regionOf(rectPath(x, y, s, s))
const colour = (color: string, region: ReturnType<typeof square>): InlayColour => ({ color, region })

/** a five-pointed star, about 40 mm across: sharp points and sharp inside corners */
function star(cx: number, cy: number, r: number): ReturnType<typeof square> {
  const ring = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI * i) / 5 - Math.PI / 2
    const d = i % 2 === 0 ? r : r * 0.4
    return { x: cx + d * Math.cos(a), y: cy + d * Math.sin(a) }
  })
  return unite([ring])
}

const OPTS: InlayOptions = { baseKerf: 0.2, kerfs: [0.1], radius: 0, fit: 0, minWidth: 0 }

describe('colours of a design', () => {
  it('takes each colour as it is seen from above', () => {
    const read = visibleColours(drawing(filled(rectPath(0, 0, 20, 20), '#ff0000'), filled(rectPath(10, 0, 20, 20), 'blue'), filled(rectPath(40, 0, 5, 5), 'red')))
    expect(read.colours.map((c) => c.color)).toEqual(['#ff0000', '#0000ff'])
    // the blue square covers half of the first red one; the second red square joins the first
    expect(regionArea(read.colours[0].region)).toBeCloseTo(200 + 25, 4)
    expect(regionArea(read.colours[1].region)).toBeCloseTo(400, 4)
    expect(regionArea(overlap(read.colours[0].region, read.colours[1].region))).toBeCloseTo(0, 6)
  })

  it('reads a drawing of very many shapes as taking them one at a time would', () => {
    let seed = 5
    const r = (): number => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
    const inks = ['#aa0000', '#0000aa', '#00aa00']
    // runs of one colour and single shapes of another, lying over each other here and there
    const shapes = Array.from({ length: 240 }, (_, i) => {
      const ink = i % 40 < 25 ? inks[0] : inks[1 + (i % 2)]
      const size = 1 + r() * 7
      return { ink, subpaths: i % 9 === 0 ? [...ellipsePath(r() * 150, r() * 90, size * 2, size * 2), ...ellipsePath(r() * 150, r() * 90, size, size)] : rectPath(r() * 150, r() * 90, size, size * 1.5) }
    })
    const read = visibleColours(drawing(...shapes.map((s) => filled(s.subpaths, s.ink))))

    const plain: InlayColour[] = []
    for (const s of shapes) {
      const shape = regionOf(s.subpaths, 'nonzero', 0.004)
      for (const c of plain) if (c.color !== s.ink) c.region = subtract(c.region, shape)
      const same = plain.find((c) => c.color === s.ink)
      if (same) same.region = unite(same.region, shape)
      else plain.push({ color: s.ink, region: shape })
    }
    expect(read.colours.map((c) => c.color)).toEqual(plain.map((c) => c.color))
    read.colours.forEach((c, i) => {
      expect(regionArea(c.region)).toBeCloseTo(regionArea(plain[i].region), 4)
      expect(regionArea(unite(c.region))).toBeCloseTo(regionArea(c.region), 5)
      expect(holesOf(c.region).length).toBe(holesOf(plain[i].region).length)
    })
    expect(regionArea(overlap(read.colours[0].region, unite(read.colours[1].region, read.colours[2].region)))).toBeCloseTo(0, 4)
  })

  it('drops a colour that is covered completely', () => {
    const read = visibleColours(drawing(filled(rectPath(5, 5, 5, 5), '#111111'), filled(rectPath(0, 0, 20, 20), '#eeeeee')))
    expect(read.colours.map((c) => c.color)).toEqual(['#eeeeee'])
  })

  it('reads an outline without a fill as the shape it encloses', () => {
    const ring: FlatNode = { type: 'path', subpaths: [...ellipsePath(10, 10, 10, 10), ...ellipsePath(10, 10, 5, 5)], style: style(null, '#00aa00') }
    const line: FlatNode = { type: 'path', subpaths: [{ start: { x: 0, y: 30 }, segs: [], closed: false }], style: style(null, '#00aa00') }
    const read = visibleColours(drawing(ring, line, { type: 'image', href: 'x.png', matrix: [10, 0, 0, 10, 0, 0], opacity: 1 }))
    expect(read.colours).toHaveLength(1)
    // a ring: the inner circle is an opening
    expect(regionArea(read.colours[0].region)).toBeCloseTo(Math.PI * (100 - 25), 0)
    expect(read.skipped).toEqual({ images: 1, openLines: 1 })
  })

  it('takes a rectangle behind everything as the board, and nothing else', () => {
    const board = visibleColours(drawing(filled(rectPath(0, 0, 60, 40), '#deb887'), filled(ellipsePath(20, 20, 10, 10), '#333333'), filled(rectPath(35, 10, 15, 15), '#aa0000')))
    expect(backgroundColour(board.colours)).toBe(0)
    // also when the board shows again inside a ring drawn on it
    const ring = filled([...ellipsePath(20, 20, 10, 10), ...ellipsePath(20, 20, 5, 5)], '#333333')
    ring.type === 'path' && (ring.style.fillRule = 'evenodd')
    expect(backgroundColour(visibleColours(drawing(filled(rectPath(0, 0, 60, 40), '#deb887'), ring)).colours)).toBe(0)
    // a disc with a square on it is a design of two parts
    const medal = visibleColours(drawing(filled(ellipsePath(20, 20, 20, 20), '#deb887'), filled(rectPath(15, 15, 10, 10), '#333333')))
    expect(backgroundColour(medal.colours)).toBeNull()
    // a rectangle that does not reach behind everything is a part too
    const beside = visibleColours(drawing(filled(rectPath(0, 0, 20, 20), '#deb887'), filled(rectPath(15, 15, 10, 10), '#333333')))
    expect(backgroundColour(beside.colours)).toBeNull()
    expect(backgroundColour(visibleColours(drawing(filled(rectPath(0, 0, 20, 20), '#deb887'))).colours)).toBeNull()
  })

  it('has a limit that leaves room for real designs', () => {
    expect(MAX_COLOURS).toBeGreaterThanOrEqual(8)
  })
})

describe('inlay', () => {
  it('draws the plug larger and the pocket smaller by half the kerf of each material', () => {
    const made = inlay([colour('#ff0000', square(0, 0, 20))], OPTS)
    expect(made.parts).toHaveLength(1)
    // the plug's material has a kerf of 0.1: its line runs 0.05 outside the finished edge
    expect(regionBounds(made.parts[0].cut)).toMatchObject({ x: -0.05, y: -0.05 })
    expect(regionBounds(made.parts[0].cut)!.width).toBeCloseTo(20.1, 6)
    // the base has a kerf of 0.2: its line runs 0.1 inside the finished pocket
    expect(regionBounds(made.pocketCut)!.x).toBeCloseTo(0.1, 6)
    expect(regionBounds(made.pocketCut)!.width).toBeCloseTo(19.8, 6)
    expect(made.islands).toBe(0)
    expect(made.lostDetail).toEqual([])
  })

  it('rounds every corner to at least half the widest kerf, or to what is asked', () => {
    const made = inlay([colour('#ff0000', square(0, 0, 20))], OPTS)
    expect(made.radius).toBeCloseTo(0.1, 9)
    // a square with its four corners rounded to r loses (4 - pi) r^2
    expect(400 - regionArea(made.pocket)).toBeCloseTo((4 - Math.PI) * 0.01, 2)
    const rounder = inlay([colour('#ff0000', square(0, 0, 20))], { ...OPTS, radius: 2 })
    expect(rounder.radius).toBe(2)
    expect(400 - regionArea(rounder.pocket)).toBeCloseTo((4 - Math.PI) * 4, 1)
  })

  it('cuts parts that meet: what the beam leaves of the plug is what it leaves of the pocket', () => {
    // sharp points and sharp inside corners, and a different kerf in each material
    const made = inlay([colour('#ff0000', star(20, 20, 20))], { ...OPTS, baseKerf: 0.24, kerfs: [0.12] })
    const plug = grow(made.parts[0].cut, -0.06)
    const hole = grow(made.pocketCut, 0.12)
    // neither sticks out past the other by more than the fineness of the curves
    expect(regionArea(subtract(plug, hole))).toBeLessThan(0.1)
    expect(regionArea(subtract(hole, plug))).toBeLessThan(0.1)
    expect(regionArea(plug)).toBeCloseTo(regionArea(made.parts[0].finished), 1)
  })

  it('makes the fit tighter or leaves a gap for glue', () => {
    const tight = inlay([colour('#ff0000', star(20, 20, 20))], { ...OPTS, fit: 0.1 })
    const plug = grow(tight.parts[0].cut, -0.05)
    const hole = grow(tight.pocketCut, 0.1)
    // every edge of both parts moves by half the fit, so the plug is larger than its pocket all the way round
    expect(regionArea(subtract(hole, plug))).toBeLessThan(0.1)
    // about 130 mm of edge, each part 0.05 over: the plug is some 13 mm2 larger than its pocket
    expect(regionArea(plug) - regionArea(hole)).toBeGreaterThan(10)
    expect(regionArea(subtract(grow(hole, 0.1), plug))).toBeLessThan(0.2)
    expect(regionArea(subtract(plug, grow(hole, 0.1)))).toBeLessThan(0.2)
    expect(tight.radius).toBeCloseTo(0.15, 9)

    const loose = inlay([colour('#ff0000', square(0, 0, 20))], { ...OPTS, fit: -0.2 })
    // a gap of 0.2 in all: 0.1 from each part
    expect(regionBounds(loose.parts[0].cut)!.width).toBeCloseTo(20.1 - 0.2, 6)
    expect(regionBounds(loose.pocketCut)!.width).toBeCloseTo(19.8 + 0.2, 6)
  })

  it('numbers the pieces in reading order, through all the colours', () => {
    const made = inlay(
      [colour('#ff0000', unite(square(30, 0, 10), square(0, 0, 10), square(0, 30, 10))), colour('#0000ff', square(15, 15, 10))],
      { ...OPTS, kerfs: [0.1, 0.1] }
    )
    const red = made.parts[0].pieces
    expect(red.map((p) => p.number)).toEqual([1, 2, 3])
    expect(red.map((p) => regionBounds(p.shape)!.x).map(Math.round)).toEqual([0, 30, 0])
    expect(red.map((p) => regionBounds(p.shape)!.y).map(Math.round)).toEqual([0, 0, 30])
    expect(made.parts[1].pieces.map((p) => p.number)).toEqual([4])
    // every number sits inside its own piece
    for (const piece of made.parts.flatMap((p) => p.pieces)) {
      expect(piece.label).not.toBeNull()
      expect(ringContains(piece.shape[0], piece.label!)).toBe(true)
    }
  })

  it('gives a piece no number when it has no room for one', () => {
    const made = inlay([colour('#ff0000', unite(square(0, 0, 20), square(30, 0, 1.5)))], OPTS)
    const pieces = [...made.parts[0].pieces].sort((p, q) => regionArea(q.shape) - regionArea(p.shape))
    expect(pieces[0].label?.height).toBe(6)
    expect(pieces[1].label).toBeNull()
  })

  it('lets two colours share an edge without either taking from the other', () => {
    const made = inlay([colour('#ff0000', regionOf(rectPath(0, 0, 10, 20))), colour('#0000ff', regionOf(rectPath(10, 0, 10, 20)))], { ...OPTS, kerfs: [0.1, 0.3] })
    expect(made.radius).toBeCloseTo(0.15, 9)
    const [red, blue] = made.parts
    expect(regionArea(overlap(red.finished, blue.finished))).toBeLessThan(1e-4)
    // together they fill the pocket but for the slivers at their rounded corners
    expect(regionArea(subtract(made.pocket, unite(red.finished, blue.finished)))).toBeLessThan(0.05)
    expect(regionArea(subtract(unite(red.finished, blue.finished), made.pocket))).toBeLessThan(1e-4)
    // each plug is drawn for its own kerf
    expect(regionBounds(red.cut)!.x).toBeCloseTo(-0.05, 6)
    expect(regionBounds(blue.cut)!.x + regionBounds(blue.cut)!.width).toBeCloseTo(20.15, 6)
  })

  it('never gives the same ground to two parts, even when they are laced together finely', () => {
    // two combs with teeth 0.1 wide, finer than the 0.3 the corners are rounded to
    const teeth = (from: number) => unite(...Array.from({ length: 10 }, (_, i) => regionOf(rectPath(from + i * 0.2, 0, 0.1, 5))))
    const a = unite(teeth(0), regionOf(rectPath(0, -5, 2, 5)))
    const b = unite(teeth(0.1), regionOf(rectPath(0, 5, 2, 5)))
    const made = inlay([colour('#ff0000', a), colour('#0000ff', b)], { ...OPTS, baseKerf: 0.3, kerfs: [0.3, 0.3] })
    expect(made.parts).toHaveLength(2)
    expect(regionArea(overlap(made.parts[0].finished, made.parts[1].finished))).toBeLessThan(1e-4)
    for (const part of made.parts) expect(regionArea(subtract(part.finished, made.pocket))).toBeLessThan(1e-4)
    expect(made.lostDetail.length).toBeGreaterThan(0)
  })

  it('keeps the opening of a ring: the plug has a hole and the base an island', () => {
    const ring = regionOf([...ellipsePath(15, 15, 15, 15), ...ellipsePath(15, 15, 8, 8)], 'evenodd')
    const made = inlay([colour('#ff0000', ring)], OPTS)
    expect(made.islands).toBe(1)
    const cutHole = holesOf(made.parts[0].cut)
    expect(cutHole).toHaveLength(1)
    // the hole in the plug is drawn smaller, so that the beam opens it to size
    expect(regionBounds(cutHole)!.width).toBeCloseTo(16 - 0.1, 1)
    // and the island in the base larger
    expect(regionBounds(holesOf(made.pocketCut))!.width).toBeCloseTo(16 + 0.2, 1)
  })

  it('leaves a colour to the base when it is given no material', () => {
    const made = inlay([colour('#ff0000', square(0, 0, 20)), colour('#ffffff', square(5, 5, 10))], { ...OPTS, kerfs: [0.1, null] })
    expect(made.parts.map((p) => p.colour)).toEqual([0])
    expect(regionArea(made.pocket)).toBeCloseTo(400, 0)
    expect(() => inlay([colour('#ff0000', square(0, 0, 20))], { ...OPTS, kerfs: [null] })).toThrow(/No colour/)
  })

  it('tells when detail is finer than the laser cuts, and when nothing is left', () => {
    const hairline = unite(square(0, 0, 20), regionOf(rectPath(20, 9.95, 10, 0.1)))
    const made = inlay([colour('#ff0000', hairline)], OPTS)
    expect(made.lostDetail).toEqual([0])
    // the hairline is gone from the plug, but for a bump where it met the square
    expect(regionBounds(made.parts[0].finished)!.width).toBeLessThan(20.15)
    expect(inlay([colour('#ff0000', star(20, 20, 20))], OPTS).lostDetail).toEqual([])
    expect(() => inlay([colour('#ff0000', regionOf(rectPath(0, 0, 10, 0.1)))], OPTS)).toThrow(/finer than the laser/)
    expect(() => inlay([colour('#ff0000', square(0, 0, 20))], { ...OPTS, baseKerf: 3 })).toThrow(/kerf/)
  })

  it('marks thin plugs and thin base between pockets', () => {
    // two pockets 1 mm apart, and a plug with a neck 1 mm wide
    const neck = unite(square(0, 0, 10), regionOf(rectPath(10, 4.5, 6, 1)), square(16, 0, 10))
    const made = inlay([colour('#ff0000', neck), colour('#0000ff', square(0, 11, 10))], { ...OPTS, kerfs: [0.1, 0.1], minWidth: 2 })
    expect(regionArea(made.parts[0].thin)).toBeGreaterThan(4)
    expect(regionArea(made.parts[1].thin)).toBe(0)
    expect(regionArea(made.thinBase)).toBeGreaterThan(8)
    const wide = inlay([colour('#ff0000', square(0, 0, 10)), colour('#0000ff', square(0, 20, 10))], { ...OPTS, kerfs: [0.1, 0.1], minWidth: 2 })
    expect(regionArea(wide.thinBase)).toBe(0)
  })

  it('rounds by filling what a disc cannot reach and dropping what it cannot fill', () => {
    const slot = subtract(square(0, 0, 20), regionOf(rectPath(9.9, -1, 0.2, 11)))
    // a 0.2 slot closes up at a radius of 0.5; the square stays
    expect(regionArea(roundCorners(slot, 0.5))).toBeGreaterThan(399)
    expect(regionArea(roundCorners(unite([circle(0, 0, 0.3)]), 0.5))).toBe(0)
    expect(regionArea(roundCorners(square(0, 0, 20), 0))).toBeCloseTo(400, 6)
  })
})

describe('inlay files', () => {
  const made = inlay([colour('#aa5500', star(20, 20, 20)), colour('#0000aa', square(50, 5, 20))], { ...OPTS, kerfs: [0.1, 0.1] })

  it('saves the base and one file for each colour', () => {
    const files = inlayFiles(made, { mirror: false, numbers: 'guide', pocket: 'cut' })
    expect(files.parts).toHaveLength(2)
    expect(files.base.children.map((c) => (c.type === 'group' ? c.id : ''))).toEqual(['cut', 'guide'])
    expect(usesColor(files.base, CUT_COLOR) && usesColor(files.base, GUIDE_COLOR)).toBe(true)
    expect(files.parts[0].children.map((c) => (c.type === 'group' ? c.id : ''))).toEqual(['cut', 'guide'])
    // everything lies inside the page the files share
    for (const file of [files.base, ...files.parts]) {
      const box = contentBox(file)
      expect(box.minX).toBeGreaterThan(made.page.x)
      expect(box.maxX).toBeLessThan(made.page.x + made.page.width)
      expect(box.minY).toBeGreaterThan(made.page.y)
      expect(box.maxY).toBeLessThan(made.page.y + made.page.height)
    }
  })

  it('engraves the pocket instead when asked', () => {
    const files = inlayFiles(made, { mirror: false, numbers: 'none', pocket: 'engrave' })
    // the map of the pieces stays, without the numbers
    expect(files.base.children.map((c) => (c.type === 'group' ? c.id : ''))).toEqual(['engrave', 'guide'])
    const guide = files.base.children[1]
    expect(guide.type === 'group' && guide.children).toHaveLength(1)
    expect(usesColor(files.base, ENGRAVE_COLOR)).toBe(true)
    expect(usesColor(files.base, CUT_COLOR)).toBe(false)
    expect(files.parts[0].children).toHaveLength(1)
  })

  it('scores the numbers onto the plugs, but never onto the base', () => {
    const files = inlayFiles(made, { mirror: false, numbers: 'score', pocket: 'cut' })
    expect(usesColor(files.parts[0], SCORE_COLOR)).toBe(true)
    expect(usesColor(files.base, SCORE_COLOR)).toBe(false)
    expect(usesColor(files.base, GUIDE_COLOR)).toBe(true)
  })

  it('turns the plugs over about the middle of the page', () => {
    const plain = inlayFiles(made, { mirror: false, numbers: 'guide', pocket: 'cut' })
    const over = inlayFiles(made, { mirror: true, numbers: 'guide', pocket: 'cut' })
    const middle = made.page.x + made.page.width / 2
    const a = contentBox(plain.parts[1].children[0])
    const b = contentBox(over.parts[1].children[0])
    expect(b.minX).toBeCloseTo(2 * middle - a.maxX, 2)
    expect(b.maxX).toBeCloseTo(2 * middle - a.minX, 2)
    expect(b.minY).toBeCloseTo(a.minY, 2)
    // the base stays as it is
    expect(contentBox(over.base).minX).toBeCloseTo(contentBox(plain.base).minX, 6)
    // the number moves with its piece but is not written backwards: it keeps its width
    const na = contentBox(plain.parts[1].children[1])
    const nb = contentBox(over.parts[1].children[1])
    expect(nb.maxX - nb.minX).toBeCloseTo(na.maxX - na.minX, 6)
    expect((nb.minX + nb.maxX) / 2).toBeCloseTo(2 * middle - (na.minX + na.maxX) / 2, 2)
  })

  it('shows the finished piece in the colours of the design', () => {
    const preview = inlayPreview(made, true)
    expect(usesColor(preview, '#aa5500') && usesColor(preview, '#0000aa')).toBe(true)
    expect(inlayPreview(made, false).children).toHaveLength(2)
  })
})
