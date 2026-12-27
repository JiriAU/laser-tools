/** The small bridge between the window and the desktop shell. */

import type { UpdateStatus } from './updates'

export interface FileFilter {
  name: string
  extensions: string[]
}

export interface OpenFileOptions {
  title?: string
  filters: FileFilter[]
}

export interface OpenedFile {
  name: string
  bytes: Uint8Array
}

export interface SaveFileOptions {
  title?: string
  defaultName: string
  filters: FileFilter[]
  data: string | Uint8Array
}

/** The ending of a project file's name. */
export const PROJECT_EXTENSION = 'ltproj'
/** Endings that earlier versions gave: `etproj` until 0.9.0, from when the app was called Engraving Tools. Such files still open. */
export const OLD_PROJECT_EXTENSIONS = ['etproj']

/**
 * The name for a project that is saved as a new file. A name with an earlier ending gets
 * today's; any other name is left as it is.
 */
export function newProjectName(name: string): string {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return name
  return OLD_PROJECT_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase()) ? `${name.slice(0, dot)}.${PROJECT_EXTENSION}` : name
}
/** What a project file says it is, in its `format` entry. */
export const PROJECT_FORMAT = 'engraving-tools-project'

export interface OpenedProject {
  /** where the file is; null where files have no place of their own (a browser) */
  path: string | null
  name: string
  text: string
}

export interface SaveProjectOptions {
  /** the file the project came from or was last saved to; it is written again without asking */
  path: string | null
  /** always ask where to save, starting from `path` */
  saveAs: boolean
  /** file name offered when asking */
  defaultName: string
  text: string
}

export interface SavedProject {
  path: string | null
  name: string
}

export interface RecentProject {
  path: string
  name: string
  /** the folder the file is in, to tell two files of the same name apart */
  folder: string
}
/** Lists the app keeps in its user data folder, each in a file of its own. */
export type DataFile = 'materials' | 'fonts' | 'tag-templates' | 'hinges'

/** A folder the user chose to save a batch of files into. The id stands for it until the app closes. */
/**
 * Map data fetched over the internet by the app itself: the streets of a box
 * of the earth from OpenStreetMap (an Overpass server), one tile of
 * elevations (Terrain Tiles on AWS, terrarium PNG), or the places an address
 * or a name may stand for (a Photon search server). Answers are kept on disk,
 * so the same thing is not asked for twice.
 */
export type MapRequest =
  | { kind: 'streets'; south: number; west: number; north: number; east: number }
  | { kind: 'elevation'; z: number; x: number; y: number }
  | { kind: 'address'; text: string }
  | { kind: 'tile'; z: number; x: number; y: number }

export interface ChosenFolder {
  id: string
  /** the folder's name, for messages */
  name: string
}

export interface DesktopApi {
  openFile(options: OpenFileOptions): Promise<OpenedFile | null>
  /** Like openFile, but any number of files can be picked. Empty when the dialog was cancelled. */
  openFiles(options: OpenFileOptions): Promise<OpenedFile[]>
  /** Resolves to the saved file's name, or null when the dialog was cancelled. */
  saveFile(options: SaveFileOptions): Promise<string | null>
  loadPresets(): Promise<string | null>
  savePresets(json: string): Promise<void>
  /** Ask for a project file and read it. Null when the dialog was cancelled. */
  openProject(): Promise<OpenedProject | null>
  /** Read one of the files listed by recentProjects. */
  openRecentProject(path: string): Promise<OpenedProject>
  /** Null when the dialog was cancelled. */
  saveProject(options: SaveProjectOptions): Promise<SavedProject | null>
  /** The projects opened or saved last, newest first. Files that are gone are left out. */
  recentProjects(): Promise<RecentProject[]>
  clearRecentProjects(): Promise<void>
  /** Say whether closing the window now would lose work. While it would, closing asks first. */
  setUnsaved(unsaved: boolean): Promise<void>
  /**
   * Called when the user closes a window that has unsaved work. The window stays open;
   * to close it after all, call setUnsaved(false) and then window.close().
   * Returns the function that stops listening.
   */
  onCloseRequest(handler: () => void): () => void
  /** Resolves to the file's text, or null when it does not exist yet. */
  loadData(file: DataFile): Promise<string | null>
  saveData(file: DataFile, json: string): Promise<void>
  /** Ask where a batch of files should go. Resolves to null when the dialog was cancelled. */
  chooseFolder(title: string): Promise<ChosenFolder | null>
  /** Write one file of a batch into a chosen folder, replacing a file of the same name. */
  writeToFolder(folderId: string, fileName: string, data: string | Uint8Array): Promise<void>
  /** Fetch map data (see MapRequest). Throws a readable message when offline or refused. */
  fetchMap(request: MapRequest): Promise<Uint8Array>
  /** Where app updates stand. How the last restart-to-update went is told once, by the first call after it. */
  updateStatus(): Promise<UpdateStatus>
  /** Look for a newer version. Does nothing while a check, a download or an install is under way. */
  checkForUpdates(): Promise<void>
  /** Download the version that was found. Nothing is installed by this. */
  downloadUpdate(): Promise<void>
  cancelUpdate(): Promise<void>
  /**
   * Close the app, install the downloaded version and start it again. Refused (false) while a window
   * has unsaved work: settle that first and call setUnsaved(false).
   */
  installUpdate(): Promise<boolean>
  /** Open the page the installers are published on, in the browser. */
  openDownloadPage(): Promise<void>
  /** Called whenever the update status changes. Returns the function that stops listening. */
  onUpdateStatus(handler: (status: UpdateStatus) => void): () => void
}

export const IPC = {
  openFile: 'file:open',
  openFiles: 'file:openMany',
  saveFile: 'file:save',
  loadPresets: 'presets:load',
  savePresets: 'presets:save',
  openProject: 'project:open',
  openRecentProject: 'project:openRecent',
  saveProject: 'project:save',
  recentProjects: 'project:recent',
  clearRecentProjects: 'project:clearRecent',
  setUnsaved: 'window:setUnsaved',
  closeRequest: 'window:closeRequest',
  loadData: 'data:load',
  saveData: 'data:save',
  chooseFolder: 'folder:choose',
  writeToFolder: 'folder:write',
  fetchMap: 'map:fetch',
  updateStatus: 'updates:status',
  checkForUpdates: 'updates:check',
  downloadUpdate: 'updates:download',
  cancelUpdate: 'updates:cancel',
  installUpdate: 'updates:install',
  openDownloadPage: 'updates:openPage',
  updateChanged: 'updates:changed'
} as const
