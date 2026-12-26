'use strict';

const net = require('net');

const USER_AGENT = 'SillyTavernDesktop-SceneAtmosphere/0.1 (+https://github.com/Lab-Fox/sillytavern-desktop)';
const VIDEO_EXT_RE = /\.(?:mp4|webm|zip|swf|gifv)(?:\?|$)/i;
const DEFAULT_SOURCES = ['wallhaven', 'safebooru', 'konachan'];
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const LANDSCAPE_RATIO_MIN = 1.15;

const TAG_ALIASES = {
    konachan: {
        scenery: 'landscape',
        silver_hair: 'gray_hair',
        indoors: 'interior',
        science_fiction: 'sci-fi',
        east_asian_architecture: 'torii',
    },
    safebooru: {
        dark_fantasy: 'fantasy',
        science_fiction: 'sci-fi',
    },
};

const DROPPED_TAGS = {
    konachan: new Set(['no_humans', '1girl', '1boy', 'multiple_girls', 'multiple_boys', 'couple', 'dark_fantasy', 'science_fiction', 'interior']),
};

function isBlockedIpv4(ip) {
    const parts = ip.split('.').map(n => Number(n));
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
}

function isBlockedHost(hostname) {
    if (!hostname || typeof hostname !== 'string') return true;
    let host = hostname.trim().toLowerCase();
    if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
    if (!host) return true;
    if (
        host === 'localhost'
        || host.endsWith('.localhost')
        || host.endsWith('.local')
        || host.endsWith('.internal')
        || host === '0.0.0.0'
        || host === '::1'
        || host === '::'
    ) {
        return true;
    }

    const ver = net.isIP(host);
    if (ver === 4) return isBlockedIpv4(host);
    if (ver === 6) {
        const mappedDotted = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(host);
        if (mappedDotted) return isBlockedIpv4(mappedDotted[1]);
        const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host);
        if (mappedHex) {
            const hi = parseInt(mappedHex[1], 16);
            const lo = parseInt(mappedHex[2], 16);
            return isBlockedIpv4(`${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`);
        }
        if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(host)) return true;
        if (/^fe[89ab][0-9a-f]:/i.test(host)) return true;
        return false;
    }
    return false;
}

function validatePublicHttpUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL(String(rawUrl || ''));
    } catch {
        return { ok: false, error: 'Invalid URL' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: `Blocked protocol: ${parsed.protocol}` };
    }
    if (isBlockedHost(parsed.hostname)) {
        return { ok: false, error: `Blocked host: ${parsed.hostname}` };
    }
    return { ok: true, url: parsed };
}

function combineSignals(timeoutMs, externalSignal) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
    const onAbort = () => ctrl.abort(externalSignal.reason || new Error('Aborted'));
    if (externalSignal) {
        if (externalSignal.aborted) {
            clearTimeout(timer);
            ctrl.abort(externalSignal.reason || new Error('Aborted'));
        } else {
            externalSignal.addEventListener('abort', onAbort, { once: true });
        }
    }
    const cleanup = () => {
        clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
    };
    return { signal: ctrl.signal, cleanup };
}

function createHostRateLimiter() {
    const nextAllowed = new Map();
    return {
        async waitForUrl(rawUrl, minIntervalMs = 400, signal) {
            if (!minIntervalMs || minIntervalMs <= 0) return;
            let host = '';
            try {
                host = new URL(String(rawUrl)).hostname.toLowerCase();
            } catch {
                return;
            }
            const now = Date.now();
            const target = nextAllowed.get(host) || 0;
            const waitMs = target - now;
            nextAllowed.set(host, Math.max(now, target) + minIntervalMs);
            if (waitMs <= 0) return;
            await new Promise((resolve, reject) => {
                if (signal?.aborted) return reject(signal.reason || new Error('Aborted'));
                const onAbort = () => {
                    clearTimeout(timer);
                    reject(signal.reason || new Error('Aborted'));
                };
                const timer = setTimeout(() => {
                    if (signal) signal.removeEventListener('abort', onAbort);
                    resolve();
                }, waitMs);
                if (signal) signal.addEventListener('abort', onAbort, { once: true });
            });
        },
    };
}

const defaultRateLimiter = createHostRateLimiter();

