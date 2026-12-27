import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { BedPreset } from '../../core/jig/layout'
import type { OrnamentShape } from '../../core/ornament/ornament'
import type { OpenedDrawing } from '../../app/drawing'

export interface OrnamentSettings {
  shape: OrnamentShape | 'artwork'
  height: number
  /** room left round artwork that is not a shape of its own */
  room: number
  engrave: boolean
  hanger: boolean
  hole: number
  materialId: string
  thickness: number
  kerf: number
  fit: number
  copies: number
  bed: BedPreset
  sheetWidth: number
  sheetHeight: number
  view: 'flat' | '3d'
}

/** An 80 mm tree in 3 mm plywood, with a hanger. */
export const ORNAMENT_SETTINGS: OrnamentSettings = {
  shape: 'tree',
  height: 80,
  room: 3,
  engrave: true,
  hanger: true,
  hole: 3,
  materialId: '',
  thickness: 3,
  kerf: 0.15,
  fit: 0.05,
  copies: 1,
  bed: 's1-40w',
  sheetWidth: 498,
  sheetHeight: 319,
  view: 'flat'
}

export const useOrnament = create<OrnamentSettings & { patch(p: Partial<OrnamentSettings>): void }>()(
  persist(
    (set) => ({
      ...ORNAMENT_SETTINGS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:ornament-maker', version: 1 }
  )
)

/** Artwork opened for the ornament. The app does not keep it from one run to the next; a project does. */
export const useOrnamentArt = create<{ art: OpenedDrawing | null; set(art: OpenedDrawing | null): void }>((set) => ({ art: null, set: (art) => set({ art }) }))
