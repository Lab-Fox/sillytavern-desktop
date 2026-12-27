'use strict';

const net = require('net');

const USER_AGENT = 'SillyTavernDesktop-CardImageFixer/0.1 (+https://github.com/Lab-Fox/sillytavern-desktop)';
const VIDEO_EXT_RE = /\.(?:mp4|webm|zip|swf|gifv)(?:\?|$)/i;
const DEFAULT_SOURCES = ['chub', 'safebooru', 'wallhaven', 'danbooru', 'konachan'];

const TAG_ALIASES = {
    danbooru: {
        silver_hair: 'grey_hair',
        cat_girl: 'cat_ears',
        fox_girl: 'fox_ears',
        wolf_girl: 'wolf_ears',
        bunny_girl: 'rabbit_ears',
        dragon_girl: 'dragon_horns',
        dark_fantasy: 'fantasy',
        neon_lights: 'neon_lights',
    },
    konachan: {
        silver_hair: 'gray_hair',
        scenery: 'landscape',
        cityscape: 'cityscape',
        school_uniform: 'school_uniform',
        yellow_eyes: 'yellow_eyes',
    },
    yandere: {
        silver_hair: 'gray_hair',
        scenery: 'landscape',
        cityscape: 'cityscape',
        school_uniform: 'school_uniform',
        yellow_eyes: 'yellow_eyes',
    },
    safebooru: {
        dark_fantasy: 'fantasy',
        science_fiction: 'sci-fi',
    },
};

const DROPPED_TAGS = {
    konachan: new Set(['1girl', '1boy', 'multiple_girls', 'multiple_boys', 'couple', 'no_humans', 'dark_fantasy', 'science_fiction']),
    yandere: new Set(['1girl', '1boy', 'multiple_girls', 'multiple_boys', 'couple', 'no_humans', 'dark_fantasy', 'science_fiction']),
};

function mapTagsForProvider(tags, providerId) {
    if (!Array.isArray(tags)) return [];
    const aliasMap = TAG_ALIASES[providerId] || {};
    const dropSet = DROPPED_TAGS[providerId] || null;
    const out = [];
    const seen = new Set();

    for (const raw of tags) {
        const norm = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
        if (!norm) continue;
        if (dropSet && dropSet.has(norm)) continue;
        const mapped = aliasMap[norm] || norm;
        if (dropSet && dropSet.has(mapped)) continue;
        if (seen.has(mapped)) continue;
        seen.add(mapped);
        out.push(mapped);
    }
    return out;
}

function isBlockedIpv4(ip) {
    const parts = ip.split('.').map(n => Number(n));
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
        return true;
    }
    const [a, b] = parts;
    if (a === 0) return true;                          // 0.0.0.0/8
    if (a === 10) return true;                         // 10.0.0.0/8
    if (a === 127) return true;                        // 127.0.0.0/8
    if (a === 169 && b === 254) return true;           // 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12
    if (a === 192 && b === 168) return true;           // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    return false;
}