async function safeFetch(url, opts = {}) {
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const timeoutMs = opts.timeoutMs ?? 12000;
    const maxRedirects = opts.maxRedirects ?? 5;
    const { signal, cleanup } = combineSignals(timeoutMs, opts.signal);

    try {
        let currentUrl = String(url || '');
        for (let hop = 0; hop <= maxRedirects; hop++) {
            const check = validatePublicHttpUrl(currentUrl);
            if (!check.ok) {
                return { ok: false, status: 0, reason: 'blocked', error: check.error };
            }
            const res = await fetchImpl(check.url.href, {
                method: opts.method || 'GET',
                redirect: 'manual',
                signal,
                headers: {
                    'User-Agent': USER_AGENT,
                    ...(opts.headers || {}),
                },
            });
            if (REDIRECT_STATUSES.has(res.status)) {
                const loc = res.headers?.get?.('location');
                try { await res.body?.cancel?.(); } catch {}
                if (!loc) {
                    return { ok: false, status: res.status, reason: 'http-error', error: `Redirect ${res.status} without Location` };
                }
                if (hop === maxRedirects) {
                    return { ok: false, status: res.status, reason: 'redirect-loop', error: 'Too many redirects' };
                }
                currentUrl = new URL(loc, check.url.href).href;
                continue;
            }
            return { ok: true, res, finalUrl: check.url.href };
        }
        return { ok: false, status: 0, reason: 'redirect-loop', error: 'Too many redirects' };
    } catch (err) {
        const msg = String(err?.message || err || '');
        if (err?.name === 'AbortError' || /timeout|aborted/i.test(msg)) {
            return { ok: false, status: 0, reason: 'timeout', error: msg || 'Timed out' };
        }
        return { ok: false, status: 0, reason: 'network', error: msg || 'Network error' };
    } finally {
        cleanup();
    }
}

function classifyHttpError(status) {
    if (status === 429) return { reason: 'rate-limited', error: 'Rate limited (HTTP 429)' };
    if (status >= 500) return { reason: 'server-error', error: `Server error (HTTP ${status})` };
    return { reason: 'http-error', error: `HTTP ${status}` };
}

async function fetchJson(url, opts = {}) {
    const wrapped = await safeFetch(url, {
        ...opts,
        headers: { Accept: 'application/json', ...(opts.headers || {}) },
    });
    if (!wrapped.ok) {
        return { ok: false, status: wrapped.status, reason: wrapped.reason, error: wrapped.error };
    }
    const { res } = wrapped;
    if (!res.ok) {
        const errInfo = classifyHttpError(res.status);
        return { ok: false, status: res.status, ...errInfo };
    }
    try {
        const text = await res.text();
        return { ok: true, status: res.status, data: JSON.parse(text) };
    } catch (err) {
        return { ok: false, status: res.status, reason: 'invalid-json', error: `Invalid JSON: ${err.message}` };
    }
}

function sniffImageType(buf) {
    if (!buf || buf.length < 4) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
    return null;
}

async function fetchImageBuffer(url, opts = {}) {
    const maxBytes = opts.maxBytes ?? (20 * 1024 * 1024);
    const wrapped = await safeFetch(url, {
        ...opts,
        timeoutMs: opts.timeoutMs ?? 15000,
        headers: { Accept: 'image/png,image/jpeg,image/webp,image/gif,image/*;q=0.8', ...(opts.headers || {}) },
    });
    if (!wrapped.ok) {
        return { ok: false, status: wrapped.status, reason: wrapped.reason, error: wrapped.error };
    }
    const { res } = wrapped;
    if (!res.ok) {
        const errInfo = classifyHttpError(res.status);
        return { ok: false, status: res.status, ...errInfo };
    }

    const headerCt = String(res.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
    const contentLen = Number(res.headers?.get?.('content-length') || 0);
    if (contentLen > maxBytes) {
        try { await res.body?.cancel?.(); } catch {}
        return { ok: false, status: res.status, reason: 'too-large', error: `Image exceeds max size (${contentLen} bytes)` };
    }

    let buffer;
    try {
        if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
            const chunks = [];
            let total = 0;
            for await (const chunk of res.body) {
                const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                total += b.length;
                if (total > maxBytes) {
                    return { ok: false, status: res.status, reason: 'too-large', error: `Image exceeds max size (>${maxBytes} bytes)` };
                }
                chunks.push(b);
            }
            buffer = Buffer.concat(chunks);
        } else {
            const ab = await res.arrayBuffer();
            if (ab.byteLength > maxBytes) {
                return { ok: false, status: res.status, reason: 'too-large', error: `Image exceeds max size (${ab.byteLength} bytes)` };
            }
            buffer = Buffer.from(ab);
        }
    } catch (err) {
        return { ok: false, status: res.status, reason: 'network', error: err?.message || String(err) };
    }

    const sniffed = sniffImageType(buffer);
    if (!headerCt.startsWith('image/') && !sniffed) {
        return { ok: false, status: res.status, reason: 'not-image', error: `Response is not an image (${headerCt || 'unknown'})` };
    }
    return {
        ok: true,
        buffer,
        contentType: headerCt.startsWith('image/') ? headerCt : sniffed,
        bytes: buffer.length,
    };
}

