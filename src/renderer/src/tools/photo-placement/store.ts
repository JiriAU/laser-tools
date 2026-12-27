import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Source, SourceFile } from '../../app/toolProject'
import type { Box, Pt } from '../../core/bezier/cubic'
import { type Marker, type Picture, type Placement, SHEETS, type SheetSize } from '../../core/placement'
import type { FlatDoc } from '../../core/svg/types'

/** What the photo is measured by: marks the laser scored, something from the list, or a rectangle of any size. */
export type MarkerChoice = 'marks' | SheetSize | 'custom'

export interface PlacementSettings {
  marker: MarkerChoice
  /** the rectangle the laser's marks stand at the corners of */
  marksW: number
  marksH: number
  /** a rectangle of any size */
  customW: number
  customH: number
  /** a sheet from the list lies with its short side across */
  upright: boolean
  /** the top of the item above the marks: its thickness, when both lie on the same surface */
  lift: number
  /** the lens above the marks when the photo was taken */
  cameraHeight: number
  /** how the engraving shows on the item: darker than it, or lighter */
  shade: 'dark' | 'light'
  /** how much of the photo the proof picture shows around the artwork */
  proofRoom: number
}

export const PLACEMENT_DEFAULTS: PlacementSettings = {
  marker: 'marks',
  marksW: 240,
  marksH: 160,
  customW: 100,
  customH: 100,
  upright: false,
  lift: 0,
  cameraHeight: 450,
  shade: 'dark',
  proofRoom: 30
}

/** The marker the settings describe. */
export function markerOf(s: PlacementSettings): Marker {
  if (s.marker === 'marks') return { kind: 'marks', width: s.marksW, height: s.marksH }
  if (s.marker === 'custom') return { kind: 'sheet', width: s.customW, height: s.customH }
  const sheet = SHEETS[s.marker]
  return s.upright ? { kind: 'sheet', width: sheet.height, height: sheet.width } : { kind: 'sheet', width: sheet.width, height: sheet.height }
}

export const usePlacementSettings = create<PlacementSettings & { patch(p: Partial<PlacementSettings>): void }>()(
  persist(
    (set) => ({
      ...PLACEMENT_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:photo-placement', version: 1 }
  )
)

export interface PlacedPhoto {
  name: string
  /** the photo's pixels, the right way up */
  picture: Picture
  /** the same photo for showing on the screen */
  href: string
  /** the file it was read from, or the sample */
  source: Source
}

export interface PlacedArtwork {
  name: string
  doc: FlatDoc
  /** what is drawn in it, in the file's own coordinates */
  box: Box
  /** the file it was read from */
  source: SourceFile
}

interface PlacementSession {
  photo: PlacedPhoto | null
  /** where the marker's four corners are in the photo, in its pixels, clockwise from the first */
  points: Pt[]
  artwork: PlacedArtwork | null
  placement: Placement
  setPhoto(photo: PlacedPhoto | null, points?: Pt[]): void
  setPoint(index: number, at: Pt): void
  setArtwork(artwork: PlacedArtwork | null, placement?: Placement): void
  place(p: Partial<Placement>): void
}

/** Four points a little way in from a photo's corners: somewhere to start dragging from. */
export function startingPoints(width: number, height: number): Pt[] {
  return [
    { x: width * 0.25, y: height * 0.25 },
    { x: width * 0.75, y: height * 0.25 },
    { x: width * 0.75, y: height * 0.75 },
    { x: width * 0.25, y: height * 0.75 }
  ]
}

/** The photo, the marks on it and the artwork: kept while the app runs, and in a project when one is saved. */
export const usePlacement = create<PlacementSession>((set, get) => ({
  photo: null,
  points: [],
  artwork: null,
  placement: { x: 0, y: 0, width: 50, turn: 0 },
  setPhoto: (photo, points) => {
    const before = get().photo
    if (before && before.href !== photo?.href) URL.revokeObjectURL(before.href)
    set({ photo, points: photo ? (points ?? startingPoints(photo.picture.width, photo.picture.height)) : [] })
  },
  setPoint: (index, at) => set((s) => ({ points: s.points.map((p, i) => (i === index ? at : p)) })),
  setArtwork: (artwork, placement) => set((s) => ({ artwork, placement: placement ?? s.placement })),
  place: (p) => set((s) => ({ placement: { ...s.placement, ...p } }))
}))
