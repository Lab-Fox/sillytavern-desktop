'use strict';

const ALLOWED_HOSTS = Object.freeze([
    'youtube.com',
    'youtu.be',
    'music.youtube.com',
    'accounts.google.com',
    'myaccount.google.com',
    'gds.google.com',
    'consent.youtube.com',
    'consent.google.com',
    'gstatic.com',
    'googleusercontent.com',
    'ytimg.com',
]);

const VALID_MODES = Object.freeze(['hidden', 'background', 'pip', 'split', 'full']);
const VALID_CORNERS = Object.freeze(['br', 'bl', 'tr', 'tl', 'custom']);
const VALID_SPLIT_SIDES = Object.freeze(['right', 'top']);
const VALID_BG_CLARITY = Object.freeze(['full', 'sides']);
const VALID_MINIMIZE_ACTIONS = Object.freeze(['keep', 'audio', 'pause']);
const VALID_PIN_BEHAVIORS = Object.freeze(['off', 'suggest', 'auto']);
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function clampNumber(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}

function extractVideoId(input) {
    const raw = String(input || '').trim();
    if (!raw) return '';
    if (VIDEO_ID_RE.test(raw)) return raw;
    try {
        const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
        const host = u.hostname.toLowerCase();
        if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
            const seg = u.pathname.split('/').filter(Boolean)[0] || '';
            return VIDEO_ID_RE.test(seg) ? seg : '';
        }
        if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
            const v = u.searchParams.get('v') || '';
            if (VIDEO_ID_RE.test(v)) return v;
            const parts = u.pathname.split('/').filter(Boolean);
            if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0]) && VIDEO_ID_RE.test(parts[1])) {
                return parts[1];
            }
        }
    } catch { /* not a URL */ }
    return '';
}

function detectSite(url) {
    try {
        const u = new URL(String(url || ''));
        if (u.hostname.toLowerCase() === 'music.youtube.com') return 'music';
    } catch { /* ignore */ }
    return 'youtube';
}

function isAllowedHost(hostname, extraHosts = []) {
    const h = String(hostname || '').toLowerCase();
    if (!h) return false;
    const list = [...ALLOWED_HOSTS, ...(Array.isArray(extraHosts) ? extraHosts : [])];
    return list.some(rule => {
        const r = String(rule || '').toLowerCase().trim();
        return r && (h === r || h.endsWith(`.${r}`));
    });
}

function homeUrlFor(site) {
    return site === 'music' ? 'https://music.youtube.com/' : 'https://www.youtube.com/';
}

function normalizeTargetUrl(input, site = 'youtube', { extraHosts = [] } = {}) {
    const raw = String(input || '').trim();
    if (!raw) return homeUrlFor(site);

    if (VIDEO_ID_RE.test(raw)) {
        const base = site === 'music' ? 'https://music.youtube.com' : 'https://www.youtube.com';
        return `${base}/watch?v=${raw}`;
    }

    if (/^https?:\/\//i.test(raw)) {
        try {
            const u = new URL(raw);
            if (isAllowedHost(u.hostname, extraHosts)) return u.href;
            return null; // disallowed host
        } catch {
            return null;
        }
    }

    // Domain-like YouTube link without protocol
    if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(raw)) {
        try {
            const u = new URL(`https://${raw}`);
            if (isAllowedHost(u.hostname, extraHosts)) return u.href;
        } catch { /* fall through to search */ }
    }

    // Treat free text as a search query on the active YouTube / YouTube Music site
    const q = encodeURIComponent(raw);
    return site === 'music'
        ? `https://music.youtube.com/search?q=${q}`
        : `https://www.youtube.com/results?search_query=${q}`;
}

function formatTime(seconds) {
    const n = Number(seconds);
    if (!Number.isFinite(n) || n < 0) return '0:00';
    const total = Math.floor(n);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = String(s).padStart(2, '0');
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
    return `${m}:${ss}`;
}

function defaultSettings() {
    return {
        site: 'youtube',
        mode: 'hidden',
        lastVisibleMode: 'pip',
        lastUrl: '',
        pip: { corner: 'br', width: 380, height: 214 },
        split: { side: 'right', size: 420 },
        bg: {
            dim: 0.45,
            blur: 0,
            fit: 'cover',
            clarity: 'full',
            chatOpacity: 0.78,
            autoMute: false,
            ambientVolume: null,
        },
        minimizeAction: 'keep',
        pinBehavior: 'suggest',
        pill: { visible: true, collapsed: false, x: null, y: null },
    };
}

