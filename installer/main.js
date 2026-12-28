// Instalador próprio do gameshmm downloader.
// Mostra uma interface no estilo do app e executa o instalador NSIS embutido
// (payload/setup.exe) em modo silencioso. Assim a instalação, a entrada em
// "Aplicativos" e o auto-update (electron-updater) continuam idênticos.
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const APP_NAME = 'gameshmm downloader';
const defaultDir = () => path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Programs', APP_NAME);
const payloadPath = () => path.join(app.isPackaged ? process.resourcesPath : __dirname, 'payload', 'setup.exe');

let win = null;
let installing = false;

if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  win = new BrowserWindow({
    width: 680, height: 460, frame: false, resizable: false, show: false,
    backgroundColor: '#0f0b1a', title: 'Instalador — ' + APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

ipcMain.handle('init', () => ({ dir: defaultDir(), payloadOk: fs.existsSync(payloadPath()) }));

ipcMain.handle('choose-dir', async (_e, current) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: current });
  if (r.canceled || !r.filePaths[0]) return null;
  const picked = r.filePaths[0];
  // Se a pessoa escolheu uma pasta "pai", instala numa subpasta própria.
  return path.basename(picked).toLowerCase() === APP_NAME ? picked : path.join(picked, APP_NAME);
});

ipcMain.handle('install', (_e, dir) => new Promise((resolve) => {
  if (installing) return resolve({ ok: false, error: 'Já está instalando.' });
  const target = path.resolve(String(dir || defaultDir()));
  if (/[\r\n"<>|*?]/.test(target)) return resolve({ ok: false, error: 'Caminho de instalação inválido.' });
  installing = true;
  // /D precisa ser o último argumento e SEM aspas, mesmo com espaços.
  const child = spawn(payloadPath(), [`/S /currentuser /D=${target}`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' });
  child.on('error', (err) => { installing = false; resolve({ ok: false, error: err.message }); });
  child.on('exit', (code) => {
    installing = false;
    const exe = path.join(target, APP_NAME + '.exe');
    if (code === 0 && fs.existsSync(exe)) resolve({ ok: true, exe });
    else resolve({ ok: false, error: `O instalador terminou com o código ${code}.` });
  });
}));

ipcMain.handle('launch', (_e, exe) => {
  try {
    if (!exe || !fs.existsSync(exe)) return false;
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
    return true;
  } catch { return false; }
});
ipcMain.handle('open-dir', (_e, dir) => shell.openPath(String(dir)));
ipcMain.on('win', (_e, action) => {
  if (!win) return;
  if (action === 'min') win.minimize();
  if (action === 'close' && !installing) app.quit();
});
