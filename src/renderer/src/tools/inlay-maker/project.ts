/** Saving the inlay maker's work as a project and opening it again. */

import { readDrawing } from '../../app/drawing'
import { filePiece, isNumber, isRecord, numberOr, settingsProject, withoutEnding } from '../../app/toolProject'
import { type ColourChoice, INLAY_DEFAULTS, type InlaySettings, useInlay, useInlayArtwork } from './store'

/** What the colours are made of, from a file: what is not a choice is left out. */
function readChoices(saved: unknown): Record<string, ColourChoice> {
  const out: Record<string, ColourChoice> = {}
  if (!isRecord(saved)) return out
  for (const [color, choice] of Object.entries(saved)) {
    if (isRecord(choice) && typeof choice.material === 'string' && isNumber(choice.kerf)) out[color] = { material: choice.material, kerf: choice.kerf }
  }
  return out
}

const design = filePiece({
  id: 'design',
  what: 'The design',
  session: useInlayArtwork,
  watch: (onChange) => useInlayArtwork.subscribe(onChange),
  get() {
    const a = useInlayArtwork.getState()
    return a.source ? { source: a.source, with: { width: a.width, choices: a.choices } } : null
  },
  open(file, saved) {
    const doc = readDrawing(file)
    return () => useInlayArtwork.getState().open(file, doc, { width: numberOr(saved.width, null), choices: readChoices(saved.choices) })
  },
  clear: () => useInlayArtwork.getState().clear()
})

export const inlayProject = settingsProject<InlaySettings>({
  store: useInlay,
  blank: INLAY_DEFAULTS,
  choices: {
    pocket: { cut: true, engrave: true },
    numbers: { guide: true, score: true, none: true }
  },
  pieces: [design],
  name: () => `${withoutEnding(useInlayArtwork.getState().name ?? 'design')} inlay`
})
