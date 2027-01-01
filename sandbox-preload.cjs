// The bridge of the closed page (sandbox.js): one way to ask, answered by whoever runs the code. The code itself is in a Worker and
// reaches it only through the page's messages.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('closedHost', { ask: (what, args) => ipcRenderer.invoke('closed:ask', String(what), String(args)) });
