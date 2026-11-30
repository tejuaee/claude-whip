const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('panelApi', {
  onSettings: (cb) => ipcRenderer.on('settings', (_e, s) => cb(s)),
  set: (patch) => ipcRenderer.send('panel-set', patch),
  action: (name) => ipcRenderer.send('panel-action', name),
  resize: (height) => ipcRenderer.send('panel-resize', height),
});
