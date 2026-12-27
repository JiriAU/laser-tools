/**
 * Saving the tag maker's work as a project and opening it again: the design with its logo and
 * outline, the list and the sheet. The designs saved by name stay with the app.
 */

import { fontSettings } from '../../app/projectFont'
import { settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { normalizeAsset, normalizeDesign } from '../../core/tags/templates'
import { TAG_MAKER_DEFAULTS, type TagMakerSettings, useTagMaker } from './store'

export const tagProject = settingsProject<TagMakerSettings>({
  store: useTagMaker,
  blank: TAG_MAKER_DEFAULTS,
  view: ['view', 'shown', 'sheetShown'],
  choices: { sheetPreset: BED_CHOICES, view: { tag: true, sheet: true } },
  special: { design: normalizeDesign, logo: normalizeAsset, outline: normalizeAsset },
  fonts: fontSettings<TagMakerSettings>(['fontId', 'fontLabel']),
  name: (s) => s.designName.trim() || 'tags'
})
