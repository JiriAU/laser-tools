// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { emptyBox, extendBox } from '../src/renderer/src/core/bezier/cubic'
import { type LayoutInput, computeLayout } from '../src/renderer/src/core/geometry'
import { fixDrawing } from '../src/renderer/src/core/preflight/fix'
import { preflight } from '../src/renderer/src/core/preflight/preflight'
import { fitMatrix, placeDocument, transformGroup, warpGroup } from '../src/renderer/src/core/svg/document'
import { contentBox, countPaths, flattenSvg } from '../src/renderer/src/core/svg/flatten'
import { parseSvg } from '../src/renderer/src/core/svg/parse'
import { parsePathData, toPathData } from '../src/renderer/src/core/svg/pathData'
import { orient, serializeDoc, serializeSvg } from '../src/renderer/src/core/svg/serialize'
import { parseCss } from '../src/renderer/src/core/svg/style'
import { warpPattern } from '../src/renderer/src/core/svg/patternWarp'
import { designTemplate, testMotif, testPattern } from '../src/renderer/src/core/svg/template'
import { IDENTITY, applyMatrix, invert, multiply, parseTransform } from '../src/renderer/src/core/svg/transform'
import type { FlatGroup, FlatNode, FlatPath } from '../src/renderer/src/core/svg/types'
import { lengthToMm, lengthToPx } from '../src/renderer/src/core/svg/units'
import { PATTERN } from './patternInput'

function paths(node: FlatNode, out: FlatPath[] = []): FlatPath[] {
  if (node.type === 'group') node.children.forEach((c) => paths(c, out))
  else if (node.type === 'path') out.push(node)
  return out
}

// What Illustrator's "Export As > SVG" writes: classes in a <style> block, no physical size.
const ILLUSTRATOR_EXPORT = `<svg id="Layer_1" data-name="Layer 1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 283.46 226.77">
  <defs><style>.cls-1{fill:#e63329;}.cls-2{fill:none;stroke:#1d1d1b;stroke-miterlimit:10;stroke-width:2px;}</style></defs>
  <rect class="cls-1" x="10" y="10" width="100" height="50"/>
  <circle class="cls-2" cx="150" cy="100" r="40"/>
  <path d="M10,80h50v50H10Z"/>
</svg>`

// What Illustrator's "Save As > SVG" writes: XML header, doctype, .st0 classes, live text.
const ILLUSTRATOR_SAVE = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<svg version="1.1" id="Layer_1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px"
	 viewBox="0 0 100 100" style="enable-background:new 0 0 100 100;" xml:space="preserve">
