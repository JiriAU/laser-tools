/** The places maps were made of before, which the map tools offer to pick again. */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { FoundPlace } from '../core/places/search'
import { type UsedPlace, readUsedPlaces, usedPlaceOf, withUsedPlace, withoutUsedPlace } from '../core/places/used'

interface UsedPlaces {
  /** the newest first */
  places: UsedPlace[]
  /** places a search gave in this run of the app, which know more of a spot than a tool keeps */
  found: FoundPlace[]
}

/**
 * The list belongs to the app, not to a project, and the three map tools share it: a place
 * a street map was made of can be picked for a star map.
 */
export const useUsedPlaces = create<UsedPlaces>()(
  persist((): UsedPlaces => ({ places: [], found: [] }), {
    name: 'engraving-tools:used-places',
    version: 1,
    partialize: (s) => ({ places: s.places }),
    merge: (saved, current) => ({ ...current, places: readUsedPlaces((saved as { places?: unknown } | null)?.places) })
  })
)

/** A search gave this place to a tool. Nothing is kept of it unless a map is made there. */
export function noteFoundPlace(place: FoundPlace): void {
  useUsedPlaces.setState((s) => ({ found: [place, ...s.found.filter((p) => p !== place)].slice(0, 40) }))
}

/**
 * A map was made of this place: it goes to the head of the list. `chart` says that the name is
 * the short one a chart shows, and `zone` is given by the tool that needs a time zone.
 */
export function rememberPlace(spot: { name: string; lat: number; lon: number; zone?: string; chart?: boolean }): void {
  useUsedPlaces.setState((s) => ({ places: withUsedPlace(s.places, usedPlaceOf(spot, s.found, s.places)) }))
}

/** Take a place off the list. */
export function forgetPlace(place: { lat: number; lon: number }): void {
  useUsedPlaces.setState((s) => ({ places: withoutUsedPlace(s.places, place) }))
}
