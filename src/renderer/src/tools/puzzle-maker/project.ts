/** Saving the puzzle maker's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { filePiece, settingsProject } from '../../app/toolProject'
import { readPuzzlePicture, samplePuzzlePicture } from './picture'
import { PUZZLE_DEFAULTS, type PuzzleSettings, usePuzzle, usePuzzlePicture } from './store'

/** The picture engraved under the cut lines. */
const picture = filePiece({
  id: 'picture',
  what: 'The picture',
  session: usePuzzlePicture,
  watch: (onChange) => usePuzzlePicture.subscribe(onChange),
  get() {
    const open = usePuzzlePicture.getState().picture
    return open ? { source: open.source, with: {} } : null
  },
  async open(file) {
    const read = await readPuzzlePicture(file)
    return () => usePuzzlePicture.getState().set(read)
  },
  async openSample() {
    const read = await samplePuzzlePicture()
    return () => usePuzzlePicture.getState().set(read)
  },
  clear: () => usePuzzlePicture.getState().set(null)
})

export const puzzleProject = settingsProject<PuzzleSettings>({
  store: usePuzzle,
  blank: PUZZLE_DEFAULTS,
  choices: {
    by: { pieces: true, grid: true },
    style: { classic: true, chunky: true, wavy: true },
    tray: { none: true, frame: true, tray: true }
  },
  toFile: withMaterial,
  pieces: [picture],
  name: () => {
    const open = usePuzzlePicture.getState().picture
    return open ? `${open.name} puzzle` : 'puzzle'
  }
})
