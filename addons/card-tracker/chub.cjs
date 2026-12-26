'use strict';

const crypto = require('crypto');
const { parseChubPath } = require('./scanner.cjs');
const { normalizeChubNode } = require('./diff.cjs');

const USER_AGENT = 'SillyTavernDesktop-CardTracker/1.0 (+https://github.com/Lab-Fox/sillytavern-desktop)';
const DEFAULT_API_BASE = 'https://api.chub.ai';
const DEFAULT_SEARCH_BASE = 'https://gateway.chub.ai';
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;
const DEFAULT_MAX_AVATAR_BYTES = 15 * 1024 * 1024;

const DEFAULT_ALLOWED_HOSTS = [
    'api.chub.ai',
    'gateway.chub.ai',
    'chub.ai',
    'www.chub.ai',
    'characterhub.org',
    'www.characterhub.org',
    'avatars.charhub.io',
];

const AUTH_HOSTS = new Set(['api.chub.ai', 'gateway.chub.ai']);

function isPrivateIpv4(host) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!m) return false;
    const octets = m.slice(1).map(Number);
    if (octets.some(n => n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
}

function isBlockedHost(hostname) {
    let h = String(hostname || '').trim().toLowerCase();
    if (!h) return true;
    if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
    if (h === '::1' || h === '::' || h === '0:0:0:0:0:0:0:1') return true;

    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (h.startsWith('::ffff:')) {
        const rest = h.slice(7);
        if (rest.includes('.')) return isPrivateIpv4(rest);
        const hexParts = rest.split(':');
        if (hexParts.length === 2) {
            const hi = parseInt(hexParts[0], 16);
            const lo = parseInt(hexParts[1], 16);
            if (Number.isFinite(hi) && Number.isFinite(lo)) {
                const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
                return isPrivateIpv4(ipv4);
            }
        }
        return true;
    }

    if (h.includes(':')) {
        // IPv6 ULA fc00::/7 or link-local fe80::/10
        if (/^(?:fc|fd)/i.test(h)) return true;
        if (/^fe[89ab]/i.test(h)) return true;
        return false;
    }

    return isPrivateIpv4(h);
}

function isHostAllowed(hostname, opts = {}) {
    const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (opts.allowLocalhost && (h === '127.0.0.1' || h === 'localhost' || h === '::1')) {
        return true;
    }
    if (Array.isArray(opts.allowHosts) && opts.allowHosts.length > 0) {
        return opts.allowHosts.some(a => {
            const clean = String(a).toLowerCase();
            return h === clean || (clean.startsWith('*.') && h.endsWith(clean.slice(1)));
        });
    }
    if (DEFAULT_ALLOWED_HOSTS.includes(h)) return true;
    if (h.endsWith('.charhub.io') || h.endsWith('.chub.ai')) return true;
    return false;
}

function classifyHttpStatus(status) {
    if (status === 404) return 'not-found';
    if (status === 401 || status === 403) return 'unauthorized';
    if (status === 429) return 'rate-limited';
    if (status >= 500) return 'server-error';
    return 'http-error';
}

function createHostRateLimiter(opts = {}) {
    const minIntervalMs = Math.max(0, Number.isFinite(Number(opts.minIntervalMs)) ? Number(opts.minIntervalMs) : 350);
    const lastByHost = new Map();
    const chainByHost = new Map();

    return async function waitTurn(hostname) {
        if (minIntervalMs <= 0) return;
        const key = String(hostname || '').toLowerCase();
        const prev = chainByHost.get(key) || Promise.resolve();
        const next = prev.then(async () => {
            const last = lastByHost.get(key) || 0;
            const wait = last + minIntervalMs - Date.now();
            if (wait > 0) {
                await new Promise(resolve => setTimeout(resolve, wait));
            }
            lastByHost.set(key, Date.now());
        });
        chainByHost.set(key, next.catch(() => {}));
        await next;
    };
}

const defaultRateLimiter = createHostRateLimiter({ minIntervalMs: 350 });

function stripSensitiveHeaders(headers) {
    const out = {};
    for (const [k, v] of Object.entries(headers || {})) {
        const low = k.toLowerCase();
        if (low === 'authorization' || low === 'ch-api-key' || low === 'cookie') continue;
        out[k] = v;
    }
    return out;
}

async function safeFetch(url, opts = {}) {
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    if (typeof fetchImpl !== 'function') {
        return { ok: false, reason: 'network-error', status: 0, error: 'fetch is not available.' };
    }
    const timeoutMs = Math.max(500, Number(opts.timeoutMs) || DEFAULT_TIMEOUT_MS);
    const maxRedirects = Math.max(0, Number.isFinite(Number(opts.maxRedirects)) ? Number(opts.maxRedirects) : MAX_REDIRECTS);
    const limiter = opts.rateLimiter || defaultRateLimiter;
    const allowLocalhost = Boolean(opts.allowLocalhost);

    let currentUrl = String(url || '').trim();
    let headers = {
        'User-Agent': USER_AGENT,
        ...(opts.headers || {}),
    };
    // The token is for the API only, never for the picture server.
    try { if (!AUTH_HOSTS.has(new URL(currentUrl).hostname.toLowerCase())) headers = stripSensitiveHeaders(headers); } catch { /* said below */ }

    for (let hop = 0; hop <= maxRedirects; hop++) {
        let parsed;
        try {
            parsed = new URL(currentUrl);
        } catch {
            return { ok: false, reason: 'blocked', status: 0, error: 'Invalid URL.' };
        }

        const isHttps = parsed.protocol === 'https:';
        const isLocalHttp = allowLocalhost && parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]');
        if (!isHttps && !isLocalHttp) {
            return { ok: false, reason: 'blocked', status: 0, error: `Blocked protocol "${parsed.protocol}".` };
        }

        if (!isLocalHttp && isBlockedHost(parsed.hostname)) {
            return { ok: false, reason: 'blocked', status: 0, error: `Blocked private/local host "${parsed.hostname}".` };
        }

        if (!isHostAllowed(parsed.hostname, opts)) {
            return { ok: false, reason: 'blocked', status: 0, error: `Host "${parsed.hostname}" is not allowed.` };
        }

        if (opts.signal && opts.signal.aborted) {
            return { ok: false, reason: 'cancelled', status: 0, error: 'Request cancelled.' };
        }

        await limiter(parsed.hostname);

        const controller = new AbortController();
        let timedOut = false;
        const onOuterAbort = () => controller.abort();
        if (opts.signal) {
            if (opts.signal.aborted) return { ok: false, reason: 'cancelled', status: 0, error: 'Request cancelled.' };
            opts.signal.addEventListener('abort', onOuterAbort, { once: true });
        }
        const timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, timeoutMs);

        let res;
        try {
            res = await fetchImpl(currentUrl, {
                method: opts.method || 'GET',
                headers,
                redirect: 'manual',
                signal: controller.signal,
            });
        } catch (err) {
            clearTimeout(timer);
            if (opts.signal) opts.signal.removeEventListener('abort', onOuterAbort);
            if (opts.signal && opts.signal.aborted) {
                return { ok: false, reason: 'cancelled', status: 0, error: 'Request cancelled.' };
            }
            if (timedOut || (err && err.name === 'AbortError')) {
                return { ok: false, reason: 'timeout', status: 0, error: `Timed out after ${timeoutMs} ms.` };
            }
            return { ok: false, reason: 'network-error', status: 0, error: err && err.message ? err.message : String(err) };
        } finally {
            clearTimeout(timer);
            if (opts.signal) opts.signal.removeEventListener('abort', onOuterAbort);
        }

        if (res.status >= 300 && res.status < 400) {
            const loc = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
            if (!loc) {
                return { ok: false, reason: 'http-error', status: res.status, error: 'Redirect response missing Location header.' };
            }
            if (hop >= maxRedirects) {
                return { ok: false, reason: 'redirect-loop', status: res.status, error: `Exceeded ${maxRedirects} redirects.` };
            }
            let nextUrl;
            try {
                nextUrl = new URL(loc, currentUrl).toString();
            } catch {
                return { ok: false, reason: 'blocked', status: res.status, error: 'Invalid redirect Location.' };
            }
            const nextHost = new URL(nextUrl).hostname.toLowerCase();
            if (!AUTH_HOSTS.has(nextHost)) {
                headers = stripSensitiveHeaders(headers);
            }
            currentUrl = nextUrl;
            continue;
        }

        return { ok: true, response: res, finalUrl: currentUrl };
    }

    return { ok: false, reason: 'redirect-loop', status: 0, error: 'Too many redirects.' };
}

