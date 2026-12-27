import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { BoxKind, TuckEnds } from '../../core/dieline/dieline'
import type { BedPreset } from '../../core/jig/layout'
import type { OpenedDrawing } from '../../app/drawing'

export interface DielineSettings {
  kind: BoxKind
  length: number
  width: number
  height: number
  thickness: number
  /** the gift box keeps its own size */
  giftLength: number
  giftWidth: number
  giftHeight: number
  tuck: TuckEnds
  thumbNotch: boolean
  glueTab: number
  /** 0 for a fitting length */
  tuckLength: number
  pillowWidth: number
  pillowLength: number
  pillowDepth: number
  lidHeight: number
  play: number
  logo: boolean
  logoWidth: number
  logoHeight: number
  bed: BedPreset
  sheetWidth: number
  sheetHeight: number
}

/** A tuck-end box for a 60 x 30 x 90 mm product in 0.4 mm card, with a 40 mm logo space on the front. */
export const DIELINE_SETTINGS: DielineSettings = {
  kind: 'tuck',
  length: 60,
  width: 30,
  height: 90,
  thickness: 0.4,
  giftLength: 120,
  giftWidth: 90,
  giftHeight: 50,
  tuck: 'reverse',
  thumbNotch: true,
  glueTab: 12,
  tuckLength: 0,
  pillowWidth: 80,
  pillowLength: 140,
  pillowDepth: 30,
  lidHeight: 25,
  play: 1,
  logo: true,
  logoWidth: 40,
  logoHeight: 40,
  bed: 's1-40w',
  sheetWidth: 498,
  sheetHeight: 319
}

export const useDielines = create<DielineSettings & { patch(p: Partial<DielineSettings>): void }>()(
  persist(
    (set) => ({
      ...DIELINE_SETTINGS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:dieline-maker', version: 1 }
  )
)

/** The logo opened for the logo space. The app does not keep it from one run to the next; a project does. */
export const useDielineLogo = create<{ logo: OpenedDrawing | null; set(logo: OpenedDrawing | null): void }>((set) => ({
  logo: null,
  set: (logo) => set({ logo })
}))
