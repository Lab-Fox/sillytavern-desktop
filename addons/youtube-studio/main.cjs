'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { dialog, globalShortcut } = require('electron');
const H = require('./helpers.cjs');
const L = require('./library.cjs');
const P = require('./powerpack.cjs');
const A = require('./audio-lyrics.cjs');
const U = require('./userscripts.cjs');

let api = null;
let view = null;
let reqFilterHandle = null;
let barBtn = null;
let pollTimer = null;
let settings = H.defaultSettings();
let power = P.defaultPowerPack();
let audio = A.defaultAudio();
let visual = A.defaultVisual();
let favorites = [];
let pins = L.defaultPins();
let resume = L.defaultResume();
let abLoops = {};
let bookmarks = {};
let userscripts = [];
let usStorage = {};
let usStatus = {}; // id -> { status: 'ran'|'idle'|'error', error: '' }
let chromeExtensionsList = [];
let gmToken = '';

// Batch 4 runtime: sleep timer, auto-duck, synced lyrics, media keys
let sleepEndsAt = 0;
let sleepTimer = null;
let ttsActive = false;
let currentLyrics = null;
let fetchedLyricsKey = '';
let mediaKeysRegistered = [];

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

// Power-pack runtime state
let blockedAds = 0;
let blockedHistory = 0;
let fetchedMetaVid = '';
let currentSegments = [];
let currentDislike = null;
let currentDeArrow = null;
let sbToast = null;
let dismissedSbUuids = new Set();
let testApiBases = {};