function sniffImageContentType(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    return null;
}

async function fetchJson(url, opts = {}) {
    const res = await safeFetch(url, {
        ...opts,
        headers: {
            Accept: 'application/json',
            ...(opts.headers || {}),
        },
    });
    if (!res.ok) return res;

    const { response } = res;
    if (!response.ok) {
        const reason = classifyHttpStatus(response.status);
        return {
            ok: false,
            reason,
            status: response.status,
            error: `HTTP ${response.status} ${response.statusText || ''}`.trim(),
        };
    }

    let json;
    try {
        json = await response.json();
    } catch {
        return { ok: false, reason: 'invalid-json', status: response.status, error: 'Response was not valid JSON.' };
    }
    return { ok: true, status: response.status, json, finalUrl: res.finalUrl };
}

async function fetchCharacterByPath(fullPath, opts = {}) {
    const clean = parseChubPath(fullPath);
    if (!clean) {
        return { ok: false, reason: 'blocked', status: 0, error: 'Invalid Chub character path.' };
    }
    const [creator, slug] = clean.split('/');
    const apiBase = String(opts.apiBase || DEFAULT_API_BASE).replace(/\/+$/, '');
    const url = `${apiBase}/api/characters/${encodeURIComponent(creator)}/${encodeURIComponent(slug)}?full=true`;

    const res = await fetchJson(url, opts);
    if (!res.ok) return res;

    const norm = normalizeChubNode(res.json);
    if (!norm.ok) {
        return { ok: false, reason: 'invalid-json', status: res.status, error: norm.error };
    }

    // The picture's address never changes, but its server says when it was put there.
    const pic = opts.withPicture && norm.remoteMeta.pictureUrl
        ? await safeFetch(norm.remoteMeta.pictureUrl, { ...opts, method: 'HEAD' })
        : null;
    if (pic?.ok && pic.response.ok) {
        const head = name => String(pic.response.headers?.get?.(name) || '');
        norm.remoteMeta.pictureStamp = head('etag') || head('last-modified');
        norm.remoteMeta.pictureAt = Date.parse(head('last-modified')) || 0;
    }

    return {
        ok: true,
        fullPath: clean,
        fields: norm.fields,
        remoteMeta: norm.remoteMeta,
        fetchedAt: Date.now(),
    };
}

