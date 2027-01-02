'use strict';

const crypto = require('crypto');
const H = require('./helpers.cjs');

const VALID_TAGS = Object.freeze(['ambience', 'music', 'lofi', 'video', 'custom']);
const VALID_PIN_BEHAVIORS = Object.freeze(['off', 'suggest', 'auto']);
const VALID_PIN_SCOPES = Object.freeze(['character', 'chat']);
const MAX_FAVORITES = 120;

function makeId(prefix = 'fav') {
    return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

function cleanTag(tag) {
    const t = String(tag || 'ambience').trim().toLowerCase();
    return VALID_TAGS.includes(t) ? t : 'custom';
}

function cleanPinMode(mode) {
    return H.VALID_MODES.includes(mode) ? mode : 'background';
}

function normalizeFavorite(raw, { extraHosts = [] } = {}) {
    if (!raw || typeof raw !== 'object') return null;
    const site = raw.site === 'music' ? 'music' : H.detectSite(raw.url || '');
    const url = H.normalizeTargetUrl(raw.url || raw.videoId || '', site, { extraHosts });
    if (!url) return null;
    const videoId = H.extractVideoId(url) || H.extractVideoId(raw.videoId || '');
    const title = String(raw.title || '').trim().slice(0, 140) || (videoId ? `Video ${videoId}` : url.slice(0, 80));
    const thumbnail = typeof raw.thumbnail === 'string' && /^https?:|^data:image\//i.test(raw.thumbnail)
        ? raw.thumbnail.slice(0, 400)
        : (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '');
    return {
        id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 40) : makeId('fav'),
        title,
        url,
        site: H.detectSite(url),
        videoId,
        tag: cleanTag(raw.tag),
        preferredMode: cleanPinMode(raw.preferredMode || 'background'),
        thumbnail,
        addedAt: Number.isFinite(Number(raw.addedAt)) ? Number(raw.addedAt) : Date.now(),
    };
}

function normalizeFavoritesList(list, opts = {}) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
        const item = normalizeFavorite(raw, opts);
        if (!item) continue;
        const dedupeKey = item.videoId ? `${item.site}:${item.videoId}` : item.url;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        out.push(item);
        if (out.length >= MAX_FAVORITES) break;
    }
    return out;
}

function upsertFavorite(list, raw, opts = {}) {
    const item = normalizeFavorite(raw, opts);
    if (!item) return { ok: false, error: 'Invalid YouTube / YouTube Music URL or video ID.', list: Array.isArray(list) ? list : [] };
    const existing = Array.isArray(list) ? [...list] : [];
    const keyOf = x => (x.videoId ? `${x.site}:${x.videoId}` : x.url);
    const k = keyOf(item);
    const idx = existing.findIndex(x => x.id === item.id || keyOf(x) === k);
    if (idx >= 0) {
        item.id = existing[idx].id;
        existing.splice(idx, 1);
    }
    const next = [item, ...existing].slice(0, MAX_FAVORITES);
    return { ok: true, item, list: next };
}

function removeFavorite(list, id) {
    const target = String(id || '').trim();
    const cur = Array.isArray(list) ? list : [];
    const next = cur.filter(x => x.id !== target);
    return { removed: next.length !== cur.length, list: next };
}

function filterFavorites(list, { tag = 'all', query = '' } = {}) {
    const cur = Array.isArray(list) ? list : [];
    const t = String(tag || 'all').toLowerCase();
    const q = String(query || '').trim().toLowerCase();
    return cur.filter(item => {
        if (t !== 'all' && item.tag !== t) return false;
        if (q && !item.title.toLowerCase().includes(q) && !item.url.toLowerCase().includes(q)) return false;
        return true;
    });
}

// ---------- Per-character & per-chat pins ----------

function defaultPins() {
    return { characters: {}, chats: {} };
}

function chatKey(avatar, chatId) {
    const a = String(avatar || '').trim();
    const c = String(chatId || '').trim().replace(/\.jsonl$/i, '');
    if (!a || !c) return '';
    return `${a}::${c}`;
}

function normalizePinRecord(raw, opts = {}) {
    if (!raw || typeof raw !== 'object') return null;
    const site = raw.site === 'music' ? 'music' : H.detectSite(raw.url || '');
    const url = H.normalizeTargetUrl(raw.url || raw.videoId || '', site, opts);
    if (!url) return null;
    const videoId = H.extractVideoId(url) || H.extractVideoId(raw.videoId || '');
    return {
        title: String(raw.title || '').trim().slice(0, 140) || (videoId ? `Video ${videoId}` : url.slice(0, 80)),
        url,
        site: H.detectSite(url),
        videoId,
        mode: cleanPinMode(raw.mode || 'background'),
        label: String(raw.label || '').trim().slice(0, 100),
        avatar: String(raw.avatar || '').trim().slice(0, 160),
        chatId: String(raw.chatId || '').trim().replace(/\.jsonl$/i, '').slice(0, 160),
        thumbnail: typeof raw.thumbnail === 'string' && /^https?:|^data:image\//i.test(raw.thumbnail)
            ? raw.thumbnail.slice(0, 400)
            : (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ''),
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
    };
}

