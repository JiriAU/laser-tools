import { describe, expect, it } from 'vitest'
import { kilometresBetween, latLonFromText, parsePlaces, zoneFor } from '../src/renderer/src/core/places/search'
import { PLACES } from '../src/renderer/src/core/starmap/places'
import { LONGEST_ADDRESS, mapFetch } from '../src/shared/map'

/** A place as a Photon server gives it. */
const feature = (lon: number, lat: number, properties: Record<string, unknown>): unknown => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties })
const answer = (...features: unknown[]): string => JSON.stringify({ type: 'FeatureCollection', features })

describe('the search for a place', () => {
  it('asks the search server for what was typed, tidied, and keeps the answer under it', () => {
    const f = mapFetch({ kind: 'address', text: '  12 Katoomba   Street, Katoomba NSW ' })
    expect(f.method).toBe('GET')
    expect(f.body).toBeUndefined()
    expect(f.url).toBe('https://photon.komoot.io/api/?q=12%20Katoomba%20Street%2C%20Katoomba%20NSW&limit=8&lang=en')
    expect(f.key).toBe('address 12 katoomba street, katoomba nsw')
    // what is typed cannot reach another address of the server, or another server
    expect(mapFetch({ kind: 'address', text: 'a&limit=999#/../x?y' }).url).toBe('https://photon.komoot.io/api/?q=a%26limit%3D999%23%2F..%2Fx%3Fy&limit=8&lang=en')
  })

  it('refuses nothing typed, a single letter and a text far too long', () => {
    expect(() => mapFetch({ kind: 'address', text: '   ' })).toThrow(/Type an address/)
    expect(() => mapFetch({ kind: 'address', text: 'a' })).toThrow(/Type an address/)
    expect(() => mapFetch({ kind: 'address', text: 'x'.repeat(LONGEST_ADDRESS + 1) })).toThrow(/too long/)
    expect(() => mapFetch({ kind: 'address', text: 5 } as never)).toThrow(/Type an address/)
  })
})

describe('places found', () => {
  it('reads a town as itself, with where it lies', () => {
    const [town] = parsePlaces(answer(feature(150.3119, -33.7139, { name: 'Katoomba', type: 'city', state: 'New South Wales', country: 'Australia', countrycode: 'AU', postcode: '2780' })))
    expect(town).toEqual({ name: 'Katoomba', short: 'Katoomba', where: 'New South Wales, Australia', lat: -33.7139, lon: 150.3119, country: 'AU' })
  })

  it('names a house by its address and its town, the number where the country puts it', () => {
    const [house, haus] = parsePlaces(
      answer(
        feature(150.31, -33.71, { type: 'house', housenumber: '12', street: 'Katoomba Street', city: 'Katoomba', state: 'New South Wales', country: 'Australia', countrycode: 'AU' }),
        feature(13.38, 52.51, { type: 'house', housenumber: '2', street: 'Unter den Linden', district: 'Mitte', city: 'Berlin', country: 'Germany', countrycode: 'DE' })
      )
    )
    expect(house.name).toBe('12 Katoomba Street, Katoomba')
    expect(house.short).toBe('Katoomba')
    expect(house.where).toBe('New South Wales, Australia')
    expect(haus.name).toBe('Unter den Linden 2, Berlin')
    expect(haus.where).toBe('Mitte, Germany')
  })

  it('names a landmark by its own name, and gives a chart the town it is in', () => {
    const [opera] = parsePlaces(
      answer(feature(151.2153, -33.8568, { name: 'Sydney Opera House', type: 'house', street: 'Macquarie Street', housenumber: '2', district: 'Sydney', city: 'Sydney', state: 'New South Wales', country: 'Australia', countrycode: 'au' }))
    )
    // the town is in the name already, so it is not said twice
    expect(opera.name).toBe('Sydney Opera House')
    expect(opera.short).toBe('Sydney')
    expect(opera.where).toBe('2 Macquarie Street, Sydney, New South Wales, Australia')
    expect(opera.country).toBe('AU')
  })

  it('lets a suburb stand for itself', () => {
    const [bondi] = parsePlaces(answer(feature(151.27, -33.89, { name: 'Bondi Beach', type: 'district', city: 'Sydney', state: 'New South Wales', country: 'Australia', countrycode: 'AU' })))
    expect(bondi.name).toBe('Bondi Beach')
    expect(bondi.short).toBe('Bondi Beach')
    expect(bondi.where).toBe('Sydney, New South Wales, Australia')
  })

  it('leaves out what has no position or no name, and what is there twice', () => {
    const katoomba = feature(150.31, -33.71, { name: 'Katoomba', type: 'city', country: 'Australia', countrycode: 'AU' })
    const places = parsePlaces(
      answer(
        katoomba,
        katoomba,
        feature(150.31, -133.71, { name: 'Nowhere' }),
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [] }, properties: { name: 'An area' } },
        { type: 'Feature', properties: { name: 'No geometry' } },
        feature(1, 2, {}),
        null
      )
    )
    expect(places.map((p) => p.name)).toEqual(['Katoomba'])
  })

  it('puts the address before the shops at it, when a house number was typed', () => {
    // as the server answers for "12 Katoomba Street, Katoomba NSW": the shops in the building first
    const shops = answer(
      feature(150.312, -33.7129, { name: 'Gazi Pizza & Pide', type: 'house', housenumber: '8-12', street: 'Katoomba Street', city: 'Katoomba', state: 'New South Wales', country: 'Australia', countrycode: 'AU' }),
      feature(150.312, -33.7128, { name: 'Savoy Cafe', type: 'house', housenumber: '8-12', street: 'Katoomba Street', city: 'Katoomba', state: 'New South Wales', country: 'Australia', countrycode: 'AU' }),
      feature(150.3121, -33.7128, { type: 'house', housenumber: '8-12', street: 'Katoomba Street', city: 'Katoomba', state: 'New South Wales', country: 'Australia', countrycode: 'AU' })
    )
    expect(parsePlaces(shops, '12 Katoomba Street, Katoomba NSW').map((p) => p.name)).toEqual(['8-12 Katoomba Street, Katoomba', 'Gazi Pizza & Pide, Katoomba', 'Savoy Cafe, Katoomba'])
    expect(parsePlaces(shops, ' 8-12 Katoomba St')[0].name).toBe('8-12 Katoomba Street, Katoomba')
    // a name was typed: the order is the server's
    expect(parsePlaces(shops, 'pizza Katoomba Street')[0].name).toBe('Gazi Pizza & Pide, Katoomba')
    expect(parsePlaces(shops)[0].name).toBe('Gazi Pizza & Pide, Katoomba')
    // numbers that are no house number: a year, a route
    expect(parsePlaces(shops, '2000')[0].name).toBe('Gazi Pizza & Pide, Katoomba')
  })

  it('finds nothing in an answer with no places, and says so plainly for anything else', () => {
    expect(parsePlaces(answer())).toEqual([])
    expect(() => parsePlaces('<html>busy</html>')).toThrow(/could not be read/)
    expect(() => parsePlaces('{"message":"error"}')).toThrow(/could not be read/)
  })
})

