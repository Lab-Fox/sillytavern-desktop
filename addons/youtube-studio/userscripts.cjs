'use strict';

const crypto = require('crypto');

const MAX_SCRIPTS = 60;
const MAX_SCRIPT_BYTES = 1024 * 1024; // 1 MiB

function parseMetadata(code) {
    const raw = String(code || '');
    const meta = {
        name: 'Untitled Userscript',
        version: '1.0',
        description: '',
        author: '',
        match: [],
        include: [],
        exclude: [],
        runAt: 'document-idle',
        grant: [],
    };
    const block = raw.match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/);
    if (!block) return meta;
    for (const line of block[1].split(/\r?\n/)) {
        const m = line.match(/^\s*\/\/\s*@([a-zA-Z0-9_-]+)(?:\s+(.*))?$/);
        if (!m) continue;
        const key = m[1].toLowerCase();
        const val = String(m[2] || '').trim();
        if (!val) continue;
        if (key === 'name') meta.name = val.slice(0, 120);
        else if (key === 'version') meta.version = val.slice(0, 40);
        else if (key === 'description') meta.description = val.slice(0, 300);
        else if (key === 'author') meta.author = val.slice(0, 80);
        else if (key === 'match') meta.match.push(val);
        else if (key === 'include') meta.include.push(val);
        else if (key === 'exclude') meta.exclude.push(val);
        else if (key === 'run-at') {
            if (['document-start', 'document-end', 'document-idle'].includes(val)) meta.runAt = val;
        } else if (key === 'grant') {
            if (!meta.grant.includes(val)) meta.grant.push(val);
        }
    }
    return meta;
}

function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchPattern(pattern, rawUrl) {
    const p = String(pattern || '').trim();
    const u = String(rawUrl || '').trim();
    if (!p || !u) return false;
    if (p === '<all_urls>' || p === '*' || p === '*://*/*') return /^https?:\/\//i.test(u);

    // Regex pattern: /.../ or /.../i
    const rePat = p.match(/^\/(.+)\/([gimsuy]*)$/);
    if (rePat) {
        try { return new RegExp(rePat[1], rePat[2] || 'i').test(u); } catch { return false; }
    }

    // Standard Chrome match pattern: scheme://host/path
    const mp = p.match(/^(\*|https?):\/\/([^/]+)(\/.*)$/i);
    if (mp) {
        let parsed;
        try { parsed = new URL(u); } catch { return false; }
        const scheme = mp[1].toLowerCase();
        if (scheme === '*' && parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
        if (scheme !== '*' && parsed.protocol !== `${scheme}:`) return false;
        const hostRaw = mp[2].toLowerCase();
        const colonIdx = hostRaw.lastIndexOf(':');
        const hostPat = colonIdx >= 0 ? hostRaw.slice(0, colonIdx) : hostRaw;
        const portPat = colonIdx >= 0 ? hostRaw.slice(colonIdx + 1) : '';
        const host = parsed.hostname.toLowerCase();
        if (hostPat === '*') {
            // matches any host
        } else if (hostPat.startsWith('*.')) {
            const suffix = hostPat.slice(2);
            if (host !== suffix && !host.endsWith(`.${suffix}`)) return false;
        } else if (host !== hostPat) {
            return false;
        }
        if (portPat && portPat !== '*' && parsed.port !== portPat) return false;
        const pathRe = new RegExp('^' + escapeRegExp(mp[3]).replace(/\\\*/g, '.*') + '$', 'i');
        return pathRe.test(parsed.pathname + parsed.search);
    }

    // Generic wildcard glob
    const globRe = new RegExp('^' + escapeRegExp(p).replace(/\\\*/g, '.*') + '$', 'i');
    return globRe.test(u);
}

function matchesUrl(script, url) {
    if (!script || script.enabled === false) return false;
    const meta = script.meta || parseMetadata(script.code || '');
    for (const ex of (meta.exclude || [])) {
        if (matchPattern(ex, url)) return false;
    }
    const rules = [...(meta.match || []), ...(meta.include || [])];
    if (!rules.length) {
        return matchPattern('*://*.youtube.com/*', url) || matchPattern('*://music.youtube.com/*', url);
    }
    return rules.some(r => matchPattern(r, url));
}

function normalizeScript(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const code = String(raw.code || '');
    if (!code.trim() || Buffer.byteLength(code, 'utf8') > MAX_SCRIPT_BYTES) return null;
    const meta = parseMetadata(code);
    return {
        id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 40) : `us_${crypto.randomBytes(5).toString('hex')}`,
        enabled: raw.enabled !== false,
        code,
        meta,
        sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl.slice(0, 500) : '',
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
    };
}

function normalizeScriptsList(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    for (const raw of list) {
        const s = normalizeScript(raw);
        if (!s || seen.has(s.id)) continue;
        seen.add(s.id);
        out.push(s);
        if (out.length >= MAX_SCRIPTS) break;
    }
    return out;
}

function upsertScript(list, raw) {
    const existing = Array.isArray(list) ? [...list] : [];
    const prevIdx = raw && typeof raw === 'object'
        ? existing.findIndex(x => (raw.id && x.id === raw.id) || (raw.sourceUrl && x.sourceUrl === raw.sourceUrl))
        : -1;
    const mergedRaw = prevIdx >= 0 && raw && raw.sourceUrl === undefined
        ? { ...raw, sourceUrl: existing[prevIdx].sourceUrl }
        : raw;
    const item = normalizeScript(mergedRaw);
    if (!item) return { ok: false, error: 'Userscript code is empty or exceeds 1 MB.', list: existing };
    const idx = existing.findIndex(x => x.id === item.id || (item.sourceUrl && x.sourceUrl === item.sourceUrl));
    if (idx >= 0) {
        item.id = existing[idx].id;
        existing[idx] = item;
        return { ok: true, script: item, list: existing };
    }
    return { ok: true, script: item, list: [item, ...existing].slice(0, MAX_SCRIPTS) };
}

