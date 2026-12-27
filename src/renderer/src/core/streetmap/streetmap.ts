/**
 * A street map for engraving: OpenStreetMap streets round a place, main roads
 * wider, clipped to a circle, a rectangle, a heart or an outline of one's
 * own. Water and parks can be filled areas. Either the streets are engraved,
 * or they are left standing and the ground round them is engraved.
 *
 * The map is one sheet, or a stack of sheets: a whole one underneath for the
 * water, and on it the land with the streets, the water cut out of it. A
 * sheet for the parks can lie between the two, and then the parks are cut
 * out of the land as well.
 *
 * Sizes on the map are millimetres, y downward, the map's top left at 0, 0.
 */

import type { Pt } from '../bezier/cubic'
import { type Region, type Ring, circle, evenOddRegion, grow, linesWithin, outward, overlap, piecesOf, regionArea, regionBounds, strokeAll, subtract, unite } from '../shape/region'
import type { Rect } from '../svg/types'
import { type LatLon, type MapArea, type MapData, ROAD_CLASSES, type RoadClass } from './osm'
import { seaWithin } from './sea'

export type MapShape = 'circle' | 'rectangle' | 'heart' | 'outline'
export type MapMode = 'streets' | 'ground'
/** One engraved sheet, or sheets to stack with the water cut out. */
export type MapMake = 'sheet' | 'stack'

export interface StreetMapOptions {
  centre: LatLon
  /** metres from the centre to the map's left and right edges */
  radius: number
  shape: MapShape
  /** across, in mm */
  width: number
  /** top to bottom, for a rectangle */
  height: number
  /** an outline of one's own, any size: it is fitted to the width */
  outline: Region | null
  /** line width of each kind of street in mm; 0 leaves it out */
  widths: Record<RoadClass, number>
  river: number
  rail: number
  water: boolean
  parks: boolean
  mode: MapMode
  /** a ring engraved round the inside of the edge; 0 for none */
  border: number
  make: MapMake
  /** in a stack: a sheet of their own for the parks, between the water and the streets */
  parkSheet: boolean
  /**
   * in a stack: how wide the sheet stays under a street that crosses water, or
   * a park that is cut out, in mm; 0 cuts streets away with what they cross
   */
  bridge: number
  /** in a stack: loose pieces and holes smaller than this are left out, in mm² */
  smallest: number
}

export const STREET_WIDTHS: Record<RoadClass, number> = { motorway: 1.4, primary: 1.1, secondary: 0.8, street: 0.55, minor: 0.35, path: 0 }

/** One sheet of a stack. */
export interface MapSheet {
  id: 'base' | 'parks' | 'streets'
  /** the sheet as it is cut: its outlines, and holes for what shows through from below */
  region: Region
  /** where the sheet above lies on this one, to score: its edges, but for those that are this sheet's own */
  guide: Pt[][]
  /** how many loose pieces the sheet comes in */
  pieces: number
}

export interface StreetMap {
  /** the map's outline, to cut */
  shape: Region
  /** engraved: the streets (or the ground round them), rivers, railways and the border; in a stack, on the sheet with the streets */
  engrave: Region
  /** engraved as separate layers, so they can be lighter */
  water: Region
  parks: Region
  /** the sheets of a stack, from the one underneath up; none for a single sheet */
  sheets: MapSheet[]
  bounds: Rect
  /** metres on the ground to one millimetre of map */
  scale: number
  warnings: string[]
}

function heartRing(width: number): Ring {
  const pts: Ring = []
  for (let i = 0; i < 240; i++) {
    const t = (i / 240) * 2 * Math.PI
    pts.push({ x: 16 * Math.sin(t) ** 3, y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) })
  }
  const b = regionBounds([pts])!
  const k = width / b.width
  return pts.map((p) => ({ x: (p.x - b.x) * k, y: (p.y - b.y) * k }))
}

/** The map's outline, its top left at 0, 0. */
export function mapOutline(o: Pick<StreetMapOptions, 'shape' | 'width' | 'height' | 'outline'>): Region {
  const w = o.width
  if (o.shape === 'circle') return [circle(w / 2, w / 2, w / 2, 0.02)]
  if (o.shape === 'heart') return [heartRing(w)]
  if (o.shape === 'outline') {
    const b = o.outline ? regionBounds(o.outline) : null
    if (!o.outline || !b || regionArea(o.outline) <= 0) throw new Error('Open an SVG file with the outline to fill with the map.')
    const k = w / b.width
    return o.outline.map((ring) => ring.map((p) => ({ x: (p.x - b.x) * k, y: (p.y - b.y) * k })))
  }
  return [
    [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: o.height },
      { x: 0, y: o.height }
    ]
  ]
}

