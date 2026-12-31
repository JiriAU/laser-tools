/** Building and saving the files the tool produces. */

import { boxIsEmpty } from '../../core/bezier/cubic'
import { type Layout, type LayoutInput, computeLayout } from '../../core/geometry/layout'
import { type SizeScale, sizeFileName, sizeFor } from '../../core/geometry/sizeSet'
import type { PendingImage } from '../../core/svg/patternWarp'
import { setPngDpi } from '../../core/raster/png'
import { replaceImages, warpGroup } from '../../core/svg/document'
import { contentBox } from '../../core/svg/flatten'
import { paintLayers, pixelPlace } from '../../core/svg/layers'
import { type Orientation, orient, serializeSvg } from '../../core/svg/serialize'
import { type SeamBand, designTemplate, envelopeFrameGroup } from '../../core/svg/template'
import { IDENTITY, multiply } from '../../core/svg/transform'
import type { FlatGroup, FlatImage } from '../../core/svg/types'
import { MM_PER_INCH } from '../../core/svg/units'
import { fileNames, placeName } from '../../core/text/names'
import { platform } from '../../platform'
import { nameStyle } from './names'
import type { Pipeline } from './pipeline'
import { type ImageDots, warpImage } from './rasterClient'
import type { TumblerPreset } from './presets'
import { type Settings, toLayoutInput } from './store'

/** xTool Studio and XCS read SVG user units as 96 per inch. */
const LASER_DPI = 96

const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const PNG_FILTER = [{ name: 'PNG image', extensions: ['png'] }]

/** The name the job's files start with: the artwork's, or the name in the preview with names in bulk. */
export function baseName(p: Pipeline): string {
  // with names in bulk the file is the one for the name in the preview
  if (p.names.placed) return fileNames(p.names.rows)[p.names.shown]
  const pattern = p.layout?.variant === 'pattern'
  const name = p.artwork?.name ?? (pattern ? 'test-shape' : 'test-grid')
  const base = name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '_') || 'artwork'
  return pattern ? `${base}-pattern` : base
}

function mm(v: number): string {
  return String(+v.toFixed(2))
}

function describe(layout: Layout, o: Orientation): string {
  const tilt = ((layout.tilt * 180) / Math.PI).toFixed(2)
  // a pattern's file is as wide as the part of the turn it covers
  const covered = Math.round(((layout.bounds.uMax - layout.bounds.uMin) / (Math.PI * layout.dRef)) * 360)
  const what = layout.pattern
    ? `pattern of ${layout.pattern.count} shapes${covered < 360 ? ` over ${covered} deg of the tumbler` : ''}`
    : layout.variant
  return (
    `Laser Tools - tapered tumbler, ${what}, ${layout.mapping} mapping. ` +
    `Size ${mm(o.width)} x ${mm(o.height)} mm. ` +
    `Rotary diameter ${mm(layout.dRef)} mm (perimeter ${mm(Math.PI * layout.dRef)} mm). Tilt ${tilt} deg.`
  )
}

export interface BuiltOutput {
  svg: string
  widthMm: number
  heightMm: number
}

/** The dots that photos are saved as, or null when their greys are kept. */
function dotsOf(s: Settings): ImageDots | null {
  const { kind, spacing, angle } = s.imageDots
  return kind === 'none' ? null : { kind, spacing, angle }
}

/**
 * Warped paths with their images warped at the export resolution. Images that are
 * to be engraved as dots are turned into dots here, after the warp, on the pixels of the file.
 */
async function withImages(vectors: FlatGroup, p: Pipeline, s: Settings, o: Orientation): Promise<FlatGroup> {
  if (!p.layout || !p.input) throw new Error('There is nothing to export yet.')
  return imagesFor(vectors, p.pending, p.input, p.layout, s, o)
}

async function imagesFor(vectors: FlatGroup, pending: PendingImage[], input: LayoutInput, layout: Layout, s: Settings, o: Orientation): Promise<FlatGroup> {
  const done = new Map<FlatImage, FlatImage | null>()
  for (const image of pending) {
    done.set(image.node, await warpImage(image, input, layout.clip, o, s.output.pngDpi, 2, dotsOf(s)))
  }
  return replaceImages(vectors, (img) => done.get(img) ?? null)
}

