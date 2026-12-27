import { describe, expect, it } from 'vitest'
import {
  LEAST_ZOOM,
  MOST_LATITUDE,
  TILE_SIZE,
  fromWorld,
  groundBox,
  groundCircle,
  groundSpan,
  groundToView,
  metresPerPixel,
  movedBy,
  tilesIn,
  toWorld,
  worldSize,
  zoomToFit
} from '../src/renderer/src/core/places/tiles'
import { boxAround } from '../src/renderer/src/core/streetmap/osm'
import { outlineOnGround } from '../src/renderer/src/core/streetmap/streetmap'
import { TILE_MOST_ZOOM, mapFetch } from '../src/shared/map'

const SYDNEY = { lat: -33.8568, lon: 151.2153 }

describe('the map of tiles', () => {
  it('puts the equator and the meridian of Greenwich in the middle of the world', () => {
    expect(worldSize(0)).toBe(256)
    expect(toWorld({ lat: 0, lon: 0 }, 0)).toEqual({ x: 128, y: 128 })
    const p = toWorld({ lat: 0, lon: 0 }, 5)
    expect(p.x).toBeCloseTo(worldSize(5) / 2, 9)
    expect(p.y).toBeCloseTo(worldSize(5) / 2, 9)
  })

  it('knows the tile a known place is on', () => {
    // the Sydney Opera House at zoom 15, by the sums of the tile scheme done by hand:
    // x = (151.2153 + 180) / 360 * 32768 = 30147.9, y = (1 - asinh(tan(-33.8568 deg)) / pi) / 2 * 32768 = 19662.3
    const p = toWorld(SYDNEY, 15)
    expect(Math.floor(p.x / TILE_SIZE)).toBe(30147)
    expect(Math.floor(p.y / TILE_SIZE)).toBe(19662)
  })

  it('finds a place again from its point, at every zoom', () => {
    for (const at of [SYDNEY, { lat: 50.0875, lon: 14.4212 }, { lat: 64.1466, lon: -21.9426 }, { lat: -54.8019, lon: -68.303 }]) {
      for (const zoom of [2, 9, 14, 19]) {
        const back = fromWorld(toWorld(at, zoom), zoom)
        expect(back.lat).toBeCloseTo(at.lat, 7)
        expect(back.lon).toBeCloseTo(at.lon, 7)
      }
    }
  })

  it('ends at the top and bottom of the world, and goes on round it sideways', () => {
    expect(toWorld({ lat: 89, lon: 0 }, 3).y).toBeCloseTo(0, 1)
    expect(toWorld({ lat: -89, lon: 0 }, 3).y).toBeCloseTo(worldSize(3), 1)
    expect(fromWorld({ x: 0, y: -500 }, 3).lat).toBeCloseTo(MOST_LATITUDE, 3)
    // ten pixels east of the date line is ten pixels into the far west
    const east = fromWorld({ x: worldSize(4) + 10, y: 2000 }, 4)
    const west = fromWorld({ x: 10, y: 2000 }, 4)
    expect(east.lon).toBeCloseTo(west.lon, 9)
    expect(east.lon).toBeLessThan(-179)
    expect(fromWorld({ x: -10, y: 2000 }, 4).lon).toBeGreaterThan(179)
  })

  it('says how much ground a pixel covers', () => {
    expect(metresPerPixel(0, 0)).toBeCloseTo(156543.03, 1)
    expect(metresPerPixel(60, 10)).toBeCloseTo(156543.03 / 1024 / 2, 2)
  })

  it('moves a place by pixels: right is east, down is south, and twice the zoom is half the way', () => {
    const right = movedBy(SYDNEY, 100, 0, 15)
    expect(right.lat).toBeCloseTo(SYDNEY.lat, 9)
    expect(right.lon).toBeGreaterThan(SYDNEY.lon)
    const down = movedBy(SYDNEY, 0, 100, 15)
    expect(down.lon).toBeCloseTo(SYDNEY.lon, 9)
    expect(down.lat).toBeLessThan(SYDNEY.lat)
    expect(movedBy(SYDNEY, 100, 0, 16).lon - SYDNEY.lon).toBeCloseTo((right.lon - SYDNEY.lon) / 2, 9)
    // on the ground: 100 pixels at zoom 15 near Sydney are close to 397 metres
    const metres = (right.lon - SYDNEY.lon) * 111_320 * Math.cos((SYDNEY.lat * Math.PI) / 180)
    expect(metres).toBeCloseTo(100 * metresPerPixel(SYDNEY.lat, 15), 0)
    // there and back
    const back = movedBy(movedBy(SYDNEY, 317, -211, 17), -317, 211, 17)
    expect(back.lat).toBeCloseTo(SYDNEY.lat, 9)
    expect(back.lon).toBeCloseTo(SYDNEY.lon, 9)
  })

  it('covers a view with tiles, each where it belongs, and no more than it takes', () => {
    const width = 300
    const height = 200
    const tiles = tilesIn(SYDNEY, 15, width, height)
    const c = toWorld(SYDNEY, 15)
    const left = Math.round(c.x - width / 2)
    const top = Math.round(c.y - height / 2)
    // every pixel of the view lies on exactly one tile
    for (const [px, py] of [
      [0, 0],
      [width - 1, 0],
      [0, height - 1],
      [width - 1, height - 1],
      [150, 100]
    ]) {
      const on = tiles.filter((t) => px >= t.left && px < t.left + TILE_SIZE && py >= t.top && py < t.top + TILE_SIZE)
      expect(on).toHaveLength(1)
      expect(on[0].x).toBe(Math.floor((left + px) / TILE_SIZE))
      expect(on[0].y).toBe(Math.floor((top + py) / TILE_SIZE))
      expect(on[0].z).toBe(15)
    }
    // and every tile shows in the view
    for (const t of tiles) {
      expect(t.left).toBeLessThan(width)
      expect(t.left + TILE_SIZE).toBeGreaterThan(0)
      expect(t.top).toBeLessThan(height)
      expect(t.top + TILE_SIZE).toBeGreaterThan(0)
    }
    expect(tiles.length).toBeLessThanOrEqual(6)
  })

  it('shows both sides of the date line, and nothing beyond the poles', () => {
    const fiji = tilesIn({ lat: -17, lon: 179.99 }, 4, 600, 300)
    const n = 2 ** 4
    expect(fiji.some((t) => t.x === n - 1)).toBe(true)
    expect(fiji.some((t) => t.x === 0)).toBe(true)
    for (const t of fiji) expect(t.x >= 0 && t.x < n && t.y >= 0 && t.y < n).toBe(true)
    // the tile past the line stands right of the last one before it
    const before = fiji.find((t) => t.x === n - 1)!
    const after = fiji.find((t) => t.x === 0 && t.y === before.y)!
    expect(after.left).toBe(before.left + TILE_SIZE)

    const north = tilesIn({ lat: 84.9, lon: 10 }, 3, 400, 800)
    for (const t of north) expect(t.y >= 0 && t.y < 8).toBe(true)
    expect(Math.min(...north.map((t) => t.top))).toBeGreaterThan(0)
  })

  it('picks the closest zoom that still shows a stretch of ground whole', () => {
    // 2 km into 200 pixels near Sydney: 10 m a pixel; zoom 13 has 15.9 m a pixel, zoom 14 has 7.9
    const zoom = zoomToFit(SYDNEY.lat, 2000, 200, TILE_MOST_ZOOM)
    expect(zoom).toBe(13)
    expect(metresPerPixel(SYDNEY.lat, zoom) * 200).toBeGreaterThanOrEqual(2000)
    expect(metresPerPixel(SYDNEY.lat, zoom + 1) * 200).toBeLessThan(2000)
    // a few metres: as close as the tiles go; half the earth: as wide as the map is shown
    expect(zoomToFit(SYDNEY.lat, 5, 200, TILE_MOST_ZOOM)).toBe(TILE_MOST_ZOOM)
    expect(zoomToFit(0, 20_000_000, 200, TILE_MOST_ZOOM)).toBe(LEAST_ZOOM)
    expect(zoomToFit(SYDNEY.lat, 0, 200, TILE_MOST_ZOOM)).toBe(TILE_MOST_ZOOM)
  })
})