function mapTags(tags, providerId) {
    const alias = TAG_ALIASES[providerId] || {};
    const drop = DROPPED_TAGS[providerId] || null;
    const out = [];
    const seen = new Set();
    for (const raw of tags) {
        const norm = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
        if (!norm) continue;
        if (drop && drop.has(norm)) continue;
        const mapped = alias[norm] || norm;
        if (drop && drop.has(mapped)) continue;
        if (seen.has(mapped)) continue;
        seen.add(mapped);
        out.push(mapped);
    }
    return out;
}

function dedupeWords(str, maxWords = 4) {
    const out = [];
    const seen = new Set();
    for (const w of String(str || '').replace(/[^\w\s-]/g, ' ').split(/\s+/)) {
        const clean = w.trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        out.push(clean);
        if (out.length >= maxWords) break;
    }
    return out.join(' ');
}

function buildSceneryQuery(sceneOrChips, customQuery = '') {
    const custom = String(customQuery || '').trim();
    const activeChips = Array.isArray(sceneOrChips)
        ? sceneOrChips.filter(c => c && c.active !== false)
        : (Array.isArray(sceneOrChips?.sceneryChips) ? sceneOrChips.sceneryChips.filter(c => c && c.active) : []);

    const booruQueries = [];
    if (custom) {
        const cTags = custom.toLowerCase().replace(/[^\w\s-]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 3);
        if (cTags.length > 0) {
            booruQueries.push(['scenery', ...cTags.filter(t => t !== 'scenery')].slice(0, 4));
            if (cTags.length >= 2) booruQueries.push(cTags.slice(0, 2));
        }
    }

    const chipTags = activeChips.map(c => c.booruTag || c.label).filter(Boolean);
    if (chipTags.length > 0) {
        const withScenery = chipTags.includes('scenery') ? chipTags : ['scenery', ...chipTags];
        if (withScenery.length >= 3) booruQueries.push(withScenery.slice(0, 4));
        if (withScenery.length >= 2) booruQueries.push(withScenery.slice(0, 2));
    }

    // Dedupe booruQueries
    const uniqueBooru = [];
    const seenB = new Set();
    for (const q of booruQueries) {
        const key = q.join(' ');
        if (!key || seenB.has(key)) continue;
        seenB.add(key);
        uniqueBooru.push(q);
    }

    const webExcluded = new Set(['scenery', 'no humans', 'no_humans', 'indoors']);
    const rawTerms = custom
        ? custom
        : activeChips
            .map(c => String(c.webTerm || c.label || '').trim())
            .filter(t => t && !webExcluded.has(t.toLowerCase()))
            .join(' ');

    const cleanedTerms = dedupeWords(rawTerms.replace(/\b(?:anime|scenery|background|landscape|illustration|interior)\b/gi, ' '), 4);
    const generalQuery = cleanedTerms || 'medieval castle';
    const wallhavenQuery = cleanedTerms || 'anime scenery';

    return {
        booruQueries: uniqueBooru.length > 0 ? uniqueBooru : [['scenery', 'no_humans']],
        wallhavenQuery,
        generalQuery,
    };
}

