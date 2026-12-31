// The internet for add-ons (api.web): search, and read a page, without anybody's paid search.
// - A page opens in a hidden window of its own: no logins, nothing kept, no pictures, sound, downloads, pop-ups or permissions.
//   Never an address on this PC or in the home network: SillyTavern itself answers there, without a password.
// - Search asks free sources one after the other until one answers with something that fits: DuckDuckGo, then the free access
//   without a key that Parallel and Exa give to AI helpers. Nothing about the user goes along but the words that are searched.
// - A page that asks whether a person is there is given up, never got around.
// The order of the sources, the check that results fit the question and the labels of a page to skip come from Fox's own NetCrawler
// for Hermes (MIT); the way Parallel and Exa answer without a key from Hermes Agent (MIT, Nous Research).
import os from 'os';
import nodeNet from 'net';

const PARTITION = 'stdesk-web'; // (not "persist:": forgotten when the app closes)
const LOAD = 20000, SETTLE = 4000, IDLE = 60000, SEARCH = 12000;
const MAX_TEXT = 400000, MAX_LINKS = 300, MAX_QUERY = 300, KEEP = 10 * 60000;
const sleep = ms => new Promise(r => { setTimeout(r, ms); });
const plain = s => String(s ?? '').replace(/\s+/g, ' ').trim();

