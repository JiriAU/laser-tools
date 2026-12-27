/** Saving the cross-slot ornament tool's work as a project and opening it again. */

import { drawingPiece } from '../../app/drawing'
import { withMaterial } from '../../app/projectMaterial'
import { settingsProject, withoutEnding } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { readOrnamentArt } from './art'
import { ORNAMENT_SETTINGS, type OrnamentSettings, useOrnament, useOrnamentArt } from './store'

const art = drawingPiece({
  id: 'artwork',
  what: 'The artwork',
  session: useOrnamentArt,
  watch: (onChange) => useOrnamentArt.subscribe(onChange),
  get: () => useOrnamentArt.getState().art,
  set: (art) => useOrnamentArt.getState().set(art),
  read: readOrnamentArt
})

export const ornamentProject = settingsProject<OrnamentSettings>({
  store: useOrnament,
  blank: ORNAMENT_SETTINGS,
  view: ['view'],
  choices: {
    shape: { tree: true, star: true, bauble: true, heart: true, artwork: true },
    bed: BED_CHOICES,
    view: { flat: true, '3d': true }
  },
  toFile: withMaterial,
  pieces: [art],
  name: (s) => (s.shape === 'artwork' ? `${withoutEnding(useOrnamentArt.getState().art?.name ?? 'artwork')} ornament` : `${s.shape} ornament`)
})
