/** Opening the picture of a puzzle: a photo or a drawing from a file, or the sample the tool comes with. */

import { readDrawing } from '../../app/drawing'
import type { SourceFile } from '../../app/toolProject'
import { readPicture } from '../../ui/photo'
import { samplePicture } from './sample'
import type { PuzzlePicture } from './store'

/** Reads a picture file. Throws, in words for the user, when it cannot be used. */
export async function readPuzzlePicture(file: SourceFile): Promise<PuzzlePicture> {
  const name = file.name.replace(/\.[^.]+$/, '')
  if (/\.svg$/i.test(file.name)) return { kind: 'drawing', name, doc: readDrawing(file), source: file }
  return { kind: 'photo', name, bitmap: await readPicture(file.bytes), source: file }
}

export async function samplePuzzlePicture(): Promise<PuzzlePicture> {
  return { kind: 'photo', name: 'sample picture', bitmap: await samplePicture(), source: 'sample' }
}
