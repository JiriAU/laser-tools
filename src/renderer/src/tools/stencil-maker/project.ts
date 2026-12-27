/** Saving the stencil tool's work as a project and opening it again. */

import { readDrawing } from '../../app/drawing'
import { fontSettings } from '../../app/projectFont'
import { withMaterial } from '../../app/projectMaterial'
import { filePiece, isNumber, isRecord, kept, numberOr, type ProjectPiece, settingsProject, withoutEnding } from '../../app/toolProject'
import type { Pt } from '../../core/bezier/cubic'
import type { Bridge } from '../../core/shape/stencil'
import { type HandBridges, STENCIL_DEFAULTS, type StencilSettings, artworkKey, useStencil, useStencilWork } from './store'

const artwork = filePiece({
  id: 'artwork',
  what: 'The artwork',
  session: useStencilWork,
  watch: (onChange) => useStencilWork.subscribe(onChange),
  get() {
    const w = useStencilWork.getState()
    return w.source ? { source: w.source, with: { width: w.width } } : null
  },
  open(file, saved) {
    const doc = readDrawing(file)
    return () => useStencilWork.getState().open(file, doc, numberOr(saved.width, null))
  },
  // the bridges go with the artwork here, and come back from their own piece after it
  clear: () => useStencilWork.getState().clear()
})

function point(v: unknown): Pt | null {
  return isRecord(v) && isNumber(v.x) && isNumber(v.y) ? { x: v.x, y: v.y } : null
}

function readBridges(saved: unknown): HandBridges | null {
  if (!isRecord(saved) || typeof saved.key !== 'string' || !isNumber(saved.scale) || !(saved.scale > 0) || !Array.isArray(saved.bridges)) return null
  const bridges: Bridge[] = []
  for (const entry of saved.bridges) {
    const a = isRecord(entry) ? point(entry.a) : null
    const b = isRecord(entry) ? point(entry.b) : null
    if (a && b) bridges.push({ a, b })
  }
  return { key: saved.key, scale: saved.scale, bridges }
}

/**
 * The bridges placed or changed by hand. They belong to the lettering or the artwork they were
 * made for: for artwork that is the file opened, which this piece is read after.
 */
const bridges: ProjectPiece = {
  id: 'bridges',
  write() {
    const w = useStencilWork.getState()
    if (!w.byHand) return undefined
    return { ...w.byHand, forArtwork: w.byHand.key === artworkKey(w.opened) }
  },
  async read(saved) {
    const byHand = readBridges(saved)
    const forArtwork = isRecord(saved) && saved.forArtwork === true
    return {
      show: () => {
        const w = useStencilWork.getState()
        // artwork opened again counts as newly opened: the bridges are told that it is still theirs
        w.setByHand(byHand ? (forArtwork ? { ...byHand, key: artworkKey(w.opened) } : byHand) : null)
      },
      problems: []
    }
  },
  clear: () => useStencilWork.getState().setByHand(null),
  key() {
    const w = useStencilWork.getState()
    return w.byHand ? [w.byHand.scale, w.byHand.bridges] : null
  },
  watch: (onChange) => useStencilWork.subscribe(onChange),
  ...kept(useStencilWork)
}

export const stencilProject = settingsProject<StencilSettings>({
  store: useStencil,
  blank: STENCIL_DEFAULTS,
  choices: {
    source: { text: true, artwork: true },
    align: { left: true, centre: true, right: true }
  },
  toFile: withMaterial,
  pieces: [artwork, bridges],
  fonts: fontSettings<StencilSettings>(['fontId', 'fontLabel']),
  name: (s) => `${s.source === 'artwork' ? withoutEnding(useStencilWork.getState().name ?? 'artwork') : s.text.trim().split(/\s+/).slice(0, 3).join(' ') || 'text'} stencil`
})
