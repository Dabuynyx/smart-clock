const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('webkit', {
  messageHandlers: {
    mediaNav: {
      postMessage: (msg) => ipcRenderer.send('media-nav', msg),
    },
  },
});
