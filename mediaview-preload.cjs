'use strict';
// Minimal sandboxed preload for addon layered webviews (mediaview.js).
// Exposes ONLY a single invoke bridge routed strictly to the owning add-on.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('__stAddonWebview', Object.freeze({
    invoke: (channel, ...args) => ipcRenderer.invoke('mediaview:invoke', String(channel || ''), ...args),
}));