let playback = {
    title: '',
    originalTitle: '',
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

function persistSettings() { try { api?.storage?.set('settings', settings); } catch { /* ignore */ } }
function persistPower() { try { api?.storage?.set('power', power); } catch { /* ignore */ } }
function persistAudio() { try { api?.storage?.set('audio', audio); } catch { /* ignore */ } }
function persistVisual() { try { api?.storage?.set('visual', visual); } catch { /* ignore */ } }
function persistFavorites() { try { api?.storage?.set('favorites', favorites); } catch { /* ignore */ } }
function persistPins() { try { api?.storage?.set('pins', pins); } catch { /* ignore */ } }
function persistResume() { try { api?.storage?.set('resume', resume); } catch { /* ignore */ } }
function persistABLoops() { try { api?.storage?.set('abLoops', abLoops); } catch { /* ignore */ } }
function persistBookmarks() { try { api?.storage?.set('bookmarks', bookmarks); } catch { /* ignore */ } }
function persistUserscripts() { try { api?.storage?.set('userscripts', userscripts); } catch { /* ignore */ } }
function persistUsStorage() { try { api?.storage?.set('usStorage', usStorage); } catch { /* ignore */ } }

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

function currentVideoId() {
    return playback.videoId || H.extractVideoId(playback.url || settings.lastUrl || '');
}

function currentABLoop() {
    const vid = currentVideoId();
    return vid && abLoops[vid] ? abLoops[vid] : null;
}

function currentBookmarks() {
    const vid = currentVideoId();
    return vid && Array.isArray(bookmarks[vid]) ? bookmarks[vid] : [];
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
        power: { ...power, declutter: { ...power.declutter }, sbCategories: [...power.sbCategories] },
        audio: { ...audio, eqBands: [...audio.eqBands] },
        visual: { ...visual },
        sleepRemainingSec: sleepEndsAt > Date.now() ? Math.ceil((sleepEndsAt - Date.now()) / 1000) : 0,
        ttsDucked: Boolean(ttsActive && audio.autoDuck),
        lyrics: currentLyrics ? {
            ...currentLyrics,
            activeIndex: A.activeLyricIndex(currentLyrics.lines, playback.currentTime),
        } : null,
        stats: { blockedAds, blockedHistory },
        segments: currentSegments.slice(),
        dislike: currentDislike ? { ...currentDislike, formatted: P.formatCompactCount(currentDislike.dislikes) } : null,
        deArrow: currentDeArrow ? { ...currentDeArrow } : null,
        sbToast: sbToast ? { ...sbToast } : null,
        abLoop: currentABLoop(),
        bookmarks: currentBookmarks(),
        chromeExtensions: chromeExtensionsList.slice(),
        userscripts: userscripts.map(s => ({
            id: s.id,
            enabled: s.enabled,
            meta: s.meta,
            sourceUrl: s.sourceUrl,
            code: s.code,
            status: usStatus[s.id]?.status || 'idle',
            error: usStatus[s.id]?.error || '',
        })),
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
    try { api?.pages?.run(`window.__stYtStudioPage?.render?.(${JSON.stringify(s)});`); } catch { /* ignore */ }
    return s;
}

async function syncBridgeConfig() {
    if (!view) return;
    const payload = {
        power,
        audio,
        segments: currentSegments,
        abLoop: currentABLoop(),
        deArrowTitle: (power.deArrow && currentDeArrow?.title) ? currentDeArrow.title : '',
    };
    await view.executeJavaScript(`window.__ytStudio?.configure?.(${JSON.stringify(payload)});`).catch(() => {});
    await applyEffectiveGain();
}

async function applyEffectiveGain() {
    if (!view) return;
    let factor = 1;
    if (ttsActive && audio.autoDuck) factor = Math.min(factor, audio.duckLevel);
    if (sleepEndsAt > 0) factor = Math.min(factor, A.sleepFadeFactor(sleepEndsAt - Date.now()));
    await view.executeJavaScript(`window.__ytStudio?.setGainFactor?.(${factor});`).catch(() => {});
}

async function refreshLyrics(force = false) {
    if (!visual.lyricsEnabled) {
        currentLyrics = null;
        return broadcastState();
    }
    const rawTitle = playback.originalTitle || playback.title || '';
    const rawAuthor = playback.author || '';
    const key = `${currentVideoId()}|${rawTitle}|${rawAuthor}`;
    if (!rawTitle || (!force && key === fetchedLyricsKey)) return publicState();
    fetchedLyricsKey = key;

    if (playback.domLyrics && playback.domLyrics.length > 20) {
        currentLyrics = {
            source: 'ytmusic',
            trackName: rawTitle,
            artistName: rawAuthor,
            synced: false,
            lines: playback.domLyrics.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(text => ({ time: -1, text })),
        };
        return broadcastState();
    }

    const lrcBase = testApiBases.lrclib || 'https://lrclib.net';
    const found = await A.fetchSyncedLyrics(rawTitle, rawAuthor, playback.duration, { apiBase: lrcBase });
    if (fetchedLyricsKey !== key) return publicState();
    currentLyrics = found;
    return broadcastState();
}

function unregisterMediaKeys() {
    for (const acc of mediaKeysRegistered) {
        try { globalShortcut.unregister(acc); } catch { /* ignore */ }
    }
    mediaKeysRegistered = [];
}

function syncMediaKeys() {
    unregisterMediaKeys();
    if (!visual.mediaKeysEnabled) return;
    const bindings = [
        ['MediaPlayPause', () => { void runCmd('togglePlay'); }],
        ['MediaNextTrack', () => { void runCmd('next'); }],
        ['MediaPreviousTrack', () => { void runCmd('prev'); }],
    ];
    for (const [acc, fn] of bindings) {
        try {
            if (globalShortcut.register(acc, fn)) mediaKeysRegistered.push(acc);
        } catch { /* ignore if OS/other app owns it */ }
    }
}

function sleepCancel() {
    clearInterval(sleepTimer);
    sleepTimer = null;
    sleepEndsAt = 0;
    void applyEffectiveGain();
    return broadcastState();
}

function sleepStart(minutes) {
    const mins = H.clampNumber(minutes, 0.05, 480, 30);
    clearInterval(sleepTimer);
    sleepEndsAt = Date.now() + Math.round(mins * 60 * 1000);
    sleepTimer = setInterval(async () => {
        const rem = sleepEndsAt - Date.now();
        if (rem <= 0) {
            clearInterval(sleepTimer);
            sleepTimer = null;
            sleepEndsAt = 0;
            if (view) {
                await view.executeJavaScript(`window.__ytStudio?.cmd?.('pause')`).catch(() => {});
                await applyEffectiveGain();
                await pollPlayback();
            }
            broadcastState();
            return;
        }
        await applyEffectiveGain();
        broadcastState();
    }, 1000);
    return broadcastState();
}

async function setAudio(patch = {}) {
    audio = A.mergeAudio({ ...audio, ...patch });
    persistAudio();
    await syncBridgeConfig();
    return broadcastState();
}

async function setVisual(patch = {}) {
    const prevLyrics = visual.lyricsEnabled;
    visual = A.mergeVisual({ ...visual, ...patch });
    persistVisual();
    syncMediaKeys();
    if (visual.lyricsEnabled && !prevLyrics) void refreshLyrics(true);
    if (!visual.lyricsEnabled) currentLyrics = null;
    return broadcastState();
}

async function setTtsSpeaking(speaking) {
    const next = Boolean(speaking);
    if (next === ttsActive) return publicState();
    ttsActive = next;
    await applyEffectiveGain();
    return broadcastState();
}

async function refreshChromeExtensions() {
    try {
        const list = await api?.chromeExtensions?.list?.();
        chromeExtensionsList = Array.isArray(list) ? list.map(e => ({
            id: String(e?.id || ''),
            name: String(e?.name || e?.id || ''),
            version: String(e?.version || ''),
            enabled: e?.enabled !== false,
            missing: Array.isArray(e?.missing) ? e.missing.map(String) : [],
        })) : [];
    } catch {
        chromeExtensionsList = [];
    }
    return chromeExtensionsList;
}

function isMediaUrl(rawUrl) {
    try {
        const u = new URL(String(rawUrl || ''));
        if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
        const h = u.hostname.toLowerCase();
        if (h === 'youtube.com' || h.endsWith('.youtube.com') || h === 'youtu.be' || h.endsWith('.youtu.be')) {
            return h !== 'accounts.youtube.com' && h !== 'consent.youtube.com';
        }
        return extraAllowedHosts.some(r => {
            const k = String(r || '').toLowerCase();
            return k && (h === k || h.endsWith(`.${k}`));
        });
    } catch {
        return false;
    }
}

async function cleanupUserscriptDom(scriptId) {
    if (!view || !scriptId) return;
    const sid = JSON.stringify(String(scriptId));
    await view.executeJavaScript(`(() => {
        const id = ${sid};
        for (const el of document.querySelectorAll('style[data-yt-studio-us]')) {
            if (el.dataset.ytStudioUs === id) el.remove();
        }
        if (window.__ytStudioRanScripts) {
            for (const k of Object.keys(window.__ytStudioRanScripts)) {
                if (k.startsWith(id + '@')) delete window.__ytStudioRanScripts[k];
            }
        }
    })();`).catch(() => {});
}

async function injectUserscripts(stage = 'document-idle') {
    if (!view || !userscripts.length) return;
    const curUrl = view.url();
    if (!curUrl || !/^https?:\/\//i.test(curUrl)) return;
    let changed = false;
    for (const s of userscripts) {
        if (!s.enabled) {
            if (usStatus[s.id]?.status !== 'disabled') { usStatus[s.id] = { status: 'disabled', error: '' }; changed = true; }
            continue;
        }
        if (!U.matchesUrl(s, curUrl)) {
            if (!usStatus[s.id] || usStatus[s.id].status !== 'idle') { usStatus[s.id] = { status: 'idle', error: '' }; changed = true; }
            continue;
        }
        const want = s.meta?.runAt || 'document-idle';
        if (stage === 'dom-ready' && want === 'document-idle') continue;
        try {
            const runner = U.buildRunnerCode(s, usStorage[s.id] || {}, gmToken);
            const out = await view.executeJavaScript(runner);
            if (typeof out === 'string' && out.startsWith('error:')) {
                usStatus[s.id] = { status: 'error', error: out.slice(6) };
            } else {
                usStatus[s.id] = { status: 'ran', error: '' };
            }
            changed = true;
        } catch (err) {
            usStatus[s.id] = { status: 'error', error: String(err?.message || err) };
            changed = true;
        }
    }
    if (changed) broadcastState();
}

const MAX_GM_XHR_BYTES = 5 * 1024 * 1024; // 5 MiB

async function handleGmXhr(scriptId, details = {}) {
    const sc = userscripts.find(x => x.id === String(scriptId || '') && x.enabled);
    const grants = Array.isArray(sc?.meta?.grant) ? sc.meta.grant : [];
    if (!sc || (!grants.includes('GM_xmlhttpRequest') && !grants.includes('GM.xmlHttpRequest'))) {
        return { ok: false, status: 0, error: 'Script does not declare @grant GM_xmlhttpRequest.' };
    }
    let u;
    try { u = new URL(String(details.url || '')); } catch { return { ok: false, status: 0, error: 'Invalid URL' }; }
    const allowLocal = extraAllowedHosts.includes('127.0.0.1') || extraAllowedHosts.includes('localhost');
    const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    if (u.protocol !== 'https:' && !(allowLocal && isLocal && u.protocol === 'http:')) {
        return { ok: false, status: 0, error: 'GM_xmlhttpRequest only allows https:// URLs.' };
    }
    const method = String(details.method || 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
        return { ok: false, status: 0, error: `Unsupported HTTP method: ${method}` };
    }
    const ctl = new AbortController();
    const ms = Math.max(1000, Math.min(30000, Number(details.timeout) || 15000));
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
        const res = await fetch(u.href, {
            method,
            headers: (details.headers && typeof details.headers === 'object') ? details.headers : {},
            body: ['GET', 'HEAD'].includes(method) ? undefined : (details.data ?? undefined),
            signal: ctl.signal,
        });
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_GM_XHR_BYTES) {
            return { ok: false, status: res.status, error: 'GM_xmlhttpRequest response exceeded 5 MB limit.' };
        }
        const responseText = buf.toString('utf8');
        const hdrs = [];
        res.headers.forEach((v, k) => hdrs.push(`${k}: ${v}`));
        return {
            ok: true,
            status: res.status,
            statusText: res.statusText,
            responseText,
            response: responseText,
            responseHeaders: hdrs.join('\r\n'),
            finalUrl: res.url,
        };
    } catch (err) {
        return { ok: false, status: 0, error: String(err?.message || err) };
    } finally {
        clearTimeout(timer);
    }
}

