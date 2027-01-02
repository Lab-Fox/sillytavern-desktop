// Layered web views for desktop add-ons (api.webview).
// Lets an add-on host a persistent WebContentsView (for example YouTube or
// YouTube Music) in its own isolated session and morph it seamlessly across
// five modes in the SillyTavern window with zero reloads:
//   hidden | background | pip | split | full
//
// Everything created by an add-on is torn down automatically when the add-on
// turns off (extensions.js undo).
import { WebContentsView, ipcMain, session } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VALID_MODES = new Set(['hidden', 'background', 'pip', 'split', 'full']);
const SAFE_PARTITION = /^[a-zA-Z0-9._-]{1,64}$/;

let host = null;
const views = new Map(); // id -> entry
const byWcId = new Map(); // webContents.id -> entry
let ipcWired = false;

// host: { getWindows() -> StWindow[], attachChrome(ses, partition), registerChromeTab(wc, win),
//         openExternal(url), log(msg) }
export function initMediaViews(h) {
    host = h;
    if (!ipcWired) {
        ipcWired = true;
        ipcMain.handle('mediaview:invoke', async (event, channel, ...args) => {
            const entry = byWcId.get(event.sender.id);
            if (!entry || entry.destroyed) throw new Error('Unknown webview.');
            const fn = entry.handlers.get(String(channel || ''));
            if (!fn) throw new Error(`No webview handler for "${channel}".`);
            return fn(...args);
        });
    }
}

function pickWindow(preferred = null) {
    if (preferred && !preferred.isDestroyed() && !preferred.hidden) return preferred;
    const wins = (host?.getWindows?.() || []).filter(w => !w.isDestroyed() && !w.hidden);
    if (!wins.length) return null;
    return wins.find(w => w.win.isFocused()) || wins[0];
}

