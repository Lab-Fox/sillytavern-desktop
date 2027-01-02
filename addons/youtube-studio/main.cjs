'use strict';

const fs = require('fs');
const path = require('path');
const H = require('./helpers.cjs');
const L = require('./library.cjs');

let api = null;
let view = null;
let barBtn = null;
let pollTimer = null;
let settings = H.defaultSettings();
let favorites = [];
let pins = L.defaultPins();
let resume = L.defaultResume();
let stContext = { avatar: '', charName: '', chatId: '' };
let pinSuggestion = null;
let dismissedPinKeys = new Set();
let autoAppliedPinKey = '';
let resumeDismissed = false;
let autoResumeAttempted = false;
let pendingResumeSeek = null;
let preBgAudio = null;
let minimizeSaved = null;
let lastResumeSaveAt = 0;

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

function persistSettings() {
    try { api?.storage?.set('settings', settings); } catch { /* ignore */ }
}
function persistFavorites() {
    try { api?.storage?.set('favorites', favorites); } catch { /* ignore */ }
}
function persistPins() {
    try { api?.storage?.set('pins', pins); } catch { /* ignore */ }
}
function persistResume() {
    try { api?.storage?.set('resume', resume); } catch { /* ignore */ }
}

function sameMediaUrl(a, b) {
    if (!a || !b) return false;
    const idA = H.extractVideoId(a), idB = H.extractVideoId(b);
    if (idA && idB) return idA === idB && H.detectSite(a) === H.detectSite(b);
    return a === b;
}

function activeResumeOffer() {
    if (view || resumeDismissed || !resume.enabled || !resume.url) return null;
    return {
        title: resume.title || (resume.videoId ? `Video ${resume.videoId}` : resume.url),
        url: resume.url,
        site: resume.site,
        currentTime: resume.currentTime || 0,
        mode: resume.mode || 'pip',
    };
}

