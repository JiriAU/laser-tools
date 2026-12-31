import { describe, expect, it } from 'vitest'
import { paintLayers, pixelPlace } from '../src/renderer/src/core/svg/layers'
import { orient } from '../src/renderer/src/core/svg/serialize'
import { type Matrix, invert, multiply } from '../src/renderer/src/core/svg/transform'
import type { FlatGroup, FlatImage, FlatPath } from '../src/renderer/src/core/svg/types'

const path = (id: string): FlatPath => ({
  type: 'path',
  id,
  subpaths: [],
  style: { fill: '#000', stroke: null, strokeWidth: 0, fillRule: 'nonzero', opacity: 1, extra: {} }
})
const image = (id: string): FlatImage => ({ type: 'image', id, href: 'data:image/png;base64,AA==', matrix: [10, 0, 0, 10, 0, 0], opacity: 1 })

describe('the layers a drawing is painted in', () => {
  it('keeps the order things are painted in, with every image on its own', () => {
    const root: FlatGroup = {
      type: 'group',
      children: [
        path('a'),
        { type: 'group', label: 'artwork', children: [path('b'), image('photo'), path('c')] },
        image('badge'),
        image('seal'),
        { type: 'group', children: [] },
        path('d')
      ]
    }
    const seen = paintLayers(root).map((l) => (l.kind === 'image' ? `image ${l.image.id}` : `paths ${l.group.children.map((c) => c.id).join(' ')}`))
    expect(seen).toEqual(['paths a b', 'image photo', 'paths c', 'image badge', 'image seal', 'paths d'])
  })

  it('makes one layer of a drawing without images, and none of an empty one', () => {
    const layers = paintLayers({ type: 'group', children: [path('a'), { type: 'group', children: [path('b')] }] })
    expect(layers.length).toBe(1)
    expect(layers[0].kind).toBe('paths')
    expect(paintLayers({ type: 'group', children: [{ type: 'group', children: [] }] })).toEqual([])
  })
})

describe('where an image sits on the pixels of a picture', () => {
  const perMm = 10

  it('finds the pixel of an image that was made on the grid, whichever way the file is turned', () => {
    // as the tumbler tool places a warped image: a box of whole pixels on the canvas, given in output space
    const bounds = { uMin: -31.27, uMax: 36.94, vMin: 0, vMax: 60.013 }
    for (const rim of ['up', 'left', 'right', 'down'] as const) {
      for (const mirror of [false, true]) {
        const o = orient(bounds, rim, mirror)
        const onGrid: Matrix = [451 / perMm, 0, 0, 631 / perMm, 0 / perMm, 38 / perMm]
        const inOutput = multiply(invert(o.matrix), onGrid)
        expect(pixelPlace(multiply(o.matrix, inOutput), perMm, 451, 631)).toEqual({ x: 0, y: 38 })
      }
    }
  })

  it('says no to an image that is not on the grid, so that it is stretched to its place instead', () => {
    const on: Matrix = [45.1, 0, 0, 63.1, 2, 3.8]
    expect(pixelPlace(on, perMm, 451, 631)).toEqual({ x: 20, y: 38 })
    // of another resolution: fewer pixels than the place it fills
    expect(pixelPlace(on, perMm, 226, 316)).toBeNull()
    // between two pixels
    expect(pixelPlace([45.1, 0, 0, 63.1, 2.004, 3.8], perMm, 451, 631)).toBeNull()
    expect(pixelPlace([45.1, 0, 0, 63.1, 2, 3.83], perMm, 451, 631)).toBeNull()
    // turned or flipped
    expect(pixelPlace([0, 45.1, -63.1, 0, 2, 3.8], perMm, 451, 631)).toBeNull()
    expect(pixelPlace([-45.1, 0, 0, 63.1, 47.1, 3.8], perMm, 451, 631)).toBeNull()
  })
})
