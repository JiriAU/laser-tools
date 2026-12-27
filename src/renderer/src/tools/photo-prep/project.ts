/** Saving the photo tool's work as a project and opening it again. */

import { conform, filePiece, isNumber, isRecord, settingsProject } from '../../app/toolProject'
import { LINE_ART_DEFAULTS, LINE_ART_STYLES, type LineArtLook, type LineArtStyle } from '../../core/lineart'
import { type Crop, LEAST_CROP, WHOLE } from '../../core/raster/crop'
import { openPhoto, openSamplePhoto } from './photo'
import { PHOTO_DEFAULTS, type PhotoSettings, usePhoto, usePhotoSettings } from './store'

/** The kept part of a photo as a file has it, held inside the photo; the whole photo when it is none. */
function readCrop(saved: unknown): Crop {
  if (!isRecord(saved) || !isNumber(saved.x) || !isNumber(saved.y) || !isNumber(saved.w) || !isNumber(saved.h)) return WHOLE
  const x = Math.min(1 - LEAST_CROP, Math.max(0, saved.x))
  const y = Math.min(1 - LEAST_CROP, Math.max(0, saved.y))
  return { x, y, w: Math.min(1 - x, Math.max(LEAST_CROP, saved.w)), h: Math.min(1 - y, Math.max(LEAST_CROP, saved.h)) }
}

const photo = filePiece({
  id: 'photo',
  what: 'The photo',
  session: usePhoto,
  watch: (onChange) => usePhoto.subscribe(onChange),
  get() {
    const { photo: open, crop } = usePhoto.getState()
    return open ? { source: open.source, with: { crop } } : null
  },
  async open(file, saved) {
    const read = await openPhoto(file)
    return () => usePhoto.getState().set(read, readCrop(saved.crop))
  },
  async openSample(saved) {
    const read = await openSamplePhoto()
    return () => usePhoto.getState().set(read, readCrop(saved.crop))
  },
  clear: () => usePhoto.getState().set(null)
})

/** The settings of every kind of line art: each kind is read on its own, so one that is missing gets the ones it starts with. */
function readLooks(saved: unknown): Record<LineArtStyle, LineArtLook> {
  const from = isRecord(saved) ? saved : {}
  const looks = { ...LINE_ART_DEFAULTS }
  for (const style of LINE_ART_STYLES) looks[style] = conform(LINE_ART_DEFAULTS[style], from[style])
  return looks
}

export const photoProject = settingsProject<PhotoSettings>({
  store: usePhotoSettings,
  blank: PHOTO_DEFAULTS,
  // the colours the result is looked at in are the app's, not the job's
  view: ['colours'],
  choices: {
    shape: { free: true, '1:1': true, '4:3': true, '3:2': true, '16:9': true, '3:4': true, '2:3': true, '9:16': true },
    dots: { none: true, floyd: true, jarvis: true, stucki: true, atkinson: true, ordered: true, halftone: true },
    colours: { tumbler: true, plain: true },
    make: { dots: true, lineart: true },
    style: { halftone: true, hatch: true, crosshatch: true, spiral: true, stipple: true }
  },
  special: { looks: readLooks },
  pieces: [photo],
  name: () => usePhoto.getState().photo?.name ?? 'photo'
})