function normalizePins(raw, opts = {}) {
    const out = defaultPins();
    if (!raw || typeof raw !== 'object') return out;
    if (raw.characters && typeof raw.characters === 'object') {
        for (const [k, v] of Object.entries(raw.characters)) {
            const key = String(k || '').trim();
            const rec = normalizePinRecord(v, opts);
            if (key && rec) out.characters[key] = rec;
        }
    }
    if (raw.chats && typeof raw.chats === 'object') {
        for (const [k, v] of Object.entries(raw.chats)) {
            const key = String(k || '').trim();
            const rec = normalizePinRecord(v, opts);
            if (key && rec) out.chats[key] = rec;
        }
    }
    return out;
}

function setPin(pins, spec, opts = {}) {
    const base = normalizePins(pins, opts);
    const scope = VALID_PIN_SCOPES.includes(spec?.scope) ? spec.scope : 'character';
    const avatar = String(spec?.avatar || '').trim();
    const chatId = String(spec?.chatId || '').trim().replace(/\.jsonl$/i, '');
    const key = scope === 'chat' ? chatKey(avatar, chatId) : avatar;
    if (!key) return { ok: false, error: `Missing ${scope === 'chat' ? 'character/chat' : 'character'} context.`, pins: base };
    const rec = normalizePinRecord({ ...spec, avatar, chatId: scope === 'chat' ? chatId : '' }, opts);
    if (!rec) return { ok: false, error: 'Invalid YouTube / YouTube Music URL.', pins: base };
    if (scope === 'chat') base.chats[key] = rec;
    else base.characters[key] = rec;
    return { ok: true, scope, key, pin: rec, pins: base };
}

function removePin(pins, { scope = 'character', key = '', avatar = '', chatId = '' } = {}) {
    const base = {
        characters: { ...(pins?.characters || {}) },
        chats: { ...(pins?.chats || {}) },
    };
    const k = String(key || '').trim() || (scope === 'chat' ? chatKey(avatar, chatId) : String(avatar || '').trim());
    let removed = false;
    if (scope === 'chat' && k in base.chats) { delete base.chats[k]; removed = true; }
    else if (scope === 'character' && k in base.characters) { delete base.characters[k]; removed = true; }
    return { removed, pins: base };
}

function resolvePin(pins, { avatar = '', chatId = '' } = {}) {
    if (!pins || typeof pins !== 'object') return null;
    const ck = chatKey(avatar, chatId);
    if (ck && pins.chats?.[ck]) {
        return { scope: 'chat', key: ck, pin: pins.chats[ck] };
    }
    const ak = String(avatar || '').trim();
    if (ak && pins.characters?.[ak]) {
        return { scope: 'character', key: ak, pin: pins.characters[ak] };
    }
    return null;
}

function listPins(pins) {
    const out = [];
    for (const [key, pin] of Object.entries(pins?.chats || {})) {
        out.push({ scope: 'chat', key, ...pin });
    }
    for (const [key, pin] of Object.entries(pins?.characters || {})) {
        out.push({ scope: 'character', key, ...pin });
    }
    return out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

// ---------- Continue Watching resume ----------

function defaultResume() {
    return {
        enabled: true,
        autoStart: false,
        url: '',
        site: 'youtube',
        videoId: '',
        title: '',
        currentTime: 0,
        mode: 'pip',
        updatedAt: 0,
    };
}

function normalizeResume(raw) {
    const base = defaultResume();
    if (!raw || typeof raw !== 'object') return base;
    const url = typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url) ? raw.url.slice(0, 1000) : '';
    return {
        enabled: raw.enabled !== false,
        autoStart: Boolean(raw.autoStart),
        url,
        site: raw.site === 'music' ? 'music' : H.detectSite(url),
        videoId: H.extractVideoId(raw.videoId || url),
        title: String(raw.title || '').trim().slice(0, 140),
        currentTime: Math.max(0, Math.floor(Number(raw.currentTime) || 0)),
        mode: H.VALID_MODES.includes(raw.mode) ? raw.mode : base.mode,
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
    };
}

module.exports = {
    VALID_TAGS,
    VALID_PIN_BEHAVIORS,
    VALID_PIN_SCOPES,
    MAX_FAVORITES,
    normalizeFavorite,
    normalizeFavoritesList,
    upsertFavorite,
    removeFavorite,
    filterFavorites,
    defaultPins,
    chatKey,
    normalizePins,
    setPin,
    removePin,
    resolvePin,
    listPins,
    defaultResume,
    normalizeResume,
};