async function injectBridge() {
    if (!view) return;
    try {
        await view.executeJavaScript(bridgeCode);
        await view.executeJavaScript(`window.__ytStudio?.setBackgroundChrome?.(${settings.mode === 'background'}, ${JSON.stringify(settings.bg.fit)});`);
        await syncBridgeConfig();
    } catch { /* page mid-navigation */ }
}

async function refreshVideoExtras(vid) {
    if (!vid || vid === fetchedMetaVid) return;
    fetchedMetaVid = vid;
    currentSegments = [];
    currentDislike = null;
    currentDeArrow = null;
    sbToast = null;
    dismissedSbUuids.clear();
    // Clear previous video's SponsorBlock/DeArrow state in the bridge immediately
    await syncBridgeConfig();

    const sbBase = testApiBases.sponsorBlock || 'https://sponsor.ajay.app';
    const rydBase = testApiBases.returnDislike || 'https://returnyoutubedislikeapi.com';
    const daBase = testApiBases.deArrow || sbBase;

    const [segs, ryd, da] = await Promise.all([
        power.sponsorBlock ? P.fetchSponsorBlockSegments(vid, power.sbCategories, { apiBase: sbBase }) : Promise.resolve([]),
        power.returnDislike ? P.fetchReturnDislike(vid, { apiBase: rydBase }) : Promise.resolve(null),
        power.deArrow ? P.fetchDeArrowBranding(vid, { apiBase: daBase }) : Promise.resolve(null),
    ]);

    if (fetchedMetaVid !== vid) return; // video changed while fetching
    currentSegments = segs;
    currentDislike = ryd;
    currentDeArrow = da;
    await syncBridgeConfig();
    broadcastState();
}

