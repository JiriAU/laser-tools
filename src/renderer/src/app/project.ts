/**
 * The open projects: every tool has one of its own. Which file each is, whether it has changes
 * that are not saved, and the commands of the File menu, which work on the project of the tool
 * on screen. What a project holds is up to the tool; see ToolProject.
 */

import { create } from 'zustand'
import { newProjectName, type OpenedProject, PROJECT_EXTENSION, type RecentProject } from '../../../shared/api'
import { errorText, platform } from '../platform'
import { useApp } from './appStore'
import { forgetHistory, noteChange, redo, resetHistory, trackHistory, undo } from './history'
import { readProjectFile, writeProjectFile } from './projectFile'
import type { ToolDefinition, ToolProject } from './tool'
import { TOOLS } from './toolRegistry'

export type Answer = 'save' | 'discard' | 'cancel'

export interface Notice {
  tone: 'good' | 'warn' | 'bad'
  text: string
}

/** The project a tool has open. */
export interface OpenProject {
  /** file name of the project; null while it has not been saved */
  name: string | null
  /** where the file is; null while it has not been saved, and in a browser */
  path: string | null
  /** the project differs from its file, or from a blank project while it has no file */
  dirty: boolean
}

/** A project nobody has saved or changed. */
const UNTOUCHED: OpenProject = { name: null, path: null, dirty: false }

interface ProjectStore {
  /** the open project of each tool, by the tool's id; a tool that is not here has an untouched one */
  open: Record<string, OpenProject>
  busy: 'open' | 'save' | null
  /** what the last command has to say */
  notice: Notice | null
  /** the id of the tool whose project the question on screen, whether to save first, is about */
  asking: string | null
  recent: RecentProject[]
}

export const useProject = create<ProjectStore>(() => ({
  open: {},
  busy: null,
  notice: null,
  asking: null,
  recent: []
}))

export function activeTool(): ToolDefinition {
  return TOOLS.find((t) => t.id === useApp.getState().toolId) ?? TOOLS[0]
}

function openOf(toolId: string): OpenProject {
  return useProject.getState().open[toolId] ?? UNTOUCHED
}

function setOpen(toolId: string, patch: Partial<OpenProject>): void {
  useProject.setState((s) => ({ open: { ...s.open, [toolId]: { ...(s.open[toolId] ?? UNTOUCHED), ...patch } } }))
}

/** The open project of the tool on screen. */
export function useOpenProject(): OpenProject {
  const toolId = useApp((s) => s.toolId)
  const id = (TOOLS.find((t) => t.id === toolId) ?? TOOLS[0]).id
  return useProject((s) => s.open[id] ?? UNTOUCHED)
}

/** For each tool, the key of its project as it was last saved, opened or started. */
const clean = new Map<string, string>()
/** The tools whose projects are followed, each with the function that stops it. */
const followed = new Map<string, () => void>()
let answer: ((a: Answer) => void) | null = null

function refreshDirty(tool: ToolDefinition, key?: string): void {
  const project = tool.project.ready()
  if (!project) return
  let was = clean.get(tool.id)
  if (was === undefined) {
    was = project.blankKey()
    clean.set(tool.id, was)
  }
  key ??= project.key()
  const dirty = !(project.same ? project.same(key, was) : key === was)
  if (dirty !== openOf(tool.id).dirty) setOpen(tool.id, { dirty })
}

/**
 * Read a tool's project code, if that has not been done, and follow its project from then on.
 * A tool nobody has opened yet has nothing to follow: what it was last set to is kept by the app,
 * and counts as changes to a project without a file once the tool is opened.
 */
async function follow(tool: ToolDefinition): Promise<ToolProject> {
  const project = await tool.project.load()
  if (!followed.has(tool.id)) {
    // undo starts here: there is no way back into what the tool was set to before it was first shown
    trackHistory(tool.id, project)
    followed.set(
      tool.id,
      project.watch(() => {
        const key = project.key()
        refreshDirty(tool, key)
        noteChange(tool.id, key)
      })
    )
    refreshDirty(tool)
  }
  return project
}

