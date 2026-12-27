import { describe, expect, it } from 'vitest'
import type { Pt, Subpath } from '../src/renderer/src/core/bezier/cubic'
import { type LayoutInput, computeLayout, surfaceScale } from '../src/renderer/src/core/geometry'
import { type Finding, type FindingKind, IMAGE_DPI, MAX_MARKS, preflight, thinDetails, warningCount } from '../src/renderer/src/core/preflight/preflight'
import { doubled, regionArea, regionBounds, unite } from '../src/renderer/src/core/shape/region'
import { ellipsePath } from '../src/renderer/src/core/svg/shapes'
import type { FlatGroup, FlatImage, FlatPath } from '../src/renderer/src/core/svg/types'
import { FINDING_KINDS, describeFinding, describeFix } from '../src/renderer/src/tools/tapered-tumbler/preflightText'
import { unitInfo } from '../src/renderer/src/tools/tapered-tumbler/units'
import { PATTERN } from './patternInput'

const line = (from: Pt, to: Pt): Subpath['segs'][number] => ({
  c1: { x: from.x + (to.x - from.x) / 3, y: from.y + (to.y - from.y) / 3 },
  c2: { x: from.x + ((to.x - from.x) * 2) / 3, y: from.y + ((to.y - from.y) * 2) / 3 },
  p: to
})

/** A run of straight lines through the points. */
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

const square = (x: number, y: number, size: number): Pt[] => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size }
]

function path(subpaths: Subpath[], style: Partial<FlatPath['style']> = {}): FlatPath {
  return { type: 'path', subpaths, style: { fill: '#000000', stroke: null, strokeWidth: 0, fillRule: 'nonzero', opacity: 1, extra: {}, ...style } }
}
const outline = (subpaths: Subpath[], width = 0.5): FlatPath => path(subpaths, { fill: null, stroke: '#000000', strokeWidth: width })
const image = (x: number, y: number, w: number, h: number, href = 'data:image/png;base64,AAAA'): FlatImage => ({ type: 'image', href, matrix: [w, 0, 0, h, x, y], opacity: 1 })
const group = (...children: FlatGroup['children']): FlatGroup => ({ type: 'group', children })

const OPTIONS = { minLine: 0.1, dpi: 254 }
const check = (art: FlatGroup, more: Partial<Parameters<typeof preflight>[1]> = {}): Finding[] => preflight(art, { ...OPTIONS, ...more }).findings
const kinds = (found: Finding[]): FindingKind[] => found.map((f) => f.kind)
const the = (found: Finding[], kind: FindingKind): Finding => {
  const f = found.find((x) => x.kind === kind)
  if (!f) throw new Error(`no finding of kind ${kind}`)
  return f
}

describe('regions: what is covered twice', () => {
  it('is where two shapes cross', () => {
    const twice = doubled([[square(0, 0, 10)], [square(6, 6, 10)]])
    expect(regionArea(twice)).toBeCloseTo(16, 6)
    expect(regionBounds(twice)).toEqual({ x: 6, y: 6, width: 4, height: 4 })
  })

  it('is nothing for shapes that are apart or only touch', () => {
    expect(doubled([[square(0, 0, 10)], [square(20, 0, 10)]])).toEqual([])
    expect(regionArea(doubled([[square(0, 0, 10)], [square(10, 0, 10)]]))).toBeCloseTo(0, 6)
    expect(doubled([[square(0, 0, 10)]])).toEqual([])
    expect(doubled([])).toEqual([])
  })

  it('counts a hole as not covered', () => {
    // a ring 10 wide with a hole of 6, and a square that fills the hole and 1 mm of the ring around it
    const ring = [square(0, 0, 10), square(2, 2, 6).reverse()]
    const twice = doubled([ring, [square(1, 1, 8)]])
    expect(regionArea(twice)).toBeCloseTo(64 - 36, 6)
  })

  it('finds every crossing among many shapes', () => {
    const twice = doubled([[square(0, 0, 10)], [square(8, 0, 10)], [square(16, 0, 10)], [square(40, 0, 5)]])
    expect(regionArea(twice)).toBeCloseTo(40, 6)
  })
})