function mapSearchNode(node) {
    if (!node || typeof node !== 'object') return null;
    const rawPath = String(node.fullPath || node.full_path || '').trim();
    const cleanPath = parseChubPath(rawPath);
    if (!cleanPath) return null;
    const [creator] = cleanPath.split('/');
    return {
        id: node.id ?? null,
        fullPath: cleanPath,
        name: String(node.name || cleanPath.split('/')[1] || ''),
        creator,
        tagline: String(node.tagline || node.description || '').slice(0, 220),
        starCount: Number.isFinite(Number(node.starCount)) ? Number(node.starCount) : 0,
        nTokens: Number.isFinite(Number(node.nTokens)) ? Number(node.nTokens) : 0,
        avatarUrl: String(node.max_res_url || node.avatar_url || ''),
        url: `https://chub.ai/characters/${cleanPath}`,
    };
}

async function searchChubCharacters(query, opts = {}) {
    const q = String(query || '').trim();
    if (!q) return { ok: true, items: [] };

    const limit = Math.max(1, Math.min(30, Number(opts.limit) || 12));
    const nsfw = Boolean(opts.nsfw);
    const searchBase = String(opts.searchBase || DEFAULT_SEARCH_BASE).replace(/\/+$/, '');
    const url = `${searchBase}/search?first=${limit}&search=${encodeURIComponent(q)}&namespace=characters&nsfw=${nsfw}&sort=star_count`;

    const res = await fetchJson(url, opts);
    if (!res.ok) return res;

    const rawNodes = Array.isArray(res.json?.data?.nodes)
        ? res.json.data.nodes
        : (Array.isArray(res.json?.nodes) ? res.json.nodes : []);
    const items = rawNodes.map(mapSearchNode).filter(Boolean);
    return { ok: true, items };
}

async function fetchAvatarBuffer(url, opts = {}) {
    // The time limit covers the whole download, not only its start.
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), Number(opts.downloadMs) || 60000);
    const stop = () => ac.abort();
    opts.signal?.addEventListener('abort', stop, { once: true });
    try {
        return await downloadAvatar(url, { ...opts, timeoutMs: opts.timeoutMs || 30000 }, ac.signal);
    } catch (err) {
        return { ok: false, reason: 'network-error', error: `The picture couldn't be downloaded: ${ac.signal.aborted ? 'it took too long' : err?.message || err}.` };
    } finally {
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', stop);
    }
}

