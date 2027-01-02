'use strict';

const crypto = require('crypto');
const H = require('./helpers.cjs');

const VALID_SB_CATEGORIES = Object.freeze([
    'sponsor',
    'selfpromo',
    'intro',
    'outro',
    'interaction',
    'music_offtopic',
]);

const VALID_QUALITIES = Object.freeze(['auto', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium']);
const VALID_START_PAGES = Object.freeze(['home', 'subscriptions', 'playlists', 'liked', 'music', 'music_library']);

const START_PAGE_URLS = Object.freeze({
    home: 'https://www.youtube.com/',
    subscriptions: 'https://www.youtube.com/feed/subscriptions',
    playlists: 'https://www.youtube.com/feed/playlists',
    liked: 'https://www.youtube.com/playlist?list=LL',
    music: 'https://music.youtube.com/',
    music_library: 'https://music.youtube.com/library',
});

function defaultPowerPack() {
    return {
        adBlock: true,
        sponsorBlock: true,
        sbCategories: ['sponsor', 'selfpromo', 'intro', 'outro', 'music_offtopic'],
        returnDislike: true,
        deArrow: false,
        ghostPlay: false,
        neverNag: true,
        rememberQuality: 'auto',
        rememberSpeed: 1,
        rememberRepeat: false,
        rememberShuffle: false,
        forceOriginalAudio: true,
        declutter: {
            hideShorts: false,
            hideEndScreens: true,
            hideInfoCards: true,
            hideHoverPreviews: false,
            hideAmbientGlow: false,
        },
        startPage: 'home',
    };
}

function mergePowerPack(raw) {
    const base = defaultPowerPack();
    if (!raw || typeof raw !== 'object') return base;
    const cats = Array.isArray(raw.sbCategories)
        ? [...new Set(raw.sbCategories.map(String).filter(c => VALID_SB_CATEGORIES.includes(c)))]
        : base.sbCategories;
    const decIn = raw.declutter && typeof raw.declutter === 'object' ? raw.declutter : {};
    return {
        adBlock: raw.adBlock !== false,
        sponsorBlock: raw.sponsorBlock !== false,
        sbCategories: cats,
        returnDislike: raw.returnDislike !== false,
        deArrow: Boolean(raw.deArrow),
        ghostPlay: Boolean(raw.ghostPlay),
        neverNag: raw.neverNag !== false,
        rememberQuality: VALID_QUALITIES.includes(raw.rememberQuality) ? raw.rememberQuality : base.rememberQuality,
        rememberSpeed: Math.round(H.clampNumber(raw.rememberSpeed, 0.25, 3, base.rememberSpeed) * 20) / 20,
        rememberRepeat: Boolean(raw.rememberRepeat),
        rememberShuffle: Boolean(raw.rememberShuffle),
        forceOriginalAudio: raw.forceOriginalAudio !== false,
        declutter: {
            hideShorts: Boolean(decIn.hideShorts),
            hideEndScreens: decIn.hideEndScreens !== false,
            hideInfoCards: decIn.hideInfoCards !== false,
            hideHoverPreviews: Boolean(decIn.hideHoverPreviews),
            hideAmbientGlow: Boolean(decIn.hideAmbientGlow),
        },
        startPage: VALID_START_PAGES.includes(raw.startPage) ? raw.startPage : base.startPage,
    };
}

function startPageUrl(startPage, fallbackSite = 'youtube') {
    if (startPage && START_PAGE_URLS[startPage]) return START_PAGE_URLS[startPage];
    return H.homeUrlFor(fallbackSite);
}

// ---------- Request filters (Ad Blocker + Ghost Play) ----------

const AD_HOSTS = [
    'doubleclick.net',
    'googlesyndication.com',
    'googleadservices.com',
    'adservice.google.com',
];

function shouldBlockAdRequest(rawUrl) {
    let u;
    try { u = new URL(String(rawUrl || '')); } catch { return false; }
    const host = u.hostname.toLowerCase();
    const p = u.pathname.toLowerCase();
    if (AD_HOSTS.some(h => host === h || host.endsWith(`.${h}`))) return true;
    if (host.endsWith('youtube.com')) {
        if (p.startsWith('/pagead/') || p.startsWith('/api/stats/ads') || p.startsWith('/youtubei/v1/player/ad_break')) return true;
        if (p === '/get_midroll_info') return true;
    }
    if (host.endsWith('googlevideo.com') && p.startsWith('/videoplayback')) {
        if (u.searchParams.has('adformat') || u.searchParams.get('ctier') === 'L') return true;
    }
    return false;
}

function shouldBlockHistoryRequest(rawUrl) {
    let u;
    try { u = new URL(String(rawUrl || '')); } catch { return false; }
    const host = u.hostname.toLowerCase();
    const p = u.pathname.toLowerCase();
    if (!host.endsWith('youtube.com') && host !== '127.0.0.1' && host !== 'localhost') return false;
    return p.startsWith('/api/stats/watchtime')
        || p.startsWith('/api/stats/playback')
        || p.startsWith('/api/stats/qoe')
        || p.startsWith('/ptracking');
}

// ---------- Privacy-preserving SHA-256 prefix & external APIs ----------

function sha256Prefix(videoId, len = 4) {
    return crypto.createHash('sha256').update(String(videoId || '')).digest('hex').slice(0, len);
}

async function fetchJsonSafe(url, timeoutMs = 4500) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function fetchSponsorBlockSegments(videoId, categories, { apiBase = 'https://sponsor.ajay.app' } = {}) {
    if (!videoId || !Array.isArray(categories) || !categories.length) return [];
    const prefix = sha256Prefix(videoId, 4);
    const qs = encodeURIComponent(JSON.stringify(categories));
    const url = `${apiBase.replace(/\/+$/, '')}/api/skipSegments/${prefix}?categories=${qs}`;
    const data = await fetchJsonSafe(url);
    if (!Array.isArray(data)) return [];
    const match = data.find(item => item && item.videoID === videoId);
    const segs = Array.isArray(match?.segments) ? match.segments : [];
    return segs
        .filter(s => Array.isArray(s.segment) && s.segment.length === 2 && Number.isFinite(s.segment[0]) && Number.isFinite(s.segment[1]) && s.segment[1] > s.segment[0])
        .map(s => ({
            uuid: String(s.UUID || `${s.category}_${s.segment[0]}`),
            category: String(s.category || 'sponsor'),
            start: Number(s.segment[0]),
            end: Number(s.segment[1]),
        }))
        .sort((a, b) => a.start - b.start);
}

async function fetchReturnDislike(videoId, { apiBase = 'https://returnyoutubedislikeapi.com' } = {}) {
    if (!videoId) return null;
    const url = `${apiBase.replace(/\/+$/, '')}/votes?videoId=${encodeURIComponent(videoId)}`;
    const data = await fetchJsonSafe(url);
    if (!data || typeof data !== 'object' || !Number.isFinite(Number(data.dislikes))) return null;
    return {
        videoId,
        likes: Math.max(0, Math.round(Number(data.likes) || 0)),
        dislikes: Math.max(0, Math.round(Number(data.dislikes) || 0)),
        rating: Number.isFinite(Number(data.rating)) ? Number(data.rating) : null,
    };
}

async function fetchDeArrowBranding(videoId, { apiBase = 'https://sponsor.ajay.app' } = {}) {
    if (!videoId) return null;
    const prefix = sha256Prefix(videoId, 4);
    const url = `${apiBase.replace(/\/+$/, '')}/api/branding/${prefix}`;
    const data = await fetchJsonSafe(url);
    const entry = data && typeof data === 'object' ? data[videoId] : null;
    if (!entry || typeof entry !== 'object') return null;
    const topTitle = Array.isArray(entry.titles) ? entry.titles.find(t => t && typeof t.title === 'string' && !t.original) || entry.titles[0] : null;
    const title = topTitle?.title ? String(topTitle.title).trim().slice(0, 180) : '';
    return title ? { videoId, title } : null;
}

function formatCompactCount(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v < 0) return '';
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return String(Math.round(v));
}

// ---------- A-B Section Loop & Per-Video Bookmarks ----------

function normalizeABLoop(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const a = Number(raw.a);
    const b = Number(raw.b);
    const hasA = Number.isFinite(a) && a >= 0;
    const hasB = Number.isFinite(b) && b > 0;
    if (!hasA && !hasB) return null;
    if (hasA && hasB && b <= a + 0.3) return { a, b: null, active: false };
    return {
        a: hasA ? Math.round(a * 10) / 10 : null,
        b: hasB ? Math.round(b * 10) / 10 : null,
        active: Boolean(hasA && hasB && b > a + 0.3),
    };
}

function normalizeBookmarksMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [vid, list] of Object.entries(raw)) {
        const id = String(vid || '').trim();
        if (!id || !Array.isArray(list)) continue;
        const clean = list
            .filter(x => x && Number.isFinite(Number(x.time)) && Number(x.time) >= 0)
            .map(x => ({
                id: String(x.id || `bm_${crypto.randomBytes(4).toString('hex')}`).slice(0, 32),
                time: Math.round(Number(x.time) * 10) / 10,
                label: String(x.label || '').trim().slice(0, 80) || H.formatTime(Number(x.time)),
            }))
            .sort((a, b) => a.time - b.time)
            .slice(0, 40);
        if (clean.length) out[id] = clean;
    }
    return out;
}