async function applyBackgroundAudio(entering) {
    if (!view) return;
    if (entering) {
        if (!preBgAudio) preBgAudio = { volume: playback.volume, muted: playback.muted };
        if (settings.bg.autoMute) {
            await view.executeJavaScript(`window.__ytStudio?.cmd?.('setMuted', { muted: true, silentBg: true })`).catch(() => {});
        } else if (settings.bg.ambientVolume !== null) {
            const vol = H.clampNumber(settings.bg.ambientVolume, 0, 1, 0.25);
            await view.executeJavaScript(`window.__ytStudio?.cmd?.('setVolume', { volume: ${vol} })`).catch(() => {});
        }
    } else if (preBgAudio) {
        const prev = preBgAudio;
        preBgAudio = null;
        if (settings.bg.autoMute || settings.bg.ambientVolume !== null) {
            const vol = H.clampNumber(prev.volume, 0, 1, 1);
            await view.executeJavaScript(`window.__ytStudio?.cmd?.('setVolume', { volume: ${vol} }); window.__ytStudio?.cmd?.('setMuted', { muted: ${Boolean(prev.muted)}, silentBg: false });`).catch(() => {});
        }
    }
}

function updateResumeSnapshot(force = false) {
    if (!resume.enabled || !view) return;
    const url = playback.url || settings.lastUrl;
    if (!isMediaUrl(url)) return;
    const now = Date.now();
    if (!force && now - lastResumeSaveAt < 5000) return;
    lastResumeSaveAt = now;
    resume = L.normalizeResume({
        ...resume,
        url,
        site: H.detectSite(url),
        videoId: playback.videoId || H.extractVideoId(url),
        title: playback.originalTitle || playback.title || resume.title,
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
        const vid = res.videoId || H.extractVideoId(res.url || '');
        if (vid && vid !== fetchedMetaVid) {
            void refreshVideoExtras(vid);
        }
        if (res.title && visual.lyricsEnabled && `${vid}|${res.originalTitle || res.title}|${res.author || ''}` !== fetchedLyricsKey) {
            playback = { ...playback, ...res };
            void refreshLyrics(false);
        }
        if (res.lastSkipped && !dismissedSbUuids.has(res.lastSkipped.uuid)) {
            if (!sbToast || sbToast.uuid !== res.lastSkipped.uuid) {
                sbToast = res.lastSkipped;
            }
        }
        const changed = res.title !== playback.title
            || res.playing !== playback.playing
            || res.paused !== playback.paused
            || res.muted !== playback.muted
            || res.playbackRate !== playback.playbackRate
            || res.videoId !== playback.videoId
            || Math.abs((res.currentTime || 0) - (playback.currentTime || 0)) >= 0.8;
        playback = { ...playback, ...res };
        if (isMediaUrl(res.url)) {
            settings.lastUrl = res.url;
            settings.site = H.detectSite(res.url);
        }
        updateResumeSnapshot(false);
        if (changed || sbToast) broadcastState();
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
    const url = initialUrl || settings.lastUrl || P.startPageUrl(power.startPage, settings.site);
    const allowedHosts = [...H.ALLOWED_HOSTS, ...extraAllowedHosts];
    view = api.webview.create({
        partition: 'addon-youtube-studio',
        chromeExtensions: true,
        allowedHosts,
        pip: settings.pip,
        split: settings.split,
        url,
    });
    reqFilterHandle = view.addRequestFilter(details => {
        if (power.adBlock && P.shouldBlockAdRequest(details.url)) {
            blockedAds += 1;
            return { cancel: true };
        }
        if (power.ghostPlay && P.shouldBlockHistoryRequest(details.url)) {
            blockedHistory += 1;
            return { cancel: true };
        }
        return null;
    });
    view.handle('gm:setValue', (tok, scriptId, key, val) => {
        if (!gmToken || tok !== gmToken) throw new Error('Unauthorized userscript bridge call.');
        const sid = String(scriptId || '');
        if (!sid || !userscripts.some(x => x.id === sid && x.enabled)) return false;
        if (!usStorage[sid] || typeof usStorage[sid] !== 'object') usStorage[sid] = {};
        usStorage[sid][String(key)] = val;
        persistUsStorage();
        return true;
    });
    view.handle('gm:deleteValue', (tok, scriptId, key) => {
        if (!gmToken || tok !== gmToken) throw new Error('Unauthorized userscript bridge call.');
        const sid = String(scriptId || '');
        if (usStorage[sid] && typeof usStorage[sid] === 'object') {
            delete usStorage[sid][String(key)];
            persistUsStorage();
        }
        return true;
    });
    view.handle('gm:xhr', (tok, scriptId, details) => {
        if (!gmToken || tok !== gmToken) return { ok: false, status: 0, error: 'Unauthorized userscript bridge call.' };
        return handleGmXhr(scriptId, details);
    });

    view.on('dom-ready', () => { void injectBridge().then(() => injectUserscripts('dom-ready')); });
    view.on('did-finish-load', () => { void injectBridge().then(() => injectUserscripts('document-idle')).then(pollPlayback); });
    view.on('did-navigate', navUrl => {
        if (isMediaUrl(navUrl)) {
            settings.lastUrl = navUrl;
            settings.site = H.detectSite(navUrl);
            persistSettings();
            updateResumeSnapshot(true);
        }
        void injectBridge();
    });
    view.on('did-navigate-in-page', navUrl => {
        if (isMediaUrl(navUrl)) {
            settings.lastUrl = navUrl;
            settings.site = H.detectSite(navUrl);
            persistSettings();
            updateResumeSnapshot(true);
        }
        void injectUserscripts('document-idle');
        void pollPlayback();
    });
    view.on('window-detached', () => {
        settings.mode = 'hidden';
        persistSettings();
        if (view) void view.executeJavaScript(`window.__ytStudio?.cmd?.('pause')`).catch(() => {});
        broadcastState();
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
    if (mode === 'background' && prevMode !== 'background') await applyBackgroundAudio(true);
    else if (prevMode === 'background' && mode !== 'background') await applyBackgroundAudio(false);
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
    if (action === 'setSpeed' && payload?.speed) {
        power = P.mergePowerPack({ ...power, rememberSpeed: Number(payload.speed) });
        persistPower();
    }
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
        if ('autoMute' in patch || 'ambientVolume' in patch) await applyBackgroundAudio(true);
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

// ---------- Batch 3 Power Pack handlers ----------

async function setPower(patch = {}) {
    const nextDeclutter = patch.declutter ? { ...power.declutter, ...patch.declutter } : power.declutter;
    const prev = power;
    power = P.mergePowerPack({ ...power, ...patch, declutter: nextDeclutter });
    persistPower();
    const vid = currentVideoId();
    const needRefetch = vid && (
        prev.sponsorBlock !== power.sponsorBlock
        || JSON.stringify(prev.sbCategories) !== JSON.stringify(power.sbCategories)
        || prev.returnDislike !== power.returnDislike
        || prev.deArrow !== power.deArrow
    );
    if (needRefetch) {
        fetchedMetaVid = '';
        await refreshVideoExtras(vid);
    } else {
        await syncBridgeConfig();
    }
    if (view && 'rememberSpeed' in patch) {
        await view.executeJavaScript(`window.__ytStudio?.cmd?.('setSpeed', { speed: ${power.rememberSpeed} })`).catch(() => {});
    }
    return broadcastState();
}

async function sbUnskip(uuid) {
    const target = String(uuid || sbToast?.uuid || '');
    if (target) dismissedSbUuids.add(target);
    sbToast = null;
    if (view && target) {
        await view.executeJavaScript(`window.__ytStudio?.cmd?.('unskip', { uuid: ${JSON.stringify(target)} })`).catch(() => {});
        await pollPlayback();
    }
    return broadcastState();
}

function sbDismissToast() {
    if (sbToast?.uuid) dismissedSbUuids.add(sbToast.uuid);
    sbToast = null;
    return broadcastState();
}

async function abSetPoint(which, explicitTime = null) {
    const vid = currentVideoId();
    if (!vid) throw new Error('Play a video first to set an A-B loop.');
    const t = Number.isFinite(Number(explicitTime)) ? Number(explicitTime) : Number(playback.currentTime || 0);
    const prev = abLoops[vid] || { a: null, b: null };
    const next = P.normalizeABLoop(which === 'a' ? { a: t, b: prev.b } : { a: prev.a ?? 0, b: t });
    if (next) abLoops[vid] = next;
    else delete abLoops[vid];
    persistABLoops();
    await syncBridgeConfig();
    return broadcastState();
}

async function abClear() {
    const vid = currentVideoId();
    if (vid && abLoops[vid]) {
        delete abLoops[vid];
        persistABLoops();
        await syncBridgeConfig();
    }
    return broadcastState();
}

function bmAdd(raw = {}) {
    const vid = currentVideoId();
    const time = Number.isFinite(Number(raw?.time)) ? Number(raw.time) : Number(playback.currentTime || 0);
    const res = P.addBookmark(bookmarks, vid, { time, label: raw?.label || '' });
    if (!res.ok) throw new Error(res.error);
    bookmarks = res.map;
    persistBookmarks();
    return broadcastState();
}

function bmRemove(bookmarkId) {
    const vid = currentVideoId();
    const res = P.removeBookmark(bookmarks, vid, bookmarkId);
    if (res.removed) {
        bookmarks = res.map;
        persistBookmarks();
    }
    return broadcastState();
}

async function bmJump(time) {
    return runCmd('seek', { seconds: Number(time) || 0 });
}

async function openStartPage() {
    const url = P.startPageUrl(power.startPage, settings.site);
    return loadTarget(url);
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
    if (res.removed) { favorites = res.list; persistFavorites(); }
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
        scope, avatar, chatId, label,
        title: opts.title || playback.title || url,
        url, site: settings.site, videoId: playback.videoId, thumbnail: playback.thumbnail,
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
        if (pinSuggestion && pinSuggestion.scope === spec.scope && pinSuggestion.key === spec.key) pinSuggestion = null;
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
    target.handle('setPower', (a, b) => setPower(arg0(a, b) || {}));
    target.handle('sbUnskip', (a, b) => sbUnskip(arg0(a, b)));
    target.handle('sbDismissToast', () => sbDismissToast());
    target.handle('abSetA', (a, b) => abSetPoint('a', arg0(a, b)));
    target.handle('abSetB', (a, b) => abSetPoint('b', arg0(a, b)));
    target.handle('abClear', () => abClear());
    target.handle('bmAdd', (a, b) => bmAdd(arg0(a, b) || {}));
    target.handle('bmRemove', (a, b) => bmRemove(arg0(a, b)));
    target.handle('bmJump', (a, b) => bmJump(arg0(a, b)));
    target.handle('openStartPage', () => openStartPage());
    target.handle('setAudio', (a, b) => setAudio(arg0(a, b) || {}));
    target.handle('setVisual', (a, b) => setVisual(arg0(a, b) || {}));
    target.handle('sleepStart', (a, b) => sleepStart(arg0(a, b)));
    target.handle('sleepCancel', () => sleepCancel());
    target.handle('ttsSpeaking', (a, b) => setTtsSpeaking(arg0(a, b)));
    target.handle('lyricsRefresh', () => refreshLyrics(true));
    target.handle('openChromeStore', () => Boolean(api?.chromeExtensions?.openStore?.()));
    target.handle('refreshChromeExtensions', async () => {
        await refreshChromeExtensions();
        return broadcastState();
    });
    target.handle('usFetchPreview', async (a, b) => {
        const allowLocal = extraAllowedHosts.includes('127.0.0.1') || extraAllowedHosts.includes('localhost');
        return U.fetchScriptFromUrl(arg0(a, b), { allowLocal });
    });
    target.handle('usImportFile', async () => {
        const res = await dialog.showOpenDialog({
            title: 'Import Userscript (.user.js)',
            properties: ['openFile'],
            filters: [{ name: 'Userscripts', extensions: ['js'] }],
        });
        if (res.canceled || !res.filePaths?.[0]) return null;
        const code = fs.readFileSync(res.filePaths[0], 'utf8');
        return { code, meta: U.parseMetadata(code), sourceUrl: '' };
    });
    target.handle('usSave', async (a, b) => {
        const raw = arg0(a, b) || {};
        const r = U.upsertScript(userscripts, raw);
        if (!r.ok) throw new Error(r.error);
        userscripts = r.list;
        usStatus[r.script.id] = { status: 'idle', error: '' };
        persistUserscripts();
        if (view) {
            await cleanupUserscriptDom(r.script.id);
            await injectUserscripts('document-idle');
        }
        return broadcastState();
    });
    target.handle('usToggle', async (a, b, c) => {
        const id = String(arg0(a, b) || '');
        const en = Boolean(arg1(a, b, c));
        userscripts = U.toggleScript(userscripts, id, en).list;
        usStatus[id] = { status: en ? 'idle' : 'disabled', error: '' };
        persistUserscripts();
        if (view) {
            await cleanupUserscriptDom(id);
            if (en) await injectUserscripts('document-idle');
        }
        return broadcastState();
    });
    target.handle('usRemove', async (a, b) => {
        const id = String(arg0(a, b) || '');
        const r = U.removeScript(userscripts, id);
        if (r.removed) {
            userscripts = r.list;
            delete usStorage[id];
            delete usStatus[id];
            persistUserscripts();
            persistUsStorage();
            await cleanupUserscriptDom(id);
        }
        return broadcastState();
    });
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
    power = P.mergePowerPack(api.storage.get('power', null));
    audio = A.mergeAudio(api.storage.get('audio', null));
    visual = A.mergeVisual(api.storage.get('visual', null));
    const testHosts = api.storage.get('testAllowedHosts', null);
    extraAllowedHosts = Array.isArray(testHosts) ? testHosts.map(String) : [];
    const savedBases = api.storage.get('testApiBases', null);
    testApiBases = savedBases && typeof savedBases === 'object' ? savedBases : {};
    favorites = L.normalizeFavoritesList(api.storage.get('favorites', []), { extraHosts: extraAllowedHosts });
    pins = L.normalizePins(api.storage.get('pins', null), { extraHosts: extraAllowedHosts });
    resume = L.normalizeResume(api.storage.get('resume', null));
    const savedAB = api.storage.get('abLoops', {});
    abLoops = savedAB && typeof savedAB === 'object' ? savedAB : {};
    bookmarks = P.normalizeBookmarksMap(api.storage.get('bookmarks', {}));
    userscripts = U.normalizeScriptsList(api.storage.get('userscripts', []));
    const savedUsStore = api.storage.get('usStorage', {});
    usStorage = savedUsStore && typeof savedUsStore === 'object' ? savedUsStore : {};
    usStatus = {};
    gmToken = crypto.randomBytes(16).toString('hex');

    stContext = { avatar: '', charName: '', chatId: '' };
    pinSuggestion = null;
    dismissedPinKeys = new Set();
    autoAppliedPinKey = '';
    resumeDismissed = false;
    autoResumeAttempted = false;
    pendingResumeSeek = null;
    preBgAudio = null;
    minimizeSaved = null;
    blockedAds = 0;
    blockedHistory = 0;
    fetchedMetaVid = '';
    currentSegments = [];
    currentDislike = null;
    currentDeArrow = null;
    sbToast = null;
    dismissedSbUuids = new Set();
    sleepEndsAt = 0;
    clearInterval(sleepTimer);
    sleepTimer = null;
    ttsActive = false;
    currentLyrics = null;
    fetchedLyricsKey = '';
    syncMediaKeys();

    bridgeCode = fs.readFileSync(path.join(api.dir, 'yt-bridge.js'), 'utf8');
    const pageCss = fs.readFileSync(path.join(api.dir, 'page.css'), 'utf8');
    const pageJs = fs.readFileSync(path.join(api.dir, 'page.js'), 'utf8');

    api.pages.addStyle(pageCss);
    api.pages.addScript(pageJs);

    registerHandlers(api.pages);
    registerHandlers(api.sidepanel);
    api.sidepanel.onOpen(() => {
        api.sidepanel.send({ type: 'state', state: publicState() });
        void refreshChromeExtensions().then(() => {
            try { api?.sidepanel?.send({ type: 'state', state: publicState() }); } catch { /* ignore */ }
        });
    });
    void refreshChromeExtensions();

    barBtn = api.bar.button({
        id: 'yt-studio',
        icon: settings.site === 'music' ? 'music' : 'youtube',
        title: 'YouTube Studio — click to toggle player',
        active: false,
        playing: false,
        click: () => {
            if (!view || settings.mode === 'hidden') return setMode(settings.lastVisibleMode || 'pip');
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
    clearInterval(sleepTimer);
    sleepTimer = null;
    sleepEndsAt = 0;
    unregisterMediaKeys();
    if (reqFilterHandle) { try { reqFilterHandle.remove(); } catch { /* ignore */ } reqFilterHandle = null; }
    if (view) { try { view.destroy(); } catch { /* ignore */ } view = null; }
    try { api?.pages?.run('window.__stYtStudioPage?.destroy?.();'); } catch { /* ignore */ }
    gmToken = '';
    chromeExtensionsList = [];
    barBtn = null;
    api = null;
};
