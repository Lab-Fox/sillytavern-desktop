'use strict';

const fs = require('fs');
const path = require('path');
const { readCardFromPngBuffer, readCardFromPngFile, extractCardFields } = require('./png.cjs');

const VALID_SEGMENT = /^[A-Za-z0-9._-]+$/;
const CHUB_URL_RE = /https?:\/\/(?:www\.)?(?:chub\.ai|characterhub\.org)\/characters\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)/i;

function isSafeSegment(seg) {
    if (!seg || seg.length > 120) return false;
    if (seg === '.' || seg === '..' || seg.includes('..')) return false;
    return VALID_SEGMENT.test(seg);
}

function parseChubPath(input) {
    if (typeof input !== 'string') return null;
    let raw = input.trim();
    if (!raw) return null;

    if (/^https?:\/\//i.test(raw)) {
        let u;
        try {
            u = new URL(raw);
        } catch {
            return null;
        }
        const host = u.hostname.toLowerCase();
        if (host !== 'chub.ai' && host !== 'www.chub.ai' && host !== 'characterhub.org' && host !== 'www.characterhub.org') {
            return null;
        }
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length < 3 || parts[0].toLowerCase() !== 'characters') return null;
        const creator = parts[1];
        const slug = parts[2];
        if (!isSafeSegment(creator) || !isSafeSegment(slug)) return null;
        return `${creator}/${slug}`;
    }

    raw = raw.split(/[?#]/, 1)[0].replace(/^\/+|\/+$/g, '');
    const parts = raw.split('/').filter(Boolean);
    if (parts.length !== 2) return null;
    const [creator, slug] = parts;
    if (!isSafeSegment(creator) || !isSafeSegment(slug)) return null;
    return `${creator}/${slug}`;
}

function makeSource(fullPath, via) {
    return {
        provider: 'chub',
        fullPath,
        url: `https://chub.ai/characters/${fullPath}`,
        via,
    };
}

function detectCardSource(fields, manualLinks = {}, avatar = '') {
    if (avatar && manualLinks && typeof manualLinks === 'object') {
        const manual = manualLinks[avatar];
        const manualInput = typeof manual === 'string' ? manual : manual?.fullPath;
        const parsed = parseChubPath(manualInput);
        if (parsed) return makeSource(parsed, 'manual');
    }

    const ext = fields && fields.extensions && typeof fields.extensions === 'object' ? fields.extensions : {};

    const metaPath = parseChubPath(ext.chub && typeof ext.chub === 'object' ? ext.chub.full_path : '');
    if (metaPath) return makeSource(metaPath, 'chub-meta');

    const urlCandidates = [
        ext.source_url,
        ext.chub && typeof ext.chub === 'object' ? ext.chub.source_url : '',
        fields && fields.source,
    ];
    for (const candidate of urlCandidates) {
        const parsed = parseChubPath(candidate);
        if (parsed) return makeSource(parsed, 'source-url');
    }

    const notes = typeof fields?.creator_notes === 'string' ? fields.creator_notes : '';
    if (notes) {
        const m = notes.match(CHUB_URL_RE);
        if (m) {
            const parsed = parseChubPath(`${m[1]}/${m[2].replace(/\.+$/, '')}`);
            if (parsed) return makeSource(parsed, 'creator-notes');
        }
    }

    return null;
}

// What is in one file. The rest (source, ignored, pins) is put on it by dress().
function describe(avatar, stat, parsed) {
    const base = {
        avatar,
        name: path.basename(avatar, path.extname(avatar)),
        spec: null,
        parseError: null,
        mtimeMs: stat ? stat.mtimeMs : 0,
        size: stat ? stat.size : 0,
        fields: null,
    };
    if (!parsed.ok) return { ...base, parseError: parsed.error };
    const fields = extractCardFields(parsed.card);
    return { ...base, name: fields.name || base.name, spec: parsed.spec, fields };
}

function dress(base, opts = {}) {
    return {
        ...base,
        source: detectCardSource(base.fields, opts.manualLinks || {}, base.avatar),
        ignored: Boolean(opts.ignored?.[base.avatar]),
        pinnedFields: Array.isArray(opts.pinnedFields?.[base.avatar]) ? opts.pinnedFields[base.avatar].slice() : [],
    };
}

function summarize(cards) {
    const summary = { total: cards.length, linked: 0, unlinked: 0, ignored: 0, errors: 0 };
    for (const c of cards) summary[c.parseError ? 'errors' : c.ignored ? 'ignored' : c.source ? 'linked' : 'unlinked']++;
    return summary;
}

function readOne(charsDir, avatar) {
    const file = path.join(charsDir, avatar);
    let stat = null;
    try { stat = fs.statSync(file); } catch { /* gone: the reader says so */ }
    return describe(avatar, stat, readCardFromPngFile(file));
}

const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });

// Reads a few files at a time, so the app stays quick. cache (avatar -> what
// describe() gave) saves the files that are the same as last time.
async function scanCharactersDir(charsDir, opts = {}, cache = new Map()) {
    let names = [];
    try {
        names = (await fs.promises.readdir(charsDir, { withFileTypes: true }))
            .filter(d => d.isFile() && path.extname(d.name).toLowerCase() === '.png')
            .map(d => d.name)
            .sort(byName);
    } catch { /* no such folder */ }

    const found = new Array(names.length);
    let next = 0;
    const worker = async () => {
        while (next < names.length) {
            const i = next++, avatar = names[i], file = path.join(charsDir, avatar);
            const stat = await fs.promises.stat(file).catch(() => null);
            const known = cache.get(avatar);
            if (known && stat && known.mtimeMs === stat.mtimeMs && known.size === stat.size) { found[i] = known; continue; }
            const buf = await fs.promises.readFile(file).catch(err => err);
            found[i] = describe(avatar, stat, Buffer.isBuffer(buf) ? readCardFromPngBuffer(buf) : { ok: false, error: buf?.message || 'Failed to read PNG file.' });
        }
    };
    await Promise.all(Array.from({ length: 6 }, worker));

    cache.clear();
    for (const base of found) cache.set(base.avatar, base);
    const cards = found.map(base => dress(base, opts));
    return { cards, summary: summarize(cards) };
}

module.exports = {
    parseChubPath,
    detectCardSource,
    scanCharactersDir,
    readOne,
    dress,
    summarize,
};
