/** Saving the generated art tool's work as a project and opening it again. */

import { filePiece, isRecord, settingsProject, withWords } from '../../app/toolProject'
import { MOTIF_SHAPES, type MandalaRing } from '../../core/genart/mandala'
import { readMotif } from './motif'
import { GENERATED_ART_DEFAULTS, type GeneratedArtSettings, OUTPUTS, useGeneratedArt, useMotif } from './store'

const motif = filePiece({
  id: 'motif',
  what: 'The motif',
  session: useMotif,
  watch: (onChange) => useMotif.subscribe(onChange),
  get() {
    const m = useMotif.getState()
    return m.source ? { source: m.source, with: {} } : null
  },
  open(file) {
    const region = readMotif(file)
    return () => useMotif.getState().open(file, region)
  },
  clear: () => useMotif.getState().clear()
})

/** A ring as a list of them is read: what a ring in a file lacks is taken from here. */
const RING: MandalaRing = { shape: 'petal', count: 8, at: 0.5, length: 0.3, width: 1, turn: 0, tilt: 0, mirror: false }
const readRing = withWords<MandalaRing>({ shape: MOTIF_SHAPES })

export const generatedArtProject = settingsProject<GeneratedArtSettings>({
  store: useGeneratedArt,
  blank: GENERATED_ART_DEFAULTS,
  choices: {
    kind: { mandala: true, spiro: true, maze: true, knot: true },
    mazeShape: { square: true, round: true },
    knotShape: { panel: true, ring: true }
  },
  special: {
    // each kind can only be made as some of the outputs
    output: (saved, blank) => {
      const from = (saved ?? {}) as Record<string, unknown>
      const out = { ...blank }
      for (const kind of Object.keys(OUTPUTS) as (keyof typeof OUTPUTS)[]) {
        const asked = OUTPUTS[kind].find((o) => o === from[kind])
        if (asked) out[kind] = asked
      }
      return out
    },
    // a mandala may have no rings at all, which the rings it starts with must not replace
    rings: (saved, blank) => (Array.isArray(saved) ? saved.filter(isRecord).map((ring) => readRing(ring, RING)) : blank)
  },
  pieces: [motif],
  name: (s) => (s.kind === 'mandala' ? `mandala ${s.mandalaSeed}` : s.kind === 'spiro' ? `spirograph ${Math.round(s.ring)}-${Math.round(s.wheel)}` : s.kind === 'maze' ? `maze ${s.mazeSeed}` : 'knot')
})
