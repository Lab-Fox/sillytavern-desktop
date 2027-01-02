'use strict';

const H = require('./helpers.cjs');

const EQ_FREQS = Object.freeze([60, 230, 910, 3600, 14000]);

const EQ_PRESETS = Object.freeze({
    flat: Object.freeze([0, 0, 0, 0, 0]),
    warm: Object.freeze([3, 2, 0, -1, -2]),
    bass: Object.freeze([6, 4, 0, 0, 1]),
    lofi: Object.freeze([3, 1, -2, -5, -8]),
    vocal: Object.freeze([-2, 0, 4, 3, 1]),
});

const VALID_EQ_PRESETS = Object.freeze(['flat', 'warm', 'bass', 'lofi', 'vocal', 'custom']);

function defaultAudio() {
    return {
        normalize: false,
        eqPreset: 'flat',
        eqBands: [0, 0, 0, 0, 0],
        pauseWhenMuted: false,
        autoDuck: false,
        duckLevel: 0.2,
    };
}

function mergeAudio(raw) {
    const base = defaultAudio();
    if (!raw || typeof raw !== 'object') return base;
    const eqPreset = VALID_EQ_PRESETS.includes(raw.eqPreset) ? raw.eqPreset : base.eqPreset;
    let eqBands;
    if (eqPreset !== 'custom' && EQ_PRESETS[eqPreset]) {
        eqBands = [...EQ_PRESETS[eqPreset]];
    } else if (Array.isArray(raw.eqBands) && raw.eqBands.length === EQ_FREQS.length) {
        eqBands = raw.eqBands.map(v => Math.round(H.clampNumber(v, -12, 12, 0)));
    } else {
        eqBands = [...base.eqBands];
    }
    return {
        normalize: Boolean(raw.normalize),
        eqPreset,
        eqBands,
        pauseWhenMuted: Boolean(raw.pauseWhenMuted),
        autoDuck: Boolean(raw.autoDuck),
        duckLevel: Math.round(H.clampNumber(raw.duckLevel, 0.05, 0.8, base.duckLevel) * 100) / 100,
    };
}

function defaultVisual() {
    return {
        adaptiveColor: true,
        pillHoverOpacity: 1,
        pillLocked: false,
        hotkeysEnabled: true,
        mediaKeysEnabled: false,
        lyricsEnabled: true,
    };
}

function mergeVisual(raw) {
    const base = defaultVisual();
    if (!raw || typeof raw !== 'object') return base;
    return {
        adaptiveColor: raw.adaptiveColor !== false,
        pillHoverOpacity: Math.round(H.clampNumber(raw.pillHoverOpacity, 0.25, 1, base.pillHoverOpacity) * 100) / 100,
        pillLocked: Boolean(raw.pillLocked),
        hotkeysEnabled: raw.hotkeysEnabled !== false,
        mediaKeysEnabled: Boolean(raw.mediaKeysEnabled),
        lyricsEnabled: raw.lyricsEnabled !== false,
    };
}

// ---------- Synced LRC Lyrics Parser & LRCLIB Fetcher ----------

const LRC_TIME_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

function parseLrc(lrcText) {
    const raw = String(lrcText || '');
    if (!raw.trim()) return [];
    const lines = [];
    for (const row of raw.split(/\r?\n/)) {
        const stamps = [];
        let m;
        LRC_TIME_RE.lastIndex = 0;
        while ((m = LRC_TIME_RE.exec(row)) !== null) {
            const min = Number(m[1]);
            const sec = Number(m[2]);
            const fracRaw = m[3] || '0';
            const frac = Number(fracRaw) / (fracRaw.length === 3 ? 1000 : fracRaw.length === 2 ? 100 : 10);
            stamps.push(Math.round((min * 60 + sec + frac) * 100) / 100);
        }
        const text = row.replace(LRC_TIME_RE, '').trim();
        if (!stamps.length || !text) continue;
        for (const time of stamps) lines.push({ time, text });
    }
    return lines.sort((a, b) => a.time - b.time);
}

function activeLyricIndex(lines, currentTime) {
    if (!Array.isArray(lines) || !lines.length) return -1;
    const t = Number(currentTime);
    if (!Number.isFinite(t) || t < 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].time <= t + 0.15) idx = i;
        else break;
    }
    return idx;
}

function cleanTrackQuery(rawTitle, rawAuthor = '') {
    let title = String(rawTitle || '').trim();
    let artist = String(rawAuthor || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
    // Remove common YouTube video tags in parentheses/brackets
    title = title
        .replace(/[\[(](?:official\s+)?(?:music\s+)?(?:video|audio|lyric(?:s)?|visualizer|hd|4k|hq|mv|live|remaster(?:ed)?)[^\])]*[\])]/gi, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    // Split "Artist - Track" if present
    const dash = title.match(/^(.{2,60}?)\s+[-–—]\s+(.{2,100})$/);
    if (dash) {
        artist = dash[1].trim();
        title = dash[2].trim();
    }
    return { title, artist };
}

async function fetchSyncedLyrics(rawTitle, rawAuthor = '', duration = 0, { apiBase = 'https://lrclib.net' } = {}) {
    const { title, artist } = cleanTrackQuery(rawTitle, rawAuthor);
    if (!title) return null;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4500);
    try {
        const base = apiBase.replace(/\/+$/, '');
        const params = new URLSearchParams({ track_name: title });
        if (artist) params.set('artist_name', artist);
        if (Number.isFinite(Number(duration)) && Number(duration) > 10) {
            params.set('duration', String(Math.round(Number(duration))));
        }
        let res = await fetch(`${base}/api/get?${params.toString()}`, {
            signal: ctl.signal,
            headers: { Accept: 'application/json', 'User-Agent': 'SillyTavern-Desktop-YouTubeStudio/1.0' },
        });
        let item = res.ok ? await res.json() : null;
        if (!item || (!item.syncedLyrics && !item.plainLyrics)) {
            const q = new URLSearchParams({ q: artist ? `${artist} ${title}` : title });
            res = await fetch(`${base}/api/search?${q.toString()}`, {
                signal: ctl.signal,
                headers: { Accept: 'application/json', 'User-Agent': 'SillyTavern-Desktop-YouTubeStudio/1.0' },
            });
            const list = res.ok ? await res.json() : null;
            if (Array.isArray(list) && list.length) {
                item = list.find(x => x && x.syncedLyrics) || list[0];
            }
        }
        if (!item || (!item.syncedLyrics && !item.plainLyrics)) return null;
        const synced = item.syncedLyrics ? parseLrc(item.syncedLyrics) : [];
        const plain = !synced.length && item.plainLyrics
            ? String(item.plainLyrics).split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(text => ({ time: -1, text }))
            : [];
        return {
            source: 'lrclib',
            trackName: String(item.trackName || title),
            artistName: String(item.artistName || artist),
            synced: synced.length > 0,
            lines: synced.length ? synced : plain,
        };
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

function sleepFadeFactor(remainingMs, fadeWindowMs = 15000) {
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 0;
    if (remainingMs >= fadeWindowMs) return 1;
    return Math.max(0, Math.min(1, remainingMs / fadeWindowMs));
}

module.exports = {
    EQ_FREQS,
    EQ_PRESETS,
    VALID_EQ_PRESETS,
    defaultAudio,
    mergeAudio,
    defaultVisual,
    mergeVisual,
    parseLrc,
    activeLyricIndex,
    cleanTrackQuery,
    fetchSyncedLyrics,
    sleepFadeFactor,
};
