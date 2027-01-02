'use strict';

const fs = require('fs');
const path = require('path');
const H = require('./helpers.cjs');

let api = null;
let view = null;
let barBtn = null;
let pollTimer = null;
let settings = H.defaultSettings();
let playback = {
    title: '',
    author: '',
    thumbnail: '',
    videoId: '',
    site: 'youtube',
    hasVideo: false,
    paused: true,
    playing: false,
    muted: false,
    volume: 1,
    playbackRate: 1,
    loop: false,
    currentTime: 0,
    duration: 0,
};
let bridgeCode = '';
let extraAllowedHosts = [];

function persist() {
    try { api?.storage?.set('settings', settings); } catch { /* ignore */ }
}

function publicState() {
    const vs = view ? view.getState() : null;
    return {
        loaded: Boolean(view),
        site: settings.site,
        mode: vs ? vs.mode : settings.mode,
        lastVisibleMode: settings.lastVisibleMode,
        url: vs?.url || settings.lastUrl || '',
        pip: { ...settings.pip },
        split: { ...settings.split },
        bg: { ...settings.bg },
        pill: { ...settings.pill },
        playback: { ...playback },
    };
}

function updateBarButton() {
    if (!barBtn) return;
    const active = settings.mode !== 'hidden';
    const title = playback.title
        ? `YouTube Studio: ${playback.title} (${settings.mode})`
        : 'YouTube Studio — click to toggle player';
    barBtn.update({
        icon: settings.site === 'music' ? 'music' : 'youtube',
        active,
        playing: Boolean(playback.playing),
        title,
    });
}

function broadcastState() {
    const s = publicState();
    updateBarButton();
    try { api?.sidepanel?.send({ type: 'state', state: s }); } catch { /* ignore */ }
    try {
        api?.pages?.run(`window.__stYtStudioPage?.render?.(${JSON.stringify(s)});`);
    } catch { /* ignore */ }
    return s;
}

async function injectBridge() {
    if (!view) return;
    try {
        await view.executeJavaScript(bridgeCode);
        await view.executeJavaScript(`window.__ytStudio?.setBackgroundChrome?.(${settings.mode === 'background'}, ${JSON.stringify(settings.bg.fit)});`);
    } catch { /* page mid-navigation */ }
}

async function pollPlayback() {
    if (!view) return;
    try {
        const res = await view.executeJavaScript('window.__ytStudio ? window.__ytStudio.readState() : null');
        if (!res) {
            await injectBridge();
            return;
        }
        const changed = res.title !== playback.title
            || res.playing !== playback.playing
            || res.paused !== playback.paused
            || res.muted !== playback.muted
            || res.videoId !== playback.videoId
            || Math.abs((res.currentTime || 0) - (playback.currentTime || 0)) >= 0.8;
        playback = { ...playback, ...res };
        if (res.url && /^https?:/i.test(res.url)) {
            settings.lastUrl = res.url;
            settings.site = H.detectSite(res.url);
        }
        if (changed) broadcastState();
    } catch { /* view busy or navigating */ }
}

function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => { void pollPlayback(); }, 900);
}

function ensureView(initialUrl = null) {
    if (view) return view;
    const url = initialUrl || settings.lastUrl || H.homeUrlFor(settings.site);
    const allowedHosts = [...H.ALLOWED_HOSTS, ...extraAllowedHosts];
    view = api.webview.create({
        partition: 'addon-youtube-studio',
        chromeExtensions: true,
        allowedHosts,
        pip: settings.pip,
        split: settings.split,
        url,
    });
    view.on('dom-ready', () => { void injectBridge(); });
    view.on('did-finish-load', () => { void injectBridge().then(pollPlayback); });
    view.on('did-navigate', navUrl => {
        if (navUrl && /^https?:/i.test(navUrl)) {
            settings.lastUrl = navUrl;
            settings.site = H.detectSite(navUrl);
            persist();
        }
        void injectBridge();
    });
    view.on('did-navigate-in-page', navUrl => {
        if (navUrl && /^https?:/i.test(navUrl)) {
            settings.lastUrl = navUrl;
            settings.site = H.detectSite(navUrl);
            persist();
        }
        void pollPlayback();
    });
    view.on('media-started-playing', () => { void pollPlayback(); });
    view.on('media-paused', () => { void pollPlayback(); });
    startPolling();
    return view;
}

async function setMode(nextMode) {
    const mode = H.VALID_MODES.includes(nextMode) ? nextMode : 'pip';
    settings.mode = mode;
    if (mode !== 'hidden') settings.lastVisibleMode = mode;
    persist();
    const v = ensureView();
    v.setMode(mode, { pip: settings.pip, split: settings.split });
    await injectBridge();
    return broadcastState();
}

async function loadTarget(input) {
    const url = H.normalizeTargetUrl(input, settings.site, { extraHosts: extraAllowedHosts });
    if (!url) throw new Error('Only YouTube / YouTube Music URLs, video IDs, or search queries are supported.');
    settings.site = H.detectSite(url);
    settings.lastUrl = url;
    if (settings.mode === 'hidden') settings.mode = settings.lastVisibleMode || 'pip';
    persist();
    const isNew = !view;
    const v = ensureView(url);
    if (!isNew) await v.loadURL(url);
    v.setMode(settings.mode, { pip: settings.pip, split: settings.split });
    return broadcastState();
}

async function switchSite(nextSite) {
    const target = nextSite === 'music' ? 'music' : 'youtube';
    settings.site = target;
    const targetUrl = H.homeUrlFor(target);
    settings.lastUrl = targetUrl;
    if (settings.mode === 'hidden') settings.mode = settings.lastVisibleMode || 'pip';
    persist();
    const isNew = !view;
    const v = ensureView(targetUrl);
    if (!isNew) await v.loadURL(targetUrl);
    v.setMode(settings.mode, { pip: settings.pip, split: settings.split });
    return broadcastState();
}

