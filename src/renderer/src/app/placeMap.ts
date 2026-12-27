/** Whether the map to place a spot on is shown, for the tools that draw a map of somewhere. */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface PlaceMapState {
  /** The user wants the map when a place is found. Hiding the map says no, asking for it says yes. Kept from one run to the next. */
  wanted: boolean
  /**
   * The map is on screen. It starts hidden every time the app starts: its pictures come over
   * the internet, and the app asks nothing of the internet before the user asked for something.
   */
  shown: boolean
  /** shown in a window of its own, with room to look round */
  large: boolean
  /** the zoom the user chose; null until then, when the map shows all of what the tool will draw */
  zoom: number | null
}

/** The three map tools share it: a map shown in one is shown in the next. */
export const usePlaceMap = create<PlaceMapState>()(
  persist((): PlaceMapState => ({ wanted: true, shown: false, large: false, zoom: null }), {
    name: 'engraving-tools:place-map',
    version: 1,
    partialize: (s) => ({ wanted: s.wanted }),
    merge: (saved, current) => ({ ...current, wanted: (saved as { wanted?: unknown } | null)?.wanted !== false })
  })
)

/** A place was found or picked: show it on the map, all of what the tool will draw there, unless the user hid the map. */
export function placeFound(): void {
  usePlaceMap.setState((s) => (s.wanted ? { shown: true, zoom: null } : {}))
}

/** The user asked for the map. */
export function showPlaceMap(): void {
  usePlaceMap.setState({ wanted: true, shown: true })
}

/** The user put the map away: it stays away until it is asked for again. */
export function hidePlaceMap(): void {
  usePlaceMap.setState({ wanted: false, shown: false, large: false })
}
