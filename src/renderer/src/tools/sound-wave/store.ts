import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Source, SourceFile } from '../../app/toolProject'
import type { QrEngrave } from '../../core/qr/outline'
import type { QrPlace } from '../../core/soundwave/art'
import type { Clip } from '../../core/soundwave/peaks'
import type { WaveSide, WaveStyle } from '../../core/soundwave/shapes'

export interface SoundWaveSettings {
  style: WaveStyle
  /** the number of bars, or of points along an outline */
  bars: number
  /** bars and outline */
  width: number
  height: number
  /** ring: across the tips of the tallest bars, and the circle they stand round */
  outer: number
  inner: number
  /** how much of its room a bar takes up; the rest is the gap */
  fill: number
  round: boolean
  side: WaveSide
  /** raises the quiet parts toward the loud ones, 0 to 1 */
  lift: number
  /** the shortest a bar is drawn */
  least: number
  job: 'engrave' | 'cut'
  /** join the bars with a strip (a band round a ring) */
  joined: boolean
  spine: number
  /** a line of text under the waveform; empty for none */
  caption: string
  fontId: string
  fontLabel: string
  /** the height of the text's capitals */
  captionHeight: number
  qr: boolean
  qrText: string
  qrPlace: QrPlace
  qrSide: number
  qrEngrave: QrEngrave
  /** room between the waveform, the text and the code */
  gap: number
}

export const SOUND_WAVE_DEFAULTS: SoundWaveSettings = {
  style: 'bars',
  bars: 64,
  width: 150,
  height: 40,
  outer: 100,
  inner: 40,
  fill: 0.6,
  round: true,
  side: 'both',
  lift: 0.3,
  least: 0.8,
  job: 'engrave',
  joined: false,
  spine: 2,
  caption: '',
  fontId: '',
  fontLabel: '',
  captionHeight: 6,
  qr: false,
  qrText: '',
  qrPlace: 'right',
  qrSide: 30,
  qrEngrave: 'squares',
  gap: 5
}

export const useSoundWave = create<SoundWaveSettings & { patch(p: Partial<SoundWaveSettings>): void }>()(
  persist(
    (set) => ({
      ...SOUND_WAVE_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:sound-wave', version: 1 }
  )
)

/** What the sample recording is called. */
export const SAMPLE_NAME = 'Sample'

/** What a recording is called: its file's name without the ending. */
export function recordingName(file: SourceFile): string {
  return file.name.replace(/\.[^.]+$/, '')
}

/** The recording and the part of it in use. Kept while the app runs, and not from one run to the next. */
export interface Recording {
  name: string
  clip: Clip | null
  /** the file the recording was read from, or the sample; null with no recording */
  source: Source | null
  /** the part in use, in seconds */
  from: number
  to: number
  /** Take a recording, with the part of it in use: all of it when none is given. */
  set(name: string, clip: Clip, source: Source, part?: { from: number; to: number }): void
  choose(from: number, to: number): void
  clear(): void
}

export const useRecording = create<Recording>()((set) => ({
  name: '',
  clip: null,
  source: null,
  from: 0,
  to: 0,
  set: (name, clip, source, part) => {
    const seconds = clip.samples.length / clip.rate
    const from = part ? Math.min(seconds, Math.max(0, Math.min(part.from, part.to))) : 0
    const to = part ? Math.min(seconds, Math.max(0, Math.max(part.from, part.to))) : seconds
    // a part with nothing in it would leave nothing to draw
    set({ name, clip, source, from: to > from ? from : 0, to: to > from ? to : seconds })
  },
  choose: (from, to) => set({ from: Math.min(from, to), to: Math.max(from, to) }),
  clear: () => set({ name: '', clip: null, source: null, from: 0, to: 0 })
}))
