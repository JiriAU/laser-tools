/** Saving the sound wave tool's work as a project and opening it again. */

import { fontSettings } from '../../app/projectFont'
import { filePiece, isNumber, settingsProject } from '../../app/toolProject'
import { sampleClip } from '../../core/soundwave/peaks'
import { readAudio } from './audio'
import { SAMPLE_NAME, SOUND_WAVE_DEFAULTS, type SoundWaveSettings, recordingName, useRecording, useSoundWave } from './store'

/** The part of the recording in use, as a file has it; undefined, for all of it, when it has none. */
function readPart(saved: Record<string, unknown>): { from: number; to: number } | undefined {
  return isNumber(saved.from) && isNumber(saved.to) ? { from: saved.from, to: saved.to } : undefined
}

/** The recording as it was opened, with the part of it in use. */
const recording = filePiece({
  id: 'recording',
  what: 'The recording',
  session: useRecording,
  watch: (onChange) => useRecording.subscribe(onChange),
  get() {
    const rec = useRecording.getState()
    return rec.clip && rec.source ? { source: rec.source, with: { from: rec.from, to: rec.to } } : null
  },
  async open(file, saved) {
    const clip = await readAudio(file.bytes)
    return () => useRecording.getState().set(recordingName(file), clip, file, readPart(saved))
  },
  openSample(saved) {
    const clip = sampleClip()
    return () => useRecording.getState().set(SAMPLE_NAME, clip, 'sample', readPart(saved))
  },
  clear: () => useRecording.getState().clear()
})

export const soundWaveProject = settingsProject<SoundWaveSettings>({
  store: useSoundWave,
  blank: SOUND_WAVE_DEFAULTS,
  choices: {
    style: { bars: true, outline: true, ring: true },
    side: { both: true, up: true },
    job: { engrave: true, cut: true },
    qrPlace: { right: true, below: true, inside: true },
    qrEngrave: { squares: true, background: true }
  },
  pieces: [recording],
  fonts: fontSettings<SoundWaveSettings>(['fontId', 'fontLabel']),
  name: (s) => s.caption.trim() || useRecording.getState().name || 'sound wave'
})