function isAllowedUrl(rawUrl, allowedHosts) {
    let u;
    try { u = new URL(String(rawUrl)); } catch { return false; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (!Array.isArray(allowedHosts) || !allowedHosts.length) return true;
    const h = u.hostname.toLowerCase();
    return allowedHosts.some(rule => {
        const r = String(rule || '').toLowerCase().trim();
        if (!r) return false;
        return h === r || h.endsWith(`.${r}`);
    });
}

function cleanPip(p = {}) {
    const corner = ['br', 'bl', 'tr', 'tl', 'custom'].includes(p.corner) ? p.corner : 'br';
    const width = Math.max(220, Math.min(800, Math.round(Number(p.width) || 360)));
    const height = Math.max(124, Math.min(500, Math.round(Number(p.height) || 203)));
    const out = { corner, width, height };
    if (corner === 'custom' && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
        out.x = Math.round(Number(p.x));
        out.y = Math.round(Number(p.y));
    }
    return out;
}

function cleanSplit(s = {}) {
    const side = s.side === 'top' ? 'top' : 'right';
    const size = Math.max(180, Math.min(900, Math.round(Number(s.size) || (side === 'top' ? 280 : 420))));
    return { side, size };
}

// Per-session composed webRequest filter registry so multiple filters work
// cleanly and detach when a view is destroyed.
const sessionFilters = new WeakMap(); // session -> Set<{ fn }>
function ensureSessionDispatcher(ses) {
    if (sessionFilters.has(ses)) return sessionFilters.get(ses);
    const set = new Set();
    sessionFilters.set(ses, set);
    ses.webRequest.onBeforeRequest((details, callback) => {
        for (const item of set) {
            try {
                const res = item.fn(details);
                if (res && (res.cancel || res.redirectURL)) {
                    callback(res);
                    return;
                }
            } catch { /* ignore filter errors */ }
        }
        callback({});
    });
    return set;
}

let seq = 0;

export function createMediaView(extId, opts = {}) {
    const cleanExt = String(extId || 'addon').replace(/[^a-zA-Z0-9._-]/g, '_');
    const partSuffix = opts.partition && SAFE_PARTITION.test(String(opts.partition))
        ? String(opts.partition)
        : `addon-${cleanExt}`;
    const partition = `persist:${partSuffix}`;
    const ses = session.fromPartition(partition);
    const allowedHosts = Array.isArray(opts.allowedHosts) ? opts.allowedHosts.map(String) : null;

    // Full screen and copying only. ('media' is Electron's name for the camera and the microphone, not for playing a video: that needs
    // no permission.) The rest (notifications, location, ...) is refused too: nobody would be asked.
    const ALLOW_PERMS = new Set(['fullscreen', 'clipboard-sanitized-write']);
    ses.setPermissionRequestHandler((_wc, perm, done) => done(ALLOW_PERMS.has(perm)));
    ses.setPermissionCheckHandler((_wc, perm) => ALLOW_PERMS.has(perm));

    const view = new WebContentsView({
        webPreferences: {
            preload: path.join(__dirname, 'mediaview-preload.cjs'),
            partition,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            backgroundThrottling: false,
        },
    });
    view.setBackgroundColor('#0f0f12');
    const wc = view.webContents;
    if (opts.userAgent && typeof opts.userAgent === 'string') {
        wc.setUserAgent(opts.userAgent);
    }

    const id = `${cleanExt}:${++seq}`;
    const entry = {
        id,
        extId,
        partition,
        ses,
        view,
        wc,
        mode: 'hidden',
        pip: cleanPip(opts.pip),
        split: cleanSplit(opts.split),
        win: null,
        chromeAttached: false,
        chromeExtensions: !!opts.chromeExtensions,
        destroyed: false,
        listeners: new Map(),
        handlers: new Map(),
        filters: new Set(),
        cssKeys: new Set(),
    };
    byWcId.set(wc.id, entry);

    const emit = (ev, ...args) => {
        const set = entry.listeners.get(ev);
        if (!set) return;
        for (const fn of [...set]) {
            try { fn(...args); } catch (err) { host?.log?.(`[mediaview ${extId}] listener "${ev}" error: ${err.message}`); }
        }
    };
    entry.emit = emit;

    // Keep navigation safe; allow Google sign-in / YouTube popups in-view or
    // open external links in the user's browser.
    wc.setWindowOpenHandler(({ url }) => {
        if (isAllowedUrl(url, allowedHosts)) {
            wc.loadURL(url).catch(() => {});
        } else if (/^https?:/i.test(url)) {
            host?.openExternal?.(url);
        }
        return { action: 'deny' };
    });

    wc.on('will-navigate', (e, url) => {
        if (!isAllowedUrl(url, allowedHosts)) {
            e.preventDefault();
            if (/^https?:/i.test(url)) host?.openExternal?.(url);
        }
    });

    for (const ev of ['dom-ready', 'did-finish-load', 'did-navigate', 'did-navigate-in-page', 'page-title-updated', 'media-started-playing', 'media-paused']) {
        wc.on(ev, (...args) => {
            if (ev === 'did-navigate' || ev === 'did-navigate-in-page') emit(ev, args[1]);
            else if (ev === 'page-title-updated') emit(ev, args[1]);
            else emit(ev);
        });
    }

    const syncWindow = (preferredWin = null) => {
        if (entry.destroyed) return false;
        const w = pickWindow(preferredWin || entry.win);
        if (entry.win && entry.win !== w && !entry.win.isDestroyed()) {
            entry.win.setMediaView(null, entry.id);
        }
        entry.win = w;
        if (!w) return false;
        if (entry.chromeExtensions && !entry.chromeAttached) {
            entry.chromeAttached = true;
            Promise.resolve(host?.attachChrome?.(ses, partition))
                .then(() => { if (!entry.destroyed && !w.isDestroyed()) host?.registerChromeTab?.(wc, w.win); })
                .catch(err => host?.log?.(`[mediaview ${extId}] chrome extensions attach error: ${err?.message || err}`));
        }
        w.setMediaView({
            id: entry.id,
            view: entry.view,
            mode: entry.mode,
            pip: entry.pip,
            split: entry.split,
            chromePartition: entry.chromeExtensions ? partition : null,
        });
        return true;
    };

    entry.syncWindow = syncWindow;
    views.set(id, entry);

    if (opts.url && isAllowedUrl(opts.url, allowedHosts)) {
        wc.loadURL(String(opts.url)).catch(() => {});
    }
    syncWindow();

    const destroy = () => {
        if (entry.destroyed) return;
        entry.destroyed = true;
        views.delete(id);
        byWcId.delete(wc.id);
        const set = sessionFilters.get(ses);
        if (set) for (const f of entry.filters) set.delete(f);
        entry.filters.clear();
        entry.listeners.clear();
        entry.handlers.clear();
        if (entry.win && !entry.win.isDestroyed()) {
            entry.win.setMediaView(null, entry.id);
        }
        entry.win = null;
        if (!wc.isDestroyed()) {
            try { wc.close(); } catch { /* ignore */ }
        }
    };
    entry.destroy = destroy;

    return Object.freeze({
        id,
        partition,
        loadURL: async url => {
            if (entry.destroyed) throw new Error('webview destroyed');
            const s = String(url || '');
            if (!isAllowedUrl(s, allowedHosts)) throw new Error(`URL not allowed: ${s.slice(0, 120)}`);
            await wc.loadURL(s);
            return true;
        },
        url: () => (entry.destroyed || wc.isDestroyed() ? '' : wc.getURL()),
        title: () => (entry.destroyed || wc.isDestroyed() ? '' : wc.getTitle()),
        setMode: (mode, extra = {}) => {
            if (entry.destroyed) return false;
            const next = String(mode || 'hidden');
            if (!VALID_MODES.has(next)) throw new Error(`Unknown webview mode: ${next}`);
            entry.mode = next;
            if (extra.pip) entry.pip = cleanPip({ ...entry.pip, ...extra.pip });
            if (extra.split) entry.split = cleanSplit({ ...entry.split, ...extra.split });
            return syncWindow(extra.window || null);
        },
        getState: () => ({
            id: entry.id,
            mode: entry.mode,
            pip: { ...entry.pip },
            split: { ...entry.split },
            attached: Boolean(entry.win && !entry.win.isDestroyed()),
            muted: !entry.destroyed && !wc.isDestroyed() ? wc.isAudioMuted() : false,
            url: !entry.destroyed && !wc.isDestroyed() ? wc.getURL() : '',
            partition: entry.partition,
        }),
        setPipBounds: patch => {
            if (entry.destroyed) return false;
            entry.pip = cleanPip({ ...entry.pip, ...patch });
            if (entry.mode === 'pip') syncWindow();
            return entry.pip;
        },
        setSplit: patch => {
            if (entry.destroyed) return false;
            entry.split = cleanSplit({ ...entry.split, ...patch });
            if (entry.mode === 'split') syncWindow();
            return entry.split;
        },
        setAudioMuted: muted => {
            if (!entry.destroyed && !wc.isDestroyed()) wc.setAudioMuted(Boolean(muted));
        },
        isAudioMuted: () => (!entry.destroyed && !wc.isDestroyed() ? wc.isAudioMuted() : false),
        executeJavaScript: code => {
            if (entry.destroyed || wc.isDestroyed()) return Promise.resolve(null);
            return wc.executeJavaScript(String(code), true);
        },
        insertCSS: async css => {
            if (entry.destroyed || wc.isDestroyed()) return '';
            const key = await wc.insertCSS(String(css));
            entry.cssKeys.add(key);
            return key;
        },
        removeInsertedCSS: async key => {
            if (!key || entry.destroyed || wc.isDestroyed()) return;
            entry.cssKeys.delete(key);
            await wc.removeInsertedCSS(String(key)).catch(() => {});
        },
        addRequestFilter: fn => {
            if (entry.destroyed || typeof fn !== 'function') return { remove: () => {} };
            const set = ensureSessionDispatcher(ses);
            const rec = { fn };
            set.add(rec);
            entry.filters.add(rec);
            return {
                remove: () => {
                    set.delete(rec);
                    entry.filters.delete(rec);
                },
            };
        },
        on: (ev, fn) => {
            if (entry.destroyed || typeof fn !== 'function') return () => {};
            if (!entry.listeners.has(ev)) entry.listeners.set(ev, new Set());
            entry.listeners.get(ev).add(fn);
            return () => { entry.listeners.get(ev)?.delete(fn); };
        },
        handle: (channel, fn) => {
            if (entry.destroyed || typeof fn !== 'function') return () => {};
            const ch = String(channel || '');
            entry.handlers.set(ch, fn);
            return () => { if (entry.handlers.get(ch) === fn) entry.handlers.delete(ch); };
        },
        reload: () => { if (!entry.destroyed && !wc.isDestroyed()) wc.reload(); },
        goBack: () => { if (!entry.destroyed && !wc.isDestroyed() && wc.navigationHistory?.canGoBack?.()) wc.navigationHistory.goBack(); },
        goForward: () => { if (!entry.destroyed && !wc.isDestroyed() && wc.navigationHistory?.canGoForward?.()) wc.navigationHistory.goForward(); },
        attachWindow: () => syncWindow(),
        destroy,
    });
}

export function onWindowReady(stWin) {
    if (!stWin || stWin.isDestroyed() || stWin.hidden) return;
    for (const entry of views.values()) {
        if (!entry.destroyed && (!entry.win || entry.win.isDestroyed())) {
            entry.syncWindow(stWin);
        }
    }
}

export function onWindowClosed(stWin) {
    for (const entry of views.values()) {
        if (entry.win === stWin) {
            entry.win = null;
            if (!entry.syncWindow()) {
                entry.mode = 'hidden';
                entry.emit?.('window-detached');
            }
        }
    }
}

export function onWindowMinimize(stWin, minimized) {
    for (const entry of views.values()) {
        if (!entry.destroyed && entry.win === stWin) {
            entry.emit?.('window-minimize', Boolean(minimized));
        }
    }
}

export function destroyForExtension(extId) {
    for (const entry of [...views.values()]) {
        if (entry.extId === extId) entry.destroy();
    }
}

export function destroyAll() {
    for (const entry of [...views.values()]) entry.destroy();
}
