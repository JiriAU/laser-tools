import { describe, expect, it } from 'vitest'
import type { FoundPlace } from '../src/renderer/src/core/places/search'
import {
  USED_PLACES_KEPT,
  type UsedPlace,
  foundFromUsed,
  readUsedPlaces,
  sameSpot,
  usedPlaceLabel,
  usedPlaceOf,
  withUsedPlace,
  withoutPlaceList,
  withoutUsedPlace
} from '../src/renderer/src/core/places/used'

const used = (name: string, lat: number, lon: number, more: Partial<UsedPlace> = {}): UsedPlace => ({ name, short: name, where: '', lat, lon, country: '', zone: '', ...more })
const opera: FoundPlace = { name: 'Sydney Opera House', short: 'Sydney', where: '2 Macquarie Street, Sydney, New South Wales, Australia', lat: -33.8572, lon: 151.21512, country: 'AU' }

describe('places used before', () => {
  it('puts a place used just now first, and keeps a spot once under its newest name', () => {
    const list = [used('Prague', 50.09, 14.42), used('Katoomba', -33.7139, 150.3119)]
    const next = withUsedPlace(list, used('Katoomba station', -33.71392, 150.31195))
    expect(next.map((p) => p.name)).toEqual(['Katoomba station', 'Prague'])
    expect(list).toHaveLength(2)
  })

  it('tells two addresses in one street apart, but not one spot typed twice', () => {
    expect(sameSpot({ lat: -33.7139, lon: 150.3119 }, { lat: -33.71395, lon: 150.31185 })).toBe(true)
    expect(sameSpot({ lat: -33.7139, lon: 150.3119 }, { lat: -33.7146, lon: 150.3115 })).toBe(false)
  })

  it('keeps a dozen, the one used longest ago making room', () => {
    let list: UsedPlace[] = []
    for (let i = 0; i < USED_PLACES_KEPT + 3; i++) list = withUsedPlace(list, used(`place ${i}`, i, i))
    expect(list).toHaveLength(USED_PLACES_KEPT)
    expect(list[0].name).toBe(`place ${USED_PLACES_KEPT + 2}`)
    expect(list.at(-1)?.name).toBe('place 3')
  })

  it('takes a place off the list', () => {
    const list = [used('Prague', 50.09, 14.42), used('Katoomba', -33.7139, 150.3119)]
    expect(withoutUsedPlace(list, { lat: 50.09, lon: 14.42 }).map((p) => p.name)).toEqual(['Katoomba'])
    expect(withoutUsedPlace(list, { lat: 1, lon: 1 })).toEqual(list)
  })

  it('fills in what a search said of the spot: where it lies, its country and its other name', () => {
    // a street map knows the full name; the chart's name comes from the search
    expect(usedPlaceOf({ name: ' Sydney Opera House ', lat: -33.8572, lon: 151.21512 }, [opera], [])).toEqual({
      name: 'Sydney Opera House',
      short: 'Sydney',
      where: '2 Macquarie Street, Sydney, New South Wales, Australia',
      lat: -33.8572,
      lon: 151.21512,
      country: 'AU',
      zone: ''
    })
    // a star map knows the chart's name and the time zone
    expect(usedPlaceOf({ name: 'Sydney', lat: -33.8572, lon: 151.21512, zone: 'Australia/Sydney', chart: true }, [opera], [])).toMatchObject({
      name: 'Sydney Opera House',
      short: 'Sydney',
      zone: 'Australia/Sydney'
    })
  })

  it('keeps a name that was changed by hand for both names, and a bare latitude and longitude without one', () => {
    expect(usedPlaceOf({ name: 'Where we met', lat: -33.8572, lon: 151.21512 }, [opera], [])).toMatchObject({ name: 'Where we met', short: 'Where we met', country: 'AU' })
    expect(usedPlaceOf({ name: 'Home', lat: -33.8572, lon: 151.21512, chart: true }, [opera], [])).toMatchObject({ name: 'Home', short: 'Home' })
    expect(usedPlaceOf({ name: '', lat: 10, lon: 20 }, [opera], [])).toEqual({ name: '', short: '', where: '', lat: 10, lon: 20, country: '', zone: '' })
  })

  it('keeps the time zone a spot was used with when a tool without one uses it again', () => {
    const list = [used('Sydney Opera House', -33.8572, 151.21512, { short: 'Sydney', where: 'Sydney, Australia', country: 'AU', zone: 'Australia/Sydney' })]
    expect(usedPlaceOf({ name: 'Sydney Opera House', lat: -33.8572, lon: 151.21512 }, [], list)).toEqual(list[0])
  })

  it('gives a place used before as a search would have found it, with its time zone when it has one', () => {
    const place = used('Sydney Opera House', -33.8572, 151.21512, { short: 'Sydney', where: 'Sydney, Australia', country: 'AU', zone: 'Australia/Sydney' })
    expect(foundFromUsed(place)).toEqual({ name: 'Sydney Opera House', short: 'Sydney', where: 'Sydney, Australia', lat: -33.8572, lon: 151.21512, country: 'AU', zone: 'Australia/Sydney' })
    expect('zone' in foundFromUsed(used('Prague', 50.09, 14.42))).toBe(false)
  })

  it('names a place in the list by its name and where it lies, or by its latitude and longitude', () => {
    expect(usedPlaceLabel(used('Prague', 50.09, 14.42, { where: 'Czechia' }))).toBe('Prague · Czechia')
    expect(usedPlaceLabel(used('Home', 50.09, 14.42))).toBe('Home')
    expect(usedPlaceLabel(used('', -33.8568, 151.2153))).toBe('33.86° S, 151.22° E')
  })

  it('reads the list as it was kept, leaving out what is no place', () => {
    const kept = [
      { name: 'Prague', short: 'Prague', where: 'Czechia', lat: 50.09, lon: 14.42, country: 'CZ', zone: 'Europe/Prague' },
      { name: 'Prague again', lat: 50.09, lon: 14.42 },
      { name: 'No position' },
      { name: 'Off the globe', lat: 91, lon: 0 },
      null,
      'junk',
      { name: 7, lat: -33.87, lon: 151.21 }
    ]
    expect(readUsedPlaces(kept)).toEqual([
      { name: 'Prague', short: 'Prague', where: 'Czechia', lat: 50.09, lon: 14.42, country: 'CZ', zone: 'Europe/Prague' },
      { name: '', short: '', where: '', lat: -33.87, lon: 151.21, country: '', zone: '' }
    ])
    expect(readUsedPlaces(undefined)).toEqual([])
    expect(readUsedPlaces({ places: [] })).toEqual([])
    expect(readUsedPlaces(Array.from({ length: 30 }, (_, i) => ({ name: `p${i}`, lat: i, lon: i })))).toHaveLength(USED_PLACES_KEPT)
  })
})

