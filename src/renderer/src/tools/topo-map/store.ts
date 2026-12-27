import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ElevationGrid } from '../../core/topo/terrain'
import type { TopoFrame } from '../../core/topo/topo'

export interface TopoSettings {
  placeId: string
  lat: number
  lon: number
  /** what a place given by latitude and longitude is called, as it was found by its address or typed; '' for none */
  placeName: string
  /** metres on the ground across the map */
  across: number
  frame: TopoFrame
  width: number
  height: number
  layers: number
  thickness: number
  smooth: number
  smallest: number
  /** stack between heights of one's own, rather than the area's lowest and highest */
  ownHeights: boolean
  lowest: number
  highest: number
  materialId: string
  kerf: number
  numbers: boolean
  guides: boolean
  view: 'flat' | '3d'
}

/** The Blue Mountains near Katoomba, 8 km across, on a 200 x 150 mm map of 10 layers of 3 mm. */
export const TOPO_SETTINGS: TopoSettings = {
  placeId: 'typed',
  lat: -33.73,
  lon: 150.31,
  placeName: '',
  across: 8000,
  frame: 'rectangle',
  width: 200,
  height: 150,
  layers: 10,
  thickness: 3,
  smooth: 1,
  smallest: 6,
  ownHeights: false,
  lowest: 0,
  highest: 1000,
  materialId: '',
  kerf: 0.15,
  numbers: true,
  guides: true,
  view: 'flat'
}

export const useTopo = create<TopoSettings & { patch(p: Partial<TopoSettings>): void }>()(
  persist(
    (set) => ({
      ...TOPO_SETTINGS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:topo-map', version: 1 }
  )
)

/** The heights in hand, kept while the app is open, with what they were fetched for. */
export interface TopoData {
  grid: ElevationGrid
  key: string
  from: string
}
export const useTopoData = create<{ data: TopoData | null; set(data: TopoData | null): void }>((set) => ({ data: null, set: (data) => set({ data }) }))