describe('preflight: clean artwork', () => {
  it('finds nothing in shapes that lie apart', () => {
    const found = preflight(group(path([rect(0, 0, 10, 10)]), group(path([rect(20, 0, 10, 10), rect(40, 0, 10, 10)]))), OPTIONS)
    expect(found).toEqual({ findings: [], partial: false })
    expect(warningCount(found)).toBe(0)
    expect(warningCount(null)).toBe(0)
  })

  it('finds nothing in nothing', () => {
    expect(preflight(group(), OPTIONS)).toEqual({ findings: [], partial: false })
  })

  it('takes a shape with a hole as one shape', () => {
    // a ring drawn as one path with two subpaths, the usual way for a letter O
    const ring = path([rect(0, 0, 10, 10), poly(square(3, 3, 4).reverse())])
    expect(check(group(ring))).toEqual([])
    expect(check(group(path([rect(0, 0, 10, 10), rect(3, 3, 4, 4)], { fillRule: 'evenodd' })))).toEqual([])
  })
})

describe('preflight: the same shape twice', () => {
  it('counts a shape that lies exactly on another, filled on filled', () => {
    const found = check(group(path([rect(0, 0, 10, 10)]), path([rect(20, 0, 5, 5)]), path([rect(0, 0, 10, 10)], { fill: '#ff0000' })))
    expect(kinds(found)).toEqual(['duplicate'])
    const f = the(found, 'duplicate')
    expect(f.level).toBe('warn')
    expect(f.count).toBe(1)
    expect(f.marks).toEqual([square(0, 0, 10)])
  })

  it('does not report the same crossing again as an overlap', () => {
    const found = check(group(path([rect(0, 0, 10, 10)]), path([rect(0, 0, 10, 10)]), path([rect(0, 0, 10, 10)])))
    expect(kinds(found)).toEqual(['duplicate'])
    expect(the(found, 'duplicate').count).toBe(2)
  })

  it('counts a line on a line, but not a fill with a line of its own around it', () => {
    const shape = [rect(0, 0, 10, 10)]
    expect(kinds(check(group(path(shape), outline(shape))))).toEqual(['stroke'])
    const twice = check(group(outline(shape), outline(shape)))
    expect(kinds(twice)).toEqual(['duplicate', 'stroke'])
    // the second copy is counted once, as a duplicate
    expect(the(twice, 'stroke').count).toBe(1)
  })

  it('tells shapes apart by a tenth of a millimetre, and takes less than a hundredth as the same', () => {
    expect(kinds(check(group(path([rect(0, 0, 10, 10)]), path([rect(30, 0, 10, 10.1)])))).length).toBe(0)
    expect(kinds(check(group(path([rect(0, 0, 10, 10)]), path([rect(0.004, 0.004, 10, 10)]))))).toEqual(['duplicate'])
    // close, but not the same: these two cross
    expect(kinds(check(group(path([rect(0, 0, 10, 10)]), path([rect(0.5, 0.5, 10, 10)]))))).toEqual(['overlap'])
  })

  it('counts a picture placed twice in the same spot', () => {
    const found = check(group(image(0, 0, 20, 20), image(0, 0, 20, 20), image(30, 0, 20, 20)))
    expect(kinds(found)).toEqual(['duplicate'])
    expect(the(found, 'duplicate').count).toBe(1)
  })
})

describe('preflight: filled shapes that overlap', () => {
  it('marks the place where two cross', () => {
    const found = check(group(path([rect(0, 0, 10, 10)]), path([rect(6, 6, 10, 10)], { fill: '#ffffff' })))
    expect(kinds(found)).toEqual(['overlap'])
    const f = the(found, 'overlap')
    expect(f.count).toBe(1)
    expect(f.level).toBe('warn')
    const xs = f.marks[0].map((p) => p.x)
    const ys = f.marks[0].map((p) => p.y)
    expect(Math.min(...xs)).toBeCloseTo(6, 1)
    expect(Math.max(...xs)).toBeCloseTo(10, 1)
    expect(Math.min(...ys)).toBeCloseTo(6, 1)
    expect(Math.max(...ys)).toBeCloseTo(10, 1)
  })

  it('counts every separate crossing', () => {
    const found = check(group(path([rect(0, 0, 30, 4)]), path([rect(2, -3, 4, 10)]), path([rect(12, -3, 4, 10)]), path([rect(22, -3, 4, 10)])))
    expect(the(found, 'overlap').count).toBe(3)
  })

  it('reports a shape drawn on top of another, as an O filled in with white', () => {
    // an eight-sided outer shape with a white square on it
    const outer = poly([{ x: 3, y: 0 }, { x: 7, y: 0 }, { x: 10, y: 3 }, { x: 10, y: 7 }, { x: 7, y: 10 }, { x: 3, y: 10 }, { x: 0, y: 7 }, { x: 0, y: 3 }])
    const found = check(group(path([outer]), path([rect(3, 3, 4, 4)], { fill: '#ffffff' })))
    expect(kinds(found)).toEqual(['overlap'])
    expect(the(found, 'overlap').marks[0].length).toBeGreaterThanOrEqual(4)
  })

  it('takes no notice of shapes that only touch, or cross by a sliver', () => {
    expect(check(group(path([rect(0, 0, 10, 10)]), path([rect(10, 0, 10, 10)])))).toEqual([])
    expect(check(group(path([rect(0, 0, 10, 10)]), path([rect(9.99, 0, 10, 10)])))).toEqual([])
    expect(kinds(check(group(path([rect(0, 0, 10, 10)]), path([rect(9.7, 0, 10, 10)]))))).toEqual(['overlap'])
  })

  it('leaves lines out of it', () => {
    expect(kinds(check(group(path([rect(0, 0, 10, 10)]), outline([rect(5, 5, 10, 10)]))))).toEqual(['stroke'])
  })
})

