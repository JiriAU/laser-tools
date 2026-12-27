/**
 * The sums of a map made of square pictures (tiles), as OpenStreetMap and most map sites serve
 * it: the world as one square at zoom 0, and four times as many tiles at every zoom after it.
 * A place is a point in that square, measured in the pixels of the zoom in use.
 */

export interface LatLon {
  lat: number
  lon: number
}

/** A point of the world's square, in pixels: x from the date line eastwards, y from the top (north) down. */
export interface WorldPoint {
  x: number
  y: number
}

/** A point on the ground beside a spot, in metres east and north of it. */
export interface GroundPoint {
  east: number
  north: number
}

/** Pixels along the side of a tile. */
export const TILE_SIZE = 256
/** The latitude where the square map ends, north and south. */
export const MOST_LATITUDE = 85.0511
export const LEAST_ZOOM = 2
/** Metres to a degree of latitude, as the map tools take it. */
const METRES_PER_DEGREE = 111_320

/** Pixels across the whole world at a zoom. */
export function worldSize(zoom: number): number {
  return TILE_SIZE * 2 ** zoom
}

export function toWorld(at: LatLon, zoom: number): WorldPoint {
  const size = worldSize(zoom)
  const lat = Math.max(-MOST_LATITUDE, Math.min(MOST_LATITUDE, at.lat))
  const s = Math.sin((lat * Math.PI) / 180)
  return { x: ((at.lon + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size }
}

/** The place of a point of the world's square. A point past the date line comes back on the other side of it. */
export function fromWorld(p: WorldPoint, zoom: number): LatLon {
  const size = worldSize(zoom)
  const x = (((p.x / size) % 1) + 1) % 1
  const y = Math.max(0, Math.min(1, p.y / size))
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI
  return { lat: Math.max(-MOST_LATITUDE, Math.min(MOST_LATITUDE, lat)), lon: x * 360 - 180 }
}

/** How much ground one pixel covers, east to west, at a latitude. */
export function metresPerPixel(lat: number, zoom: number): number {
  return (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / worldSize(zoom)
}

/** The place a number of pixels right of and below another, at a zoom. */
export function movedBy(at: LatLon, dx: number, dy: number, zoom: number): LatLon {
  const p = toWorld(at, zoom)
  return fromWorld({ x: p.x + dx, y: p.y + dy }, zoom)
}

/**
 * The closest zoom at which a stretch of ground still fits into a number of pixels. A zoom is a
 * whole number, between the widest the map is shown at and the closest there are tiles for.
 */
export function zoomToFit(lat: number, metres: number, pixels: number, most: number): number {
  if (!(metres > 0) || !(pixels > 0)) return most
  const exact = Math.log2((40_075_016.686 * Math.cos((lat * Math.PI) / 180) * pixels) / (metres * TILE_SIZE))
  return Math.max(LEAST_ZOOM, Math.min(most, Math.floor(exact)))
}

export interface ShownTile {
  z: number
  /** which tile; x counts on round the world, so a map across the date line shows both sides */
  x: number
  y: number
  /** where its top left corner goes in the view, in pixels */
  left: number
  top: number
}

/** The tiles that cover a view of `width` by `height` pixels with `centre` in its middle. Nothing lies beyond the top and bottom of the world. */
export function tilesIn(centre: LatLon, zoom: number, width: number, height: number): ShownTile[] {
  const c = toWorld(centre, zoom)
  const left = Math.round(c.x - width / 2)
  const top = Math.round(c.y - height / 2)
  const n = 2 ** zoom
  const tiles: ShownTile[] = []
  for (let ty = Math.max(0, Math.floor(top / TILE_SIZE)); ty <= Math.min(n - 1, Math.floor((top + height - 1) / TILE_SIZE)); ty++) {
    for (let tx = Math.floor(left / TILE_SIZE); tx <= Math.floor((left + width - 1) / TILE_SIZE); tx++) {
      tiles.push({ z: zoom, x: ((tx % n) + n) % n, y: ty, left: tx * TILE_SIZE - left, top: ty * TILE_SIZE - top })
    }
  }
  return tiles
}

/**
 * Where a point on the ground beside the centre of a view lies in the view, in pixels from its
 * middle. Metres become degrees the way the map tools turn them (a degree of latitude is the
 * same length everywhere, a degree of longitude shrinks with the latitude of the spot), so an
 * outline drawn with this lies where the tool will make its map.
 */
export function groundToView(centre: LatLon, zoom: number, p: GroundPoint): { x: number; y: number } {
  const c = toWorld(centre, zoom)
  const lat = centre.lat + p.north / METRES_PER_DEGREE
  const lon = centre.lon + p.east / (METRES_PER_DEGREE * Math.max(0.01, Math.cos((centre.lat * Math.PI) / 180)))
  const size = worldSize(zoom)
  // not through toWorld: a point past the date line must stay on its own side of the view
  const s = Math.sin((Math.max(-MOST_LATITUDE, Math.min(MOST_LATITUDE, lat)) * Math.PI) / 180)
  return { x: ((lon + 180) / 360) * size - c.x, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size - c.y }
}

/** How far outlines on the ground reach from side to side and top to bottom, in metres; 0 with none. */
export function groundSpan(rings: GroundPoint[][]): number {
  let west = Infinity
  let east = -Infinity
  let south = Infinity
  let north = -Infinity
  for (const ring of rings) {
    for (const p of ring) {
      west = Math.min(west, p.east)
      east = Math.max(east, p.east)
      south = Math.min(south, p.north)
      north = Math.max(north, p.north)
    }
  }
  return east >= west ? Math.max(east - west, north - south) : 0
}

/** A rectangle on the ground with the spot in its middle, `across` metres from west to east and `down` from north to south. */
export function groundBox(across: number, down: number): GroundPoint[][] {
  const e = across / 2
  const n = down / 2
  return [
    [
      { east: -e, north: n },
      { east: e, north: n },
      { east: e, north: -n },
      { east: -e, north: -n }
    ]
  ]
}

/** A circle on the ground round the spot. */
export function groundCircle(radius: number): GroundPoint[][] {
  const ring: GroundPoint[] = []
  for (let i = 0; i < 72; i++) {
    const a = (i * 2 * Math.PI) / 72
    ring.push({ east: radius * Math.cos(a), north: radius * Math.sin(a) })
  }
  return [ring]
}