async function downloadAvatar(url, opts, signal) {
    const maxBytes = Math.max(1024, Number(opts.maxBytes) || DEFAULT_MAX_AVATAR_BYTES);
    const res = await safeFetch(url, {
        ...opts,
        headers: {
            Accept: 'image/png,image/jpeg,image/webp,image/gif,*/*;q=0.5',
            ...(opts.headers || {}),
        },
    });
    if (!res.ok) return res;

    const { response } = res;
    if (!response.ok) {
        return {
            ok: false,
            reason: classifyHttpStatus(response.status),
            status: response.status,
            error: `HTTP ${response.status}`,
        };
    }

    const declaredLen = Number(response.headers && typeof response.headers.get === 'function' ? response.headers.get('content-length') : 0);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
        return { ok: false, reason: 'too-large', status: response.status, error: `Image exceeds ${maxBytes} bytes.` };
    }

    let buffer;
    if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const chunks = [];
        let total = 0;
        const cut = new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped')), { once: true }));
        cut.catch(() => {});
        while (true) {
            const { done, value } = await Promise.race([reader.read(), cut]).catch(err => { reader.cancel().catch(() => {}); throw err; });
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > maxBytes) {
                try { await reader.cancel(); } catch {}
                return { ok: false, reason: 'too-large', status: response.status, error: `Image exceeds ${maxBytes} bytes.` };
            }
            chunks.push(Buffer.from(value));
        }
        buffer = Buffer.concat(chunks, total);
    } else {
        const arr = await response.arrayBuffer();
        if (arr.byteLength > maxBytes) {
            return { ok: false, reason: 'too-large', status: response.status, error: `Image exceeds ${maxBytes} bytes.` };
        }
        buffer = Buffer.from(arr);
    }

    const sniffed = sniffImageContentType(buffer);
    if (!sniffed) {
        return { ok: false, reason: 'invalid-image', status: response.status, error: 'Downloaded file is not a supported image.' };
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    return { ok: true, buffer, contentType: sniffed, bytes: buffer.length, sha256 };
}

async function checkManyCharacters(entries, opts = {}) {
    const list = Array.isArray(entries) ? entries : [];
    const concurrency = Math.max(1, Math.min(4, Number(opts.concurrency) || 2));
    const results = new Array(list.length);
    const summary = { total: list.length, ok: 0, failed: 0, cancelled: 0 };
    let nextIdx = 0;
    let done = 0;

    async function worker() {
        while (true) {
            if (opts.signal && opts.signal.aborted) {
                return;
            }
            const idx = nextIdx++;
            if (idx >= list.length) return;
            const entry = list[idx];
            const res = await fetchCharacterByPath(entry.fullPath, opts);
            results[idx] = { avatar: entry.avatar, fullPath: entry.fullPath, ...res };
            done++;
            if (res.ok) summary.ok++;
            else if (res.reason === 'cancelled') summary.cancelled++;
            else summary.failed++;
            if (typeof opts.onProgress === 'function') {
                opts.onProgress({
                    done,
                    total: list.length,
                    avatar: entry.avatar,
                    fullPath: entry.fullPath,
                    ok: Boolean(res.ok),
                    reason: res.reason || null,
                });
            }
        }
    }

    const workers = [];
    for (let i = 0; i < Math.min(concurrency, list.length); i++) {
        workers.push(worker());
    }
    await Promise.all(workers);

    for (let i = 0; i < list.length; i++) {
        if (!results[i]) {
            results[i] = { avatar: list[i].avatar, fullPath: list[i].fullPath, ok: false, reason: 'cancelled', error: 'Cancelled.' };
            summary.cancelled++;
        }
    }

    return { results, summary };
}

module.exports = {
    DEFAULT_API_BASE,
    DEFAULT_SEARCH_BASE,
    DEFAULT_ALLOWED_HOSTS,
    isBlockedHost,
    isHostAllowed,
    createHostRateLimiter,
    safeFetch,
    fetchJson,
    fetchCharacterByPath,
    searchChubCharacters,
    fetchAvatarBuffer,
    checkManyCharacters,
    sniffImageContentType,
};
