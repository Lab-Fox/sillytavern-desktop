'use strict';

const fs = require('fs');
const path = require('path');
const png = require('./png.cjs');

const PLACEHOLDER_FILES = ['ai4.png', 'five.png', 'default-user.png'];

// Where an address in a card's text ends. links.cjs asks the same question, so
// that every address found here can also be changed there.
//   "::", "}}" and a comma before the next http: a list, {{random::a.png::b.png}}
//   a.png?v=2, a.png/revision, a.png.bak: not the end of a.png
const ENTITY = '&(?:quot|apos|gt|lt|nbsp|#x?[0-9a-fA-F]+);';
const LIST = '::|\\}\\}|[,|;]+https?:\\/\\/';
const SIZE = ':(?:large|orig|small|medium|thumb)(?![A-Za-z])';
const GOES_ON = new RegExp(`(?!${ENTITY}|${LIST})(?:[.,;:!?_~-]*[\\p{L}\\p{N}%/#&=+@$]|\\([^\\s()"']*\\))`, 'uy');
const PICTURE_GOES_ON = `(?!${ENTITY})(?:[_~-]*[A-Za-z0-9%/#&=+@$]|\\?+[A-Za-z0-9%_=&]|\\.(?![A-Z][a-z])[A-Za-z0-9]|${SIZE}|!+[A-Za-z0-9]|\\([^\\s()"']*\\))`;
const RE_PICTURE_GOES_ON = new RegExp(PICTURE_GOES_ON, 'y');
const ENDS_IN_PICTURE = /\.(?:png|jpe?g|webp|gif|avif)$/i;
const IN_CODE = /(?:\]\(\s*<?|url\(\s*(?:["']|&quot;)?|=\s*["']?)$/i;

// Whether the address at [start, end) ends there. In Markdown, HTML and CSS
// only the closing sign ends it; in a sentence a comma after .png does too.
function addressEnds(text, start, end) {
    const inCode = IN_CODE.test(text.slice(Math.max(0, start - 12), start));
    const re = !inCode && ENDS_IN_PICTURE.test(text.slice(Math.max(start, end - 6), end)) ? RE_PICTURE_GOES_ON : GOES_ON;
    re.lastIndex = end;
    return !re.test(text);
}

const anyCase = s => s.replace(/[a-z]/g, c => `[${c}${c.toUpperCase()}]`);
const RUN = `(?:(?!${LIST}|${ENTITY})(?:\\([^\\s()"'<>]*\\)|[^\\s"'<>)\\]]))`;

// (address with brackets in it, a size like " =100x*", a title)
const RE_MD_IMAGE = /!\[((?:(?!!\[)[^\]])*)\]\(\s*(https?:\/\/(?:[^\s()"']|\([^\s()"']*\))+)(?:\s+=[*\d]+[a-z%]{0,4}x[*\d]+[a-z%]{0,4})?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/gi;
const RE_IMG = /<img(?=[\s/>])/gi;
const RE_CSS_URL = /url\(\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)'|(https?:\/\/[^)\s]+))\s*\)/gi;
// (wikis put more after the file name: x.png/revision/latest?cb=1)
const RE_BARE_IMAGE_URL = new RegExp(`${anyCase('http')}[sS]?:\\/\\/${RUN}{1,2000}\\.(?:${['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].map(anyCase).join('|')})(?:[?/#]${RUN}*|${SIZE}|(?!${PICTURE_GOES_ON}))`, 'g');

// An HTML tag as a browser reads it: a ">" or "src=" inside a value is text.
// Null when it isn't a whole tag.
const TAG_HEAD = /<([a-z][a-z0-9-]*)(?=[\s/>])/iy;
const TAG_GAP = /[\s/]*/y;
const TAG_NAME = /[^\s=>/<"'][^\s=>/<]*/y;
const TAG_EQ = /\s*=\s*/y;
const TAG_WORD = /[^\s>]*/y;
function readTag(text, start) {
    const at = (re, k) => { re.lastIndex = k; return re.exec(text); };
    const head = at(TAG_HEAD, start);
    if (!head) return null;
    const attrs = [];
    let k = start + head[0].length;
    while (k - start < 50000) {
        k += at(TAG_GAP, k)[0].length;
        if (text[k] === '>') return { start, end: k + 1, name: head[1].toLowerCase(), attrs };
        const name = at(TAG_NAME, k);
        if (!name) return null;
        k += name[0].length;
        const eq = at(TAG_EQ, k);
        if (!eq) { attrs.push({ name: name[0].toLowerCase(), value: '', start: k, end: k }); continue; }
        k += eq[0].length;
        const q = text[k];
        let from = k;
        let to;
        if (q === '"' || q === "'") {
            from++;
            to = text.indexOf(q, from);
            if (to < 0) return null;
            k = to + 1;
        } else {
            to = k + at(TAG_WORD, k)[0].length;
            k = to;
        }
        attrs.push({ name: name[0].toLowerCase(), value: text.slice(from, to), start: from, end: to });
    }
    return null;
}

function findCharactersDir(stRoot, userHandle) {
    if (!stRoot) return null;
    if (userHandle) {
        return path.join(stRoot, 'data', userHandle, 'characters');
    }
    const dataDir = path.join(stRoot, 'data');
    const defaultChars = path.join(dataDir, 'default-user', 'characters');
    if (fs.existsSync(defaultChars)) return defaultChars;
    if (!fs.existsSync(dataDir)) return null;

    let entries;
    try {
        entries = fs.readdirSync(dataDir, { withFileTypes: true });
    } catch {
        return null;
    }
    for (const d of entries) {
        if (!d.isDirectory() || d.name.startsWith('_')) continue;
        const candidate = path.join(dataDir, d.name, 'characters');
        if (fs.existsSync(candidate)) return candidate;
    }
    return null;
}

function loadPlaceholders(stRoot, extraPaths = []) {
    const candidates = [];
    if (stRoot) {
        for (const name of PLACEHOLDER_FILES) {
            candidates.push({ label: name, path: path.join(stRoot, 'public', 'img', name) });
        }
    }
    for (const p of extraPaths || []) {
        if (p) candidates.push({ label: path.basename(p), path: p });
    }

    const out = [];
    const seen = new Set();
    for (const c of candidates) {
        if (!fs.existsSync(c.path)) continue;
        const resolved = path.resolve(c.path).toLowerCase();
        if (seen.has(resolved)) continue;
        seen.add(resolved);
        try {
            const buf = fs.readFileSync(c.path);
            const fp = png.fingerprintBuffer(buf);
            if (fp.ok) {
                out.push({
                    label: c.label,
                    path: c.path,
                    idatHash: fp.idatHash,
                    dHash: fp.dHash,
                    meanRgb: fp.meanRgb,
                    stdDev: fp.stdDev,
                    width: fp.width,
                    height: fp.height,
                });
            }
        } catch {
            // Skip unreadable placeholder file.
        }
    }
    return out;
}

function cleanUrlTrailing(rawUrl) {
    let url = String(rawUrl || '').trim();
    while (url.length > 0 && /[.,;:!?]$/.test(url)) {
        url = url.slice(0, -1);
    }
    return url;
}

function buildSnippet(text, index, length) {
    const start = Math.max(0, index - 80);
    const end = Math.min(text.length, index + length + 80);
    const slice = text.slice(start, end);
    const cleaned = slice
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/\{\{[^}]*\}\}/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned.slice(0, 120);
}

function isUsableUrl(url) {
    if (!url || !/^https?:\/\//i.test(url)) return false;
    if (url.includes('{{') || url.includes('}}')) return false;
    return true;
}

function extractImageUrlsFromText(text, field, greetingIndex, out, seen) {
    if (typeof text !== 'string' || !text.includes('http')) return;
    const consumedRanges = [];
    const add = (rawUrl, alt, index, length) => {
        const url = cleanUrlTrailing(rawUrl);
        if (!isUsableUrl(url)) return;
        const key = `${field}\0${greetingIndex}\0${url}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
            url,
            field,
            greetingIndex,
            alt: String(alt || '').trim(),
            snippet: buildSnippet(text, index, length),
        });
    };

    // 1. Markdown images
    RE_MD_IMAGE.lastIndex = 0;
    let m;
    while ((m = RE_MD_IMAGE.exec(text)) !== null) {
        consumedRanges.push([m.index, m.index + m[0].length]);
        add(m[2], m[1], m.index, m[0].length);
    }

    // 2. HTML <img> tags
    RE_IMG.lastIndex = 0;
    while ((m = RE_IMG.exec(text)) !== null) {
        const tag = readTag(text, m.index);
        if (!tag) continue;
        RE_IMG.lastIndex = tag.end;
        const src = tag.attrs.find(a => a.name === 'src');
        const url = src?.value.trim() || '';
        if (!isUsableUrl(url) || url.includes('::')) continue; // (a list of addresses: below)
        consumedRanges.push([src.start, src.end]);
        add(url, tag.attrs.find(a => a.name === 'alt')?.value || '', tag.start, tag.end - tag.start);
    }

    // 3. CSS url(...)
    RE_CSS_URL.lastIndex = 0;
    while ((m = RE_CSS_URL.exec(text)) !== null) {
        const url = m[1] || m[2] || m[3];
        if (!/\.(?:png|jpe?g|webp|gif|avif)(?:\?|$)/i.test(url)) continue;
        consumedRanges.push([m.index, m.index + m[0].length]);
        add(url, '', m.index, m[0].length);
    }

    // 4. Standalone image URLs not already inside a matched range
    RE_BARE_IMAGE_URL.lastIndex = 0;
    while ((m = RE_BARE_IMAGE_URL.exec(text)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        const insideConsumed = consumedRanges.some(([rs, re]) => start >= rs && end <= re);
        if (insideConsumed || !addressEnds(text, start, start + cleanUrlTrailing(m[0]).length)) continue;
        add(m[0], '', start, m[0].length);
    }
}

function extractImageUrls(card) {
    if (!card || typeof card !== 'object') return [];
    const out = [];
    const seen = new Set();

    const textFields = ['description', 'personality', 'scenario', 'first_mes', 'creator_notes'];
    for (const f of textFields) {
        extractImageUrlsFromText(card[f], f, -1, out, seen);
    }

    if (Array.isArray(card.alternate_greetings)) {
        for (let i = 0; i < card.alternate_greetings.length; i++) {
            extractImageUrlsFromText(card.alternate_greetings[i], 'alternate_greetings', i, out, seen);
        }
    }

    if (Array.isArray(card.assets)) {
        for (let i = 0; i < card.assets.length; i++) {
            const a = card.assets[i];
            if (!a || typeof a !== 'object') continue;
            const uri = cleanUrlTrailing(a.uri);
            if (!isUsableUrl(uri)) continue;
            if (a.type && !['icon', 'background', 'user_icon', 'emotion', 'image'].includes(String(a.type).toLowerCase())) {
                continue;
            }
            const key = `assets\0${i}\0${uri}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
                url: uri,
                field: 'assets',
                greetingIndex: i,
                alt: String(a.name || a.type || '').trim(),
                snippet: String(a.name || '').trim(),
            });
        }
    }

    return out;
}

function rgbDist(a, b) {
    const dr = a[0] - b[0];
    const dg = a[1] - b[1];
    const db = a[2] - b[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
}

function sniffNonPngFormat(buf) {
    if (!buf || buf.length < 4) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'File is a JPEG saved with .png extension';
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
        return 'File is a WebP saved with .png extension';
    }
    if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'File is a GIF saved with .png extension';
    return null;
}

// A browser that hides itself from websites (Firefox's "resist fingerprinting" and
// its relatives) gives a page made-up pixels instead of the picture: 8 random
// pixels, over and over. A site or an extension that saves a card in it saves those.
function isNoisePattern(rgba) {
    const TILE = 32;
    if (rgba.length < TILE * 64) return false;
    for (let i = TILE; i < TILE * 8; i++) if (rgba[i] !== rgba[i - TILE]) return false;
    const pixels = rgba.length / 4;
    const step = Math.max(1, Math.floor(pixels / 20000));
    for (let p = 0; p < pixels; p += step) {
        const i = p * 4, t = (p % 8) * 4;
        if (rgba[i] !== rgba[t] || rgba[i + 1] !== rgba[t + 1] || rgba[i + 2] !== rgba[t + 2]) return false;
    }
    // Noise, not a drawn pattern: the 8 pixels have next to nothing in common.
    const seen = new Set();
    let jump = 0;
    for (let p = 0; p < 8; p++) {
        const i = p * 4, n = ((p + 1) % 8) * 4;
        seen.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
        jump += Math.abs(rgba[i] - rgba[n]) + Math.abs(rgba[i + 1] - rgba[n + 1]) + Math.abs(rgba[i + 2] - rgba[n + 2]);
    }
    return seen.size >= 7 && jump / 24 > 20;
}

function classifyImageStatus(buf, placeholders = [], opts = {}) {
    const minSize = opts.minSize ?? 48;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
        return { broken: true, reason: 'empty', detail: 'File is empty (0 bytes)' };
    }

    const parsed = png.parseChunks(buf);
    if (!parsed.ok) {
        let detail = parsed.error || 'Corrupt PNG';
        if (detail === 'Missing PNG signature') {
            const sniff = sniffNonPngFormat(buf);
            if (sniff) detail = sniff;
        }
        return { broken: true, reason: 'corrupt', detail };
    }

    const hash = png.idatHash(parsed);
    const decoded = png.decodePixels(parsed, opts);
    if (!decoded.ok) {
        return {
            broken: true,
            reason: 'corrupt',
            detail: decoded.error || 'Failed to decode PNG pixels',
            width: parsed.ihdr.width,
            height: parsed.ihdr.height,
        };
    }

    const { width, height, rgba } = decoded;
    const stats = png.computeVisualStats(rgba, width, height);

    if (width < minSize || height < minSize) {
        return {
            broken: true,
            reason: 'tiny',
            detail: `${width}x${height} is too small`,
            width,
            height,
            idatHash: hash,
            dHash: stats.dHash,
        };
    }

    for (const ph of placeholders || []) {
        if (hash && ph.idatHash && hash === ph.idatHash) {
            return {
                broken: true,
                reason: 'placeholder',
                detail: `Matches placeholder (${ph.label})`,
                width,
                height,
                idatHash: hash,
                dHash: stats.dHash,
            };
        }
        if (ph.dHash && ph.meanRgb && typeof ph.stdDev === 'number') {
            const ham = png.hammingHex64(stats.dHash, ph.dHash);
            const dist = rgbDist(stats.meanRgb, ph.meanRgb);
            const sdDiff = Math.abs(stats.stdDev - ph.stdDev);
            if (ham <= 4 && dist <= 25 && sdDiff <= 20) {
                return {
                    broken: true,
                    reason: 'placeholder',
                    detail: `Matches placeholder (${ph.label})`,
                    width,
                    height,
                    idatHash: hash,
                    dHash: stats.dHash,
                };
            }
        }
    }

    if (isNoisePattern(rgba)) {
        return {
            broken: true,
            reason: 'pattern',
            detail: 'The picture was replaced by a pattern of stripes or dots. A browser that hides itself from websites does this when it saves a card.',
            width,
            height,
            idatHash: hash,
            dHash: stats.dHash,
        };
    }

    if (stats.transparentRatio >= 0.98) {
        return {
            broken: true,
            reason: 'blank',
            detail: 'Image is transparent/blank',
            width,
            height,
            idatHash: hash,
            dHash: stats.dHash,
        };
    }

    if (stats.dominantRatio >= 0.985 && stats.stdDev < 3.5) {
        return {
            broken: true,
            reason: 'blank',
            detail: 'Image is a single solid color',
            width,
            height,
            idatHash: hash,
            dHash: stats.dHash,
        };
    }

    return {
        broken: false,
        reason: 'ok',
        width,
        height,
        idatHash: hash,
        dHash: stats.dHash,
    };
}

function summarizeCard(card) {
    if (!card || !card.ok) return null;
    return {
        ok: true,
        spec: card.spec,
        name: card.name,
        nickname: card.nickname,
        description: card.description,
        personality: card.personality,
        scenario: card.scenario,
        first_mes: card.first_mes,
        creator_notes: card.creator_notes,
        creator: card.creator,
        tags: card.tags,
        alternate_greetings: card.alternate_greetings,
        source: card.source,
        assets: card.assets,
        extensions: card.extensions,
    };
}

function scanCardFile(filePath, placeholders = [], opts = {}) {
    let stat;
    let buf;
    try {
        stat = fs.statSync(filePath);
        buf = fs.readFileSync(filePath);
    } catch (err) {
        return {
            file: path.basename(filePath),
            path: filePath,
            mtimeMs: 0,
            size: 0,
            status: { broken: true, reason: 'corrupt', detail: `Unreadable file: ${err.message}` },
            card: null,
            imageUrls: [],
        };
    }

    const parsed = buf.length > 0 ? png.parseChunks(buf) : null;
    const status = opts.knownStatus || classifyImageStatus(buf, placeholders, opts); // (known: only the texts are read)
    const cardRes = parsed && parsed.ok ? png.extractCardJson(parsed) : { ok: false };
    const card = cardRes.ok ? summarizeCard(cardRes) : null;
    const imageUrls = card ? extractImageUrls(card) : [];

    return {
        file: path.basename(filePath),
        path: filePath,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        status,
        card,
        imageUrls,
    };
}

// What a kept result was made with: other rules (the number) or placeholders look at each picture anew.
const RULES = 2;
const keyOf = placeholders => `${RULES}|${placeholders.map(p => p.idatHash || p.label).sort().join('|')}`;

function scanDirectory(charsDir, opts = {}) {
    const startMs = Date.now();
    const placeholders = opts.placeholders || loadPlaceholders(opts.stRoot);
    const placeholderKey = keyOf(placeholders);
    const cache = opts.cache && typeof opts.cache === 'object' ? opts.cache : {};
    const ignoreSet = opts.ignoreSet instanceof Set
        ? opts.ignoreSet
        : new Set(Array.isArray(opts.ignoreSet) ? opts.ignoreSet : []);

    let entries = [];
    if (charsDir && fs.existsSync(charsDir)) {
        try {
            entries = fs.readdirSync(charsDir, { withFileTypes: true })
                .filter(d => d.isFile() && d.name.toLowerCase().endsWith('.png'))
                .map(d => d.name)
                .sort((a, b) => a.localeCompare(b));
        } catch {
            entries = [];
        }
    }

    const nextCache = {};
    const items = [];
    const brokenItems = [];
    const linkItems = [];
    let ok = 0;
    let ignored = 0;
    let totalLinks = 0;
    let cacheHits = 0;
    let cacheMisses = 0;

    for (const file of entries) {
        const filePath = path.join(charsDir, file);
        let stat;
        try {
            stat = fs.statSync(filePath);
        } catch {
            continue;
        }

        const cached = cache[file];
        let item;
        if (
            cached
            && cached.mtimeMs === stat.mtimeMs
            && cached.size === stat.size
            && cached.placeholderKey === placeholderKey
        ) {
            item = cached.item;
            cacheHits++;
        } else {
            item = scanCardFile(filePath, placeholders, opts);
            cacheMisses++;
        }

        nextCache[file] = {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            placeholderKey,
            item,
        };

        items.push(item);

        if (item.imageUrls && item.imageUrls.length > 0) {
            linkItems.push(item);
            totalLinks += item.imageUrls.length;
        }

        if (item.status.broken) {
            if (ignoreSet.has(file)) {
                ignored++;
            } else {
                brokenItems.push(item);
            }
        } else {
            ok++;
        }
    }

    return {
        total: items.length,
        broken: brokenItems.length,
        ok,
        ignored,
        withLinks: linkItems.length,
        totalLinks,
        durationMs: Date.now() - startMs,
        cacheHits,
        cacheMisses,
        nextCache,
        items,
        brokenItems,
        linkItems,
    };
}

// The files that have to be looked at, in a thread of their own. known: file -> { mtimeMs, size, key, status } of an earlier start.
function scanInWorker(charsDir, files, opts, onItem) {
    const { Worker } = require('worker_threads');
    return new Promise((resolve, reject) => {
        const w = new Worker(path.join(__dirname, 'scan-worker.cjs'), { workerData: { charsDir, files, placeholders: opts.placeholders || loadPlaceholders(opts.stRoot) } });
        let done = false;
        const stop = () => { done = true; w.terminate(); };
        opts.signal?.addEventListener('abort', () => { if (!done) { stop(); reject(new Error('Stopped.')); } }, { once: true });
        w.on('message', m => { if (m.done) { stop(); resolve(); } else onItem(m.item); });
        w.on('error', err => { if (!done) { done = true; reject(err); } });
        w.on('exit', code => { if (!done) { done = true; reject(new Error(`The scan ended early (${code}).`)); } });
        w.unref();
    });
}

async function scanDirectoryAsync(charsDir, opts = {}, onProgress) {
    const startMs = Date.now();
    const placeholders = opts.placeholders || loadPlaceholders(opts.stRoot);
    const placeholderKey = keyOf(placeholders);
    const cache = opts.cache && typeof opts.cache === 'object' ? opts.cache : {};
    const ignoreSet = opts.ignoreSet instanceof Set
        ? opts.ignoreSet
        : new Set(Array.isArray(opts.ignoreSet) ? opts.ignoreSet : []);

    let entries = [];
    if (charsDir && fs.existsSync(charsDir)) {
        try {
            entries = fs.readdirSync(charsDir, { withFileTypes: true })
                .filter(d => d.isFile() && d.name.toLowerCase().endsWith('.png'))
                .map(d => d.name)
                .sort((a, b) => a.localeCompare(b));
        } catch {
            entries = [];
        }
    }

    const totalEntries = entries.length;
    const nextCache = {};
    const items = [];
    const brokenItems = [];
    const linkItems = [];
    let ok = 0;
    let ignored = 0;
    let totalLinks = 0;
    let cacheHits = 0;
    let cacheMisses = 0;
    let missesSinceYield = 0;

    // What is new or changed is looked at first, elsewhere.
    const fresh = new Map(), stats = new Map(), todo = [];
    for (let i = 0; i < totalEntries; i += 32) await Promise.all(entries.slice(i, i + 32).map(async f => { const st = await fs.promises.stat(path.join(charsDir, f)).catch(() => null); if (st) stats.set(f, st); }));
    const isSame = (c, st) => Boolean(c && c.mtimeMs === st.mtimeMs && c.size === st.size && c.placeholderKey === placeholderKey);
    for (const file of entries) {
        const st = stats.get(file), known = opts.known?.[file];
        if (st && !isSame(cache[file], st)) todo.push({ file, status: isSame(known, st) ? known.status : null });
    }
    if (todo.length && opts.worker !== false) {
        let bad = 0;
        try {
            await scanInWorker(charsDir, todo, { ...opts, placeholders }, item => {
                fresh.set(item.file, item);
                if (item.status.broken) bad++;
                if (typeof onProgress === 'function' && fresh.size % 8 === 0) onProgress({ done: totalEntries - todo.length + fresh.size, total: totalEntries, broken: bad });
            });
        } catch (err) {
            if (opts.signal?.aborted) throw err; // (no thread to be had: the slow way, here)
        }
    }

    for (let idx = 0; idx < totalEntries; idx++) {
        const file = entries[idx];
        const filePath = path.join(charsDir, file);
        const stat = stats.get(file);
        if (!stat) continue;

        const cached = cache[file];
        let item;
        if (isSame(cached, stat)) {
            item = cached.item;
            cacheHits++;
        } else {
            item = fresh.get(file);
            cacheMisses++;
            if (!item) { item = scanCardFile(filePath, placeholders, opts); missesSinceYield++; }
        }

        nextCache[file] = {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            placeholderKey,
            item,
        };

        items.push(item);

        if (item.imageUrls && item.imageUrls.length > 0) {
            linkItems.push(item);
            totalLinks += item.imageUrls.length;
        }

        if (item.status.broken) {
            if (ignoreSet.has(file)) {
                ignored++;
            } else {
                brokenItems.push(item);
            }
        } else {
            ok++;
        }

        if (missesSinceYield >= 8) {
            missesSinceYield = 0;
            if (typeof onProgress === 'function') {
                onProgress({ done: idx + 1, total: totalEntries, broken: brokenItems.length });
            }
            await new Promise(resolve => setImmediate(resolve));
        }
    }

    if (typeof onProgress === 'function') {
        onProgress({ done: items.length, total: totalEntries, broken: brokenItems.length });
    }

    return {
        total: items.length,
        broken: brokenItems.length,
        ok,
        ignored,
        withLinks: linkItems.length,
        totalLinks,
        durationMs: Date.now() - startMs,
        cacheHits,
        cacheMisses,
        nextCache,
        items,
        brokenItems,
        linkItems,
    };
}

module.exports = {
    addressEnds,
    readTag,
    PLACEHOLDER_FILES,
    findCharactersDir,
    loadPlaceholders,
    extractImageUrls,
    classifyImageStatus,
    scanCardFile,
    scanDirectory,
    scanDirectoryAsync,
    scanInWorker,
};
