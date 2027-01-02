// The bridge of an add-on's side panel page (sidepanel.js). Sandboxed: only
// ipcRenderer and contextBridge are available here.
const { contextBridge, ipcRenderer } = require('electron');

// Electron wraps a handler's error as "Error invoking remote method …: Error: x".
const clean = e => new Error(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''));

// Messages that arrive before the page listens are kept for its first listener.
const early = [];
const listeners = [];
ipcRenderer.on('sidepanel:message', (_e, m) => {
    if (!listeners.length) { if (early.length < 500) early.push(m); return; }
    for (const fn of listeners) { try { fn(m); } catch (err) { console.error(err); } }
});
const tabListeners = [];
ipcRenderer.on('sidepanel:tab', () => { for (const fn of tabListeners) { try { fn(); } catch (err) { console.error(err); } } });

contextBridge.exposeInMainWorld('desktopPanel', {
    invoke: (channel, ...args) => ipcRenderer.invoke('sidepanel:invoke', String(channel), args).catch(e => { throw clean(e); }),
    onMessage(fn) {
        if (typeof fn !== 'function') return;
        listeners.push(fn);
        if (listeners.length === 1) for (const m of early.splice(0)) { try { fn(m); } catch (err) { console.error(err); } }
    },
    // The SillyTavern tab beside the panel: { kind, url, folder }.
    tab: () => ipcRenderer.invoke('sidepanel:tab'),
    onTab(fn) { if (typeof fn === 'function') tabListeners.push(fn); },
});

// The X that closes the panel (Batch 96). A page says where it belongs: <button data-desktop-close hidden></button>, last in its first row.
// Look, word and click come from here, so it is the same X in every add-on. A page without one gets a thin row with it above its own.
window.addEventListener('DOMContentLoaded', () => {
    const word = decodeURIComponent((process.argv.find(a => a.startsWith('--desktop-close=')) || '').slice(16)) || 'Close';
    let button = document.querySelector('[data-desktop-close]');
    if (!button) {
        button = document.createElement('button');
        button.setAttribute('data-desktop-close', 'row');
        document.body.prepend(button);
    }
    button.type = 'button';
    button.title = word;
    button.setAttribute('aria-label', word);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); line.setAttribute('d', 'M6 6l12 12M18 6L6 18'); svg.append(line);
    button.replaceChildren(svg);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`button[data-desktop-close][data-desktop-close][data-desktop-close] { all: unset; box-sizing: border-box; flex: none; display: inline-grid; place-items: center; width: 28px; height: 28px; margin: 0 -4px 0 2px; border-radius: 7px; color: inherit; cursor: pointer; opacity: 0.75; }
        button[data-desktop-close="row"][data-desktop-close][data-desktop-close] { display: grid; margin: 3px 6px 3px auto; }
        button[data-desktop-close][data-desktop-close][data-desktop-close]:hover { opacity: 1; background: rgba(128, 128, 128, 0.28); }
        button[data-desktop-close][data-desktop-close][data-desktop-close]:focus-visible { opacity: 1; outline: 2px solid currentColor; outline-offset: -2px; }
        button[data-desktop-close] > svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    button.hidden = false;
    button.addEventListener('click', () => ipcRenderer.send('sidepanel:close'));
});

// The grip on the left edge: drag to make the panel wider or narrower. In
// a shadow root, so the add-on's own styles and the grip don't touch.
window.addEventListener('DOMContentLoaded', () => {
    const host = document.createElement('div');
    host.setAttribute('data-desktop-grip', '');
    const root = host.attachShadow({ mode: 'closed' });
    // (a sheet, not a <style>: a page whose own policy forbids inline styles would leave the grip without a size)
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(':host{all:initial;position:fixed;left:0;top:0;bottom:0;width:8px;z-index:2147483647;cursor:ew-resize}div{width:100%;height:100%}div:hover,div.on{background:rgba(128,128,128,.45)}');
    root.adoptedStyleSheets = [sheet];
    const grip = document.createElement('div');
    root.append(grip);
    // The width follows the pointer's move on the screen: the panel's own
    // left edge moves with it, so page coordinates would chase themselves.
    let dragging = false, startX = 0;
    const moved = e => startX - e.screenX;
    grip.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        dragging = true;
        startX = e.screenX;
        ipcRenderer.send('sidepanel:grip');
        grip.classList.add('on');
        grip.setPointerCapture(e.pointerId);
        e.preventDefault();
    });
    grip.addEventListener('pointermove', e => { if (dragging) ipcRenderer.send('sidepanel:resize', moved(e), false); });
    const end = e => {
        if (!dragging) return;
        dragging = false;
        grip.classList.remove('on');
        ipcRenderer.send('sidepanel:resize', moved(e), true);
    };
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    document.documentElement.append(host);
});
