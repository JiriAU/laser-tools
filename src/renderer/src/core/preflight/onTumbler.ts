import { type LayoutInput, computeLayout } from '../geometry/layout'
import { type PatternShape, shapeSize } from '../geometry/pattern'
import { surfaceScale } from '../geometry/surfaceScale'
import { type FitBox, type FitMode, collectImages, placeDocument } from '../svg/document'
import { shapeStrip } from '../svg/patternWarp'
import type { FlatDoc, FlatImage } from '../svg/types'
import { type Preflight, preflight } from './preflight'

export interface PixelSize {
  width: number
  height: number
}

/**
 * The artwork check for artwork on a tumbler, asked for with plain data only, so that it can be
 * worked out away from the window (see background/jobs.ts): the check of a large drawing takes
 * seconds, and the window must not wait for it each time a setting changes.
 */
export interface TumblerCheck {
  /** the drawings as they were opened: one for a logo or a wrap right round, every shape of a pattern */
  docs: FlatDoc[]
  /** the tumbler and the design on it */
  tumbler: LayoutInput
  /** how one drawing is fitted to the design; the shapes of a pattern always keep their proportions */
  fit: FitMode
  /** which rectangle of a drawing is fitted */
  box: FitBox
  /** the narrowest line the laser can draw, in millimetres */
  minLine: number
  /** pixels per inch the file is made at */
  dpi: number
  /** the pixels of the pictures in each drawing, in the order they are drawn; null where they are not known */
  pixels: (PixelSize | null)[][]
}

const PLAIN_SHAPE: PatternShape = { aspect: 1, scale: 1 }

/** The pixels of every picture in the drawings, as a list that goes with them. */
export function picturePixels(docs: FlatDoc[], pixelsOf: (href: string) => PixelSize | null | undefined): (PixelSize | null)[][] {
  return docs.map((doc) =>
    collectImages(doc.root).map((image) => {
      const px = pixelsOf(image.href)
      return px ? { width: px.width, height: px.height } : null
    })
  )
}

/** What in the artwork will not engrave the way it looks, at the size it has on this tumbler. */
export function checkOnTumbler(check: TumblerCheck): Preflight {
  const layout = computeLayout(check.tumbler)
  const known = new Map<string, PixelSize>()
  check.docs.forEach((doc, d) =>
    collectImages(doc.root).forEach((image, i) => {
      const px = check.pixels[d]?.[i]
      if (px) known.set(image.href, px)
    })
  )
  const pixelsOf = (image: FlatImage): PixelSize | null => known.get(image.href) ?? null
  const { minLine, dpi } = check

  if (layout.pattern) {
    // the shapes side by side, as the flat preview shows them
    const given = check.tumbler.pattern
    const shapes = given.shapes.length > 0 ? given.shapes : [PLAIN_SHAPE]
    const strip = shapeStrip(
      check.docs,
      shapes.map((shape) => shapeSize(shape, given.size)),
      check.box
    )
    // every copy is true to its shape; the smallest copy says how small the shapes get
    let smallest = 1
    for (const copy of layout.pattern.copies) {
      const drawn = shapeSize(given.shapes[copy.shape] ?? PLAIN_SHAPE, given.size)
      if (drawn.w > 0) smallest = Math.min(smallest, copy.width / drawn.w)
    }
    return preflight(strip.root, { minLine, dpi, scaleAt: () => smallest, pixelsOf })
  }

  const doc = check.docs[0]
  if (!doc) return { findings: [], partial: false }
  const placed = placeDocument(doc, layout.designW, layout.designH, check.fit, check.box)
  return preflight(placed.root, {
    minLine,
    dpi,
    scaleAt: (x, y) => surfaceScale(layout.map, layout.profile, x, y),
    pixelsOf,
    // a wrap right round meets itself at the seam: what the seam cuts is whole on the tumbler
    wrapWidth: layout.variant === 'continuous' ? layout.designW : undefined
  })
}