function isLandscape(w, h, minW = 640) {
    const nw = Number(w) || 0;
    const nh = Number(h) || 0;
    if (nw < minW || nh <= 0) return false;
    return nw >= nh * LANDSCAPE_RATIO_MIN;
}

function makeItem({ source, sourceLabel, rawId, title = '', thumbUrl = '', imageUrl = '', fullUrl = '', pageUrl = '', width = 0, height = 0, score = 0 }) {
    const cleanImg = imageUrl || fullUrl || thumbUrl;
    return {
        id: `${source}:${rawId}`,
        source,
        sourceLabel,
        title: String(title || ''),
        thumbUrl: thumbUrl || cleanImg,
        imageUrl: cleanImg,
        fullUrl: fullUrl || cleanImg,
        pageUrl: String(pageUrl || ''),
        width: Number(width) || 0,
        height: Number(height) || 0,
        score: Number(score) || 0,
    };
}

function makeProvider(id, label, defaultEnabled, minIntervalMs, search) {
    return { id, label, defaultEnabled, minIntervalMs, search };
}

const PROVIDERS = {
    wallhaven: makeProvider('wallhaven', 'Wallhaven', true, 500, async (qBundle, opts = {}) => {
        const limit = Math.max(1, Math.min(24, opts.limit ?? 12));
        const style = opts.style || 'anime';
        const allowNsfw = opts.rating === 'nsfw';
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const categories = style === 'anime' ? '010' : '110';
        const purity = allowNsfw ? '110' : '100';

        const words = String(qBundle.wallhavenQuery || '').split(/\s+/).filter(Boolean);
        const candidates = [words.join(' ')];
        if (words.length > 2) candidates.push(words.slice(0, 2).join(' '));
        if (words.length === 0) return { ok: true, results: [], queryUsed: '' };

        const results = [];
        const used = [];
        let lastErr = null;
        for (const q of candidates) {
            if (results.length > 0) break;
            const url = `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&categories=${categories}&purity=${purity}&ratios=16x9,16x10,21x9&atleast=1280x720&sorting=relevance`;
            await limiter.waitForUrl(url, 500, opts.signal);
            used.push(q);
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastErr = res;
                continue;
            }
            const items = Array.isArray(res.data?.data) ? res.data.data : [];
            for (const p of items) {
                if (!p || !p.path || VIDEO_EXT_RE.test(p.path)) continue;
                results.push(makeItem({
                    source: 'wallhaven',
                    sourceLabel: 'Wallhaven',
                    rawId: p.id,
                    title: p.resolution || '',
                    thumbUrl: p.thumbs?.large || p.thumbs?.small || p.path,
                    imageUrl: p.path,
                    fullUrl: p.path,
                    pageUrl: p.url || '',
                    width: p.dimension_x,
                    height: p.dimension_y,
                    score: Number(p.favorites) || 0,
                }));
                if (results.length >= limit) break;
            }
        }
        if (results.length === 0 && lastErr) {
            return { ok: false, results: [], reason: lastErr.reason, error: lastErr.error, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    safebooru: makeProvider('safebooru', 'Safebooru', true, 400, async (qBundle, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 12));
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const queries = [];
        const seenQ = new Set();
        for (const raw of qBundle.booruQueries || []) {
            const mapped = mapTags(raw, 'safebooru');
            const key = mapped.join(' ');
            if (!key || seenQ.has(key)) continue;
            seenQ.add(key);
            queries.push(mapped);
        }
        const attempts = queries.slice(0, 2);
        const apiLimit = Math.min(40, Math.max(limit * 3, 20));
        const target = Math.min(6, limit);
        const results = [];
        const seenIds = new Set();
        const used = [];
        let lastErr = null;

        for (const tags of attempts) {
            if (results.length >= target) break;
            const url = `https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&limit=${apiLimit}&tags=${encodeURIComponent(tags.join(' '))}`;
            await limiter.waitForUrl(url, 400, opts.signal);
            used.push(tags.join(' '));
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastErr = res;
                continue;
            }
            const posts = Array.isArray(res.data) ? res.data : [];
            for (const post of posts) {
                if (!post || seenIds.has(post.id)) continue;
                if (!isLandscape(post.width, post.height, 640)) continue;
                const fileUrl = post.file_url || (post.directory && post.image ? `https://safebooru.org/images/${post.directory}/${post.image}` : '');
                if (!fileUrl || VIDEO_EXT_RE.test(fileUrl)) continue;
                const imageUrl = post.sample_url || fileUrl;
                const thumbUrl = post.preview_url
                    || (post.directory && post.image
                        ? `https://safebooru.org/thumbnails/${post.directory}/thumbnail_${String(post.image).replace(/\.[^.]+$/, '.jpg')}`
                        : imageUrl);
                seenIds.add(post.id);
                results.push(makeItem({
                    source: 'safebooru',
                    sourceLabel: 'Safebooru',
                    rawId: post.id,
                    title: `${post.width}×${post.height}`,
                    thumbUrl,
                    imageUrl,
                    fullUrl: fileUrl,
                    pageUrl: `https://safebooru.org/index.php?page=post&s=view&id=${post.id}`,
                    width: post.width,
                    height: post.height,
                    score: Number(post.score) || 0,
                }));
                if (results.length >= limit) break;
            }
        }
        if (results.length === 0 && lastErr) {
            return { ok: false, results: [], reason: lastErr.reason, error: lastErr.error, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    konachan: makeProvider('konachan', 'Konachan', true, 400, async (qBundle, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 12));
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const mapped = [];
        const seenQ = new Set();
        for (const raw of qBundle.booruQueries || []) {
            const tags = mapTags(raw, 'konachan').slice(0, 3);
            const key = tags.join(' ');
            if (!key || seenQ.has(key)) continue;
            seenQ.add(key);
            mapped.push(tags);
        }
        const rankLen = len => (len === 2 ? 0 : len === 1 ? 1 : 2);
        mapped.sort((a, b) => rankLen(a.length) - rankLen(b.length));
        const attempts = mapped.slice(0, 2);
        if (attempts.length > 0 && !attempts.some(q => q.length === 1)) {
            const first = attempts[0];
            const single = first.find(t => t !== 'landscape') || first[first.length - 1];
            if (single) attempts.push([single]);
        }

        const apiLimit = Math.min(40, Math.max(limit * 3, 20));
        const target = Math.min(6, limit);
        const results = [];
        const seenIds = new Set();
        const used = [];
        let lastErr = null;

        for (const tags of attempts) {
            if (results.length >= target) break;
            const url = `https://konachan.net/post.json?limit=${apiLimit}&tags=${encodeURIComponent(tags.join(' '))}`;
            await limiter.waitForUrl(url, 400, opts.signal);
            used.push(tags.join(' '));
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastErr = res;
                continue;
            }
            const posts = Array.isArray(res.data) ? res.data : [];
            for (const post of posts) {
                if (!post || seenIds.has(post.id)) continue;
                if (!isLandscape(post.width, post.height, 800)) continue;
                const fullUrl = post.file_url || '';
                if (!fullUrl || VIDEO_EXT_RE.test(fullUrl)) continue;
                const imageUrl = post.sample_url || post.jpeg_url || fullUrl;
                const thumbUrl = post.preview_url || imageUrl;
                seenIds.add(post.id);
                results.push(makeItem({
                    source: 'konachan',
                    sourceLabel: 'Konachan',
                    rawId: post.id,
                    title: `${post.width}×${post.height}`,
                    thumbUrl,
                    imageUrl,
                    fullUrl,
                    pageUrl: `https://konachan.net/post/show/${post.id}`,
                    width: post.width,
                    height: post.height,
                    score: Number(post.score) || 0,
                }));
                if (results.length >= limit) break;
            }
        }
        if (results.length === 0 && lastErr) {
            return { ok: false, results: [], reason: lastErr.reason, error: lastErr.error, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    wikimedia: makeProvider('wikimedia', 'Wikimedia Commons', false, 400, async (qBundle, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 12));
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const q = String(qBundle.generalQuery || '').trim();
        if (!q) return { ok: true, results: [], queryUsed: '' };

        const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=${Math.min(20, limit * 2)}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=480&format=json`;
        await limiter.waitForUrl(url, 400, opts.signal);
        const res = await fetchJson(url, opts);
        if (!res.ok) {
            return { ok: false, results: [], reason: res.reason, error: res.error, queryUsed: q };
        }
        const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
        const pages = Object.values(res.data?.query?.pages || {});
        const results = [];
        for (const page of pages) {
            const ii = page?.imageinfo?.[0];
            if (!ii || !ii.url || !allowedMime.has(String(ii.mime || '').toLowerCase())) continue;
            if (!isLandscape(ii.width, ii.height, 800)) continue;
            results.push(makeItem({
                source: 'wikimedia',
                sourceLabel: 'Wikimedia Commons',
                rawId: page.pageid || page.title,
                title: String(page.title || '').replace(/^File:/i, ''),
                thumbUrl: ii.thumburl || ii.url,
                imageUrl: ii.url,
                fullUrl: ii.url,
                pageUrl: ii.descriptionurl || ii.url,
                width: ii.width,
                height: ii.height,
                score: 0,
            }));
            if (results.length >= limit) break;
        }
        return { ok: true, results, queryUsed: q };
    }),
};

function sortByAspectAndScore(items) {
    const target = 16 / 9;
    return items.slice().sort((a, b) => {
        const aDiff = (a.width > 0 && a.height > 0) ? Math.abs((a.width / a.height) - target) : 1;
        const bDiff = (b.width > 0 && b.height > 0) ? Math.abs((b.width / b.height) - target) : 1;
        const aClose = aDiff <= 0.35 ? 1 : 0;
        const bClose = bDiff <= 0.35 ? 1 : 0;
        if (aClose !== bClose) return bClose - aClose;
        return (b.score || 0) - (a.score || 0);
    });
}

function normUrlKey(url) {
    return String(url || '').trim().toLowerCase().replace(/^http:/, 'https:');
}

async function searchBackgrounds(sceneOrChips, opts = {}) {
    const startMs = Date.now();
    const qBundle = buildSceneryQuery(sceneOrChips, opts.customQuery || '');
    const requested = Array.isArray(opts.sources) && opts.sources.length > 0 ? opts.sources : DEFAULT_SOURCES;
    const activeIds = requested.filter(id => Object.prototype.hasOwnProperty.call(PROVIDERS, id));
    const limitPerSource = opts.limitPerSource ?? opts.limit ?? 10;
    const rateLimiter = opts.rateLimiter || createHostRateLimiter();

    const bySource = {};
    const queues = [];

    const settled = await Promise.all(activeIds.map(async id => {
        try {
            const res = await PROVIDERS[id].search(qBundle, {
                ...opts,
                limit: limitPerSource,
                rateLimiter,
            });
            const list = Array.isArray(res?.results) ? sortByAspectAndScore(res.results) : [];
            bySource[id] = {
                ok: Boolean(res?.ok),
                count: list.length,
                reason: res?.reason || '',
                error: res?.error || '',
                queryUsed: res?.queryUsed || '',
            };
            return list;
        } catch (err) {
            bySource[id] = {
                ok: false,
                count: 0,
                reason: 'error',
                error: err?.message || String(err),
                queryUsed: '',
            };
            return [];
        }
    }));

    for (const list of settled) {
        if (list.length > 0) queues.push(list);
    }

    const results = [];
    const seenUrls = new Set();
    const cursors = queues.map(() => 0);
    let addedAny = true;
    while (addedAny) {
        addedAny = false;
        for (let qIdx = 0; qIdx < queues.length; qIdx++) {
            const q = queues[qIdx];
            while (cursors[qIdx] < q.length) {
                const item = q[cursors[qIdx]++];
                const k1 = normUrlKey(item.imageUrl);
                const k2 = normUrlKey(item.thumbUrl);
                if ((k1 && seenUrls.has(k1)) || (k2 && seenUrls.has(k2))) continue;
                if (k1) seenUrls.add(k1);
                if (k2) seenUrls.add(k2);
                results.push(item);
                addedAny = true;
                break;
            }
        }
    }

    return {
        results,
        bySource,
        totalMs: Date.now() - startMs,
        queriesUsed: qBundle,
    };
}

module.exports = {
    USER_AGENT,
    DEFAULT_SOURCES,
    PROVIDERS,
    isBlockedHost,
    validatePublicHttpUrl,
    createHostRateLimiter,
    safeFetch,
    fetchJson,
    fetchImageBuffer,
    buildSceneryQuery,
    searchBackgrounds,
};
