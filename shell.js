// The SillyTavern window: a frameless window with our own top bar (with
// Windows' native min/max/close drawn over its right end) and the pages in
// views below it, one per tab. In full screen the page fills the window and
// the bar slides in over it when the mouse touches the top edge.
import { BaseWindow, WebContentsView, Menu, ipcMain, screen, dialog, shell as electronShell } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import * as layer from './winlayer.js';
import * as pagekit from './pagekit.js';
import { renderSplashHtml } from './themeicon.js';
import { t } from './i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BAR_H = 34;
const CONTROLS_W = 138; // the three native caption buttons
const HOVER_POLL_MS = 80;

const byBar = new Map(); // bar webContents id → StWindow
const byPage = new Map(); // tab webContents id → StWindow (tabs can move between windows)
export const windowOf = wc => byPage.get(wc.id) || null;
// A kept-ready hidden window's pages get the quiet guard (Batch 13.3).
export const isKeptReadyHidden = wc => {
    const w = byPage.get(wc.id);
    return !!(w && w.hidden && w.opts.keptReady);
};

const MAX_ICON = 64 * 1024;
const sameOrigin = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };

// A tab's icon as a data: URL. The bar is a file: page and can't show it by
// address: SillyTavern sends Cross-Origin-Resource-Policy: same-origin, and
// the bar's CSP lists only local http. The tab's own page reads its server's
// icon, so HTTPS and logins just work; other sites go through its session.
async function iconData(wc, url) {
    if (!/^https?:/i.test(url) || wc.isDestroyed()) return '';
    if (sameOrigin(url, wc.getURL())) {
        const data = await wc.executeJavaScriptInIsolatedWorld(1000, [{ code: `(async () => {
            const r = await fetch(${JSON.stringify(url)});
            const b = r.ok ? await r.blob() : null;
            if (!b || !b.type.startsWith('image/') || b.size > ${MAX_ICON}) return '';
            return new Promise(done => {
                const f = new FileReader();
                f.onload = () => done(f.result);
                f.onerror = () => done('');
                f.readAsDataURL(b);
            });
        })()` }]);
        return typeof data === 'string' && data.startsWith('data:image/') ? data : '';
    }
    const r = await wc.session.fetch(url);
    const type = (r.headers.get('content-type') || '').split(';')[0].trim();
    if (!r.ok || !type.startsWith('image/') || Number(r.headers.get('content-length')) > MAX_ICON) {
        r.body?.cancel().catch(() => {});
        return '';
    }
    const bytes = Buffer.from(await r.arrayBuffer());
    return bytes.length > MAX_ICON ? '' : `data:${type};base64,${bytes.toString('base64')}`;
}

