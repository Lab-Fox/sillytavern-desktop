// stconsole.js — the console inside a SillyTavern window (Batch 59): console.html docked below the page, so nobody has to
// go to the launcher to see what the server says. One per window; the page is our own local file.
import { WebContentsView, ipcMain } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_HEIGHT = 300, MIN_HEIGHT = 130;

let host = null;
const open = new Map(); // StWindow → { view, height, from }
const byId = new Map(); // webContents id → StWindow

// host: { lines(), look() → { theme, font, size, uiFont, colours }, height(), saveHeight(n), copy(text), launcher(page), changed(), clear() }
export function init(h) {
    host = h;
    ipcMain.handle('st-console:state', e => (byId.has(e.sender.id) ? { look: host.look(), lines: host.lines() } : { look: {}, lines: [] }));
    ipcMain.on('st-console:act', (e, what, data) => {
        const w = byId.get(e.sender.id), c = open.get(w);
        if (!c) return;
        if (what === 'close') close(w);
        else if (what === 'copy') host.copy(String(data ?? '').slice(0, 20e6));
        else if (what === 'clear') host.clear();
        else if (what === 'launcher') host.launcher();
        else if (what === 'colours') host.launcher('settings:look');
        else if (what === 'drag-start') c.from = c.height;
        else if (what === 'drag') { c.height = clamp(w, (c.from || c.height) + (Number(data) || 0)); w.setConsole(c.view, c.height); }
        else if (what === 'drag-end') host.saveHeight(c.height);
        else if (what === 'reset') { c.height = clamp(w, DEFAULT_HEIGHT); w.setConsole(c.view, c.height); host.saveHeight(c.height); }
    });
}
export const isOpen = w => open.has(w), anyOpen = () => open.size > 0;
export const clampHeight = (wanted, room) => Math.round(Math.max(Math.min(MIN_HEIGHT, room * 0.7), Math.min(Number(wanted) || DEFAULT_HEIGHT, room * 0.7)));
const clamp = (w, n) => clampHeight(n, w.win.getContentSize()[1]);

export function toggle(w) { if (open.has(w)) close(w); else show(w); }
export function show(w, { find = false } = {}) {
    const now = open.get(w);
    if (now) { now.view.webContents.focus(); if (find) now.view.webContents.send('st-console:find'); return; }
    const view = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'console-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
    const wc = view.webContents, height = clamp(w, host.height());
    view.setBackgroundColor(host.look().theme?.bg || '#1c1d21');
    open.set(w, { view, height }); byId.set(wc.id, w);
    const id = wc.id; wc.once('destroyed', () => byId.delete(id));
    wc.on('will-navigate', e => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('before-input-event', (e, input) => w.onConsoleKey(e, input));
    w.setConsole(view, height);
    wc.loadFile(path.join(__dirname, 'console.html')).then(() => { if (open.get(w)?.view === view) wc.focus(); }).catch(() => {});
    host.changed(w);
}
export function close(w) {
    const c = open.get(w);
    if (!c) return;
    open.delete(w);
    if (!w.isDestroyed()) { w.setConsole(null, 0); w.active?.view.webContents.focus(); }
    if (!c.view.webContents.isDestroyed()) c.view.webContents.close();
    host.changed(w);
}
// (the window's views aren't owned by it)
export function windowClosed(w) {
    const c = open.get(w);
    open.delete(w);
    if (c && !c.view.webContents.isDestroyed()) c.view.webContents.close();
}
const each = fn => { for (const { view } of open.values()) if (!view.webContents.isDestroyed()) fn(view.webContents); };
export const send = lines => each(wc => wc.send('server-log', lines));
export const look = () => { if (open.size) { const l = host.look(); each(wc => wc.send('st-console:look', l)); } };
export const reload = () => each(wc => wc.reload());
