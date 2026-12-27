/** The room the dividers go in: typed in, or the inside of what the crate or box maker is set up to make. */

import { makeBox } from '../../core/box/box'
import { makeCrate } from '../../core/crate/crate'
import type { Material } from '../../core/materials'
import { type BoxSettings, boxOptionsOf } from '../box-maker/store'
import { type CrateSettings, crateOptionsOf } from '../crate-maker/store'
import type { DividerSettings } from './store'

export type Room = { length: number; width: number; height: number; wall: number; what: string } | { error: string }

export function roomOf(s: Pick<DividerSettings, 'source' | 'length' | 'width' | 'height' | 'wall'>, crate: CrateSettings, box: BoxSettings, materials: Material[]): Room {
  try {
    if (s.source === 'crate') {
      const made = makeCrate(crateOptionsOf(crate, materials))
      return { ...made.inside, wall: made.thickness, what: 'the crate in the crate maker' }
    }
    if (s.source === 'box') {
      if (box.kind === 'lantern') return { error: 'The box maker is set up for a lantern, which takes no dividers. Choose a box or drawers there.' }
      const made = makeBox(boxOptionsOf(box, materials))
      const t = made.thickness
      if (made.drawer) return { length: made.drawer.length - 2 * t, width: made.drawer.width - 2 * t, height: made.drawer.height - t, wall: t, what: 'each drawer in the box maker' }
      return { ...made.inside, wall: t, what: 'the box in the box maker' }
    }
    return { length: s.length, width: s.width, height: s.height, wall: s.wall, what: '' }
  } catch (e) {
    return { error: `${s.source === 'crate' ? 'The crate maker' : 'The box maker'} cannot make what it is set up for: ${e instanceof Error ? e.message : String(e)}` }
  }
}