/** What the laser file is made of: warped paths plus images warped at the export resolution, and how they are turned for the canvas. */
async function buildDrawing(p: Pipeline, s: Settings): Promise<{ root: FlatGroup; o: Orientation }> {
  if (!p.layout || !p.input || !p.warpedVectors) throw new Error('There is nothing to export yet.')
  const o = orient(p.layout.bounds, s.output.rim, s.output.mirror)
  return { root: await withImages(p.warpedVectors, p, s, o), o }
}

/** The laser file as an SVG. */
export async function buildOutput(p: Pipeline, s: Settings): Promise<BuiltOutput> {
  if (!p.layout) throw new Error('There is nothing to export yet.')
  const { root, o } = await buildDrawing(p, s)
  const svg = serializeSvg(root, {
    widthMm: o.width,
    heightMm: o.height,
    toCanvas: o.matrix,
    dpi: LASER_DPI,
    title: baseName(p),
    comment: describe(p.layout, o)
  })
  return { svg, widthMm: o.width, heightMm: o.height }
}

/**
 * Names in bulk: one laser file per name into a folder the user chooses, each
 * named after its name. Every file has the same size and settings; only the
 * name differs. Resolves to what was saved, or null when no folder was chosen.
 */
export async function exportNames(p: Pipeline, s: Settings, onProgress: (done: number, total: number) => void): Promise<string | null> {
  const { layout } = p
  const { rows, font } = p.names
  if (!layout || !p.fixedWarped || !font || rows.length === 0) throw new Error('There are no names to export yet.')
  const folder = await platform.chooseFolder('Choose a folder for the files')
  if (!folder) return null
  const o = orient(layout.bounds, s.output.rim, s.output.mirror)
  // the artwork behind the names is the same in every file, so it is prepared once
  const fixed = await withImages(p.fixedWarped, p, s, o)
  const style = nameStyle(s.names)
  const design = { width: layout.designW, height: layout.designH }
  const files = fileNames(rows)
  onProgress(0, rows.length)
  for (let i = 0; i < rows.length; i++) {
    const name = warpGroup(placeName(font, rows[i], style, design).group, layout).root
    const svg = serializeSvg(
      { type: 'group', children: [...fixed.children, ...name.children] },
      { widthMm: o.width, heightMm: o.height, toCanvas: o.matrix, dpi: LASER_DPI, title: files[i], comment: describe(layout, o) }
    )
    await platform.writeToFolder(folder.id, `${files[i]}.svg`, svg)
    onProgress(i + 1, rows.length)
    // let the window draw the progress between files
    await new Promise((r) => setTimeout(r, 0))
  }
  return `${rows.length} ${rows.length === 1 ? 'file' : 'files'} in ${folder.name}`
}

/** What a size set saved: a line for the status, and the tumblers that could not be done and why. */
export interface SizeSetResult {
  saved: string
  failed: { tumbler: string; reason: string }[]
  warnings: { tumbler: string; text: string }[]
}

/**
 * Size sets: the job saved once for each chosen tumbler into a folder the user chooses,
 * each file corrected for its own tumbler and named after it. A tumbler the design cannot
 * be laid out on is skipped and reported. Resolves to null when no folder was chosen.
 */
