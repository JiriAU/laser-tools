/**
 * Places found by an address or a name: the answer of a Photon search server
 * (GeoJSON, one point a place, on OpenStreetMap data) read into names and
 * positions, a latitude and longitude typed or pasted as text, and the time
 * zone a found place is most likely in.
 */

import type { Place } from '../starmap/places'

export const SEARCH_CREDIT = 'Search by Photon (komoot), on data © OpenStreetMap contributors'

export interface FoundPlace {
  /** what it is called: a town, a landmark, or a street address with its town */
  name: string
  /** the name for a line of text on a chart: the town an address or a landmark is in, or the place itself */
  short: string
  /** where it lies, for telling places of one name apart: district, town, state, country */
  where: string
  /** north positive */
  lat: number
  /** east positive */
  lon: number
  /** the country as two capital letters, or '' when the server did not say */
  country: string
  /** its time zone, which only a place used before can bring: a search does not say it */
  zone?: string
}

/** Countries that write the house number before the street. */
const NUMBER_FIRST = new Set(['AU', 'NZ', 'US', 'CA', 'GB', 'IE', 'FR', 'LU', 'IN', 'ZA', 'SG', 'HK', 'MY', 'PH', 'TH', 'JP', 'CN', 'KR', 'IL', 'EG', 'NG', 'KE'])

const word = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** Whether what was typed starts with a house number, as an address does where the number comes first: "12 High Street", "8-12 High St", "4a Mill Lane". */
const startsWithNumber = (asked: string): boolean => /^\s*\d+[a-z]?(\s*[-/]\s*\d+[a-z]?)?[\s,]+\S/i.test(asked)

/**
 * The answer of a Photon server as places, the best match first. Throws a readable message on anything else.
 *
 * `asked` is what was searched for. The server lists the shops and offices at an address before
 * the address itself; when a house number was typed, it is the address that was meant, so plain
 * addresses then go before places that have a name of their own.
 */
export function parsePlaces(text: string, asked = ''): FoundPlace[] {
  let json: { features?: unknown }
  try {
    json = JSON.parse(text) as { features?: unknown }
  } catch {
    throw new Error('The search server gave an answer that could not be read.')
  }
  if (!json || !Array.isArray(json.features)) throw new Error('The search server gave an answer that could not be read.')
  const places: FoundPlace[] = []
  const plain: FoundPlace[] = []
  const seen = new Set<string>()
  for (const f of json.features as { geometry?: { type?: unknown; coordinates?: unknown }; properties?: Record<string, unknown> }[]) {
    const at = f?.geometry?.type === 'Point' && Array.isArray(f.geometry.coordinates) ? (f.geometry.coordinates as unknown[]) : null
    const lon = at ? at[0] : null
    const lat = at ? at[1] : null
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
    const p = f.properties ?? {}
    const country = word(p.countrycode).toUpperCase()
    const street = word(p.street)
    const number = word(p.housenumber)
    const address = street && number ? (NUMBER_FIRST.has(country) ? `${number} ${street}` : `${street} ${number}`) : street
    const town = word(p.city) || word(p.district) || word(p.locality)
    const kind = word(p.type)
    const own = word(p.name)
    // a house has no name of its own: its address stands for it
    const called = own || address || town || word(p.county) || word(p.state) || word(p.country)
    if (!called) continue
    // a house, a street or a landmark lies in a town; a suburb, a town or a state stands for itself
    const inTown = (kind === 'house' || kind === 'street' || kind === 'other' || kind === '') && town !== '' && town !== called
    // a landmark that has its town in its name does not get it twice
    const named = inTown && !(own !== '' && called.includes(town))
    const name = named ? `${called}, ${town}` : called
    const short = inTown ? town : called
    const parts = [own && address && address !== own ? address : '', word(p.district), word(p.city), word(p.state), word(p.country)]
    const where = parts.filter((part, i) => part && part !== called && !(named && part === town) && parts.indexOf(part) === i).join(', ')
    const key = `${name}|${where}`
    if (seen.has(key)) continue
    seen.add(key)
    const place = { name, short, where, lat, lon, country }
    if (own === '' && address !== '' && number !== '') plain.push(place)
    places.push(place)
  }
  return startsWithNumber(asked) && plain.length > 0 ? [...plain, ...places.filter((place) => !plain.includes(place))] : places
}

/**
 * A latitude and longitude given as text, as a map site shows them: "-33.8568, 151.2153",
 * "33.8568° S, 151.2153° E" or "33.8568 S 151.2153 E". Null when the text is anything else, so
 * that an address with numbers in it is never taken for one.
 */
export function latLonFromText(text: string): { lat: number; lon: number } | null {
  const m = /^\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSns])?\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([EWew])?\s*$/.exec(text)
  if (!m) return null
  let lat = Number(m[1])
  let lon = Number(m[3])
  if (m[2] && m[2].toUpperCase() === 'S') lat = -Math.abs(lat)
  if (m[4] && m[4].toUpperCase() === 'W') lon = -Math.abs(lon)
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
}

/** Kilometres between two points on the earth, along its surface. */
export function kilometresBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export interface ZoneGuess {
  /** IANA time zone */
  zone: string
  /** the listed town it was taken from; null when the country has one time zone only, which needs no guess */
  from: string | null
}

/**
 * The time zone a found place is most likely in. A country with one time zone gives it straight
 * away. In a country with several, the nearest town of the list that lies in the country stands
 * in, which is right except near the line between two zones: `from` names that town, so the
 * user can be asked to check. Null when there is nothing to go by.
 *
 * `countryZones` is what the computer knows of the country's time zones (zonesOfCountry), or null.
 */
export function zoneFor(at: { lat: number; lon: number }, countryZones: string[] | null, towns: Place[]): ZoneGuess | null {
  if (countryZones && countryZones.length === 1) return { zone: countryZones[0], from: null }
  const nearest = (among: Place[]): { town: Place; km: number } | null => {
    let best: { town: Place; km: number } | null = null
    for (const town of among) {
      const km = kilometresBetween(at, town)
      if (!best || km < best.km) best = { town, km }
    }
    return best
  }
  const inCountry = countryZones ? nearest(towns.filter((town) => countryZones.includes(town.zone))) : null
  if (inCountry) return { zone: inCountry.town.zone, from: inCountry.town.name }
  // with no town of the country to go by, only a town close by says anything
  const near = nearest(towns)
  return near && near.km <= 300 ? { zone: near.town.zone, from: near.town.name } : null
}

/** The time zones of a country (two letters), as this computer knows them; null when it does not. */
export function zonesOfCountry(country: string): string[] | null {
  if (!/^[A-Z]{2}$/.test(country)) return null
  try {
    const locale = new Intl.Locale(`und-${country}`) as Intl.Locale & { getTimeZones?: () => string[] | undefined; timeZones?: string[] }
    const zones = locale.getTimeZones?.() ?? locale.timeZones
    return Array.isArray(zones) && zones.length > 0 ? zones : null
  } catch {
    return null
  }
}
