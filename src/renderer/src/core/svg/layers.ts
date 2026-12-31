/**
 * A drawing as the layers it is painted in, for a picture that is put together layer by layer.
 *
 * A picture of the laser file has to hold the photos in it pixel for pixel: they are made on the
 * picture's own grid of pixels, and as dots they are only black and white. So the paths around
 * them are drawn by themselves, and every image is put in between where it belongs.
 */

import type { Matrix } from './transform'
import type { FlatGroup, FlatImage, FlatNode, FlatPath } from './types'

export type PaintLayer = { kind: 'paths'; group: FlatGroup } | { kind: 'image'; image: FlatImage }

/**
 * The drawing from bottom to top: runs of paths, with every image between them on its own.
 * Painting the layers one over the other gives the same picture as painting the drawing,
 * since a group changes nothing about how what is inside it is painted.
 */
export function paintLayers(root: FlatGroup): PaintLayer[] {
  const layers: PaintLayer[] = []
  let run: FlatPath[] = []
  const flush = (): void => {
    if (run.length > 0) layers.push({ kind: 'paths', group: { type: 'group', children: run } })
    run = []
  }
  const visit = (n: FlatNode): void => {
    if (n.type === 'group') n.children.forEach(visit)
    else if (n.type === 'path') run.push(n)
    else {
      flush()
      layers.push({ kind: 'image', image: n })
    }
  }
  visit(root)
  flush()
  return layers
}

/** How far from a whole pixel still counts as on it: the sums that place an image are exact to far less. */
const ON_GRID = 1e-6

/**
 * The pixel an image's top left corner is on, when the image lies on a grid of pixels exactly:
 * upright, one of its own pixels to each pixel of the grid, its corner on a corner of one.
 * `onCanvas` is the image's matrix in the millimetres of the canvas, `perMm` the pixels of the
 * grid to a millimetre, and `width` and `height` the image's own size in pixels. Null when the
 * image is turned, of another resolution or between pixels: it then has to be drawn stretched.
 */
export function pixelPlace(onCanvas: Matrix, perMm: number, width: number, height: number): { x: number; y: number } | null {
  const [a, b, c, d, e, f] = onCanvas.map((v) => v * perMm)
  if (Math.abs(b) > ON_GRID || Math.abs(c) > ON_GRID) return null
  if (Math.abs(a - width) > ON_GRID || Math.abs(d - height) > ON_GRID) return null
  const x = Math.round(e)
  const y = Math.round(f)
  if (Math.abs(e - x) > ON_GRID || Math.abs(f - y) > ON_GRID) return null
  return { x, y }
}