function publicState() {
    const vs = view ? view.getState() : null;
    const curPin = L.resolvePin(pins, stContext);
    return {
        loaded: Boolean(view),
        site: settings.site,
        mode: vs ? vs.mode : settings.mode,
        lastVisibleMode: settings.lastVisibleMode,
        url: vs?.url || settings.lastUrl || '',
        pip: { ...settings.pip },
        split: { ...settings.split },
        bg: { ...settings.bg },
        minimizeAction: settings.minimizeAction,
        pinBehavior: settings.pinBehavior,
        pill: { ...settings.pill },
        playback: { ...playback },
        favorites: favorites.slice(),
        pins: L.listPins(pins),
        context: { ...stContext },
        activePin: curPin ? { scope: curPin.scope, key: curPin.key, ...curPin.pin } : null,
        pinSuggestion: pinSuggestion ? { ...pinSuggestion } : null,
        resume: { ...resume },
        resumeOffer: activeResumeOffer(),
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

async function applyBackgroundAudio(entering) {
    if (!view) return;
    if (entering) {
        if (!preBgAudio) {
            preBgAudio = { volume: playback.volume, muted: playback.muted };
        }
        if (settings.bg.autoMute) {
            await view.executeJavaScript(`(() => { const v = document.querySelector('video'); if (v) v.muted = true; })()`).catch(() => {});
        } else if (settings.bg.ambientVolume !== null) {
            const vol = H.clampNumber(settings.bg.ambientVolume, 0, 1, 0.25);
            await view.executeJavaScript(`window.__ytStudio?.cmd?.('setVolume', { volume: ${vol} })`).catch(() => {});
        }
    } else if (preBgAudio) {
        const prev = preBgAudio;
        preBgAudio = null;
        if (settings.bg.autoMute || settings.bg.ambientVolume !== null) {
            await view.executeJavaScript(`(() => { const v = document.querySelector('video'); if (!v) return; v.volume = ${H.clampNumber(prev.volume, 0, 1, 1)}; v.muted = ${Boolean(prev.muted)}; })()`).catch(() => {});
        }
    }
}

function updateResumeSnapshot(force = false) {
    if (!resume.enabled || !view) return;
    const url = playback.url || settings.lastUrl;
    if (!url || !/^https?:\/\//i.test(url)) return;
    const now = Date.now();
    if (!force && now - lastResumeSaveAt < 5000) return;
    lastResumeSaveAt = now;
    resume = L.normalizeResume({
        ...resume,
        url,
        site: H.detectSite(url),
        videoId: playback.videoId || H.extractVideoId(url),
        title: playback.title || resume.title,
        currentTime: Math.floor(Number(playback.currentTime) || 0),
        mode: settings.mode,
        updatedAt: now,
    });
    persistResume();
}

async function pollPlayback() {
    if (!view) return;
    try {
        const res = await view.executeJavaScript('window.__ytStudio ? window.__ytStudio.readState() : null');
        if (!res) {
            await injectBridge();
            return;
        }
        if (pendingResumeSeek !== null && res.hasVideo && (res.duration > 0 || pendingResumeSeek > 0)) {
            const sec = pendingResumeSeek;
            pendingResumeSeek = null;
            await view.executeJavaScript(`window.__ytStudio?.cmd?.('seek', { seconds: ${sec} })`).catch(() => {});
            res.currentTime = sec;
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
        updateResumeSnapshot(false);
        if (changed) broadcastState();
    } catch { /* view busy or navigating */ }
}

function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => { void pollPlayback(); }, 900);
}

async function handleMinimize(minimized) {
    if (!view || settings.minimizeAction === 'keep') return;
    if (minimized) {
        if (settings.minimizeAction === 'audio' && settings.mode !== 'hidden') {
            minimizeSaved = { action: 'audio', mode: settings.mode };
            view.setMode('hidden');
        } else if (settings.minimizeAction === 'pause' && playback.playing) {
            minimizeSaved = { action: 'pause', wasPlaying: true };
            await view.executeJavaScript(`window.__ytStudio?.cmd?.('pause')`).catch(() => {});
            await pollPlayback();
        }
    } else if (minimizeSaved) {
        const saved = minimizeSaved;
        minimizeSaved = null;
        if (saved.action === 'audio' && saved.mode) {
            view.setMode(saved.mode, { pip: settings.pip, split: settings.split });
        } else if (saved.action === 'pause' && saved.wasPlaying) {
            await view.executeJavaScript(`window.__ytStudio?.cmd?.('play')`).catch(() => {});
            await pollPlayback();
        }
    }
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
            persistSettings();
            updateResumeSnapshot(true);
        }
        void injectBridge();
    });
    view.on('did-navigate-in-page', navUrl => {
        if (navUrl && /^https?:/i.test(navUrl)) {
            settings.lastUrl = navUrl;
            settings.site = H.detectSite(navUrl);
            persistSettings();
            updateResumeSnapshot(true);
        }
        void pollPlayback();
    });
    view.on('media-started-playing', () => { void pollPlayback(); });
    view.on('media-paused', () => { void pollPlayback(); });
    view.on('window-minimize', min => { void handleMinimize(min); });
    startPolling();
    return view;
}

async function setMode(nextMode) {
    const mode = H.VALID_MODES.includes(nextMode) ? nextMode : 'pip';
    const prevMode = settings.mode;
    settings.mode = mode;
    if (mode !== 'hidden') settings.lastVisibleMode = mode;
    persistSettings();
    const v = ensureView();
    v.setMode(mode, { pip: settings.pip, split: settings.split });
    await injectBridge();
    if (mode === 'background' && prevMode !== 'background') {
        await applyBackgroundAudio(true);
    } else if (prevMode === 'background' && mode !== 'background') {
        await applyBackgroundAudio(false);
    }
    updateResumeSnapshot(true);
    return broadcastState();
}

