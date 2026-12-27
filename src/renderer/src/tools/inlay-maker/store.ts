import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SourceFile } from '../../app/toolProject'
import type { FlatDoc } from '../../core/svg/types'

export interface InlaySettings {
  /** id of the saved material the base is cut from, or an empty string when its kerf is typed in */
  baseMaterialId: string
  /** the base's kerf when it is typed in */
  baseKerf: number
  /** the kerf a colour starts with until it is given a material */
  plugKerf: number
  /** cut the pocket right through the base, or engrave it to a depth */
  pocket: 'cut' | 'engrave'
  /** how much tighter than size for size the parts are made; negative leaves a gap for glue */
  fit: number
  /** corner radius asked for; half the widest kerf is always used at least */
  radius: number
  /** cut the plugs turned over, to go in face down */
  mirror: boolean
  numbers: 'guide' | 'score' | 'none'
  /** parts narrower than this are reported */
  minWidth: number
}

export const INLAY_DEFAULTS: InlaySettings = {
  baseMaterialId: '',
  baseKerf: 0.15,
  plugKerf: 0.15,
  pocket: 'cut',
  fit: 0,
  radius: 0,
  mirror: false,
  numbers: 'guide',
  minWidth: 1.5
}

export const useInlay = create<InlaySettings & { patch(p: Partial<InlaySettings>): void }>()(
  persist(
    (set) => ({
      ...INLAY_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:inlay-maker', version: 1 }
  )
)

/** What a colour of the design is made of. */
export interface ColourChoice {
  /** 'base' leaves the colour to the base, an empty string is a kerf typed in, anything else is the id of a saved material */
  material: string
  /** the kerf when it is typed in */
  kerf: number
}

/** The design that was opened and what its colours are made of. The app does not keep them from one run to the next; a project does. */
export const useInlayArtwork = create<{
  name: string | null
  doc: FlatDoc | null
  /** the file as it was opened, which a project carries */
  source: SourceFile | null
  /** the width asked for, or null for the size the file gives */
  width: number | null
  /** by colour; a colour that is not here has not been changed yet */
  choices: Record<string, ColourChoice>
  open(source: SourceFile, doc: FlatDoc, set?: { width: number | null; choices: Record<string, ColourChoice> }): void
  setWidth(width: number | null): void
  choose(color: string, choice: ColourChoice): void
  clear(): void
}>((set) => ({
  name: null,
  doc: null,
  source: null,
  width: null,
  choices: {},
  open: (source, doc, with_ = { width: null, choices: {} }) => set({ name: source.name, doc, source, ...with_ }),
  setWidth: (width) => set({ width }),
  choose: (color, choice) => set((s) => ({ choices: { ...s.choices, [color]: choice } })),
  clear: () => set({ name: null, doc: null, source: null, width: null, choices: {} })
}))
