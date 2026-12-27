/** Saving the box maker's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { BOX_DEFAULTS, type BoxSettings, useBoxMaker } from './store'

export const boxProject = settingsProject<BoxSettings>({
  store: useBoxMaker,
  blank: BOX_DEFAULTS,
  view: ['view', 'apart'],
  choices: {
    kind: { box: true, drawers: true, lantern: true },
    measure: { inside: true, outside: true },
    lid: { none: true, lift: true, slide: true },
    pattern: { honeycomb: true, cells: true, scales: true, dots: true },
    lanternTop: { open: true, vent: true },
    bed: BED_CHOICES,
    view: { '3d': true, sheets: true }
  },
  toFile: withMaterial,
  name: (s) => `${s.kind === 'box' ? 'box' : s.kind} ${Math.round(s.length)}x${Math.round(s.width)}x${Math.round(s.height)}`
})