function addBookmark(map, videoId, { time, label = '' }) {
    const id = String(videoId || '').trim();
    const t = Number(time);
    if (!id || !Number.isFinite(t) || t < 0) return { ok: false, error: 'Play a video first to add a bookmark.', map };
    const next = normalizeBookmarksMap(map);
    const list = next[id] ? [...next[id]] : [];
    const rec = {
        id: `bm_${crypto.randomBytes(4).toString('hex')}`,
        time: Math.round(t * 10) / 10,
        label: String(label || '').trim().slice(0, 80) || `Bookmark ${H.formatTime(t)}`,
    };
    list.push(rec);
    list.sort((a, b) => a.time - b.time);
    next[id] = list.slice(0, 40);
    return { ok: true, bookmark: rec, map: next };
}

function removeBookmark(map, videoId, bookmarkId) {
    const id = String(videoId || '').trim();
    const bid = String(bookmarkId || '').trim();
    const next = normalizeBookmarksMap(map);
    if (!next[id]) return { removed: false, map: next };
    const before = next[id].length;
    next[id] = next[id].filter(x => x.id !== bid);
    if (!next[id].length) delete next[id];
    return { removed: (next[id]?.length || 0) !== before, map: next };
}

module.exports = {
    VALID_SB_CATEGORIES,
    VALID_QUALITIES,
    VALID_START_PAGES,
    START_PAGE_URLS,
    defaultPowerPack,
    mergePowerPack,
    startPageUrl,
    shouldBlockAdRequest,
    shouldBlockHistoryRequest,
    sha256Prefix,
    fetchSponsorBlockSegments,
    fetchReturnDislike,
    fetchDeArrowBranding,
    formatCompactCount,
    normalizeABLoop,
    normalizeBookmarksMap,
    addBookmark,
    removeBookmark,
};
