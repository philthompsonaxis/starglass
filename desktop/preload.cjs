// The only things the About window may ask of the app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('app', {
  about: () => ipcRenderer.invoke('about'),
  accept: () => ipcRenderer.send('accept'),
  donate: () => ipcRenderer.send('donate'), // its address is in about.json, never given by the page
});