function toggleScript(list, id, enabled) {
    const target = String(id || '').trim();
    const next = (Array.isArray(list) ? list : []).map(s => (s.id === target ? { ...s, enabled: Boolean(enabled) } : s));
    return { list: next };
}

function removeScript(list, id) {
    const target = String(id || '').trim();
    const cur = Array.isArray(list) ? list : [];
    const next = cur.filter(s => s.id !== target);
    return { removed: next.length !== cur.length, list: next };
}

async function fetchScriptFromUrl(rawUrl, { allowLocal = false } = {}) {
    let u;
    try { u = new URL(String(rawUrl || '').trim()); } catch { throw new Error('Invalid URL.'); }
    const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    if (u.protocol !== 'https:' && !(allowLocal && isLocal && u.protocol === 'http:')) {
        throw new Error('Userscript URLs must use https://');
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
        const res = await fetch(u.href, { signal: ctl.signal, headers: { Accept: 'text/javascript, text/plain, */*' } });
        if (!res.ok) throw new Error(`HTTP ${res.status} downloading userscript.`);
        const code = await res.text();
        if (!code.trim()) throw new Error('Downloaded file is empty.');
        if (Buffer.byteLength(code, 'utf8') > MAX_SCRIPT_BYTES) throw new Error('Userscript exceeds 1 MB limit.');
        return { sourceUrl: u.href, code, meta: parseMetadata(code) };
    } finally {
        clearTimeout(timer);
    }
}

// Wraps a userscript with Tampermonkey-compatible GM_* / GM.* APIs and error isolation.
function buildRunnerCode(script, storedValues = {}, gmToken = '') {
    const id = JSON.stringify(script.id);
    const tok = JSON.stringify(String(gmToken || ''));
    const info = JSON.stringify({
        script: script.meta,
        scriptHandler: 'YouTube Studio Userscripts',
        version: '1.0.0',
    });
    const initVals = JSON.stringify(storedValues && typeof storedValues === 'object' ? storedValues : {});
    return `(() => {
    window.__ytStudioRanScripts = window.__ytStudioRanScripts || {};
    window.__ytStudioScriptErrors = window.__ytStudioScriptErrors || {};
    window.__ytStudioScriptMenu = window.__ytStudioScriptMenu || {};
    const __id = ${id};
    const __tok = ${tok};
    const __runKey = __id + '@' + location.href;
    if (window.__ytStudioRanScripts[__runKey]) return 'already-ran';
    window.__ytStudioRanScripts[__runKey] = true;
    const __store = Object.assign({}, ${initVals});
    const __bridge = window.__stAddonWebview;
    const GM_info = ${info};
    const unsafeWindow = window;
    function GM_addStyle(css) {
        const el = document.createElement('style');
        el.dataset.ytStudioUs = __id;
        el.textContent = String(css || '');
        (document.head || document.documentElement).appendChild(el);
        return el;
    }
    function GM_getValue(k, def) { return Object.prototype.hasOwnProperty.call(__store, k) ? __store[k] : def; }
    function GM_setValue(k, v) {
        __store[k] = v;
        if (__bridge) __bridge.invoke('gm:setValue', __tok, __id, String(k), v).catch(() => {});
    }
    function GM_deleteValue(k) {
        delete __store[k];
        if (__bridge) __bridge.invoke('gm:deleteValue', __tok, __id, String(k)).catch(() => {});
    }
    function GM_listValues() { return Object.keys(__store); }
    function GM_registerMenuCommand(name, fn) {
        window.__ytStudioScriptMenu[__id] = window.__ytStudioScriptMenu[__id] || [];
        window.__ytStudioScriptMenu[__id].push({ name: String(name || ''), fn });
    }
    function GM_xmlhttpRequest(details) {
        if (!details || typeof details !== 'object' || !__bridge) return { abort() {} };
        __bridge.invoke('gm:xhr', __tok, __id, {
            method: details.method || 'GET',
            url: details.url,
            headers: details.headers || {},
            data: details.data ?? null,
            timeout: details.timeout || 15000,
        }).then(res => {
            if (res && res.ok) details.onload?.(res);
            else details.onerror?.(res || { error: 'request_failed' });
        }).catch(err => {
            details.onerror?.({ error: String(err?.message || err) });
        });
        return { abort() {} };
    }
    const GM = {
        info: GM_info,
        addStyle: async css => GM_addStyle(css),
        getValue: async (k, def) => GM_getValue(k, def),
        setValue: async (k, v) => GM_setValue(k, v),
        deleteValue: async k => GM_deleteValue(k),
        listValues: async () => GM_listValues(),
        registerMenuCommand: async (n, fn) => GM_registerMenuCommand(n, fn),
        xmlHttpRequest: GM_xmlhttpRequest,
    };
    try {
${script.code}
        delete window.__ytStudioScriptErrors[__id];
        return 'ok';
    } catch (err) {
        window.__ytStudioScriptErrors[__id] = String(err?.message || err);
        console.error('[YouTube Studio Userscript ' + __id + ']', err);
        return 'error:' + String(err?.message || err);
    }
})();`;
}

module.exports = {
    MAX_SCRIPTS,
    MAX_SCRIPT_BYTES,
    parseMetadata,
    matchPattern,
    matchesUrl,
    normalizeScript,
    normalizeScriptsList,
    upsertScript,
    toggleScript,
    removeScript,
    fetchScriptFromUrl,
    buildRunnerCode,
};
