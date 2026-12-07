const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lg', {
  state: () => ipcRenderer.invoke('lg:state'),
  loadKey: () => ipcRenderer.invoke('lg:loadKey'),
  generate: (input) => ipcRenderer.invoke('lg:generate', input),
  check: (key) => ipcRenderer.invoke('lg:check', key),
  copy: (text) => ipcRenderer.invoke('lg:copy', text),
  save: (payload) => ipcRenderer.invoke('lg:save', payload),
});
