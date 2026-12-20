// pagekit.js — this app's own parts of SillyTavern pages (page\<name>.js and
// page\<name>.css, Batches 12-18). Never web tabs; read-only tabs, other
// installs, second servers and remote SillyTavern are SillyTavern pages too.
//
//   attach(wc, instance)  every SillyTavern page, next to ext.attachPage
//   update(settings)      live, without a reload; resolves when pages are done
//   status(wc)            { part: 'on' | 'off' | 'not possible: why' }
//
// A part is only put in while it is wanted: nothing is added while the
// setting is off, and turning it off takes the CSS and the part's own
// changes out again. Page scripts find window.__stDesktopPageKit.set(id, on),
// which calls the part's enable()/disable(); enable() returns 'on' or
// 'not possible: why'.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const PAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'page');

// Parts in page/, by id: the same name for the .js and the .css.
//   smooth   performance modes (Batch 12)
//   presets  SillyTavern+ preset library (Batch 14)
//   layout   SillyTavern+ layout: icon strip, quick bar, menus (Batch 15)
//   guide    the ask mode: click a control to have it explained (Batch 16)
export const PARTS = ['smooth', 'presets', 'layout', 'guide'];

let perf = { mode: 'auto', custom: {} };
let plus = false;
const pages = new Map(); // WebContents → entry
let logLine = () => {};

export function init(opts = {}) {
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
}

const errText = e => String((e && e.message) || e || 'unknown error').slice(0, 200);

// The performance setting decides about smooth: auto and high turn it on,
// off off, custom follows its own switch (on unless it says false).
// SillyTavern+ (presets and layout) is a switch of its own.
export function wanted(id, setting) {
    if (id === 'guide') return true; // always there; nothing to do until Ask is on
    if (id === 'smooth') {
        const p = setting && typeof setting === 'object' ? setting : perf;
        const mode = p.mode || 'auto';
        if (mode === 'off') return false;
        if (mode === 'custom') return p.custom?.smooth !== false;
        return true;
    }
    if (id === 'presets' || id === 'layout') {
        if (typeof setting === 'boolean') return setting;
        if (setting && typeof setting === 'object' && typeof setting.plus === 'boolean') return setting.plus;
        return plus;
    }
    return false;
}

// Reads `performance` and `plus` from the settings and brings every open
// page up to date, without a reload.
export function update(settings) {
    const p = settings?.performance;
    perf = p && typeof p === 'object'
        ? { mode: String(p.mode || 'auto'), custom: p.custom && typeof p.custom === 'object' ? { ...p.custom } : {} }
        : { mode: 'auto', custom: {} };
    plus = settings?.plus === true;
    const jobs = [];
    for (const entry of [...pages.values()]) {
        if (entry.wc.isDestroyed()) { pages.delete(entry.wc); continue; }
        jobs.push(queue(entry, () => (entry.ready ? applyAll(entry) : undefined)));
    }
    return Promise.all(jobs).then(() => undefined);
}

export function attach(wc, instance) {
    if (!wc || wc.isDestroyed?.() || instance?.anyWeb || pages.has(wc)) return;
    const entry = { wc, instance, ready: false, gen: 0, loaded: new Set(), cssKeys: new Map(), status: {}, chain: Promise.resolve(), ask: false };
    for (const id of PARTS) entry.status[id] = 'off';
    pages.set(wc, entry);
    // A new document: nothing put into the old one is there any more.
    wc.on('did-navigate', () => {
        entry.gen++;
        entry.ready = false;
        entry.loaded.clear();
        entry.cssKeys.clear();
        for (const id of PARTS) entry.status[id] = 'off';
    });
    wc.on('dom-ready', () => {
        entry.ready = true;
        queue(entry, () => applyAll(entry));
    });
    wc.once('destroyed', () => pages.delete(wc));
}

export function status(wc) {
    const entry = pages.get(wc);
    if (!entry || wc?.isDestroyed?.()) {
        return Object.fromEntries(PARTS.map(id => [id, 'not possible: not a SillyTavern page']));
    }
    return { ...entry.status };
}

// Ask mode on one page: remembered per page and applied again after a reload.
export function setGuideAsk(wc, on) {
    const entry = pages.get(wc);
    if (!entry || wc?.isDestroyed?.()) return Promise.resolve(false);
    entry.ask = !!on;
    return queue(entry, async () => {
        if (wc.isDestroyed() || entry.status.guide !== 'on') return false;
        return callGuide(wc, 'setAsk', entry.ask);
    });
}

// The bar asks the active page to draw the explanation bubble under a bar
// control; false means there is no guide on this page.
export function guideShowFromBar(wc, payload) {
    const entry = pages.get(wc);
    if (!entry || wc?.isDestroyed?.() || entry.status.guide !== 'on') return Promise.resolve(false);
    return callGuide(wc, 'showFromBar', payload);
}

function callGuide(wc, method, value) {
    const arg = value === undefined ? '' : JSON.stringify(value);
    return wc.executeJavaScript(`(() => { const g = window.__stDesktopPageKit && window.__stDesktopPageKit.guide; if (!g || typeof g.${method} !== 'function') return false; try { return g.${method}(${arg}) !== false; } catch (e) { return false; } })()`, true).catch(() => false);
}

