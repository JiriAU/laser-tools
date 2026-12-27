import { type SourceFile, textOf } from '../../app/toolProject'
import { ownMotif } from '../../core/genart/mandala'
import { type Region, regionOfArtwork } from '../../core/shape/region'
import { flattenSvg } from '../../core/svg/flatten'
import { parseSvg } from '../../core/svg/parse'

/** Reads a motif for mandalas from an SVG file. Throws, in words for the user, when nothing in it is drawn. */
export function readMotif(file: SourceFile): Region {
  const doc = flattenSvg(parseSvg(textOf(file)))
  const shape = ownMotif(regionOfArtwork(doc.root))
  if (shape.length === 0) throw new Error('Nothing is drawn in that file. Text has to be converted to outlines first.')
  return shape
}
