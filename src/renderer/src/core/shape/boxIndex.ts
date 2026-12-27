/**
 * Boxes sorted into the cells of a grid, to find those near a place without
 * looking at every one of them. Artwork of many thousands of small shapes is
 * slow without it wherever each shape has to be held against the others.
 */

import type { Rect } from '../svg/types'

/** A box covering more cells than this is kept apart and offered every time. */
const WIDE = 256

/** Whether two boxes meet, touching included. */
export function boxesMeet(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
}

/** A box made larger by a margin on every side. */
export function paddedBox(box: Rect, pad: number): Rect {
  return { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad }
}

/** The box round a run of points; null for none. */
export function boxOfPoints(points: { x: number; y: number }[]): Rect | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return minX <= maxX ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null
}

/** A cell size that suits boxes: about twice the size of the one in the middle of them. */
export function cellFor(boxes: Rect[], least = 0.01): number {
  if (boxes.length === 0) return 1
  const sizes = boxes.map((b) => Math.max(b.width, b.height)).sort((a, b) => a - b)
  return Math.max(least, 2 * sizes[sizes.length >> 1])
}

export class BoxIndex {
  private readonly cells = new Map<number, number[]>()
  private readonly wide: number[] = []
  private readonly boxes = new Map<number, Rect>()

  /** `cell` is the size of a cell; boxes of about that size are found fastest. */
  constructor(private readonly cell: number) {}

  private span(box: Rect): [number, number, number, number] {
    return [Math.floor(box.x / this.cell), Math.floor(box.y / this.cell), Math.floor((box.x + box.width) / this.cell), Math.floor((box.y + box.height) / this.cell)]
  }

  /** Two cells may share a key: a box found for the wrong cell is told apart when it is tested. */
  private static key(ix: number, iy: number): number {
    return ((ix * 73856093) ^ (iy * 19349663)) | 0
  }

  add(id: number, box: Rect): void {
    this.boxes.set(id, box)
    const [x0, y0, x1, y1] = this.span(box)
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > WIDE) {
      this.wide.push(id)
      return
    }
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        const key = BoxIndex.key(ix, iy)
        const list = this.cells.get(key)
        if (list) list.push(id)
        else this.cells.set(key, [id])
      }
    }
  }

  /** The ids of the boxes that meet a box, each once, in no particular order. */
  meeting(box: Rect): number[] {
    const out: number[] = []
    const seen = new Set<number>()
    const take = (id: number): void => {
      if (seen.has(id)) return
      seen.add(id)
      const other = this.boxes.get(id)
      if (other && boxesMeet(other, box)) out.push(id)
    }
    for (const id of this.wide) take(id)
    const [x0, y0, x1, y1] = this.span(box)
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > Math.max(WIDE, this.cells.size)) {
      // a box over most of the grid: every box is looked at once, which is no more than walking the cells
      for (const id of this.boxes.keys()) take(id)
      return out
    }
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        const list = this.cells.get(BoxIndex.key(ix, iy))
        if (list) for (const id of list) take(id)
      }
    }
    return out
  }

  /** Whether any box meets a box. */
  meets(box: Rect): boolean {
    return this.meeting(box).length > 0
  }
}
