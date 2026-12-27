/** Opening the photo of the item and the artwork in the photo placement tool. */

import type { Source, SourceFile } from '../../app/toolProject'
import { boxIsEmpty } from '../../core/bezier/cubic'
import type { Pt } from '../../core/bezier/cubic'
import { type Picture, sampleMarks, samplePicture } from '../../core/placement'
import { contentBox } from '../../core/svg/flatten'
import { readPicture } from '../../ui/photo'
import { readArtworkFile } from '../tapered-tumbler/artwork'
import type { PlacedArtwork, PlacedPhoto } from './store'

/** A larger photo is made smaller when it is opened: more pixels than this add nothing a lens resolves. */
const MOST_PHOTO_PIXELS = 24_000_000

export function canvasOf(picture: Picture): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = picture.width
  canvas.height = picture.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('The picture could not be drawn.')
  // copy into a fresh array: ImageData needs a plain ArrayBuffer behind it
  const pixels = new Uint8ClampedArray(picture.data.length)
  pixels.set(picture.data)
  ctx.putImageData(new ImageData(pixels, picture.width, picture.height), 0, 0)
  return canvas
}

export function blobOf(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture could not be made.'))), type, quality))
}

/** A photo as the tool keeps it: its pixels to measure in, and a copy to show. */
async function photoOf(name: string, picture: ImageBitmap | Picture, source: Source): Promise<PlacedPhoto> {
  let canvas: HTMLCanvasElement
  let pixels: Picture
  if ('data' in picture) {
    canvas = canvasOf(picture)
    pixels = picture
  } else {
    const k = Math.min(1, Math.sqrt(MOST_PHOTO_PIXELS / (picture.width * picture.height)))
    canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(picture.width * k))
    canvas.height = Math.max(1, Math.round(picture.height * k))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('The photo could not be read.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height)
    picture.close()
    pixels = { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height }
  }
  return { name, picture: pixels, href: URL.createObjectURL(await blobOf(canvas, 'image/jpeg', 0.92)), source }
}

/** Reads a photo of the item. Throws, in words for the user, when the file is not a picture. */
export async function openPlacedPhoto(file: SourceFile): Promise<PlacedPhoto> {
  return photoOf(file.name.replace(/\.[^.]+$/, ''), await readPicture(file.bytes), file)
}

/** The made-up photo of a slate between the laser's marks, and where its marks are. */
export async function samplePlacedPhoto(): Promise<{ photo: PlacedPhoto; marks: Pt[] }> {
  const picture = samplePicture(1600)
  return { photo: await photoOf('sample slate', picture, 'sample'), marks: sampleMarks(picture.width, picture.height) }
}

/** Reads a file of artwork. Throws, in words for the user, when nothing in it is drawn. */
export async function readPlacedArtwork(file: SourceFile): Promise<PlacedArtwork> {
  const loaded = await readArtworkFile(file.name, file.bytes)
  const box = contentBox(loaded.doc.root)
  if (boxIsEmpty(box) || !(box.maxX > box.minX) || !(box.maxY > box.minY)) throw new Error('Nothing is drawn in that file.')
  return { name: file.name.replace(/\.[^.]+$/, ''), doc: loaded.doc, box, source: file }
}