function isBlockedHost(hostname) {
    if (!hostname || typeof hostname !== 'string') return true;
    let host = hostname.trim().toLowerCase();
    if (host.startsWith('[') && host.endsWith(']')) {
        host = host.slice(1, -1);
    }
    host = host.replace(/\.+$/, ''); // ("localhost." is localhost)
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

    const ipVer = net.isIP(host);
    if (ipVer === 4) {
        return isBlockedIpv4(host);
    }
    if (ipVer === 6) {
        // IPv4-mapped IPv6 in dotted form: ::ffff:127.0.0.1
        const mappedDotted = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(host);
        if (mappedDotted) {
            return isBlockedIpv4(mappedDotted[1]);
        }
        // IPv4-mapped IPv6 in hex form: ::ffff:7f00:1
        const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host);
        if (mappedHex) {
            const hi = parseInt(mappedHex[1], 16);
            const lo = parseInt(mappedHex[2], 16);
            const ipv4 = `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
            return isBlockedIpv4(ipv4);
        }
        // Unique local fc00::/7 (fc.. or fd..)
        if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(host)) return true;
        // Link-local fe80::/10 (fe8., fe9., fea., feb.)
        if (/^fe[89ab][0-9a-f]:/i.test(host)) return true;
        return false;
    }
    return false;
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

function createRateLimiter() {
    const nextAllowed = new Map();
    return {
        async wait(providerId, minIntervalMs, signal) {
            if (!minIntervalMs || minIntervalMs <= 0) return;
            const now = Date.now();
            const target = nextAllowed.get(providerId) || 0;
            const waitMs = target - now;
            nextAllowed.set(providerId, Math.max(now, target) + minIntervalMs);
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

const defaultRateLimiter = createRateLimiter();

// A fetch that looks at every address on the way: a public one may send us on
// into the home network.
async function fetchChecked(fetchImpl, url, init = {}) {
    let at = new URL(url);
    for (let hops = 0; ; hops++) {
        if ((at.protocol !== 'http:' && at.protocol !== 'https:') || isBlockedHost(at.hostname)) {
            throw Object.assign(new Error(`Blocked host: ${at.hostname}`), { code: 'BLOCKED_HOST' });
        }
        let res;
        try {
            res = await fetchImpl(at.href, { ...init, redirect: 'manual' });
        } catch (err) {
            throw Object.assign(new Error(err?.message || String(err)), { name: err?.name || 'Error', code: err?.code || err?.cause?.code, host: at.hostname });
        }
        let to = [301, 302, 303, 307, 308].includes(res.status) ? res.headers?.get?.('location') : null;
        if (to && /[\x80-\xff]/.test(to)) { // (headers arrive as latin1)
            const utf8 = Buffer.from(to, 'latin1').toString('utf8');
            if (!utf8.includes('\ufffd')) to = utf8;
        }
        if (!to) return { res, url: at };
        try { await res.body?.cancel?.(); } catch {}
        if (hops >= 5) throw new Error('Too many redirects');
        at = new URL(to, at);
    }
}

async function fetchJson(url, opts = {}) {
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const timeoutMs = opts.timeoutMs ?? 10000;
    const { signal, cleanup } = combineSignals(timeoutMs, opts.signal);
    try {
        const res = await fetchImpl(url, {
            signal,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'application/json',
                ...(opts.headers || {}),
            },
        });
        const status = res.status;
        if (!res.ok) {
            return { ok: false, status, error: `HTTP ${status}` };
        }
        const text = await res.text();
        try {
            const data = JSON.parse(text);
            return { ok: true, status, data };
        } catch (err) {
            return { ok: false, status, error: `Invalid JSON: ${err.message}` };
        }
    } catch (err) {
        return { ok: false, status: 0, error: err?.message || String(err) };
    } finally {
        cleanup();
    }
}

function sniffImageType(buf) {
    if (!buf || buf.length < 4) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
    if (buf.length >= 12 && /^ftyp(?:avif|avis|mif1)$/.test(buf.subarray(4, 12).toString('latin1'))) return 'image/avif';
    if (buf.length >= 12 && buf[0] === 0x42 && buf[1] === 0x4d && buf.readUInt32LE(6) === 0) return 'image/bmp';
    return null;
}

async function fetchImageBuffer(url, opts = {}) {
    let parsedUrl;
    try {
        parsedUrl = new URL(url);
    } catch {
        return { ok: false, error: 'Invalid URL' };
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return { ok: false, error: 'Only http/https URLs are allowed' };
    }
    if (isBlockedHost(parsedUrl.hostname)) {
        return { ok: false, error: `Blocked host: ${parsedUrl.hostname}` };
    }

    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const maxBytes = opts.maxBytes ?? (20 * 1024 * 1024);
    const timeoutMs = opts.timeoutMs ?? 15000;
    const { signal, cleanup } = combineSignals(timeoutMs, opts.signal);

    try {
        const { res } = await fetchChecked(fetchImpl, parsedUrl.href, {
            signal,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'image/png,image/jpeg,image/webp,image/gif,image/*;q=0.8',
                ...(opts.headers || {}),
            },
        });
        if (!res.ok) {
            return { ok: false, status: res.status, error: `HTTP ${res.status}` };
        }

        const headerCt = String(res.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
        const contentLen = Number(res.headers?.get?.('content-length') || 0);
        if (contentLen > maxBytes) {
            return { ok: false, status: res.status, error: `Image exceeds max size (${contentLen} bytes)` };
        }

        let buffer;
        if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
            const chunks = [];
            let total = 0;
            for await (const chunk of res.body) {
                const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                total += b.length;
                if (total > maxBytes) {
                    return { ok: false, status: res.status, error: `Image exceeds max size (>${maxBytes} bytes)` };
                }
                chunks.push(b);
            }
            buffer = Buffer.concat(chunks);
        } else {
            const ab = await res.arrayBuffer();
            if (ab.byteLength > maxBytes) {
                return { ok: false, status: res.status, error: `Image exceeds max size (${ab.byteLength} bytes)` };
            }
            buffer = Buffer.from(ab);
        }

        const sniffed = sniffImageType(buffer);
        if (!headerCt.startsWith('image/') && !sniffed) {
            return { ok: false, status: res.status, error: `Response is not an image (${headerCt || 'unknown'})` };
        }

        return {
            ok: true,
            buffer,
            contentType: headerCt.startsWith('image/') ? headerCt : sniffed,
            bytes: buffer.length,
        };
    } catch (err) {
        return { ok: false, status: 0, error: err?.message || String(err) };
    } finally {
        cleanup();
    }
}

function makeItem({
    source, sourceLabel, rawId, title = '', thumbUrl = '', imageUrl = '', fullUrl = '',
    pageUrl = '', width = 0, height = 0, rating = 'safe', exactMatch = false, score = 0, tags = [],
}) {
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
        rating,
        exactMatch: Boolean(exactMatch),
        score: Number(score) || 0,
        tags: Array.isArray(tags) ? tags : [],
    };
}

function splitTagString(tagStr) {
    return String(tagStr || '').trim().split(/\s+/).filter(Boolean);
}

function dedupeQueryArrays(list) {
    const out = [];
    const seen = new Set();
    for (const arr of list) {
        if (!arr || arr.length === 0) continue;
        const key = arr.join(' ');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(arr);
    }
    return out;
}

function buildWallhavenQuery(plan, customQuery) {
    if (customQuery && String(customQuery).trim()) {
        return String(customQuery).trim();
    }
    const excluded = new Set(['girl', 'boy', 'scenery', 'no humans', 'anime girls', 'anime boys']);
    const activeChips = Array.isArray(plan?.chips) ? plan.chips.filter(c => c && c.active) : [];
    const terms = activeChips
        .map(c => String(c.webTerm || c.label || '').trim())
        .filter(t => t && !excluded.has(t.toLowerCase()))
        .slice(0, 4);
    if (terms.length > 0) {
        return terms.join(' ');
    }
    const firstWeb = String(plan?.webQueries?.[0] || '')
        .replace(/\b(?:illustration|portrait|background|concept\s+art|character|landscape|art)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return firstWeb || (plan?.cardType === 'scenario' ? 'anime scenery' : 'anime');
}

function buildGeneralQuery(plan, customQuery) {
    const raw = (customQuery && String(customQuery).trim())
        ? String(customQuery).trim()
        : String(plan?.webQueries?.[0] || '');
    const stripped = raw
        .replace(/\b(?:concept\s+art|anime|scenery|background|landscape|illustration|portrait|character)\b/gi, ' ')
        .replace(/[^\w\s-]/g, ' ')
        .trim();
    const out = [];
    const seen = new Set();
    for (const w of stripped.split(/\s+/)) {
        if (!w) continue;
        const low = w.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        out.push(w);
    }
    if (out.length > 0) return out.slice(0, 4).join(' ');
    return raw.trim();
}

function makeProviderMeta(id, label, kind, defaultEnabled, supportsNsfw, minIntervalMs, search) {
    return { id, label, kind, defaultEnabled, supportsNsfw, minIntervalMs, search };
}

const PROVIDERS = {
    chub: makeProviderMeta('chub', 'Chub.ai', 'archive', true, true, 350, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 8));
        const allowNsfw = (opts.rating || plan?.rating || 'safe') === 'nsfw';
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const results = [];
        const seenPaths = new Set();
        let lastError = null;
        let originalHidden = false;
        const queriesUsed = [];

        // 1. Direct exact lookup via full_path
        const chubSources = (Array.isArray(plan?.sources) ? plan.sources : [])
            .filter(s => s && s.site === 'chub' && typeof s.id === 'string' && s.id.includes('/'))
            .slice(0, 2);

        for (const src of chubSources) {
            await limiter.wait('chub', 350, opts.signal);
            const encodedPath = src.id.split('/').map(encodeURIComponent).join('/');
            const url = `https://api.chub.ai/api/characters/${encodedPath}`;
            queriesUsed.push(src.id);
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastError = res.error;
                continue;
            }
            const node = res.data?.node || res.data;
            if (!node || (!node.avatar_url && !node.max_res_url)) continue;
            const fp = String(node.fullPath || src.id);
            const isNsfw = Boolean(node.nsfw || (Array.isArray(node.topics) && node.topics.some(t => /nsfw/i.test(String(t)))));
            if (!allowNsfw && isNsfw) { originalHidden = true; continue; }
            seenPaths.add(fp.toLowerCase());
            results.push(makeItem({
                source: 'chub',
                sourceLabel: 'Chub.ai',
                rawId: node.id || fp,
                title: node.name || fp,
                thumbUrl: node.avatar_url || node.max_res_url,
                imageUrl: node.max_res_url || node.avatar_url,
                fullUrl: node.max_res_url || node.avatar_url,
                pageUrl: `https://chub.ai/characters/${fp}`,
                rating: isNsfw ? 'explicit' : 'safe',
                exactMatch: true,
                score: Number(node.starCount) || 0,
                tags: Array.isArray(node.topics) ? node.topics.map(String) : [],
            }));
        }

        // 2. Name search fallback
        const searchTerm = (opts.customQuery && String(opts.customQuery).trim())
            || (plan?.cleanedName?.cleaned && !plan.cleanedName.looksGeneric ? plan.cleanedName.cleaned : '');
        if (searchTerm) {
            await limiter.wait('chub', 350, opts.signal);
            const url = `https://gateway.chub.ai/search?search=${encodeURIComponent(searchTerm)}&first=${limit}&nsfw=${allowNsfw}`;
            queriesUsed.push(searchTerm);
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastError = res.error;
            } else {
                const nodes = res.data?.data?.nodes || [];
                for (const node of nodes) {
                    if (!node || (!node.avatar_url && !node.max_res_url)) continue;
                    const fp = String(node.fullPath || node.id || '');
                    if (fp && seenPaths.has(fp.toLowerCase())) continue;
                    const isNsfw = Boolean(node.nsfw || (Array.isArray(node.topics) && node.topics.some(t => /nsfw/i.test(String(t)))));
                    if (!allowNsfw && isNsfw) continue;
                    if (fp) seenPaths.add(fp.toLowerCase());
                    results.push(makeItem({
                        source: 'chub',
                        sourceLabel: 'Chub.ai',
                        rawId: node.id || fp,
                        title: node.name || fp,
                        thumbUrl: node.avatar_url || node.max_res_url,
                        imageUrl: node.max_res_url || node.avatar_url,
                        fullUrl: node.max_res_url || node.avatar_url,
                        pageUrl: fp ? `https://chub.ai/characters/${fp}` : '',
                        rating: isNsfw ? 'explicit' : 'safe',
                        exactMatch: false,
                        score: Number(node.starCount) || 0,
                        tags: Array.isArray(node.topics) ? node.topics.map(String) : [],
                    }));
                    if (results.length >= limit + chubSources.length) break;
                }
            }
        }

        if (results.length === 0 && lastError) {
            return { ok: false, results: [], error: lastError, queryUsed: queriesUsed.join(' | '), originalHidden };
        }
        return { ok: true, results, queryUsed: queriesUsed.join(' | '), originalHidden };
    }),

    safebooru: makeProviderMeta('safebooru', 'Safebooru', 'booru', true, false, 350, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(40, opts.limit ?? 12));
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const rawQueries = Array.isArray(plan?.booruQueries) ? plan.booruQueries : [];
        const queries = dedupeQueryArrays(rawQueries.map(q => mapTagsForProvider(q, 'safebooru'))).slice(0, 2);
        if (queries.length === 0) return { ok: true, results: [], queryUsed: '' };

        const results = [];
        const seenIds = new Set();
        const used = [];
        let lastError = null;
        const target = Math.min(6, limit);

        for (const tags of queries) {
            if (results.length >= target) break;
            await limiter.wait('safebooru', 350, opts.signal);
            const url = `https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&limit=${limit}&tags=${encodeURIComponent(tags.join(' '))}`;
            used.push(tags.join(' '));
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastError = res.error;
                continue;
            }
            const posts = Array.isArray(res.data) ? res.data : [];
            for (const post of posts) {
                if (!post || seenIds.has(post.id)) continue;
                const fileUrl = post.file_url || (post.directory && post.image ? `https://safebooru.org/images/${post.directory}/${post.image}` : '');
                if (!fileUrl || VIDEO_EXT_RE.test(fileUrl)) continue;
                const sampleUrl = post.sample_url || fileUrl;
                const thumbUrl = post.preview_url
                    || (post.directory && post.image
                        ? `https://safebooru.org/thumbnails/${post.directory}/thumbnail_${String(post.image).replace(/\.[^.]+$/, '.jpg')}`
                        : sampleUrl);
                seenIds.add(post.id);
                results.push(makeItem({
                    source: 'safebooru',
                    sourceLabel: 'Safebooru',
                    rawId: post.id,
                    title: '',
                    thumbUrl,
                    imageUrl: sampleUrl,
                    fullUrl: fileUrl,
                    pageUrl: `https://safebooru.org/index.php?page=post&s=view&id=${post.id}`,
                    width: post.width,
                    height: post.height,
                    rating: 'safe',
                    score: Number(post.score) || 0,
                    tags: splitTagString(post.tags),
                }));
                if (results.length >= limit) break;
            }
        }

        if (results.length === 0 && lastError) {
            return { ok: false, results: [], error: lastError, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    wallhaven: makeProviderMeta('wallhaven', 'Wallhaven', 'art', true, false, 500, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(24, opts.limit ?? 12));
        const allowNsfw = (opts.rating || plan?.rating || 'safe') === 'nsfw';
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const baseQuery = buildWallhavenQuery(plan, opts.customQuery);
        if (!baseQuery) return { ok: true, results: [], queryUsed: '' };

        const categories = plan?.style === 'anime' ? '010' : '110';
        const purity = allowNsfw ? '110' : '100';
        const words = baseQuery.split(/\s+/).filter(Boolean);
        const candidates = [baseQuery];
        if (words.length > 2) candidates.push(words.slice(0, 2).join(' '));

        const results = [];
        const used = [];
        let lastError = null;

        for (const q of candidates) {
            if (results.length > 0) break;
            await limiter.wait('wallhaven', 500, opts.signal);
            const url = `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&categories=${categories}&purity=${purity}&sorting=relevance`;
            used.push(q);
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastError = res.error;
                continue;
            }
            const items = Array.isArray(res.data?.data) ? res.data.data : [];
            for (const p of items) {
                if (!p || !p.path || VIDEO_EXT_RE.test(p.path)) continue;
                results.push(makeItem({
                    source: 'wallhaven',
                    sourceLabel: 'Wallhaven',
                    rawId: p.id,
                    title: p.resolution ? `${p.resolution}` : '',
                    thumbUrl: p.thumbs?.large || p.thumbs?.small || p.path,
                    imageUrl: p.path,
                    fullUrl: p.path,
                    pageUrl: p.url || '',
                    width: p.dimension_x,
                    height: p.dimension_y,
                    rating: p.purity === 'sfw' ? 'safe' : 'questionable',
                    score: Number(p.favorites) || 0,
                    tags: [],
                }));
                if (results.length >= limit) break;
            }
        }

        if (results.length === 0 && lastError) {
            return { ok: false, results: [], error: lastError, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    danbooru: makeProviderMeta('danbooru', 'Danbooru', 'booru', true, true, 400, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 12));
        const allowNsfw = (opts.rating || plan?.rating || 'safe') === 'nsfw';
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const rawQueries = Array.isArray(plan?.booruQueries) ? plan.booruQueries : [];
        const mapped = dedupeQueryArrays(
            rawQueries.map(q => mapTagsForProvider(q, 'danbooru').slice(0, 2)),
        );
        // Prefer 2-tag queries first
        mapped.sort((a, b) => b.length - a.length);
        const queries = mapped.slice(0, 2);
        if (queries.length === 0) return { ok: true, results: [], queryUsed: '' };

        const apiLimit = Math.min(40, Math.max(limit * 3, 20));
        const target = Math.min(6, limit);
        const results = [];
        const seenIds = new Set();
        const used = [];
        let lastError = null;

        const mapRating = r => (r === 'g' ? 'safe' : r === 'e' ? 'explicit' : 'questionable');

        for (const tags of queries) {
            if (results.length >= target) break;
            await limiter.wait('danbooru', 400, opts.signal);
            const url = `https://danbooru.donmai.us/posts.json?limit=${apiLimit}&tags=${encodeURIComponent(tags.join(' '))}`;
            used.push(tags.join(' '));
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastError = res.error;
                continue;
            }
            const posts = Array.isArray(res.data) ? res.data : [];
            for (const post of posts) {
                if (!post || seenIds.has(post.id)) continue;
                if (post.is_deleted || post.is_banned) continue;
                if (!allowNsfw && post.rating !== 'g') continue;
                const imageUrl = post.large_file_url || post.file_url || '';
                const fullUrl = post.file_url || imageUrl;
                const thumbUrl = post.preview_file_url || imageUrl;
                if (!imageUrl || VIDEO_EXT_RE.test(imageUrl)) continue;
                if (post.file_ext && VIDEO_EXT_RE.test(`.${post.file_ext}`)) continue;
                seenIds.add(post.id);
                results.push(makeItem({
                    source: 'danbooru',
                    sourceLabel: 'Danbooru',
                    rawId: post.id,
                    title: '',
                    thumbUrl,
                    imageUrl,
                    fullUrl,
                    pageUrl: `https://danbooru.donmai.us/posts/${post.id}`,
                    width: post.image_width,
                    height: post.image_height,
                    rating: mapRating(post.rating),
                    score: Number(post.score) || 0,
                    tags: splitTagString(post.tag_string_general || post.tag_string),
                }));
                if (results.length >= limit) break;
            }
        }

        if (results.length === 0 && lastError) {
            return { ok: false, results: [], error: lastError, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    konachan: makeProviderMeta('konachan', 'Konachan', 'booru', true, false, 400, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(40, opts.limit ?? 12));
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const rawQueries = Array.isArray(plan?.booruQueries) ? plan.booruQueries : [];
        const mapped = dedupeQueryArrays(
            rawQueries
                .map(q => mapTagsForProvider(q, 'konachan'))
                .filter(q => q.length >= 1 && q.length <= 3),
        );
        // Prefer 2-tag queries, then 1-tag, then 3-tag
        const rankLen = len => (len === 2 ? 0 : len === 1 ? 1 : 2);
        mapped.sort((a, b) => rankLen(a.length) - rankLen(b.length));
        const queries = mapped.slice(0, 2);
        if (queries.length === 0) return { ok: true, results: [], queryUsed: '' };
        // Ensure a 1-tag fallback exists when initial 2-tag queries might return empty on Moebooru
        if (!queries.some(q => q.length === 1)) {
            const firstMulti = queries[0];
            const fallbackTag = firstMulti[firstMulti.length - 1];
            if (fallbackTag && queries.length < 3) queries.push([fallbackTag]);
        }

        const target = Math.min(6, limit);
        const results = [];
        const seenIds = new Set();
        const used = [];
        let lastError = null;

        for (const tags of queries) {
            if (results.length >= target) break;
            await limiter.wait('konachan', 400, opts.signal);
            const url = `https://konachan.net/post.json?limit=${limit}&tags=${encodeURIComponent(tags.join(' '))}`;
            used.push(tags.join(' '));
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastError = res.error;
                continue;
            }
            const posts = Array.isArray(res.data) ? res.data : [];
            for (const post of posts) {
                if (!post || seenIds.has(post.id)) continue;
                const fullUrl = post.file_url || '';
                if (!fullUrl || VIDEO_EXT_RE.test(fullUrl)) continue;
                const imageUrl = post.sample_url || post.jpeg_url || fullUrl;
                const thumbUrl = post.preview_url || imageUrl;
                seenIds.add(post.id);
                results.push(makeItem({
                    source: 'konachan',
                    sourceLabel: 'Konachan',
                    rawId: post.id,
                    title: '',
                    thumbUrl,
                    imageUrl,
                    fullUrl,
                    pageUrl: `https://konachan.net/post/show/${post.id}`,
                    width: post.width,
                    height: post.height,
                    rating: 'safe',
                    score: Number(post.score) || 0,
                    tags: splitTagString(post.tags),
                }));
                if (results.length >= limit) break;
            }
        }

        if (results.length === 0 && lastError) {
            return { ok: false, results: [], error: lastError, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    yandere: makeProviderMeta('yandere', 'Yande.re', 'booru', false, true, 400, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 12));
        const allowNsfw = (opts.rating || plan?.rating || 'safe') === 'nsfw';
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const rawQueries = Array.isArray(plan?.booruQueries) ? plan.booruQueries : [];
        const mapped = dedupeQueryArrays(
            rawQueries
                .map(q => mapTagsForProvider(q, 'yandere'))
                .filter(q => q.length >= 1 && q.length <= 3),
        );
        const rankLen = len => (len === 2 ? 0 : len === 1 ? 1 : 2);
        mapped.sort((a, b) => rankLen(a.length) - rankLen(b.length));
        const queries = mapped.slice(0, 2);
        if (queries.length === 0) return { ok: true, results: [], queryUsed: '' };
        if (!queries.some(q => q.length === 1)) {
            const firstMulti = queries[0];
            const fallbackTag = firstMulti[firstMulti.length - 1];
            if (fallbackTag && queries.length < 3) queries.push([fallbackTag]);
        }

        const apiLimit = Math.min(40, limit * 2);
        const target = Math.min(6, limit);
        const results = [];
        const seenIds = new Set();
        const used = [];
        let lastError = null;

        const mapRating = r => (r === 's' ? 'safe' : r === 'e' ? 'explicit' : 'questionable');

        for (const tags of queries) {
            if (results.length >= target) break;
            await limiter.wait('yandere', 400, opts.signal);
            const url = `https://yande.re/post.json?limit=${apiLimit}&tags=${encodeURIComponent(tags.join(' '))}`;
            used.push(tags.join(' '));
            const res = await fetchJson(url, opts);
            if (!res.ok) {
                lastError = res.error;
                continue;
            }
            const posts = Array.isArray(res.data) ? res.data : [];
            for (const post of posts) {
                if (!post || seenIds.has(post.id)) continue;
                if (!allowNsfw && post.rating !== 's') continue;
                const fullUrl = post.file_url || '';
                if (!fullUrl || VIDEO_EXT_RE.test(fullUrl)) continue;
                const imageUrl = post.sample_url || post.jpeg_url || fullUrl;
                const thumbUrl = post.preview_url || imageUrl;
                seenIds.add(post.id);
                results.push(makeItem({
                    source: 'yandere',
                    sourceLabel: 'Yande.re',
                    rawId: post.id,
                    title: '',
                    thumbUrl,
                    imageUrl,
                    fullUrl,
                    pageUrl: `https://yande.re/post/show/${post.id}`,
                    width: post.width,
                    height: post.height,
                    rating: mapRating(post.rating),
                    score: Number(post.score) || 0,
                    tags: splitTagString(post.tags),
                }));
                if (results.length >= limit) break;
            }
        }

        if (results.length === 0 && lastError) {
            return { ok: false, results: [], error: lastError, queryUsed: used.join(' | ') };
        }
        return { ok: true, results, queryUsed: used.join(' | ') };
    }),

    openverse: makeProviderMeta('openverse', 'Openverse', 'general', false, false, 400, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 12));
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const q = buildGeneralQuery(plan, opts.customQuery);
        if (!q) return { ok: true, results: [], queryUsed: '' };

        await limiter.wait('openverse', 400, opts.signal);
        const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${limit}&mature=false`;
        const res = await fetchJson(url, opts);
        if (!res.ok) {
            return { ok: false, results: [], error: res.error, queryUsed: q };
        }
        const items = Array.isArray(res.data?.results) ? res.data.results : [];
        const results = [];
        for (const p of items) {
            if (!p || !p.url) continue;
            results.push(makeItem({
                source: 'openverse',
                sourceLabel: 'Openverse',
                rawId: p.id || p.url,
                title: p.title || '',
                thumbUrl: p.thumbnail || p.url,
                imageUrl: p.url,
                fullUrl: p.url,
                pageUrl: p.foreign_landing_url || p.url,
                width: p.width,
                height: p.height,
                rating: 'safe',
                score: 0,
                tags: Array.isArray(p.tags) ? p.tags.map(t => t?.name || String(t)).filter(Boolean) : [],
            }));
        }
        return { ok: true, results, queryUsed: q };
    }),

    wikimedia: makeProviderMeta('wikimedia', 'Wikimedia Commons', 'general', false, false, 350, async (plan, opts = {}) => {
        const limit = Math.max(1, Math.min(20, opts.limit ?? 12));
        const limiter = opts.rateLimiter || defaultRateLimiter;
        const q = buildGeneralQuery(plan, opts.customQuery);
        if (!q) return { ok: true, results: [], queryUsed: '' };

        await limiter.wait('wikimedia', 350, opts.signal);
        const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=${limit}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=400&format=json`;
        const res = await fetchJson(url, opts);
        if (!res.ok) {
            return { ok: false, results: [], error: res.error, queryUsed: q };
        }
        const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
        const pages = Object.values(res.data?.query?.pages || {});
        const results = [];
        for (const page of pages) {
            const ii = page?.imageinfo?.[0];
            if (!ii || !ii.url || !allowedMime.has(String(ii.mime || '').toLowerCase())) continue;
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
                rating: 'safe',
                score: 0,
                tags: [],
            }));
        }
        return { ok: true, results, queryUsed: q };
    }),
};

