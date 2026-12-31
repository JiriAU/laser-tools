import { describe, expect, it } from 'vitest'
import { signedArea } from '../src/renderer/src/core/bezier/clipRect'
import { type Subpath, cubicsOf } from '../src/renderer/src/core/bezier/cubic'
import { type LayoutInput, type PatternInput, computeLayout, shapeSize } from '../src/renderer/src/core/geometry'
import { warpNodes } from '../src/renderer/src/core/svg/document'
import { contentBox, countPaths } from '../src/renderer/src/core/svg/flatten'
import { copyOutlines, flatPattern, shapeStrip, warpPattern } from '../src/renderer/src/core/svg/patternWarp'
import { ellipsePath, rectPath } from '../src/renderer/src/core/svg/shapes'
import { testMotif } from '../src/renderer/src/core/svg/template'
import type { FlatDoc, FlatGroup, FlatNode, FlatPath, PathStyle } from '../src/renderer/src/core/svg/types'
import { PATTERN } from './patternInput'

function input(over: Partial<PatternInput> = {}): LayoutInput {
  return {
    profilePoints: [
      { z: 0, d: 90 },
      { z: 200, d: 70 }
    ],
    variant: 'pattern',
    logo: { width: 80, height: 60, top: 40, mapping: 'level' },
    pattern: { ...PATTERN, ...over },
    continuous: { top: 10, bottom: 10, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
    machine: { dRefMode: 'large', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
  }
}

function paths(node: FlatNode, out: FlatPath[] = []): FlatPath[] {
  if (node.type === 'group') node.children.forEach((c) => paths(c, out))
  else if (node.type === 'path') out.push(node)
  return out
}

function ids(node: FlatNode, out: string[] = []): string[] {
  if (node.id) out.push(node.id)
  if (node.type === 'group') node.children.forEach((c) => ids(c, out))
  return out
}

function style(over: Partial<PathStyle>): PathStyle {
  return { fill: null, stroke: null, strokeWidth: 0, fillRule: 'nonzero', opacity: 1, extra: {}, ...over }
}

function doc(size: number, children: FlatNode[]): FlatDoc {
  return {
    artboard: { x: 0, y: 0, width: size, height: size },
    physicalMm: null,
    root: { type: 'group', id: 'root', children },
    diagnostics: []
  }
}

const disc = doc(10, [{ type: 'path', id: 'disc', subpaths: ellipsePath(5, 5, 4, 4), style: style({ fill: '#000' }) }])

/** Number of curve pieces that lie along the seam, on either side. */
function onSeam(subpaths: Subpath[], limit: number): number {
  let n = 0
  for (const sp of subpaths) {
    for (const c of cubicsOf(sp)) {
      if (c.every((p) => Math.abs(Math.abs(p.x) - limit) < 1e-6)) n++
    }
  }
  return n
}

describe('pattern warp', () => {
  it('draws every copy inside one turn and the band, each under its own name', () => {
    const layout = computeLayout(input({ layout: 'brick', columns: 8, rows: 4, size: 28 }))
    const out = warpPattern([testMotif(28)], layout, 'artboard')
    const clip = layout.clip
    expect(clip).not.toBeNull()
    if (!clip || !layout.pattern) return
    const box = contentBox(out.root)
    expect(box.minX).toBeGreaterThanOrEqual(clip.uMin - 1e-9)
    expect(box.maxX).toBeLessThanOrEqual(clip.uMax + 1e-9)
    expect(box.minY).toBeGreaterThanOrEqual(clip.vMin - 1e-9)
    expect(box.maxY).toBeLessThanOrEqual(clip.vMax + 1e-9)
    // rows touch the band: the outermost squares reach its edges
    expect(box.minY).toBeLessThan(clip.vMin + 2)
    expect(box.maxY).toBeGreaterThan(clip.vMax - 2)

    expect(layout.pattern.split).toBeGreaterThan(0)
    expect(out.root.children.length).toBe(layout.pattern.copies.length)
    const names = ids(out.root)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toContain('copy-1')
    expect(names.filter((n) => n.endsWith('-b')).length).toBe(layout.pattern.split)
    expect(out.segments).toBe(countPaths(out.root).segments)
    expect(out.images).toEqual([])
  })

  it('keeps the whole area of a shape that is cut at the seam', () => {
    // one disc half a turn round, with its centre on the seam
    const back = computeLayout(input({ layout: 'spiral', count: 1, turns: 1, size: 30 }))
    expect(back.pattern?.split).toBe(1)
    const cut = warpPattern([disc], back, 'artboard')
    expect(cut.root.children.length).toBe(2)
    // without the seam limits the same disc is drawn whole, twice, a turn apart
    const uncut = warpPattern([disc], { ...back, clip: null }, 'artboard')
    const area = (g: FlatGroup): number => Math.abs(signedArea(paths(g).flatMap((p) => p.subpaths)))
    expect(area(uncut.root)).toBeGreaterThan(600)
    expect(area(cut.root)).toBeCloseTo(area(uncut.root) / 2, 6)

    // the two halves sit at the two ends of the file and each is closed along the seam
    const turn = Math.PI * back.dRef
    const [a, b] = cut.root.children.map((c) => contentBox(c))
    const ends = [a, b].sort((p, q) => p.minX - q.minX)
    expect(ends[0].minX).toBeCloseTo(-turn / 2, 9)
    expect(ends[1].maxX).toBeCloseTo(turn / 2, 9)
    // together they are as wide as the disc
    const disc1 = contentBox(uncut.root.children[0])
    expect(ends[0].maxX - ends[0].minX + (ends[1].maxX - ends[1].minX)).toBeCloseTo(disc1.maxX - disc1.minX, 6)
    for (const half of cut.root.children) {
      expect(onSeam(paths(half).flatMap((p) => p.subpaths), turn / 2)).toBe(1)
    }
  })

  it('does not draw a stroke along the seam', () => {
    const outlined = doc(10, [
      { type: 'path', id: 'badge', subpaths: ellipsePath(5, 5, 4, 4), style: style({ fill: '#f00', stroke: '#000', strokeWidth: 0.5 }) }
    ])
    const layout = computeLayout(input({ layout: 'spiral', count: 1, turns: 1, size: 30 }))
    const turn = Math.PI * layout.dRef
    const out = warpPattern([outlined], layout, 'artboard')
    for (const half of out.root.children) {
      const ps = paths(half)
      expect(ps.length).toBe(2)
      const fill = ps.find((p) => p.style.fill) as FlatPath
      const stroke = ps.find((p) => p.style.stroke) as FlatPath
      expect(fill.style.stroke).toBeNull()
      expect(stroke.style.fill).toBeNull()
      expect(fill.subpaths.every((sp) => sp.closed)).toBe(true)
      expect(stroke.subpaths.every((sp) => !sp.closed)).toBe(true)
      expect(onSeam(fill.subpaths, turn / 2)).toBe(1)
      expect(onSeam(stroke.subpaths, turn / 2)).toBe(0)
    }
    // a shape that is not cut stays one path with both
    const front = computeLayout(input({ layout: 'spiral', count: 1, turns: 0, size: 30 }))
    const whole = paths(warpPattern([outlined], front, 'artboard').root)
    expect(whole.length).toBe(1)
    expect(whole[0].style.fill).toBe('#f00')
    expect(whole[0].style.stroke).toBe('#000')
  })

  it('leaves a shape alone when only its control points reach past the limits', () => {
    // a circle touching the limit from inside: its control points do not cross, a wider hull would
    const group: FlatGroup = {
      type: 'group',
      children: [{ type: 'path', subpaths: rectPath(1, 1, 8, 8), style: style({ fill: '#000', stroke: '#111', strokeWidth: 1 }) }]
    }
    const layout = computeLayout({ ...input(), variant: 'logo', logo: { width: 10, height: 10, top: 40, mapping: 'level' } })
    const loose = { uMin: -100, uMax: 100, vMin: -100, vMax: 100 }
    expect(paths(warpNodes(group, layout.map, loose).root).length).toBe(1)
  })

  it('turns, sizes and picks each shape as the layout says', () => {
    const wide = doc(10, [{ type: 'path', subpaths: rectPath(0, 4, 10, 2), style: style({ fill: '#000' }) }])
    wide.artboard = { x: 0, y: 4, width: 10, height: 2 }
    const shapes = [
      { aspect: 1, scale: 1 },
      { aspect: 5, scale: 0.5 }
    ]
    const layout = computeLayout(input({ shapes, order: 'rows', columns: 4, rows: 2, size: 20, rotation: 90 }))
    const out = warpPattern([disc, wide], layout, 'artboard')
    const copies = layout.pattern?.copies ?? []
    out.root.children.forEach((child, i) => {
      const c = copies[i]
      const box = contentBox(child)
      const scale = layout.dRef / c.d
      if (c.shape === 1) {
        // a 10 x 2 bar, 10 mm long (half size), stood on end by the quarter turn
        expect(box.maxY - box.minY).toBeCloseTo(10 * Math.cos(layout.tilt - layout.profile.sections[0].beta), 6)
        expect(box.maxX - box.minX).toBeGreaterThan(2 * scale * 0.97)
        expect(box.maxX - box.minX).toBeLessThan(2 * scale * 1.03)
      } else {
        // the disc is 16 mm across in a 20 mm cell
        expect(box.maxY - box.minY).toBeCloseTo(16, 2)
      }
    })
  })

  it('lists the images of every copy with the map each one needs', () => {
    const photo = doc(10, [{ type: 'image', id: 'photo', href: 'data:image/png;base64,AAAA', matrix: [10, 0, 0, 10, 0, 0], opacity: 1 }])
    const layout = computeLayout(input({ columns: 5, rows: 3 }))
    const out = warpPattern([photo], layout, 'artboard')
    expect(out.images.length).toBe(15)
    expect(new Set(out.images.map((i) => i.node)).size).toBe(15)
    out.images.forEach((image, i) => {
      const copy = layout.pattern?.copies[i]
      expect(image.map).toBe(copy?.map)
      expect(image.spec).toBe(copy?.spec)
      // still in the copy's own rectangle, filling it
      expect(image.node.matrix).toEqual([20, 0, 0, 20, 0, 0])
      expect(image.node.id).toBeUndefined()
    })
  })

  it('places the uncorrected copies flat, at their drawn size', () => {
    const layout = computeLayout(input({ columns: 6, rows: 3, size: 24 }))
    const flat = flatPattern([disc], layout, 'artboard')
    expect(flat.children.length).toBe(18)
    const copies = layout.pattern?.copies ?? []
    flat.children.forEach((child, i) => {
      const box = contentBox(child)
      // the disc is 0.8 of its cell: 19.2 mm both ways, whatever the diameter there
      expect(box.maxX - box.minX).toBeCloseTo(19.2, 6)
      expect(box.maxY - box.minY).toBeCloseTo(19.2, 6)
      expect((box.minX + box.maxX) / 2).toBeCloseTo((copies[i].phi * layout.dRef) / 2, 6)
    })
  })

  it('lays the loaded shapes side by side', () => {
    const shapes = [
      { aspect: 1, scale: 1 },
      { aspect: 1, scale: 0.5 }
    ]
    const sizes = shapes.map((s) => shapeSize(s, 20))
    const strip = shapeStrip([disc, disc], sizes, 'artboard')
    expect(strip.height).toBe(20)
    expect(strip.width).toBeCloseTo(20 + 3 + 10, 9)
    const box = contentBox(strip.root)
    expect(box.minX).toBeCloseTo(2, 9)
    expect(box.maxX).toBeCloseTo(23 + 9, 9)
  })

  it('outlines every cell, cut at the seam', () => {
    const layout = computeLayout(input({ layout: 'spiral', count: 1, turns: 1, size: 30 }))
    const outlines = copyOutlines(layout)
    // each half of the cut rectangle is an open path of three sides
    expect(outlines.length).toBe(2)
    expect(outlines.every((sp) => !sp.closed)).toBe(true)
    const whole = copyOutlines(computeLayout(input({ columns: 4, rows: 2 })))
    expect(whole.length).toBe(8)
    expect(whole.every((sp) => sp.closed)).toBe(true)
  })
})
