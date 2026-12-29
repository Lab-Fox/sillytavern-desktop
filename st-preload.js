// st-preload.js — runs in every frame of the SillyTavern window and injects
// matching userscripts (see userscripts.js). Kept tiny on purpose: the page
// only ever sees window.__stDesktopGM, never ipcRenderer.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Read-only SillyTavern tabs: answer blocked saves inside the page (see instances.js).
const readOnlyShim = ipcRenderer.sendSync('st:read-only');
if (readOnlyShim) webFrame.executeJavaScript(readOnlyShim);
// Kept-ready hidden pages (Batch 13.3): no sounds, pop-ups or questions until shown.
const keptReadyGuard = ipcRenderer.sendSync('st:kept-ready-guard');
if (keptReadyGuard) webFrame.executeJavaScript(keptReadyGuard);

// Page code of desktop extensions reaches their main part through this
// (only handlers an extension registered with api.pages.handle answer).
if (process.isMainFrame) {
    contextBridge.exposeInMainWorld('SillyTavernDesktop', {
        invoke: (id, channel, ...args) => ipcRenderer.invoke('ext:page-invoke', String(id), String(channel), args),
    });
    // SillyTavern+ preset library (14), its switches (26), Radial Wheel (17C), Chat Find (17D), Prompt Manager Pro (17E), Prompt IDE (17F) & Node Studio (17G).
    contextBridge.exposeInMainWorld('__stDesktopPlus', {
        call: (op, ...args) => ipcRenderer.invoke('plus:store', String(op), args),
        came: (op, ...args) => ipcRenderer.invoke('plus:came', String(op), args),
        parts: (op, ...args) => ipcRenderer.invoke('plus:parts', String(op), args),
        deleted: (op, what) => ipcRenderer.invoke('plus:deleted', String(op), what),
        recorder: (op, what) => ipcRenderer.invoke('plus:recorder', String(op), what),
        wheel: (op, ...args) => ipcRenderer.invoke('plus:wheel', String(op), args),
        chatfind: (op, ...args) => ipcRenderer.invoke('plus:chatfind', String(op), args),
        promptmgr: (op, ...args) => ipcRenderer.invoke('plus:promptmgr', String(op), args),
        ide: (op, ...args) => ipcRenderer.invoke('plus:ide', String(op), args),
        studio: (op, ...args) => ipcRenderer.invoke('plus:studio', String(op), args),
        need: what => ipcRenderer.invoke('plus:need', String(what)),
        addons: (op, arg) => ipcRenderer.invoke('plus:addons', String(op), arg),
    });
    // Ask mode (Batch 16): end it, or hand a question to the co-pilot panel.
    contextBridge.exposeInMainWorld('__stDesktopGuide', {
        off: () => ipcRenderer.send('guide:off'),
        ask: text => ipcRenderer.invoke('guide:ask', String(text ?? '')),
        hasCopilot: () => ipcRenderer.invoke('guide:copilot'),
    });
    // Interactive Tutorial (Batch 18): load/save progress, live Try SillyTavern+ switch, and launch Ask mode.
    contextBridge.exposeInMainWorld('__stDesktopTutorial', {
        load: () => ipcRenderer.invoke('tutorial:load'),
        save: state => ipcRenderer.invoke('tutorial:save', state),
        setPlus: patch => ipcRenderer.invoke('tutorial:set-plus', patch),
        startAsk: () => ipcRenderer.invoke('tutorial:ask'),
        newsSeen: () => ipcRenderer.invoke('tutorial:news-seen'),
    });
}

const scripts = ipcRenderer.sendSync('us:for-url', location.href, process.isMainFrame);

if (scripts.length) {
    contextBridge.exposeInMainWorld('__stDesktopGM', {
        request: (id, req) => ipcRenderer.invoke('us:request', id, req),
        openInTab: (id, url, active) => ipcRenderer.invoke('us:open-tab', id, url, active),
        closeTab: tabId => ipcRenderer.invoke('us:close-tab', tabId),
        getValue: (id, key) => ipcRenderer.sendSync('us:get-value', id, key),
        setValue: (id, key, value) => ipcRenderer.sendSync('us:set-value', id, key, value),
        deleteValue: (id, key) => ipcRenderer.sendSync('us:delete-value', id, key),
        listValues: id => ipcRenderer.sendSync('us:list-values', id),
    });

    const run = s => webFrame.executeJavaScript(s.code).catch(e => console.error(`[SillyTavern Desktop] ${s.id}:`, e));
    for (const s of scripts) {
        if (s.runAt === 'document-start') run(s);
        else if (s.runAt === 'document-end') window.addEventListener('DOMContentLoaded', () => run(s), { once: true });
        // document-idle (the default): right after DOMContentLoaded settles
        else window.addEventListener('DOMContentLoaded', () => setTimeout(() => run(s), 0), { once: true });
    }
}