function sortProviderResults(items, cardType) {
    return items.slice().sort((a, b) => {
        if (a.exactMatch !== b.exactMatch) return a.exactMatch ? -1 : 1;
        const aMatch = a.width > 0 && a.height > 0
            ? (cardType === 'scenario' ? (a.width >= a.height ? 1 : 0) : (a.height >= a.width ? 1 : 0))
            : 0;
        const bMatch = b.width > 0 && b.height > 0
            ? (cardType === 'scenario' ? (b.width >= b.height ? 1 : 0) : (b.height >= b.width ? 1 : 0))
            : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return (b.score || 0) - (a.score || 0);
    });
}

function normUrlKey(url) {
    return String(url || '').trim().toLowerCase().replace(/^http:/, 'https:');
}

async function searchAll(plan, opts = {}) {
    const startMs = Date.now();
    const requested = Array.isArray(opts.sources) && opts.sources.length > 0 ? opts.sources : DEFAULT_SOURCES;
    const activeIds = requested.filter(id => Object.prototype.hasOwnProperty.call(PROVIDERS, id));
    const rating = opts.rating || plan?.rating || 'safe';
    const limitPerSource = opts.limitPerSource ?? opts.limit ?? 10;
    const rateLimiter = opts.rateLimiter || createRateLimiter();

    const bySource = {};
    const queues = [];

    const settled = await Promise.all(activeIds.map(async id => {
        const provider = PROVIDERS[id];
        try {
            const res = await provider.search(plan, {
                ...opts,
                rating,
                limit: limitPerSource,
                rateLimiter,
            });
            const list = Array.isArray(res?.results) ? sortProviderResults(res.results, plan?.cardType) : [];
            bySource[id] = {
                ok: Boolean(res?.ok),
                count: list.length,
                error: res?.error || '',
                originalHidden: Boolean(res?.originalHidden),
                queryUsed: res?.queryUsed || '',
            };
            return { id, list };
        } catch (err) {
            bySource[id] = {
                ok: false,
                count: 0,
                error: err?.message || String(err),
                queryUsed: '',
            };
            return { id, list: [] };
        }
    }));

    const exact = [];
    const seenUrls = new Set();
    const addUnique = (item, target) => {
        const imgKey = normUrlKey(item.imageUrl);
        const thumbKey = normUrlKey(item.thumbUrl);
        if (imgKey && seenUrls.has(imgKey)) return false;
        if (thumbKey && seenUrls.has(thumbKey)) return false;
        if (imgKey) seenUrls.add(imgKey);
        if (thumbKey) seenUrls.add(thumbKey);
        target.push(item);
        return true;
    };

    const chubFallback = [];
    for (const { id, list } of settled) {
        const rest = [];
        for (const item of list) {
            if (item.exactMatch) {
                addUnique(item, exact);
            } else if (id === 'chub') {
                chubFallback.push(item);
            } else {
                rest.push(item);
            }
        }
        if (rest.length > 0) queues.push(rest);
    }

    const interleaved = [];
    const cursors = queues.map(() => 0);
    let addedAny = true;
    while (addedAny) {
        addedAny = false;
        for (let qIdx = 0; qIdx < queues.length; qIdx++) {
            const q = queues[qIdx];
            while (cursors[qIdx] < q.length) {
                const item = q[cursors[qIdx]++];
                if (addUnique(item, interleaved)) {
                    addedAny = true;
                    break;
                }
            }
        }
    }

    // Place non-exact name-only Chub matches after visual art/booru matches
    for (const item of chubFallback) {
        addUnique(item, interleaved);
    }

    return {
        results: exact.concat(interleaved),
        bySource,
        totalMs: Date.now() - startMs,
    };
}

module.exports = {
    USER_AGENT,
    DEFAULT_SOURCES,
    PROVIDERS,
    mapTagsForProvider,
    buildGeneralQuery,
    isBlockedHost,
    createRateLimiter,
    fetchChecked,
    sniffImageType,
    fetchJson,
    fetchImageBuffer,
    searchAll,
};
