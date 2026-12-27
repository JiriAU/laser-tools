import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { withoutPlaceList } from '../../core/places/used'
import { homePlace } from '../../core/starmap/places'
import type { Projection } from '../../core/starmap/sky'

export interface StarMapSettings {
  /** where the sky is seen from */
  lat: number
  lon: number
  /** what the place is called on the chart, as it was found by its address or typed; '' for none */
  placeName: string
  /** the time zone of the place */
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

/** A new chart starts in the town the app knows in the computer's own time zone. */
const home = homePlace(Intl.DateTimeFormat().resolvedOptions().timeZone)
const today = new Date()
const two = (n: number): string => String(n).padStart(2, '0')

export const STAR_MAP_DEFAULTS: StarMapSettings = {
  lat: home.lat,
  lon: home.lon,
  placeName: home.name,
  zone: home.zone,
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
    {
      name: 'engraving-tools:star-map',
      version: 1,
      // settings kept by a version that offered a list of towns name the town; the version stays 1, so that an older app still reads these
      merge: (saved, current) => ({ ...current, ...withoutPlaceList((saved ?? {}) as Record<string, unknown>, true) })
    }
  )
)
