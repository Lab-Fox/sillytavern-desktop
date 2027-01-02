// Desktop extensions: add-ons for this app (not for SillyTavern). Each one
// is a folder in <userData>/extensions/<id>/ with a manifest.json, an
// optional main-process module and an optional launcher panel script.
//
// Extensions are off until the user turns them on: their main module runs
// with full Node access, like the app itself. Everything an extension
// registers through its `api` object is tracked, so turning it off undoes
// it (menu items, page styles/scripts, handlers, events). See EXTENSIONS.md.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { createRequire } from 'module';
import crypto from 'crypto';
import { net, session } from 'electron';
import { contextsOf } from './contextmenu.js';
import { openJournal } from './changes.js';
import { plainCss } from './themecss.js';

const require = createRequire(import.meta.url);

const MANIFEST = 'manifest.json';
const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const BTN_ID = /^[a-z0-9_-]{1,40}$/i;
const SAFE_ICON = /^fa-(solid|regular|brands)\s+fa-[a-z0-9-]+$/;
export const cleanIcon = raw => (typeof raw === 'string' && SAFE_ICON.test(raw.trim()) ? raw.trim() : 'fa-solid fa-puzzle-piece');
export const cleanBadge = n => Math.max(0, Math.min(9999, Math.floor(Number(n) || 0)));

let host = null;   // see initExtensions
let dir = '';
const loaded = new Map(); // id → { manifest, module, reg, error }
const pages = new Set();  // SillyTavern page webContents
const ready = new WeakSet(); // pages whose current document passed dom-ready
const listeners = new Map(); // event → Set of { id, fn }

// host: { userData, appVersion, logLine, isEnabled(id),
//         sillytavern: { folder, url, info, openTab(path) } }
export function initExtensions(h) {
    host = h;
    dir = path.join(h.userData, 'extensions');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}
export const extensionsDir = () => dir;
// (taken away twice: indexOf says -1 then, and that would be the last one of the list)
export const drop = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };

// ---------- discovery ----------
function readManifest(id) {
    const m = JSON.parse(fs.readFileSync(path.join(dir, id, MANIFEST), 'utf8'));
    if (!m || typeof m !== 'object') throw new Error('manifest.json is not an object.');
    for (const k of ['main', 'panel', 'sidepanel', 'page']) {
        if (m[k] == null) continue;
        const file = path.resolve(dir, id, String(m[k]));
        if (!file.startsWith(path.resolve(dir, id) + path.sep)) throw new Error(`"${k}" must point inside the extension folder.`);
    }
    return m;
}

// Its name and description in the app's language, when the manifest has them ("translations": { ja: { name, description } }).
const own = m => ({ name: m.name, description: m.description, ...m.translations?.[host.language?.()] });
export function list() {
    let ids = [];
    // (.old: left over from an update that was interrupted)
    try { ids = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && ID.test(d.name) && !d.name.endsWith('.old')).map(d => d.name); } catch { /* no folder yet */ }
    return ids.map(id => {
        const e = { id, name: id, version: '', author: '', description: '', uses: [], enabled: host.isEnabled(id), active: loaded.has(id) && !loaded.get(id).error, hasPanel: false, sidepanel: null, fromCatalog: fs.existsSync(path.join(dir, id, '.desktop-addon.json')), error: loaded.get(id)?.error || '' };
        try {
            const m = readManifest(id);
            Object.assign(e, {
                name: String(own(m).name || id).slice(0, 60), version: String(m.version || '').slice(0, 20),
                author: String(m.author || '').slice(0, 60), description: String(own(m).description || '').slice(0, 300),
                hasPanel: !!m.panel,
                sidepanel: m.sidepanel ? String(m.sidepanel) : null,
                uses: (Array.isArray(m.uses) ? m.uses : []).map(String).slice(0, 12),
            });
            if (m.minAppVersion && newer(m.minAppVersion, host.appVersion)) e.error = `Needs SillyTavern Desktop ${m.minAppVersion} or newer.`;
        } catch (err) { e.error = `Broken manifest.json: ${err.message}`; }
        return e;
    }).sort((a, b) => a.name.localeCompare(b.name));
}

const newer = (a, b) => {
    const parts = v => String(v).split(/[.-]/).map(Number), pa = parts(a), pb = parts(b); // ("1.9.2-dev.1" is 1.9.2, as in addons.js)
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
};

// ---------- lifecycle ----------
export async function activateEnabled() {
    for (const e of list()) if (e.enabled && !e.error) await activate(e.id);
}

