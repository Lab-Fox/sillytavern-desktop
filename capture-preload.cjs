// capture-preload.cjs — minimal sandboxed preload for capture.html (Batch 44).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopCapture', {
    init: () => ipcRenderer.invoke('capture:init'),
    copy: pngBase64 => ipcRenderer.invoke('capture:copy', String(pngBase64 || '')),
    saveAs: pngBase64 => ipcRenderer.invoke('capture:save-as', String(pngBase64 || '')),
    note: payload => ipcRenderer.invoke('capture:note', payload),
    close: () => ipcRenderer.send('capture:close'),
});