async function loadTarget(input, { modeOverride = null, seekSeconds = null } = {}) {
    const url = H.normalizeTargetUrl(input, settings.site, { extraHosts: extraAllowedHosts });
    if (!url) throw new Error('Only YouTube / YouTube Music URLs, video IDs, or search queries are supported.');
    const prevMode = settings.mode;
    settings.site = H.detectSite(url);
    settings.lastUrl = url;
    if (modeOverride && H.VALID_MODES.includes(modeOverride)) {
        settings.mode = modeOverride;
        if (modeOverride !== 'hidden') settings.lastVisibleMode = modeOverride;
    } else if (settings.mode === 'hidden') {
        settings.mode = settings.lastVisibleMode || 'pip';
    }
    persistSettings();
    if (Number.isFinite(Number(seekSeconds)) && Number(seekSeconds) > 0) {
        pendingResumeSeek = Math.floor(Number(seekSeconds));
    }
    const isNew = !view;
    const v = ensureView(url);
    if (!isNew) await v.loadURL(url);
    v.setMode(settings.mode, { pip: settings.pip, split: settings.split });
    await injectBridge();
    if (settings.mode === 'background' && prevMode !== 'background') await applyBackgroundAudio(true);
    else if (prevMode === 'background' && settings.mode !== 'background') await applyBackgroundAudio(false);
    updateResumeSnapshot(true);
    return broadcastState();
}

async function switchSite(nextSite) {
    const target = nextSite === 'music' ? 'music' : 'youtube';
    settings.site = target;
    const targetUrl = H.homeUrlFor(target);
    settings.lastUrl = targetUrl;
    if (settings.mode === 'hidden') settings.mode = settings.lastVisibleMode || 'pip';
    persistSettings();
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
    persistSettings();
    if (view) view.setPipBounds(settings.pip);
    return broadcastState();
}

async function setSplit(patch = {}) {
    const merged = H.mergeSettings({ ...settings, split: { ...settings.split, ...patch } });
    settings.split = merged.split;
    persistSettings();
    if (view) view.setSplit(settings.split);
    return broadcastState();
}

async function setBg(patch = {}) {
    const merged = H.mergeSettings({ ...settings, bg: { ...settings.bg, ...patch } });
    settings.bg = merged.bg;
    persistSettings();
    if (view && settings.mode === 'background') {
        await view.executeJavaScript(`window.__ytStudio?.setBackgroundChrome?.(true, ${JSON.stringify(settings.bg.fit)});`).catch(() => {});
        if ('autoMute' in patch || 'ambientVolume' in patch) {
            await applyBackgroundAudio(true);
        }
    }
    return broadcastState();
}

function setPill(patch = {}) {
    const merged = H.mergeSettings({ ...settings, pill: { ...settings.pill, ...patch } });
    settings.pill = merged.pill;
    persistSettings();
    return broadcastState();
}

function setMinimizeAction(action) {
    const merged = H.mergeSettings({ ...settings, minimizeAction: action });
    settings.minimizeAction = merged.minimizeAction;
    persistSettings();
    return broadcastState();
}

// ---------- Favorites ----------

function favSaveCurrent(opts = {}) {
    const url = playback.url || settings.lastUrl;
    if (!url) throw new Error('Open a video or playlist first before saving.');
    const res = L.upsertFavorite(favorites, {
        title: opts.title || playback.title || url,
        url,
        site: settings.site,
        videoId: playback.videoId,
        thumbnail: playback.thumbnail,
        tag: opts.tag || (settings.site === 'music' ? 'music' : 'ambience'),
        preferredMode: opts.preferredMode || (settings.mode !== 'hidden' ? settings.mode : settings.lastVisibleMode),
    }, { extraHosts: extraAllowedHosts });
    if (!res.ok) throw new Error(res.error);
    favorites = res.list;
    persistFavorites();
    return broadcastState();
}

function favAdd(raw = {}) {
    const res = L.upsertFavorite(favorites, raw, { extraHosts: extraAllowedHosts });
    if (!res.ok) throw new Error(res.error);
    favorites = res.list;
    persistFavorites();
    return broadcastState();
}

function favRemove(id) {
    const res = L.removeFavorite(favorites, id);
    if (res.removed) {
        favorites = res.list;
        persistFavorites();
    }
    return broadcastState();
}

async function favPlay(id) {
    const item = favorites.find(x => x.id === String(id || ''));
    if (!item) throw new Error('Favorite item not found.');
    pinSuggestion = null;
    return loadTarget(item.url, { modeOverride: item.preferredMode || settings.lastVisibleMode || 'pip' });
}

// ---------- Per-character / per-chat pins ----------

