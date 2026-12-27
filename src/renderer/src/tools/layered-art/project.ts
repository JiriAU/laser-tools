/** Saving the layered art tool's work as a project and opening it again. */

import { readDrawing } from '../../app/drawing'
import { withMaterial } from '../../app/projectMaterial'
import { filePiece, isNumber, isRecord, numberOr, settingsProject, withoutEnding } from '../../app/toolProject'
import { LAYERED_DEFAULTS, type LayeredSettings, useLayered, useLayeredArtwork } from './store'

/** Which layer each colour goes in, from a file: a whole number from 0, or null for a colour left out. */
function readLayers(saved: unknown): Record<string, number | null> {
  const out: Record<string, number | null> = {}
  if (!isRecord(saved)) return out
  for (const [color, layer] of Object.entries(saved)) {
    if (layer === null) out[color] = null
    else if (isNumber(layer) && layer >= 0) out[color] = Math.round(layer)
  }
  return out
}

const design = filePiece({
  id: 'design',
  what: 'The design',
  session: useLayeredArtwork,
  watch: (onChange) => useLayeredArtwork.subscribe(onChange),
  get() {
    const a = useLayeredArtwork.getState()
    return a.source ? { source: a.source, with: { width: a.width, layers: a.layers } } : null
  },
  open(file, saved) {
    const doc = readDrawing(file)
    return () => useLayeredArtwork.getState().open(file, doc, { width: numberOr(saved.width, null), layers: readLayers(saved.layers) })
  },
  clear: () => useLayeredArtwork.getState().clear()
})

export const layeredProject = settingsProject<LayeredSettings>({
  store: useLayered,
  blank: LAYERED_DEFAULTS,
  choices: {
    align: { frame: true, holes: true, none: true },
    frameShape: { rectangle: true, circle: true },
    under: { solid: true, open: true },
    numbers: { hidden: true, guide: true, none: true }
  },
  toFile: withMaterial,
  pieces: [design],
  name: () => `${withoutEnding(useLayeredArtwork.getState().name ?? 'design')} layers`
})