describe('preflight: a filled rectangle behind everything', () => {
  it('is reported once, and not as an overlap with all that lies on it', () => {
    const found = check(group(path([rect(0, 0, 60, 40)], { fill: '#ffffff' }), path([rect(10, 10, 10, 10)]), path([rect(30, 10, 10, 10)])))
    expect(kinds(found)).toEqual(['background'])
    const f = the(found, 'background')
    expect(f.count).toBe(1)
    expect(f.marks).toEqual([
      [
        { x: 0, y: 0 },
        { x: 60, y: 0 },
        { x: 60, y: 40 },
        { x: 0, y: 40 }
      ]
    ])
  })

  it('still reports what overlaps on top of it', () => {
    const found = check(group(path([rect(0, 0, 60, 40)]), path([rect(10, 10, 10, 10)]), path([rect(15, 15, 10, 10)])))
    expect(kinds(found)).toEqual(['background', 'overlap'])
    expect(the(found, 'overlap').count).toBe(1)
  })

  it('is not a shape that is all there is, nor one that is not a rectangle', () => {
    expect(check(group(path([rect(0, 0, 60, 40)])))).toEqual([])
    // a triangle as large as the design
    const tri = path([poly([{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 0, y: 40 }])])
    expect(kinds(check(group(tri, path([rect(5, 5, 10, 10)]))))).toEqual(['overlap'])
  })
})

describe('preflight: filled but not closed', () => {
  const open = poly([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], false)

  it('counts each open part and marks the gap between its ends', () => {
    const found = check(group(path([open, rect(20, 0, 5, 5)])))
    expect(kinds(found)).toEqual(['open-fill'])
    const f = the(found, 'open-fill')
    expect(f.count).toBe(1)
    expect(f.marks).toEqual([square(0, 0, 10), [{ x: 0, y: 10 }, { x: 0, y: 0 }]])
  })

  it('takes ends that meet as closed', () => {
    const met = poly([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0.004 }], false)
    expect(check(group(path([met])))).toEqual([])
  })

  it('does not mind an open line without a fill', () => {
    expect(kinds(check(group(outline([open]))))).toEqual(['stroke'])
  })
})

describe('preflight: lines', () => {
  it('says how many there are and how wide they are drawn, as a note', () => {
    const found = check(group(outline([rect(0, 0, 10, 10)], 0.25), outline([rect(20, 0, 10, 10)], 1.5), path([rect(40, 0, 10, 10)], { stroke: '#000000', strokeWidth: 0.5 })))
    expect(kinds(found)).toEqual(['stroke'])
    const f = the(found, 'stroke')
    expect(f.level).toBe('note')
    expect(f.count).toBe(3)
    expect(f.narrowest).toBe(0.25)
    expect(f.widest).toBe(1.5)
    // each is marked by the box it takes up at its drawn width
    expect(f.marks[0]).toEqual(square(-0.125, -0.125, 10.25))
    expect(warningCount({ findings: found, partial: false })).toBe(0)
  })

  it('does not count a line of no width', () => {
    expect(check(group(path([rect(0, 0, 10, 10)], { stroke: '#000000', strokeWidth: 0 })))).toEqual([])
  })
})

