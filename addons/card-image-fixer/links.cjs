'use strict';

const sources = require('./sources.cjs');
const { addressEnds, readTag } = require('./scanner.cjs');

const EDITABLE_FIELDS = new Set([
    'description',
    'personality',
    'scenario',
    'first_mes',
    'creator_notes',
    'alternate_greetings',
]);

// ---- Is a link still alive? -------------------------------------------------
//
// Every answer is one of three: ok, dead (the picture is gone, for certain) or
// neither: the site was busy, refused, or didn't answer. Only "dead" may make
// someone take a link out of a card.

const RETRY_CODES = new Set(['EAI_AGAIN', 'ENOTFOUND']);
const unsure = (reason, error, status = 0) => ({ ok: false, dead: false, status, reason, error });
const gone = (reason, error, status = 0) => ({ ok: false, dead: true, status, reason, error });
const pause = ms => new Promise(r => { setTimeout(r, ms); });

function combineProbeSignals(timeoutMs, externalSignal) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
    const onAbort = () => ctrl.abort(externalSignal.reason || new Error('Aborted'));
    if (externalSignal) {
        if (externalSignal.aborted) onAbort();
        else externalSignal.addEventListener('abort', onAbort, { once: true });
    }
    const cleanup = () => {
        clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
    };
    return { signal: ctrl.signal, cleanup };
}

const typeOf = res => String(res?.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();

function retryAfterMs(res) {
    const raw = res?.headers?.get?.('retry-after');
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    const ms = Number.isFinite(n) ? n * 1000 : Date.parse(raw) - Date.now();
    return Number.isFinite(ms) ? Math.max(0, ms) : null;
}

// The first bytes of an answer, then the rest is dropped. Undefined when the
// answer can't be read that way.
async function firstBytes(res) {
    if (typeof res?.body?.getReader !== 'function') {
        try { await res?.body?.cancel?.(); } catch {}
        return res?.body === null ? Buffer.alloc(0) : undefined;
    }
    const reader = res.body.getReader();
    const parts = [];
    let size = 0;
    try {
        while (size < 12) {
            const { value, done } = await reader.read();
            if (done) break;
            parts.push(Buffer.from(value));
            size += value.length;
        }
        return Buffer.concat(parts);
    } finally {
        try { await reader.cancel(); } catch {}
    }
}

// `bytes`: how the picture begins (null: unknown), undefined after a HEAD.
function judge(res, finalUrl, bytes) {
    const status = Number(res?.status) || 0;
    const contentType = typeOf(res);
    if (status === 404 || status === 410) return gone('dead', `The picture is gone (HTTP ${status})`, status);
    if (status === 429 || status === 503) {
        return { ...unsure('busy', `The site is busy (HTTP ${status})`, status), retryAfter: retryAfterMs(res) };
    }
    if (status === 401 || status === 403 || status === 451) return unsure('refused', `The site didn't let the check in (HTTP ${status})`, status);
    if (!res?.ok) return unsure('server', `The site has a problem (HTTP ${status})`, status);
    // Imgur answers with a picture that says "removed".
    if (/(^|\.)imgur\.com$/i.test(finalUrl.hostname) && finalUrl.pathname === '/removed.png') return gone('dead', 'Removed from Imgur', status);
    if (status === 204 || status === 205 || (bytes && bytes.length === 0)) return gone('not-image', 'The address answers with nothing', status);
    if (bytes !== undefined && !sources.sniffImageType(bytes) && /^(?:text\/|application\/(?:xhtml|json))/.test(contentType)) {
        if (contentType === 'text/plain' && bytes?.includes(0)) return unsure('unknown', 'The answer could be a picture of a rare kind', status);
        return gone('not-image', `The address answers with ${contentType}, not a picture`, status);
    }
    return { ok: true, dead: false, status, reason: 'ok', contentType };
}

function failure(err, asked) {
    const code = err?.code || err?.cause?.code || '';
    if (code === 'BLOCKED_HOST') return unsure('blocked', 'Leads into your own network: not checked');
    if (code === 'ENOTFOUND') {
        // Only the link's own site says something about its other links.
        return asked && err.host && err.host !== asked ? gone('dead', 'Leads to a site that no longer exists') : gone('no-site', 'This site no longer exists');
    }
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError' || /timeout|timed out|aborted/i.test(`${err?.message || ''} ${code}`)) {
        return unsure('timeout', "The site didn't answer in time");
    }
    return unsure('network', code ? `Can't reach the site (${code})` : "Can't reach the site");
}