export async function exportSizeSet(
  p: Pipeline,
  s: Settings,
  tumblers: TumblerPreset[],
  scale: SizeScale,
  onProgress: (done: number, total: number) => void
): Promise<SizeSetResult | null> {
  if (!p.layout || !p.input || !p.drawFor) throw new Error('There is nothing to export yet.')
  if (tumblers.length === 0) throw new Error('Choose at least one saved tumbler.')
  const folder = await platform.chooseFolder('Choose a folder for the files')
  if (!folder) return null
  const base = baseName(p)
  const result: SizeSetResult = { saved: '', failed: [], warnings: [] }
  let count = 0
  onProgress(0, tumblers.length)
  for (let i = 0; i < tumblers.length; i++) {
    const tumbler = tumblers[i]
    try {
      const target = toLayoutInput({ ...s, profile: tumbler.profile }, p.input.pattern.shapes)
      const sized = sizeFor(p.input, target, scale)
      const layout = computeLayout(sized.input)
      for (const text of [...sized.warnings, ...layout.warnings]) result.warnings.push({ tumbler: tumbler.name, text })
      const drawn = p.drawFor(layout)
      const o = orient(layout.bounds, s.output.rim, s.output.mirror)
      const root = await imagesFor(drawn.vectors, drawn.pending, sized.input, layout, s, o)
      const title = sizeFileName(base, tumbler.name)
      const svg = serializeSvg(root, {
        widthMm: o.width,
        heightMm: o.height,
        toCanvas: o.matrix,
        dpi: LASER_DPI,
        title,
        comment: `${describe(layout, o)} Tumbler: ${tumbler.name}.`
      })
      await platform.writeToFolder(folder.id, `${title}.svg`, svg)
      count++
    } catch (e) {
      result.failed.push({ tumbler: tumbler.name, reason: e instanceof Error ? e.message : String(e) })
    }
    onProgress(i + 1, tumblers.length)
    await new Promise((r) => setTimeout(r, 0))
  }
  result.saved = `${count} ${count === 1 ? 'file' : 'files'} in ${folder.name}`
  return result
}

export async function exportSvg(p: Pipeline, s: Settings): Promise<string | null> {
  const out = await buildOutput(p, s)
  return platform.saveFile({
    title: 'Save distorted SVG',
    defaultName: `${baseName(p)}-tumbler.svg`,
    filters: SVG_FILTER,
    data: out.svg
  })
}

/** Draw an SVG onto a canvas, `width` by `height` pixels large. */
async function drawSvg(ctx: CanvasRenderingContext2D, svg: string, width: number, height: number): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    ctx.drawImage(img, 0, 0, width, height)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Put an image of the laser file onto the canvas of its picture. The image was made on the
 * picture's grid of pixels, so it is copied there pixel for pixel, with nothing stretched and no
 * edge to soften. Only an image that is not on the grid, as one made coarser because it is very
 * large, is stretched to its place.
 */
async function drawPicture(ctx: CanvasRenderingContext2D, image: FlatImage, o: Orientation, perMm: number): Promise<void> {
  const picture = new Image()
  picture.src = image.href
  await picture.decode()
  const onCanvas = multiply(o.matrix, image.matrix)
  const place = pixelPlace(onCanvas, perMm, picture.naturalWidth, picture.naturalHeight)
  ctx.save()
  ctx.globalAlpha = image.opacity
  if (place) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(picture, place.x, place.y, picture.naturalWidth, picture.naturalHeight)
  } else {
    ctx.imageSmoothingEnabled = !image.crisp
    ctx.setTransform(onCanvas[0] * perMm, onCanvas[1] * perMm, onCanvas[2] * perMm, onCanvas[3] * perMm, onCanvas[4] * perMm, onCanvas[5] * perMm)
    ctx.drawImage(picture, 0, 0, 1, 1)
  }
  ctx.restore()
}

/**
 * Draw the laser file into a bitmap at a given resolution. The drawing is not stretched to the
 * whole number of pixels the bitmap has: images in it were made on this pixel grid, and stay on it.
 *
 * The browser draws the paths. It does not draw the images, though an SVG of the whole file would
 * hold them: an SVG gives an image's place in decimals, a hair off the pixels, and a graphics card
 * then softens the image's outermost row of pixels. Dots there were no longer black or white. So
 * the file is drawn in layers, the paths as SVGs and every image copied in between as it is.
 */
