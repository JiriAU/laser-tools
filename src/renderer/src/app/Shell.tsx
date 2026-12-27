import { type ReactNode, Suspense, useEffect, useState } from 'react'
import { AppMenu } from './AppMenu'
import { useApp } from './appStore'
import { AboutDialog, NoticeToast, SaveFirstDialog, SettingsDialog } from './dialogs'
import { newProject, openProject, redoProject, saveProject, startProjects, undoProject, useOpenProject } from './project'
import { type ToolDefinition, TOOLS } from './toolRegistry'
import { ToolFinder } from './ToolFinder'
import { ToolRail } from './ToolRail'
import { UpdateDialog } from './UpdateDialog'
import { checkIfAtRest, startUpdates } from './updateStore'

/** The keys of the menu commands. They are left alone while a dialog is open. */
/**
 * Whether what has the keyboard is a field of text. A number field is none: it takes its number
 * when it is left, and the number is what undo is about.
 */
function typesText(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return !target.readOnly
  if (target instanceof HTMLInputElement) {
    return !target.readOnly && target.inputMode !== 'decimal' && ['text', 'search', 'url', 'email', 'tel', 'password', 'number'].includes(target.type)
  }
  return target instanceof HTMLElement && target.isContentEditable
}

function useShortcuts(openSettings: () => void, openFinder: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // AltGr arrives as Ctrl+Alt: that is typing, not a command
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      if (document.querySelector('dialog[open]')) return
      const key = e.key.toLowerCase()
      let run: (() => void) | null = null
      if (key === 's') run = () => void saveProject(e.shiftKey)
      // where text is typed, undo is the field's own: what was typed there goes first
      else if (key === 'z' && !typesText(e.target)) run = () => void (e.shiftKey ? redoProject() : undoProject())
      else if (e.shiftKey) return
      else if (key === 'y' && !typesText(e.target)) run = () => void redoProject()
      else if (key === 'n') run = () => void newProject()
      else if (key === 'o') run = () => void openProject()
      else if (key === ',') run = openSettings
      else if (key === 'k') run = openFinder
      // the digits by where they are on the keyboard: some layouts need Shift to type them
      else if (e.code === 'Digit1') run = () => useApp.getState().togglePanel('left')
      else if (e.code === 'Digit2') run = () => useApp.getState().togglePanel('right')
      if (!run) return
      e.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openSettings, openFinder])
}

/**
 * Once the window has had a quiet moment after the start, the other tools are read one at a time
 * in the background, so that opening one later is as quick as before they were split off.
 */
function usePreloadTools(): void {
  useEffect(() => {
    let stopped = false
    const idle = (): Promise<void> =>
      new Promise((done) => (window.requestIdleCallback ? window.requestIdleCallback(() => done(), { timeout: 2000 }) : setTimeout(done, 200)))
    const start = setTimeout(async () => {
      await preloadSettings()
      for (const tool of TOOLS) {
        if (stopped) return
        await idle()
        // a tool that cannot be read says so when it is opened
        await tool.component.preload().catch(() => undefined)
        await tool.project.load().catch(() => undefined)
      }
    }, 1500)
    return () => {
      stopped = true
      clearTimeout(start)
    }
  }, [])
}

/**
 * The tool to show. A tool whose code is not read yet is read first while the one before it stays
 * on screen, so the window does not go blank in between. (The first tool has nothing before it.)
 */
function useShownTool(active: ToolDefinition): ToolDefinition {
  const [shown, setShown] = useState(active)
  useEffect(() => {
    if (active.component.isLoaded()) {
      setShown(active)
      return
    }
    let live = true
    // a tool that cannot be read is shown anyway, and its Suspense says so
    const show = (): void => {
      if (live) setShown(active)
    }
    active.component.preload().then(show, show)
    return () => {
      live = false
    }
  }, [active])
  return shown
}

/** Read the code of every tool's part of the Settings window. */
function preloadSettings(): Promise<unknown> {
  // a part that cannot be read says so in the window
  return Promise.all(TOOLS.map((t) => t.settings?.preload().catch(() => undefined)))
}

/** Shown while the code of a tool is read, which takes a moment only the first time. */
function ToolLoading(): ReactNode {
  return <div data-tool-loading className="flex h-full items-center justify-center text-[12.5px] text-muted" />
}

/** The window's title says which project the tool on screen has open and whether it has changes. */
function useWindowTitle(): void {
  const { name, dirty } = useOpenProject()
  useEffect(() => {
    document.title = name ? `${dirty ? '● ' : ''}${name} – Laser Tools` : 'Laser Tools'
  }, [name, dirty])
}

export function Shell(): ReactNode {
  const toolId = useApp((s) => s.toolId)
  const setTool = useApp((s) => s.setTool)
  const active = TOOLS.find((t) => t.id === toolId) ?? TOOLS[0]
  const shown = useShownTool(active)
  const Active = shown.component
  const [dialog, setDialog] = useState<'settings' | 'about' | 'update' | 'finder' | null>(null)
  // the tools' parts of the Settings window are read first, so that it opens whole
  const [openSettings] = useState(() => () => void preloadSettings().then(() => setDialog('settings')))

  useEffect(() => startProjects(), [])
  useEffect(() => startUpdates(), [])
  const [openFinder] = useState(() => () => setDialog('finder'))
  useShortcuts(openSettings, openFinder)
  useWindowTitle()
  usePreloadTools()

  return (
    <div className="flex h-full flex-col">
      <AppMenu
        onSettings={openSettings}
        onFindTool={openFinder}
        onAbout={() => setDialog('about')}
        onCheckForUpdates={() => {
          setDialog('update')
          checkIfAtRest()
        }}
        onUpdates={() => setDialog('update')}
      />
      <div className="flex min-h-0 flex-1">
        <ToolRail activeId={active.id} onOpen={setTool} />
        <div className="min-w-0 flex-1" data-tool={shown.id}>
          <Suspense fallback={<ToolLoading />}>
            <Active />
          </Suspense>
        </div>
      </div>
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'finder' && <ToolFinder activeId={active.id} onOpen={setTool} onClose={() => setDialog(null)} />}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
      {dialog === 'update' && <UpdateDialog onClose={() => setDialog(null)} />}
      <SaveFirstDialog />
      <NoticeToast />
    </div>
  )
}