async function handleContextChanged(ctx = {}) {
    const avatar = String(ctx?.avatar || '').trim();
    const charName = String(ctx?.charName || '').trim();
    const chatId = String(ctx?.chatId || '').trim().replace(/\.jsonl$/i, '');
    const changed = avatar !== stContext.avatar || chatId !== stContext.chatId || charName !== stContext.charName;
    stContext = { avatar, charName, chatId };

    if (!autoResumeAttempted && resume.enabled && resume.autoStart && resume.url && !view) {
        autoResumeAttempted = true;
        await loadTarget(resume.url, { modeOverride: resume.mode || 'pip', seekSeconds: resume.currentTime });
        return publicState();
    }

    const match = L.resolvePin(pins, stContext);
    const curUrl = view ? (playback.url || settings.lastUrl) : '';
    const matchTag = match ? `${match.scope}:${match.key}:${match.pin.url}` : '';

    if (!match || settings.pinBehavior === 'off') {
        pinSuggestion = null;
    } else if (sameMediaUrl(curUrl, match.pin.url)) {
        pinSuggestion = null;
    } else if (settings.pinBehavior === 'auto') {
        pinSuggestion = null;
        if (autoAppliedPinKey !== matchTag) {
            autoAppliedPinKey = matchTag;
            await loadTarget(match.pin.url, { modeOverride: match.pin.mode || 'background' });
            return publicState();
        }
    } else if (settings.pinBehavior === 'suggest') {
        pinSuggestion = dismissedPinKeys.has(matchTag) ? null : {
            scope: match.scope,
            key: match.key,
            tag: matchTag,
            targetName: match.scope === 'chat' ? (chatId || charName || avatar) : (charName || avatar),
            ...match.pin,
        };
    }

    if (changed || pinSuggestion) return broadcastState();
    return publicState();
}

function pinCurrent(opts = {}) {
    const url = opts.url || playback.url || settings.lastUrl;
    if (!url) throw new Error('Open a video or playlist first before pinning.');
    const scope = opts.scope === 'chat' ? 'chat' : 'character';
    const avatar = String(opts.avatar || stContext.avatar || '').trim();
    const chatId = String(opts.chatId || stContext.chatId || '').trim();
    const label = opts.label || (scope === 'chat' ? `${stContext.charName || avatar} / ${chatId}` : (stContext.charName || avatar));
    const res = L.setPin(pins, {
        scope,
        avatar,
        chatId,
        label,
        title: opts.title || playback.title || url,
        url,
        site: settings.site,
        videoId: playback.videoId,
        thumbnail: playback.thumbnail,
        mode: opts.mode || (settings.mode !== 'hidden' ? settings.mode : 'background'),
    }, { extraHosts: extraAllowedHosts });
    if (!res.ok) throw new Error(res.error);
    pins = res.pins;
    pinSuggestion = null;
    persistPins();
    return broadcastState();
}

function pinRemove(spec = {}) {
    const res = L.removePin(pins, spec);
    if (res.removed) {
        pins = res.pins;
        if (pinSuggestion && pinSuggestion.scope === spec.scope && pinSuggestion.key === spec.key) {
            pinSuggestion = null;
        }
        persistPins();
    }
    return broadcastState();
}

async function pinApply(spec = null) {
    const target = spec && spec.url ? spec : pinSuggestion;
    if (!target || !target.url) return publicState();
    pinSuggestion = null;
    return loadTarget(target.url, { modeOverride: target.mode || 'background' });
}

function pinDismiss() {
    if (pinSuggestion?.tag) dismissedPinKeys.add(pinSuggestion.tag);
    pinSuggestion = null;
    return broadcastState();
}

async function setPinBehavior(behavior) {
    const merged = H.mergeSettings({ ...settings, pinBehavior: behavior });
    settings.pinBehavior = merged.pinBehavior;
    dismissedPinKeys.clear();
    autoAppliedPinKey = '';
    persistSettings();
    return handleContextChanged(stContext);
}

// ---------- Continue Watching resume ----------

function setResume(patch = {}) {
    resume = L.normalizeResume({ ...resume, ...patch });
    if (!resume.enabled) resumeDismissed = true;
    persistResume();
    return broadcastState();
}