// ---------- addresses ----------
const blocked = new nodeNet.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) blocked.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) blocked.addSubnet(a, n, 'ipv6');
// This PC, the home network, or this PC by its own address.
export function isPrivate(ip) {
    const a = String(ip).replace(/^\[|\]$/g, '').replace(/%.*$/, ''), v = nodeNet.isIP(a);
    if (!v) return false;
    const four = v === 6 ? /^(?:::ffff:|64:ff9b::)(.+)$/i.exec(a)?.[1] : null;
    if (four) { const w = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(four), n = w && (parseInt(w[1], 16) * 65536 + parseInt(w[2], 16)); return isPrivate(w ? [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.') : four); }
    if (blocked.check(a, v === 6 ? 'ipv6' : 'ipv4')) return true;
    return Object.values(os.networkInterfaces()).flat().some(i => i?.address?.replace(/%.*$/, '').toLowerCase() === a.toLowerCase());
}
const localName = h => !h.includes('.') && !h.includes(':') || /\.(?:localhost|local|lan|internal|home|home\.arpa)$/i.test(h);
// An address one may open, as Chromium writes it. Throws in plain words.
export function addressOf(given) {
    const s = String(given ?? '').trim();
    let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d+(?:\/|$)/.test(s) ? s : `https://${s}`); } catch { throw new Error('That is not a web address.'); }
    if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https addresses can be opened.');
    if (u.username || u.password) throw new Error('An address with a name or password in it can\'t be opened.');
    if (u.href.length > 2000) throw new Error('That address is too long.');
    const h = u.hostname.replace(/\.$/, '');
    if (localName(h) || isPrivate(h)) throw new Error('Addresses on this PC or in the home network can\'t be opened.');
    return u.href;
}

// ---------- search ----------
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', middot: '·', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
const untag = s => plain(String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '').replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, d, x, n) => { const c = d ? Number(d) : x ? parseInt(x, 16) : 0; return c ? (c <= 0x10ffff ? String.fromCodePoint(c) : '') : NAMED[n?.toLowerCase()] ?? all; }));
const raw = s => untag(s).replace(/ /g, '');
// The answer of a service that speaks MCP: plain JSON, or lines of events. '' when it says no.
function mcpText(t) {
    const line = t.trim().startsWith('{') ? t : t.split(/\r\n|\r|\n/).filter(l => l.startsWith('data: ')).map(l => l.slice(6)).find(l => /"result"/.test(l)), r = JSON.parse(line || '{}').result;
    return r && !r.isError ? (r.content || []).map(c => c.text || '').join('\n---\n') : '';
}
const mcp = (name, args) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
export const SOURCES = [
    {
        // (page: opened as a page; a plain request gets no results there)
        name: 'DuckDuckGo', page: true, url: q => `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`,
        read: t => t.split(/(?=<a\b[^>]*\bclass=["']result-link["'])/).slice(1).map(x => {
            const [, attrs, title] = /^<a\b([^>]*)>([\s\S]*?)<\/a>/.exec(x) || [], href = raw(/\bhref=["']([^"']*)["']/.exec(attrs)?.[1]), to = /[?&]uddg=([^&]+)/.exec(href)?.[1];
            let url = href; try { if (to) url = decodeURIComponent(to); } catch { /* as it is */ }
            return { title: untag(title), url, text: untag(/class=["']result-snippet["'][^>]*>([\s\S]*?)<\/td>/.exec(x)?.[1]) };
        }).filter(x => !/^(?:https?:)?\/\/(?:[\w-]+\.)*duckduckgo\.com\//.test(x.url)), // (advertisements)
    },
    {
        name: 'Parallel', url: () => 'https://search.parallel.ai/mcp', ask: q => mcp('web_search', { objective: q, search_queries: [q] }),
        read: t => (JSON.parse(mcpText(t) || '{}').results || []).map(x => ({ title: plain(x.title), url: String(x.url || ''), text: plain((x.excerpts || []).join(' ')) })),
    },
    {
        name: 'Exa', url: () => 'https://mcp.exa.ai/mcp', ask: q => mcp('web_search_exa', { query: q, numResults: 8 }),
        read: t => mcpText(t).split('\n---\n').map(b => ({ title: plain(/^Title:(.*)$/m.exec(b)?.[1]), url: plain(/^URL:(.*)$/m.exec(b)?.[1]), text: plain(/^(?:Highlights|Text):([\s\S]*)/m.exec(b)?.[1]) })),
    },
];
// Only what can be opened, each address once.
export function cleanHits(list, address = addressOf) {
    const seen = new Set(), out = [];
    for (const x of list) { let url; try { url = address(x.url); } catch { continue; } if (seen.has(url) || !x.title) continue; seen.add(url); out.push({ title: x.title.slice(0, 200), url, text: String(x.text || '').slice(0, 400) }); }
    return out.slice(0, 10);
}
// Some sources send anything rather than nothing to a program: a third of the results must hold a word of the question.
export function fits(query, hits) {
    const q = query.toLowerCase(), words = (q.match(/[\p{L}\p{N}]{3,}/gu) || []).filter(w => !['the', 'and', 'for', 'what', 'how', 'who', 'site', 'are', 'was'].includes(w));
    for (const run of q.match(/[\u3040-\u9fff\uac00-\ud7af]{2,}/g) || []) for (let i = 0; i + 1 < run.length; i++) words.push(run.slice(i, i + 2));
    if (!words.length) return hits.length > 0;
    return hits.filter(h => { const t = `${h.title} ${h.url} ${h.text}`.toLowerCase(); return words.some(w => t.includes(w)); }).length >= Math.max(1, hits.length / 3);
}

// ---------- reading a page (this function runs in it, in a world of its own) ----------
/* eslint-disable no-undef */
function readPage(maxText, maxLinks) {
    const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'NAV', 'FOOTER', 'BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'DIALOG', 'OBJECT', 'CANVAS', 'VIDEO', 'AUDIO', 'HEAD']);
    const BLOCK = /^(?:block|flex|grid|table|list-item|flow-root|table-row|table-caption)$/, links = new Map();
    const skipped = e => SKIP.has(e.tagName.toUpperCase()) || e.hidden || e.getAttribute('aria-hidden') === 'true' || /^(?:navigation|banner|contentinfo|dialog|alertdialog|search|menu|menubar|toolbar)$/.test(e.getAttribute('role') || '') || /(?:^|[\s_-])(?:cookie|consent|gdpr|newsletter|breadcrumbs?|share-buttons|navbox|mw-editsection|toc)(?:$|[\s_-])/i.test(`${typeof e.className === 'string' ? e.className : ''} ${e.id}`) && (e.textContent || '').length < 4000;
    const flat = s => s.replace(/\s+/g, ' ');
    let size = 0;
    const walk = (node, pre, main) => {
        let out = '';
        for (const n of node.shadowRoot ? [...node.shadowRoot.childNodes, ...node.childNodes] : node.tagName === 'SLOT' && !node.childNodes.length ? [] : node.childNodes) {
            if (size > maxText) return out;
            if (n.nodeType === 3) { const t = pre ? n.data : flat(n.data); out += t; size += t.length; continue; }
            if (n.nodeType !== 1 || skipped(n)) continue;
            const tag = n.tagName.toUpperCase(), css = getComputedStyle(n);
            if (css.display === 'none' || css.visibility === 'hidden') continue;
            if (tag === 'ASIDE' && !main) continue;
            if (tag === 'BR') { out += '\n'; continue; }
            if (tag === 'HR') { out += '\n\n'; continue; }
            const isPre = pre || tag === 'PRE', t = walk(n, isPre, main);
            if (!t.trim()) { if (/\s/.test(t)) out += ' '; continue; }
            if (tag === 'A') { const to = n.href, words = flat(t).trim(); if (typeof to === 'string' && /^https?:/.test(to) && words.length > 1 && links.size < maxLinks) { const u = to.split('#')[0]; if (u !== location.href.split('#')[0] && !links.has(u)) links.set(u, words.slice(0, 120)); } }
            const h = /^H([1-6])$/.exec(tag);
            if (h) out += `\n\n${'#'.repeat(h[1])} ${flat(t).trim()}\n\n`;
            else if (tag === 'PRE') out += `\n\n\`\`\`\n${t.replace(/\n+$/, '')}\n\`\`\`\n\n`;
            else if (tag === 'LI') out += `\n- ${t.trim().replace(/\n{2,}/g, '\n').replace(/\n/g, '\n  ')}`;
            else if (tag === 'TD' || tag === 'TH') out += ` ${flat(t).trim()} |`;
            else if (tag === 'TR') out += `\n|${t}`;
            else if (tag === 'P' || tag === 'BLOCKQUOTE' || tag === 'TABLE' || tag === 'UL' || tag === 'OL' || tag === 'DL') out += `\n\n${t.trim()}\n\n`;
            else if (!pre && BLOCK.test(css.display)) out += `\n${t}\n`;
            else out += t;
        }
        return out;
    };
    const tidy = s => s.split('\n').map(l => (/^\s*- |^ {2}/.test(l) ? l.trimEnd() : l.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!document.body) return { title: document.title, text: '', links: [], url: location.href };
    // The part the page itself calls its content, when it holds a good part of the text; else all of it.
    const long = e => (e.innerText || '').length, whole = long(document.body), list = [...document.querySelectorAll('main article, main, [role=main], article, #mw-content-text, #content, .markdown-body')].map(e => [e, long(e)]);
    const some = list.filter(([, n]) => n > 200 && n >= whole * 0.4).sort((a, b) => a[1] - b[1])[0];
    let text = tidy(walk(some ? some[0] : document.body, false, !!some));
    if (some && text.length < 200) { links.clear(); size = 0; text = tidy(walk(document.body, false, true)); }
    return { title: flat(document.title).trim().slice(0, 200), text: text.slice(0, maxText), links: [...links].map(([url, words]) => ({ text: words, url })), url: location.href };
}
/* eslint-enable no-undef */
const GUARDED = /just a moment|prove your humanity|not a (?:ro)?bot\b|attention required|verify(?:ing)? (?:that )?you are (?:a )?human|are you a (?:robot|human)|unusual traffic|security (?:check|verification)|checking (?:if the site connection is secure|your browser)|enable javascript and cookies to continue|access denied|captcha/i;

const guards = page => page.text.length < 1500 && (GUARDED.test(page.title) || GUARDED.test(page.text.slice(0, 600)));
// local: for the tests only, one address of this PC that stands for the internet.
export function createWeb({ BrowserWindow, session, log = () => {}, sources = SOURCES, local = '' }) {
    let win = null, ses = null, timer = null, queue = Promise.resolve(), main = null;
    const pages = new Map(), found = new Map(); // address → page, question → answer
    const keep = (map, key, x) => { map.delete(key); map.set(key, { at: Date.now(), x }); if (map.size > 20) map.delete(map.keys().next().value); return x; }, kept = (map, key) => { const o = map.get(key); return o && Date.now() - o.at < KEEP ? o.x : null; };
    const mine = local ? new URL(local).host : '';
    const address = given => { if (mine) { try { const u = new URL(given); if (u.host === mine) return u.href; } catch { /* below */ } } return addressOf(given); };
    function open() {
        if (ses) return ses;
        ses = session.fromPartition(PARTITION);
        ses.setPermissionRequestHandler((_w, _p, done) => done(false)); ses.setPermissionCheckHandler(() => false);
        ses.on('will-download', (e, item) => { e.preventDefault(); if (main && item.getURLChain().includes(main.at)) main.file = true; });
        // Every request of a page, also after a redirect and from its scripts: a name that leads to this PC is one of this PC.
        ses.webRequest.onBeforeRequest((d, done) => {
            const no = () => { if (d.resourceType === 'mainFrame' && main) main.no = true; done({ cancel: true }); };
            let u; try { u = new URL(d.url); } catch { return no(); }
            if (/^(?:data|blob|about):$/.test(u.protocol)) return done({});
            if (['image', 'media', 'font', 'object'].includes(d.resourceType)) return done({ cancel: true });
            if (mine && u.host === mine) return done({});
            const h = u.hostname.replace(/\.$/, '');
            if (!/^(?:https?|wss?):$/.test(u.protocol) || localName(h) || isPrivate(h)) return no();
            if (nodeNet.isIP(h.replace(/^\[|\]$/g, ''))) return done({});
            // (not found: behind a proxy that looks names up itself)
            ses.resolveHost(h).then(r => (r.endpoints.some(e => isPrivate(e.address)) ? no() : done({})), () => done({}));
        });
        ses.webRequest.onHeadersReceived((d, done) => { if (d.resourceType === 'mainFrame' && main) { main.status = d.statusCode; main.at = d.url; main.type = String(Object.entries(d.responseHeaders || {}).find(([k]) => k.toLowerCase() === 'content-type')?.[1]?.[0] || ''); } done({}); });
        return ses;
    }
    const close = () => { clearTimeout(timer); timer = null; const w = win; win = null; if (w && !w.isDestroyed()) w.destroy(); };
    function windowOf() {
        clearTimeout(timer);
        if (win && !win.isDestroyed()) return win;
        open();
        win = new BrowserWindow({ show: false, width: 1280, height: 1600, skipTaskbar: true, focusable: false, webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, disableDialogs: true, spellcheck: false, webgl: false, images: false, autoplayPolicy: 'user-gesture-required' } });
        const c = win.webContents;
        c.setAudioMuted(true); c.setWindowOpenHandler(() => ({ action: 'deny' })); c.on('will-prevent-unload', e => e.preventDefault()); c.on('render-process-gone', close);
        for (const ev of ['will-navigate', 'will-frame-navigate']) c.on(ev, e => { if (!/^(?:https?|about|data|blob):/i.test(e.url)) e.preventDefault(); });
        return win;
    }
    const stopped = signal => { if (signal?.aborted) throw new Error('stopped'); };
    // One thing at a time in the one window.
    const alone = fn => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };

    // html: the page as it is built, not its text
    async function load(url, signal, { html = false } = {}) {
        stopped(signal);
        const w = windowOf(), c = w.webContents; main = { at: url, status: 0, type: '', no: false, file: false };
        const here = main, off = () => { if (!c.isDestroyed()) c.stop(); }; signal?.addEventListener('abort', off);
        try {
            let error = null, ready = false; const onReady = () => { if (/^https?:/.test(c.getURL())) ready = true; };
            c.on('dom-ready', onReady);
            // (stopped by a page that sends on to another one: that one is on its way)
            c.loadURL(url).catch(e => { if (e.errno !== -3 && e.code !== 'ERR_ABORTED') error = e; });
            const failed = () => { if (!here.no && error) throw new Error(`The page couldn't be opened (${/ERR_[A-Z_]+/.exec(`${error.code} ${error.message}`)?.[0] || 'no connection'}).`); };
            for (const end = Date.now() + LOAD; !ready && !error && !here.no && !here.file && Date.now() < end && !w.isDestroyed(); await sleep(50)) stopped(signal);
            if (!c.isDestroyed()) c.off('dom-ready', onReady);
            stopped(signal);
            if (here.no) throw new Error('That page leads to an address on this PC or in the home network: it wasn\'t opened.');
            if (here.file || /^application\/(?:pdf|zip|octet-stream|x-)|^(?:image|audio|video)\//i.test(here.type)) throw new Error(`That address is a file (${/pdf/i.test(here.type) || /\.pdf(?:$|[?#])/i.test(url) ? 'a PDF' : here.type || 'a download'}), not a page: it can't be read.`);
            failed(); if (!ready) throw new Error('The page didn\'t answer in time.');
            // (Electron runs nothing in a page that is still loading, and some never end: what is there by then counts)
            for (const end = Date.now() + SETTLE; !c.isDestroyed() && c.isLoadingMainFrame() && Date.now() < end; await sleep(50)) stopped(signal);
            if (!c.isDestroyed() && c.isLoadingMainFrame()) c.stop();
            failed(); // (Chromium shows a page of its own for an error)
            if (html) return { status: here.status, html: await c.executeJavaScriptInIsolatedWorld(77, [{ code: 'document.documentElement.outerHTML' }]) };
            // Pages that build themselves: until their text stays the same.
            const read = async () => c.executeJavaScriptInIsolatedWorld(77, [{ code: `(${readPage})(${MAX_TEXT}, ${MAX_LINKS})` }]);
            let page = null, last = -1, same = 0;
            // (a site that looks at the browser first and then goes on by itself gets a moment longer)
            for (const start = Date.now(); Date.now() - start < (page && guards(page) ? 2 : 1) * SETTLE; await sleep(250)) {
                stopped(signal);
                page = await Promise.race([read().catch(() => null), sleep(5000).then(() => null)]) || page;
                const n = page?.text.length || 0; same = n === last ? same + 1 : 0; last = n;
                if (same >= (n > 500 ? 1 : 6) && !(page && guards(page))) break;
            }
            if (here.no) throw new Error('That page leads to an address on this PC or in the home network: it wasn\'t opened.');
            if (!page) throw new Error('The page doesn\'t answer.');
            if (guards(page)) throw new Error('The site only lets people in, not programs. Try another page, or ask the user to paste the text.');
            if (here.status >= 400) throw new Error(`The site answered with an error (${here.status}).`);
            if (!page.text) throw new Error('There is no text on that page.');
            return { ...page, status: here.status };
        } finally {
            signal?.removeEventListener('abort', off);
            main = null;
            // Its scripts stop too. (Waited for: it would stop the next page.)
            if (!c.isDestroyed()) { c.stop(); await Promise.race([c.loadURL('about:blank').catch(() => {}), sleep(2000)]); }
            timer = setTimeout(close, IDLE); timer.unref?.();
        }
    }
    return {
        // → { url, title, text (Markdown), links: [{ text, url }] }. Read again within ten minutes: from memory.
        async read(given, { signal = null } = {}) {
            const url = address(given);
            return kept(pages, url) || keep(pages, url, await alone(() => load(url, signal)));
        },
        // → { source, results: [{ title, url, text }] }
        async search(given, { signal = null } = {}) {
            const q = plain(given).slice(0, MAX_QUERY); if (!q) throw new Error('What should be searched for?');
            const old = kept(found, q); if (old) return old;
            const s = open(), said = [];
            for (const x of mine ? sources.filter(y => y.page) : sources) {
                stopped(signal);
                try {
                    if (x.page) {
                        const r = await alone(() => load(mine ? `${local}/search?q=${encodeURIComponent(q)}` : x.url(q), signal, { html: true })), hits = cleanHits(x.read(r.html), address);
                        if (hits.length && fits(q, hits)) return keep(found, q, { source: x.name, results: hits });
                        said.push(`${x.name} ${r.status}, ${hits.length ? 'nothing that fits' : 'no results'}`); continue;
                    }
                    const t = AbortSignal.timeout(SEARCH), r = await s.fetch(x.url(q), { ...(x.ask?.(q) || {}), credentials: 'omit', bypassCustomProtocolHandlers: true, signal: signal ? AbortSignal.any([t, signal]) : t });
                    const body = await r.text(); if (!r.ok) { said.push(`${x.name} ${r.status}`); continue; }
                    const hits = cleanHits(x.read(body)); if (hits.length && fits(q, hits)) return keep(found, q, { source: x.name, results: hits });
                    said.push(`${x.name} ${r.status}, ${hits.length ? 'nothing that fits' : 'no results'}`);
                } catch (e) { stopped(signal); said.push(`${x.name} ${e.name === 'TimeoutError' ? 'no answer' : e.message}`); }
            }
            log(`Web search: no source had an answer (${said.join('; ').slice(0, 300)}).`); // (never what was searched)
            if (said.every(x => /200, no results$/.test(x))) return { source: '', results: [] };
            throw new Error('No search source answered. Check the internet connection, or try again in a minute with other words.');
        },
        close,
    };
}
