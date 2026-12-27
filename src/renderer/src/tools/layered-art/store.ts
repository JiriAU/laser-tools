import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { FrameShape, LayerNumbers, Under } from '../../core/layered/layered'
import type { SourceFile } from '../../app/toolProject'
import type { FlatDoc } from '../../core/svg/types'

export type AlignKind = 'frame' | 'holes' | 'none'

export interface LayeredSettings {
  align: AlignKind
  frameShape: FrameShape
  frameWidth: number
  /** the back sheet fills the whole frame */
  solidBack: boolean
  /** spacers between two layers */
  spacers: number
  /** a sheet under the parts in front of it: solid, or open (with a frame only) */
  under: Under
  holeCount: number
  holeDiameter: number
  /** id of the saved material the sheets are cut from, or an empty string when the thickness is typed in */
  materialId: string
  thickness: number
  numbers: LayerNumbers
  /** parts narrower than this are reported */
  minWidth: number
}

export const LAYERED_DEFAULTS: LayeredSettings = {
  align: 'frame',
  frameShape: 'rectangle',
  frameWidth: 8,
  solidBack: true,
  spacers: 0,
  under: 'solid',
  holeCount: 2,
  holeDiameter: 3,
  materialId: '',
  thickness: 3,
  numbers: 'hidden',
  minWidth: 1.5
}

export const useLayered = create<LayeredSettings & { patch(p: Partial<LayeredSettings>): void }>()(
  persist(
    (set) => ({
      ...LAYERED_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:layered-art', version: 1 }
  )
)

/** The design that was opened and which layer each colour goes in. The app does not keep them from one run to the next; a project does. */
export const useLayeredArtwork = create<{
  name: string | null
  doc: FlatDoc | null
  /** the file as it was opened, which a project carries */
  source: SourceFile | null
  /** the width asked for, or null for the size the file gives */
  width: number | null
  /** by colour: its layer from 0 at the back, or null to leave it out; a colour that is not here keeps its place in the drawing */
  layers: Record<string, number | null>
  open(source: SourceFile, doc: FlatDoc, set?: { width: number | null; layers: Record<string, number | null> }): void
  setWidth(width: number | null): void
  setLayer(color: string, layer: number | null): void
  clear(): void
}>((set) => ({
  name: null,
  doc: null,
  source: null,
  width: null,
  layers: {},
  open: (source, doc, with_ = { width: null, layers: {} }) => set({ name: source.name, doc, source, ...with_ }),
  setWidth: (width) => set({ width }),
  setLayer: (color, layer) => set((s) => ({ layers: { ...s.layers, [color]: layer } })),
  clear: () => set({ name: null, doc: null, source: null, width: null, layers: {} })
}))
