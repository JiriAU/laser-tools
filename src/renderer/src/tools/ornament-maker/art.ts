import { readDrawing } from '../../app/drawing'
import type { SourceFile } from '../../app/toolProject'
import { regionArea, regionOfArtwork } from '../../core/shape/region'
import type { FlatDoc } from '../../core/svg/types'

/** Reads artwork for an ornament, which has to be a filled shape. Throws, in words for the user, when it is not. */
export function readOrnamentArt(file: SourceFile): FlatDoc {
  let doc: FlatDoc | null = null
  try {
    doc = readDrawing(file)
  } catch {
    // said below, in this tool's own words
  }
  if (!doc || regionArea(regionOfArtwork(doc.root)) <= 0) throw new Error('Nothing filled is drawn in that file. Text has to be converted to outlines first.')
  return doc
}
