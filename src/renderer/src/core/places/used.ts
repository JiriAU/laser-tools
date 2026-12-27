/**
 * The places maps were made of before, kept so that one can be picked again without
 * searching for it, and the way out of the list of towns the map tools once offered.
 */

import { PLACES, describeLatLon } from '../starmap/places'
import type { FoundPlace } from './search'

/** A place a map was made of. */
export interface UsedPlace {
  /** what it was called when it was used; '' for a bare latitude and longitude */
  name: string
  /** the name for a line of text on a chart (see FoundPlace) */
  short: string
  /** where it lies, as the search said; '' when it was not found by a search */
  where: string
  lat: number
  lon: number
  /** the country as two capital letters, or '' */
  country: string
  /** its time zone, when a tool that needs one used the place; '' otherwise */
  zone: string
}

/** How many places are kept. The one used longest ago makes room for a new one. */
export const USED_PLACES_KEPT = 12

/** Whether two positions are the same spot: within some twenty metres of each other. */
export function sameSpot(a: { lat: number; lon: number }, b: { lat: number; lon: number }): boolean {
  return Math.abs(a.lat - b.lat) < 0.0002 && Math.abs(a.lon - b.lon) < 0.0002
}

/** The list with a place used just now at its head. The same spot is kept once, under its newest name. */
export function withUsedPlace(list: readonly UsedPlace[], place: UsedPlace): UsedPlace[] {
  return [place, ...list.filter((p) => !sameSpot(p, place))].slice(0, USED_PLACES_KEPT)
}

/** The list without a place. */
export function withoutUsedPlace(list: readonly UsedPlace[], place: { lat: number; lon: number }): UsedPlace[] {
  return list.filter((p) => !sameSpot(p, place))
}

/**
 * A place as it goes on the list, from what a tool knows of it when it makes its map: a
 * position, the name in the tool's box, and the time zone if the tool has one.
 *
 * `found` are the places a search gave in this run of the app, and `list` the places used
 * before. One of them at the same spot fills in what the tool does not keep: where the place
 * lies, its country and its other name. A tool that names a place for a chart (`chart`) has
 * its short name; the others have its full one.
 */
export function usedPlaceOf(
  spot: { name: string; lat: number; lon: number; zone?: string; chart?: boolean },
  found: readonly FoundPlace[],
  list: readonly UsedPlace[]
): UsedPlace {
  const name = spot.name.trim()
  const known = found.find((p) => sameSpot(p, spot)) ?? list.find((p) => sameSpot(p, spot))
  const before = list.find((p) => sameSpot(p, spot))
  const other = (mine: 'name' | 'short', theirs: 'name' | 'short'): string => (known && known[mine] === name ? known[theirs] : name)
  return {
    name: spot.chart ? other('short', 'name') : name,
    short: spot.chart ? name : other('name', 'short'),
    where: known?.where ?? '',
    lat: spot.lat,
    lon: spot.lon,
    country: known?.country ?? '',
    zone: spot.zone ?? before?.zone ?? ''
  }
}

/** A place used before as a search would have found it. */
export function foundFromUsed(place: UsedPlace): FoundPlace {
  return { name: place.name, short: place.short, where: place.where, lat: place.lat, lon: place.lon, country: place.country, ...(place.zone ? { zone: place.zone } : {}) }
}

/** What a place is called in the list: its name and where it lies, or its latitude and longitude. */
export function usedPlaceLabel(place: UsedPlace): string {
  if (!place.name) return describeLatLon(place.lat, place.lon)
  return place.where ? `${place.name} · ${place.where}` : place.name
}

const word = (v: unknown): string => (typeof v === 'string' ? v : '')

/** The list as it was kept, with anything that is not a place left out. */
export function readUsedPlaces(saved: unknown): UsedPlace[] {
  if (!Array.isArray(saved)) return []
  const out: UsedPlace[] = []
  for (const p of saved as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') continue
    const { lat, lon } = p
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
    if (out.some((o) => sameSpot(o, { lat, lon }))) continue
    out.push({ name: word(p.name), short: word(p.short) || word(p.name), where: word(p.where), lat, lon, country: word(p.country), zone: word(p.zone) })
  }
  return out.slice(0, USED_PLACES_KEPT)
}

/**
 * Settings of a map tool written by a version of the app that offered a list of towns: the
 * setting `placeId` named a town of the list, or said 'typed' for a latitude and longitude.
 * The town becomes what the list said of it, a position with a name (and a time zone, for the
 * tool that needs one), and `placeId` goes. Settings without it come back as they are.
 */
export function withoutPlaceList(saved: Record<string, unknown>, zone = false): Record<string, unknown> {
  if (!('placeId' in saved)) return saved
  const { placeId, ...rest } = saved
  const town = PLACES.find((p) => p.id === placeId)
  if (!town) return rest
  return { ...rest, lat: town.lat, lon: town.lon, placeName: town.name, ...(zone ? { zone: town.zone } : {}) }
}
