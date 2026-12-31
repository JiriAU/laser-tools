import { describe, expect, it } from 'vitest'
import { type LayoutInput, computeLayout } from '../src/renderer/src/core/geometry'
import { contentBox } from '../src/renderer/src/core/svg/flatten'
import { copyOutlines, flatPattern, warpPattern } from '../src/renderer/src/core/svg/patternWarp'
import { testMotif } from '../src/renderer/src/core/svg/template'
import { buildTextureSvg, textureFrame } from '../src/renderer/src/tools/tapered-tumbler/preview/tumblerGeometry'
import { PATTERN } from './patternInput'

function input(arc: number): LayoutInput {
  return {
    profilePoints: [
      { z: 0, d: 90 },
      { z: 200, d: 70 }
    ],
    variant: 'pattern',
    logo: { width: 80, height: 60, top: 40, mapping: 'level' },
    pattern: { ...PATTERN, arc, columns: 4, rows: 3 },
    continuous: { top: 10, bottom: 10, mapping: 'conformal', trueAt: 1, seamAdjust: 0 },
    machine: { dRefMode: 'large', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 }
  }
}

describe('3D preview of a pattern on part of the tumbler', () => {
  const part = computeLayout(input(180))
  const whole = computeLayout(input(360))

  it('still wraps a whole turn of the machine canvas round the tumbler', () => {
    // The texture is the canvas, not the file: a narrower file must not be stretched round.
    expect(textureFrame(part)).toEqual(textureFrame(whole))
    expect(textureFrame(part).turn).toBeCloseTo(Math.PI * part.dRef, 12)
    expect(part.bounds.uMax - part.bounds.uMin).toBeCloseTo(textureFrame(part).turn / 2, 9)
  })

  it('draws the output in the middle of that canvas, which is the front', () => {
    const frame = textureFrame(part)
    const out = warpPattern([testMotif(20)], part, 'artboard')
    const box = contentBox(out.root)
    expect(box.minX).toBeGreaterThan(-frame.turn / 4)
    expect(box.maxX).toBeLessThan(frame.turn / 4)
    expect(box.minX).toBeCloseTo(-box.maxX, 6)
    const svg = buildTextureSvg(out.root, frame, '#fff', false)
    expect(svg).toContain(`width="${frame.turn}"`)
    // without correction the copies sit at the same places
    const flat = contentBox(flatPattern([testMotif(20)], part, 'artboard'))
    expect(flat.minX).toBeGreaterThan(-frame.turn / 4)
    expect(flat.maxX).toBeLessThan(frame.turn / 4)
  })

  it('cuts no copy and no frame at the ends of the covered part', () => {
    const out = warpPattern([testMotif(20)], part, 'artboard')
    expect(part.pattern?.copies.length).toBe(12)
    expect(out.root.children.length).toBe(12)
    const names = out.root.children.map((c) => c.id ?? '')
    expect(names.some((n) => n.endsWith('-b'))).toBe(false)
    // every frame is still one closed outline
    const outlines = copyOutlines(part)
    expect(outlines.length).toBe(12)
    expect(outlines.every((o) => o.closed)).toBe(true)
  })
})