describe('what a tool will draw, on the map of the place', () => {
  it('lies where the street map tool fetches its streets', () => {
    // the tool's box for a radius is boxAround: its corners must be the corners of the square of that radius on the ground
    const radius = 1500
    const box = boxAround(SYDNEY, radius)
    const zoom = 14
    const c = toWorld(SYDNEY, zoom)
    const corner = groundToView(SYDNEY, zoom, { east: radius, north: radius })
    const want = toWorld({ lat: box.north, lon: box.east }, zoom)
    expect(corner.x).toBeCloseTo(want.x - c.x, 6)
    expect(corner.y).toBeCloseTo(want.y - c.y, 6)
    const other = groundToView(SYDNEY, zoom, { east: -radius, north: -radius })
    const want2 = toWorld({ lat: box.south, lon: box.west }, zoom)
    expect(other.x).toBeCloseTo(want2.x - c.x, 6)
    expect(other.y).toBeCloseTo(want2.y - c.y, 6)
    // east is right, north is up
    expect(corner.x).toBeGreaterThan(0)
    expect(corner.y).toBeLessThan(0)
  })

  it('stays on its side of the view across the date line', () => {
    const at = { lat: -17, lon: 179.995 }
    const p = groundToView(at, 12, { east: 3000, north: 0 })
    expect(p.x).toBeGreaterThan(0)
    expect(p.x).toBeCloseTo(3000 / metresPerPixel(at.lat, 12), -1)
  })

  it('measures outlines and makes a box and a circle round the spot', () => {
    expect(groundSpan([])).toBe(0)
    expect(groundSpan(groundBox(8000, 6000))).toBe(8000)
    expect(groundSpan(groundBox(3000, 9000))).toBe(9000)
    const circle = groundCircle(500)
    expect(groundSpan(circle)).toBeCloseTo(1000, 6)
    for (const p of circle[0]) expect(Math.hypot(p.east, p.north)).toBeCloseTo(500, 6)
  })

  it('gives the outline of a street map as it lies on the ground', () => {
    // a circle of 100 mm that reaches 1 km each way
    const round = outlineOnGround({ shape: 'circle', width: 100, height: 70, outline: null, radius: 1000 })
    expect(round).toHaveLength(1)
    for (const p of round[0]) expect(Math.hypot(p.east, p.north)).toBeCloseTo(1000, 0)
    // a rectangle of 100 by 70 mm: 2 km across, 1.4 km down, north at the top
    const box = outlineOnGround({ shape: 'rectangle', width: 100, height: 70, outline: null, radius: 1000 })
    expect(box[0].map((p) => [Math.round(p.east), Math.round(p.north)])).toEqual([
      [-1000, 700],
      [1000, 700],
      [1000, -700],
      [-1000, -700]
    ])
    // a heart is as wide as the map
    const heart = outlineOnGround({ shape: 'heart', width: 80, height: 70, outline: null, radius: 2000 })
    const east = heart[0].map((p) => p.east)
    expect(Math.max(...east) - Math.min(...east)).toBeCloseTo(4000, 0)
    // an outline of one's own, any size: fitted to the width, its top to the north
    const own = outlineOnGround({
      shape: 'outline',
      width: 100,
      height: 70,
      radius: 500,
      outline: [
        [
          { x: 10, y: 10 },
          { x: 30, y: 10 },
          { x: 20, y: 50 }
        ]
      ]
    })
    expect(own[0].map((p) => [Math.round(p.east), Math.round(p.north)])).toEqual([
      [-500, 1000],
      [500, 1000],
      [0, -1000]
    ])
    // nothing to go by yet
    expect(outlineOnGround({ shape: 'outline', width: 100, height: 70, outline: null, radius: 500 })).toEqual([])
    expect(outlineOnGround({ shape: 'circle', width: 0, height: 70, outline: null, radius: 500 })).toEqual([])
  })
})

describe('asking for a tile of the map', () => {
  it('asks the tile server of OpenStreetMap for exactly that tile', () => {
    const f = mapFetch({ kind: 'tile', z: 15, x: 30143, y: 19662 })
    expect(f.url).toBe('https://tile.openstreetmap.org/15/30143/19662.png')
    expect(f.method).toBe('GET')
    expect(f.body).toBeUndefined()
    expect(f.key).toBe('tile 15 30143 19662')
  })

  it('refuses what is not a tile', () => {
    const not = 'That is not a tile of the map.'
    expect(() => mapFetch({ kind: 'tile', z: TILE_MOST_ZOOM + 1, x: 0, y: 0 })).toThrow(not)
    expect(() => mapFetch({ kind: 'tile', z: 3, x: 8, y: 0 })).toThrow(not)
    expect(() => mapFetch({ kind: 'tile', z: 3, x: 0, y: -1 })).toThrow(not)
    expect(() => mapFetch({ kind: 'tile', z: 3.5, x: 0, y: 0 })).toThrow(not)
    expect(() => mapFetch({ kind: 'tile', z: 3, x: '../1' as unknown as number, y: 0 })).toThrow(not)
  })
})
