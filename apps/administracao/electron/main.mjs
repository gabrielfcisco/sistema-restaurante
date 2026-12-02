import { installConfigBridge } from '@restaurante/desktop';
import { app, BrowserWindow } from 'electron';
import { fileURLToPath } from 'node:url';

const devUrl = process.env.ELECTRON_RENDERER_URL;
if (devUrl && (app.isPackaged || new URL(devUrl).origin !== 'http://localhost:5178')) throw new Error('Origem de desenvolvimento inválida.');
const entry = new URL('../dist/index.html', import.meta.url);

function createWindow() {
  const window = new BrowserWindow({ show: process.env.RESTAURANTE_SMOKE !== "1",
    width: 1540,
    height: 980,
    minWidth: 960,
    minHeight: 700,
    title: 'Restaurante — Administração',
    autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)) }
  });
  installConfigBridge(window, 'administracao', new URL('../', import.meta.url), url => devUrl ? new URL(url).origin === new URL(devUrl).origin : url === entry.href);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (devUrl ? new URL(url).origin !== new URL(devUrl).origin : url !== entry.href) event.preventDefault();
  });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(fileURLToPath(entry));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
