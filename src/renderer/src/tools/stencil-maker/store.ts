import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Bridge } from '../../core/shape/stencil'
import type { SourceFile } from '../../app/toolProject'
import type { FlatDoc } from '../../core/svg/types'

export interface StencilSettings {
  /** what is cut out: lettering typed here, or artwork from a file */
  source: 'text' | 'artwork'
  text: string
  fontId: string
  /** the font's name as last seen, shown when the font itself has gone */
  fontLabel: string
  /** height of a capital letter */
  capHeight: number
  /** room between lines, as a share of the letter height */
  lineGap: number
  align: 'left' | 'centre' | 'right'
  /** width of a bridge */
  width: number
  /** bridges an island gets when they are placed automatically */
  perIsland: number
  /** id of the saved material the stencil is cut from, or an empty string */
  materialId: string
  /** an edge to cut the stencil out by */
  edge: boolean
  /** room between the design and that edge */
  margin: number
  /** corner radius of that edge */
  radius: number
  /** material between cut-outs narrower than this is reported */
  minWidth: number
}

export const STENCIL_DEFAULTS: StencilSettings = {
  source: 'text',
  text: 'OPEN',
  fontId: '',
  fontLabel: '',
  capHeight: 40,
  lineGap: 0.4,
  align: 'centre',
  width: 1.5,
  perIsland: 2,
  materialId: '',
  edge: true,
  margin: 10,
  radius: 3,
  minWidth: 1
}

export const useStencil = create<StencilSettings & { patch(p: Partial<StencilSettings>): void }>()(
  persist(
    (set) => ({
      ...STENCIL_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:stencil-maker', version: 1 }
  )
)

/** Bridges that were placed or changed by hand. */
export interface HandBridges {
  /** what they were made for: they are dropped when the lettering or the artwork changes */
  key: string
  /** the size the design had then; the bridges are scaled with the design when its size changes */
  scale: number
  bridges: Bridge[]
}

/** The artwork that was opened and the bridges changed by hand. The app does not keep them from one run to the next; a project does. */
export const useStencilWork = create<{
  name: string | null
  doc: FlatDoc | null
  /** the file as it was opened, which a project carries */
  source: SourceFile | null
  /** counts the artwork files opened, so that bridges made for one are not used on the next */
  opened: number
  /** the width asked for, or null for the size the file gives */
  width: number | null
  byHand: HandBridges | null
  open(source: SourceFile, doc: FlatDoc, width?: number | null): void
  setWidth(width: number | null): void
  setByHand(byHand: HandBridges | null): void
  /** no artwork and no bridges changed by hand */
  clear(): void
}>((set) => ({
  name: null,
  doc: null,
  source: null,
  opened: 0,
  width: null,
  byHand: null,
  open: (source, doc, width = null) => set((s) => ({ name: source.name, doc, source, width, opened: s.opened + 1 })),
  setWidth: (width) => set({ width }),
  setByHand: (byHand) => set({ byHand }),
  clear: () => set((s) => ({ name: null, doc: null, source: null, width: null, byHand: null, opened: s.opened + 1 }))
}))

/** What bridges changed by hand were made for, when that is artwork from a file (see HandBridges.key). */
export function artworkKey(opened: number): string {
  return `artwork ${opened}`
}
