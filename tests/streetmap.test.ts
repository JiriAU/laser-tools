import { describe, expect, it } from 'vitest'
import { boxAround, countOf, joinRings, overpassQuery, parseOverpass } from '../src/renderer/src/core/streetmap/osm'
import { sampleTown } from '../src/renderer/src/core/streetmap/sample'
import { STREET_WIDTHS, type StreetMapOptions, makeStreetMap, mapOutline, projection } from '../src/renderer/src/core/streetmap/streetmap'
import { seaWithin } from '../src/renderer/src/core/streetmap/sea'
import { type Region, linesWithin, overlap, regionArea, regionBounds, ringContains, subtract } from '../src/renderer/src/core/shape/region'
import { MOST_DEGREES, mapFetch } from '../src/shared/map'

const CENTRE = { lat: -33.87, lon: 151.21 }
const OPTIONS: StreetMapOptions = {
  centre: CENTRE,
  radius: 1000,
  shape: 'circle',
  width: 100,
  height: 100,
  outline: null,
  widths: STREET_WIDTHS,
  river: 1.5,
  rail: 0.5,
  water: true,
  parks: true,
  mode: 'streets',
  border: 2,
  make: 'sheet',
  parkSheet: false,
  bridge: 1.6,
  smallest: 4
}

describe('OpenStreetMap data', () => {
  it('asks for a box round the place, the same distance each way', () => {
    const b = boxAround(CENTRE, 1000)
    expect((b.north - b.south) * 111_320).toBeCloseTo(2000, 3)
    expect((b.east - b.west) * 111_320 * Math.cos((CENTRE.lat * Math.PI) / 180)).toBeCloseTo(2000, 3)
    const q = overpassQuery(b)
    expect(q).toMatch(/^\[out:json\]/)
    expect(q).toContain('way["highway"]')
    expect(q).toContain('way["natural"="coastline"]')
    expect(q).toContain('relation["leisure"~"^(park|garden)$"]')
    expect(q).toMatch(/out geom;$/)
  })

  it('fetches only what the app asks for, and not too large an area', () => {
    const f = mapFetch({ kind: 'streets', ...boxAround(CENTRE, 1000) })
    expect(f.url).toBe('https://overpass-api.de/api/interpreter')
    expect(f.method).toBe('POST')
    expect(decodeURIComponent(f.body!.slice(5))).toContain('way["highway"]')
    expect(() => mapFetch({ kind: 'streets', south: 0, west: 0, north: MOST_DEGREES + 0.1, east: 0.1 })).toThrow(/too large/)
    expect(() => mapFetch({ kind: 'streets', south: 10, west: 0, north: 5, east: 0.1 })).toThrow(/not a place/)
    // answers kept from the question that left the coast out are not taken for this one
    expect(f.key).toMatch(/^streets2 /)
    expect(mapFetch({ kind: 'elevation', z: 10, x: 941, y: 614 }).url).toBe('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/941/614.png')
    expect(() => mapFetch({ kind: 'elevation', z: 3, x: 9, y: 0 })).toThrow(/not an elevation tile/)
    expect(() => mapFetch({ kind: 'other' } as never)).toThrow()
  })

  it('reads streets by kind, rivers, water, parks and railways', () => {
    const data = parseOverpass(
      JSON.stringify({
        elements: [
          { type: 'way', tags: { highway: 'motorway' }, geometry: [CENTRE, { lat: -33.86, lon: 151.22 }] },
          { type: 'way', tags: { highway: 'residential' }, geometry: [CENTRE, { lat: -33.86, lon: 151.2 }] },
          { type: 'way', tags: { highway: 'footway' }, geometry: [CENTRE, null, { lat: -33.86, lon: 151.2 }] },
          { type: 'way', tags: { highway: 'pedestrian', area: 'yes' }, geometry: [CENTRE, { lat: -33.86, lon: 151.2 }] },
          { type: 'way', tags: { highway: 'construction' }, geometry: [CENTRE, { lat: -33.86, lon: 151.2 }] },
          { type: 'way', tags: { waterway: 'river' }, geometry: [CENTRE, { lat: -33.86, lon: 151.2 }] },
          { type: 'way', tags: { railway: 'rail' }, geometry: [CENTRE, { lat: -33.86, lon: 151.2 }] },
          { type: 'way', tags: { leisure: 'park' }, geometry: [CENTRE, { lat: -33.86, lon: 151.2 }, { lat: -33.86, lon: 151.21 }, CENTRE] },
          {
            type: 'relation',
            tags: { natural: 'water' },
            members: [
              { type: 'way', role: 'outer', geometry: [CENTRE, { lat: -33.86, lon: 151.2 }] },
              { type: 'way', role: 'outer', geometry: [CENTRE, { lat: -33.86, lon: 151.21 }] },
              { type: 'way', role: 'outer', geometry: [{ lat: -33.86, lon: 151.21 }, { lat: -33.86, lon: 151.2 }] }
            ]
          }
        ]
      })
    )
    expect(data.roads.map((r) => r.cls)).toEqual(['motorway', 'street', 'path'])
    expect(data.roads[2].line).toHaveLength(2)
    expect(data.rivers).toHaveLength(1)
    expect(data.rail).toHaveLength(1)
    expect(data.parks).toHaveLength(1)
    // one area, of one ring joined from the three lines
    expect(data.water).toHaveLength(1)
    expect(data.water[0]).toHaveLength(1)
    expect(data.water[0][0]).toHaveLength(4)
    expect(data.coast).toHaveLength(0)
    expect(countOf(data)).toBe(7)
  })

  it('reads the coast, tunnels, and parks and woods drawn as relations', () => {
    const line = [CENTRE, { lat: -33.86, lon: 151.2 }]
    const ring = [CENTRE, { lat: -33.86, lon: 151.2 }, { lat: -33.86, lon: 151.21 }, CENTRE]
    const hole = [
      { lat: -33.864, lon: 151.205 },
      { lat: -33.862, lon: 151.205 },
      { lat: -33.862, lon: 151.207 },
      { lat: -33.864, lon: 151.205 }
    ]
    const data = parseOverpass(
      JSON.stringify({
        elements: [
          { type: 'way', tags: { natural: 'coastline' }, geometry: line },
          { type: 'way', tags: { highway: 'motorway', tunnel: 'yes' }, geometry: line },
          { type: 'way', tags: { highway: 'primary', bridge: 'yes', tunnel: 'no' }, geometry: line },
          { type: 'way', tags: { waterway: 'stream', tunnel: 'culvert' }, geometry: line },
          { type: 'way', tags: { railway: 'rail', tunnel: 'yes' }, geometry: line },
          { type: 'way', tags: { natural: 'wood' }, geometry: ring },
          {
            type: 'relation',
            tags: { type: 'multipolygon', leisure: 'park' },
            members: [
              { type: 'way', role: 'outer', geometry: ring },
              { type: 'way', role: 'inner', geometry: hole },
              { type: 'node', role: 'label' }
            ]
          },
          { type: 'relation', tags: { type: 'route', route: 'bus' }, members: [{ type: 'way', role: '', geometry: line }] }
        ]
      })
    )
    expect(data.coast).toHaveLength(1)
    expect(data.roads.map((r) => !!r.tunnel)).toEqual([true, false])
    expect(data.rivers[0].tunnel).toBe(true)
    expect(data.rail[0].tunnel).toBe(true)
    // the wood, and the park with its hole
    expect(data.parks.map((area) => area.length)).toEqual([1, 2])
    expect(data.water).toHaveLength(0)
  })

  it('joins member lines into rings, turning them where needed', () => {
    const a = { lat: 0, lon: 0 }
    const b = { lat: 0, lon: 1 }
    const c = { lat: 1, lon: 1 }
    const rings = joinRings([[a, b], [a, c], [b, c]])
    expect(rings).toHaveLength(1)
    expect(rings[0][0]).toEqual(rings[0][rings[0].length - 1])
  })

  it('refuses what is not an Overpass answer', () => {
    expect(() => parseOverpass('<osm/>')).toThrow(/JSON was expected/)
    expect(() => parseOverpass('{"a":1}')).toThrow(/no elements/)
  })
})

