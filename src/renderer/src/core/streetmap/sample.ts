/**
 * A made-up town, in the form an Overpass server answers in, so the street
 * map can be tried without the internet: a grid of streets, a main road and a
 * railway across it, a river, a lake and two parks, and in the south-east a
 * bay of the sea with an island that a bridge leads to.
 */

import type { LatLon } from './osm'

export function sampleTown(centre: LatLon, radius = 1000): string {
  const mLat = 1 / 111_320
  const mLon = 1 / (111_320 * Math.cos((centre.lat * Math.PI) / 180))
  const at = (x: number, y: number): LatLon => ({ lat: +(centre.lat + y * mLat).toFixed(7), lon: +(centre.lon + x * mLon).toFixed(7) })
  const elements: unknown[] = []
  const way = (tags: Record<string, string>, pts: [number, number][]): void => {
    elements.push({ type: 'way', id: elements.length + 1, tags, geometry: pts.map(([x, y]) => at(x, y)) })
  }
  const r = radius * 1.2
  // The bay: the sea within a wavy line round a point beyond the south-east corner.
  const bayX = radius * 1.1
  const bayY = -radius * 1.1
  const shore = (angle: number): number => radius * (0.9 + 0.03 * Math.sin(angle * 9))
  const inBay = (x: number, y: number, back = 0): boolean => Math.hypot(x - bayX, y - bayY) < shore(Math.atan2(y - bayY, x - bayX)) + back
  const inLake = (x: number, y: number): boolean => ((x + 420) / 175) ** 2 + ((y - 360) / 130) ** 2 < 1
  const riverAt = (y: number): number => y * 0.4 + Math.sin(y / 200) * 120 + 380
  /** A street's points as the stretches of it on dry land, a little back from the shore. Only a main street has bridges over the river. */
  const ashore = (pts: [number, number][], bridges: boolean): [number, number][][] => {
    const runs: [number, number][][] = [[]]
    for (const p of pts) {
      if (inBay(p[0], p[1], 25) || inLake(p[0], p[1]) || (!bridges && Math.abs(p[0] - riverAt(p[1])) < 45)) runs.push([])
      else runs[runs.length - 1].push(p)
    }
    return runs.filter((run) => run.length >= 2)
  }
  // a grid of streets, a little crooked, every 120 m
  for (let k = -Math.floor(r / 120); k <= Math.floor(r / 120); k++) {
    const d = k * 120
    const bend = (v: number): number => Math.sin(v / 300 + k) * 12
    const along: [number, number][] = []
    const across: [number, number][] = []
    for (let v = -r; v <= r; v += 60) {
      along.push([v, d + bend(v)])
      across.push([d + bend(v), v])
    }
    const main = k % 4 === 0
    for (const run of ashore(along, main)) way({ highway: main ? 'secondary' : 'residential' }, run)
    for (const run of ashore(across, main)) way({ highway: main ? 'tertiary' : 'residential' }, run)
  }
  // lanes inside some blocks
  for (let i = -3; i <= 3; i++) way({ highway: 'service' }, [[i * 120 + 60, -50], [i * 120 + 60, 50]])
  way({ highway: 'primary' }, [[-r, -r * 0.7], [0, -40], [r, r * 0.6]])
  way({ highway: 'motorway' }, [[-r, r * 0.85], [r, r * 0.75]])
  way({ railway: 'rail' }, [[-r, -r * 0.3], [0, -r * 0.33], [r, -r * 0.05]])
  const river: [number, number][] = []
  for (let v = -r; v <= r; v += 40) river.push([riverAt(v), v])
  way({ waterway: 'river' }, river)
  const lake: [number, number][] = []
  for (let i = 0; i <= 36; i++) {
    const t = (i / 36) * 2 * Math.PI
    lake.push([-420 + Math.cos(t) * 140, 360 + Math.sin(t) * 90 + Math.sin(3 * t) * 15])
  }
  lake[lake.length - 1] = lake[0]
  way({ natural: 'water' }, lake)
  way({ leisure: 'park' }, [[-240, -240], [-130, -240], [-130, -130], [-240, -130], [-240, -240]])
  // a larger park by the river, with two streets through it
  way({ leisure: 'park' }, [[370, 490], [590, 490], [590, 710], [370, 710], [370, 490]])
  // The coast runs with the sea on its right, as OpenStreetMap draws it: from the south edge round the bay to the east edge.
  const coast: [number, number][] = []
  for (let i = 0; i <= 52; i++) {
    const angle = ((200 - i * 2.5) * Math.PI) / 180
    coast.push([bayX + Math.cos(angle) * shore(angle), bayY + Math.sin(angle) * shore(angle)])
  }
  way({ natural: 'coastline' }, coast)
  // An island in the bay, its coast running the other way round, and the bridge to it.
  const islandX = radius * 0.56
  const islandY = -radius * 0.56
  const island: [number, number][] = []
  for (let i = 0; i <= 24; i++) {
    const angle = (i / 24) * 2 * Math.PI
    island.push([islandX + Math.cos(angle) * radius * 0.07, islandY + Math.sin(angle) * radius * 0.055])
  }
  island[island.length - 1] = island[0]
  way({ natural: 'coastline', place: 'island' }, island)
  way({ highway: 'residential', bridge: 'yes' }, [[radius * 0.4, -radius * 0.4], [islandX, islandY]])
  way({ highway: 'service' }, [[islandX - radius * 0.04, islandY], [islandX + radius * 0.04, islandY]])
  return JSON.stringify({ version: 0.6, generator: 'Laser Tools sample town', elements })
}
