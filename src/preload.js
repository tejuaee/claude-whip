const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('whipApi', {
  onCursor: (cb) => ipcRenderer.on('cursor', (_e, p) => cb(p)),
  onSettings: (cb) => ipcRenderer.on('settings', (_e, s) => cb(s)),
  setCapture: (on) => ipcRenderer.send('set-capture', !!on),
  hit: (info) => ipcRenderer.send('whip-hit', info),
  savePos: (pos) => ipcRenderer.send('save-pos', pos),
});
