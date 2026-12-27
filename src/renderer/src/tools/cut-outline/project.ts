/** Saving the cut outline tool's work as a project and opening it again. */

import { readDrawing } from '../../app/drawing'
import { filePiece, numberOr, settingsProject, withoutEnding } from '../../app/toolProject'
import { CUT_OUTLINE_DEFAULTS, type CutOutlineSettings, useCutArtwork, useCutOutline } from './store'

const artwork = filePiece({
  id: 'artwork',
  what: 'The artwork',
  session: useCutArtwork,
  watch: (onChange) => useCutArtwork.subscribe(onChange),
  get() {
    const a = useCutArtwork.getState()
    return a.source ? { source: a.source, with: { width: a.width } } : null
  },
  open(file, saved) {
    const doc = readDrawing(file)
    return () => useCutArtwork.getState().open(file, doc, numberOr(saved.width, null))
  },
  clear: () => useCutArtwork.getState().clear()
})

export const cutOutlineProject = settingsProject<CutOutlineSettings>({
  store: useCutOutline,
  blank: CUT_OUTLINE_DEFAULTS,
  choices: {
    holes: { keep: true, fill: true },
    hanger: { none: true, hole: true, tab: true }
  },
  pieces: [artwork],
  name: () => `${withoutEnding(useCutArtwork.getState().name ?? 'artwork')} cut line`
})
