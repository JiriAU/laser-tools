import { type SourceFile, textOf } from '../../app/toolProject'
import { placeArtwork } from '../../core/shape/cutOutline'
import { regionArea, regionOfArtwork } from '../../core/shape/region'
import { type Box, parseOverpass } from '../../core/streetmap/osm'
import { flattenSvg } from '../../core/svg/flatten'
import { parseSvg } from '../../core/svg/parse'
import type { MapOutline, StreetData } from './store'

/** Reads map data as an Overpass server gives it. Throws, in words for the user, when it is not that. */
export function readStreets(file: SourceFile, box: Box | null, from: string): StreetData {
  return { data: parseOverpass(textOf(file)), box, from, source: file }
}

/** Reads the outline a map fills from an SVG file. Throws, in words for the user, when it has no closed shape. */
export function readMapOutline(file: SourceFile): MapOutline {
  const placed = placeArtwork(flattenSvg(parseSvg(textOf(file))), null)
  const region = placed ? regionOfArtwork(placed.group) : []
  if (regionArea(region) <= 0) throw new Error('That file has no closed shape to fill with the map.')
  return { name: file.name, region, source: file }
}
