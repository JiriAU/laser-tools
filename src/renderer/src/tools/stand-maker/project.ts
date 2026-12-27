/** Saving the stand maker's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { settingsProject } from '../../app/toolProject'
import { STAND_DEFAULTS, type StandSettings, useStand } from './store'

export const standProject = settingsProject<StandSettings>({
  store: useStand,
  blank: STAND_DEFAULTS,
  choices: { style: { base: true, feet: true, easel: true, tongue: true } },
  toFile: withMaterial,
  name: (s) => `stand ${Math.round(s.signWidth)}x${Math.round(s.signHeight)}`
})
