const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const {
  CURRENT_VERSION,
  normalizeState,
  validateImportedState,
  saveJsonAtomic,
  createBackup,
} = require('./state-utils');
const {
  buildCsv,
  parseEntriesCsv,
} = require('./csv-utils');

const dataFile = path.join(app.getPath('userData'), 'entries.json');
const appIcon = path.join(__dirname, 'assets', 'time-tracker-icon-v2.ico');

function getBackupDir() {
  return path.join(path.dirname(dataFile), 'backups');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 980,
    height: 760,
    title: 'Time Tracker',
    icon: appIcon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
}

// ---- Persistence ----------------------------------------------------------

function readRawState() {
  const raw = fs.readFileSync(dataFile, 'utf8');
  return JSON.parse(raw);
}

function loadEntries() {
  try {
    const parsed = readRawState();
    const normalized = normalizeState(parsed);
    const needsMigration = parsed.version !== CURRENT_VERSION ||
      !Array.isArray(parsed.submissions) ||
      !parsed.preferences ||
      !Array.isArray(parsed.favoriteJobs) ||
      !Array.isArray(parsed.jobs);

    if (needsMigration) {
      createBackup(dataFile);
      saveJsonAtomic(dataFile, normalized);
    }

    return normalized;
  } catch (err) {
    if (err.code === 'ENOENT') return normalizeState(null);
    const fallback = normalizeState(null);
    const backupPath = createBackup(dataFile);
    return {
      ...fallback,
      loadError: {
        message: err.message,
        backupPath,
      },
    };
  }
}

function saveEntries(state, options = {}) {
  const normalized = normalizeState(state);
  if (options.backup) createBackup(dataFile);
  saveJsonAtomic(dataFile, normalized);
  return normalized;
}

// ---- IPC ------------------------------------------------------------------

ipcMain.handle('load-entries', () => loadEntries());

ipcMain.handle('save-entries', (_event, entries, options = {}) => saveEntries(entries, options));

ipcMain.handle('get-data-info', () => ({
  dataFile,
  backupDir: getBackupDir(),
}));

ipcMain.handle('backup-data', () => {
  const backupPath = createBackup(dataFile);
  return { ok: Boolean(backupPath), backupPath };
});

ipcMain.handle('export-data', async () => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Export time tracker data',
    defaultPath: 'time-tracker-data.json',
    filters: [{ name: 'JSON files', extensions: ['json'] }],
  });

  if (canceled || !filePath) return { ok: false, canceled: true };

  try {
    saveJsonAtomic(filePath, loadEntries());
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('import-data', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Import time tracker data',
    filters: [{ name: 'JSON files', extensions: ['json'] }],
    properties: ['openFile'],
  });

  if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };

  try {
    const parsed = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    validateImportedState(parsed);
    createBackup(dataFile);
    const state = normalizeState(parsed);
    saveJsonAtomic(dataFile, state);
    return { ok: true, state };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('export-csv', async (_event, entries, options = {}) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: options.title || 'Export to QuickBooks CSV',
    defaultPath: options.defaultPath || 'time-entries.csv',
    filters: [{ name: 'CSV files', extensions: ['csv'] }],
  });

  if (canceled || !filePath) {
    return { ok: false, canceled: true };
  }

  try {
    fs.writeFileSync(filePath, buildCsv(entries), 'utf8');
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('import-entries-csv', async (_event, options = {}) => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Import exported time entries',
    filters: [{ name: 'CSV files', extensions: ['csv'] }],
    properties: ['openFile'],
  });

  if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };

  try {
    const text = fs.readFileSync(filePaths[0], 'utf8');
    return { ok: true, days: parseEntriesCsv(text, options), filePath: filePaths[0] };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ---- App lifecycle --------------------------------------------------------

app.whenReady().then(() => {
  app.setAppUserModelId('com.local.time-tracker-qbo');
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
