import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { FrameKind, InterlockOptions, MonogramStyle } from '../../core/monogram/monogram'
import type { SourceFile } from '../../app/toolProject'
import type { FlatDoc } from '../../core/svg/types'

export interface MonogramSettings {
  style: MonogramStyle
  /** the initials; a split monogram uses the first */
  letters: string
  /** the name across a split monogram */
  name: string
  fontId: string
  /** the font's name as last seen, shown when the font itself has gone */
  fontLabel: string
  /** the font of the name; empty means the same as the letters */
  nameFontId: string
  nameFontLabel: string
  /** diameter of a circle monogram */
  diameter: number
  /** room between the letters of a circle monogram */
  letterGap: number
  /** how much wider or larger the middle letter of three is */
  centre: number
  /** height of the letters of an interlocking or split monogram */
  height: number
  overlap: number
  stagger: number
  crossing: InterlockOptions['crossing']
  /** the clear line beside a letter that passes over another */
  crossGap: number
  nameHeight: number
  /** clear room above and below the name */
  nameGap: number
  rules: boolean
  rule: number
  /** the name above or below the middle of the letter, as a share of its height */
  shift: number
  frame: 'none' | FrameKind | 'own'
  /** room between the monogram and the frame */
  frameGap: number
  /** thickness of the frame's line */
  frameWeight: number
  /** the size of a frame of your own, across its longer side */
  ownSize: number
}

export const MONOGRAM_DEFAULTS: MonogramSettings = {
  style: 'circle',
  letters: 'ABC',
  name: 'ANDERSON',
  fontId: '',
  fontLabel: '',
  nameFontId: '',
  nameFontLabel: '',
  diameter: 60,
  letterGap: 1.5,
  centre: 1.3,
  height: 40,
  overlap: 0.4,
  stagger: 0.25,
  crossing: 'woven',
  crossGap: 0.8,
  nameHeight: 5,
  nameGap: 2,
  rules: true,
  rule: 0.6,
  shift: 0,
  frame: 'ring',
  frameGap: 2,
  frameWeight: 1.2,
  ownSize: 90
}

export const useMonogram = create<MonogramSettings & { patch(p: Partial<MonogramSettings>): void }>()(
  persist(
    (set) => ({
      ...MONOGRAM_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:monogram-maker', version: 1 }
  )
)

/** A frame of the user's own, from an SVG file. The app does not keep it from one run to the next; a project does. */
export const useOwnFrame = create<{
  name: string
  doc: FlatDoc | null
  /** the file as it was opened, which a project carries */
  source: SourceFile | null
  open(source: SourceFile, doc: FlatDoc): void
  clear(): void
}>()((set) => ({
  name: '',
  doc: null,
  source: null,
  open: (source, doc) => set({ name: source.name.replace(/\.[^.]+$/, ''), doc, source }),
  clear: () => set({ name: '', doc: null, source: null })
}))
