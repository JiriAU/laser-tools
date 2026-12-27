/** Saving the slice form tool's work as a project and opening it again. */

import { withMaterial } from '../../app/projectMaterial'
import { filePiece, settingsProject, withoutEnding } from '../../app/toolProject'
import { BED_CHOICES } from '../../core/jig/layout'
import { parseStl } from '../../core/sliceform/mesh'
import { SLICE_DEFAULTS, type SliceFormSettings, useSliceForm, useSliceModel } from './store'

const model = filePiece({
  id: 'model',
  what: 'The 3D model',
  session: useSliceModel,
  watch: (onChange) => useSliceModel.subscribe(onChange),
  get() {
    const m = useSliceModel.getState().model
    return m ? { source: m.source, with: {} } : null
  },
  open(file) {
    const mesh = parseStl(file.bytes)
    return () => useSliceModel.getState().set({ name: file.name, mesh, source: file })
  },
  clear: () => useSliceModel.getState().set(null)
})

export const sliceFormProject = settingsProject<SliceFormSettings>({
  store: useSliceForm,
  blank: SLICE_DEFAULTS,
  view: ['view', 'apart'],
  choices: {
    shape: { sphere: true, egg: true, heart: true, torus: true, file: true },
    bed: BED_CHOICES,
    view: { '3d': true, sheets: true }
  },
  toFile: withMaterial,
  pieces: [model],
  name: (s) => `${s.shape === 'file' ? withoutEnding(useSliceModel.getState().model?.name ?? 'model') : s.shape} slice form`
})
