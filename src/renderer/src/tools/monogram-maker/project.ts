/** Saving the monogram maker's work as a project and opening it again. */

import { readDrawing } from '../../app/drawing'
import { fontSettings } from '../../app/projectFont'
import { filePiece, settingsProject } from '../../app/toolProject'
import { MONOGRAM_DEFAULTS, type MonogramSettings, useMonogram, useOwnFrame } from './store'

const frame = filePiece({
  id: 'frame',
  what: 'The frame',
  session: useOwnFrame,
  watch: (onChange) => useOwnFrame.subscribe(onChange),
  get() {
    const f = useOwnFrame.getState()
    return f.source ? { source: f.source, with: {} } : null
  },
  open(file) {
    const doc = readDrawing(file)
    return () => useOwnFrame.getState().open(file, doc)
  },
  clear: () => useOwnFrame.getState().clear()
})

export const monogramProject = settingsProject<MonogramSettings>({
  store: useMonogram,
  blank: MONOGRAM_DEFAULTS,
  choices: {
    style: { circle: true, interlock: true, split: true },
    crossing: { woven: true, stacked: true, joined: true },
    frame: { none: true, ring: true, double: true, dots: true, wreath: true, own: true }
  },
  pieces: [frame],
  fonts: fontSettings<MonogramSettings>(['fontId', 'fontLabel']),
  name: (s) => `monogram ${s.style === 'split' ? `${s.letters.trim().slice(0, 1)} ${s.name.trim()}` : s.letters.trim()}`
})
