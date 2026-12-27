import { afterEach, describe, expect, it } from 'vitest'
import { type Channel, keep, runJob, useChannelForTests } from '../src/renderer/src/background/client'
import type { WorkerRequest, WorkerResponse } from '../src/renderer/src/background/protocol'
import { server } from '../src/renderer/src/background/serve'
import { type LayoutInput, computeLayout, surfaceScale } from '../src/renderer/src/core/geometry'
import { shapeSize } from '../src/renderer/src/core/geometry/pattern'
import { type TumblerCheck, checkOnTumbler, fixOnTumbler, fixTotal, picturePixels } from '../src/renderer/src/core/preflight/onTumbler'
import { type Finding, type FindingKind, type Preflight, preflight } from '../src/renderer/src/core/preflight/preflight'
import { placeDocument } from '../src/renderer/src/core/svg/document'
import { shapeStrip } from '../src/renderer/src/core/svg/patternWarp'
import { ellipsePath, rectPath } from '../src/renderer/src/core/svg/shapes'
import type { FlatDoc, FlatImage, FlatNode, FlatPath } from '../src/renderer/src/core/svg/types'
import { PATTERN } from './patternInput'

const filled = (subpaths: FlatPath['subpaths']): FlatPath => ({
  type: 'path',
  subpaths,
  style: { fill: '#000000', stroke: null, strokeWidth: 0, fillRule: 'nonzero', opacity: 1, extra: {} }
})
const picture = (href: string, x: number, y: number, w: number, h: number): FlatImage => ({ type: 'image', href, matrix: [w, 0, 0, h, x, y], opacity: 1 })
const drawing = (width: number, height: number, children: FlatNode[]): FlatDoc => ({
  artboard: { x: 0, y: 0, width, height },
  physicalMm: null,
  root: { type: 'group', children },
  diagnostics: []
})

