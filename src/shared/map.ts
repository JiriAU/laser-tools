/**
 * Where map data comes from, shared by the app's main process (which fetches
 * it) and a browser build (which fetches it itself).
 *
 * Streets: the public Overpass server of OpenStreetMap data. Its guidance asks
 * for fewer than 10,000 requests and under 1 GB a day, one at a time; the app
 * asks once per place and keeps the answer.
 * Elevations: Terrain Tiles on AWS (Mapzen/Tilezen), open data on Amazon S3.
 * Addresses: the Photon search server komoot runs on OpenStreetMap data. Its
 * terms (github.com/komoot/photon, "Demo server") allow projects that make
 * very occasional searches, with no promise that it is there: the app asks
 * only when the user presses Search, never while typing, one question at a
 * time, and keeps the answer.
 * The map to place a spot on: the standard tiles of OpenStreetMap. Their usage
 * policy (operations.osmfoundation.org/policies/tiles) allows an app that names
 * itself when it asks, shows the credit on the map, keeps each tile for a week
 * or longer, and fetches only what is on screen, never an area ahead of time.
 * The app fetches tiles only while the map is shown, and shows it only when
 * the user searched for a place or asked for the map.
 */

import type { MapRequest } from './api'

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'
export const TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
export const SEARCH_URL = 'https://photon.komoot.io/api/'
export const TILE_URL = 'https://tile.openstreetmap.org'
/** The closest the map tiles go. */
export const TILE_MOST_ZOOM = 19
/** How many places a search asks for. */
export const MOST_PLACES = 8
/** The longest address a search takes, in characters. */
export const LONGEST_ADDRESS = 200
/** The largest box of streets asked for at once, in degrees each way. */
export const MOST_DEGREES = 0.2

/** The Overpass question for everything a street map draws within the box. */
export function overpassQuery(box: { south: number; west: number; north: number; east: number }): string {
  const b = [box.south, box.west, box.north, box.east].map((v) => v.toFixed(6)).join(',')
  return [
    '[out:json][timeout:90][maxsize:268435456];',
    '(',
    `  way["highway"](${b});`,
    `  way["natural"="water"](${b});`,
    `  relation["natural"="water"](${b});`,
    `  way["natural"="coastline"](${b});`,
    `  way["waterway"~"^(river|canal|stream|riverbank)$"](${b});`,
    `  way["leisure"~"^(park|garden)$"](${b});`,
    `  relation["leisure"~"^(park|garden)$"](${b});`,
    `  way["landuse"~"^(forest|grass|recreation_ground)$"](${b});`,
    `  relation["landuse"~"^(forest|grass|recreation_ground)$"](${b});`,
    `  way["natural"="wood"](${b});`,
    `  relation["natural"="wood"](${b});`,
    `  way["railway"="rail"](${b});`,
    ');',
    'out geom;'
  ].join('\n')
}

/** The request to make, after checking it is one the app makes. Throws on anything else. */
export function mapFetch(request: MapRequest): { url: string; method: 'GET' | 'POST'; body?: string; key: string } {
  if (request && request.kind === 'streets') {
    const { south, west, north, east } = request
    const ok = [south, west, north, east].every((v) => typeof v === 'number' && Number.isFinite(v))
    if (!ok || south < -90 || north > 90 || west < -180 || east > 180 || north <= south || east <= west) throw new Error('That is not a place on the earth.')
    if (north - south > MOST_DEGREES || east - west > MOST_DEGREES) throw new Error('That area is too large to fetch at once: make it smaller.')
    const body = `data=${encodeURIComponent(overpassQuery(request))}`
    // The key says which question was asked: answers kept from the question before this one, which left out the coast, are not taken for it.
    return { url: OVERPASS_URL, method: 'POST', body, key: `streets2 ${[south, west, north, east].map((v) => v.toFixed(5)).join(' ')}` }
  }
  if (request && request.kind === 'elevation') {
    const { z, x, y } = request
    const n = 2 ** z
    if (![z, x, y].every((v) => Number.isInteger(v)) || z < 0 || z > 15 || x < 0 || y < 0 || x >= n || y >= n) throw new Error('That is not an elevation tile.')
    return { url: `${TERRAIN_URL}/${z}/${x}/${y}.png`, method: 'GET', key: `elevation ${z} ${x} ${y}` }
  }
  if (request && request.kind === 'address') {
    const text = typeof request.text === 'string' ? request.text.trim().replace(/\s+/g, ' ') : ''
    if (text.length < 2) throw new Error('Type an address or the name of a place first.')
    if (text.length > LONGEST_ADDRESS) throw new Error('That is too long for an address.')
    return { url: `${SEARCH_URL}?q=${encodeURIComponent(text)}&limit=${MOST_PLACES}&lang=en`, method: 'GET', key: `address ${text.toLowerCase()}` }
  }
  if (request && request.kind === 'tile') {
    const { z, x, y } = request
    const n = 2 ** z
    if (![z, x, y].every((v) => Number.isInteger(v)) || z < 0 || z > TILE_MOST_ZOOM || x < 0 || y < 0 || x >= n || y >= n) throw new Error('That is not a tile of the map.')
    return { url: `${TILE_URL}/${z}/${x}/${y}.png`, method: 'GET', key: `tile ${z} ${x} ${y}` }
  }
  throw new Error('That is not map data the app fetches.')
}