describe('preflight: parts thinner than the laser draws', () => {
  it('takes a strip that is wide enough for wide enough, at whatever angle it lies', () => {
    // shape maths keeps three decimals of a millimetre: what that leaves along the edges of a slanted strip is no thin part
    const strip = (angle: number, width: number, length = 9): ReturnType<typeof unite> => {
      const c = Math.cos((angle * Math.PI) / 180)
      const s = Math.sin((angle * Math.PI) / 180)
      const at = (x: number, y: number): Pt => ({ x: 100 + x * c - y * s, y: 50 + x * s + y * c })
      return unite([[at(0, 0), at(length, 0), at(length, width), at(0, width)]])
    }
    const wrong: string[] = []
    for (let angle = 0; angle < 180; angle++) {
      for (const width of [0.105, 0.11, 0.125, 0.15]) if (thinDetails(strip(angle, width), 0.1).length > 0) wrong.push(`${width} mm at ${angle}°`)
      // and one that is too thin is found at every angle, as one part
      if (thinDetails(strip(angle, 0.06), 0.1).length !== 1) wrong.push(`0.06 mm at ${angle}°`)
      // along a long edge the slivers add up to the area of a thin part, and are none
      for (const width of [0.15, 12]) if (thinDetails(strip(angle, width, 90), 0.1).length > 0) wrong.push(`${width} mm, 90 long, at ${angle}°`)
    }
    expect(wrong).toEqual([])
  })

  it('finds a hairline shape and a narrow neck, and leaves a sharp point alone', () => {
    // 0.05 mm wide and 10 long
    const hair = path([rect(0, 0, 10, 0.05)])
    expect(kinds(check(group(hair)))).toEqual(['thin'])
    // two squares joined by a strip 0.06 wide
    const dumbbell = path([rect(0, 0, 5, 5), rect(5, 2.47, 3, 0.06), rect(8, 0, 5, 5)])
    const found = check(group(dumbbell))
    expect(kinds(found)).toEqual(['thin'])
    const f = the(found, 'thin')
    expect(f.count).toBe(1)
    expect(f.narrowest).toBe(0.1)
    expect(f.scale).toBeUndefined()
    const xs = f.marks[0].map((p) => p.x)
    expect(Math.min(...xs)).toBeGreaterThan(4.8)
    expect(Math.max(...xs)).toBeLessThan(8.2)
    // a long sharp triangle has a point that thins to nothing, as every corner does
    const spike = path([poly([{ x: 0, y: 0 }, { x: 10, y: 1.5 }, { x: 0, y: 3 }])])
    expect(check(group(spike))).toEqual([])
  })

  it('goes by the line the laser draws', () => {
    const strip = group(path([rect(0, 0, 10, 0.3)]))
    expect(check(strip, { minLine: 0.1 })).toEqual([])
    expect(kinds(check(strip, { minLine: 0.4 }))).toEqual(['thin'])
    expect(the(check(strip, { minLine: 0.4 }), 'thin').narrowest).toBe(0.4)
  })

  it('counts a dot smaller than the line, and not a speck', () => {
    expect(kinds(check(group(path([rect(0, 0, 0.07, 0.07)]), path([rect(5, 5, 4, 4)]))))).toEqual(['thin'])
    expect(check(group(path([rect(0, 0, 0.02, 0.02)]), path([rect(5, 5, 4, 4)])))).toEqual([])
  })

  it('measures at the size the artwork has on the tumbler', () => {
    // strips 0.12 wide: fine as drawn, too thin where the artwork is at 70 %
    const strips = group(path([rect(0, 5, 10, 0.12)]), path([rect(0, 95, 10, 0.12)]))
    expect(check(strips)).toEqual([])
    const narrowing = (_x: number, y: number): number => 1 - 0.3 * (y / 100)
    const found = check(strips, { scaleAt: narrowing })
    expect(kinds(found)).toEqual(['thin'])
    const f = the(found, 'thin')
    expect(f.count).toBe(1)
    expect(f.marks[0].every((p) => p.y > 90)).toBe(true)
    expect(f.scale).toBeCloseTo(0.7, 1)
    // the other way round, the upper strip is the thin one
    const widening = (_x: number, y: number): number => 0.7 + 0.3 * (y / 100)
    expect(the(check(strips, { scaleAt: widening }), 'thin').marks[0].every((p) => p.y < 10)).toBe(true)
    // everything half size: both
    expect(the(check(strips, { scaleAt: () => 0.5 }), 'thin').count).toBe(2)
  })

  it('tells a curved line just over the laser\'s width from one just under it', () => {
    // a ring 20 across: curves are followed closely enough to measure a tenth of a millimetre to a hundredth
    const ring = (thick: number): FlatGroup => group(path([...ellipsePath(30, 30, 10 + thick / 2, 10 + thick / 2), ...ellipsePath(30, 30, 10 - thick / 2, 10 - thick / 2)], { fillRule: 'evenodd' }))
    expect(kinds(check(ring(0.11)))).toEqual([])
    expect(kinds(check(ring(0.09)))).toEqual(['thin'])
    // and a smaller one, where a curve bends most
    const small = (thick: number): FlatGroup => group(path([...ellipsePath(30, 30, 1 + thick / 2, 1 + thick / 2), ...ellipsePath(30, 30, 1 - thick / 2, 1 - thick / 2)], { fillRule: 'evenodd' }))
    expect(kinds(check(small(0.11)))).toEqual([])
    expect(kinds(check(small(0.09)))).toEqual(['thin'])
  })

  it('takes a part cut by the seam of a wrap as the whole it is on the tumbler', () => {
    // a bar 1 wide that the seam cuts: 0.06 of it at the left edge of the artwork, the rest at the right edge
    const cut = group(path([rect(0, 10, 0.06, 20)]), path([rect(99.06, 10, 0.94, 20)]))
    expect(kinds(check(cut))).toEqual(['thin'])
    expect(kinds(check(cut, { wrapWidth: 100 }))).toEqual([])
    // the same sliver with nothing to meet it at the other edge is as thin as it looks
    const alone = group(path([rect(0, 10, 0.06, 20)]), path([rect(40, 10, 5, 20)]))
    expect(kinds(check(alone, { wrapWidth: 100 }))).toEqual(['thin'])
    // and a thin line in the middle of a wrap is still found, once
    const hair = group(path([rect(0, 10, 0.06, 20)]), path([rect(99.06, 10, 0.94, 20)]), path([rect(50, 0, 0.05, 30)]))
    const found = the(check(hair, { wrapWidth: 100 }), 'thin')
    expect(found.count).toBe(1)
    expect(found.marks[0].every((p) => p.x > 49 && p.x < 51)).toBe(true)
    // a thin line that lies right on the seam is found on its own side of it only
    const onSeam = group(path([rect(0, 0, 0.05, 30)]), path([rect(30, 0, 10, 10)]))
    const edge = the(check(onSeam, { wrapWidth: 100 }), 'thin')
    expect(edge.count).toBe(1)
    expect(edge.marks[0].every((p) => p.x > -1e-6 && p.x < 0.06)).toBe(true)
  })

  it('does not take the cut between two bands for a thin part', () => {
    // one tall solid shape across all the bands
    const tall = group(path([rect(0, 0, 10, 100)]))
    expect(check(tall, { scaleAt: (_x, y) => 1 - 0.5 * (y / 100) })).toEqual([])
  })

  it('tells necks and tongues from points', () => {
    const neck = thinDetails([square(0, 0, 5), [{ x: 5, y: 2.47 }, { x: 8, y: 2.47 }, { x: 8, y: 2.53 }, { x: 5, y: 2.53 }], square(8, 0, 5)], 0.1)
    expect(neck.length).toBe(1)
    expect(thinDetails([square(0, 0, 5)], 0.1)).toEqual([])
    expect(thinDetails([square(0, 0, 5)], 0)).toEqual([])
    expect(thinDetails([], 0.1)).toEqual([])
  })
})

