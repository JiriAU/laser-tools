import { type SourceFile, textOf } from '../../app/toolProject'
import { partsOfArtwork } from '../../core/nest/nest'
import { placeArtwork } from '../../core/shape/cutOutline'
import { flattenSvg } from '../../core/svg/flatten'
import { parseSvg } from '../../core/svg/parse'
import { sampleParts } from './sample'
import type { LoadedPart } from './store'

type FoundPart = Omit<LoadedPart, 'id' | 'count'>

/** The parts drawn in an SVG file, in the order they are found in; none when nothing in it is to be cut. */
export function readParts(file: SourceFile, separate: boolean): FoundPart[] {
  const placed = placeArtwork(flattenSvg(parseSvg(textOf(file))), null)
  const parts = placed ? partsOfArtwork(file.name.replace(/\.svg$/i, ''), placed.group, separate) : []
  return parts.map((part, index) => ({ ...part, from: { file, separate, index } }))
}

/** The parts the tool comes with, to try it. */
export function readSampleParts(): FoundPart[] {
  return sampleParts().map((part, index) => ({ ...part, from: { file: 'sample', index } }))
}
