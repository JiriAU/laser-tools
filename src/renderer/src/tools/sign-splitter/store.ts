import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { BedPreset } from '../../core/jig/layout'
import type { BoardShape, JoinShape } from '../../core/split/split'
import type { OpenedDrawing } from '../../app/drawing'

export interface SplitterSettings {
  /** the design's width on the sign; 0 keeps the file's own size */
  width: number
  board: BoardShape
  margin: number
  corner: number
  join: JoinShape
  /** 0 for as few as fit */
  columns: number
  rows: number
  materialId: string
  kerf: number
  fit: number
  backing: boolean
  marks: boolean
  bed: BedPreset
  sheetWidth: number
  sheetHeight: number
}

/** Jigsaw joins, as few pieces as fit an xTool S1, a rectangular board 10 mm round the design. */
export const SPLITTER_DEFAULTS: SplitterSettings = {
  width: 0,
  board: 'design',
  margin: 10,
  corner: 20,
  join: 'jigsaw',
  columns: 0,
  rows: 0,
  materialId: '',
  kerf: 0.15,
  fit: 0.1,
  backing: false,
  marks: true,
  bed: 's1-40w',
  sheetWidth: 498,
  sheetHeight: 319
}

export const useSplitter = create<SplitterSettings & { patch(p: Partial<SplitterSettings>): void }>()(
  persist(
    (set) => ({
      ...SPLITTER_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:sign-splitter', version: 1 }
  )
)

/** The design opened. The app does not keep it from one run to the next; a project does. */
export const useSplitDesign = create<{ design: OpenedDrawing | null; set(design: OpenedDrawing | null): void }>((set) => ({
  design: null,
  set: (design) => set({ design })
}))