async function probeImageUrl(url, opts = {}) {
    let parsed;
    try {
        // In a card's HTML an & is written &amp;: a browser asks for the &.
        parsed = new URL(String(url || '').replace(/&amp;/gi, '&'));
    } catch {
        return gone('blocked', 'Not a valid address');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return unsure('blocked', 'Not a web address: not checked');
    if (sources.isBlockedHost(parsed.hostname)) return unsure('blocked', 'In your own network: not checked');

    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const { signal, cleanup } = combineProbeSignals(opts.timeoutMs ?? 10000, opts.signal);
    const ask = (method, headers = {}) => sources.fetchChecked(fetchImpl, parsed.href, {
        method,
        signal,
        headers: { 'User-Agent': sources.USER_AGENT, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', ...headers },
    });

    try {
        // HEAD first: it costs next to nothing. Only a good or a busy answer
        // counts: many sites answer a HEAD wrongly, so the rest is asked again
        // for the picture itself.
        let head = null;
        for (let tries = 0; !head; tries++) {
            try {
                head = await ask('HEAD');
            } catch (err) {
                const code = err?.cause?.code || err?.code;
                if (signal.aborted || code === 'BLOCKED_HOST' || err?.name === 'AbortError') throw err;
                if (!RETRY_CODES.has(code)) break;
                if (tries > 0) throw err;
                await pause(opts.retryDelayMs ?? 800);
            }
        }
        if (head) {
            try { await head.res.body?.cancel?.(); } catch {}
            const first = judge(head.res, head.url, undefined);
            if (first.reason === 'busy') return first;
            const type = typeOf(head.res);
            const empty = head.res.headers?.get?.('content-length') === '0';
            if (first.ok && !empty && (!type || /^(?:image|video)\/|octet-stream/.test(type))) return first;
        }
        const got = await ask('GET', { Range: 'bytes=0-64' });
        return judge(got.res, got.url, (await firstBytes(got.res)) ?? null);
    } catch (err) {
        return failure(err, parsed.hostname);
    } finally {
        cleanup();
    }
}

const PER_HOST = 3;         // questions at once to one site
const HOST_DELAY = 50;      // ms between two questions to one site
const BUSY_LIMIT = 4;       // a site that is busy this often in a row is left alone
const FAIL_LIMIT = 5;       // ... or that doesn't answer
const MAX_WAIT = 20000;     // ms: the longest a site may ask to wait

// Many links, a few sites: each site has its own queue, so a busy or dead one
// neither gets hammered nor holds up the others. What stays unclear is asked
// again next time (the cache keeps only what is certain).
async function probeMany(urls, opts = {}) {
    const concurrency = Math.max(1, Math.min(16, opts.concurrency ?? 8));
    const ttlMs = opts.ttlMs ?? (15 * 60 * 1000);
    const cache = opts.cache instanceof Map ? opts.cache : null;
    const force = Boolean(opts.force);
    const signal = opts.signal;
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const hostDelay = opts.hostDelayMs ?? HOST_DELAY;
    const retryDelay = opts.retryDelayMs ?? 1500;

    const unique = [...new Set((Array.isArray(urls) ? urls : []).map(u => String(u || '').trim()).filter(Boolean))];
    const total = unique.length;
    const results = {};
    const count = { done: 0, dead: 0, ok: 0, unsure: 0 };
    let answered = 0;
    let aborted = false;
    let finished = false;

    const settle = (url, res, stamp = true) => {
        const r = stamp ? { ...res, checkedAt: Date.now() } : res;
        results[url] = r;
        if (stamp && cache) cache.set(url, r);
        count.done++;
        count[r.ok ? 'ok' : r.dead ? 'dead' : 'unsure']++;
        if (onProgress) onProgress({ done: count.done, total, dead: count.dead, unsure: count.unsure });
    };

    const hosts = new Map();
    const now0 = Date.now();
    for (const url of unique) {
        const c = cache && !force ? cache.get(url) : null;
        if (c && (c.ok || c.dead) && typeof c.checkedAt === 'number' && now0 - c.checkedAt < ttlMs) { settle(url, c, false); continue; }
        let host = '';
        try { host = new URL(url).host; } catch {}
        if (!hosts.has(host)) hosts.set(host, { queue: [], active: 0, next: 0, until: 0, busy: 0, fails: 0, answered: false });
        hosts.get(host).queue.push({ url, tries: 0 });
    }

    const list = [...hosts.values()];
    const giveUp = (h, res) => { for (const job of h.queue.splice(0)) settle(job.url, res); };

    await new Promise(resolve => {
        let active = 0;
        let turn = 0;
        let timer = null;
        const end = () => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            signal?.removeEventListener?.('abort', onAbort);
            resolve();
        };
        const onAbort = () => { aborted = true; end(); };
        if (signal?.aborted) { onAbort(); return; }
        signal?.addEventListener?.('abort', onAbort, { once: true });

        const run = async (h, job) => {
            const res = await probeImageUrl(job.url, { fetchImpl: opts.fetchImpl, timeoutMs: opts.timeoutMs, retryDelayMs: opts.retryDelayMs, signal });
            if (finished) return;
            const { retryAfter, ...clean } = res;
            if (res.status) { answered++; h.answered = true; }
            if (res.reason === 'busy') {
                const now = Date.now();
                if (h.until <= now) h.busy++; // (several at once count as one)
                const wait = retryAfter ?? retryDelay * 2 ** Math.max(0, h.busy - 1);
                h.until = Math.max(h.until, now + Math.min(wait, MAX_WAIT));
                if (h.busy >= BUSY_LIMIT || wait > MAX_WAIT) { settle(job.url, clean); giveUp(h, clean); return; }
                if (++job.tries < 3) { h.queue.push(job); return; }
                settle(job.url, clean);
                return;
            }
            h.busy = 0;
            if (res.reason === 'server' || res.reason === 'timeout' || res.reason === 'network') {
                h.fails++;
                settle(job.url, clean);
                if (h.fails >= FAIL_LIMIT) giveUp(h, clean);
                return;
            }
            h.fails = 0;
            settle(job.url, clean);
            if (res.reason === 'no-site' && !h.answered) giveUp(h, clean);
        };

        const pump = () => {
            if (finished) return;
            clearTimeout(timer);
            while (active < concurrency) {
                const now = Date.now();
                let wait = Infinity;
                let h = null;
                for (let i = 0; i < list.length && !h; i++) {
                    const x = list[(turn + i) % list.length];
                    if (!x.queue.length || x.active >= PER_HOST) continue;
                    const from = Math.max(x.next, x.until);
                    if (from > now) { wait = Math.min(wait, from - now); continue; }
                    h = x;
                    turn = (turn + i + 1) % list.length;
                }
                if (!h) {
                    if (wait < Infinity) timer = setTimeout(pump, wait);
                    else if (active === 0) end();
                    return;
                }
                const job = h.queue.shift();
                active++;
                h.active++;
                h.next = now + hostDelay;
                run(h, job).catch(err => { if (!finished && !results[job.url]) settle(job.url, failure(err)); }).finally(() => { active--; h.active--; pump(); });
            }
        };
        pump();
    });

    // No internet looks like "no such site" for every link.
    const lost = Object.entries(results).filter(([, r]) => r.reason === 'no-site' && r.checkedAt >= now0);
    let offline = false;
    if (lost.length > 0 && answered === 0 && typeof opts.isOnline === 'function') {
        try { offline = (await opts.isOnline()) === false; } catch {}
    }
    if (offline) {
        for (const [url] of lost) {
            const r = { ...unsure('offline', 'No internet connection'), checkedAt: Date.now() };
            results[url] = r;
            if (cache) cache.set(url, r);
            count.dead--;
            count.unsure++;
        }
    }
    return { results, total, dead: count.dead, ok: count.ok, unsure: count.unsure, offline, aborted };
}

// ---- Changing a link in a card's text ---------------------------------------
//
// Only the address itself and what belongs to it (its Markdown or HTML, the
// line it had to itself) may change. Everything else in the text stays as it
// was written, character for character.

const isSpace = c => c === ' ' || c === '\t';
const DELIMITER = /[\s"'<>()[\]]/;

// The next place where exactly this address stands: not as the beginning of a
// longer one (a.png?v=2) nor as the end of one (https://proxy/?url=…a.png).
function nextUse(text, url, from) {
    for (let i = text.indexOf(url, from); i >= 0; i = text.indexOf(url, i + 1)) {
        if (!addressEnds(text, i, i + url.length)) continue;
        let k = i;
        while (k > 0 && i - k < 4096 && !DELIMITER.test(text[k - 1])) k--;
        const run = text.slice(k, i);
        const http = run.toLowerCase().lastIndexOf('http');
        if (http < 0 || !/^https?:\/\//i.test(run.slice(http)) || /(?:::|[,|;])$/.test(run)) return i;
    }
    return -1;
}

function replaceUrlInText(text, oldUrl, newUrl) {
    const src = String(text ?? '');
    const target = String(oldUrl ?? '');
    const put = String(newUrl ?? '');
    let out = '';
    let at = 0;
    let count = 0;
    if (target) {
        for (let i = nextUse(src, target, 0); i >= 0; i = nextUse(src, target, at)) {
            out += src.slice(at, i) + put;
            at = i + target.length;
            count++;
        }
    }
    return { changed: count > 0, text: out + src.slice(at), count };
}

const sticky = (re, text, at) => { re.lastIndex = at; return re.exec(text); };
const MD_END = /[.,;:!?]*>?(?:\s+=[*\d]+[a-z%]{0,4}x[*\d]+[a-z%]{0,4})?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/iy;
const CSS_START = /url\(\s*(?:"|'|&quot;|&#0?39;|&apos;)?$/i;
const CSS_END = /[.,;:!?]*(?:"|'|&quot;|&#0?39;|&apos;)?\s*\)/iy;
const A_CLOSE = /\s*<\/a\s*>/iy;

const attrOf = (tag, name) => tag.attrs.find(a => a.name === name)?.value || '';

// The tag, and the value in it, that a place in the text is inside of.
function tagAround(text, i, j) {
    let lt = i;
    for (let tries = 0; tries < 20 && lt > 0; tries++) {
        lt = text.lastIndexOf('<', lt - 1);
        if (lt < 0 || i - lt > 50000) return null;
        const tag = readTag(text, lt);
        const value = tag?.attrs.find(a => a.start <= i && j <= a.end);
        if (value) return { ...tag, value };
    }
    return null;
}

// The "[" that belongs to the "]" at close.
function labelStart(text, close) {
    const bang = text.lastIndexOf('![', close);
    if (bang >= 0 && !text.slice(bang + 2, close).includes(']') && !text.slice(bang + 2, close).includes('[')) return bang + 1;
    let depth = 0;
    for (let k = close; k >= 0 && close - k < 5000; k--) {
        if (k !== close && text[k - 1] === '\\') continue; // (\] is a letter)
        if (text[k] === ']') depth++;
        else if (text[k] === '[' && --depth === 0) return k;
    }
    return -1;
}

// What a link shows when its picture goes: the picture's own words, or where
// the link leads.
function words(alt, href, target) {
    const a = String(alt || '').replace(/\s+/g, ' ').trim();
    if (a && !a.includes(target) && !/[[\]<>]/.test(a)) return a;
    try { return new URL(href.replace(/&amp;/gi, '&')).hostname || 'link'; } catch { return 'link'; }
}

// Bold or italic around nothing would show as stars or a line across.
function cut(text, s, e) {
    const list = cutFromList(text, s, e);
    if (list) return list;
    let a = s;
    let b = e;
    while (a > 0 && /[*_~`]/.test(text[a - 1]) && text[a - 1] === text[b]) { a--; b++; }
    const word = c => c !== undefined && /[\p{L}\p{N}]/u.test(c);
    return a < s && !word(text[a - 1]) && !word(text[b]) ? cutAt(text, a, b) : cutAt(text, s, e);
}

const MARKER = /^\s*(?:>\s*)*(?:[-*+]|\d{1,9}[.)]|#{1,6})\s*$/; // of a list or a heading

// Takes out [s, e) and tidies only where it stood.
function cutAt(text, s, e) {
    const lineStart = text.lastIndexOf('\n', s - 1) + (s > 0 ? 1 : 0);
    const nl = text.indexOf('\n', e);
    const lineEnd = nl < 0 ? text.length : nl;
    const before = s > 0 ? text.slice(lineStart, s) : '';
    const after = text.slice(e, lineEnd);
    const start = s > 0 ? lineStart : 0;

    if (!after.trim() && (!before.trim() || MARKER.test(before))) { // it had the line to itself: the line goes
        const above = start === 0 ? null : text.slice(text.lastIndexOf('\n', start - 2) + 1, start);
        const emptyAbove = above !== null && !above.trim();
        if (nl < 0) { // the last line
            let s2 = start;
            const dropBreak = () => { if (s2 > 0) s2 -= text[s2 - 2] === '\r' ? 2 : 1; };
            dropBreak();
            if (emptyAbove) { s2 = text.lastIndexOf('\n', s2 - 1) + 1; dropBreak(); }
            return { text: text.slice(0, Math.max(0, s2)), at: Math.max(0, s2) };
        }
        let e2 = nl + 1;
        if (above === null || emptyAbove) { // one of the two empty lines around it is enough
            const n2 = text.indexOf('\n', e2);
            if (n2 >= 0 && !text.slice(e2, n2).trim()) e2 = n2 + 1;
        }
        return { text: text.slice(0, start) + text.slice(e2), at: start };
    }
    // The first or last cell of a table without a line around it stays a cell.
    if ((!before.trim() && /^[ \t]*\|/.test(after)) || (!after.trim() && /\|[ \t]*$/.test(before) && !/^\s*\|/.test(before))) return put(text, s, e, '&nbsp;');
    let a = s;
    let b = e;
    if (!after.trim()) while (a > start && isSpace(text[a - 1])) a--;
    else if (!before.trim() || isSpace(text[s - 1])) while (isSpace(text[b])) b++;
    return { text: text.slice(0, a) + text.slice(b), at: a };
}

const put = (text, s, e, by) => ({ text: text.slice(0, s) + by + text.slice(e), at: s + by.length });

// A picture at [s, e): alone, or as the only thing in a link.
function cutPicture(text, s, e, alt, same) {
    let a = s;
    while (a > 0 && /\s/.test(text[a - 1])) a--;
    let b = e;
    while (b < text.length && /\s/.test(text[b])) b++;
    if (text[a - 1] === '[' && text[a - 2] !== '!' && text[b] === ']' && text[b + 1] === '(') {
        const m = /\(\s*<?((?:[^\s()]|\([^\s()]*\))*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*>?\s*\)/y;
        const link = sticky(m, text, b + 1);
        if (link) {
            if (same.is(link[1])) return cut(text, a - 1, m.lastIndex);
            return put(text, s, e, words(alt, link[1], same.url));
        }
    }
    const close = text[a - 1] === '>' ? sticky(A_CLOSE, text, e) : null;
    for (let lt = a, tries = 0; close && tries < 5; tries++) {
        lt = lt > 0 ? text.lastIndexOf('<', lt - 1) : -1;
        if (lt < 0) break;
        const tag = readTag(text, lt);
        if (tag?.end !== a) continue;
        if (tag.name !== 'a') break;
        const href = attrOf(tag, 'href');
        if (href && !same.is(href)) return put(text, s, e, words(alt, href, same.url));
        return cut(text, lt, e + close[0].length);
    }
    return cut(text, s, e);
}

// One of several addresses: {{random::a.png::b.png}}, "a.png,https://…"
function cutFromList(text, i, j) {
    const next = text.slice(j, j + 2);
    if (text.slice(i - 2, i) === '::' && (next === '::' || next === '}}')) return put(text, i - 2, j, '');
    if (next === '::') return put(text, i, j + 2, '');
    if (text[i - 1] === ',' && (next[0] === ',' || next === '}}')) return put(text, i - 1, j, '');
    if (/^,https?:/i.test(text.slice(j, j + 7))) return put(text, i, j + 1, '');
    return null;
}

// srcset="a.png 1x, b.png 2x": the address goes with its size.
function cutFromSet(text, value, same) {
    const keep = value.value.split(/,\s+|,(?=https?:)/i).map(x => x.trim()).filter(x => x && !same.is(x.split(/\s+/)[0]));
    return put(text, value.start, value.end, keep.join(', '));
}

function removeOnce(text, i, same) {
    const j = i + same.url.length;
    const tag = tagAround(text, i, j);
    const near = text.slice(Math.max(0, i - 40), i);
    if (tag) {
        const { value } = tag;
        const whole = same.is(value.value.trim());
        if (/^(?:data-)?srcset$/.test(value.name)) return cutFromSet(text, value, same);
        if (tag.name === 'img' && value.name === 'src' && whole) return cutPicture(text, tag.start, tag.end, attrOf(tag, 'alt'), same);
        if (tag.name === 'a' && value.name === 'href' && whole) {
            const end = /<\/a\s*>/ig;
            end.lastIndex = tag.end;
            const m = end.exec(text);
            if (m) {
                const inner = text.slice(tag.end, m.index);
                if (!inner.trim()) return cut(text, tag.start, end.lastIndex);
                return { text: text.slice(0, tag.start) + inner + text.slice(end.lastIndex), at: tag.start };
            }
        }
    }
    if (CSS_START.test(near)) {
        const m = sticky(CSS_END, text, j);
        if (m) return put(text, i - CSS_START.exec(near)[0].length, CSS_END.lastIndex, 'none');
    }
    if (tag) return cutFromList(text, i, j) || put(text, i, j, '');

    const md = /\]\(\s*<?$/.exec(near);
    const mdEnd = md && sticky(MD_END, text, j);
    if (mdEnd) {
        const close = i - md[0].length;
        const open = labelStart(text, close);
        if (open >= 0) {
            const label = text.slice(open + 1, close);
            const end = j + mdEnd[0].length;
            if (text[open - 1] === '!') return cutPicture(text, open - 1, end, label, same);
            if (!label.trim()) return cut(text, open, end);
            return { text: text.slice(0, open) + label + text.slice(end), at: open };
        }
    }
    if (text[i - 1] === '<' && text[j] === '>') return cut(text, i - 1, j + 1);
    return cut(text, i, j);
}

function removeImageTagInText(text, targetUrl) {
    const src = String(text ?? '');
    const url = String(targetUrl ?? '');
    if (!url) return { changed: false, text: src, count: 0 };
    const same = { url, is: other => String(other || '').replace(/[.,;:!?]+$/, '') === url };
    let next = src;
    let count = 0;
    for (let i = nextUse(next, url, 0); i >= 0;) {
        const r = removeOnce(next, i, same);
        next = r.text;
        count++;
        i = nextUse(next, url, r.at);
    }
    return { changed: count > 0, text: next, count };
}

function buildCardFieldPatch(avatar, field, value) {
    if (!EDITABLE_FIELDS.has(field)) {
        throw new Error(`Unsupported card field: ${field}`);
    }
    switch (field) {
        case 'description':
            return { avatar, description: value, data: { description: value } };
        case 'personality':
            return { avatar, personality: value, data: { personality: value } };
        case 'scenario':
            return { avatar, scenario: value, data: { scenario: value } };
        case 'first_mes':
            return { avatar, first_mes: value, data: { first_mes: value } };
        case 'creator_notes':
            return { avatar, creatorcomment: value, data: { creator_notes: value } };
        case 'alternate_greetings':
            return { avatar, data: { alternate_greetings: value } };
        default:
            throw new Error(`Unsupported card field: ${field}`);
    }
}

module.exports = {
    EDITABLE_FIELDS,
    probeImageUrl,
    probeMany,
    replaceUrlInText,
    removeImageTagInText,
    buildCardFieldPatch,
};
