// capture-preload.cjs — minimal sandboxed preload for capture.html (Batch 44).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopCapture', {
    init: () => ipcRenderer.invoke('capture:init'),
    copy: pngBase64 => ipcRenderer.invoke('capture:copy', String(pngBase64 || '')),
    saveAs: pngBase64 => ipcRenderer.invoke('capture:save-as', String(pngBase64 || '')),
    note: payload => ipcRenderer.invoke('capture:note', payload),
    at: (x, y) => ipcRenderer.invoke('capture:at', Number(x), Number(y)),
    notes: () => ipcRenderer.invoke('capture:notes'),
    picture: (name, small) => ipcRenderer.invoke('capture:picture', String(name || ''), !!small),
    change: (t, word) => ipcRenderer.invoke('capture:change', Number(t), word === null ? null : String(word ?? '')),
    folder: () => ipcRenderer.send('capture:folder'),
    close: () => ipcRenderer.send('capture:close'),
});