describe('preflight: pictures with too few pixels', () => {
  const sizes = new Map<FlatImage, { width: number; height: number }>()
  const sized = (img: FlatImage, width: number, height: number): FlatImage => {
    sizes.set(img, { width, height })
    return img
  }
  const pixelsOf = (img: FlatImage): { width: number; height: number } | null => sizes.get(img) ?? null

  it('reports a picture stretched too far, with its resolution', () => {
    // 200 pixels over 80 mm is 63.5 pixels to the inch
    const found = check(group(sized(image(0, 0, 80, 60), 200, 150)), { pixelsOf })
    expect(kinds(found)).toEqual(['image'])
    const f = the(found, 'image')
    expect(f.count).toBe(1)
    expect(f.dpi).toBeCloseTo(63.5, 1)
    expect(f.wanted).toBe(127)
    expect(f.marks).toEqual([
      [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
        { x: 80, y: 60 },
        { x: 0, y: 60 }
      ]
    ])
  })

  it('goes by the coarser direction of a picture that is stretched', () => {
    const found = check(group(sized(image(0, 0, 80, 20), 800, 50)), { pixelsOf })
    expect(the(found, 'image').dpi).toBeCloseTo(63.5, 1)
  })

  it('passes a picture with enough pixels, and one made for the file', () => {
    expect(check(group(sized(image(0, 0, 80, 60), 800, 600)), { pixelsOf })).toEqual([])
    expect(check(group(sized(image(0, 0, 80, 60), 400, 300)), { pixelsOf })).toEqual([])
  })

  it('asks for half of what the file is made at, and never more than 150', () => {
    const picture = group(sized(image(0, 0, 25.4, 25.4), 140, 140))
    expect(check(picture, { pixelsOf, dpi: 254 })).toEqual([])
    expect(the(check(picture, { pixelsOf, dpi: 508 }), 'image').wanted).toBe(IMAGE_DPI)
    expect(check(picture, { pixelsOf, dpi: 200 })).toEqual([])
    expect(the(check(group(sized(image(0, 0, 25.4, 25.4), 90, 90)), { pixelsOf, dpi: 200 }), 'image').wanted).toBe(100)
  })

  it('says nothing about a picture whose pixels are not known', () => {
    expect(check(group(image(0, 0, 80, 60)), { pixelsOf })).toEqual([])
    expect(check(group(image(0, 0, 80, 60)))).toEqual([])
  })
})