async function resumeNow() {
    if (!resume.url) return publicState();
    resumeDismissed = true;
    return loadTarget(resume.url, { modeOverride: resume.mode || 'pip', seekSeconds: resume.currentTime });
}

function resumeDismiss() {
    resumeDismissed = true;
    return broadcastState();
}

// Helper to handle both api.pages.handle(page, ...args) and api.sidepanel.handle(...args)
function arg0(a, b) {
    const isPage = a && typeof a === 'object' && typeof a.run === 'function' && 'url' in a;
    return isPage ? b : a;
}
function arg1(a, b, c) {
    const isPage = a && typeof a === 'object' && typeof a.run === 'function' && 'url' in a;
    return isPage ? c : b;
}

function registerHandlers(target) {
    target.handle('state', () => publicState());
    target.handle('setMode', (a, b) => setMode(arg0(a, b)));
    target.handle('load', (a, b, c) => loadTarget(arg0(a, b), arg1(a, b, c) || {}));
    target.handle('switchSite', (a, b) => switchSite(arg0(a, b)));
    target.handle('cmd', (a, b, c) => runCmd(arg0(a, b), arg1(a, b, c)));
    target.handle('setPip', (a, b) => setPip(arg0(a, b)));
    target.handle('setSplit', (a, b) => setSplit(arg0(a, b)));
    target.handle('setBg', (a, b) => setBg(arg0(a, b)));
    target.handle('setPill', (a, b) => setPill(arg0(a, b)));
    target.handle('setMinimizeAction', (a, b) => setMinimizeAction(arg0(a, b)));
    target.handle('favSaveCurrent', (a, b) => favSaveCurrent(arg0(a, b) || {}));
    target.handle('favAdd', (a, b) => favAdd(arg0(a, b) || {}));
    target.handle('favRemove', (a, b) => favRemove(arg0(a, b)));
    target.handle('favPlay', (a, b) => favPlay(arg0(a, b)));
    target.handle('contextChanged', (a, b) => handleContextChanged(arg0(a, b) || {}));
    target.handle('pinCurrent', (a, b) => pinCurrent(arg0(a, b) || {}));
    target.handle('pinRemove', (a, b) => pinRemove(arg0(a, b) || {}));
    target.handle('pinApply', (a, b) => pinApply(arg0(a, b) || null));
    target.handle('pinDismiss', () => pinDismiss());
    target.handle('setPinBehavior', (a, b) => setPinBehavior(arg0(a, b)));
    target.handle('setResume', (a, b) => setResume(arg0(a, b) || {}));
    target.handle('resumeNow', () => resumeNow());
    target.handle('resumeDismiss', () => resumeDismiss());
    target.handle('openPanel', () => { api.sidepanel.open(); return true; });
    target.handle('nav', (a, b) => {
        const dir = arg0(a, b);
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
    const testHosts = api.storage.get('testAllowedHosts', null);
    extraAllowedHosts = Array.isArray(testHosts) ? testHosts.map(String) : [];
    favorites = L.normalizeFavoritesList(api.storage.get('favorites', []), { extraHosts: extraAllowedHosts });
    pins = L.normalizePins(api.storage.get('pins', null), { extraHosts: extraAllowedHosts });
    resume = L.normalizeResume(api.storage.get('resume', null));

    stContext = { avatar: '', charName: '', chatId: '' };
    pinSuggestion = null;
    dismissedPinKeys = new Set();
    autoAppliedPinKey = '';
    resumeDismissed = false;
    autoResumeAttempted = false;
    pendingResumeSeek = null;
    preBgAudio = null;
    minimizeSaved = null;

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

    api.menu.add({ label: 'YouTube Studio: Open panel', click: () => api.sidepanel.open() });
    api.menu.add({ label: 'YouTube Studio: Toggle mini-player', click: () => setMode(settings.mode === 'pip' ? 'hidden' : 'pip') });
    api.menu.add({ label: 'YouTube Studio: Toggle video background', click: () => setMode(settings.mode === 'background' ? 'hidden' : 'background') });

    settings.mode = 'hidden';
    updateBarButton();
};

exports.deactivate = function deactivate() {
    updateResumeSnapshot(true);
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
