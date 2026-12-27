/** Saving the jig layout's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { filePiece, isNumber, settingsProject, withoutEnding } from '../../app/toolProject'
import { BED_CHOICES, resizeOutline } from '../../core/jig/layout'
import { readJigOutline } from './outline'
import { JIG_DEFAULTS, type JigSettings, type Outline, useJig, useJigOutline } from './store'

const outline = filePiece({
  id: 'outline',
  what: 'The item outline',
  session: useJigOutline,
  watch: (onChange) => useJigOutline.subscribe(onChange),
  get() {
    const o = useJigOutline.getState()
    return o.source && o.outline ? { source: o.source, with: { width: o.outline.width } } : null
  },
  open(file, saved) {
    const read = readJigOutline(file)
    // the outline may have been given another width than the file's
    const sized = isNumber(saved.width) && saved.width > 0 ? (resizeOutline(read, saved.width) as Outline) : read
    return () => useJigOutline.getState().open(file, sized)
  },
  clear: () => useJigOutline.getState().clear()
})

export const jigProject = settingsProject<JigSettings>({
  store: useJig,
  blank: JIG_DEFAULTS,
  choices: {
    bedPreset: BED_CHOICES,
    shape: { rect: true, circle: true, outline: true }
  },
  toFile: withMaterial,
  pieces: [outline],
  name: (s) => `jig ${s.shape === 'outline' ? withoutEnding(useJigOutline.getState().name ?? 'outline') : s.shape === 'circle' ? `${Math.round(s.diameter)} mm circles` : `${Math.round(s.rectW)}x${Math.round(s.rectH)}`}`
})