describe('a latitude and longitude as text', () => {
  it('is read as a map site shows it', () => {
    expect(latLonFromText('-33.8568, 151.2153')).toEqual({ lat: -33.8568, lon: 151.2153 })
    expect(latLonFromText('  -33.8568 151.2153 ')).toEqual({ lat: -33.8568, lon: 151.2153 })
    expect(latLonFromText('33.8568° S, 151.2153° E')).toEqual({ lat: -33.8568, lon: 151.2153 })
    expect(latLonFromText('50.08 N 14.42 E')).toEqual({ lat: 50.08, lon: 14.42 })
    expect(latLonFromText('40.71n;74.01w')).toEqual({ lat: 40.71, lon: -74.01 })
    expect(latLonFromText('50, 14')).toEqual({ lat: 50, lon: 14 })
  })

  it('is not seen in an address, or in numbers that are no place on the earth', () => {
    expect(latLonFromText('12 Katoomba Street')).toBeNull()
    expect(latLonFromText('Unit 5 12 Smith Street')).toBeNull()
    expect(latLonFromText('2780')).toBeNull()
    expect(latLonFromText('91, 10')).toBeNull()
    expect(latLonFromText('10, 181')).toBeNull()
    expect(latLonFromText('')).toBeNull()
  })
})

describe('the time zone of a place found', () => {
  const AUSTRALIA = ['Antarctica/Macquarie', 'Australia/Adelaide', 'Australia/Brisbane', 'Australia/Broken_Hill', 'Australia/Darwin', 'Australia/Eucla', 'Australia/Hobart', 'Australia/Lindeman', 'Australia/Lord_Howe', 'Australia/Melbourne', 'Australia/Perth', 'Australia/Sydney']

  it('is the only one of a country that has one', () => {
    expect(zoneFor({ lat: 50.08, lon: 14.42 }, ['Europe/Prague'], PLACES)).toEqual({ zone: 'Europe/Prague', from: null })
    // even far from any town of the list
    expect(zoneFor({ lat: -21.2, lon: -159.8 }, ['Pacific/Rarotonga'], PLACES)).toEqual({ zone: 'Pacific/Rarotonga', from: null })
  })

  it('is that of the nearest listed town of the country, where the country has several', () => {
    expect(zoneFor({ lat: -33.71, lon: 150.31 }, AUSTRALIA, PLACES)?.zone).toBe('Australia/Sydney')
    expect(zoneFor({ lat: -31.95, lon: 115.9 }, AUSTRALIA, PLACES)).toEqual({ zone: 'Australia/Perth', from: 'Perth' })
    // Tweed Heads is in New South Wales, a few kilometres from the Gold Coast in Queensland: the guess is wrong
    // there, which is why the town it was taken from is named and the user is asked to check
    expect(zoneFor({ lat: -28.18, lon: 153.54 }, AUSTRALIA, PLACES)).toEqual({ zone: 'Australia/Brisbane', from: 'Gold Coast' })
  })

  it('goes by a town close by when the country is not known, and gives up far from any', () => {
    expect(zoneFor({ lat: -33.9, lon: 151.2 }, null, PLACES)).toEqual({ zone: 'Australia/Sydney', from: 'Sydney' })
    expect(zoneFor({ lat: -48, lon: -123 }, null, PLACES)).toBeNull()
    // a country whose zones no listed town has: the nearest town says something only when it is close
    expect(zoneFor({ lat: -48, lon: -123 }, ['Nowhere/One', 'Nowhere/Two'], PLACES)).toBeNull()
  })

  it('measures along the earth', () => {
    expect(kilometresBetween({ lat: -33.87, lon: 151.21 }, { lat: -37.81, lon: 144.96 })).toBeGreaterThan(700)
    expect(kilometresBetween({ lat: -33.87, lon: 151.21 }, { lat: -37.81, lon: 144.96 })).toBeLessThan(720)
    expect(kilometresBetween({ lat: 10, lon: 20 }, { lat: 10, lon: 20 })).toBe(0)
  })
})
