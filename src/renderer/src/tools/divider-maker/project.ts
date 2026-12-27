/** Saving the divider maker's work as a project and opening it again. */

import { useMaterials } from '../../app/materials'
import { withMaterial } from '../../app/projectMaterial'
import { numbers, settingsProject } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { useBoxMaker } from '../box-maker/store'
import { useCrate } from '../crate-maker/store'
import { roomOf } from './room'
import { DIVIDER_DEFAULTS, type DividerSettings, useDividers } from './store'

/**
 * A room taken from the crate or box maker is kept as the size it had when the project was saved,
 * as if typed in: what those tools are set to is not part of this project, and the dividers must
 * not change with them later.
 */
function withRoom(settings: Partial<DividerSettings>): Partial<DividerSettings> {
  const s = { ...DIVIDER_DEFAULTS, ...settings }
  if (s.source === 'typed') return settings
  const room = roomOf(s, useCrate.getState(), useBoxMaker.getState(), useMaterials.getState().materials)
  if ('error' in room) return settings
  return { ...settings, source: 'typed', length: room.length, width: room.width, height: room.height, wall: room.wall }
}

export const dividerProject = settingsProject<DividerSettings>({
  store: useDividers,
  blank: DIVIDER_DEFAULTS,
  view: ['view', 'apart'],
  choices: {
    source: { typed: true, crate: true, box: true },
    ends: { loose: true, slots: true },
    bed: BED_CHOICES,
    view: { plan: true, '3d': true, sheets: true }
  },
  special: { alongWidths: numbers, acrossWidths: numbers },
  toFile: (settings) => withRoom(withMaterial(settings)),
  name: (s) => `dividers ${Math.round(s.alongCount)}x${Math.round(s.acrossCount)}`
})
