/** Saving the packaging dielines tool's work as a project and opening it again. */

import { drawingPiece } from '../../app/drawing'
import { settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { DIELINE_SETTINGS, type DielineSettings, useDielineLogo, useDielines } from './store'

const logo = drawingPiece({
  id: 'logo',
  what: 'The logo',
  session: useDielineLogo,
  watch: (onChange) => useDielineLogo.subscribe(onChange),
  get: () => useDielineLogo.getState().logo,
  set: (logo) => useDielineLogo.getState().set(logo)
})

export const dielineProject = settingsProject<DielineSettings>({
  store: useDielines,
  blank: DIELINE_SETTINGS,
  choices: {
    kind: { tuck: true, pillow: true, gift: true },
    tuck: { reverse: true, straight: true },
    bed: BED_CHOICES
  },
  pieces: [logo],
  name: (s) => `${s.kind} box ${s.kind === 'gift' ? `${Math.round(s.giftLength)}x${Math.round(s.giftWidth)}x${Math.round(s.giftHeight)}` : s.kind === 'pillow' ? `${Math.round(s.pillowWidth)}x${Math.round(s.pillowLength)}` : `${Math.round(s.length)}x${Math.round(s.width)}x${Math.round(s.height)}`}`
})