<style type="text/css">
	.st0{fill:#FF0000;}
	.st1{fill:none;stroke:#000000;stroke-width:0.5;stroke-dasharray:2,1;}
</style>
<g>
	<polygon class="st0" points="10,10 90,10 50,90 "/>
	<line class="st1" x1="0" y1="50" x2="100" y2="50"/>
</g>
<text transform="matrix(1 0 0 1 10 95)">hello</text>
</svg>`

// Inkscape: millimetre document, layers as groups, inline styles, a reused shape.
const INKSCAPE = `<svg width="100mm" height="50mm" viewBox="0 0 100 50" xmlns="http://www.w3.org/2000/svg"
  xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs><rect id="r2" width="5" height="5"/></defs>
  <g inkscape:label="Layer 1" inkscape:groupmode="layer" id="layer1" transform="translate(10,5)">
    <rect style="fill:none;stroke:#0000ff;stroke-width:0.5" x="0" y="0" width="20" height="10"/>
    <use xlink:href="#r2" x="30" style="fill:#00ff00"/>
    <g transform="scale(2)" style="display:none"><circle r="3"/></g>
  </g>
</svg>`

describe('units and transforms', () => {
  it('converts lengths', () => {
    expect(lengthToPx('1in')).toBeCloseTo(96, 9)
    expect(lengthToPx('25.4mm')).toBeCloseTo(96, 9)
    expect(lengthToPx('72pt')).toBeCloseTo(96, 9)
    expect(lengthToPx('12')).toBe(12)
    expect(lengthToPx('50%', 7)).toBe(7)
    expect(lengthToMm('2in')).toBeCloseTo(50.8, 9)
    expect(lengthToMm('100')).toBeNull()
    expect(lengthToMm('100px')).toBeNull()
  })

  it('parses transform lists left to right', () => {
    const m = parseTransform('translate(10 20) rotate(90) scale(2)')
    const p = applyMatrix(m, { x: 1, y: 0 })
    // scale -> (2,0), rotate 90 -> (0,2), translate -> (10,22)
    expect(p.x).toBeCloseTo(10, 9)
    expect(p.y).toBeCloseTo(22, 9)
    const r = applyMatrix(parseTransform('rotate(90, 5, 5)'), { x: 10, y: 5 })
    expect(r.x).toBeCloseTo(5, 9)
    expect(r.y).toBeCloseTo(10, 9)
    expect(parseTransform(undefined)).toEqual(IDENTITY)
    const back = applyMatrix(multiply(invert(m), m), { x: 3, y: 4 })
    expect(back.x).toBeCloseTo(3, 9)
    expect(back.y).toBeCloseTo(4, 9)
  })
})

describe('path data', () => {
  it('reads relative commands, arcs and shorthand curves as cubics', () => {
    const sps = parsePathData('M10 10 h20 v20 a10 10 0 0 1 -10 10 q-10 0 -10 -10 t -5 -5 z')
    expect(sps).toHaveLength(1)
    expect(sps[0].closed).toBe(true)
    expect(sps[0].start).toEqual({ x: 10, y: 10 })
    const last = sps[0].segs[sps[0].segs.length - 1].p
    expect(last.x).toBeCloseTo(5, 9)
    expect(last.y).toBeCloseTo(25, 9)
  })

  it('starts a new subpath at the old start after Z', () => {
    const sps = parsePathData('M0 0 L10 0 L10 10 Z L5 5')
    expect(sps).toHaveLength(2)
    expect(sps[1].start).toEqual({ x: 0, y: 0 })
    expect(sps[1].segs[0].p).toEqual({ x: 5, y: 5 })
    expect(sps[1].closed).toBe(false)
  })

  it('writes lines as lines and survives a round trip', () => {
    const d = toPathData(parsePathData('M0 0 L10 0 C10 5 5 10 0 10 Z'))
    expect(d).toBe('M0 0L10 0C10 5 5 10 0 10Z')
    expect(toPathData(parsePathData(d))).toBe(d)
  })
})

describe('style cascade', () => {
  it('parses class, id and tag rules and ignores at-rules', () => {
    const rules = parseCss('/* c */ .a, #b { fill: red; } @media print { .a { fill: blue } } path.c{stroke:#000}')
    expect(rules.map((r) => r.specificity)).toContain(10)
    expect(rules.map((r) => r.specificity)).toContain(100)
    expect(rules.map((r) => r.specificity)).toContain(11)
  })
})

describe('flattening real-world files', () => {
  it('Illustrator Export As: class styles and default black fill', () => {
    const doc = flattenSvg(parseSvg(ILLUSTRATOR_EXPORT))
    expect(doc.artboard).toEqual({ x: 0, y: 0, width: 283.46, height: 226.77 })
    expect(doc.physicalMm).toBeNull()
    const ps = paths(doc.root)
    expect(ps).toHaveLength(3)
    expect(ps[0].style.fill).toBe('#e63329')
    expect(ps[0].style.stroke).toBeNull()
    expect(ps[1].style.fill).toBeNull()
    expect(ps[1].style.stroke).toBe('#1d1d1b')
    expect(ps[1].style.strokeWidth).toBe(2)
    expect(ps[1].style.extra['stroke-miterlimit']).toBe('10')
    expect(ps[2].style.fill).toBe('#000000')
    expect(ps[2].subpaths[0].closed).toBe(true)
    expect(doc.diagnostics).toEqual([])
  })

  it('Illustrator Save As: doctype-free header, .st classes, text reported', () => {
    const doc = flattenSvg(parseSvg(ILLUSTRATOR_SAVE))
    const ps = paths(doc.root)
    expect(ps).toHaveLength(2)
    expect(ps[0].style.fill).toBe('#FF0000')
    expect(ps[0].subpaths[0].segs).toHaveLength(2)
    expect(ps[0].subpaths[0].closed).toBe(true)
    expect(ps[1].style.stroke).toBe('#000000')
    expect(ps[1].style.extra['stroke-dasharray']).toBe('2 1')
    expect(doc.diagnostics.map((d) => d.code)).toEqual(['text'])
  })

  it('Inkscape: millimetre size, transforms, <use>, hidden groups, layer labels', () => {
    const doc = flattenSvg(parseSvg(INKSCAPE))
    expect(doc.physicalMm).toEqual({ width: 100, height: 50 })
    const ps = paths(doc.root)
    expect(ps).toHaveLength(2)
    expect(ps[0].subpaths[0].start).toEqual({ x: 10, y: 5 })
    expect(ps[0].style.stroke).toBe('#0000ff')
    expect(ps[0].style.strokeWidth).toBe(0.5)
    // the reused rectangle: translate(10,5) then x=30
    expect(ps[1].subpaths[0].start).toEqual({ x: 40, y: 5 })
    expect(ps[1].style.fill).toBe('#00ff00')
    const layer = doc.root.children[0] as FlatGroup
    expect(layer.id).toBe('layer1')
    expect(layer.label).toBe('Layer 1')
    const box = contentBox(doc.root)
    expect(box.minX).toBeCloseTo(10, 9)
    expect(box.maxX).toBeCloseTo(45, 9)
  })

  it('reports what it cannot use', () => {
    const doc = flattenSvg(
      parseSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
        <defs><linearGradient id="g"/><clipPath id="c"><rect width="5" height="5"/></clipPath></defs>
        <rect width="10" height="10" fill="url(#g)"/>
        <g clip-path="url(#c)"><rect width="10" height="10"/></g>
        <image href="photo.png" width="5" height="5"/>
        <image href="data:image/png;base64,AAAA" x="1" y="2" width="4" height="3"/>
        <use href="#missing"/>
      </svg>`)
    )
    const codes = doc.diagnostics.map((d) => d.code).sort()
    expect(codes).toEqual(['clip', 'linked-image', 'paint', 'use-missing'])
    const counts = countPaths(doc.root)
    expect(counts.paths).toBe(2)
    expect(counts.images).toBe(1)
  })

  it('rejects files that are not SVG', () => {
    expect(() => parseSvg('<html><body/></html>')).toThrow()
    expect(() => parseSvg('not xml at all <')).toThrow()
  })
})