function markClean(tool: ToolDefinition, project: ToolProject): void {
  clean.set(tool.id, project.key())
  setOpen(tool.id, { dirty: false })
}

async function refreshRecent(): Promise<void> {
  try {
    useProject.setState({ recent: await platform.recentProjects() })
  } catch {
    // the list stays as it was
  }
}

/** A field that is being typed in takes its value when it loses the focus: do that before reading the project. */
function commitEdits(): void {
  const el = document.activeElement
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.blur()
}

/** Ask whether to save a tool's project first. */
function ask(tool: ToolDefinition): Promise<Answer> {
  answer?.('cancel')
  return new Promise((resolve) => {
    answer = (a) => {
      answer = null
      useProject.setState({ asking: null })
      resolve(a)
    }
    useProject.setState({ asking: tool.id })
  })
}

/** The answer to the question on screen. */
export function answerQuestion(a: Answer): void {
  answer?.(a)
}

/** True when a tool's project may be replaced: it has no changes, they were saved, or the user gave them up. */
async function mayDiscard(tool: ToolDefinition): Promise<boolean> {
  commitEdits()
  if (!openOf(tool.id).dirty) return true
  const a = await ask(tool)
  if (a === 'cancel') return false
  if (a === 'save') return saveWith(tool, false)
  return true
}

function idle(): boolean {
  const s = useProject.getState()
  return s.busy === null && s.asking === null
}

function failed(what: string, e: unknown): void {
  useProject.setState({ notice: { tone: 'bad', text: `${what} ${errorText(e)}` } })
}

export async function newProject(): Promise<void> {
  if (!idle()) return
  const tool = activeTool()
  try {
    const project = await follow(tool)
    if (!(await mayDiscard(tool))) return
    project.clear()
    resetHistory(tool.id)
    setOpen(tool.id, { name: null, path: null })
    useProject.setState({ notice: null })
    markClean(tool, project)
  } catch (e) {
    failed('A new project could not be started.', e)
  }
}

/**
 * Open a project file in the tool it was made with, whichever tool is on screen. The file is
 * picked first, since only it says which tool's project it replaces; that tool is then asked
 * about, and shown.
 */
async function open(pick: () => Promise<OpenedProject | null>): Promise<void> {
  if (!idle()) return
  useProject.setState({ busy: 'open', notice: null })
  try {
    const file = await pick()
    if (!file) return
    const content = readProjectFile(file.text)
    const tool = TOOLS.find((t) => t.id === content.tool)
    if (!tool) throw new Error('This project was made with a tool this version of the app does not have.')
    const project = await follow(tool)
    // the question, and saving from it, need the commands free again
    useProject.setState({ busy: null })
    if (!(await mayDiscard(tool))) return
    useProject.setState({ busy: 'open' })
    const problems = await project.read(content.data)
    resetHistory(tool.id)
    useApp.getState().setTool(tool.id)
    setOpen(tool.id, { name: file.name, path: file.path })
    useProject.setState({
      notice:
        problems.length > 0
          ? { tone: 'warn', text: `Opened ${file.name}, but not all of it: ${problems.join(' ')}` }
          : { tone: 'good', text: `Opened ${file.name}` }
    })
    markClean(tool, project)
  } catch (e) {
    failed('The project could not be opened.', e)
  } finally {
    useProject.setState({ busy: null })
    void refreshRecent()
  }
}

export function openProject(): Promise<void> {
  return open(() => platform.openProject())
}

export function openRecentProject(path: string): Promise<void> {
  return open(() => platform.openRecentProject(path))
}

export async function clearRecentProjects(): Promise<void> {
  await platform.clearRecentProjects()
  await refreshRecent()
}