export async function activate(id) {
    if (loaded.has(id)) await deactivate(id);
    const reg = { menu: [], context: [], styles: [], scripts: [], handlers: new Map(), pageHandlers: new Map(), panelHandlers: new Map(), panelOpen: new Set(), launcherHandlers: new Map(), charButtons: new Map(), barButtons: new Map(), events: [] };
    const entry = { id, manifest: null, module: null, reg, error: '', icon: 'fa-solid fa-puzzle-piece', badge: 0 };
    loaded.set(id, entry);
    try {
        entry.manifest = readManifest(id);
        entry.icon = cleanIcon(entry.manifest.icon);
        if (entry.manifest.minAppVersion && newer(entry.manifest.minAppVersion, host.appVersion)) throw new Error(`needs SillyTavern Desktop ${entry.manifest.minAppVersion} or newer`);
        if (entry.manifest.main) {
            // Reload must pick up edited files: CommonJS modules are cached by
            // path (cleared here), ES modules by URL (the query string).
            const extDir = path.join(dir, id) + path.sep;
            for (const f of Object.keys(require.cache)) if (f.startsWith(extDir)) delete require.cache[f];
            const url = `${pathToFileURL(path.join(dir, id, entry.manifest.main)).href}?v=${Date.now()}`;
            const mod = await import(url);
            entry.module = mod.activate ? mod : mod.default;
            await entry.module?.activate?.(makeApi(id, entry));
        }
        say(id, 'turned on.');
    } catch (err) {
        entry.error = err.message;
        say(id, `ERROR: could not start: ${err.message}`);
        undo(entry);
    }
    host.changed?.();
}

export async function deactivate(id) {
    const entry = loaded.get(id);
    if (!entry) return;
    try { await entry.module?.deactivate?.(); } catch (err) { say(id, `ERROR while turning off: ${err.message}`); }
    undo(entry);
    say(id, 'turned off.');
    loaded.delete(id);
    host.changed?.();
}

export async function reloadAll() {
    for (const id of [...loaded.keys()]) await deactivate(id);
    await activateEnabled();
}

function undo(entry) {
    const { reg } = entry;
    entry.badge = 0;
    reg.menu.length = 0;
    reg.context.length = 0;
    reg.pageHandlers.clear();
    reg.panelHandlers.clear();
    reg.panelOpen.clear();
    reg.launcherHandlers.clear();
    reg.charButtons.clear();
    reg.barButtons.clear();
    host.webview?.destroyForExtension?.(entry.id);
    for (const s of reg.styles) removeStyle(s);
    reg.styles.length = 0;
    reg.scripts.length = 0;
    reg.handlers.clear();
    for (const ev of reg.events) listeners.get(ev.event)?.delete(ev);
    reg.events.length = 0;
}

const say = (id, msg) => host.logLine(`[extension ${loaded.get(id)?.manifest?.name || id}] ${msg}`);