describe('street map', () => {
  const data = parseOverpass(sampleTown(CENTRE))

  it('puts the centre in the middle of the map, north up, at the scale asked', () => {
    const at = projection(CENTRE, 0.05, { x: 0, y: 0, width: 100, height: 100 })
    expect(at(CENTRE)).toEqual({ x: 50, y: 50 })
    const north = at({ lat: CENTRE.lat + 1000 / 111_320, lon: CENTRE.lon })
    expect(north.x).toBeCloseTo(50, 9)
    expect(north.y).toBeCloseTo(0, 6)
  })

  it('makes circles, rectangles and hearts the size asked', () => {
    expect(regionBounds(mapOutline({ shape: 'circle', width: 90, height: 0, outline: null }))!.width).toBeCloseTo(90, 1)
    const rect = regionBounds(mapOutline({ shape: 'rectangle', width: 120, height: 80, outline: null }))!
    expect([rect.width, rect.height]).toEqual([120, 80])
    expect(regionBounds(mapOutline({ shape: 'heart', width: 80, height: 0, outline: null }))!.width).toBeCloseTo(80, 6)
    expect(() => mapOutline({ shape: 'outline', width: 80, height: 0, outline: null })).toThrow(/Open an SVG/)
  })

  it('engraves the streets inside the border, with the border ring, and the water and parks apart', () => {
    const map = makeStreetMap(data, OPTIONS)
    expect(regionArea(map.engrave)).toBeGreaterThan(100)
    // nothing engraved outside the map
    expect(regionArea(subtract(map.engrave, map.shape))).toBeLessThan(0.01)
    expect(regionArea(map.water)).toBeGreaterThan(10)
    expect(regionArea(map.parks)).toBeGreaterThan(10)
    expect(regionArea(overlap(map.water, map.parks))).toBeLessThan(0.01)
    // the border ring: the whole edge is engraved
    const ring = Math.PI * (50 ** 2 - 48 ** 2)
    expect(regionArea(map.engrave)).toBeGreaterThan(ring)
    expect(map.scale).toBeCloseTo(20, 6)
    expect(map.warnings).toEqual([])
  })

  it('draws main roads wider than streets', () => {
    const only = (cls: keyof typeof STREET_WIDTHS): number =>
      regionArea(makeStreetMap({ ...data, rivers: [], rail: [], water: [], parks: [], roads: data.roads.filter((r) => r.cls === cls) }, { ...OPTIONS, border: 0 }).engrave)
    const one = (cls: keyof typeof STREET_WIDTHS): number => data.roads.filter((r) => r.cls === cls).length
    // the main road crosses the whole map, about 100 mm of it, at its own width
    expect(one('primary')).toBe(1)
    expect(only('primary')).toBeGreaterThan(90 * STREET_WIDTHS.primary)
    expect(only('primary')).toBeLessThan(120 * STREET_WIDTHS.primary)
  })

  it('leaves the streets standing and engraves the ground, in the other mode', () => {
    const streets = makeStreetMap(data, { ...OPTIONS, border: 0, water: false, parks: false })
    const ground = makeStreetMap(data, { ...OPTIONS, border: 0, water: false, parks: false, mode: 'ground' })
    expect(regionArea(ground.engrave) + regionArea(streets.engrave)).toBeCloseTo(regionArea(ground.shape), -1)
    expect(regionArea(overlap(ground.engrave, streets.engrave))).toBeLessThan(0.5)
  })

  it('warns when no street falls inside', () => {
    const far = makeStreetMap(data, { ...OPTIONS, centre: { lat: 10, lon: 10 } })
    expect(far.warnings.join(' ')).toMatch(/No streets/)
  })

  it('keeps water that is drawn twice, as a harbour and again as its bay', () => {
    // 400 m squares round the centre, one inside the other and running opposite ways
    const square = (half: number, turned: boolean): { lat: number; lon: number }[] => {
      const dLat = half / 111_320
      const dLon = half / (111_320 * Math.cos((CENTRE.lat * Math.PI) / 180))
      const ring = [
        { lat: CENTRE.lat - dLat, lon: CENTRE.lon - dLon },
        { lat: CENTRE.lat - dLat, lon: CENTRE.lon + dLon },
        { lat: CENTRE.lat + dLat, lon: CENTRE.lon + dLon },
        { lat: CENTRE.lat + dLat, lon: CENTRE.lon - dLon }
      ]
      if (turned) ring.reverse()
      return [...ring, ring[0]]
    }
    const twice = { ...data, roads: [], rivers: [], rail: [], parks: [], coast: [], water: [[square(400, false)], [square(200, true)]] }
    const map = makeStreetMap(twice, { ...OPTIONS, border: 0 })
    // 800 m at 20 m to the millimetre: 40 mm square, all of it water
    expect(regionArea(map.water)).toBeCloseTo(1600, 0)
  })
})

