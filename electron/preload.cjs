const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('sotaDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  appVersion: '7.0.0',
});
