import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { homePlace } from '../../core/starmap/places'
import type { Projection } from '../../core/starmap/sky'

export interface StarMapSettings {
  /** a place of the list by its id, or 'typed' for a latitude and longitude typed in */
  placeId: string
  lat: number
  lon: number
  /** what a place typed in is called on the chart, as it was found by its address or typed; '' for none */
  placeName: string
  /** time zone of a place typed in */
  zone: string
  /** as YYYY-MM-DD and HH:MM, on the clocks of the place */
  date: string
  time: string
  diameter: number
  projection: Projection
  faintest: number
  smallest: number
  largest: number
  ring: number
  lines: boolean
  lineWidth: number
  lineGap: number
  constellationNames: boolean
  nameHeight: number
  starNames: boolean
  starNameHeight: number
  cardinal: boolean
  cardinalHeight: number
  title: string
  placeLine: boolean
  dateLine: boolean
  textHeight: number
  fontId: string
  fontLabel: string
  engrave: 'stars' | 'sky'
  cut: 'none' | 'circle' | 'rectangle'
  cutMargin: number
}

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const today = new Date()
const two = (n: number): string => String(n).padStart(2, '0')

export const STAR_MAP_DEFAULTS: StarMapSettings = {
  placeId: homePlace(zone).id,
  lat: homePlace(zone).lat,
  lon: homePlace(zone).lon,
  placeName: '',
  zone: zone || 'Australia/Sydney',
  date: `${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}`,
  time: '21:00',
  diameter: 200,
  projection: 'stereographic',
  faintest: 5,
  smallest: 0.35,
  largest: 3,
  ring: 1.5,
  lines: true,
  lineWidth: 0.3,
  lineGap: 0.6,
  constellationNames: false,
  nameHeight: 2.5,
  starNames: false,
  starNameHeight: 2,
  cardinal: true,
  cardinalHeight: 4,
  title: 'The night sky',
  placeLine: true,
  dateLine: true,
  textHeight: 5,
  fontId: '',
  fontLabel: '',
  engrave: 'stars',
  cut: 'none',
  cutMargin: 4
}

export const useStarMap = create<StarMapSettings & { patch(p: Partial<StarMapSettings>): void }>()(
  persist(
    (set) => ({
      ...STAR_MAP_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:star-map', version: 1 }
  )
)