describe('the sea', () => {
  const frame = { x: 0, y: 0, width: 100, height: 60 }
  const has = (region: Region, x: number, y: number): boolean => region.filter((ring) => ringContains(ring, { x, y })).length % 2 === 1

  it('lies on the right of a coast that runs through the map', () => {
    // northward, up the map: the sea is to the east
    const north = seaWithin([[{ x: 40, y: 70 }, { x: 40, y: -10 }]], frame)
    expect(north.whole).toBe(true)
    expect(regionArea(north.region)).toBeCloseTo(60 * 60, 3)
    expect(has(north.region, 70, 30)).toBe(true)
    expect(has(north.region, 20, 30)).toBe(false)
    // southward: the sea is to the west
    const south = seaWithin([[{ x: 40, y: -10 }, { x: 40, y: 70 }]], frame)
    expect(regionArea(south.region)).toBeCloseTo(40 * 60, 3)
    expect(has(south.region, 20, 30)).toBe(true)
  })

  it('joins lines of coast end to start, and fills a bay that comes in and leaves over one edge', () => {
    // in over the bottom edge, round a bay and out over the bottom again, in two lines given out of order
    const bay = seaWithin(
      [
        [{ x: 50, y: 30 }, { x: 70, y: 30 }, { x: 70, y: 80 }],
        [{ x: 30, y: 80 }, { x: 30, y: 30 }, { x: 50, y: 30 }]
      ],
      frame
    )
    // the land is on the left going round with the clock: the sea is the bay inside
    expect(bay.whole).toBe(true)
    expect(regionArea(bay.region)).toBeCloseTo(40 * 30, 3)
    expect(has(bay.region, 50, 45)).toBe(true)
    // the other way round the same line, the sea is everything but the headland
    const headland = seaWithin([[{ x: 70, y: 80 }, { x: 70, y: 30 }, { x: 30, y: 30 }, { x: 30, y: 80 }]], frame)
    expect(regionArea(headland.region)).toBeCloseTo(100 * 60 - 40 * 30, 3)
    expect(has(headland.region, 50, 45)).toBe(false)
  })

  it('takes islands out of the sea, and knows a map of nothing but islands lies in the sea', () => {
    // an island runs against the clock as the map is looked at
    const island = [{ x: 60, y: 20 }, { x: 60, y: 40 }, { x: 80, y: 40 }, { x: 80, y: 20 }, { x: 60, y: 20 }]
    const coast = [{ x: 40, y: 70 }, { x: 40, y: -10 }]
    const both = seaWithin([coast, island], frame)
    expect(regionArea(both.region)).toBeCloseTo(60 * 60 - 20 * 20, 3)
    expect(has(both.region, 70, 30)).toBe(false)
    const alone = seaWithin([island], frame)
    expect(regionArea(alone.region)).toBeCloseTo(100 * 60 - 20 * 20, 3)
    // a large island that the frame cuts: its coast is a ring, and still comes in and leaves
    const large = seaWithin([[{ x: 50, y: -20 }, { x: 50, y: 30 }, { x: 150, y: 30 }, { x: 150, y: -20 }, { x: 50, y: -20 }]], frame)
    expect(large.whole).toBe(true)
    expect(regionArea(large.region)).toBeCloseTo(100 * 60 - 50 * 30, 3)
    expect(has(large.region, 75, 15)).toBe(false)
  })

  it('has no sea without a coast, and says when a coast stops inside the map', () => {
    expect(seaWithin([], frame)).toEqual({ region: [], whole: true })
    const cut = seaWithin([[{ x: 40, y: 70 }, { x: 40, y: 30 }]], frame)
    expect(cut.whole).toBe(false)
    expect(regionArea(cut.region)).toBe(0)
  })
})

