/**
 * OpenStreetMap data for a street map: the question put to an Overpass
 * server for a box round a place, and its answer read into streets, water,
 * the coast of the sea, parks and railways as lines of latitude and
 * longitude.
 *
 * OpenStreetMap data is under the Open Database Licence: anything made from
 * it must say "© OpenStreetMap contributors" (OSM_CREDIT).
 */

export const OSM_CREDIT = '© OpenStreetMap contributors'
export const OSM_LICENCE = 'Map data from OpenStreetMap, available under the Open Database Licence (ODbL): openstreetmap.org/copyright'

export interface LatLon {
  lat: number
  lon: number
}

export interface Box {
  south: number
  west: number
  north: number
  east: number
}

/** Kinds of street, from the widest down. */
export type RoadClass = 'motorway' | 'primary' | 'secondary' | 'street' | 'minor' | 'path'
export const ROAD_CLASSES: RoadClass[] = ['motorway', 'primary', 'secondary', 'street', 'minor', 'path']

const HIGHWAY: Record<string, RoadClass> = {
  motorway: 'motorway',
  motorway_link: 'motorway',
  trunk: 'motorway',
  trunk_link: 'motorway',
  primary: 'primary',
  primary_link: 'primary',
  secondary: 'secondary',
  secondary_link: 'secondary',
  tertiary: 'secondary',
  tertiary_link: 'secondary',
  residential: 'street',
  unclassified: 'street',
  living_street: 'street',
  road: 'street',
  pedestrian: 'street',
  service: 'minor',
  track: 'minor',
  busway: 'minor',
  footway: 'path',
  path: 'path',
  cycleway: 'path',
  steps: 'path',
  bridleway: 'path'
}

/** A line on the map. One in a tunnel is drawn like any other, but it does not cross water as a bridge does. */
export interface MapLine {
  line: LatLon[]
  tunnel?: boolean
}

/**
 * One lake, harbour or park: its rings, holes among them, filled even-odd.
 * Areas lie over one another (a harbour is drawn as a whole and again as its
 * bays), so each is filled by itself before they are put together.
 */
export type MapArea = LatLon[][]

export interface MapData {
  roads: (MapLine & { cls: RoadClass })[]
  /** rivers and canals as lines */
  rivers: MapLine[]
  /** lakes, ponds, harbours and wide rivers */
  water: MapArea[]
  parks: MapArea[]
  rail: MapLine[]
  /** the edge of the sea, as OpenStreetMap draws it: the land on the left of each line and the sea on its right */
  coast: LatLon[][]
}

/** A box round a place, `radius` metres each way. */
export function boxAround(centre: LatLon, radius: number): Box {
  const dLat = radius / 111_320
  const dLon = radius / (111_320 * Math.max(0.01, Math.cos((centre.lat * Math.PI) / 180)))
  return { south: centre.lat - dLat, west: centre.lon - dLon, north: centre.lat + dLat, east: centre.lon + dLon }
}

export { overpassQuery } from '../../../../shared/map'

interface OverpassWay {
  type: 'way'
  tags?: Record<string, string>
  geometry?: (LatLon | null)[]
}
interface OverpassRelation {
  type: 'relation'
  tags?: Record<string, string>
  members?: { type: string; role: string; geometry?: (LatLon | null)[] }[]
}

const points = (g: (LatLon | null)[] | undefined): LatLon[] => (g ?? []).filter((p): p is LatLon => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon))
const closed = (line: LatLon[]): boolean => line.length >= 4 && line[0].lat === line[line.length - 1].lat && line[0].lon === line[line.length - 1].lon

/** Join the member lines of a multipolygon end to end into closed rings. */
export function joinRings(lines: LatLon[][]): LatLon[][] {
  const same = (a: LatLon, b: LatLon): boolean => Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lon - b.lon) < 1e-9
  const open = lines.filter((l) => l.length >= 2).map((l) => [...l])
  const rings: LatLon[][] = []
  while (open.length) {
    let ring = open.shift()!
    let grew = true
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false
      for (let i = 0; i < open.length; i++) {
        const l = open[i]
        const end = ring[ring.length - 1]
        if (same(end, l[0])) ring = ring.concat(l.slice(1))
        else if (same(end, l[l.length - 1])) ring = ring.concat([...l].reverse().slice(1))
        else continue
        open.splice(i, 1)
        grew = true
        break
      }
    }
    // a ring the box cut open is closed straight across
    if (ring.length >= 3) rings.push(ring)
  }
  return rings
}

const underground = (tags: Record<string, string>): boolean => tags.tunnel !== undefined && tags.tunnel !== 'no'
/** Parks, gardens, grass and woods: what a map shows green. */
const green = (tags: Record<string, string>): boolean => tags.leisure === 'park' || tags.leisure === 'garden' || !!tags.landuse || tags.natural === 'wood'

/** Read an Overpass answer (JSON with geometry). Throws a readable message on anything else. */
export function parseOverpass(text: string): MapData {
  let json: { elements?: unknown[] }
  try {
    json = JSON.parse(text) as { elements?: unknown[] }
  } catch {
    throw new Error('That is not map data from an Overpass server (JSON was expected).')
  }
  if (!json || !Array.isArray(json.elements)) throw new Error('That is not map data from an Overpass server: it has no elements.')
  const data: MapData = { roads: [], rivers: [], water: [], parks: [], rail: [], coast: [] }
  for (const e of json.elements as (OverpassWay | OverpassRelation)[]) {
    const tags = e.tags ?? {}
    if (e.type === 'way') {
      const line = points(e.geometry)
      if (line.length < 2) continue
      const tunnel = underground(tags) ? { tunnel: true } : {}
      const cls = tags.highway ? HIGHWAY[tags.highway] : undefined
      if (tags.natural === 'coastline') data.coast.push(line)
      else if (cls && tags.area !== 'yes') data.roads.push({ cls, line, ...tunnel })
      else if (tags.natural === 'water' || tags.waterway === 'riverbank') {
        if (closed(line)) data.water.push([line])
      } else if (tags.waterway) data.rivers.push({ line, ...tunnel })
      else if (green(tags)) {
        if (closed(line)) data.parks.push([line])
      } else if (tags.railway === 'rail' && tags.service === undefined) data.rail.push({ line, ...tunnel })
    } else if (e.type === 'relation' && (tags.natural === 'water' || green(tags))) {
      const rings = joinRings((e.members ?? []).filter((m) => m.type === 'way').map((m) => points(m.geometry)))
      if (rings.length) (tags.natural === 'water' ? data.water : data.parks).push(rings)
    }
  }
  return data
}

/** How many things the data holds, to tell the user. */
export function countOf(data: MapData): number {
  return data.roads.length + data.rivers.length + data.water.length + data.parks.length + data.rail.length + data.coast.length
}
