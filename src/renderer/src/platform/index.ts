/**
 * File and settings access. Inside the desktop app this goes through native
 * dialogs; in a browser it falls back to a file picker, a download and
 * localStorage, so the same interface can be hosted as a web page.
 */

import {
  type ChosenFolder,
  type DataFile,
  type MapRequest,
  type DesktopApi,
  type OpenFileOptions,
  type OpenedFile,
  type OpenedProject,
  OLD_PROJECT_EXTENSIONS,
  PROJECT_EXTENSION,
  type SaveFileOptions,
  type SaveProjectOptions,
  type SavedProject
} from '../../../shared/api'
import { mapFetch } from '../../../shared/map'
import { RELEASES_PAGE, type UpdateStatus } from '../../../shared/updates'

const PRESETS_KEY = 'engraving-tools:tumbler-presets'
const DATA_PREFIX = 'engraving-tools:data:'

/** The browser's own file picker. */
function pick(options: OpenFileOptions, multiple: boolean): Promise<OpenedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = multiple
    input.accept = options.filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(',')
    input.onchange = async () => {
      const files = [...(input.files ?? [])]
      resolve(await Promise.all(files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }))))
    }
    input.oncancel = () => resolve([])
    input.click()
  })
}

/** The browser's folder picker, where there is one (Chromium). */
interface DirectoryHandle {
  name: string
  getFileHandle(name: string, options: { create: boolean }): Promise<{ createWritable(): Promise<{ write(data: BlobPart): Promise<void>; close(): Promise<void> }> }>
}
const pickDirectory = (window as { showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<DirectoryHandle> }).showDirectoryPicker
const webFolders = new Map<string, DirectoryHandle | null>()

function download(name: string, data: string | Uint8Array): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart]))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const web: DesktopApi = {
  async openFile(options: OpenFileOptions): Promise<OpenedFile | null> {
    return (await pick(options, false))[0] ?? null
  },
  openFiles(options: OpenFileOptions): Promise<OpenedFile[]> {
    return pick(options, true)
  },
  async saveFile(options: SaveFileOptions): Promise<string | null> {
    download(options.defaultName, options.data)
    return options.defaultName
  },
  async loadPresets(): Promise<string | null> {
    return localStorage.getItem(PRESETS_KEY)
  },
  async savePresets(json: string): Promise<void> {
    localStorage.setItem(PRESETS_KEY, json)
  },
  // A browser gives a page no lasting hold on a file: a project is opened with the file picker
  // and saved as a download, and there is no list of recent ones.
  async openProject(): Promise<OpenedProject | null> {
    const file = (await pick({ filters: [{ name: 'Project', extensions: [PROJECT_EXTENSION, ...OLD_PROJECT_EXTENSIONS] }] }, false))[0]
    return file ? { path: null, name: file.name, text: new TextDecoder().decode(file.bytes) } : null
  },
  async openRecentProject(): Promise<OpenedProject> {
    throw new Error('Recent projects are only kept by the desktop app.')
  },
  async saveProject(options: SaveProjectOptions): Promise<SavedProject | null> {
    download(options.defaultName, options.text)
    return { path: null, name: options.defaultName }
  },
  async recentProjects() {
    return []
  },
  async clearRecentProjects(): Promise<void> {},
  async setUnsaved(): Promise<void> {},
  onCloseRequest() {
    return () => {}
  },
  async loadData(file: DataFile): Promise<string | null> {
    return localStorage.getItem(DATA_PREFIX + file)
  },
  async saveData(file: DataFile, json: string): Promise<void> {
    localStorage.setItem(DATA_PREFIX + file, json)
  },
  async chooseFolder(): Promise<ChosenFolder | null> {
    const id = crypto.randomUUID()
    if (!pickDirectory) {
      // no folder picker in this browser: the files arrive as downloads
      webFolders.set(id, null)
      return { id, name: 'Downloads' }
    }
    try {
      const handle = await pickDirectory.call(window, { mode: 'readwrite' })
      webFolders.set(id, handle)
      return { id, name: handle.name }
    } catch {
      return null
    }
  },
  async writeToFolder(folderId: string, fileName: string, data: string | Uint8Array): Promise<void> {
    const handle = webFolders.get(folderId)
    if (handle === undefined) throw new Error('Choose the folder again.')
    if (handle === null) {
      download(fileName, data)
      return
    }
    const file = await (await handle.getFileHandle(fileName, { create: true })).createWritable()
    await file.write(data as BlobPart)
    await file.close()
  },
  async fetchMap(request: MapRequest): Promise<Uint8Array> {
    const f = mapFetch(request)
    const answer = await fetch(f.url, { method: f.method, body: f.body, headers: f.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : undefined })
    if (!answer.ok) throw new Error(`The map server answered ${answer.status}. Try again in a minute.`)
    return new Uint8Array(await answer.arrayBuffer())
  },
  // A page in a browser is always the newest there is: it has nothing to update.
  async updateStatus(): Promise<UpdateStatus> {
    return { version: __APP_VERSION__, mode: 'browser', state: { kind: 'idle' }, asksPermission: false, outcome: null }
  },
  async checkForUpdates(): Promise<void> {},
  async downloadUpdate(): Promise<void> {},
  async cancelUpdate(): Promise<void> {},
  async installUpdate(): Promise<boolean> {
    return false
  },
  async openDownloadPage(): Promise<void> {
    window.open(RELEASES_PAGE, '_blank', 'noopener')
  },
  onUpdateStatus() {
    return () => {}
  }
}

export const platform: DesktopApi = window.desktop ?? web
export const isDesktop = window.desktop !== undefined

/** What went wrong, without the wrapping the desktop bridge puts around a message. */
export function errorText(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e)
  return text.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
}
