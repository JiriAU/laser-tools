/** Saving the tumbler tool's work as a project and opening it again. */

import type { ToolProject } from '../../app/tool'
import { serializeDoc } from '../../core/svg/serialize'
import { useArtwork } from './artwork'
import { BLANK_PROJECT, projectKey, projectSettings, readProjectData, settingsFromProject, writeProjectData } from './projectData'
import { useSettings } from './store'

export const tumblerProject: ToolProject = {
  write() {
    // a file the quick fix has repaired is kept as it was opened, with the repaired drawing beside it
    const artwork = useArtwork.getState().items.map((item) => ({
      name: item.name,
      scale: item.scale,
      bytes: item.bytes,
      ...(item.repair ? { repair: { svg: serializeDoc(item.doc), done: item.repair.done } } : {})
    }))
    return writeProjectData(useSettings.getState(), artwork)
  },

  async read(data) {
    // everything is checked before anything on screen changes
    const project = readProjectData(data)
    const failed = await useArtwork.getState().restore(project.artwork, () => {
      useSettings.setState((s) => settingsFromProject(project.settings, s.view))
    })
    return [...project.problems, ...failed]
  },

  clear() {
    useSettings.setState((s) => settingsFromProject(BLANK_PROJECT, s.view))
    useArtwork.getState().clear()
  },

  key() {
    return projectKey(projectSettings(useSettings.getState()), useArtwork.getState().items)
  },

  blankKey() {
    return projectKey(BLANK_PROJECT, [])
  },

  watch(onChange) {
    const stopSettings = useSettings.subscribe(onChange)
    const stopArtwork = useArtwork.subscribe(onChange)
    return () => {
      stopSettings()
      stopArtwork()
    }
  },

  suggestName() {
    const s = useSettings.getState()
    const first = useArtwork.getState().items[0]
    const base = first?.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '_').trim()
    if (base) return s.variant === 'pattern' ? `${base} pattern` : base
    return 'tumbler'
  }
}
