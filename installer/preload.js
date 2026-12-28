const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('inst', {
  init: () => ipcRenderer.invoke('init'),
  chooseDir: (d) => ipcRenderer.invoke('choose-dir', d),
  install: (d) => ipcRenderer.invoke('install', d),
  launch: (e) => ipcRenderer.invoke('launch', e),
  openDir: (d) => ipcRenderer.invoke('open-dir', d),
  win: (a) => ipcRenderer.send('win', a),
});
