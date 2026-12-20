// bar-preload.js — bridge for the SillyTavern window's top bar
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bar', {
    action: (name, data) => ipcRenderer.send('bar:action', name, data),
    onState: cb => ipcRenderer.on('bar:state', (_e, s) => cb(s)),
    onGuideMap: cb => {
        if (typeof cb !== 'function') return;
        if (guideMap) cb(guideMap);
        guideCbs.push(cb);
    },
    onThemeCss: cb => ipcRenderer.on('bar:theme-css', (_e, css) => cb(css)),
    onThemeOptions: cb => ipcRenderer.on('bar:theme-options', (_e, o) => cb(o)),
    i18n: () => ipcRenderer.sendSync('i18n-dict'),
});

// The bar's Ask mode map (Batch 16). Kept for a listener that registers after
// the first message, like a reload of stbar.html.
let guideMap = null;
const guideCbs = [];
ipcRenderer.on('bar:guide-map', (_e, m) => {
    guideMap = m;
    for (const cb of guideCbs) { try { cb(m); } catch (err) { console.error(err); } }
});

// <browser-action-list>: the buttons of Chrome extensions (chromeext.js).
try { require('electron-chrome-extensions/browser-action').injectBrowserAction(); } catch (e) { console.error('Chrome extension buttons unavailable:', e); }
