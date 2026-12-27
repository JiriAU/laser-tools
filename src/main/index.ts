import { BrowserWindow, Menu, app, dialog, ipcMain, net, shell } from 'electron'
import { createHash } from 'node:crypto'
import { randomUUID } from 'node:crypto'
import { access, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import icon from '../../resources/icon.png?asset'
import {
  type ChosenFolder,
  type DataFile,
  type MapRequest,
  type FileFilter,
  IPC,
  type OpenFileOptions,
  type OpenedFile,
  type OpenedProject,
  OLD_PROJECT_EXTENSIONS,
  PROJECT_EXTENSION,
  PROJECT_FORMAT,
  type RecentProject,
  type SaveFileOptions,
  type SaveProjectOptions,
  type SavedProject
} from '../shared/api'
import { mapFetch } from '../shared/map'
import { quittingForUpdate, startUpdates } from './updates'

const MAX_OPEN_BYTES = 200 * 1024 * 1024
const MAX_RECENT = 8
/** A project is saved under today's ending; one under an earlier ending still opens. */
const SAVE_PROJECT_FILTERS: FileFilter[] = [{ name: 'Laser Tools project', extensions: [PROJECT_EXTENSION] }]
const OPEN_PROJECT_FILTERS: FileFilter[] = [{ name: 'Laser Tools project', extensions: [PROJECT_EXTENSION, ...OLD_PROJECT_EXTENSIONS] }]

/** Windows, by the id of their page, where closing now would lose work. */
const unsaved = new Set<number>()

/**
 * Project files the user picked in a dialog or reopened from the recent list. The window may
 * write to these without asking again, and to nothing else.
 */
const granted: string[] = []

function samePath(a: string, b: string): boolean {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

function isGranted(path: unknown): path is string {
  return typeof path === 'string' && granted.some((g) => samePath(g, path))
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    title: 'Laser Tools',
    icon,
    backgroundColor: '#0f1114',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  const pageId = win.webContents.id

  win.once('ready-to-show', () => win.show())

  // The app never navigates away; links open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    // a reload of the app itself is fine; anything else (a dropped file, a link) is not
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  // A project with changes that are not saved: the page asks what to do, and closes the window itself.
  // A page that cannot answer must not keep its window open.
  let hung = false
  win.on('unresponsive', () => {
    hung = true
  })
  win.on('responsive', () => {
    hung = false
  })
  win.on('close', (event) => {
    // once the installer of an update has been started it closes the app by force: asking now would be too late
    if (!unsaved.has(pageId) || hung || quittingForUpdate()) return
    event.preventDefault()
    win.webContents.send(IPC.closeRequest)
  })
  // a page that is loaded again or has crashed starts without a project
  const release = (): void => {
    unsaved.delete(pageId)
  }
  win.webContents.on('did-start-loading', release)
  win.webContents.on('render-process-gone', release)
  win.on('closed', release)

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    // The app has its own menu bar, so the developer shortcuts of the usual one are set here.
    win.webContents.on('before-input-event', (_event, input) => {
      if (input.type !== 'keyDown') return
      if (input.key === 'F12') win.webContents.toggleDevTools()
      else if (input.key === 'F5') win.webContents.reload()
    })
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function cleanFilters(filters: unknown): FileFilter[] {
  if (!Array.isArray(filters)) return []
  return filters
    .filter((f): f is FileFilter => !!f && typeof f.name === 'string' && Array.isArray(f.extensions))
    .map((f) => ({ name: f.name, extensions: f.extensions.filter((e) => typeof e === 'string' && /^[\w*]+$/.test(e)) }))
}

function presetsPath(): string {
  return join(app.getPath('userData'), 'tumbler-presets.json')
}

function recentPath(): string {
  return join(app.getPath('userData'), 'recent-projects.json')
}

async function readRecent(): Promise<string[]> {
  try {
    const parsed = JSON.parse(await readFile(recentPath(), 'utf8')) as { projects?: unknown } | null
    const list = parsed?.projects
    return Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : []
  } catch {
    return []
  }
}

async function writeRecent(paths: string[]): Promise<void> {
  await mkdir(dirname(recentPath()), { recursive: true })
  await writeFile(recentPath(), JSON.stringify({ version: 1, projects: paths }, null, 2), 'utf8')
}

/** Put a project at the top of the recent list and let the window save to it. */
async function remember(path: string): Promise<void> {
  if (!isGranted(path)) granted.push(path)
  try {
    const rest = (await readRecent()).filter((p) => !samePath(p, path))
    await writeRecent([path, ...rest].slice(0, MAX_RECENT))
  } catch {
    // the list is a convenience; the project itself was read or written
  }
}

async function readProject(path: string): Promise<OpenedProject> {
  let size: number
  try {
    size = (await stat(path)).size
  } catch {
    throw new Error('That file could not be found. It may have been moved or deleted.')
  }
  if (size > MAX_OPEN_BYTES) throw new Error('That file is too large to open.')
  const text = await readFile(path, 'utf8')
  // Whether the file can be opened is for the page to say. Only what at least calls itself a
  // project is listed as recent and may be saved over.
  if (text.slice(0, 400).includes(PROJECT_FORMAT)) await remember(path)
  return { path, name: basename(path), text }
}

/** Write next to the file first and swap, so a failure half way does not destroy the project that was there. */
async function writeProject(path: string, text: string): Promise<void> {
  const draft = `${path}.saving`
  await writeFile(draft, text, 'utf8')
  try {
    await rename(draft, path)
  } catch {
    // the swap is refused while another program holds the file; write into it instead
    await writeFile(path, text, 'utf8')
    await rm(draft, { force: true })
  }
}

/** Each list has a file of its own, so one build of the app cannot reset another's data through a shared store. */
const DATA_FILES: Record<DataFile, string> = {
  materials: 'materials.json',
  fonts: 'fonts.json',
  'tag-templates': 'tag-templates.json',
  hinges: 'hinges.json'
}

/** Folders the user chose for a batch of files, by the id the window was given for each. */
const chosenFolders = new Map<string, string>()

/** A batch file's name: a plain name with no path in it, of a kind the app exports. */
function batchFileName(name: unknown): string {
  if (typeof name !== 'string' || name.length === 0 || name.length > 160) throw new Error('That file name cannot be used.')
  if (basename(name) !== name || /[<>:"/\\|?*\u0000-\u001f]/.test(name) || /[. ]$/.test(name)) throw new Error('That file name cannot be used.')
  if (!/\.(svg|png)$/i.test(name)) throw new Error('Only SVG and PNG files can be saved this way.')
  return name
}

/** Map data kept on disk: elevations for good, streets, the places an address stands for and the tiles of the map a month. */
const MAP_KEEP_DAYS = { streets: 30, elevation: 3650, address: 30, tile: 30 }
/** The servers that are asked one question at a time, and how long to leave between two, in milliseconds. */
const ONE_AT_A_TIME: Partial<Record<MapRequest['kind'], { wait: number; last: Promise<unknown> }>> = {
  streets: { wait: 0, last: Promise.resolve() },
  address: { wait: 1000, last: Promise.resolve() }
}

/**
 * The tiles of the map have a folder of their own: looking round a map leaves hundreds of them,
 * so once a run those that are too old to be used again are cleared out.
 */
let oldTilesCleared = false
async function clearOldTiles(folder: string): Promise<void> {
  if (oldTilesCleared) return
  oldTilesCleared = true
  try {
    for (const name of await readdir(folder)) {
      const file = join(folder, name)
      if (Date.now() - (await stat(file)).mtimeMs >= MAP_KEEP_DAYS.tile * 86_400_000) await rm(file, { force: true })
    }
  } catch {
    // no tiles kept yet, or one that cannot be removed: nothing depends on it
  }
}

async function fetchMap(request: unknown): Promise<Uint8Array> {
  const f = mapFetch(request as MapRequest)
  const kind = (request as MapRequest).kind
  const folder = kind === 'tile' ? join(app.getPath('userData'), 'map-cache', 'tiles') : join(app.getPath('userData'), 'map-cache')
  if (kind === 'tile') await clearOldTiles(folder)
  const file = join(folder, `${createHash('sha256').update(f.key).digest('hex').slice(0, 32)}.bin`)
  try {
    const st = await stat(file)
    if (Date.now() - st.mtimeMs < MAP_KEEP_DAYS[kind] * 86_400_000) return new Uint8Array(await readFile(file))
  } catch {
    // not kept yet
  }
  // The automated check of the app looks at the map of a place too. It must not load a server that
  // runs on donations: there, only the tiles the check put where tiles are kept are shown.
  if (kind === 'tile' && (process.env['ENGRAVING_TOOLS_EXPORT_DIR'] ?? '') !== '') throw new Error('The map server is not asked during the automated check.')
  const server = kind === 'address' ? 'search server' : 'map server'
  const ask = async (): Promise<Uint8Array> => {
    let answer: Response
    try {
      answer = await net.fetch(f.url, {
        method: f.method,
        body: f.body,
        headers: { 'User-Agent': `LaserTools/${app.getVersion()} (desktop app)`, ...(f.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }
      })
    } catch {
      throw new Error(`The ${server} could not be reached. Is the computer online?`)
    }
    if (answer.status === 429 || answer.status === 504) throw new Error(`The ${server} is busy just now. Try again in a minute.`)
    if (!answer.ok) throw new Error(`The ${server} answered ${answer.status}.`)
    const bytes = new Uint8Array(await answer.arrayBuffer())
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, bytes)
    return bytes
  }
  const queue = ONE_AT_A_TIME[kind]
  if (!queue) return ask()
  // the street and search servers ask for one question at a time, the search server for a pause between two
  const turn = queue.last.then(ask, ask)
  queue.last = turn.catch(() => undefined).then(() => new Promise((done) => setTimeout(done, queue.wait)))
  return turn
}

function dataPath(file: unknown): string {
  if (typeof file !== 'string' || !Object.hasOwn(DATA_FILES, file)) throw new Error('Unknown data file.')
  return join(app.getPath('userData'), DATA_FILES[file as DataFile])
}

function registerIpc(): void {
  ipcMain.handle(IPC.openFile, async (event, options: OpenFileOptions): Promise<OpenedFile | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: typeof options?.title === 'string' ? options.title : 'Open',
      properties: ['openFile'],
      filters: cleanFilters(options?.filters)
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const path = result.filePaths[0]
    const bytes = await readFile(path)
    if (bytes.byteLength > MAX_OPEN_BYTES) throw new Error('That file is too large to open.')
    return { name: basename(path), bytes: new Uint8Array(bytes) }
  })

  ipcMain.handle(IPC.openFiles, async (event, options: OpenFileOptions): Promise<OpenedFile[]> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return []
    const result = await dialog.showOpenDialog(win, {
      title: typeof options?.title === 'string' ? options.title : 'Open',
      properties: ['openFile', 'multiSelections'],
      filters: cleanFilters(options?.filters)
    })
    if (result.canceled) return []
    const files: OpenedFile[] = []
    for (const path of result.filePaths) {
      const bytes = await readFile(path)
      if (bytes.byteLength > MAX_OPEN_BYTES) throw new Error(`${basename(path)} is too large to open.`)
      files.push({ name: basename(path), bytes: new Uint8Array(bytes) })
    }
    return files
  })

  ipcMain.handle(IPC.saveFile, async (event, options: SaveFileOptions): Promise<string | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return null
    const data = options?.data
    if (typeof data !== 'string' && !(data instanceof Uint8Array)) throw new Error('Nothing to save.')
    // The automated check of the app names a folder here, since it cannot click through a dialog.
    const checkDir = process.env['ENGRAVING_TOOLS_EXPORT_DIR'] ?? ''
    if (checkDir !== '') {
      const name = basename(String(options.defaultName ?? 'export'))
      await writeFile(join(checkDir, name), data)
      return name
    }
    const result = await dialog.showSaveDialog(win, {
      title: typeof options.title === 'string' ? options.title : 'Save',
      defaultPath: basename(String(options.defaultName ?? 'export')),
      filters: cleanFilters(options.filters)
    })
    if (result.canceled || !result.filePath) return null
    await writeFile(result.filePath, data)
    return basename(result.filePath)
  })

  ipcMain.handle(IPC.loadPresets, async (): Promise<string | null> => {
    try {
      return await readFile(presetsPath(), 'utf8')
    } catch {
      return null
    }
  })

  ipcMain.handle(IPC.savePresets, async (_event, json: string): Promise<void> => {
    if (typeof json !== 'string' || json.length > 5_000_000) throw new Error('Presets could not be saved.')
    JSON.parse(json)
    await mkdir(dirname(presetsPath()), { recursive: true })
    await writeFile(presetsPath(), json, 'utf8')
  })

  ipcMain.handle(IPC.openProject, async (event): Promise<OpenedProject | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: 'Open project',
      properties: ['openFile'],
      filters: [...OPEN_PROJECT_FILTERS, { name: 'All files', extensions: ['*'] }]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return readProject(result.filePaths[0])
  })

  ipcMain.handle(IPC.openRecentProject, async (_event, path: unknown): Promise<OpenedProject> => {
    // only files the list really holds: the page cannot use this to read anything else
    const listed = typeof path === 'string' ? (await readRecent()).find((p) => samePath(p, path)) : undefined
    if (!listed) throw new Error('That project is no longer in the list of recent projects.')
    return readProject(listed)
  })

  ipcMain.handle(IPC.saveProject, async (event, options: SaveProjectOptions): Promise<SavedProject | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return null
    if (typeof options?.text !== 'string' || options.text.length === 0) throw new Error('Nothing to save.')
    const known = isGranted(options.path) ? options.path : null
    let path = known && options.saveAs !== true ? known : null
    if (!path) {
      const name = basename(String(options.defaultName ?? `project.${PROJECT_EXTENSION}`))
      const result = await dialog.showSaveDialog(win, {
        title: 'Save project',
        // beside the project it came from, or wherever a project was last saved
        defaultPath: known ? join(dirname(known), name) : name,
        filters: SAVE_PROJECT_FILTERS
      })
      if (result.canceled || !result.filePath) return null
      path = result.filePath
    }
    await writeProject(path, options.text)
    await remember(path)
    return { path, name: basename(path) }
  })

  ipcMain.handle(IPC.recentProjects, async (): Promise<RecentProject[]> => {
    const found: RecentProject[] = []
    for (const path of await readRecent()) {
      try {
        await access(path)
        found.push({ path, name: basename(path), folder: dirname(path) })
      } catch {
        // moved or deleted: not offered
      }
    }
    return found
  })

  ipcMain.handle(IPC.clearRecentProjects, async (): Promise<void> => {
    await writeRecent([])
  })

  ipcMain.handle(IPC.setUnsaved, (event, value: unknown): void => {
    if (value === true) unsaved.add(event.sender.id)
    else unsaved.delete(event.sender.id)
  })

  ipcMain.handle(IPC.loadData, async (_event, file: unknown): Promise<string | null> => {
    const path = dataPath(file)
    try {
      return await readFile(path, 'utf8')
    } catch {
      return null
    }
  })

  ipcMain.handle(IPC.saveData, async (_event, file: unknown, json: string): Promise<void> => {
    const path = dataPath(file)
    if (typeof json !== 'string' || json.length > 64_000_000) throw new Error('That is too much to save in one file.')
    JSON.parse(json)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, json, 'utf8')
  })

  ipcMain.handle(IPC.fetchMap, (_event, request: unknown): Promise<Uint8Array> => fetchMap(request))

  ipcMain.handle(IPC.chooseFolder, async (event, title: unknown): Promise<ChosenFolder | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return null
    // The automated check of the app names a folder here, since it cannot click through a dialog.
    let path = process.env['ENGRAVING_TOOLS_EXPORT_DIR'] ?? ''
    if (path === '') {
      const result = await dialog.showOpenDialog(win, {
        title: typeof title === 'string' ? title : 'Choose a folder',
        buttonLabel: 'Save here',
        properties: ['openDirectory', 'createDirectory']
      })
      if (result.canceled || result.filePaths.length === 0) return null
      path = result.filePaths[0]
    }
    const id = randomUUID()
    chosenFolders.set(id, path)
    return { id, name: basename(path) || path }
  })

  ipcMain.handle(IPC.writeToFolder, async (_event, folderId: unknown, fileName: unknown, data: unknown): Promise<void> => {
    const folder = typeof folderId === 'string' ? chosenFolders.get(folderId) : undefined
    if (!folder) throw new Error('Choose the folder again.')
    if (typeof data !== 'string' && !(data instanceof Uint8Array)) throw new Error('Nothing to save.')
    await writeFile(join(folder, batchFileName(fileName)), data)
  })
}

// One copy of the installed app at a time: an update closes every running copy, and two copies would
// overwrite each other's saved settings. A copy started from the source code may run beside it.
if (app.isPackaged && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })

  void app.whenReady().then(() => {
    // the menu bar is part of the page, so that it looks and works the same everywhere
    Menu.setApplicationMenu(null)
    registerIpc()
    startUpdates({ hasUnsaved: () => unsaved.size > 0 })
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