export async function rasterizeDrawing(root: FlatGroup, o: Orientation, dpi: number): Promise<Uint8Array> {
  const perMm = dpi / MM_PER_INCH
  const width = Math.max(1, Math.round(o.width * perMm))
  const height = Math.max(1, Math.round(o.height * perMm))
  if (width * height > 120_000_000) throw new Error('That image would be too large. Choose a lower DPI.')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create the image.')
  for (const layer of paintLayers(root)) {
    if (layer.kind === 'image') await drawPicture(ctx, layer.image, o, perMm)
    else {
      const svg = serializeSvg(layer.group, { widthMm: o.width, heightMm: o.height, toCanvas: o.matrix, dpi: LASER_DPI })
      await drawSvg(ctx, svg, o.width * perMm, o.height * perMm)
    }
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not create the image.')
  return setPngDpi(new Uint8Array(await blob.arrayBuffer()), dpi)
}

export async function exportPng(p: Pipeline, s: Settings): Promise<string | null> {
  const { root, o } = await buildDrawing(p, s)
  const png = await rasterizeDrawing(root, o, s.output.pngDpi)
  return platform.saveFile({
    title: 'Save distorted PNG',
    defaultName: `${baseName(p)}-tumbler-${s.output.pngDpi}dpi.png`,
    filters: PNG_FILTER,
    data: png
  })
}

/** The distorted frame, upright, for use as an envelope in the drawing program. */
export async function exportFrame(p: Pipeline, s: Settings): Promise<string | null> {
  if (!p.layout) return null
  const frame = envelopeFrameGroup(p.layout.map)
  if (!frame) throw new Error('The envelope frame is only available when the graphic sits on one section of the tumbler.')
  const box = contentBox(frame)
  if (boxIsEmpty(box)) return null
  const o = orient({ uMin: box.minX, uMax: box.maxX, vMin: box.minY, vMax: box.maxY }, 'up', false)
  const svg = serializeSvg(frame, {
    widthMm: o.width,
    heightMm: o.height,
    toCanvas: o.matrix,
    dpi: s.output.designDpi,
    title: 'Envelope frame',
    comment:
      `Envelope frame for artwork ${mm(p.layout.designW)} x ${mm(p.layout.designH)} mm. ` +
      `Rotary diameter ${mm(p.layout.dRef)} mm.`
  })
  return platform.saveFile({
    title: 'Save envelope frame',
    defaultName: `envelope-frame-${mm(p.layout.designW)}x${mm(p.layout.designH)}mm.svg`,
    filters: SVG_FILTER,
    data: svg
  })
}

/** A blank file at the artwork size, with guides. */
export async function exportTemplate(p: Pipeline, s: Settings): Promise<string | null> {
  if (!p.layout) return null
  const doc = designTemplate(p.layout)
  const svg = serializeSvg(doc.root, {
    widthMm: p.layout.designW,
    heightMm: p.layout.designH,
    toCanvas: IDENTITY,
    dpi: s.output.designDpi,
    title: 'Design template',
    comment: p.layout.pattern
      ? `Template ${mm(p.layout.designW)} x ${mm(p.layout.designH)} mm for one shape of a pattern on a tapered tumbler.`
      : `Design template ${mm(p.layout.designW)} x ${mm(p.layout.designH)} mm for a tapered tumbler (${p.layout.variant}).`
  })
  return platform.saveFile({
    title: 'Save design template',
    defaultName: `tumbler-${p.layout.pattern ? 'shape-' : ''}template-${mm(p.layout.designW)}x${mm(p.layout.designH)}mm.svg`,
    filters: SVG_FILTER,
    data: svg
  })
}

/** The seam test band: lines a little over one turn with a ruler at the start and a pointer at the end. */
export async function exportSeamBand(band: SeamBand, s: Settings): Promise<string | null> {
  const o = orient(band.bounds, s.output.rim, s.output.mirror)
  const svg = serializeSvg(band.group, {
    widthMm: o.width,
    heightMm: o.height,
    toCanvas: o.matrix,
    dpi: LASER_DPI,
    title: 'Seam test band',
    comment: `Seam test band, ${mm(band.length)} mm long in the rotation direction, ${band.lineV.length} line(s), ruler +/-${band.rulerReach} mm.`
  })
  return platform.saveFile({
    title: 'Save seam test band',
    defaultName: `seam-test-band-${mm(band.length)}mm.svg`,
    filters: SVG_FILTER,
    data: svg
  })
}
