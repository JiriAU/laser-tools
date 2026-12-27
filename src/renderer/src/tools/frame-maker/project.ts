/** Saving the frame maker's work as a project and opening it again. */

import { fontSettings } from '../../app/projectFont'
import { withMaterial } from '../../app/projectMaterial'
import { settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { FRAME_DEFAULTS, type FrameSettings, useFrameMaker } from './store'

export const frameProject = settingsProject<FrameSettings>({
  store: useFrameMaker,
  blank: FRAME_DEFAULTS,
  view: ['view', 'apart'],
  choices: {
    shape: { rectangle: true, rounded: true, oval: true },
    hang: { none: true, keyhole: true },
    lines: { none: true, one: true, two: true },
    bed: BED_CHOICES,
    view: { front: true, '3d': true, sheets: true }
  },
  toFile: withMaterial,
  fonts: fontSettings<FrameSettings>(['fontId', 'fontLabel']),
  name: (s) => `frame ${Math.round(s.photoWidth)}x${Math.round(s.photoHeight)}`
})
