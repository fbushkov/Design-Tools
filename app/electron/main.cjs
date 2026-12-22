const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { loadBase, bookPage, clearBookCache, readAnalysis, analysisPath, saveAnalysis, deleteAnalysis, updateAnalysisMeta } = require('./data.cjs');
const ai = require('./ai.cjs');
const { git, hasGit, pullAll, pushAnalyses, NO_GIT } = require('./git.cjs');
const { writeFileSafe } = require('./files.cjs');
const log = require('./log.cjs');

const REPOS = {
  base: 'https://github.com/fbushkov/Design-Tools.git',
  lib: 'https://github.com/fbushkov/Design-tools-library.git',
};

function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function defaultSettings() {
  // Если приложение запущено из папки app внутри клона Design-Tools — взять соседние папки.
  const repoRoot = path.resolve(__dirname, '..', '..');
  const baseDir = fs.existsSync(path.join(repoRoot, 'taxonomy.md')) ? repoRoot : '';
  const sibling = baseDir ? path.join(path.dirname(baseDir), 'Design-tools-library') : '';
  return { baseDir, libDir: sibling && fs.existsSync(sibling) ? sibling : '', branch: 'main' };
}

function readSettings() {
  const env = {
    baseDir: process.env.DT_BASE_DIR,
    libDir: process.env.DT_LIB_DIR,
  };
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch (e) {}
  const s = { ...defaultSettings(), ...saved };
  if (env.baseDir) s.baseDir = env.baseDir;
  if (env.libDir) s.libDir = env.libDir;
  return s;
}

function writeSettings(s) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  writeFileSafe(settingsFile(), JSON.stringify(s, null, 2));
}

