/** Saving the name puzzle's work as a project and opening it again. */

import { fontSettings } from '../../app/projectFont'
import { withMaterial } from '../../app/projectMaterial'
import { settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { NAME_PUZZLE_SETTINGS, type NamePuzzleSettings, useNamePuzzle } from './store'

export const namePuzzleProject = settingsProject<NamePuzzleSettings>({
  store: useNamePuzzle,
  blank: NAME_PUZZLE_SETTINGS,
  choices: {
    spacing: { touching: true, apart: true },
    board: { rectangle: true, shaped: true },
    lift: { notches: true, knobs: true, none: true },
    loose: { join: true, drop: true },
    bed: BED_CHOICES
  },
  toFile: withMaterial,
  fonts: fontSettings<NamePuzzleSettings>(['fontId', 'fontLabel']),
  name: (s) => `${s.name.trim()} name puzzle`
})