// a tapered tumbler: 89 mm at the rim, 70 mm at the base
const tumbler: LayoutInput = {
  profilePoints: [
    { z: 0, d: 89 },
    { z: 170, d: 70 }
  ],
  variant: 'continuous',
  logo: { width: 60, height: 40, top: 30, mapping: 'level' },
  pattern: { ...PATTERN, size: 14 },
  // the artwork is as drawn at the rim and smaller toward the base
  continuous: { top: 10, bottom: 12, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
  machine: { dRefMode: 'centre', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
}

// level rules of the same width from top to bottom, a disc that the seam cuts, and two pictures
const wrap = drawing(250, 140, [
  ...Array.from({ length: 12 }, (_, i) => filled(rectPath(40, 6 + i * 11, 120, 0.1))),
  filled(ellipsePath(0, 70, 8, 8)),
  filled(ellipsePath(250, 70, 8, 8)),
  picture('data:fine', 180, 10, 40, 40),
  picture('data:coarse', 180, 80, 40, 40)
])
const pixels: Record<string, { width: number; height: number }> = { 'data:fine': { width: 1200, height: 1200 }, 'data:coarse': { width: 60, height: 60 } }
const check = (over: Partial<TumblerCheck> = {}): TumblerCheck => ({
  docs: [wrap],
  tumbler,
  fit: 'stretch',
  box: 'artboard',
  minLine: 0.1,
  dpi: 300,
  pixels: picturePixels([wrap], (href) => pixels[href]),
  ...over
})
const the = (found: Preflight, kind: FindingKind): Finding | undefined => found.findings.find((f) => f.kind === kind)

/** A worker that answers in this thread, and remembers what it was sent. */
function fakeWorker(): { sent: WorkerRequest[]; make: () => Channel } {
  const sent: WorkerRequest[] = []
  const make = (): Channel => {
    const serve = server()
    const channel: Channel = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(msg) {
        const copy = structuredClone(msg)
        sent.push(copy)
        void serve(copy).then((answer: WorkerResponse | null) => answer && channel.onmessage?.({ data: structuredClone(answer) } as MessageEvent<WorkerResponse>))
      }
    }
    return channel
  }
  return { sent, make }
}

afterEach(() => useChannelForTests(() => fakeWorker().make()))

describe('the artwork check for a tumbler, from plain data', () => {
  it('lists the pixels of the pictures in the order they are drawn', () => {
    expect(picturePixels([wrap, drawing(10, 10, [])], (href) => (href === 'data:fine' ? pixels[href] : null))).toEqual([[{ width: 1200, height: 1200 }, null], []])
  })

  it('finds in a wrap right round what the window found by itself', () => {
    const layout = computeLayout(tumbler)
    const placed = placeDocument(wrap, layout.designW, layout.designH, 'stretch', 'artboard').root
    const plain = preflight(placed, {
      minLine: 0.1,
      dpi: 300,
      scaleAt: (x, y) => surfaceScale(layout.map, layout.profile, x, y),
      pixelsOf: (image) => pixels[image.href] ?? null,
      wrapWidth: layout.designW
    })
    const found = checkOnTumbler(check())
    expect(found).toEqual(plain)

    // the rules are thick enough where the tumbler is wide and too thin toward its base
    const thin = the(found, 'thin')
    expect(thin?.count).toBeGreaterThan(0)
    expect(thin?.count).toBeLessThan(12)
    expect(thin?.scale).toBeLessThan(1)
    // the disc cut by the seam is whole on the tumbler, and only the picture of few pixels is reported
    expect(thin?.marks.every((ring) => ring.every((p) => p.x > 20 && p.x < layout.designW - 20))).toBe(true)
    expect(the(found, 'image')?.count).toBe(1)
  })

  it('judges a logo at the size it is drawn', () => {
    const logo: LayoutInput = { ...tumbler, variant: 'logo' }
    const layout = computeLayout(logo)
    const placed = placeDocument(wrap, layout.designW, layout.designH, 'contain', 'content').root
    const plain = preflight(placed, { minLine: 0.1, dpi: 300, scaleAt: (x, y) => surfaceScale(layout.map, layout.profile, x, y), pixelsOf: (image) => pixels[image.href] ?? null })
    expect(checkOnTumbler(check({ tumbler: logo, fit: 'contain', box: 'content' }))).toEqual(plain)
    // nothing to check is nothing found
    expect(checkOnTumbler(check({ tumbler: logo, docs: [], pixels: [] }))).toEqual({ findings: [], partial: false })
  })

  it('judges the shapes of a pattern at the size of its smallest copy', () => {
    const shapes = [drawing(20, 20, [filled(ellipsePath(10, 6, 5, 5)), filled(rectPath(2, 16, 16, 0.15))]), drawing(30, 20, [filled(rectPath(2, 2, 26, 16))])]
    const input: LayoutInput = {
      ...tumbler,
      variant: 'pattern',
      pattern: { ...PATTERN, size: 14, shrink: true, shapes: [{ aspect: 1, scale: 1 }, { aspect: 1.5, scale: 0.5 }] }
    }
    const layout = computeLayout(input)
    const strip = shapeStrip(shapes, input.pattern.shapes.map((shape) => shapeSize(shape, input.pattern.size)), 'artboard').root
    let smallest = 1
    for (const copy of layout.pattern!.copies) smallest = Math.min(smallest, copy.width / shapeSize(input.pattern.shapes[copy.shape], input.pattern.size).w)
    const plain = preflight(strip, { minLine: 0.1, dpi: 300, scaleAt: () => smallest, pixelsOf: () => null })
    const found = checkOnTumbler(check({ docs: shapes, tumbler: input, fit: 'contain', box: 'artboard', pixels: [[], []] }))
    expect(found).toEqual(plain)
    expect(smallest).toBeLessThan(1)
    expect(the(found, 'thin')?.scale).toBeCloseTo(smallest, 6)
  })

  it('is worked out in the background, with the drawings sent once', async () => {
    const worker = fakeWorker()
    useChannelForTests(worker.make)
    const docs = [wrap]
    const job = { ...check(), docs: keep(docs) }
    expect(await runJob('artworkCheck', job)).toEqual(checkOnTumbler(check()))
    // a setting changes: the drawings are not sent again
    const finer = await runJob('artworkCheck', { ...job, minLine: 0.05 })
    expect(finer).toEqual(checkOnTumbler(check({ minLine: 0.05 })))
    expect(the(finer, 'thin')).toBeUndefined()
    expect(worker.sent.filter((m) => m.type === 'keep')).toHaveLength(1)
  })
})

describe('the quick fix for a tumbler, from plain data', () => {
  /** the drawings of a check with those that were repaired in place of the ones they were made from */
  const after = (asked: TumblerCheck): TumblerCheck => {
    const fixed = fixOnTumbler(asked)
    return { ...asked, docs: asked.docs.map((doc, i) => fixed[i]?.doc ?? doc) }
  }

  it('widens what is too thin where the tumbler is narrow, and leaves the rest of the wrap as drawn', () => {
    const asked = check()
    const thin = the(checkOnTumbler(asked), 'thin')?.count ?? 0
    const [fixed] = fixOnTumbler(asked)
    expect(fixed?.done).toEqual({ thin })
    expect(fixed?.doc.artboard).toBe(wrap.artboard)
    // the rules that were wide enough, the disc at the seam and the pictures are the very ones that were drawn
    const same = fixed!.doc.root.children.filter((n, i) => n === wrap.root.children[i]).length
    expect(same).toBe(wrap.root.children.length - thin)
    // what is left is what cannot be repaired: the picture of too few pixels
    const found = checkOnTumbler(after(asked))
    expect(found.findings.map((f) => f.kind)).toEqual(['image'])
    // and a second press finds nothing to do
    expect(fixOnTumbler(after(asked))).toEqual([null])
  })

  it('repairs nothing where nothing is wrong at this size', () => {
    // a laser with a finer line engraves every one of the rules
    const logo: LayoutInput = { ...tumbler, variant: 'logo', logo: { ...tumbler.logo, width: 240, height: 140 } }
    const asked = check({ tumbler: logo, fit: 'contain', box: 'artboard', minLine: 0.05, docs: [drawing(250, 140, wrap.root.children.slice(0, 12))], pixels: [[]] })
    expect(checkOnTumbler(asked).findings).toEqual([])
    expect(fixOnTumbler(asked)).toEqual([null])
    expect(fixTotal(fixOnTumbler(asked))).toEqual({})
  })

  it('repairs every shape of a pattern at the size of its smallest copy', () => {
    const shapes = [drawing(20, 20, [filled(ellipsePath(10, 6, 5, 5)), filled(rectPath(2, 16, 16, 0.15))]), drawing(30, 20, [filled(rectPath(2, 2, 26, 16)), filled(rectPath(10, 10, 18, 9))])]
    const input: LayoutInput = {
      ...tumbler,
      variant: 'pattern',
      pattern: { ...PATTERN, size: 14, shrink: true, shapes: [{ aspect: 1, scale: 1 }, { aspect: 1.5, scale: 0.5 }] }
    }
    const asked = check({ docs: shapes, tumbler: input, fit: 'contain', box: 'artboard', pixels: [[], []] })
    expect(checkOnTumbler(asked).findings.map((f) => f.kind)).toEqual(['overlap', 'thin'])
    const fixed = fixOnTumbler(asked)
    expect(fixed.map((f) => f?.done)).toEqual([{ thin: 1 }, { overlap: 1 }])
    expect(fixTotal(fixed)).toEqual({ overlap: 1, thin: 1 })
    // the disc of the first shape was not touched
    expect(fixed[0]?.doc.root.children[0]).toBe(shapes[0].root.children[0])
    expect(checkOnTumbler(after(asked)).findings).toEqual([])
  })

  it('is worked out in the background, and what comes back is a drawing like any other', async () => {
    const worker = fakeWorker()
    useChannelForTests(worker.make)
    const asked = check()
    const fixed = await runJob('artworkFix', { ...asked, docs: keep(asked.docs) })
    expect(fixed).toEqual(fixOnTumbler(asked))
    expect(checkOnTumbler({ ...asked, docs: [fixed[0]!.doc] }).findings.map((f) => f.kind)).toEqual(['image'])
  })
})
