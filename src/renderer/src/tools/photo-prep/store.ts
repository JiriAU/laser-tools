import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { LINE_ART_DEFAULTS, LINE_ART_STYLES, type LineArtLook, type LineArtStyle } from '../../core/lineart'
import type { Source } from '../../app/toolProject'
import { type Crop, WHOLE } from '../../core/raster/crop'
import type { DitherKind } from '../../core/raster/dither'

/** A shape the kept part of the photo is held to, or any shape. */
export type PhotoShape = 'free' | '1:1' | '4:3' | '3:2' | '16:9' | '3:4' | '2:3' | '9:16'

/** The shapes, with their width over height. */
export const SHAPES: { value: PhotoShape; label: string; shape: number | null }[] = [
  { value: 'free', label: 'Any shape', shape: null },
  { value: '1:1', label: 'Square', shape: 1 },
  { value: '4:3', label: '4 : 3, lying', shape: 4 / 3 },
  { value: '3:2', label: '3 : 2, lying', shape: 3 / 2 },
  { value: '16:9', label: '16 : 9, lying', shape: 16 / 9 },
  { value: '3:4', label: '3 : 4, upright', shape: 3 / 4 },
  { value: '2:3', label: '2 : 3, upright', shape: 2 / 3 },
  { value: '9:16', label: '9 : 16, upright', shape: 9 / 16 }
]

export interface PhotoSettings {
  shape: PhotoShape
  /** width the photo is engraved at; its height follows from the kept part */
  width: number
  /** engraved lines in a centimetre: the photo gets one row of pixels for each */
  linesPerCm: number
  /** light and dark change places, for a coating that is darker than what is under it */
  negative: boolean
  /** the grey that becomes black, 0 to 1 */
  black: number
  /** the grey that becomes white, 0 to 1 */
  white: number
  /** -1 darker to 1 lighter */
  brightness: number
  /** -1 flatter to 1 harder */
  contrast: number
  /** 0 none to 3 very strong */
  sharpen: number
  dots: 'none' | DitherKind
  /** halftone: from the middle of one dot to the next */
  spacing: number
  /** halftone: how far the rows of dots are turned, in degrees */
  angle: number
  /** the colours the result is shown in */
  colours: 'tumbler' | 'plain'
  /** what the photo is turned into: a picture of dots, or a drawing of dots and lines */
  make: 'dots' | 'lineart'
  /** line art: the kind of marks */
  style: LineArtStyle
  /** line art: the settings of every kind, each kept while another is tried */
  looks: Record<LineArtStyle, LineArtLook>
}

export const PHOTO_DEFAULTS: PhotoSettings = {
  shape: 'free',
  width: 80,
  linesPerCm: 100,
  negative: true,
  black: 0,
  white: 1,
  brightness: 0,
  contrast: 0,
  sharpen: 0.5,
  dots: 'floyd',
  spacing: 0.5,
  angle: 45,
  colours: 'tumbler',
  make: 'dots',
  style: 'halftone',
  looks: LINE_ART_DEFAULTS
}

/** The tone settings as they start, for putting them back. */
export const PLAIN: Pick<PhotoSettings, 'black' | 'white' | 'brightness' | 'contrast' | 'sharpen'> = {
  black: PHOTO_DEFAULTS.black,
  white: PHOTO_DEFAULTS.white,
  brightness: PHOTO_DEFAULTS.brightness,
  contrast: PHOTO_DEFAULTS.contrast,
  sharpen: PHOTO_DEFAULTS.sharpen
}

interface PhotoActions {
  patch(p: Partial<PhotoSettings>): void
  /** change the settings of the kind of line art that is chosen */
  patchLook(p: Partial<LineArtLook>): void
  /** put them back to what they start as */
  resetLook(): void
}

export const usePhotoSettings = create<PhotoSettings & PhotoActions>()(
  persist(
    (set) => ({
      ...PHOTO_DEFAULTS,
      patch: (p) => set(p),
      patchLook: (p) => set((s) => ({ looks: { ...s.looks, [s.style]: { ...s.looks[s.style], ...p } } })),
      resetLook: () => set((s) => ({ looks: { ...s.looks, [s.style]: LINE_ART_DEFAULTS[s.style] } }))
    }),
    {
      name: 'engraving-tools:photo-prep',
      version: 1,
      // settings saved before line art was there have none of its own: they get the ones it starts with
      merge: (saved, current) => {
        const kept = (saved ?? {}) as Partial<PhotoSettings>
        const looks = { ...LINE_ART_DEFAULTS }
        for (const style of LINE_ART_STYLES) looks[style] = { ...LINE_ART_DEFAULTS[style], ...(kept.looks?.[style] ?? {}) }
        return {
          ...current,
          ...kept,
          make: kept.make === 'lineart' ? 'lineart' : 'dots',
          style: LINE_ART_STYLES.includes(kept.style as LineArtStyle) ? (kept.style as LineArtStyle) : current.style,
          looks
        }
      }
    }
  )
)

export interface Photo {
  name: string
  bitmap: ImageBitmap
  /** the file it was read from, or the sample */
  source: Source
  /** a smaller copy, for the view the photo is cropped in */
  shown: string
}

interface PhotoStore {
  photo: Photo | null
  /** the part of the photo that is kept */
  crop: Crop
  set(photo: Photo | null, crop?: Crop): void
  setCrop(crop: Crop): void
}

/** Kept while the app runs, and not from one run to the next. */
export const usePhoto = create<PhotoStore>()((set) => ({
  photo: null,
  crop: WHOLE,
  set: (photo, crop = WHOLE) => set({ photo, crop }),
  setCrop: (crop) => set({ crop })
}))
