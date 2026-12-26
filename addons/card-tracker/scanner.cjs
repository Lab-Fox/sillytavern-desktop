'use strict';

const fs = require('fs');
const path = require('path');
const { readCardFromPngFile, extractCardFields } = require('./png.cjs');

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
            const parsed = parseChubPath(`${m[1]}/${m[2]}`);
            if (parsed) return makeSource(parsed, 'creator-notes');
        }
    }

    return null;
}

function scanCharactersDir(charsDir, opts = {}) {
    const manualLinks = opts.manualLinks && typeof opts.manualLinks === 'object' ? opts.manualLinks : {};
    const ignoredMap = opts.ignored && typeof opts.ignored === 'object' ? opts.ignored : {};
    const pinnedMap = opts.pinnedFields && typeof opts.pinnedFields === 'object' ? opts.pinnedFields : {};

    const cards = [];
    const summary = { total: 0, linked: 0, unlinked: 0, ignored: 0, errors: 0 };

    if (!charsDir || !fs.existsSync(charsDir)) {
        return { cards, summary };
    }

    const dirents = fs.readdirSync(charsDir, { withFileTypes: true })
        .filter(d => d.isFile() && path.extname(d.name).toLowerCase() === '.png')
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    for (const d of dirents) {
        const avatar = d.name;
        const fullPath = path.join(charsDir, avatar);
        let stat = null;
        try {
            stat = fs.statSync(fullPath);
        } catch {
            // Leave stat null
        }

        const parsed = readCardFromPngFile(fullPath);
        summary.total++;

        if (!parsed.ok) {
            summary.errors++;
            cards.push({
                avatar,
                name: path.basename(avatar, path.extname(avatar)),
                spec: null,
                parseError: parsed.error,
                source: detectCardSource(null, manualLinks, avatar),
                ignored: Boolean(ignoredMap[avatar]),
                pinnedFields: Array.isArray(pinnedMap[avatar]) ? pinnedMap[avatar].slice() : [],
                mtimeMs: stat ? stat.mtimeMs : 0,
                size: stat ? stat.size : 0,
                fields: null,
            });
            continue;
        }

        const fields = extractCardFields(parsed.card);
        const source = detectCardSource(fields, manualLinks, avatar);
        const ignored = Boolean(ignoredMap[avatar]);
        const pinnedFields = Array.isArray(pinnedMap[avatar]) ? pinnedMap[avatar].slice() : [];

        if (ignored) summary.ignored++;
        else if (source) summary.linked++;
        else summary.unlinked++;

        cards.push({
            avatar,
            name: fields.name || path.basename(avatar, path.extname(avatar)),
            spec: parsed.spec,
            parseError: null,
            source,
            ignored,
            pinnedFields,
            mtimeMs: stat ? stat.mtimeMs : 0,
            size: stat ? stat.size : 0,
            fields,
        });
    }

    return { cards, summary };
}

module.exports = {
    parseChubPath,
    detectCardSource,
    scanCharactersDir,
};