/**
 * The map's outline as it lies on the ground: closed lines in metres east and north of the
 * map's centre, for showing on a map of the place what the street map will hold. Empty while
 * there is no outline to go by (an outline of one's own that is not opened yet).
 */
export function outlineOnGround(o: Pick<StreetMapOptions, 'shape' | 'width' | 'height' | 'outline' | 'radius'>): { east: number; north: number }[][] {
  if (!(o.width > 0) || !(o.radius > 0) || (o.shape === 'rectangle' && !(o.height > 0))) return []
  let shape: Region
  try {
    shape = mapOutline(o)
  } catch {
    return []
  }
  const frame = regionBounds(shape)
  if (!frame) return []
  // as makeStreetMap lays the ground into the frame
  const metresPerMm = (2 * o.radius) / o.width
  const cx = frame.x + frame.width / 2
  const cy = frame.y + frame.height / 2
  return shape.map((ring) => ring.map((p) => ({ east: (p.x - cx) * metresPerMm, north: (cy - p.y) * metresPerMm })))
}

/** From latitude and longitude to the map's millimetres, the centre in the middle of `frame`. */
export function projection(centre: LatLon, mmPerMetre: number, frame: Rect): (p: LatLon) => Pt {
  const kx = 111_320 * Math.cos((centre.lat * Math.PI) / 180) * mmPerMetre
  const ky = 111_320 * mmPerMetre
  const cx = frame.x + frame.width / 2
  const cy = frame.y + frame.height / 2
  return (p) => ({ x: cx + (p.lon - centre.lon) * kx, y: cy - (p.lat - centre.lat) * ky })
}

/** Whether any of the points lies within `reach` of the frame. */
function reaches(lines: Pt[][], frame: Rect, reach: number): boolean {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const line of lines) {
    for (const p of line) {
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y)
      maxY = Math.max(maxY, p.y)
    }
  }
  return maxX >= frame.x - reach && minX <= frame.x + frame.width + reach && maxY >= frame.y - reach && minY <= frame.y + frame.height + reach
}

/** Only lines with a point near the frame, to keep the work down. */
function near(lines: Pt[][], frame: Rect, reach: number): Pt[][] {
  return lines.filter((line) => reaches([line], frame, reach))
}

/**
 * What areas near the frame cover together. Each is filled by itself, its
 * holes left open, before they are joined: a harbour drawn as a whole and
 * again as its bays is water once, not water twice over and so none at all.
 */
function areasNear(areas: MapArea[], at: (p: LatLon) => Pt, frame: Rect, reach: number): Region {
  const simple: Ring[] = []
  const withHoles: Region[] = []
  for (const area of areas) {
    const rings = area.map((ring) => ring.map(at)).filter((ring) => ring.length >= 3)
    if (rings.length === 0 || !reaches(rings, frame, reach)) continue
    if (rings.length === 1) simple.push(outward(rings[0]))
    else withHoles.push(evenOddRegion(rings))
  }
  return unite(simple, ...withHoles)
}

/** Loose pieces and holes smaller than `smallest` left out. */
function tidy(region: Region, smallest: number): Region {
  if (!(smallest > 0)) return region
  const kept: Ring[] = []
  for (const piece of piecesOf(region)) {
    if (regionArea([piece[0]]) < smallest) continue
    kept.push(piece[0], ...piece.slice(1).filter((hole) => regionArea([hole]) >= smallest))
  }
  return kept
}

/** The edges of `above` that lie on `below` away from its own edges, as lines to score. */
function guideLines(above: Region, below: Region): Pt[][] {
  const edges = above.filter((ring) => ring.length >= 3).map((ring) => [...ring, ring[0]])
  return linesWithin(edges, grow(below, -0.15)).filter((line) => line.length >= 2)
}

/** How much wider than a street the sheet stays under it where it crosses water, so that the street has wood on both sides. */
const BESIDE_A_BRIDGE = 1

