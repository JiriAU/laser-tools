/** Saving the crate maker's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { CRATE_DEFAULTS, type CrateSettings, useCrate } from './store'

export const crateProject = settingsProject<CrateSettings>({
  store: useCrate,
  blank: CRATE_DEFAULTS,
  view: ['view', 'show'],
  choices: {
    measure: { inside: true, outside: true },
    handles: { none: true, ends: true, all: true },
    slats: { none: true, sides: true, all: true },
    bed: BED_CHOICES,
    view: { '3d': true, sheets: true },
    show: { one: true, stack: true, apart: true }
  },
  toFile: withMaterial,
  name: (s) => `crate ${Math.round(s.length)}x${Math.round(s.width)}x${Math.round(s.height)}`
})
