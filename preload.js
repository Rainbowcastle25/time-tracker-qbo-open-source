const { contextBridge, ipcRenderer } = require('electron');

// Safe bridge: the web page can only call these specific functions, never
// touch Node or the filesystem directly.
contextBridge.exposeInMainWorld('api', {
  loadEntries: () => ipcRenderer.invoke('load-entries'),
  saveEntries: (entries, options) => ipcRenderer.invoke('save-entries', entries, options),
  getDataInfo: () => ipcRenderer.invoke('get-data-info'),
  backupData: () => ipcRenderer.invoke('backup-data'),
  exportData: () => ipcRenderer.invoke('export-data'),
  importData: () => ipcRenderer.invoke('import-data'),
  exportCsv: (entries, options) => ipcRenderer.invoke('export-csv', entries, options),
  importEntriesCsv: (options) => ipcRenderer.invoke('import-entries-csv', options),
});