describe('preflight: the whole list', () => {
  it('puts what will engrave wrongly first and the note last, in a fixed order', () => {
    const art = group(
      outline([rect(70, 0, 5, 5)]),
      path([rect(0, 0, 10, 0.05)]),
      path([poly([{ x: 20, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 10 }], false)]),
      path([rect(40, 0, 10, 10)]),
      path([rect(45, 5, 10, 10)]),
      path([rect(40, 0, 10, 10)])
    )
    const found = preflight(art, OPTIONS)
    expect(kinds(found.findings)).toEqual(['duplicate', 'overlap', 'open-fill', 'thin', 'stroke'])
    expect(warningCount(found)).toBe(4)
  })

  it('lists no more places than can be drawn, and still counts them all', () => {
    const many = group(...Array.from({ length: MAX_MARKS + 50 }, (_, i) => outline([rect(i * 3, 0, 2, 2)])))
    const f = the(check(many), 'stroke')
    expect(f.count).toBe(MAX_MARKS + 50)
    expect(f.marks.length).toBe(MAX_MARKS)
  })

  it('says so when the artwork has too many curves to look for overlaps in', () => {
    // one shape with a very long outline
    const points: Pt[] = []
    const N = 60100
    for (let i = 0; i < N; i++) points.push({ x: 50 + 40 * Math.cos((2 * Math.PI * i) / N), y: 50 + 40 * Math.sin((2 * Math.PI * i) / N) })
    const huge = path([poly(points), poly(points.map((p) => ({ x: p.x + 100, y: p.y })))])
    const found = preflight(group(huge, outline([rect(0, 0, 5, 5)])), OPTIONS)
    expect(found.partial).toBe(true)
    expect(kinds(found.findings)).toEqual(['stroke'])
  })
})

