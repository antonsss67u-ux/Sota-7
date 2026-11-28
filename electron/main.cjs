const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const IS_DEV = process.env.SOTA_ELECTRON_DEV === '1';
const DEV_URL = process.env.SOTA_APP_URL || 'http://127.0.0.1:3000';

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Sota AI 7.0',
    backgroundColor: '#080714',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (IS_DEV) {
    void win.loadURL(DEV_URL);
    return;
  }

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (fs.existsSync(distIndex)) {
    void win.loadFile(distIndex);
  } else {
    void win.loadURL(DEV_URL);
  }
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
