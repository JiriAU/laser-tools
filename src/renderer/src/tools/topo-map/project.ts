/** Saving the topographic map tool's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { fileKey, isRecord, kept, type ProjectPiece, settingsProject } from '../../app/toolProject'
import { withoutPlaceList } from '../../core/places/used'
import { heightsFromJson, heightsToJson, sampleData } from './data'
import { TOPO_SETTINGS, type TopoSettings, useTopoData, useTopo } from './store'

/** The heights that were fetched, or that the sample hills stand in for. */
const heights: ProjectPiece = {
  id: 'heights',
  write() {
    const data = useTopoData.getState().data
    if (!data) return undefined
    return data.key === 'sample' ? { sample: true } : heightsToJson(data)
  },
  async read(saved) {
    if (saved === undefined || saved === null) return { show: () => useTopoData.getState().set(null), problems: [] }
    const data = isRecord(saved) && saved.sample === true ? sampleData() : heightsFromJson(saved)
    return { show: () => useTopoData.getState().set(data), problems: [] }
  },
  clear: () => useTopoData.getState().set(null),
  key() {
    const data = useTopoData.getState().data
    return data ? (data.key === 'sample' ? 'sample' : fileKey(data.grid)) : null
  },
  watch: (onChange) => useTopoData.subscribe(onChange),
  ...kept(useTopoData)
}

export const topoProject = settingsProject<TopoSettings>({
  store: useTopo,
  blank: TOPO_SETTINGS,
  view: ['view'],
  choices: { frame: { rectangle: true, circle: true }, view: { flat: true, '3d': true } },
  toFile: withMaterial,
  fromFile: withoutPlaceList,
  pieces: [heights],
  name: (s) => `topo map ${s.placeName.trim() || `${s.lat.toFixed(2)} ${s.lon.toFixed(2)}`}`
})
