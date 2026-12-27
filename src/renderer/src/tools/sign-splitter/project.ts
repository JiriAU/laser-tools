/** Saving the big sign splitter's work as a project and opening it again. */

import { drawingPiece } from '../../app/drawing'
import { withMaterial } from '../../app/projectMaterial'
import { settingsProject, withoutEnding } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { SPLITTER_DEFAULTS, type SplitterSettings, useSplitDesign, useSplitter } from './store'

const design = drawingPiece({
  id: 'design',
  what: 'The design',
  session: useSplitDesign,
  watch: (onChange) => useSplitDesign.subscribe(onChange),
  get: () => useSplitDesign.getState().design,
  set: (design) => useSplitDesign.getState().set(design)
})

export const splitterProject = settingsProject<SplitterSettings>({
  store: useSplitter,
  blank: SPLITTER_DEFAULTS,
  choices: {
    board: { design: true, rectangle: true, rounded: true },
    join: { jigsaw: true, dovetail: true, straight: true },
    bed: BED_CHOICES
  },
  toFile: withMaterial,
  pieces: [design],
  name: () => `${withoutEnding(useSplitDesign.getState().design?.name ?? 'sign')} split`
})