// ---------- the api object an extension gets ----------
function makeApi(id, entry) {
    const { reg } = entry;
    const dataFile = path.join(dir, id, 'data.json');
    // Another program (virus scanner, backup) may hold the file for a moment: tried again, and never taken for an empty one.
    const patiently = fn => { for (let i = 0; ; i++) { try { return fn(); } catch (e) { if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15); } } };
    const readForSure = () => { let text; try { text = patiently(() => fs.readFileSync(dataFile, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } try { return JSON.parse(text) || {}; } catch { return {}; } };
    const readData = () => { try { return readForSure(); } catch { return {}; } };
    return Object.freeze({
        id,
        dir: path.join(dir, id),
        appVersion: host.appVersion,
        log: msg => say(id, String(msg)),
        storage: Object.freeze({
            get: (key, fallback) => { const d = readData(); return key in d ? d[key] : fallback; },
            set: (key, value) => { const d = readForSure(); d[key] = value; const tmp = `${dataFile}.tmp`; fs.writeFileSync(tmp, JSON.stringify(d, null, 2)); patiently(() => fs.renameSync(tmp, dataFile)); }, // (whole or not at all: a crash in between would lose every setting)
            all: () => readData(),
        }),
        // Events: 'server-started', 'server-stopped', 'profile-switched' ({ folder }),
        // 'install-moved' ({ from, to, at }: the app moved the SillyTavern folder),
        // 'quit' (may return a promise; all quit handlers get 2 s together).
        // Returns an unsubscribe function.
        on(event, fn) {
            const ev = { id, event, fn };
            if (!listeners.has(event)) listeners.set(event, new Set());
            listeners.get(event).add(ev);
            reg.events.push(ev);
            return () => { listeners.get(event)?.delete(ev); };
        },
        sillytavern: Object.freeze({
            folder: () => host.sillytavern.folder(),
            url: () => host.sillytavern.url(),
            info: () => host.sillytavern.info(),
            // The app's own "Move SillyTavern": [{ from, to, at }], the latest last.
            moves: () => (host.sillytavern.moves?.() || []).map(m => ({ ...m })),
            openTab: (p = '/') => host.sillytavern.openTab(String(p)),
            // A request to SillyTavern's own API (this PC's server of the active
            // profile), with a session of the app's own. JSON in, JSON (or text) out.
            request: (method, p, body) => host.sillytavern.request(checkMethod(method), checkApiPath(p), body),
            // One of the app's named functions (stpage.js) in the SillyTavern
            // page: version, profiles, tokenCount, generate. opts: { onChunk, signal }.
            page: (name, args, opts = {}) => host.sillytavern.page(String(name), args, { onChunk: typeof opts.onChunk === 'function' ? opts.onChunk : null, signal: opts.signal || null }),
            // Its page anew even when it hangs. What wasn't saved is lost: try page('reloadPage') first.
            restartPage: () => host.sillytavern.restartPage(),
        }),
        // CSS that somebody else wrote (an AI, a download): checked as themes are, nothing in it can load from outside.
        // { css, errors: [{ line, message }] }; css is empty when there are errors.
        css: Object.freeze({ check: text => plainCss(String(text ?? '')) }),
        // SillyTavern pages: styles and scripts apply to every open page and
        // every page loaded later, until removed or the extension is off.
        pages: Object.freeze({
            addStyle(css) {
                const s = { css: String(css), keys: new Map() };
                reg.styles.push(s);
                for (const wc of pages) applyStyle(wc, s);
                return { remove: () => { removeStyle(s); drop(reg.styles, s); } };
            },
            addScript(code) {
                const s = { code: String(code) };
                reg.scripts.push(s);
                for (const wc of pages) runIn(wc, s.code, id);
                return { remove: () => { drop(reg.scripts, s); } };
            },
            run: code => Promise.all([...pages].map(wc => runIn(wc, String(code), id))),
            count: () => pages.size,
            // Page code calls it with SillyTavernDesktop.invoke(<id>, channel, ...args).
            // fn(page, ...args): page = { url, run(code), insertText(text) }.
            handle(channel, fn) { reg.pageHandlers.set(String(channel), fn); },
        }),
        // Entries in the right-click menu of SillyTavern pages.
        contextMenu: Object.freeze({
            add(item) {
                const it = {
                    // A string (%s = selection) or a function(info) → string ('' hides the entry).
                    label: typeof item.label === 'function' ? item.label : String(item.label || '').slice(0, 80),
                    group: item.group === 'spelling' ? 'spelling' : '',
                    contexts: (Array.isArray(item.contexts) && item.contexts.length ? item.contexts : ['all']).map(String),
                    when: typeof item.when === 'function' ? item.when : null,
                    click: item.click,
                };
                reg.context.push(it);
                return { remove: () => { drop(reg.context, it); } };
            },
        }),
        // The test SillyTavern (bench.js): a second one with made-up characters and a made-up AI, in a hidden window that reaches
        // nothing outside. Event 'bench-changed' when its state changes.
        bench: Object.freeze({
            info: () => host.bench.info(), start: () => host.bench.start(), stop: () => host.bench.stop(), reset: () => host.bench.reset(), remove: () => host.bench.remove(), reload: () => host.bench.reload(),
            errors: () => host.bench.errors(), clearErrors: () => host.bench.clearErrors(), show: () => host.bench.show(), hide: () => host.bench.hide(),
            run: (code, ms) => host.bench.run(code, ms), trial: (folder, files, more) => host.bench.trial(String(folder), files ? { ...files } : null, more || {}), sent: () => host.bench.sent(),
            // (which extension breaks or slows it: copies of the user's in it, starts with some off, and who uses the processor)
            borrow: list => host.bench.borrow(list), round: o => host.bench.round(o), measure: (code, ms) => host.bench.measure(code, ms), picture: async (o = {}) => `data:image/png;base64,${(await host.bench.picture({ width: Math.max(200, Math.min(1280, Number(o.width) || 900)) })).toString('base64')}`,
        }),
        // The internet (web.js): a search without a key, and a page as text, in a hidden browser without the user's logins. Never an address
        // on this PC or in the home network. Ask the user before the first time: what is searched for leaves the PC.
        web: Object.freeze({
            search: (query, o = {}) => host.web.search(String(query), { signal: o.signal || null }), // → { source, results: [{ title, url, text }] }
            read: (url, o = {}) => host.web.read(String(url), { signal: o.signal || null }), // → { url, title, text, links: [{ text, url }] }
        }),
        // The AI apps for text that the launcher runs right now: [{ id, name, url (OpenAI-style, …/v1), key, context }].
        // Event 'ai-apps-changed' when one starts, is ready or stops.
        aiApps: Object.freeze({ running: () => host.talking?.() || [] }),
        // Code nobody vouches for, in a closed page (sandbox.js): no Node, no files, no internet, no SillyTavern. What it may do is what
        // `ask(name, args)` does for it, for the names in `can`. names(code) → the tools it has; run(code, tool, args, …) → its answer.
        sandbox: Object.freeze({
            names: (code, o = {}) => host.sandbox.names(String(code), { ms: Math.min(60000, Number(o.ms) || 10000), signal: o.signal || null }),
            run: (code, tool, args, o = {}) => host.sandbox.run(String(code), String(tool), args, { can: Array.isArray(o.can) ? o.can.map(String) : [], ask: typeof o.ask === 'function' ? o.ask : null, ms: Math.min(120000, Number(o.ms) || 30000), signal: o.signal || null }),
        }),
        // Before changing SillyTavern's files: record the change (copies of the
        // files it will touch, in <extension>/user/changes). See changes.js.
        changes: openJournal(path.join(dir, id)),
        // Files for the user, at a place they choose in a dialog. → the path, or null when they didn't. A folder: { 'a/b.txt': text }, always a new one.
        files: Object.freeze({
            save: ({ name, text }) => host.saveFile({ name: String(name), text: String(text) }),
            saveFolder: ({ name, files }) => host.saveFolder({ name: String(name), files: { ...files } }),
        }),
        // A file from the web into <extension>/downloads/ (kept on updates).
        download: (url, o = {}) => downloadFor(id, url, o),
        // Words SillyTavern's red underline accepts (Chromium's own dictionary,
        // in every session SillyTavern pages use). Words stay after the
        // extension turns off; remove them yourself if you need to.
        spellcheck: Object.freeze({
            add: words => forSessions(s => words.forEach(w => s.addWordToSpellCheckerDictionary(String(w)))),
            remove: words => forSessions(s => words.forEach(w => s.removeWordFromSpellCheckerDictionary(String(w)))),
            list: () => session.defaultSession.listWordsInSpellCheckerDictionary(),
            // Windows' spellchecker is the only one left (Electron 41 has no other).
            // Add-ons already released call these, so they keep answering.
            engine: () => ({ engine: 'windows', chosen: 'windows' }),
            setEngine: () => ({ engine: 'windows', restart: false }),
        }),
        // Restart the whole app. Asks nothing.
        app: Object.freeze({
            relaunch: () => host.relaunch(),
            // { plus: is SillyTavern+ on, parts: { strip, quickBar, … } its switches }
            info: () => host.appInfo?.() || {},
            // What Ask mode says about SillyTavern's controls: [{ sel: ['#id'], name, text, words }] (English)
            guide: () => host.guide?.() || [],
        }),
        // Items under "Extensions" in the SillyTavern window's menu.
        menu: Object.freeze({
            add(item) {
                const it = { label: String(item.label), click: item.click };
                reg.menu.push(it);
                return { remove: () => { drop(reg.menu, it); } };
            },
        }),
        // The add-on's side panel in the SillyTavern window (manifest "sidepanel").
        sidepanel: Object.freeze({
            // The panel page calls it with desktopPanel.invoke(channel, ...args).
            handle(channel, fn) { reg.panelHandlers.set(String(channel), fn); },
            // To every open panel of this add-on (JSON-serialisable).
            send: message => host.sidepanelSend?.(id, message),
            // Shows this add-on's panel in the SillyTavern window in front (from a
            // right-click or menu entry of yours). False: no window to show it in.
            open: () => host.sidepanelOpen?.(id) || false,
            // A panel of this add-on has loaded (opened, or its page reloaded).
            onOpen(fn) { reg.panelOpen.add(fn); return () => { reg.panelOpen.delete(fn); }; },
            // Number badge on the Add-ons button and menu (0 hides it).
            badge(n) {
                const next = cleanBadge(n);
                if (entry.badge === next) return next;
                entry.badge = next;
                host.changed?.();
                return next;
            },
        }),
        // The add-on's own page in the launcher (manifest "page", addonpages.js).
        launcherPage: Object.freeze({
            // The page calls it with desktopPage.invoke(channel, ...args).
            handle(channel, fn) { reg.launcherHandlers.set(String(channel), fn); },
            // To the page, if it is open (JSON-serialisable).
            send: message => host.launcherPageSend?.(id, message),
        }),
        // Buttons and notices in SillyTavern's character edit form.
        character: Object.freeze({
            // Something about a card is different now: the form asks each button's state() again.
            changed: () => { host.changed?.(); },
            button(spec) {
                if (!spec || typeof spec !== 'object') throw new Error('character.button expects an object.');
                const btnId = String(spec.id || '').trim();
                if (!BTN_ID.test(btnId)) throw new Error('character.button id must be 1-40 letters, digits, _ or -.');
                const label = String(spec.label || '').trim().slice(0, 60);
                if (!label) throw new Error('character.button requires a label.');
                if (typeof spec.click !== 'function') throw new Error('character.button requires a click function.');
                const def = {
                    id: btnId,
                    icon: cleanIcon(spec.icon || entry.icon),
                    label,
                    title: String(spec.title || label).trim().slice(0, 120),
                    state: typeof spec.state === 'function' ? spec.state : null,
                    click: spec.click,
                };
                reg.charButtons.set(btnId, def);
                host.changed?.();
                return {
                    remove: () => {
                        if (reg.charButtons.delete(btnId)) host.changed?.();
                    },
                };
            },
        }),
        // Top-bar buttons in the SillyTavern window (stbar.html).
        bar: Object.freeze({
            button(spec) {
                if (!spec || typeof spec !== 'object') throw new Error('bar.button expects an object.');
                const btnId = String(spec.id || '').trim();
                if (!BTN_ID.test(btnId)) throw new Error('bar.button id must be 1-40 letters, digits, _ or -.');
                if (typeof spec.click !== 'function') throw new Error('bar.button requires a click function.');
                const def = {
                    id: btnId,
                    icon: /^[a-z0-9_-]{1,24}$/i.test(String(spec.icon || '')) ? String(spec.icon).toLowerCase() : 'media',
                    title: String(spec.title || spec.label || btnId).trim().slice(0, 120),
                    label: String(spec.label || '').trim().slice(0, 24),
                    active: Boolean(spec.active),
                    playing: Boolean(spec.playing),
                    badge: cleanBadge(spec.badge || 0),
                    click: spec.click,
                };
                reg.barButtons.set(btnId, def);
                host.changed?.();
                return Object.freeze({
                    update(patch = {}) {
                        if (!reg.barButtons.has(btnId)) return;
                        if (patch.icon !== undefined && /^[a-z0-9_-]{1,24}$/i.test(String(patch.icon || ''))) def.icon = String(patch.icon).toLowerCase();
                        if (patch.title !== undefined) def.title = String(patch.title || '').trim().slice(0, 120);
                        if (patch.label !== undefined) def.label = String(patch.label || '').trim().slice(0, 24);
                        if (patch.active !== undefined) def.active = Boolean(patch.active);
                        if (patch.playing !== undefined) def.playing = Boolean(patch.playing);
                        if (patch.badge !== undefined) def.badge = cleanBadge(patch.badge || 0);
                        host.changed?.();
                    },
                    remove() {
                        if (reg.barButtons.delete(btnId)) host.changed?.();
                    },
                });
            },
        }),
        // Layered persistent webviews (mediaview.js: hidden | background | pip | split | full).
        webview: Object.freeze({
            create: (opts = {}) => {
                if (!host.webview?.create) throw new Error('Layered webviews are unavailable.');
                return host.webview.create(id, opts);
            },
        }),
        // Chrome Web Store extensions installed in ST-Desktop (chromeext.js).
        chromeExtensions: Object.freeze({
            list: () => (host.chromeExtensions?.list ? host.chromeExtensions.list() : []),
            openStore: () => Boolean(host.chromeExtensions?.openStore?.()),
        }),
        // Called from the extension's launcher panel with ext.invoke(channel, ...args).
        handle(channel, fn) { reg.handlers.set(String(channel), fn); },
    });
}

// What api.sillytavern.request may reach: SillyTavern's API and its version.
function checkMethod(m) {
    const method = String(m || '').toUpperCase();
    if (method !== 'GET' && method !== 'POST') throw new Error('Only GET and POST requests are allowed.');
    return method;
}
function checkApiPath(p) {
    const s = String(p || '');
    if (!s.startsWith('/') || s.startsWith('//') || s.includes('..') || /[\\\s#]/.test(s)) throw new Error(`Not a SillyTavern API path: ${s.slice(0, 80)}`);
    const { pathname } = new URL(s, 'http://localhost');
    if (!pathname.startsWith('/api/') && pathname !== '/version') throw new Error(`Only SillyTavern's /api/ routes and /version can be requested (${pathname.slice(0, 80)}).`);
    return s;
}

// ---------- hooks for main.js ----------
export function emit(event, ...args) {
    for (const ev of listeners.get(event) || []) {
        try { ev.fn(...args); } catch (err) { say(ev.id, `ERROR in "${event}" handler: ${err.message}`); }
    }
}

// Every SillyTavern page (any tab, window or instance) is registered here.
export function attachPage(wc) {
    pages.add(wc);
    wc.on('did-navigate', () => ready.delete(wc));
    wc.on('dom-ready', () => {
        ready.add(wc);
        for (const entry of loaded.values()) {
            for (const s of entry.reg.styles) applyStyle(wc, s);
            for (const s of entry.reg.scripts) runIn(wc, s.code, entry.manifest?.name);
        }
    });
    wc.once('destroyed', () => pages.delete(wc));
}

function applyStyle(wc, s) {
    if (wc.isDestroyed()) return;
    wc.insertCSS(s.css).then(key => s.keys.set(wc, key)).catch(() => { /* page gone */ });
}
function removeStyle(s) {
    for (const [wc, key] of s.keys) if (!wc.isDestroyed()) wc.removeInsertedCSS(key).catch(() => {});
    s.keys.clear();
}
function runIn(wc, code, who) {
    if (wc.isDestroyed() || !ready.has(wc)) return Promise.resolve(); // dom-ready will run it
    return wc.executeJavaScript(`try { ${code}\n} catch (e) { console.error('[desktop extension ${String(who).replace(/'/g, '')}]', e); }`).catch(() => {});
}

export function menuItems() {
    const items = [];
    for (const entry of loaded.values()) for (const it of entry.reg.menu) {
        items.push({ label: it.label, click: () => { try { it.click?.(); } catch (err) { host.logLine(`ERROR in extension menu item: ${err.message}`); } } });
    }
    return items;
}

// Right-click entries for what was clicked (p: Electron's context-menu params).
// An extension with more than two matching entries gets a submenu.
export function contextItems(p, wc) {
    const ctx = contextsOf(p);
    const info = Object.freeze({
        contexts: [...ctx],
        selectionText: p.selectionText || '',
        linkURL: p.linkURL || '',
        srcURL: p.srcURL || '',
        pageURL: p.pageURL || '',
        frameURL: p.frameURL || '',
        isEditable: !!p.isEditable,
        misspelledWord: p.misspelledWord || '',
        suggestions: [...(p.dictionarySuggestions || [])],
        page: pageHandle(wc),
    });
    const sel = info.selectionText.replace(/\s+/g, ' ').trim();
    const shown = sel.length > 24 ? `${sel.slice(0, 23)}…` : sel;
    const items = [];
    for (const [id, entry] of loaded) {
        const mine = [];
        for (const it of entry.reg.context) {
            if (!it.contexts.some(c => ctx.has(c))) continue;
            let label;
            try {
                if (it.when && !it.when(info)) continue;
                label = typeof it.label === 'function' ? String(it.label(info) || '').slice(0, 80) : it.label.replace(/%s/g, shown);
            } catch (err) { say(id, `ERROR in a menu entry's "when" or label: ${err.message}`); continue; }
            if (!label) continue;
            mine.push({
                label,
                spelling: it.group === 'spelling',
                click: () => { Promise.resolve().then(() => it.click?.(info)).catch(err => say(id, `ERROR in a right-click entry: ${err.message}`)); },
            });
        }
        // Spelling entries go next to the spellchecker's suggestions (contextmenu.js).
        const spelling = mine.filter(m => m.spelling), rest = mine.filter(m => !m.spelling);
        items.push(...spelling);
        if (rest.length > 2) items.push({ label: entry.manifest?.name || id, submenu: rest });
        else items.push(...rest);
    }
    return items;
}

const pageHandle = wc => Object.freeze({
    url: wc.getURL(),
    run: code => runIn(wc, String(code), 'page'),
    insertText: text => { if (!wc.isDestroyed()) wc.insertText(String(text)); },
});

// From page code: SillyTavernDesktop.invoke(id, channel, ...args) (st-preload.js).
export async function pageInvoke(wc, id, channel, args) {
    if (!pages.has(wc)) throw new Error('only SillyTavern pages can call desktop extensions');
    const fn = loaded.get(String(id))?.reg.pageHandlers.get(String(channel));
    if (!fn) throw new Error(`Desktop extension "${id}" has no page handler "${channel}" (is it turned on?).`);
    return fn(pageHandle(wc), ...args);
}

// Every session a SillyTavern page uses (main, read-only, other installs, remotes).
function forSessions(fn) {
    const all = new Set([session.defaultSession]);
    for (const wc of pages) if (!wc.isDestroyed()) all.add(wc.session);
    for (const s of all) fn(s);
}

const MAX_DOWNLOAD = 200 * 1024 * 1024; // 200 MiB
// https only; the name stays inside downloads/; optional SHA256 check.
// Written to a .partial file first, so a broken download never replaces a good file.
async function downloadFor(id, url, { file, sha256, maxBytes = MAX_DOWNLOAD } = {}) {
    const u = new URL(String(url));
    if (u.protocol !== 'https:') throw new Error('downloads must use https');
    const base = path.join(dir, id, 'downloads');
    const name = String(file || path.basename(u.pathname) || 'download').replace(/\\/g, '/');
    const out = path.resolve(base, name);
    if (!out.startsWith(path.resolve(base) + path.sep)) throw new Error('the file name must stay inside downloads/');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const res = await net.fetch(u.href, { cache: 'no-store' });
    if (!res.ok) throw new Error(`the download answered ${res.status}`);
    const hash = crypto.createHash('sha256');
    const tmp = `${out}.partial`;
    const fd = fs.openSync(tmp, 'w');
    let bytes = 0;
    try {
        for await (const chunk of res.body) {
            bytes += chunk.length;
            if (bytes > maxBytes) throw new Error(`the file is bigger than ${Math.round(maxBytes / 1048576)} MiB`);
            hash.update(chunk);
            fs.writeSync(fd, chunk);
        }
    } catch (e) {
        fs.closeSync(fd);
        fs.rmSync(tmp, { force: true });
        throw e;
    }
    fs.closeSync(fd);
    const digest = hash.digest('hex');
    if (sha256 && digest !== String(sha256).toLowerCase()) { fs.rmSync(tmp, { force: true }); throw new Error('the file does not match its SHA256'); }
    fs.renameSync(tmp, out);
    say(id, `downloaded ${name} (${bytes} bytes).`);
    return { path: out, bytes, sha256: digest };
}

// Side panels (sidepanel.js): the panel page of every add-on that is on.
export function sidepanels() {
    const out = [];
    for (const [id, entry] of loaded) {
        const m = entry.manifest;
        if (entry.error || !m?.sidepanel) continue;
        out.push({ id, name: String(m.name || id).slice(0, 60), icon: entry.icon || 'fa-solid fa-puzzle-piece', badge: entry.badge || 0, dir: path.join(dir, id), file: path.join(dir, id, String(m.sidepanel)) });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function barButtons() {
    const out = [];
    for (const [extId, entry] of loaded) {
        if (entry.error) continue;
        for (const def of entry.reg.barButtons.values()) {
            out.push({
                extId,
                btnId: def.id,
                icon: def.icon,
                title: def.title,
                label: def.label,
                active: def.active,
                playing: def.playing,
                badge: def.badge,
            });
        }
    }
    return out;
}

export function clickBarButton(extId, btnId, stWin, at) {
    const entry = loaded.get(String(extId || ''));
    const def = !entry?.error ? entry?.reg.barButtons.get(String(btnId || '')) : null;
    if (!def) return;
    try {
        Promise.resolve(def.click({ at: at || null })).catch(err => say(extId, `ERROR in bar.button "${btnId}": ${err.message}`));
    } catch (err) {
        say(extId, `ERROR in bar.button "${btnId}": ${err.message}`);
    }
}

export function hasCharacterButtons() {
    for (const entry of loaded.values()) {
        if (!entry.error && entry.reg.charButtons.size > 0) return true;
    }
    return false;
}

export function characterButtons(avatar) {
    const file = String(avatar || '').trim();
    if (!file) return [];
    const out = [];
    for (const [extId, entry] of loaded) {
        if (entry.error) continue;
        for (const def of entry.reg.charButtons.values()) {
            let st = true;
            if (def.state) {
                try { st = def.state(file); } catch (err) { say(extId, `ERROR in character.button "${def.id}" state: ${err.message}`); continue; }
            }
            if (!st) continue;
            if (typeof st === 'object') {
                if (st.show === false) continue;
                out.push({
                    extId,
                    btnId: def.id,
                    icon: st.icon ? cleanIcon(st.icon) : def.icon,
                    label: String(st.label || def.label).trim().slice(0, 60),
                    title: String(st.title || def.title).trim().slice(0, 120),
                    highlight: Boolean(st.highlight),
                    badge: cleanBadge(st.badge || 0),
                    notice: st.notice ? String(st.notice).trim().slice(0, 160) : '',
                    noticeAction: st.noticeAction ? String(st.noticeAction).trim().slice(0, 60) : '',
                });
            } else {
                out.push({
                    extId,
                    btnId: def.id,
                    icon: def.icon,
                    label: def.label,
                    title: def.title,
                    highlight: false,
                    badge: 0,
                    notice: '',
                    noticeAction: '',
                });
            }
        }
    }
    return out;
}

export async function clickCharacterButton(extId, btnId, avatar, wc) {
    const id = String(extId || ''), bId = String(btnId || ''), file = String(avatar || '').trim();
    const entry = loaded.get(id);
    const def = !entry?.error ? entry?.reg.charButtons.get(bId) : null;
    if (!def) return { ok: false, error: `No character button "${bId}" on "${id}".` };
    if (!file) return { ok: false, error: 'No character avatar given.' };
    try {
        await def.click({ avatar: file, page: wc && !wc.isDestroyed?.() ? pageHandle(wc) : null });
        return { ok: true };
    } catch (err) {
        say(id, `ERROR in character.button "${bId}" click: ${err.message}`);
        return { ok: false, error: err.message };
    }
}
// Pages in the launcher: of every add-on that is on. icon: a name from the launcher's own icons.
export function launcherPages() {
    const out = [];
    for (const [id, entry] of loaded) {
        const m = entry.manifest;
        if (entry.error || !m?.page) continue;
        const file = path.join(dir, id, String(m.page));
        out.push({ id, name: String(own(m).name || id).slice(0, 24), icon: /^[a-z]{1,20}$/.test(m.pageIcon) ? m.pageIcon : 'puzzle', root: path.dirname(file), file: path.basename(file) });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
}
export async function launcherInvoke(id, channel, args) {
    const fn = loaded.get(String(id))?.reg.launcherHandlers.get(String(channel));
    if (!fn) throw new Error(`No handler for ${channel}`);
    return fn(...args);
}
export async function panelInvoke(id, channel, args) {
    const fn = loaded.get(id)?.reg.panelHandlers.get(String(channel));
    if (!fn) throw new Error(`No handler for ${channel}`);
    return fn(...args);
}
export function panelOpened(id) {
    for (const fn of loaded.get(id)?.reg.panelOpen || []) {
        try { fn(); } catch (err) { say(id, `ERROR in a side panel's onOpen: ${err.message}`); }
    }
}
// Like emit, but waits for handlers that return a promise, up to ms in total ('quit').
export async function emitAndWait(event, ms, ...args) {
    const runs = [...(listeners.get(event) || [])].map(ev => Promise.resolve().then(() => ev.fn(...args))
        .catch(err => say(ev.id, `ERROR in "${event}" handler: ${err.message}`)));
    if (!runs.length) return;
    let timer;
    await Promise.race([Promise.all(runs), new Promise(r => { timer = setTimeout(r, ms); })]);
    clearTimeout(timer);
}
export const hasListeners = event => (listeners.get(event)?.size || 0) > 0;

export async function invoke(id, channel, args) {
    const fn = loaded.get(id)?.reg.handlers.get(channel);
    if (!fn) throw new Error(`Extension "${id}" has no handler "${channel}" (is it turned on?).`);
    return fn(...args);
}

export function panelCode(id) {
    const m = readManifest(id);
    if (!m.panel) return null;
    return fs.readFileSync(path.join(dir, id, m.panel), 'utf8');
}

// Copies a bundled example into the extensions folder (never overwrites).
// File by file: in the built app the source is inside the asar archive.
export function addExample(srcDir) {
    const id = path.basename(srcDir);
    const dest = path.join(dir, id);
    if (fs.existsSync(dest)) return { exists: true, id };
    const copy = (from, to) => {
        fs.mkdirSync(to, { recursive: true });
        for (const d of fs.readdirSync(from, { withFileTypes: true })) {
            if (d.isDirectory()) copy(path.join(from, d.name), path.join(to, d.name));
            else fs.writeFileSync(path.join(to, d.name), fs.readFileSync(path.join(from, d.name)));
        }
    };
    copy(srcDir, dest);
    return { id };
}

export const isValidId = id => typeof id === 'string' && ID.test(id) && fs.existsSync(path.join(dir, id, MANIFEST));
