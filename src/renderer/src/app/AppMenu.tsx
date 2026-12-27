import { Redo2, Settings, Undo2, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { isDesktop } from '../platform'
import { type MenuDefinition, type MenuEntry, MenuBar } from '../ui/Menu'
import { useApp } from './appStore'
import { useHistory } from './history'
import { PANEL_SHORTCUT } from './Panels'
import {
  activeTool,
  clearRecentProjects,
  closeWindow,
  newProject,
  openProject,
  openRecentProject,
  redoProject,
  saveProject,
  undoProject,
  useOpenProject,
  useProject
} from './project'
import { FINDER_SHORTCUT } from './ToolFinder'
import { TOOL_GROUPS, TOOLS } from './toolRegistry'
import { UpdatePill } from './UpdateDialog'

const SEPARATOR: MenuEntry = { kind: 'separator' }

/** The end of a folder's path, which is the part that tells two projects apart. */
function shortFolder(folder: string): string {
  const parts = folder.split(/[\\/]/).filter(Boolean)
  return parts.length <= 2 ? folder : `\u2026\\${parts.slice(-2).join('\\')}`
}

/** The bar along the top of the window: the menus, the name of the project, and the way into the settings. */
export function AppMenu(props: {
  onSettings: () => void
  /** open a tool by typing its name */
  onFindTool: () => void
  onAbout: () => void
  /** look for a newer version and show how that goes */
  onCheckForUpdates: () => void
  /** show where the update that is under way stands */
  onUpdates: () => void
}): ReactNode {
  const { name, dirty } = useOpenProject()
  const busy = useProject((s) => s.busy)
  const recent = useProject((s) => s.recent)
  const panels = useApp((s) => s.panels)
  const togglePanel = useApp((s) => s.togglePanel)
  const resetLayout = useApp((s) => s.resetLayout)
  // re-read when the tool changes
  useApp((s) => s.toolId)
  const setTool = useApp((s) => s.setTool)
  // every tool keeps projects; the commands wait while one is at work
  const noProjects = busy !== null
  // the steps back and forward in the project of the tool on screen
  const onScreen = activeTool().id
  const steps = useHistory((s) => s.steps[onScreen])
  const noUndo = noProjects || !steps || steps.back === 0
  const noRedo = noProjects || !steps || steps.forward === 0

  const file: MenuEntry[] = [
    { kind: 'item', label: 'New project', shortcut: 'Ctrl+N', disabled: noProjects, onSelect: () => void newProject() },
    { kind: 'item', label: 'Open project…', shortcut: 'Ctrl+O', disabled: noProjects, onSelect: () => void openProject() }
  ]
  if (recent.length > 0) {
    file.push(SEPARATOR, { kind: 'heading', label: 'Recent projects' })
    for (const project of recent) {
      file.push({
        kind: 'item',
        label: project.name,
        detail: shortFolder(project.folder),
        title: project.path,
        disabled: noProjects,
        onSelect: () => void openRecentProject(project.path)
      })
    }
    file.push({ kind: 'item', label: 'Clear this list', onSelect: () => void clearRecentProjects() })
  }
  file.push(
    SEPARATOR,
    { kind: 'item', label: 'Save project', shortcut: 'Ctrl+S', disabled: noProjects, onSelect: () => void saveProject() },
    { kind: 'item', label: 'Save project as…', shortcut: 'Ctrl+Shift+S', disabled: noProjects, onSelect: () => void saveProject(true) },
    SEPARATOR,
    { kind: 'item', label: 'Settings…', shortcut: 'Ctrl+,', onSelect: props.onSettings }
  )
  if (isDesktop) file.push(SEPARATOR, { kind: 'item', label: 'Exit', shortcut: 'Alt+F4', onSelect: () => void closeWindow() })

  const help: MenuEntry[] = [{ kind: 'item', label: 'About Laser Tools', onSelect: props.onAbout }]
  // only the desktop app is installed, so only it has anything to update
  if (isDesktop) help.unshift({ kind: 'item', label: 'Check for updates…', onSelect: props.onCheckForUpdates }, SEPARATOR)

  const menus: MenuDefinition[] = [
    { id: 'file', label: 'File', entries: file },
    {
      id: 'edit',
      label: 'Edit',
      entries: [
        { kind: 'item', label: 'Undo', shortcut: 'Ctrl+Z', disabled: noUndo, title: 'Take back the last change to this tool’s project', onSelect: () => void undoProject() },
        { kind: 'item', label: 'Redo', shortcut: 'Ctrl+Y', disabled: noRedo, title: 'Make the change that was taken back again', onSelect: () => void redoProject() }
      ]
    },
    {
      id: 'view',
      label: 'View',
      entries: [
        { kind: 'item', label: 'Left panel', checked: panels.left.open, shortcut: PANEL_SHORTCUT.left, onSelect: () => togglePanel('left') },
        { kind: 'item', label: 'Right panel', checked: panels.right.open, shortcut: PANEL_SHORTCUT.right, onSelect: () => togglePanel('right') },
        SEPARATOR,
        { kind: 'item', label: 'Open a tool…', shortcut: FINDER_SHORTCUT, onSelect: props.onFindTool },
        ...TOOL_GROUPS.flatMap((group): MenuEntry[] => [
          { kind: 'heading', label: group.name },
          ...TOOLS.filter((t) => t.group === group.id).map(
            (t): MenuEntry => ({ kind: 'item', label: t.name, checked: t.id === activeTool().id, title: t.description, onSelect: () => setTool(t.id) })
          )
        ]),
        SEPARATOR,
        {
          kind: 'item',
          label: 'Reset panel layout',
          title: 'Both panels shown at their first width, with every section as it started',
          onSelect: resetLayout
        }
      ]
    },
    { id: 'help', label: 'Help', entries: help }
  ]

  return (
    <header className="relative z-30 flex h-8 shrink-0 items-center border-b border-line bg-panel pr-1.5">
      <div className="flex w-[76px] shrink-0 justify-center" title="Laser Tools">
        <div className="flex h-5 w-5 items-center justify-center rounded bg-accent text-accent-ink">
          <Zap size={12} strokeWidth={2.75} />
        </div>
      </div>
      <MenuBar menus={menus} ariaLabel="Application menu" />
      <div className="ml-2 flex items-center gap-0.5" data-history={`${steps?.back ?? 0},${steps?.forward ?? 0}`}>
        <button
          type="button"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={noUndo}
          onClick={() => void undoProject()}
          className="flex h-6 w-7 items-center justify-center rounded text-muted hover:bg-raised hover:text-text disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted"
        >
          <Undo2 size={15} />
        </button>
        <button
          type="button"
          aria-label="Redo"
          title="Redo (Ctrl+Y)"
          disabled={noRedo}
          onClick={() => void redoProject()}
          className="flex h-6 w-7 items-center justify-center rounded text-muted hover:bg-raised hover:text-text disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted"
        >
          <Redo2 size={15} />
        </button>
      </div>

      {/* the project of the tool on screen, in the middle of the bar whatever stands beside it */}
      <div className="pointer-events-none absolute inset-x-0 flex justify-center">
        <div data-project-name className="flex max-w-[42%] items-center gap-1.5 text-[12.5px] text-muted">
          {dirty && <span aria-label="Changes not saved" title="Changes not saved" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
          <span className="truncate">{name ?? 'Untitled project'}</span>
          {busy && <span className="shrink-0 text-faint">{busy === 'save' ? 'Saving…' : 'Opening…'}</span>}
        </div>
      </div>

      <div className="flex-1" />
      <UpdatePill onOpen={props.onUpdates} />
      <button
        type="button"
        aria-label="Settings"
        title="Settings (Ctrl+,)"
        onClick={props.onSettings}
        className="flex h-6 w-7 items-center justify-center rounded text-muted hover:bg-raised hover:text-text"
      >
        <Settings size={15} />
      </button>
    </header>
  )
}
