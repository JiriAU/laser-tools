import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopApi } from '../shared/api'
import type { UpdateStatus } from '../shared/updates'

// Channel names are repeated here because a sandboxed preload cannot import local modules at runtime.
const api: DesktopApi = {
  openFile: (options) => ipcRenderer.invoke('file:open', options),
  openFiles: (options) => ipcRenderer.invoke('file:openMany', options),
  saveFile: (options) => ipcRenderer.invoke('file:save', options),
  loadPresets: () => ipcRenderer.invoke('presets:load'),
  savePresets: (json) => ipcRenderer.invoke('presets:save', json),
  openProject: () => ipcRenderer.invoke('project:open'),
  openRecentProject: (path) => ipcRenderer.invoke('project:openRecent', path),
  saveProject: (options) => ipcRenderer.invoke('project:save', options),
  recentProjects: () => ipcRenderer.invoke('project:recent'),
  clearRecentProjects: () => ipcRenderer.invoke('project:clearRecent'),
  setUnsaved: (unsaved) => ipcRenderer.invoke('window:setUnsaved', unsaved),
  onCloseRequest: (handler) => {
    const listener = (): void => handler()
    ipcRenderer.on('window:closeRequest', listener)
    return () => {
      ipcRenderer.removeListener('window:closeRequest', listener)
    }
  },
  loadData: (file) => ipcRenderer.invoke('data:load', file),
  saveData: (file, json) => ipcRenderer.invoke('data:save', file, json),
  chooseFolder: (title) => ipcRenderer.invoke('folder:choose', title),
  writeToFolder: (folderId, fileName, data) => ipcRenderer.invoke('folder:write', folderId, fileName, data),
  fetchMap: (request) => ipcRenderer.invoke('map:fetch', request),
  updateStatus: () => ipcRenderer.invoke('updates:status'),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  cancelUpdate: () => ipcRenderer.invoke('updates:cancel'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  openDownloadPage: () => ipcRenderer.invoke('updates:openPage'),
  onUpdateStatus: (handler) => {
    const listener = (_event: unknown, status: UpdateStatus): void => handler(status)
    ipcRenderer.on('updates:changed', listener)
    return () => {
      ipcRenderer.removeListener('updates:changed', listener)
    }
  }
}

contextBridge.exposeInMainWorld('desktop', api)