async function setupRepos(parentDir, branch) {
  const log = [];
  if (!(await hasGit())) return { ok: false, log: NO_GIT };
  const baseDir = path.join(parentDir, 'Design-Tools');
  const libDir = path.join(parentDir, 'Design-tools-library');
  if (!fs.existsSync(baseDir)) {
    const r = await git(['clone', '--branch', branch, REPOS.base, baseDir], parentDir);
    log.push(r.out);
    if (!r.ok) return { ok: false, log: log.join('\n') };
  }
  if (!fs.existsSync(libDir)) {
    // Без файлов книг: только тексты, карты, разборы и каталог.
    let r = await git(['clone', '--filter=blob:none', '--no-checkout', '--branch', branch, REPOS.lib, libDir], parentDir);
    log.push(r.out);
    if (!r.ok) return { ok: false, log: log.join('\n') };
    r = await git(['sparse-checkout', 'set', '--no-cone', '/md/', '/maps/', '/analyses/', '/catalog.yml'], libDir);
    log.push(r.out);
    r = await git(['checkout', branch], libDir);
    log.push(r.out);
    if (!r.ok) return { ok: false, log: log.join('\n') };
  }
  return { ok: true, baseDir, libDir, log: log.join('\n') };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: 'Design Tools',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  // Ошибки интерфейса — в журнал.
  win.webContents.on('console-message', (e, level, message, line, sourceId) => {
    const lvl = e?.level ?? level;
    if (lvl === 'error' || lvl === 3) log.write('ui', e?.message ?? message, `(${e?.sourceId ?? sourceId}:${e?.lineNumber ?? line})`);
  });
  win.webContents.on('render-process-gone', (_e, d) => log.write('crash', 'интерфейс упал:', d?.reason || ''));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  if (process.env.VITE_DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  return win;
}

ipcMain.handle('settings:get', () => readSettings());
ipcMain.handle('settings:set', (_e, s) => {
  writeSettings(s);
  return readSettings();
});
ipcMain.handle('dialog:folder', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('base:load', () => {
  const s = readSettings();
  clearBookCache(); // файлы могли измениться: текст книг читается заново
  return { ...loadBase(s.baseDir, s.libDir), lastPull: s.lastPull || '' };
});
ipcMain.handle('book:page', (_e, id, page, chapter, firstPage) => bookPage(readSettings().libDir, id, page, chapter, firstPage));
ipcMain.handle('analysis:read', (_e, filename) => readAnalysis(readSettings().libDir, filename));
ipcMain.handle('analysis:save', (_e, filename, content, overwrite, opts) => saveAnalysis(readSettings().libDir, filename, content, overwrite, opts || {}));
// «Показать файл»: папка analyses в Проводнике с выделенным файлом.
ipcMain.handle('analysis:show', (_e, filename) => {
  try {
    const file = analysisPath(readSettings().libDir, filename);
    if (!file) return { ok: false, error: 'Файла нет в папке analyses. Нажмите «Обновить базу».' };
    shell.showItemInFolder(file);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});
ipcMain.handle('analysis:delete', (_e, filename) =>
  deleteAnalysis(readSettings().libDir, filename, {
    trash: process.env.DT_NO_TRASH ? null : (f) => shell.trashItem(f),
    spareDir: path.join(app.getPath('userData'), 'deleted-analyses'),
  })
);
ipcMain.handle('analysis:meta', (_e, filename, patch) => updateAnalysisMeta(readSettings().libDir, filename, patch));
ipcMain.handle('ai:config', () => ai.publicConfig());
ipcMain.handle('ai:save', (_e, provider, key) => ai.saveProvider(provider, key));
ipcMain.handle('ai:remove', (_e, id) => ai.removeProvider(id));
ipcMain.handle('ai:active', (_e, id) => ai.setActive(id));
ipcMain.handle('ai:test', (_e, id) => ai.test(id));
ipcMain.handle('ai:plan', (_e, ctx) => ai.plan(ctx));
ipcMain.handle('ai:match', (_e, ctx) => ai.match(ctx));
ipcMain.handle('ai:cancel', () => ai.cancel());
ipcMain.handle('git:pull', async () => {
  const s = readSettings();
  const r = await pullAll([s.baseDir, s.libDir]);
  if (!r.ok) log.write('git', r.message, '\n' + r.log);
  // Дата последнего удачного скачивания — показывается под кнопкой «Обновить базу».
  if (r.ok) {
    let saved = {};
    try {
      saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    } catch (e) {}
    writeSettings({ ...saved, lastPull: new Date().toISOString() });
  }
  return r;
});
ipcMain.handle('git:push-analyses', async (_e, message) => {
  const r = await pushAnalyses(readSettings().libDir, message);
  if (!r.ok) log.write('git', r.message, '\n' + r.log);
  return r;
});
ipcMain.handle('git:setup', async (_e, parentDir, branch) => {
  const r = await setupRepos(parentDir, branch || 'main');
  if (r.ok) writeSettings({ ...readSettings(), baseDir: r.baseDir, libDir: r.libDir, branch: branch || 'main' });
  return r;
});
ipcMain.handle('shell:open', (_e, p) => shell.openPath(p));
ipcMain.handle('log:tail', () => ({ text: log.tail(), file: log.path() }));
ipcMain.handle('log:open', () => shell.showItemInFolder(log.path()));

// Обновление самой программы: установленная версия проверяет выпуски на GitHub,
// скачивает новую в фоне и ставит её при перезапуске. При запуске из исходников не работает.
let updateState = { status: 'idle' };
function sendUpdate(next) {
  updateState = { ...updateState, ...next };
  BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('update:state', updateState));
}
function initUpdater() {
  if (!app.isPackaged) {
    updateState = { status: 'dev' };
    return null;
  }
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => sendUpdate({ status: 'checking', error: '' }));
  autoUpdater.on('update-available', (i) => sendUpdate({ status: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => sendUpdate({ status: 'latest' }));
  autoUpdater.on('download-progress', (p) => sendUpdate({ status: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => sendUpdate({ status: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => sendUpdate({ status: 'error', error: String(e?.message || e).slice(0, 200) }));
  return autoUpdater;
}
let updater = null;
ipcMain.handle('update:state', () => ({ ...updateState, current: app.getVersion() }));
ipcMain.handle('update:check', async () => {
  if (!updater) return { ...updateState, current: app.getVersion() };
  try {
    await updater.checkForUpdates();
  } catch (e) {
    sendUpdate({ status: 'error', error: String(e?.message || e).slice(0, 200) });
  }
  return { ...updateState, current: app.getVersion() };
});
ipcMain.handle('update:install', () => updater && updater.quitAndInstall());

// Для тестов: своя папка данных программы (настройки, черновик, журнал), чтобы проверки не зависели друг от друга.
if (process.env.DT_USER_DATA) app.setPath('userData', process.env.DT_USER_DATA);

// Одно окно: второй запуск показывает уже открытое, а не пишет в те же файлы вторым экземпляром.
if (!process.env.DT_ALLOW_SECOND && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
}

process.on('uncaughtException', (e) => log.write('error', e));
process.on('unhandledRejection', (e) => log.write('error', 'необработанный отказ:', e));

app.whenReady().then(() => {
  log.init(path.join(app.getPath('userData'), 'logs'));
  log.write('info', `запуск ${app.getVersion()}`);
  createWindow();
  updater = initUpdater();
  if (updater) setTimeout(() => updater.checkForUpdates().catch(() => {}), 4000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