function mergeSettings(saved) {
    const base = defaultSettings();
    if (!saved || typeof saved !== 'object') return base;
    const site = saved.site === 'music' ? 'music' : 'youtube';
    const mode = VALID_MODES.includes(saved.mode) ? saved.mode : base.mode;
    const lastVisibleMode = VALID_MODES.includes(saved.lastVisibleMode) && saved.lastVisibleMode !== 'hidden'
        ? saved.lastVisibleMode
        : base.lastVisibleMode;
    const pipIn = saved.pip && typeof saved.pip === 'object' ? saved.pip : {};
    const corner = VALID_CORNERS.includes(pipIn.corner) ? pipIn.corner : base.pip.corner;
    const pip = {
        corner,
        width: Math.round(clampNumber(pipIn.width, 220, 800, base.pip.width)),
        height: Math.round(clampNumber(pipIn.height, 124, 500, base.pip.height)),
    };
    if (corner === 'custom' && Number.isFinite(Number(pipIn.x)) && Number.isFinite(Number(pipIn.y))) {
        pip.x = Math.round(Number(pipIn.x));
        pip.y = Math.round(Number(pipIn.y));
    }
    const splitIn = saved.split && typeof saved.split === 'object' ? saved.split : {};
    const split = {
        side: VALID_SPLIT_SIDES.includes(splitIn.side) ? splitIn.side : base.split.side,
        size: Math.round(clampNumber(splitIn.size, 180, 900, base.split.size)),
    };
    const bgIn = saved.bg && typeof saved.bg === 'object' ? saved.bg : {};
    const rawAmbVol = bgIn.ambientVolume;
    const ambientVolume = (rawAmbVol === null || rawAmbVol === undefined || rawAmbVol === '')
        ? null
        : clampNumber(rawAmbVol, 0, 1, 0.25);
    const bg = {
        dim: clampNumber(bgIn.dim, 0, 0.9, base.bg.dim),
        blur: Math.round(clampNumber(bgIn.blur, 0, 24, base.bg.blur)),
        fit: bgIn.fit === 'contain' ? 'contain' : 'cover',
        clarity: VALID_BG_CLARITY.includes(bgIn.clarity) ? bgIn.clarity : base.bg.clarity,
        chatOpacity: clampNumber(bgIn.chatOpacity, 0.15, 1, base.bg.chatOpacity),
        autoMute: Boolean(bgIn.autoMute),
        ambientVolume,
    };
    const minimizeAction = VALID_MINIMIZE_ACTIONS.includes(saved.minimizeAction) ? saved.minimizeAction : base.minimizeAction;
    const pinBehavior = VALID_PIN_BEHAVIORS.includes(saved.pinBehavior) ? saved.pinBehavior : base.pinBehavior;
    const pillIn = saved.pill && typeof saved.pill === 'object' ? saved.pill : {};
    const pill = {
        visible: pillIn.visible !== false,
        collapsed: Boolean(pillIn.collapsed),
        x: Number.isFinite(Number(pillIn.x)) ? Math.round(Number(pillIn.x)) : null,
        y: Number.isFinite(Number(pillIn.y)) ? Math.round(Number(pillIn.y)) : null,
    };
    return {
        site,
        mode,
        lastVisibleMode,
        lastUrl: typeof saved.lastUrl === 'string' ? saved.lastUrl.slice(0, 1000) : '',
        pip,
        split,
        bg,
        minimizeAction,
        pinBehavior,
        pill,
    };
}

module.exports = {
    ALLOWED_HOSTS,
    VALID_MODES,
    VALID_CORNERS,
    VALID_SPLIT_SIDES,
    VALID_BG_CLARITY,
    VALID_MINIMIZE_ACTIONS,
    VALID_PIN_BEHAVIORS,
    clampNumber,
    extractVideoId,
    detectSite,
    isAllowedHost,
    homeUrlFor,
    normalizeTargetUrl,
    formatTime,
    defaultSettings,
    mergeSettings,
};