function queue(entry, job) {
    entry.chain = entry.chain.then(job).catch(e => logLine(`Page part error: ${errText(e)}`));
    return entry.chain;
}

async function applyAll(entry) {
    const gen = entry.gen;
    for (const id of PARTS) {
        if (entry.gen !== gen || entry.wc.isDestroyed()) return;
        await applyPart(entry, id, gen);
    }
}

async function applyPart(entry, id, gen) {
    const wc = entry.wc;
    if (wc.isDestroyed()) return;
    if (!wanted(id)) { await disablePart(entry, id); return; }
    if (!entry.ready) return;
    // Already in and on: nothing to do (a setting change for another part,
    // or a second update with the same value).
    if (entry.status[id] === 'on' && entry.loaded.has(id) && entry.cssKeys.has(id)) return;

    let res;
    if (!entry.loaded.has(id)) {
        const code = readPart(id, 'js');
        if (code == null) { entry.status[id] = 'not possible: the part is missing from this app'; return; }
        res = await wc.executeJavaScript(wrapEnable(id, code), true).catch(e => `not possible: ${errText(e)}`);
        if (entry.gen !== gen) return;
    } else {
        res = await callSet(wc, id, true).catch(e => `not possible: ${errText(e)}`);
        if (entry.gen !== gen) return;
    }
    const state = res === 'on' ? 'on' : (typeof res === 'string' && res.startsWith('not possible') ? res : 'not possible: the page did not answer');
    if (state !== 'on') {
        // A part that could not start is not marked loaded: the next update
        // runs enable() again (its own setup rolls back).
        entry.status[id] = state;
        await removeCss(entry, id);
        return;
    }
    entry.loaded.add(id);
    entry.status[id] = 'on';
    if (id === 'guide' && entry.ask) await callGuide(wc, 'setAsk', true);
    // CSS only once the page said it can work here.
    if (!entry.cssKeys.has(id)) {
        const css = readPart(id, 'css');
        if (css == null) {
            await callSet(wc, id, false).catch(() => {});
            entry.status[id] = 'not possible: the part is missing from this app';
            return;
        }
        try {
            const key = await wc.insertCSS(css);
            if (entry.gen !== gen) {
                // The page went to another document while the stylesheet was
                // being put in: take it out so it is not left behind there.
                if (!wc.isDestroyed()) await wc.removeInsertedCSS(key).catch(() => {});
                return;
            }
            entry.cssKeys.set(id, key);
        } catch (e) {
            await callSet(wc, id, false).catch(() => {});
            entry.status[id] = `not possible: ${errText(e)}`;
            return;
        }
    }
    entry.status[id] = 'on';
}

async function disablePart(entry, id) {
    const wc = entry.wc;
    await removeCss(entry, id);
    if (entry.loaded.has(id) && !wc.isDestroyed()) {
        await wc.executeJavaScript(`(() => { const k = window.__stDesktopPageKit; if (!k || !k.parts || !k.parts[${JSON.stringify(id)}]) return 'off'; return k.set(${JSON.stringify(id)}, false); })()`, true).catch(() => {});
    }
    entry.status[id] = 'off';
}

async function removeCss(entry, id) {
    const key = entry.cssKeys.get(id);
    if (key === undefined) return;
    entry.cssKeys.delete(id);
    if (!entry.wc.isDestroyed()) await entry.wc.removeInsertedCSS(key).catch(() => {});
}

function readPart(id, ext) {
    try { return fs.readFileSync(path.join(PAGE_DIR, `${id}.${ext}`), 'utf8'); } catch { return null; }
}

function wrapEnable(id, code) {
    let prelude = '';
    if (id === 'guide') {
        // The map of controls is the finder's data: put it in before the
        // part starts, once per document.
        const map = readGuideMap();
        if (map != null) prelude = `if (!window.__stDesktopGuideMap) window.__stDesktopGuideMap = ${map};\n    `;
    }
    return `(() => {
    const kit = window.__stDesktopPageKit || (window.__stDesktopPageKit = {
        parts: {},
        set(id, on) {
            const p = this.parts[id];
            if (!p) return 'not possible: the part did not load';
            try {
                if (!on) { if (p.disable) p.disable(); return 'off'; }
                const r = p.enable ? p.enable() : 'not possible: the part cannot start';
                return typeof r === 'string' ? r : 'on';
            } catch (e) { return 'not possible: ' + (e && e.message || e); }
        },
    });
    ${prelude}${code}
    return kit.set(${JSON.stringify(id)}, true);
})()`;
}

let guideMap = null;
function readGuideMap() {
    if (guideMap !== null) return guideMap;
    try { guideMap = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'guide', 'map.json'), 'utf8'); } catch { guideMap = null; }
    return guideMap;
}

function callSet(wc, id, on) {
    return wc.executeJavaScript(`(() => { const k = window.__stDesktopPageKit; if (!k || !k.parts || !k.parts[${JSON.stringify(id)}]) return 'not possible: the part did not load'; return k.set(${JSON.stringify(id)}, ${on}); })()`, true);
}
