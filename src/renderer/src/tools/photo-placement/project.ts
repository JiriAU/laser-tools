/** Saving the photo placement tool's work as a project and opening it again. */

import { conform, filePiece, isNumber, isRecord, settingsProject } from '../../app/toolProject'
import type { Pt } from '../../core/bezier/cubic'
import type { Placement } from '../../core/placement'
import { openPlacedPhoto, readPlacedArtwork, samplePlacedPhoto } from './opened'
import { PLACEMENT_DEFAULTS, type PlacementSettings, usePlacement, usePlacementSettings } from './store'

/** The marker's four corners in the photo as a file has them; undefined, for where they start, when they are not four points. */
function readPoints(saved: unknown): Pt[] | undefined {
  if (!Array.isArray(saved) || saved.length !== 4) return undefined
  const points: Pt[] = []
  for (const p of saved) {
    if (!isRecord(p) || !isNumber(p.x) || !isNumber(p.y)) return undefined
    points.push({ x: p.x, y: p.y })
  }
  return points
}

const START: Placement = { x: 0, y: 0, width: 50, turn: 0 }

/** The photo of the item, with where the marker's corners were put in it. */
const photo = filePiece({
  id: 'photo',
  what: 'The photo',
  watch: (onChange) => usePlacement.subscribe(onChange),
  get() {
    const { photo: open, points } = usePlacement.getState()
    return open ? { source: open.source, with: { points } } : null
  },
  async open(file, saved) {
    const read = await openPlacedPhoto(file)
    return () => usePlacement.getState().setPhoto(read, readPoints(saved.points))
  },
  async openSample(saved) {
    const read = await samplePlacedPhoto()
    return () => usePlacement.getState().setPhoto(read.photo, readPoints(saved.points) ?? read.marks)
  },
  clear: () => usePlacement.getState().setPhoto(null)
})

/** The artwork, with where it was placed on the item. */
const artwork = filePiece({
  id: 'artwork',
  what: 'The artwork',
  watch: (onChange) => usePlacement.subscribe(onChange),
  get() {
    const { artwork: open, placement } = usePlacement.getState()
    return open ? { source: open.source, with: { placement } } : null
  },
  async open(file, saved) {
    const read = await readPlacedArtwork(file)
    const placement = conform(START, saved.placement)
    return () => usePlacement.getState().setArtwork(read, placement.width > 0 ? placement : START)
  },
  clear: () => usePlacement.getState().setArtwork(null, START)
})

export const placementProject = settingsProject<PlacementSettings>({
  store: usePlacementSettings,
  blank: PLACEMENT_DEFAULTS,
  choices: {
    marker: { marks: true, custom: true, a4: true, a5: true, letter: true, card: true },
    shade: { dark: true, light: true }
  },
  pieces: [photo, artwork],
  name: () => {
    const { photo: open, artwork: art } = usePlacement.getState()
    return `${art?.name ?? open?.name ?? 'photo'} placement`
  }
})