describe('preflight: in words', () => {
  const mm = unitInfo('mm')
  const inch = unitInfo('in')
  const finding = (kind: FindingKind, count: number, more: Partial<Finding> = {}): Finding => ({ kind, level: kind === 'stroke' ? 'note' : 'warn', count, marks: [], ...more })

  it('has a title and advice for every kind of finding', () => {
    for (const kind of FINDING_KINDS) {
      for (const count of [1, 3]) {
        const text = describeFinding(finding(kind, count, { narrowest: 0.1, widest: 0.5, dpi: 60, wanted: 127 }), mm)
        expect(text.title.length).toBeGreaterThan(10)
        expect(text.advice.length).toBeGreaterThan(20)
        expect(`${text.title} ${text.advice}`).not.toMatch(/undefined|NaN/)
      }
    }
  })

  it('counts in the singular and the plural', () => {
    expect(describeFinding(finding('duplicate', 1), mm).title).toBe('A shape lies exactly on another')
    expect(describeFinding(finding('duplicate', 4), mm).title).toBe('4 shapes lie exactly on others')
    expect(describeFinding(finding('overlap', 1), mm).title).toBe('Filled shapes overlap in 1 place')
    expect(describeFinding(finding('overlap', 2), mm).title).toBe('Filled shapes overlap in 2 places')
    expect(describeFinding(finding('open-fill', 2), mm).title).toBe('2 filled shapes are not closed')
    expect(describeFinding(finding('image', 1), mm).title).toBe('A picture has too few pixels for its size')
  })

  it('gives the laser\'s line in the units of the app', () => {
    expect(describeFinding(finding('thin', 2, { narrowest: 0.1 }), mm).title).toBe("2 parts thinner than the laser's line of 0.10 mm")
    expect(describeFinding(finding('thin', 1, { narrowest: 0.1 }), inch).title).toBe("1 part thinner than the laser's line of 0.0039 in")
  })

  it('says when thin parts were measured smaller than drawn', () => {
    expect(describeFinding(finding('thin', 1, { narrowest: 0.1 }), mm).advice).not.toContain('measured on the tumbler')
    expect(describeFinding(finding('thin', 1, { narrowest: 0.1, scale: 0.78 }), mm).advice).toContain('78 % of its drawn size at its smallest')
  })

  it('says what the quick fix repaired, in the order the findings are listed', () => {
    expect(describeFix({})).toEqual([])
    expect(describeFix({ thin: 1 })).toEqual(["1 thin part widened to the laser's line"])
    expect(describeFix({ thin: 12, overlap: 3, duplicate: 1, background: 1, 'open-fill': 2 })).toEqual([
      'an extra copy of a shape taken out',
      'the rectangle behind the design taken out',
      '2 open shapes closed',
      'shapes that lay on each other parted in 3 places',
      "12 thin parts widened to the laser's line"
    ])
    expect(describeFix({ duplicate: 2, 'open-fill': 1, overlap: 1 })).toEqual(['2 extra copies of shapes taken out', 'an open shape closed', 'shapes that lay on each other parted in 1 place'])
  })

  it('gives the widths lines are drawn at, as one width or a range', () => {
    expect(describeFinding(finding('stroke', 3, { narrowest: 0.25, widest: 1.5 }), mm).advice).toContain('(0.25 to 1.50 mm)')
    expect(describeFinding(finding('stroke', 1, { narrowest: 0.5, widest: 0.5 }), mm).advice).toContain('(0.50 mm)')
  })

  it('gives the resolution of the coarsest picture and what is wanted', () => {
    const text = describeFinding(finding('image', 2, { dpi: 63.5, wanted: 127 }), mm)
    expect(text.advice).toContain('The coarsest has 64 pixels to the inch')
    expect(text.advice).toContain('Under 127')
  })
})

describe('how large artwork is on the tumbler', () => {
  const base: LayoutInput = {
    profilePoints: [
      { z: 0, d: 90 },
      { z: 200, d: 60 }
    ],
    variant: 'logo',
    logo: { width: 60, height: 60, top: 40, mapping: 'level' },
    pattern: PATTERN,
    // true size at the largest diameter in the band, which is at its top
    continuous: { top: 10, bottom: 10, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
    machine: { dRefMode: 'centre', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
  }

  it('is as drawn for a logo, wherever on it', () => {
    const l = computeLayout(base)
    for (const [x, y] of [[0, 0], [30, 30], [60, 60], [5, 55]]) expect(surfaceScale(l.map, l.profile, x, y)).toBeCloseTo(1, 2)
  })

  it('follows the diameter for a wrap, true where it was asked to be', () => {
    const l = computeLayout({ ...base, variant: 'continuous' })
    const top = surfaceScale(l.map, l.profile, l.designW / 2, 0)
    const bottom = surfaceScale(l.map, l.profile, l.designW / 2, l.designH)
    // the band ends 10 mm short of each end of the tumbler
    expect(top).toBeCloseTo(1, 2)
    expect(bottom).toBeCloseTo(l.sizeMin, 2)
    expect(bottom).toBeLessThan(0.75)
    expect(bottom).toBeGreaterThan(0.6)
    // the same all the way round
    expect(surfaceScale(l.map, l.profile, 3, l.designH)).toBeCloseTo(bottom, 3)
  })
})
