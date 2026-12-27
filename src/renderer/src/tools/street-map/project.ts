/** Saving the street map tool's work as a project and opening it again. */

import { filePiece, isNumber, isRecord, settingsProject } from '../../app/toolProject'
import { withoutPlaceList } from '../../core/places/used'
import type { Box } from '../../core/streetmap/osm'
import { readMapOutline, readStreets } from './data'
import { STREET_MAP_SETTINGS, type StreetMapSettings, useStreetData, useStreetMap } from './store'

function readBox(saved: unknown): Box | null {
  return isRecord(saved) && isNumber(saved.south) && isNumber(saved.west) && isNumber(saved.north) && isNumber(saved.east)
    ? { south: saved.south, west: saved.west, north: saved.north, east: saved.east }
    : null
}

/** The streets as they were fetched or opened, so that the map opens the same with no internet. */
const streets = filePiece({
  id: 'streets',
  what: 'The map data',
  session: useStreetData,
  watch: (onChange) => useStreetData.subscribe(onChange),
  get() {
    const street = useStreetData.getState().street
    return street ? { source: street.source, with: { box: street.box, from: street.from } } : null
  },
  open(file, saved) {
    const street = readStreets(file, readBox(saved.box), typeof saved.from === 'string' && saved.from ? saved.from : file.name)
    return () => useStreetData.getState().set({ street })
  },
  clear: () => useStreetData.getState().set({ street: null })
})

const outline = filePiece({
  id: 'outline',
  what: 'The outline',
  session: useStreetData,
  watch: (onChange) => useStreetData.subscribe(onChange),
  get() {
    const o = useStreetData.getState().outline
    return o ? { source: o.source, with: {} } : null
  },
  open(file) {
    const read = readMapOutline(file)
    return () => useStreetData.getState().set({ outline: read })
  },
  clear: () => useStreetData.getState().set({ outline: null })
})

export const streetMapProject = settingsProject<StreetMapSettings>({
  store: useStreetMap,
  blank: STREET_MAP_SETTINGS,
  view: ['view'],
  choices: {
    shape: { circle: true, rectangle: true, heart: true, outline: true },
    mode: { streets: true, ground: true },
    make: { sheet: true, stack: true },
    view: { flat: true, '3d': true }
  },
  fromFile: withoutPlaceList,
  pieces: [streets, outline],
  name: (s) => `street map ${s.placeName.trim() || `${s.lat.toFixed(2)} ${s.lon.toFixed(2)}`}`
})