export function makeStreetMap(data: MapData, o: StreetMapOptions): StreetMap {
  if (!(o.width > 0) || (o.shape === 'rectangle' && !(o.height > 0))) throw new Error('Give the map a size.')
  if (!(o.radius > 0)) throw new Error('Give the area of the map.')
  const warnings: string[] = []
  const shape = mapOutline(o)
  const frame = regionBounds(shape)!
  const mmPerMetre = o.width / 2 / o.radius
  const at = projection(o.centre, mmPerMetre, frame)
  const fine = 0.01
  const reach = 5
  const stack = o.make === 'stack'
  const inner = o.border > 0 ? grow(shape, -o.border) : shape
  const ring = o.border > 0 ? subtract(shape, inner) : []

  // the streets, each kind at its width, and what of the sheet stays under those that cross water in a stack
  const strokes: Region[] = []
  const bridges: Region[] = []
  const drawn = (lines: { line: LatLon[]; tunnel?: boolean }[], w: number): void => {
    if (!(w > 0)) return
    const all = near(lines.map((l) => l.line.map(at)), frame, reach)
    if (all.length) strokes.push(strokeAll(all, false, w, 'round', true, fine))
    if (!stack || !(o.bridge > 0)) return
    const above = near(lines.filter((l) => !l.tunnel).map((l) => l.line.map(at)), frame, reach)
    if (above.length) bridges.push(strokeAll(above, false, Math.max(o.bridge, w + BESIDE_A_BRIDGE), 'round', true, fine))
  }
  for (const cls of ROAD_CLASSES) drawn(data.roads.filter((r) => r.cls === cls), o.widths[cls])
  // in a stack the rivers are cut out with the rest of the water
  if (!stack) drawn(data.rivers, o.river)
  drawn(data.rail, o.rail)
  const lines = overlap(unite(...strokes), inner)

  // the sea one millimetre beyond the map, so that its made-up edges lie outside
  const sea = seaWithin(near(data.coast.map((l) => l.map(at)), frame, reach), { x: frame.x - 1, y: frame.y - 1, width: frame.width + 2, height: frame.height + 2 })
  const wet = (): Region => unite(areasNear(data.water, at, frame, reach), sea.region)
  const green = (): Region => areasNear(data.parks, at, frame, reach)
  if (!sea.whole && (stack || o.water)) warnings.push('The coast stops inside the map, where the map data ends, so the sea could not be told from the land everywhere: fetch the streets again.')

  let engrave: Region
  let water: Region = []
  let parks: Region = []
  const sheets: MapSheet[] = []
  if (stack) {
    const smallest = Math.max(0, o.smallest)
    const streams = o.river > 0 ? near(data.rivers.filter((r) => !r.tunnel).map((r) => r.line.map(at)), frame, reach) : []
    const cutOut = overlap(unite(wet(), streams.length ? strokeAll(streams, false, o.river, 'round', true, fine) : []), inner)
    const crossings = overlap(unite(...bridges), inner)
    const land = subtract(inner, cutOut)
    const parkland = o.parkSheet ? overlap(green(), land) : []
    // the sheet with the streets: the land, less the parks when they have a sheet, and the streets across both
    const top = tidy(unite(subtract(land, parkland), crossings, ring), smallest)
    // the sheet for the parks is the land whole, and it carries the bridges too, so that they are as thick as the land
    const middle = o.parkSheet ? tidy(unite(land, crossings, ring), smallest) : null
    const face = overlap(top, inner)
    parks = !o.parkSheet && o.parks ? overlap(green(), face) : []
    if (o.mode === 'ground') {
      engrave = unite(subtract(face, unite(lines, parks)), ring)
      parks = []
    } else engrave = unite(overlap(lines, face), ring)

    const under = middle ?? top
    sheets.push({ id: 'base', region: shape, guide: guideLines(under, shape), pieces: piecesOf(shape).length })
    if (middle) sheets.push({ id: 'parks', region: middle, guide: guideLines(top, middle), pieces: piecesOf(middle).length })
    sheets.push({ id: 'streets', region: top, guide: [], pieces: piecesOf(top).length })

    if (regionArea(cutOut) <= 0) warnings.push('No water falls inside the map, so nothing is cut out of the streets: a single sheet does the same.')
    else if (regionArea(top) <= regionArea(ring) + 0.01) warnings.push('The whole map is water: look at the place and the area.')
    if (o.parkSheet && regionArea(parkland) <= 0) warnings.push('No park falls inside the map: the sheet for the parks is the same as the one with the streets.')
    const loose = piecesOf(top)
    if (loose.some((piece) => regionArea(piece) < 20)) warnings.push('The sheet with the streets has small loose pieces: glue them on their scored places.')
  } else {
    water = o.water ? overlap(wet(), inner) : []
    parks = o.parks ? subtract(overlap(green(), inner), water) : []
    if (o.mode === 'ground') {
      // the streets stand: the ground between them is engraved, water and parks with it
      engrave = unite(subtract(inner, unite(lines, water, parks)), ring)
      water = []
      parks = []
    } else engrave = unite(lines, ring)
  }

  if (regionArea(lines) <= 0) warnings.push('No streets fall inside the map: look at the place and the area.')
  const thinnest = Math.min(...ROAD_CLASSES.map((c) => o.widths[c]).filter((w) => w > 0))
  if (o.mode === 'ground' && thinnest < 0.3) warnings.push('Streets under 0.3 mm wide may burn away when the ground round them is engraved.')
  if (mmPerMetre * 1000 < 15 && o.widths.minor > 0) warnings.push('At this scale the small streets crowd together: leave them out or make the map larger.')
  return { shape, engrave, water, parks, sheets, bounds: frame, scale: 1 / mmPerMetre, warnings }
}
