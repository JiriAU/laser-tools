/** Saving the tumbler tool's work as a project and opening it again. */

import { fontSettings } from '../../app/projectFont'
import type { ToolProject } from '../../app/tool'
import { serializeDoc } from '../../core/svg/serialize'
import { type LoadedArtwork, useArtwork } from './artwork'
import { BLANK_PROJECT, type ProjectSettings, projectKey, projectSettings, readProjectData, settingsFromProject, writeProjectData } from './projectData'
import { useSettings } from './store'

/**
 * The font of the names in bulk. Where none is chosen the names panel takes one by itself, which
 * is no change to a project (see app/projectFont): it must not mark a project as changed, and it
 * must not be a step for undo, which could never get back past it.
 */
const fonts = fontSettings<ProjectSettings['names']>(['fontId', 'fontLabel'])

/** A key with the font the names take by themselves counted as no font chosen. */
function settled(key: string): string {
  const taken = fonts.taken()
  if (taken === null) return key
  const [settings, artwork] = JSON.parse(key) as [ProjectSettings, unknown]
  if (settings.names.fontId !== taken) return key
  return JSON.stringify([{ ...settings, names: { ...settings.names, fontId: '', fontLabel: '' } }, artwork])
}

/** The project as undo keeps it: the settings copied, the loaded files as they are in hand. */
interface Snapshot {
  settings: ProjectSettings
  items: LoadedArtwork[]
}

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

  same(a, b) {
    return a === b || settled(a) === settled(b)
  },

  watch(onChange) {
    const stopSettings = useSettings.subscribe(onChange)
    const stopArtwork = useArtwork.subscribe(onChange)
    // once the fonts are listed, a font the names took by themselves is known for what it is
    const stopFonts = fonts.watch(onChange)
    return () => {
      stopSettings()
      stopArtwork()
      stopFonts()
    }
  },

  snapshot(): Snapshot {
    return { settings: structuredClone(projectSettings(useSettings.getState())), items: useArtwork.getState().items }
  },

  restore(snapshot) {
    const { settings, items } = snapshot as Snapshot
    return useArtwork.getState().putBack(items, () => {
      useSettings.setState((s) => {
        const next = settingsFromProject(settings, s.view)
        // which name the preview shows is not the project's: it stays, as long as the list is the one it was chosen from
        return next.names && next.names.list === s.names.list ? { ...next, names: { ...next.names, shown: s.names.shown } } : next
      })
    })
  },

  suggestName() {
    const s = useSettings.getState()
    const first = useArtwork.getState().items[0]
    const base = first?.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '_').trim()
    if (base) return s.variant === 'pattern' ? `${base} pattern` : base
    return 'tumbler'
  }
}
