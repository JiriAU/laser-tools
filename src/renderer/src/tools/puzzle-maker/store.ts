import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Source } from '../../app/toolProject'
import type { PuzzleStyle } from '../../core/puzzle/jigsaw'
import type { FlatDoc } from '../../core/svg/types'

export interface PuzzleSettings {
  width: number
  height: number
  /** whether the number of pieces is asked for, or the columns and rows */
  by: 'pieces' | 'grid'
  pieces: number
  columns: number
  rows: number
  /** radius of the puzzle's corners */
  radius: number
  style: PuzzleStyle
  /** how much the knobs differ, 0 to 1 */
  variety: number
  /** the number that all the differences come from */
  seed: number
  /** id of the saved material the puzzle is cut from, or an empty string */
  materialId: string
  /** the kerf, when no saved material is chosen */
  kerf: number
  /** a colour for each step of the cutting */
  ordered: boolean
  tray: 'none' | 'frame' | 'tray'
  /** width of the frame */
  border: number
  /** room between the puzzle and the frame */
  play: number
}

export const PUZZLE_DEFAULTS: PuzzleSettings = {
  width: 200,
  height: 150,
  by: 'pieces',
  pieces: 48,
  columns: 8,
  rows: 6,
  radius: 3,
  style: 'classic',
  variety: 1,
  seed: 1,
  materialId: '',
  kerf: 0.15,
  ordered: true,
  tray: 'tray',
  border: 15,
  play: 0.5
}

export const usePuzzle = create<PuzzleSettings & { patch(p: Partial<PuzzleSettings>): void }>()(
  persist(
    (set) => ({
      ...PUZZLE_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:puzzle-maker', version: 1 }
  )
)

/** The picture that is engraved under the cut lines: a photo, or a drawing from an SVG file. */
export type PuzzlePicture = ({ kind: 'photo'; name: string; bitmap: ImageBitmap } | { kind: 'drawing'; name: string; doc: FlatDoc }) & {
  /** the file it was read from, or the sample */
  source: Source
}

/** Kept while the app runs, and not from one run to the next. */
export const usePuzzlePicture = create<{ picture: PuzzlePicture | null; set(picture: PuzzlePicture | null): void }>()((set) => ({
  picture: null,
  set: (picture) => set({ picture })
}))
