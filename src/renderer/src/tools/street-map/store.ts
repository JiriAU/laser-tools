import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Box, MapData, RoadClass } from '../../core/streetmap/osm'
import { type MapMode, type MapShape, STREET_WIDTHS } from '../../core/streetmap/streetmap'
import type { Region } from '../../core/shape/region'
import type { SourceFile } from '../../app/toolProject'

export interface StreetMapSettings {
  /** a place from the list, or 'typed' */
  placeId: string
  lat: number
  lon: number
  /** what a place given by latitude and longitude is called, as it was found by its address or typed; '' for none */
  placeName: string
  /** metres from the centre to the map's edge */
  radius: number
  shape: MapShape
  width: number
  height: number
  widths: Record<RoadClass, number>
  river: number
  rail: number
  water: boolean
  parks: boolean
  mode: MapMode
  border: number
  cutOut: boolean
}

/** Sydney's centre, 1 km round, on a 100 mm coaster with a 2 mm border, cut out. */
export const STREET_MAP_SETTINGS: StreetMapSettings = {
  placeId: 'sydney-australia',
  lat: -33.87,
  lon: 151.21,
  placeName: '',
  radius: 1000,
  shape: 'circle',
  width: 100,
  height: 70,
  widths: { ...STREET_WIDTHS },
  river: 1.5,
  rail: 0.5,
  water: true,
  parks: false,
  mode: 'streets',
  border: 2,
  cutOut: true
}

export const useStreetMap = create<StreetMapSettings & { patch(p: Partial<StreetMapSettings>): void }>()(
  persist(
    (set) => ({
      ...STREET_MAP_SETTINGS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:street-map', version: 1 }
  )
)

/** The map data in hand: what it covers and where it came from. */
export interface StreetData {
  data: MapData
  /** the box it was fetched for; null for data opened from a file, which covers what it covers */
  box: Box | null
  from: string
  /** the data as it was fetched or opened, which a project carries */
  source: SourceFile
}

/** An outline of the user's own that the map fills. */
export interface MapOutline {
  name: string
  region: Region
  /** the file as it was opened, which a project carries */
  source: SourceFile
}

/** The map data and the outline. The app does not keep them from one run to the next; a project does. */
export const useStreetData = create<{
  street: StreetData | null
  outline: MapOutline | null
  set(p: Partial<{ street: StreetData | null; outline: MapOutline | null }>): void
}>((set) => ({ street: null, outline: null, set: (p) => set(p) }))
