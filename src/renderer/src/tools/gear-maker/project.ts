/** Saving the gear maker's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { GEAR_DEFAULTS, type GearSettings, MOST_GEARS, useGearMaker } from './store'

export const gearProject = settingsProject<GearSettings>({
  store: useGearMaker,
  blank: GEAR_DEFAULTS,
  view: ['view', 'turn'],
  choices: { bed: BED_CHOICES, view: { mesh: true, sheets: true } },
  special: {
    // a train is one gear at least and no more than the tool lays out
    teeth: (saved, blank) => {
      const teeth = Array.isArray(saved) ? saved.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 1).slice(0, MOST_GEARS) : []
      return teeth.length > 0 ? teeth : blank
    }
  },
  toFile: withMaterial,
  name: (s) => `gears ${s.teeth.map((n) => Math.round(n)).join('-')}`
})
