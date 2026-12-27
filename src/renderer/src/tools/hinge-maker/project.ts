/** Saving the hinge maker's work as a project and opening it again. The hinges kept as bending well stay with the app. */

import { withMaterial } from '../../app/projectMaterial'
import { settingsProject } from '../../app/toolProject'
import { HINGE_DEFAULTS, type HingeSettings, useHingeMaker } from './store'

export const hingeProject = settingsProject<HingeSettings>({
  store: useHingeMaker,
  blank: HINGE_DEFAULTS,
  view: ['view'],
  choices: { view: { panel: true, strips: true } },
  toFile: withMaterial,
  name: (s) => `hinge r${Math.round(s.radius)} ${Math.round(s.angle)} degrees`
})
