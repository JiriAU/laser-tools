import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SourceFile } from '../../app/toolProject'
import type { FlatDoc } from '../../core/svg/types'

export interface CutOutlineSettings {
  /** gap between the artwork and the cut line */
  distance: number
  smooth: number
  /** openings inside the outline: cut them out, or leave the piece solid */
  holes: 'keep' | 'fill'
  hanger: 'none' | 'hole' | 'tab'
  holeDiameter: number
  /** material left around the hanging hole */
  rim: number
  /** where the hanger sits, degrees clockwise from the top */
  angle: number
  /** parts narrower than this are reported */
  minWidth: number
}

export const CUT_OUTLINE_DEFAULTS: CutOutlineSettings = {
  distance: 2,
  smooth: 1,
  holes: 'fill',
  hanger: 'tab',
  holeDiameter: 4,
  rim: 2,
  angle: 0,
  minWidth: 2
}

export const useCutOutline = create<CutOutlineSettings & { patch(p: Partial<CutOutlineSettings>): void }>()(
  persist(
    (set) => ({
      ...CUT_OUTLINE_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:cut-outline', version: 1 }
  )
)

/** The artwork that was opened. The app does not keep it from one run to the next; a project does. */
export const useCutArtwork = create<{
  name: string | null
  doc: FlatDoc | null
  /** the file as it was opened, which a project carries */
  source: SourceFile | null
  /** the width asked for, or null for the size the file gives */
  width: number | null
  open(source: SourceFile, doc: FlatDoc, width?: number | null): void
  setWidth(width: number | null): void
  clear(): void
}>((set) => ({
  name: null,
  doc: null,
  source: null,
  width: null,
  open: (source, doc, width = null) => set({ name: source.name, doc, source, width }),
  setWidth: (width) => set({ width }),
  clear: () => set({ name: null, doc: null, source: null, width: null })
}))