export class StWindow {
    // opts: instance (the SillyTavern its first tab shows), width, height,
    //       fullScreen, layer, colors, icon, tabsEnabled() → bool,
    //       setupPage(webContents, stWindow, instance),
    //       menu(stWindow) → template, newMenu(stWindow) → template,
    //       onClose({ width, height, fullScreen }),
    //       detach(stWindow, tab, { x, y } | null): a tab dragged out of the bar,
    //       tab: start with this tab (moved from another window) instead of a new one,
    //       x, y: where the window goes,
    //       hidden: wait unseen (kept ready, Batch 13): the page loads, nothing
    //               is shown until focus() or another show; onReveal(stWindow) runs once then,
    //       keptReady: the hidden window's pages are muted and guarded until shown,
    //       tabHook('bound' | 'activated' | 'releasing', tab, stWindow) (Chrome extensions' tab list),
    //       chromePartition(webContents) → partition of its extensions for the bar's buttons, or null
    //
    // An instance is one SillyTavern a tab can show: { kind, url,
    // webPreferences, chip, tip, info, readOnly, server?, onUnused? }.
    // Tabs count their instance's users so an extra server can stop when
    // its last tab closes.
    constructor(opts) {
        this.opts = opts;
        this.layer = opts.layer;
        this.revealed = false;
        this.hidden = !!opts.hidden; // kept-ready window, not shown yet
        this.menuOpen = false;
        this.dragging = false; // mid tab-drag: keep full-screen top bar revealed
        // Tracked from the events: isFullScreen() still reports the old
        // state while 'enter-full-screen' is being emitted.
        this.fullScreen = false;
        this.tabs = [];     // { view, id, instance, title, favicon, loading }
        this.active = null; // the shown tab
        this.side = null;   // an add-on's side panel: { view, width, id } (sidepanel.js)
        this.below = null;  // the console below the page: { view, height } (stconsole.js)
        this.media = null;  // an add-on's layered webview: { id, view, mode, pip, split, chromePartition } (mediaview.js)
        this.ask = false;   // Ask mode: click a control to have it explained (Batch 16)
        this.appLogo = opts.appLogo?.() || '';

        const win = this.win = new BaseWindow({
            width: opts.width, height: opts.height, minWidth: 640, minHeight: 420,
            ...(opts.x != null ? { x: opts.x, y: opts.y } : {}),
            title: 'SillyTavern', icon: opts.icon, show: false,
            backgroundColor: opts.colors.bg,
            titleBarStyle: 'hidden', titleBarOverlay: overlay(opts.colors),
        });

        this.bar = new WebContentsView({
            // Not sandboxed: its preload loads the Chrome extension buttons'
            // element from node_modules. The page is our own local file.
            webPreferences: { preload: path.join(__dirname, 'bar-preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false },
        });
        this.bar.setBackgroundColor('#00000000');
        win.contentView.addChildView(this.bar);
        byBar.set(this.bar.webContents.id, this);
        this.bar.webContents.on('before-input-event', (e, input) => this.onKey(e, input));

        win.on('show', () => this.markVisible());
        win.on('resize', () => this.layout());
        win.on('enter-full-screen', () => this.fullScreenChanged(true));
        win.on('leave-full-screen', () => this.fullScreenChanged(false));
        // Right-click on the bar's drag area arrives as the system menu.
        win.on('system-context-menu', e => { e.preventDefault(); this.popupMenu(); });
        win.on('close', () => {
            const b = win.getNormalBounds();
            opts.onClose({ width: b.width, height: b.height, fullScreen: this.fullScreen });
        });
        // Views aren't owned by the window: close their pages explicitly.
        win.on('closed', () => {
            this.closing = true;
            this.stopHoverPoll();
            if (!this.bar.webContents.isDestroyed()) {
                byBar.delete(this.bar.webContents.id);
                this.bar.webContents.close();
            }
            for (const t of [...this.tabs]) {
                byPage.delete(t.id);
                if (!t.view.webContents.isDestroyed()) t.view.webContents.close();
            }
        });

        this.bar.webContents.on('did-finish-load', () => { this.sentCss = this.sentOptions = null; this.sendGuideMap(); this.push(); });
        this.bar.webContents.loadFile(path.join(__dirname, 'stbar.html')).catch(() => {});
        if (opts.tab) this.takeTab(opts.tab);
        else this.newTab(opts.instance);
        layer.apply(win, this.layer);
        if (opts.fullScreen) win.setFullScreen(true);
        this.layout();
        if (!this.hidden) win.show();
    }

    isDestroyed() { return this.win.isDestroyed(); }
    markVisible() {
        if (!this.hidden) return;
        this.hidden = false;
        if (this.opts.keptReady) for (const t of this.tabs) { try { t.view.webContents.setAudioMuted(false); } catch { /* closed */ } }
        try { this.opts.onReveal?.(this); } catch { /* a caller's problem */ }
    }
    focus() {
        if (this.win.isMinimized()) this.win.restore();
        this.win.show();
        this.win.focus();
        this.markVisible();
    }
    reload() { if (this.active) reloadTab(this.active); }
    // After a language change: the bar loads its text again.
    reloadBar() {
        if (this.bar.webContents.isDestroyed()) return;
        this.bar.webContents.reload();
    }
    // The bar's own Ask mode map (Batch 16). It explains the top bar's
    // controls; the page has the rest of the map.
    sendGuideMap() {
        if (this.bar.webContents.isDestroyed()) return;
        try {
            const bar = this.opts.guideMap?.();
            if (Array.isArray(bar)) this.bar.webContents.send('bar:guide-map', { bar });
        } catch { /* no map: Ask mode still explains the page */ }
    }
    // After a server restart every SillyTavern tab is a dead page.
    // which(instance): the tabs to reload (default all).
    reloadAll(which = () => true) { this.tabs.filter(t => which(t.instance)).forEach(reloadTab); }
    toggleFullScreen() { this.win.setFullScreen(!this.fullScreen); }
    setLayer(mode) {
        this.layer = mode;
        layer.apply(this.win, mode);
        this.push();
    }
    setColors(colors) {
        for (const t of this.tabs) t.view.setBackgroundColor(colors.bg);
        this.win.setBackgroundColor(colors.bg);
        this.win.setTitleBarOverlay(overlay(colors));
        this.opts.colors = colors;
        this.push();
    }
    setIcon(nativeImg, logoDataUrl) {
        if (nativeImg && !this.win.isDestroyed()) {
            try { this.win.setIcon(nativeImg); } catch { /* ignore */ }
        }
        if (typeof logoDataUrl === 'string') this.appLogo = logoDataUrl;
        this.push();
    }
    // Ask mode: the active page and the top bar explain controls instead of
    // pressing them. A reload keeps the wish (pagekit.js remembers it).
    setAsk(on) {
        on = !!on;
        const changed = this.ask !== on;
        this.ask = on;
        const wc = this.active?.view.webContents;
        if (wc && !wc.isDestroyed()) pagekit.setGuideAsk(wc, on).catch(() => {});
        if (changed) this.push();
    }

    // ---------- tabs ----------
    // A fresh SillyTavern page (first tab, the + button, Ctrl+T, the New
    // SillyTavern menu). A server that is still starting gets a short
    // "starting" page first.
    newTab(instance = this.opts.instance) {
        const view = new WebContentsView({ webPreferences: instance.webPreferences });
        const tab = this.addTab(view, true, instance);
        const wc = view.webContents;
        if (!instance.server) { wc.loadURL(instance.url).catch(() => {}); return tab; }
        const splashOpts = () => ({ logo: this.appLogo || this.opts.appLogo?.() || '', motion: this.opts.motion?.() ?? true });
        wc.loadURL(statusPage(this.opts.colors, t('Starting {what}…', { what: instance.tip }), splashOpts())).catch(() => {});
        instance.server.ready.then(ok => {
            if (wc.isDestroyed()) return;
            wc.loadURL(ok ? instance.url : statusPage(this.opts.colors, t('{what} could not start. The launcher\'s Console says why.', { what: instance.tip }), { ...splashOpts(), isError: true })).catch(() => {});
        }).catch(() => {});
        return tab;
    }
    // A given page of a SillyTavern (right-click → Open link in new tab).
    openUrl(url, instance = this.opts.instance) {
        const view = new WebContentsView({ webPreferences: instance.webPreferences });
        const tab = this.addTab(view, true, instance);
        view.webContents.loadURL(url).catch(() => {});
        return tab;
    }
    // A page SillyTavern or an extension opened with window.open. Taking
    // over Electron's prepared webContents keeps window.opener working, so
    // an extension can still write into the about:blank page it opened.
    adoptTab(options, { background = false, instance = this.opts.instance } = {}) {
        const view = new WebContentsView({ webContents: options.webContents, webPreferences: options.webPreferences });
        this.addTab(view, !background, instance);
        return view.webContents;
    }
    addTab(view, activate, instance) {
        const wc = view.webContents;
        const tab = { view, id: wc.id, instance, title: t('Loading…'), favicon: '', loading: true, lastCrash: 0 };
        instance.refs = (instance.refs || 0) + 1;
        // A kept-ready page waits unseen: no sound until the window is shown.
        if (this.hidden && this.opts.keptReady) { try { wc.setAudioMuted(true); } catch { /* closed */ } }
        this.opts.setupPage(wc, this, instance);
        this.insertTab(tab, this.active ? this.tabs.indexOf(this.active) + 1 : this.tabs.length, activate);
        return tab;
    }
    // Puts a tab (new, or moved from another window) into this window.
    insertTab(tab, index, activate = true) {
        const { view } = tab;
        view.setBackgroundColor(this.opts.colors.bg);
        view.setVisible(false);
        this.tabs.splice(Math.max(0, Math.min(index, this.tabs.length)), 0, tab);
        this.win.contentView.addChildView(view);
        this.win.contentView.addChildView(this.bar); // keep the bar on top
        this.bindTab(tab);
        if (activate || !this.active) this.activate(tab);
        this.layout();
        this.push();
    }
    // This window's listeners on a tab's page; tab.unbind() removes them
    // when the tab moves to another window.
    bindTab(tab) {
        const wc = tab.view.webContents;
        byPage.set(tab.id, this);
        const offs = [];
        const on = (ev, fn, once) => { wc[once ? 'once' : 'on'](ev, fn); offs.push(() => wc.removeListener(ev, fn)); };
        on('page-title-updated', (_e, title) => {
            tab.title = title;
            if (tab === this.active) this.win.setTitle(windowTitle(tab));
            this.push();
        });
        on('page-favicon-updated', (_e, icons) => this.setFavicon(tab, icons[0] || ''));
        on('did-start-loading', () => { tab.loading = true; this.push(); });
        on('did-stop-loading', () => { tab.loading = false; if (!tab.title || tab.title === t('Loading…')) tab.title = wc.getTitle() || wc.getURL(); this.push(); });
        on('before-input-event', (e, input) => this.onKey(e, input));
        // A crashed page (e.g. out of memory on a huge chat) would stay blank:
        // reload it once, and only show a message if it crashes again soon.
        on('render-process-gone', (_e, d) => {
            if (d.reason === 'clean-exit' || wc.isDestroyed()) return;
            const again = Date.now() - tab.lastCrash < 30000;
            tab.lastCrash = Date.now();
            if (again) wc.loadURL(statusPage(this.opts.colors, t('This page crashed twice ({reason}). Press F5 to try again.', { reason: d.reason }), { logo: this.appLogo || this.opts.appLogo?.() || '', motion: this.opts.motion?.() ?? true, isError: true })).catch(() => {});
            else wc.reload();
        });
        // Closed by us, by the page (window.close()) or by its opener.
        on('destroyed', () => this.removeTab(tab), true);
        tab.unbind = () => { offs.forEach(f => f()); if (byPage.get(tab.id) === this) byPage.delete(tab.id); };
        this.opts.tabHook?.('bound', tab, this);
    }
    // The bar can't load the icon itself (see iconData). The tab may move to
    // another window while this runs, so the answer goes to its current one.
    setFavicon(tab, url) {
        if (tab.faviconUrl === url) return;
        tab.faviconUrl = url;
        iconData(tab.view.webContents, url).catch(() => '').then(data => {
            if (tab.faviconUrl !== url) return; // the page moved on
            if (!data) tab.faviconUrl = '';     // a later load may try again
            tab.favicon = data;
            byPage.get(tab.id)?.push();
        });
    }
    // Takes a tab out of this window without closing its page (it moves to
    // another window). The window closes when it was the last one.
    releaseTab(tab) {
        const i = this.tabs.indexOf(tab);
        if (i < 0) return null;
        this.tabs.splice(i, 1);
        if (this.ask && !tab.view.webContents.isDestroyed()) {
            pagekit.setGuideAsk(tab.view.webContents, false).catch(() => {});
        }
        this.opts.tabHook?.('releasing', tab, this);
        tab.unbind();
        this.win.contentView.removeChildView(tab.view);
        if (!this.tabs.length) { this.win.close(); return tab; }
        if (tab === this.active) { this.active = null; this.activate(this.tabs[Math.min(i, this.tabs.length - 1)]); }
        this.push();
        return tab;
    }
    takeTab(tab, index = this.tabs.length) { this.insertTab(tab, index, true); this.focus(); }
    moveTab(tab, index) {
        const i = this.tabs.indexOf(tab);
        if (i < 0) return;
        this.tabs.splice(i, 1);
        this.tabs.splice(Math.max(0, Math.min(index, this.tabs.length)), 0, tab);
        this.push();
    }
    // Screen point on this window's tab strip? (a tab dropped from another window)
    barContains({ x, y }) {
        if (this.win.isDestroyed() || this.win.isMinimized() || !this.win.isVisible()) return false;
        const b = this.win.getContentBounds();
        return x >= b.x && x < b.x + b.width - CONTROLS_W && y >= b.y - 8 && y < b.y + BAR_H + 12;
    }
    isBgTransparentTab(tab) {
        return Boolean(this.media?.mode === 'background' && tab === this.active && !tab?.instance?.anyWeb);
    }

    activate(tab) {
        if (!tab) return;
        const prev = this.active;
        if (prev && prev !== tab) {
            prev.view.setBackgroundColor(this.opts.colors.bg);
            if (this.ask && !prev.view.webContents.isDestroyed()) {
                pagekit.setGuideAsk(prev.view.webContents, false).catch(() => {});
            }
        }
        this.active?.view.setVisible(false);
        this.active = tab;
        tab.view.setBackgroundColor(this.isBgTransparentTab(tab) ? '#00000000' : this.opts.colors.bg);
        tab.view.setVisible(true);
        if (this.media) this.syncMediaOrder();
        if (!tab.view.webContents.isDestroyed()) pagekit.setGuideAsk(tab.view.webContents, this.ask).catch(() => {});
        this.win.setTitle(windowTitle(tab));
        tab.view.webContents.focus();
        this.opts.tabHook?.('activated', tab, this);
        this.layout();
        this.push();
    }
    closeTab(tab) {
        if (tab && !tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    }
    removeTab(tab) {
        const i = this.tabs.indexOf(tab);
        if (i < 0) return;
        this.tabs.splice(i, 1);
        byPage.delete(tab.id);
        if (--tab.instance.refs === 0) tab.instance.onUnused?.();
        if (this.closing) return;
        this.win.contentView.removeChildView(tab.view);
        if (!this.tabs.length) { this.win.close(); return; }
        if (tab === this.active) { this.active = null; this.activate(this.tabs[Math.min(i, this.tabs.length - 1)]); }
        this.push();
    }
    tabById(id) { return this.tabs.find(t => t.id === id); }
    closeTabsOf(instance) { this.tabs.filter(t => t.instance === instance).forEach(t => this.closeTab(t)); }
    cycleTabs(step) {
        const i = this.tabs.indexOf(this.active);
        this.activate(this.tabs[(i + step + this.tabs.length) % this.tabs.length]);
    }

    // An add-on's panel docked on the right, beside every tab (null: none).
    setSidePanel(view, width, id = null) {
        const old = this.side?.view;
        if (old && old !== view) this.win.contentView.removeChildView(old);
        this.side = view ? { view, width, id } : null;
        if (view && view !== old) {
            this.win.contentView.addChildView(view);
            this.win.contentView.addChildView(this.bar); // keep the bar on top
        }
        if (this.media) this.syncMediaOrder();
        this.layout();
        this.push();
    }

    // The console docked below the page and the side panel (null: none).
    setConsole(view, height) {
        const old = this.below?.view;
        if (old && old !== view) this.win.contentView.removeChildView(old);
        this.below = view ? { view, height } : null;
        if (view && view !== old) {
            this.win.contentView.addChildView(view);
            this.win.contentView.addChildView(this.bar); // keep the bar on top
        }
        if (this.media) this.syncMediaOrder();
        this.layout();
        if (view !== old) this.push();
    }

    // An add-on's layered webview (mediaview.js): hidden | background | pip | split | full.
    setMediaView(spec, onlyId = null) {
        if (!spec) {
            if (!this.media || (onlyId && this.media.id !== onlyId)) return;
            try { this.win.contentView.removeChildView(this.media.view); } catch { /* gone */ }
            this.media = null;
            for (const tab of this.tabs) tab.view.setBackgroundColor(this.opts.colors.bg);
            this.layout();
            this.push();
            return;
        }
        const old = this.media?.view;
        if (old && old !== spec.view) {
            try { this.win.contentView.removeChildView(old); } catch { /* gone */ }
        }
        this.media = spec;
        for (const tab of this.tabs) {
            tab.view.setBackgroundColor(this.isBgTransparentTab(tab) ? '#00000000' : this.opts.colors.bg);
        }
        spec.view.setVisible(spec.mode !== 'hidden');
        this.syncMediaOrder();
        this.layout();
        this.push();
    }

    syncMediaOrder() {
        if (!this.media || this.isDestroyed()) return;
        const cv = this.win.contentView;
        const mv = this.media.view;
        try { cv.removeChildView(mv); } catch { /* not added yet */ }
        if (this.media.mode === 'background') {
            cv.addChildView(mv, 0);
            if (this.active?.view) cv.addChildView(this.active.view);
        } else {
            cv.addChildView(mv);
        }
        if (this.side?.view) cv.addChildView(this.side.view);
        if (this.below?.view) cv.addChildView(this.below.view);
        cv.addChildView(this.bar); // keep the bar on top
    }

    // ---------- layout ----------
    layout() {
        const [width, height] = this.win.getContentSize();
        const full = this.fullScreen;
        // The page keeps at least half the window (it may have shrunk since).
        const side = this.side ? Math.min(this.side.width, Math.round(width / 2)) : 0;
        const top = full ? 0 : BAR_H;
        const below = this.below ? Math.min(this.below.height, Math.round((height - top) * 0.7)) : 0, tall = height - top - below;
        const availW = Math.max(100, width - side);
        const availH = Math.max(100, tall);
        let tabBounds = { x: 0, y: top, width: availW, height: availH };

        if (this.media) {
            const m = this.media;
            if (m.mode === 'hidden') {
                m.view.setVisible(false);
                m.view.setBounds({ x: 0, y: top, width: 320, height: 180 });
            } else if (m.mode === 'background' || m.mode === 'full') {
                m.view.setVisible(true);
                m.view.setBounds({ x: 0, y: top, width: availW, height: availH });
            } else if (m.mode === 'split') {
                m.view.setVisible(true);
                const sp = m.split || {};
                if (sp.side === 'top') {
                    const sh = Math.max(160, Math.min(sp.size || 280, Math.round(availH * 0.6)));
                    m.view.setBounds({ x: 0, y: top, width: availW, height: sh });
                    tabBounds = { x: 0, y: top + sh, width: availW, height: Math.max(100, availH - sh) };
                } else {
                    const sw = Math.max(260, Math.min(sp.size || 420, Math.round(availW * 0.6)));
                    tabBounds = { x: 0, y: top, width: Math.max(200, availW - sw), height: availH };
                    m.view.setBounds({ x: availW - sw, y: top, width: sw, height: availH });
                }
            } else if (m.mode === 'pip') {
                m.view.setVisible(true);
                const p = m.pip || {};
                const pw = Math.max(220, Math.min(p.width || 360, Math.max(220, availW - 24)));
                const ph = Math.max(124, Math.min(p.height || 203, Math.max(124, availH - 24)));
                const margin = 16;
                const bottomClear = 168;
                let px, py;
                if (p.corner === 'custom' && Number.isFinite(p.x) && Number.isFinite(p.y)) {
                    px = p.x;
                    py = p.y;
                } else if (p.corner === 'tl') {
                    px = margin;
                    py = top + margin;
                } else if (p.corner === 'tr') {
                    px = availW - pw - margin;
                    py = top + margin;
                } else if (p.corner === 'bl') {
                    px = margin;
                    py = top + availH - ph - bottomClear;
                } else {
                    px = availW - pw - margin;
                    py = top + availH - ph - bottomClear;
                }
                px = Math.max(8, Math.min(Math.round(px), Math.max(8, availW - pw - 8)));
                py = Math.max(top + 8, Math.min(Math.round(py), Math.max(top + 8, top + availH - ph - 8)));
                m.view.setBounds({ x: px, y: py, width: pw, height: ph });
            }
        }

        this.active?.view.setBounds(tabBounds);
        this.side?.view.setBounds({ x: width - side, y: top, width: side, height: tall });
        this.below?.view.setBounds({ x: 0, y: height - below, width, height: below });
        // Hidden by moving it above the window, so it keeps painting.
        const shown = !full || this.revealed;
        this.bar.setBounds({ x: 0, y: shown ? 0 : -BAR_H, width, height: BAR_H });
    }
    fullScreenChanged(on) {
        this.fullScreen = on;
        this.revealed = false;
        layer.apply(this.win, this.layer); // the switch resets the window's z-order style
        if (on) this.startHoverPoll(); else this.stopHoverPoll();
        this.layout();
        this.push();
    }

    // Full screen: show the bar while the mouse is at the top edge or on
    // the bar, hide it shortly after the mouse leaves.
    startHoverPoll() {
        this.stopHoverPoll();
        let leftAt = 0;
        this.poll = setInterval(() => {
            if (this.win.isDestroyed() || !this.win.isFocused()) return;
            const p = screen.getCursorScreenPoint();
            const b = this.win.getBounds();
            const inX = p.x >= b.x && p.x < b.x + b.width;
            if (!this.revealed) {
                if (inX && p.y >= b.y && p.y <= b.y + 1) this.reveal(true);
                return;
            }
            const onBar = inX && p.y >= b.y && p.y < b.y + BAR_H + 8;
            if (onBar || this.menuOpen || this.dragging) { leftAt = 0; return; }
            if (!leftAt) leftAt = Date.now();
            else if (Date.now() - leftAt > 350) { leftAt = 0; this.reveal(false); }
        }, HOVER_POLL_MS);
    }
    stopHoverPoll() { clearInterval(this.poll); this.poll = null; }
    reveal(on) {
        this.revealed = on;
        this.layout();
        this.push();
    }

    // ---------- bar ----------
    push() {
        if (this.bar.webContents.isDestroyed()) return;
        // Up to 512 KB, and push() runs a lot: only when it changed.
        const options = JSON.stringify(this.opts.themeOptions?.() ?? {});
        if (options !== this.sentOptions) {
            this.sentOptions = options;
            this.bar.webContents.send('bar:theme-options', JSON.parse(options));
        }
        const css = this.opts.themeCss?.() ?? '';
        if (css !== (this.sentCss ?? '')) {
            this.sentCss = css;
            this.bar.webContents.send('bar:theme-css', css);
        }
        this.bar.webContents.send('bar:state', {
            tabs: this.tabs.map(t => ({ id: t.id, title: t.title, favicon: t.favicon, loading: t.loading, chip: t.instance.chip, tip: t.instance.tip, readOnly: !!t.instance.readOnly })),
            active: this.active?.id,
            info: this.active?.instance.info || '',
            readOnly: !!this.active?.instance.readOnly,
            tabsEnabled: this.opts.tabsEnabled(),
            fullScreen: this.fullScreen,
            layer: this.layer,
            ask: this.ask,
            chatSearch: Boolean(this.opts.chatSearchEnabled?.() && this.active && !this.active.instance?.anyWeb),
            colors: this.opts.colors,
            appLogo: this.appLogo || this.opts.appLogo?.() || '',
            font: this.opts.font?.(),
            motion: this.opts.motion?.() ?? true,
            controlsWidth: this.fullScreen ? 0 : CONTROLS_W,
            // Add-on side panels: the button shows when there is one.
            panels: this.opts.panels?.() ?? [],
            panelOpen: this.side?.id || null,
            barButtons: this.opts.barButtons?.() ?? [],
            console: this.opts.consoleState?.(this) ?? null,
            // Chrome extension buttons: active tab's session (or full-mode media view session)
            chromePartition: (this.media?.mode === 'full' && this.media?.chromePartition)
                ? this.media.chromePartition
                : (this.active ? this.opts.chromePartition?.(this.active.view.webContents) ?? null : null),
            chromeTabId: (this.media?.mode === 'full' && this.media?.chromePartition && !this.media.view.webContents.isDestroyed())
                ? this.media.view.webContents.id
                : (this.active?.id ?? null),
        });
    }
    // at: { x, y } in window coordinates; default is the mouse position.
    popupMenu(template = this.opts.menu(this), at = {}) {
        this.menuOpen = true;
        Menu.buildFromTemplate(template).popup({ window: this.win, ...at, callback: () => { this.menuOpen = false; } });
    }
    tabMenu(tab, at) {
        const others = this.tabs.filter(t => t !== tab);
        this.popupMenu([
            { label: t('Reload tab'), click: () => reloadTab(tab) },
            { label: t('Close tab'), accelerator: 'Ctrl+W', registerAccelerator: false, enabled: this.tabs.length > 1, click: () => this.closeTab(tab) },
            { label: t('Close other tabs'), enabled: others.length > 0, click: () => others.forEach(o => this.closeTab(o)) },
            { label: t('Move to new window'), enabled: others.length > 0, click: () => this.opts.detach?.(this, tab, null) },
            { type: 'separator' },
            ...this.opts.menu(this),
        ], at);
    }
    // Ctrl+` opens and closes the console, with Shift the launcher comes.
    consoleKey(e, input) {
        if (!input.control || input.alt || input.meta || input.code !== 'Backquote') return false;
        e.preventDefault();
        if (!input.isAutoRepeat) { if (input.shift) this.opts.focusLauncher?.(); else this.opts.toggleConsole?.(this); }
        return true;
    }
    // Keys while the console has the focus: only the window's own, or Ctrl+F would search the chat.
    onConsoleKey(e, input) {
        if (input.type !== 'keyDown' || this.consoleKey(e, input)) return;
        if (input.key === 'F11' || (input.key === 'F8' && !input.control && !input.alt && !input.meta && !input.shift)) this.onKey(e, input);
        else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) e.preventDefault();
    }
    onKey(e, input) {
        if (input.type !== 'keyDown') return;
        const key = input.key.toLowerCase();
        const handled = () => { e.preventDefault(); return true; };
        // Ask mode (Batch 16): Escape or Shift+F1 leaves it; other keys go to
        // the page's guide, and no app shortcut runs meanwhile.
        if (this.ask) {
            if (input.key === 'Escape' || (input.key === 'F1' && input.shift)) {
                e.preventDefault();
                this.setAsk(false);
                return;
            }
            return;
        }
        if (input.key === 'F1' && input.shift) {
            e.preventDefault();
            this.setAsk(true);
            return;
        }
        if (input.key === 'F8' && !input.isAutoRepeat && !input.control && !input.alt && !input.meta && !input.shift) {
            e.preventDefault();
            this.opts.capture?.(this, 'st');
            return;
        }
        if (this.consoleKey(e, input)) return;
        if (input.key === 'F11') return handled() && this.toggleFullScreen();
        if (input.key === 'F5' || (input.control && key === 'r' && !input.alt)) return handled() && this.reload();
        if (!input.control || input.alt) return;
        // SillyTavern+ Find (Batch 17.1): Ctrl+Shift+K only (Ctrl+K stays "code"
        // in SillyTavern's text box). Only intercepted when Find is active.
        if (!input.isAutoRepeat && (input.code === 'KeyK' || key === 'k') && input.shift && this.active) {
            const wc = this.active.view.webContents;
            if (!wc.isDestroyed() && pagekit.canTogglePlusFind(wc)) {
                e.preventDefault();
                wc.focus();
                pagekit.togglePlusFind(wc).catch(() => {});
                return;
            }
        }
        // SillyTavern+ Chat Search & Replace (Batch 17D): Ctrl+F and Ctrl+H.
        if (!input.isAutoRepeat && !input.shift && (input.code === 'KeyF' || key === 'f' || input.code === 'KeyH' || key === 'h') && this.active) {
            const wc = this.active.view.webContents;
            const replace = input.code === 'KeyH' || key === 'h';
            if (!wc.isDestroyed() && pagekit.canToggleChatFind(wc, { replace })) {
                e.preventDefault();
                wc.focus();
                pagekit.openChatFind(wc, { replace, fromShortcut: true }).catch(() => {});
                return;
            }
        }
        if (input.key === 'Tab' && this.tabs.length > 1) return handled() && this.cycleTabs(input.shift ? -1 : 1);
        // Ctrl+PgUp/PgDn: previous/next tab; with Shift: move the tab left/right.
        if ((input.key === 'PageUp' || input.key === 'PageDown') && this.tabs.length > 1) {
            const step = input.key === 'PageUp' ? -1 : 1;
            if (!input.shift) return handled() && this.cycleTabs(step);
            return handled() && this.moveTab(this.active, this.tabs.indexOf(this.active) + step);
        }
        if (!this.opts.tabsEnabled()) return;
        if (key === 't' && !input.shift) return handled() && this.newTab();
        // Ctrl+W never closes the last tab: that would close SillyTavern by accident.
        if (key === 'w' && this.tabs.length > 1) return handled() && this.closeTab(this.active);
        if (/^[1-9]$/.test(input.key) && this.tabs.length > 1) {
            const n = Number(input.key);
            return handled() && this.activate(n === 9 ? this.tabs.at(-1) : this.tabs[n - 1]);
        }
    }
}

// Our status pages are data: URLs; reloading one means trying the real page again.
function reloadTab(tab) {
    const wc = tab.view.webContents;
    if (wc.isDestroyed()) return;
    const cur = wc.getURL();
    const target = tab.instance?.url || '';
    if (cur.startsWith('data:') || (!tab.instance?.anyWeb && /^https?:/i.test(target) && !sameOrigin(cur, target))) {
        wc.loadURL(target).catch(() => {});
    } else {
        wc.reload();
    }
}

const windowTitle = tab => (tab.instance.readOnly ? `[Read-only] ${tab.title}` : tab.title);

// A themed retro-pixel splash card for tabs whose server isn't up yet.
function statusPage(c, text, opts = {}) {
    const html = renderSplashHtml({
        colors: c,
        logoDataUrl: opts.logo || '',
        title: 'SillyTavern Desktop',
        text,
        motion: opts.motion !== false,
        isError: !!opts.isError,
    });
    return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function overlay(c) {
    return { color: c.panel, symbolColor: c.text, height: BAR_H };
}

// Ask mode in a page that has no guide part (a status page or a web tab):
// a native box with the same words, instead of a bubble that cannot be drawn.
function guideFallbackLines(payload) {
    const f = payload.fallback || {};
    const name = String(payload.name || payload.entry?.name || f.tooltip || f.label || t('Not in the map yet')).slice(0, 120);
    const rows = [];
    if (payload.text) rows.push(String(payload.text).slice(0, 1200));
    else rows.push(t('This control is not in the map yet.'));
    if (f.tooltip) rows.push(`${t('Tooltip')}: ${f.tooltip}`);
    if (f.label && f.label !== name) rows.push(`${t('Label')}: ${f.label}`);
    if (f.heading) rows.push(`${t('Under')}: ${f.heading}`);
    if (f.extension) rows.push(`${t('Extension')}: ${f.extension}`);
    return { name, text: rows.filter(Boolean).join('\n') };
}
function showGuideFallback(w, payload) {
    if (!w || w.isDestroyed() || !payload || typeof payload !== 'object' || w.guideDialog) return;
    const { name, text } = guideFallbackLines(payload);
    const doc = typeof payload.doc === 'string' && payload.doc.startsWith('https://docs.sillytavern.app/')
        ? payload.doc : 'https://docs.sillytavern.app/';
    const more = payload.doc ? t('More in the documentation') : t('Search the documentation');
    w.guideDialog = true;
    dialog.showMessageBox(w.win, {
        type: 'info', title: name, message: name, detail: text,
        buttons: [t('OK'), more], defaultId: 0, cancelId: 0, noLink: true,
    }).then(r => {
        if (r.response === 1) { try { electronShell.openExternal(doc); } catch { /* no browser */ } }
    }).catch(() => {}).finally(() => { w.guideDialog = false; });
}
function guideShow(w, payload) {
    if (!w || w.isDestroyed() || !payload || typeof payload !== 'object') return;
    const wc = w.active?.view.webContents;
    if (!wc || wc.isDestroyed()) { showGuideFallback(w, payload); return; }
    pagekit.guideShowFromBar(wc, payload)
        .then(ok => { if (!ok && !w.isDestroyed()) showGuideFallback(w, payload); })
        .catch(() => { if (!w.isDestroyed()) showGuideFallback(w, payload); });
}
function guideHide(w) {
    const wc = w && w.active?.view.webContents;
    if (wc && !wc.isDestroyed()) pagekit.guideShowFromBar(wc, null).catch(() => {});
}

ipcMain.on('bar:action', (e, action, data = {}) => {
    const w = byBar.get(e.sender.id);
    if (!w) return;
    const tab = w.tabById(data.id);
    if (action === 'focus-launcher') w.opts.focusLauncher?.();
    else if (action === 'console') w.opts.toggleConsole?.(w);
    else if (action === 'menu') w.popupMenu(undefined, data.at);
    else if (action === 'layer-menu') w.popupMenu(w.opts.menu(w).filter(i => i.layerItem), data.at);
    else if (action === 'reload') w.reload();
    else if (action === 'fullscreen') w.toggleFullScreen();
    else if (action === 'side-panel') w.opts.sidePanel?.(w, data.at, typeof data.id === 'string' ? data.id : null);
    else if (action === 'addon-bar-click') w.opts.barButtonClick?.(w, data.extId, data.btnId, data.at);
    else if (action === 'tab-new') w.newTab();
    else if (action === 'new-menu') w.popupMenu(w.opts.newMenu(w), data.at);
    else if (action === 'tab-select') w.activate(tab);
    else if (action === 'tab-close') w.closeTab(tab);
    else if (action === 'tab-menu' && tab) w.tabMenu(tab, data.at);
    else if (action === 'tab-drag-start') w.dragging = true;
    else if (action === 'tab-drag-end') w.dragging = false;
    else if (action === 'tab-move' && tab) w.moveTab(tab, Number(data.index) || 0);
    // Dropped outside the tab strip: onto another window's tabs, or a new window.
    else if (action === 'tab-detach' && tab) w.opts.detach?.(w, tab, { x: Math.round(Number(data.x) || 0), y: Math.round(Number(data.y) || 0) });
    // Ask mode (Batch 16) & Chat Search (Batch 17D).
    else if (action === 'chat-search') {
        const wc = w.active?.view.webContents;
        if (wc && !wc.isDestroyed() && pagekit.canToggleChatFind(wc)) {
            wc.focus();
            pagekit.toggleChatFind(wc, { replace: false }).catch(() => {});
        }
    }
    else if (action === 'guide-ask') w.setAsk(!w.ask);
    else if (action === 'guide-off') w.setAsk(false);
    else if (action === 'guide-show') guideShow(w, data);
    else if (action === 'guide-hide') guideHide(w);
});