/** Resolves to true when the tool's project is on disk afterwards. */
async function saveWith(tool: ToolDefinition, saveAs: boolean): Promise<boolean> {
  if (useProject.getState().busy !== null) return false
  commitEdits()
  useProject.setState({ busy: 'save', notice: null })
  try {
    const project = await follow(tool)
    const { name, path } = openOf(tool.id)
    const key = project.key()
    const text = writeProjectFile({ tool: tool.id, data: project.write() }, __APP_VERSION__)
    // Save writes a project from an earlier version back where it is, under the name it has.
    // Only a new file gets today's ending.
    const asNewFile = saveAs || path === null
    const saved = await platform.saveProject({
      path,
      saveAs,
      defaultName: name === null ? `${project.suggestName()}.${PROJECT_EXTENSION}` : asNewFile ? newProjectName(name) : name,
      text
    })
    if (!saved) return false
    clean.set(tool.id, key)
    setOpen(tool.id, { name: saved.name, path: saved.path })
    useProject.setState({ notice: { tone: 'good', text: `Saved ${saved.name}` } })
    refreshDirty(tool)
    return true
  } catch (e) {
    failed('The project could not be saved.', e)
    return false
  } finally {
    useProject.setState({ busy: null })
    void refreshRecent()
  }
}

/** The Save commands of the menu, for the project of the tool on screen. Resolves to true when it is on disk afterwards. */
export function saveProject(saveAs = false): Promise<boolean> {
  return saveWith(activeTool(), saveAs)
}

/**
 * Edit > Undo and Redo, for the project of the tool on screen. A number that is being typed is
 * taken first, as when its field is left: it is then the step that is undone.
 */
async function step(back: boolean): Promise<void> {
  if (!idle()) return
  const tool = activeTool()
  const field = document.activeElement
  if (field instanceof HTMLInputElement && field.inputMode === 'decimal') field.blur()
  try {
    await (back ? undo(tool.id) : redo(tool.id))
  } catch (e) {
    failed(back ? 'The last step could not be undone.' : 'The step could not be done again.', e)
  }
}

export function undoProject(): Promise<void> {
  return step(true)
}

export function redoProject(): Promise<void> {
  return step(false)
}

export function dismissNotice(): void {
  useProject.setState({ notice: null })
}

/** A project with a file of its own that has changes: closing the window would lose them. */
function unsaved(project: OpenProject): boolean {
  return project.dirty && project.path !== null
}

/**
 * True when the window may go: nothing would be lost, the work was saved, or the user gave it up.
 * Asks first, about each tool's project that would lose work, the one on screen first. Used for
 * closing and for restarting to install an update.
 */
export async function mayClose(): Promise<boolean> {
  if (useProject.getState().asking !== null) return false
  commitEdits()
  const active = activeTool()
  // a project that was never given a file is not asked about: its settings are kept by the app as before
  const atRisk = [active, ...TOOLS.filter((t) => t !== active)].filter((t) => unsaved(openOf(t.id)))
  for (const tool of atRisk) {
    if (!(await mayDiscard(tool))) return false
  }
  return true
}

/** Close the window, asking first when work would be lost. */
export async function closeWindow(): Promise<void> {
  if (!(await mayClose())) return
  await platform.setUnsaved(false)
  window.close()
}

/** The shell holds the window open while a saved project of any tool has changes. */
function guarded(s: ProjectStore): boolean {
  return Object.values(s.open).some(unsaved)
}

/** Tell the shell again whether closing would lose work, after the window was let go but then stayed. */
export function restoreGuard(): void {
  void platform.setUnsaved(guarded(useProject.getState()))
}

/** Start following the projects. Returns the function that stops it. */
export function startProjects(): () => void {
  // The project of the tool on screen is followed from the start, and every other tool's from
  // the first time that tool is shown or one of its projects is opened.
  const followActive = (): void => void follow(activeTool()).catch(() => undefined)
  followActive()
  const stopTool = useApp.subscribe((s, before) => {
    if (s.toolId !== before.toolId) followActive()
  })
  const stopGuard = useProject.subscribe((s, before) => {
    if (guarded(s) !== guarded(before)) void platform.setUnsaved(guarded(s))
  })
  const stopClose = platform.onCloseRequest(() => void closeWindow())
  void refreshRecent()
  return () => {
    stopTool()
    for (const stop of followed.values()) stop()
    followed.clear()
    forgetHistory()
    stopGuard()
    stopClose()
  }
}