describe('placing, warping and writing', () => {
  const input: LayoutInput = {
    profilePoints: [
      { z: 0, d: 90 },
      { z: 200, d: 70 }
    ],
    variant: 'logo',
    logo: { width: 80, height: 60, top: 40, mapping: 'level' },
    pattern: PATTERN,
    continuous: { top: 10, bottom: 10, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
    machine: { dRefMode: 'centre', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
  }

  it('fits the artboard into the design rectangle', () => {
    const m = fitMatrix({ x: 10, y: 20, width: 200, height: 100 }, 80, 60, 'contain')
    const a = applyMatrix(m, { x: 10, y: 20 })
    const b = applyMatrix(m, { x: 210, y: 120 })
    // 200 x 100 scaled by 0.4 is 80 x 40, centred vertically in 60
    expect(a).toEqual({ x: 0, y: 10 })
    expect(b.x).toBeCloseTo(80, 9)
    expect(b.y).toBeCloseTo(50, 9)
    const s = fitMatrix({ x: 10, y: 20, width: 200, height: 100 }, 80, 60, 'stretch')
    expect(applyMatrix(s, { x: 210, y: 120 })).toEqual({ x: 80, y: 60 })
  })

  it('places an Illustrator file regardless of its 72 dpi units', () => {
    const doc = flattenSvg(parseSvg(ILLUSTRATOR_EXPORT))
    const placed = placeDocument(doc, 80, 64, 'contain', 'artboard')
    const box = contentBox(placed.root)
    expect(box.minX).toBeGreaterThanOrEqual(0)
    expect(box.maxX).toBeLessThanOrEqual(80)
    expect(box.maxY).toBeLessThanOrEqual(64)
    // stroke widths scale with the artwork
    const ps = paths(placed.root)
    expect(ps[1].style.strokeWidth).toBeCloseTo(2 * Math.min(80 / 283.46, 64 / 226.77), 9)
  })

  it('warps the test pattern and writes a file that reads back the same', () => {
    const layout = computeLayout(input)
    const pattern = testPattern(layout.designW, layout.designH)
    const placed = placeDocument(pattern, layout.designW, layout.designH, 'contain', 'artboard')
    const warped = warpGroup(placed.root, layout)
    expect(warped.segments).toBeGreaterThan(20)
    const box = contentBox(warped.root)
    expect(box.minX).toBeCloseTo(layout.bounds.uMin, 6)
    expect(box.maxX).toBeCloseTo(layout.bounds.uMax, 6)
    expect(box.maxY).toBeCloseTo(layout.bounds.vMax, 6)

    const o = orient(layout.bounds, 'up', false)
    const svg = serializeSvg(warped.root, {
      widthMm: o.width,
      heightMm: o.height,
      toCanvas: o.matrix,
      dpi: 96
    })
    expect(svg).toContain(`width="${+o.width.toFixed(4)}mm"`)
    const again = flattenSvg(parseSvg(svg))
    expect(again.physicalMm?.width).toBeCloseTo(o.width, 3)
    expect(countPaths(again.root).paths).toBe(countPaths(warped.root).paths)
    // user units are 96 per inch
    expect(again.artboard.width).toBeCloseTo((o.width * 96) / 25.4, 3)
    const b2 = extendBox(
      emptyBox(),
      paths(again.root).flatMap((p) => p.subpaths)
    )
    expect(b2.maxX - b2.minX).toBeCloseTo(((box.maxX - box.minX) * 96) / 25.4, 2)
  })

  it('rotates and mirrors for the laser canvas', () => {
    const bounds = { uMin: -40, uMax: 40, vMin: 0, vMax: 60 }
    const left = orient(bounds, 'left', false)
    expect(left.width).toBe(60)
    expect(left.height).toBe(80)
    // the rim edge (v = 0) lands on the left side of the canvas
    expect(applyMatrix(left.matrix, { x: 0, y: 0 }).x).toBeCloseTo(0, 9)
    // the artwork's right side (u = 40) lands at the top
    expect(applyMatrix(left.matrix, { x: 40, y: 30 }).y).toBeCloseTo(0, 9)
    const right = orient(bounds, 'right', false)
    expect(applyMatrix(right.matrix, { x: 0, y: 0 }).x).toBeCloseTo(60, 9)
    expect(applyMatrix(right.matrix, { x: 40, y: 30 }).y).toBeCloseTo(80, 9)
    const mirrored = orient(bounds, 'up', true)
    expect(applyMatrix(mirrored.matrix, { x: 40, y: 0 }).x).toBeCloseTo(0, 9)
    const down = orient(bounds, 'down', false)
    expect(applyMatrix(down.matrix, { x: -40, y: 0 })).toEqual({ x: 80, y: 60 })
  })

  it('cuts a continuous wrap that overhangs its artboard at the seam and the band', () => {
    const layout = computeLayout({ ...input, variant: 'continuous' })
    // artwork a fifth wider and taller than the design rectangle, centred on it
    const W = layout.designW
    const H = layout.designH
    const pattern = testPattern(W * 1.2, H * 1.2)
    const placed = transformGroup(pattern.root, [1, 0, 0, 1, -W * 0.1, -H * 0.1])
    const warped = warpGroup(placed, layout)
    const box = contentBox(warped.root)
    const clip = layout.clip
    expect(clip).not.toBeNull()
    if (!clip) return
    expect(box.minX).toBeCloseTo(clip.uMin, 6)
    expect(box.maxX).toBeCloseTo(clip.uMax, 6)
    expect(box.minY).toBeCloseTo(clip.vMin, 6)
    expect(box.maxY).toBeCloseTo(clip.vMax, 6)
  })

  it('writes a pattern as one file that reads back the same', () => {
    const layout = computeLayout({ ...input, variant: 'pattern', pattern: { ...PATTERN, layout: 'brick', size: 28 } })
    const warped = warpPattern([testMotif(28)], layout, 'artboard')
    const o = orient(layout.bounds, 'left', false)
    const svg = serializeSvg(warped.root, { widthMm: o.width, heightMm: o.height, toCanvas: o.matrix, dpi: 96 })
    // the file is the band long and one turn tall on a rotary that lies along X
    expect(o.width).toBeCloseTo(layout.bounds.vMax, 9)
    expect(o.height).toBeCloseTo(Math.PI * layout.dRef, 9)
    expect(svg).toContain(`width="${+o.width.toFixed(4)}mm"`)
    const names = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    // one named group per copy (a copy cut at the seam is two)
    expect(names.length).toBe(warped.root.children.length)
    expect(names.length).toBe(layout.pattern?.copies.length)
    expect(new Set(names).size).toBe(names.length)
    const again = flattenSvg(parseSvg(svg))
    expect(again.diagnostics).toEqual([])
    expect(countPaths(again.root).paths).toBe(countPaths(warped.root).paths)
    expect(countPaths(again.root).segments).toBe(warped.segments)
    // everything drawn lies on the canvas
    const box = contentBox(again.root)
    expect(box.minX).toBeGreaterThanOrEqual(-1e-6)
    expect(box.minY).toBeGreaterThanOrEqual(-1e-6)
    expect(box.maxX).toBeLessThanOrEqual(again.artboard.width + 1e-3)
    expect(box.maxY).toBeLessThanOrEqual(again.artboard.height + 1e-3)
  })

  it('writes an image made of dots so that it is drawn pixel for pixel', () => {
    const image = { type: 'image' as const, href: 'data:image/png;base64,AAAA', matrix: [20, 0, 0, 10, 5, 5] as [number, number, number, number, number, number], opacity: 1 }
    const write = (crisp: boolean): string => serializeSvg({ type: 'group', children: [crisp ? { ...image, crisp } : image] }, { widthMm: 30, heightMm: 20, toCanvas: [1, 0, 0, 1, 0, 0], dpi: 25.4 })
    expect(write(true)).toContain('style="image-rendering:pixelated"')
    expect(write(false)).not.toContain('image-rendering')
    // the mark does not get in the way of reading the file back
    expect(flattenSvg(parseSvg(write(true))).diagnostics).toEqual([])
  })

  it('writes a drawing out whole, so that it reads back as the drawing it was', () => {
    const doc = flattenSvg(
      parseSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 2.5 120 80" width="60mm" height="40mm">
        <g><rect x="10" y="10" width="60" height="40" fill="#cc0000"/><circle cx="70" cy="50" r="20" fill="#0033cc"/></g>
        <path d="M5 70h100" fill="none" stroke="#000" stroke-width="0.5"/>
        <rect x="20" y="60" width="50" height="0.1"/>
        <image href="data:image/png;base64,AAAA" x="80" y="5" width="20" height="10"/>
      </svg>`)
    )
    const back = flattenSvg(parseSvg(serializeDoc(doc)))
    expect(back.diagnostics).toEqual([])
    expect(back.artboard).toEqual(doc.artboard)
    expect(back.physicalMm).toEqual(doc.physicalMm)
    // to the last decimal that is written: written again, it is the same file
    expect(back.root.children).toHaveLength(doc.root.children.length)
    expect(serializeDoc(back)).toBe(serializeDoc(doc))
    // without a size in millimetres none is made up
    expect(flattenSvg(parseSvg(serializeDoc({ ...doc, physicalMm: null }))).physicalMm).toBeNull()

    // the quick fix of the artwork check is kept this way: read back, there is as little to find as before it was written
    const options = { minLine: 0.2, dpi: 300, scaleAt: () => 1, pixelsOf: () => null }
    expect(preflight(doc.root, options).findings.map((f) => f.kind)).toEqual(['overlap', 'thin', 'stroke'])
    const fixed = fixDrawing(doc.root, IDENTITY, options)
    expect(fixed.done).toEqual({ overlap: 1, thin: 1 })
    const kept = flattenSvg(parseSvg(serializeDoc({ ...doc, root: fixed.root })))
    expect(kept.diagnostics).toEqual([])
    expect(preflight(kept.root, options)).toEqual(preflight(fixed.root, options))
    expect(preflight(kept.root, options).findings.map((f) => f.kind)).toEqual(['stroke'])
    expect(fixDrawing(kept.root, IDENTITY, options).done).toEqual({})
  })

  it('builds a design template with guides', () => {
    const logo = designTemplate(computeLayout(input))
    expect(logo.artboard.width).toBe(80)
    const ids = (g: FlatGroup): string[] => paths(g).map((p) => p.id ?? '')
    expect(ids(logo.root)).toContain('bounds-rect')
    expect(ids(logo.root)).not.toContain('quarter-turns')
    // the quarter turns only mean something when the artwork spans the whole tumbler
    const wrap = designTemplate(computeLayout({ ...input, variant: 'continuous' }))
    expect(ids(wrap.root)).toContain('quarter-turns')
    // a pattern is drawn one shape at a time: a square the size of one shape
    const shape = designTemplate(computeLayout({ ...input, variant: 'pattern' }))
    expect(shape.artboard).toEqual({ x: 0, y: 0, width: PATTERN.size, height: PATTERN.size })
    expect(ids(shape.root)).not.toContain('quarter-turns')
  })
})
