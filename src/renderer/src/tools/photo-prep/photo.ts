/** Opening a photo in the photo tool: from a file, or the sample it comes with. */

import type { SourceFile } from '../../app/toolProject'
import { readPicture } from '../../ui/photo'
import { samplePhoto } from './sample'
import type { Photo } from './store'

/** Longest side of the copy the photo is cropped on. */
const SHOWN_SIDE = 1400

/** A smaller copy of a photo on white, as a data URL, for the view it is cropped in. */
function shownCopy(bitmap: ImageBitmap): string {
  const k = Math.min(1, SHOWN_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * k))
  canvas.height = Math.max(1, Math.round(bitmap.height * k))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('The photo could not be shown.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.88)
}

/** Reads a photo file. Throws, in words for the user, when it is not a picture. */
export async function openPhoto(file: SourceFile): Promise<Photo> {
  const bitmap = await readPicture(file.bytes)
  return { name: file.name.replace(/\.[^.]+$/, ''), bitmap, shown: shownCopy(bitmap), source: file }
}

export async function openSamplePhoto(): Promise<Photo> {
  const bitmap = await samplePhoto()
  return { name: 'sample photo', bitmap, shown: shownCopy(bitmap), source: 'sample' }
}