async function runCmd(action, payload = {}) {
    if (!view) {
        if (action === 'togglePlay' || action === 'play') {
            await setMode(settings.lastVisibleMode || 'pip');
        } else {
            return publicState();
        }
    }
    await injectBridge();
    await view.executeJavaScript(`window.__ytStudio?.cmd?.(${JSON.stringify(String(action))}, ${JSON.stringify(payload || {})})`);
    await new Promise(r => setTimeout(r, 80));
    await pollPlayback();
    return broadcastState();
}

async function setPip(patch = {}) {
    const merged = H.mergeSettings({ ...settings, pip: { ...settings.pip, ...patch } });
    settings.pip = merged.pip;
    persist();
    if (view) view.setPipBounds(settings.pip);
    return broadcastState();
}

async function setSplit(patch = {}) {
    const merged = H.mergeSettings({ ...settings, split: { ...settings.split, ...patch } });
    settings.split = merged.split;
    persist();
    if (view) view.setSplit(settings.split);
    return broadcastState();
}

async function setBg(patch = {}) {
    const merged = H.mergeSettings({ ...settings, bg: { ...settings.bg, ...patch } });
    settings.bg = merged.bg;
    persist();
    if (view && settings.mode === 'background') {
        await view.executeJavaScript(`window.__ytStudio?.setBackgroundChrome?.(true, ${JSON.stringify(settings.bg.fit)});`).catch(() => {});
    }
    return broadcastState();
}

function setPill(patch = {}) {
    const merged = H.mergeSettings({ ...settings, pill: { ...settings.pill, ...patch } });
    settings.pill = merged.pill;
    persist();
    return broadcastState();
}

function registerHandlers(target) {
    target.handle('state', () => publicState());
    target.handle('setMode', (_first, maybeMode) => setMode(typeof _first === 'string' ? _first : maybeMode));
    target.handle('load', (_first, maybeInput) => loadTarget(typeof _first === 'string' ? _first : maybeInput));
    target.handle('switchSite', (_first, maybeSite) => switchSite(typeof _first === 'string' ? _first : maybeSite));
    target.handle('cmd', (a, b, c) => (typeof a === 'string' ? runCmd(a, b) : runCmd(b, c)));
    target.handle('setPip', (a, b) => setPip(a && typeof a === 'object' && !('url' in a && typeof a.run === 'function') ? a : b));
    target.handle('setSplit', (a, b) => setSplit(a && typeof a === 'object' && !('url' in a && typeof a.run === 'function') ? a : b));
    target.handle('setBg', (a, b) => setBg(a && typeof a === 'object' && !('url' in a && typeof a.run === 'function') ? a : b));
    target.handle('setPill', (a, b) => setPill(a && typeof a === 'object' && !('url' in a && typeof a.run === 'function') ? a : b));
    target.handle('openPanel', () => { api.sidepanel.open(); return true; });
    target.handle('nav', (a, b) => {
        const dir = typeof a === 'string' ? a : b;
        if (!view) return false;
        if (dir === 'back') view.goBack();
        else if (dir === 'forward') view.goForward();
        else if (dir === 'reload') view.reload();
        return true;
    });
}

exports.activate = function activate(addonApi) {
    api = addonApi;
    settings = H.mergeSettings(api.storage.get('settings', null));
    // Optional local host allowlist for deterministic offline tests only.
    const testHosts = api.storage.get('testAllowedHosts', null);
    extraAllowedHosts = Array.isArray(testHosts) ? testHosts.map(String) : [];

    bridgeCode = fs.readFileSync(path.join(api.dir, 'yt-bridge.js'), 'utf8');
    const pageCss = fs.readFileSync(path.join(api.dir, 'page.css'), 'utf8');
    const pageJs = fs.readFileSync(path.join(api.dir, 'page.js'), 'utf8');

    api.pages.addStyle(pageCss);
    api.pages.addScript(pageJs);

    registerHandlers(api.pages);
    registerHandlers(api.sidepanel);
    api.sidepanel.onOpen(() => {
        api.sidepanel.send({ type: 'state', state: publicState() });
    });

    barBtn = api.bar.button({
        id: 'yt-studio',
        icon: settings.site === 'music' ? 'music' : 'youtube',
        title: 'YouTube Studio — click to toggle player',
        active: false,
        playing: false,
        click: () => {
            if (!view || settings.mode === 'hidden') {
                return setMode(settings.lastVisibleMode || 'pip');
            }
            return setMode('hidden');
        },
    });

    api.menu.add({
        label: 'YouTube Studio: Open panel',
        click: () => api.sidepanel.open(),
    });
    api.menu.add({
        label: 'YouTube Studio: Toggle mini-player',
        click: () => setMode(settings.mode === 'pip' ? 'hidden' : 'pip'),
    });
    api.menu.add({
        label: 'YouTube Studio: Toggle video background',
        click: () => setMode(settings.mode === 'background' ? 'hidden' : 'background'),
    });

    // If a visible mode was active before restart, stay hidden until clicked
    // (Batch 2 adds explicit Continue Watching auto-resume toggle).
    settings.mode = 'hidden';
    updateBarButton();
};

exports.deactivate = function deactivate() {
    clearInterval(pollTimer);
    pollTimer = null;
    if (view) {
        try { view.destroy(); } catch { /* ignore */ }
        view = null;
    }
    try { api?.pages?.run('window.__stYtStudioPage?.destroy?.();'); } catch { /* ignore */ }
    barBtn = null;
    api = null;
};