describe('settings from the time of the list of towns', () => {
  it('turns a town of the list into its position and name, and its time zone for the tool that needs one', () => {
    expect(withoutPlaceList({ placeId: 'perth-australia', lat: 1, lon: 2, placeName: '', radius: 800 })).toEqual({ lat: -31.95, lon: 115.86, placeName: 'Perth', radius: 800 })
    expect(withoutPlaceList({ placeId: 'prague-czechia', lat: 1, lon: 2, zone: 'Australia/Sydney', title: 'Our night' }, true)).toEqual({
      lat: 50.08,
      lon: 14.44,
      placeName: 'Prague',
      zone: 'Europe/Prague',
      title: 'Our night'
    })
  })

  it('leaves a latitude and longitude typed in as it is, and a town it does not know too', () => {
    expect(withoutPlaceList({ placeId: 'typed', lat: 10, lon: 20, placeName: 'Camp', zone: 'Asia/Tokyo' }, true)).toEqual({ lat: 10, lon: 20, placeName: 'Camp', zone: 'Asia/Tokyo' })
    expect(withoutPlaceList({ placeId: 'atlantis', lat: 10, lon: 20 })).toEqual({ lat: 10, lon: 20 })
    expect(withoutPlaceList({ placeId: 5, lat: 10, lon: 20 })).toEqual({ lat: 10, lon: 20 })
  })

  it('gives settings of today back as they are', () => {
    const settings = { lat: 10, lon: 20, placeName: 'Camp' }
    expect(withoutPlaceList(settings)).toBe(settings)
  })
})
