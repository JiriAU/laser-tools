import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Box, MapData, RoadClass } from '../../core/streetmap/osm'
import { type MapMake, type MapMode, type MapShape, STREET_WIDTHS } from '../../core/streetmap/streetmap'
import type { Region } from '../../core/shape/region'
import type { SourceFile } from '../../app/toolProject'
import { withoutPlaceList } from '../../core/places/used'

export interface StreetMapSettings {
  /** the middle of the map */
  lat: number
  lon: number
  /** what the place is called, as it was found by its address or typed; '' for none */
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
  /** one engraved sheet, or sheets to stack with the water cut out */
  make: MapMake
  /** in a stack: a sheet of their own for the parks */
  parkSheet: boolean
  /** in a stack: how wide the sheet stays under a street that crosses water; 0 cuts the streets away there */
  bridge: number
  /** in a stack: loose pieces and holes smaller than this are left out, in mm² */
  smallest: number
  /** in a stack: where the next sheet lies, scored on each */
  guides: boolean
  /** how thick the sheets are, for the picture in 3D */
  thickness: number
  /** the picture shown: the map from above, or its sheets in 3D */
  view: 'flat' | '3d'
}

/** Sydney's centre, 1 km round, on a 100 mm coaster with a 2 mm border, cut out. */
export const STREET_MAP_SETTINGS: StreetMapSettings = {
  lat: -33.87,
  lon: 151.21,
  placeName: 'Sydney',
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
  cutOut: true,
  make: 'sheet',
  parkSheet: false,
  bridge: 1.6,
  smallest: 4,
  guides: true,
  thickness: 3,
  view: 'flat'
}

export const useStreetMap = create<StreetMapSettings & { patch(p: Partial<StreetMapSettings>): void }>()(
  persist(
    (set) => ({
      ...STREET_MAP_SETTINGS,
      patch: (p) => set(p)
    }),
    {
      name: 'engraving-tools:street-map',
      version: 1,
      // settings kept by a version that offered a list of towns name the town; the version stays 1, so that an older app still reads these
      merge: (saved, current) => ({ ...current, ...withoutPlaceList((saved ?? {}) as Record<string, unknown>) })
    }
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