describe('street map as a stack', () => {
  const data = parseOverpass(sampleTown(CENTRE))
  const STACK: StreetMapOptions = { ...OPTIONS, make: 'stack' }
  const single = makeStreetMap(data, OPTIONS)

  it('fills the sea on a single sheet, with the island left dry', () => {
    const noSea = makeStreetMap({ ...data, coast: [] }, OPTIONS)
    // the bay of the sample town is a good part of the map, and the lake is still there
    expect(regionArea(single.water) - regionArea(noSea.water)).toBeGreaterThan(300)
    expect(regionArea(noSea.water)).toBeGreaterThan(10)
    expect(single.sheets).toEqual([])
    expect(single.warnings).toEqual([])
  })

  it('makes a whole sheet for the water and one with the streets, the water cut out of it', () => {
    const map = makeStreetMap(data, STACK)
    expect(map.sheets.map((s) => s.id)).toEqual(['base', 'streets'])
    const [base, top] = map.sheets
    expect(regionArea(base.region)).toBeCloseTo(regionArea(map.shape), 6)
    // no land where the single sheet has water, but for the bridges
    expect(regionArea(overlap(top.region, single.water))).toBeLessThan(15)
    expect(regionArea(top.region)).toBeLessThan(regionArea(map.shape) - 400)
    // everything engraved is on the sheet with the streets, and the water is not engraved
    expect(regionArea(subtract(map.engrave, top.region))).toBeLessThan(0.01)
    expect(map.water).toEqual([])
    expect(map.warnings).toEqual([])
  })

  it('keeps the sheet under a street that crosses water, so that the island hangs on by its bridge', () => {
    const bridged = makeStreetMap(data, STACK)
    expect(bridged.sheets[1].pieces).toBe(1)
    const cut = makeStreetMap(data, { ...STACK, bridge: 0 })
    // without bridges the island is loose, and so is the land beyond the river
    expect(cut.sheets[1].pieces).toBeGreaterThan(1)
    expect(regionArea(cut.sheets[1].region)).toBeLessThan(regionArea(bridged.sheets[1].region))
    // a street in a tunnel is no bridge
    const tunnels = makeStreetMap({ ...data, roads: data.roads.map((r) => ({ ...r, tunnel: true })), rail: data.rail.map((r) => ({ ...r, tunnel: true })) }, STACK)
    expect(regionArea(tunnels.sheets[1].region)).toBeCloseTo(regionArea(cut.sheets[1].region), 3)
  })

  it('leaves out islands and ponds smaller than the smallest piece', () => {
    const island = makeStreetMap(data, { ...STACK, bridge: 0, smallest: 0 }).sheets[1]
    // the island of the sample town is about 30 mm²
    const without = makeStreetMap(data, { ...STACK, bridge: 0, smallest: 60 }).sheets[1]
    expect(without.pieces).toBe(island.pieces - 1)
    expect(regionArea(island.region) - regionArea(without.region)).toBeGreaterThan(15)
    expect(regionArea(island.region) - regionArea(without.region)).toBeLessThan(60)
  })

  it('puts a sheet for the parks between the two, and cuts the parks out of the streets', () => {
    const two = makeStreetMap(data, STACK)
    const three = makeStreetMap(data, { ...STACK, parkSheet: true })
    expect(three.sheets.map((s) => s.id)).toEqual(['base', 'parks', 'streets'])
    const [, middle, top] = three.sheets
    // the parks of the sample town are 110 m and 220 m square: 30 and 121 mm², less the streets round and through them
    const park = regionArea(two.sheets[1].region) - regionArea(top.region)
    expect(park).toBeGreaterThan(60)
    expect(park).toBeLessThan(151)
    // the sheet for the parks is the land whole, and nothing of the streets hangs over its edge
    expect(regionArea(middle.region)).toBeCloseTo(regionArea(two.sheets[1].region), 3)
    expect(regionArea(subtract(top.region, middle.region))).toBeLessThan(0.01)
    // parks are not engraved as well as cut out
    expect(three.parks).toEqual([])
    expect(regionArea(makeStreetMap(data, STACK).parks)).toBeGreaterThan(10)
  })

  it('scores on each sheet where the next one lies, but not along its own edge', () => {
    const map = makeStreetMap(data, { ...STACK, parkSheet: true })
    const [base, middle, top] = map.sheets
    expect(base.guide.length).toBeGreaterThan(0)
    expect(middle.guide.length).toBeGreaterThan(0)
    expect(top.guide).toEqual([])
    // every line of the base's guide lies inside the map, away from its rim
    for (const line of base.guide) for (const p of line) expect(Math.hypot(p.x - 50, p.y - 50)).toBeLessThan(50 - 0.1)
    // the guide on the parks' sheet is the park's outline, which is not an edge of that sheet
    const length = (line: { x: number; y: number }[]): number => line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - line[i].x, p.y - line[i].y), 0)
    const scored = middle.guide.reduce((sum, line) => sum + length(line), 0)
    expect(scored).toBeGreaterThan(40)
    expect(scored).toBeLessThan(120)
  })

  it('engraves the ground on the sheet with the streets, in the other mode', () => {
    const map = makeStreetMap(data, { ...STACK, mode: 'ground', parks: false })
    const top = map.sheets[1]
    expect(regionArea(subtract(map.engrave, top.region))).toBeLessThan(0.01)
    expect(regionArea(map.engrave)).toBeGreaterThan(regionArea(top.region) * 0.5)
  })

  it('says so when there is no water to cut out, or no park for the sheet of parks', () => {
    const dry = makeStreetMap({ ...data, water: [], rivers: [], coast: [], parks: [] }, { ...STACK, parkSheet: true })
    expect(dry.warnings.join(' ')).toMatch(/No water falls inside/)
    expect(dry.warnings.join(' ')).toMatch(/No park falls inside/)
    // a coast that stops inside the map
    const half = makeStreetMap({ ...data, coast: [[CENTRE, { lat: CENTRE.lat - 0.05, lon: CENTRE.lon }]] }, STACK)
    expect(half.warnings.join(' ')).toMatch(/coast stops inside the map/)
  })
})

describe('lines within a region', () => {
  it('keeps the parts of lines that lie inside', () => {
    const square: Region = [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]]
    const parts = linesWithin([[{ x: -5, y: 5 }, { x: 15, y: 5 }], [{ x: 20, y: 0 }, { x: 20, y: 10 }]], square)
    expect(parts).toHaveLength(1)
    expect(Math.abs(parts[0][0].x - parts[0][parts[0].length - 1].x)).toBeCloseTo(10, 3)
    expect(linesWithin([], square)).toEqual([])
  })
})
