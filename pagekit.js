// pagekit.js — this app's own parts of SillyTavern pages (page\<name>.js and
// page\<name>.css, Batches 12-18). Never web tabs; read-only tabs, other
// installs, second servers and remote SillyTavern are SillyTavern pages too.
//
//   attach(wc, instance)  every SillyTavern page, next to ext.attachPage
//   update(settings)      live, without a reload; resolves when pages are done
//   status(wc)            { part: 'on' | 'off' | 'not possible: why' }
//   need(wc, what)        a page uses a part that waits until then (page/later.js)
//
// A part is only put in while it is wanted: nothing is added while the
// setting is off, and turning it off takes the CSS and the part's own
// changes out again. Page scripts find window.__stDesktopPageKit.set(id, on),
// which calls the part's enable()/disable(); enable() returns 'on' or
// 'not possible: why'.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as i18n from './i18n.js';

const PAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'page');
const SHARED_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shared');
// (Tx and Nx of shared/say.js stand around every part: wrapEnable)
const readShared = f => fs.readFileSync(path.join(SHARED_DIR, f), 'utf8').replace(/^import \{[^}]*\} from '\.\/say\.js';\r?\n/m, '');

// Parts in page/, by id: the same name for the .js and the .css.
//   smooth   performance modes (Batch 12)
//   presets  SillyTavern+ preset library (Batch 14)
//   layout   SillyTavern+ layout: icon strip, quick bar, menus (Batch 15)
//   guide     the ask mode: click a control to have it explained (Batch 16)
//   plus      SillyTavern+ search, the usual settings first, the page "SillyTavern+" (Batches 17, 26)
//   wheel     SillyTavern+ hold-RMB customizable radial pie wheel (Batch 17C)
//   chatfind  SillyTavern+ Chat Search & Replace (Batch 17D)
//   promptmgr  SillyTavern+ Prompt Manager Pro (Batch 17E)
//   ide        SillyTavern+ Universal Prompt & Macro IDE (Batch 17F)
//   nodestudio SillyTavern+ Advanced Prompt Studio — Visual Node Graph (Batch 17G)
//   prompteditor SillyTavern+ the one prompt editor: list, graph, what is sent (Batch 25)
//   tutorial   SillyTavern Desktop Interactive Tutorial (Batch 18)
//   recorder   only in the Developer app: notes slow clicks and errors (recorder.js, Batch D1); first, to see the others start
export const PARTS = ['recorder', 'smooth', 'presets', 'layout', 'guide', 'tutorial', 'plus', 'wheel', 'chatfind', 'promptmgr', 'ide', 'nodestudio', 'prompteditor', 'charaddons'];

// These wait until they are used (page/later.js, a part of the layout, stands in for them): most pages never need them, and they are
// a third of the code. Which come together: the editor draws the list in the panel "Presets", the graph is a view of the editor.
const LATER = Object.freeze({ prompteditor: ['promptmgr', 'prompteditor'], nodestudio: ['nodestudio'] });
const isLater = id => Object.values(LATER).some(l => l.includes(id));

export const DEFAULT_PLUS_PARTS = Object.freeze({
    strip: true,
    quickBar: true,
    picker: true,
    allowCustomCss: false,
    resume: true,
    wheel: false,
    chatSearch: true,
    promptPro: true,
});

export function cleanPlusParts(raw) {
    const p = raw && typeof raw === 'object' ? raw : {};
    return {
        strip: p.strip !== false,
        quickBar: p.quickBar !== false,
        picker: p.picker !== false,
        allowCustomCss: p.allowCustomCss === true,
        resume: p.resume !== false,
        wheel: p.wheel === true,
        chatSearch: p.chatSearch !== false,
        promptPro: p.promptPro !== false,
    };
}

// Settings from before Batch 26, once: the wheel was on for everybody. It stays with those who use
// SillyTavern+ and is off for the others. "Basic" and the edge panels are gone.
export function movePlusParts(settings) {
    const s = settings && typeof settings === 'object' ? settings : {};
    const old = s.plus && typeof s.plus === 'object' ? s.plus : null, on = old ? old.on === true : s.plus === true, raw = { ...(old || s.plusParts || {}) };
    if (s.plusMoved !== 26) raw.wheel = on && raw.wheel !== false;
    // (who had it on finds things in other places now: page/tutorial.js says so once)
    const news = 'plusNews' in s ? s.plusNews === true : on && s.plusMoved !== 26;
    return { plus: on, plusParts: cleanPlusParts(raw), plusMoved: 26, plusNews: news };
}

function readPlus(setting) {
    if (typeof setting === 'boolean') return { on: setting, parts: { ...DEFAULT_PLUS_PARTS } };
    if (setting && typeof setting === 'object') {
        if ('plus' in setting) {
            const raw = setting.plus;
            if (raw && typeof raw === 'object') return { on: raw.on === true, parts: cleanPlusParts(raw) };
            return { on: raw === true, parts: cleanPlusParts(setting.plusParts) };
        }
        if ('on' in setting) return { on: setting.on === true, parts: cleanPlusParts(setting) };
    }
    return { on: plus, parts: plusParts };
}

let perf = { mode: 'auto', custom: {} };
let plus = false;
let plusParts = { ...DEFAULT_PLUS_PARTS };
let charAddons = false;
const pages = new Map(); // WebContents → entry
let logLine = () => {};

export function init(opts = {}) {
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
}

const errText = e => String((e && e.message) || e || 'unknown error').slice(0, 200);

// The performance setting decides about smooth: auto and high turn it on,
// off off, custom follows its own switch (on unless it says false).
// SillyTavern+ (presets, layout, plus) follows the master switch and the
// per-piece toggles in plusParts (Batch 17.4).
let recording = false;
export function setRecorder(on) { recording = !!on; }
export function setCharAddons(on) {
    const next = !!on;
    if (charAddons === next) return Promise.resolve();
    charAddons = next;
    const jobs = [];
    for (const entry of [...pages.values()]) {
        if (entry.wc.isDestroyed()) { pages.delete(entry.wc); continue; }
        jobs.push(queue(entry, () => (entry.ready ? applyAll(entry) : undefined)));
    }
    return Promise.all(jobs).then(() => undefined);
}
export function wanted(id, setting) {
    if (id === 'recorder') return recording;
    if (id === 'charaddons') return charAddons;
    if (id === 'guide' || id === 'tutorial') return true; // always there; zero DOM until active
    if (id === 'smooth') {
        const p = setting && typeof setting === 'object' ? (setting.performance || setting) : perf;
        const mode = p.mode || 'auto';
        if (mode === 'off') return false;
        if (mode === 'custom') return p.custom?.smooth !== false;
        return true;
    }
    if (id === 'presets' || id === 'layout' || id === 'plus' || id === 'wheel' || id === 'chatfind' || id === 'promptmgr' || id === 'ide' || id === 'nodestudio' || id === 'prompteditor') {
        const { on, parts } = readPlus(setting);
        if (!on) return false;
        if (id === 'presets') return parts.picker;
        if (id === 'layout') return parts.strip || parts.quickBar;
        if (id === 'wheel') return parts.wheel;
        if (id === 'chatfind') return parts.chatSearch;
        if (id === 'promptmgr' || id === 'ide' || id === 'nodestudio' || id === 'prompteditor') return parts.promptPro;
        return true; // (plus: its page is the way back to what is switched off)
    }
    return false;
}

function partConfig(id, entry) {
    if (id === 'layout') return { strip: plusParts.strip, quickBar: plusParts.quickBar, allowCustomCss: plusParts.allowCustomCss, resume: plusParts.resume && entry?.first !== false };
    if (id === 'plus') return { ...plusParts };
    if (id === 'chatfind') return { readOnly: !!entry?.instance?.readOnly };
    if (id === 'promptmgr') return { readOnly: !!entry?.instance?.readOnly };
    if (id === 'nodestudio') return { readOnly: !!entry?.instance?.readOnly };
    if (id === 'prompteditor') return { readOnly: !!entry?.instance?.readOnly };
    if (id === 'tutorial') return { readOnly: !!entry?.instance?.readOnly, remote: entry?.instance?.kind === 'remote' };
    return undefined;
}

// Reads `performance`, `plus` and `plusParts` from the settings and brings
// every open page up to date, without a reload.
export function update(settings) {
    const p = settings?.performance;
    perf = p && typeof p === 'object'
        ? { mode: String(p.mode || 'auto'), custom: p.custom && typeof p.custom === 'object' ? { ...p.custom } : {} }
        : { mode: 'auto', custom: {} };
    if (settings && typeof settings === 'object' && 'plus' in settings) {
        const next = readPlus(settings);
        plus = next.on;
        plusParts = next.parts;
    } else if (settings && typeof settings === 'object' && 'plusParts' in settings) {
        plusParts = cleanPlusParts(settings.plusParts);
    } else {
        plus = false;
        plusParts = { ...DEFAULT_PLUS_PARTS };
    }
    const jobs = [];
    for (const entry of [...pages.values()]) {
        if (entry.wc.isDestroyed()) { pages.delete(entry.wc); continue; }
        jobs.push(queue(entry, () => (entry.ready ? applyAll(entry) : undefined)));
    }
    return Promise.all(jobs).then(() => undefined);
}

export function attach(wc, instance) {
    if (!wc || wc.isDestroyed?.() || instance?.anyWeb || pages.has(wc)) return;
    // (a second tab with SillyTavern doesn't open the same chat again)
    const first = ![...pages.values()].some(e => e.instance === instance);
    const entry = { wc, instance, first, ready: false, gen: 0, loaded: new Set(), held: new Set(), used: new Set(), cssKeys: new Map(), cfg: {}, status: {}, chain: Promise.resolve(), ask: false };
    for (const id of PARTS) entry.status[id] = 'off';
    pages.set(wc, entry);
    // A new document: nothing put into the old one is there any more.
    wc.on('did-navigate', () => {
        entry.gen++;
        entry.ready = false;
        entry.said = false;
        entry.loaded.clear();
        entry.held.clear();
        entry.used.clear();
        entry.cssKeys.clear();
        entry.cfg = {};
        for (const id of PARTS) entry.status[id] = 'off';
    });
    wc.on('dom-ready', () => {
        const u = wc.getURL?.() || '';
        if (u && !/^https?:/i.test(u)) {
            entry.ready = false;
            return;
        }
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

// Whether the SillyTavern+ finder (Ctrl+Shift+K) is enabled on this page.
export function canTogglePlusFind(wc) {
    const entry = pages.get(wc);
    return Boolean(entry && !wc?.isDestroyed?.() && entry.status.plus === 'on' && (plusParts.strip || plusParts.wheel || plusParts.chatSearch));
}

// Toggles SillyTavern+ Find (Ctrl+Shift+K, Batch 17.1) on the page if active.
export function togglePlusFind(wc) {
    if (!canTogglePlusFind(wc)) return Promise.resolve(false);
    return wc.executeJavaScript(`(() => { const p = window.__stDesktopPageKit && window.__stDesktopPageKit.parts && window.__stDesktopPageKit.parts.plus; if (!p || typeof p.toggleFind !== 'function') return false; try { return p.toggleFind() !== false; } catch { return false; } })()`, true).catch(() => false);
}
export const openPlusFind = togglePlusFind;

// Whether there are words of the chat to search (Ctrl+F / Ctrl+H, Batch 17D). Without them
// Ctrl+F still opens the one search box; there is nothing to replace.
const hasChatFind = wc => { const entry = pages.get(wc); return Boolean(entry && !wc?.isDestroyed?.() && entry.status.chatfind === 'on' && plusParts.chatSearch); };
export function canToggleChatFind(wc, { replace = false } = {}) {
    return hasChatFind(wc) || (!replace && canTogglePlusFind(wc));
}

export function openChatFind(wc, opts = {}) {
    if (!canToggleChatFind(wc, opts)) return Promise.resolve(false);
    if (!hasChatFind(wc)) return wc.executeJavaScript(`(() => { try { return window.__stDesktopPageKit.parts.plus.openFind({ chat: true, fromShortcut: ${!!opts.fromShortcut} }) !== false; } catch { return false; } })()`, true).catch(() => false);
    const arg = JSON.stringify({ replace: !!opts.replace, fromShortcut: !!opts.fromShortcut });
    return wc.executeJavaScript(`(() => { const p = window.__stDesktopPageKit && window.__stDesktopPageKit.parts && window.__stDesktopPageKit.parts.chatfind; if (!p || typeof p.open !== 'function') return false; try { return p.open(${arg}) !== false; } catch { return false; } })()`, true).catch(() => false);
}

export function toggleChatFind(wc, opts = {}) {
    if (!hasChatFind(wc)) return togglePlusFind(wc);
    const arg = JSON.stringify({ replace: !!opts.replace, fromShortcut: !!opts.fromShortcut });
    return wc.executeJavaScript(`(() => { const p = window.__stDesktopPageKit && window.__stDesktopPageKit.parts && window.__stDesktopPageKit.parts.chatfind; if (!p || typeof p.toggle !== 'function') return false; try { return p.toggle(${arg}) !== false; } catch { return false; } })()`, true).catch(() => false);
}

// "Translate" in the right-click menu (page/translate.js, Batch 39)
export const canTranslate = wc => { const entry = pages.get(wc); return Boolean(entry && !wc?.isDestroyed?.() && entry.status.plus === 'on'); };
export function translateMarked(wc, text) {
    if (!canTranslate(wc)) return Promise.resolve(false);
    return wc.executeJavaScript(`(() => { try { return window.__stDesktopPageKit.parts.plus.translate().fromMenu(${JSON.stringify(String(text || ''))}) !== false; } catch { return false; } })()`, true).catch(() => false);
}

// The page "SillyTavern+" in SillyTavern's Settings (Batch 26).
export function openPlusPage(wc) {
    const entry = pages.get(wc);
    if (!entry || wc?.isDestroyed?.() || entry.status.plus !== 'on') return Promise.resolve(false);
    return wc.executeJavaScript(`(() => { try { return window.__stDesktopPageKit.parts.plus.openPage() !== false; } catch { return false; } })()`, true).catch(() => false);
}

// Opens or resumes the interactive tutorial on this SillyTavern page (Batch 18).
export function openTutorial(wc, opts = {}) {
    const entry = pages.get(wc);
    if (!entry || wc?.isDestroyed?.() || entry.status.tutorial !== 'on') return Promise.resolve(false);
    const arg = JSON.stringify({ restart: !!opts.restart });
    return wc.executeJavaScript(`(() => { const p = window.__stDesktopPageKit && window.__stDesktopPageKit.parts && window.__stDesktopPageKit.parts.tutorial; if (!p || typeof p.open !== 'function') return false; try { return p.open(${arg}); } catch { return false; } })()`, true).catch(() => false);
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

// A page uses one of the parts that wait (page/later.js): 'on', or why not.
export function need(wc, what) {
    const entry = pages.get(wc);
    if (!entry || wc.isDestroyed?.() || !Object.hasOwn(LATER, what)) return Promise.resolve('not possible: no such part here');
    for (const id of LATER[what]) entry.used.add(id);
    return queue(entry, () => (entry.ready ? applyAll(entry) : undefined)).then(() => entry.status[what]);
}
// Without the layout nobody stands in for it: then it is there from the start.
const waits = (entry, id) => isLater(id) && !entry.used.has(id) && !entry.loaded.has(id) && entry.loaded.has('layout') && entry.status.layout === 'on';
const callLater = (wc, call) => wc.executeJavaScript(`(() => { const l = window.__stDesktopPageKit?.later; return l ? l.${call} : 'not possible: nothing stands in for this part'; })()`, true);

function queue(entry, job) {
    entry.chain = entry.chain.then(job).catch(e => logLine(`Page part error: ${errText(e)}`));
    return entry.chain;
}

async function applyAll(entry) {
    const u = entry.wc?.getURL?.() || '';
    if (u && !/^https?:/i.test(u)) return;
    const gen = entry.gen;
    if (i18n.current().id !== 'en' && !entry.said && entry.ready && !entry.wc.isDestroyed()) {
        entry.said = true;
        await entry.wc.executeJavaScript(`void (window.__stDesktopSay ||= ${sayCode()})`, true).catch(e => logLine(`Page texts stay English: ${errText(e)}`));
    }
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
    if (waits(entry, id)) {
        if (entry.held.has(id)) return;
        const held = await callLater(wc, `hold(${JSON.stringify(id)})`).catch(() => null);
        if (entry.gen !== gen) return;
        if (held === 'on') { entry.held.add(id); entry.status[id] = 'on'; return; }
        // (nothing stands in for it: it comes now)
    }
    const cfg = partConfig(id, entry);
    const cfgKey = cfg === undefined ? '' : JSON.stringify(cfg);
    // Already in and on: if its config didn't change, nothing to do; if its
    // config changed (e.g. a SillyTavern+ piece toggled), reconfigure live.
    if (entry.status[id] === 'on' && entry.loaded.has(id) && entry.cssKeys.has(id)) {
        if (entry.cfg[id] === cfgKey) return;
        const res = await callConfigure(wc, id, cfg).catch(e => `not possible: ${errText(e)}`);
        if (entry.gen !== gen) return;
        const state = res === 'on' ? 'on' : (typeof res === 'string' && res.startsWith('not possible') ? res : 'on');
        if (state !== 'on') {
            entry.status[id] = state;
            delete entry.cfg[id];
            await removeCss(entry, id);
            return;
        }
        entry.cfg[id] = cfgKey;
        return;
    }

    let res;
    if (!entry.loaded.has(id)) {
        const code = readPart(id, 'js');
        if (code == null) { entry.status[id] = 'not possible: the part is missing from this app'; return; }
        res = await wc.executeJavaScript(wrapEnable(id, code, cfg), true).catch(e => `not possible: ${errText(e)}`);
        if (entry.gen !== gen) return;
        entry.held.delete(id);
    } else {
        res = await callSet(wc, id, true, cfg).catch(e => `not possible: ${errText(e)}`);
        if (entry.gen !== gen) return;
    }
    const state = res === 'on' ? 'on' : (typeof res === 'string' && res.startsWith('not possible') ? res : 'not possible: the page did not answer');
    if (state !== 'on') {
        // A part that could not start is not marked loaded: the next update
        // runs enable() again (its own setup rolls back).
        entry.status[id] = state;
        delete entry.cfg[id];
        await removeCss(entry, id);
        return;
    }
    entry.loaded.add(id);
    entry.status[id] = 'on';
    entry.cfg[id] = cfgKey;
    if (id === 'guide' && entry.ask) await callGuide(wc, 'setAsk', true);
    // CSS only once the page said it can work here.
    if (!entry.cssKeys.has(id)) {
        const css = readPart(id, 'css');
        if (css == null) {
            await callSet(wc, id, false).catch(() => {});
            entry.status[id] = 'not possible: the part is missing from this app';
            delete entry.cfg[id];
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
            delete entry.cfg[id];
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
    if (entry.held.delete(id) && !wc.isDestroyed()) await callLater(wc, `drop(${JSON.stringify(id)})`).catch(() => {});
    delete entry.cfg[id];
    entry.status[id] = 'off';
}

async function removeCss(entry, id) {
    const key = entry.cssKeys.get(id);
    if (key === undefined) return;
    entry.cssKeys.delete(id);
    if (!entry.wc.isDestroyed()) await entry.wc.removeInsertedCSS(key).catch(() => {});
}

// The chat itself (page/chatscreen.*, the AI's thoughts in it: page/thoughts.js, the wheel over it: page/chatwheel.js, its width: page/chatwidth.js, the picture beside it: page/picture.js, the background behind it: page/backdrop.js), the characters (page/people.*) and the AI's panel (page/aipanel.js,
// its look is in the layout's shadow root) belong to the layout: on and off with it.
// The guide to macros (page/macroguide.js) is a part of the editor of texts.
// The regexes (page/promptregex.js) and the versions (page/promptversions.js) are a part of the prompt editor.
const partFiles = (id, ext) => (id === 'ide' && ext === 'js' ? ['macroguide', 'ide'] : id === 'prompteditor' && ext === 'js' ? ['sent', 'presetcame', 'promptregex', 'promptversions', 'promptrivals', 'sentmove', 'prompteditor'] : id === 'layout' ? [...(ext === 'js' ? ['thoughts', 'chatwheel', 'chatwidth', 'shown', 'picture', 'backdrop', 'sent'] : []), 'chatscreen', 'people', ...(ext === 'js' ? ['chatbar', 'meter', 'settingpics', 'presetcame', 'aipanel', 'later'] : []), 'layout'] : id === 'presets' && ext === 'js' ? ['presetcame', 'presetupdate', 'presets'] : id === 'plus' && ext === 'js' ? ['panels', 'pluspage', 'notices', 'drafts', 'thinkformat', 'params', 'modelfit', 'loreentry', 'loreorder', 'lore', 'translate', 'rename', 'greetings', 'plus'] : [id]);
function readPart(id, ext) {
    try { return partFiles(id, ext).map(f => fs.readFileSync(path.join(PAGE_DIR, `${f}.${ext}`), 'utf8')).join('\n'); } catch { return null; }
}

function wrapEnable(id, code, cfg) {
    let prelude = '';
    if (id === 'guide' || id === 'plus') {
        // The map of controls is the guide and finder's data: put it in once per document.
        const map = readGuideMap();
        const cm = id === 'plus' ? readCompletionModeBundle() : null, se = id === 'plus' ? readSearchBundle() : null;
        prelude = `${se ? `if (!window.__stDesktopSearch) { ${se} }\n    ` : ''}${map != null ? `if (!window.__stDesktopGuideMap) window.__stDesktopGuideMap = ${map};\n    ` : ''}${cm ? `if (!window.__stDesktopCompletionMode) { ${cm} }\n    ` : ''}${id === 'plus' ? listKeysCode() + usualCode() + calmCode() : ''}`;
    } else if (id === 'presets') {
        const cm = readCompletionModeBundle();
        const pc = readPresetCardBundle();
        const ai = readAiBundle();
        prelude = `${ai ? `if (!window.__stDesktopAi) { ${ai} }\n    ` : ''}${cm ? `if (!window.__stDesktopCompletionMode) { ${cm} }\n    ` : ''}${updateCode()}${listKeysCode()}${pc ? `if (!window.__stDesktopPresetCard) { ${pc} }\n    ` : ''}`;
    } else if (id === 'layout' || id === 'wheel') {
        const cm = readCompletionModeBundle();
        if (cm != null) prelude = `if (!window.__stDesktopCompletionMode) { ${cm} }\n    `;
        const cs = id === 'layout' ? readChatScreenBundle() : null;
        if (cs != null) prelude += `if (!window.__stDesktopChatScreen) { ${cs} }\n    `;
        const pp = id === 'layout' ? readPeopleBundle() : null;
        if (pp != null) prelude += `if (!window.__stDesktopPeople) { ${pp} }\n    `;
        const ai = id === 'layout' ? readAiBundle() : null;
        if (ai != null) prelude += `if (!window.__stDesktopAi) { ${ai} }\n    `;
        const ps = id === 'layout' ? readPresetSettingsBundle() : null;
        if (ps != null) prelude += `if (!window.__stDesktopPresetSettings) { ${ps} }\n    `;
        if (id === 'layout') prelude += sentCode() + cameCode() + listKeysCode(); // (a new version of a preset keeps one's own regexes; the keys of the chats)
    } else if (id === 'chatfind') {
        const tr = readTextReplaceBundle();
        if (tr != null) prelude = `if (!window.__stDesktopTextReplace) { ${tr} }\n    `;
        const se = readSearchBundle();
        if (se != null) prelude += `if (!window.__stDesktopSearch) { ${se} }\n    `;
    } else if (id === 'promptmgr') {
        for (const [name, code] of [['PromptOps', readPromptOpsBundle()]]) if (code) prelude += `if (!window.__stDesktop${name}) { ${code} }\n    `;
        prelude += versionsCode() + clipCode(); // (a prompt that is copied takes its versions and regexes along)
    } else if (id === 'ide') {
        const tr = readTextReplaceBundle();
        const il = readIdeLangBundle();
        const ps = readPresetSettingsBundle(), mg = readMacroGuideBundle();
        prelude = `${mg ? `if (!window.__stDesktopMacroGuide) { ${mg} }\n    ` : ''}${tr ? `if (!window.__stDesktopTextReplace) { ${tr} }\n    ` : ''}${il ? `if (!window.__stDesktopIdeLang) { ${il} }\n    ` : ''}${ps ? `if (!window.__stDesktopPresetSettings) { ${ps} }\n    ` : ''}`;
    } else if (id === 'nodestudio') {
        const pg = readPromptGraphBundle();
        const il = readIdeLangBundle();
        prelude = `${pg ? `if (!window.__stDesktopPromptGraph) { ${pg} }\n    ` : ''}${il ? `if (!window.__stDesktopIdeLang) { ${il} }\n    ` : ''}`;
    } else if (id === 'prompteditor') {
        for (const [name, code] of [['PromptEditor', readPromptEditorBundle()], ['PromptOps', readPromptOpsBundle()], ['PromptGraph', readPromptGraphBundle()], ['PresetSettings', readPresetSettingsBundle()], ['PromptRivals', readPromptRivalsBundle()]]) if (code) prelude += `if (!window.__stDesktop${name}) { ${code} }\n    `;
        prelude += sentCode() + sendOrderCode() + cameCode() + clipCode() + listKeysCode();
    } else if (id === 'tutorial') {
        const ts = readTutorialStepsBundle();
        if (ts != null) prelude = `if (!window.__stDesktopTutorialSteps) { ${ts} }\n    `;
    }
    const cfgArg = cfg === undefined ? '' : `, ${JSON.stringify(cfg)}`;
    return `(() => {
    const { Tx, Nx } = ${wordsCode()};
    ${readShell()}
    const kit = window.__stDesktopPageKit || (window.__stDesktopPageKit = {
        parts: {},
        esc: window.__stDesktopShell.esc,
        opening: window.__stDesktopShell.opening,
        editorFind: window.__stDesktopShell.editorFind,
        dialogOpen: window.__stDesktopShell.dialogOpen,
        intoView: window.__stDesktopShell.intoView,
        stay: window.__stDesktopShell.stay,
        holdFocus: window.__stDesktopShell.holdFocus,
        shadow: window.__stDesktopShell.shadow,
        isLightTheme() {
            try {
                const probe = document.createElement('span');
                probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;background-color:var(--SmartThemeBlurTintColor, transparent);';
                (document.body || document.documentElement).appendChild(probe);
                let raw = getComputedStyle(probe).backgroundColor || '';
                probe.remove();
                if (!raw || raw === 'transparent' || /rgba\\(\\s*0\\s*,\\s*0\\s*,\\s*0\\s*,\\s*0\\s*\\)/.test(raw)) {
                    raw = getComputedStyle(document.body || document.documentElement).backgroundColor || '';
                }
                const m = /rgba?\\(\\s*([\\d.]+)[\\s,]+([\\d.]+)[\\s,]+([\\d.]+)/.exec(raw);
                if (!m) return false;
                const lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
                return lum > 0.62;
            } catch { return false; }
        },
        set(id, on, cfg) {
            const p = this.parts[id];
            if (!p) return 'not possible: the part did not load';
            try {
                if (!on) { if (p.disable) p.disable(); return 'off'; }
                const r = p.enable ? p.enable(cfg) : 'not possible: the part cannot start';
                return typeof r === 'string' ? r : 'on';
            } catch (e) { return 'not possible: ' + (e && e.message || e); }
        },
        configure(id, cfg) {
            const p = this.parts[id];
            if (!p) return 'not possible: the part did not load';
            try {
                if (typeof p.configure === 'function') {
                    const r = p.configure(cfg);
                    return typeof r === 'string' ? r : 'on';
                }
                return 'on';
            } catch (e) { return 'not possible: ' + (e && e.message || e); }
        },
    });
    ${prelude}${isLater(id) ? `kit.later?.drop(${JSON.stringify(id)}, true);\n    ` : ''}${code}
    return kit.set(${JSON.stringify(id)}, true${cfgArg});
})()
//# sourceURL=stdesk/${id}.js`; // (a name for errors and traces)
}

// What Ask mode says about SillyTavern's own controls, in English (add-ons: api.app.guide)
let guideList = null;
export function guideEntries() {
    try { guideList ??= JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'guide', 'map.json'), 'utf8')).page.filter(x => x.sel?.length).map(({ sel, name, text, words }) => ({ sel, name, text, words })); } catch { guideList = []; }
    return guideList;
}
let guideMap = null, guideMapLang = '';
function readGuideMap() {
    const lang = i18n.current().id;
    if (guideMap !== null && guideMapLang === lang) return guideMap;
    guideMapLang = lang;
    try {
        guideMap = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'guide', 'map.json'), 'utf8');
        if (lang !== 'en') guideMap = JSON.stringify(i18n.translateMap(JSON.parse(guideMap)));
    } catch { guideMap = null; }
    return guideMap;
}

// The language of the page's own texts (shared/say.js): put in once per document, before the first part. Another language comes with the
// next load of the page. English has nothing to put in: each part brings the rules along.
let sayRules = null;
const readSay = () => (sayRules ??= readShared('say.js').replace(/^export\s+(?=(?:function|const)\b)/gm, ''));
export const sayCode = (data = { lang: i18n.current().id, dict: i18n.readMore('page') }) => `(() => {\n${readSay()}\nreturn { Tx: sayer(${JSON.stringify(data)}), Nx };\n})()`;
const wordsCode = () => `window.__stDesktopSay || (window.__stDesktopSay = ${sayCode({})})`;

let textReplaceBundle = null;
function readTextReplaceBundle() {
    if (textReplaceBundle !== null) return textReplaceBundle;
    try {
        const raw = readShared('textreplace.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?function\b)/gm, '');
        textReplaceBundle = `window.__stDesktopTextReplace = (() => {\n${stripped}\nreturn { compileQuery, preserveCase, findMatches, replaceAt, replaceAllInText, revertText, fingerprint, scanChat, scanWatchlist };\n})();`;
    } catch { textReplaceBundle = null; }
    return textReplaceBundle;
}

let searchBundle = null;
function readSearchBundle() {
    if (searchBundle !== null) return searchBundle;
    try {
        const raw = readShared('search.js');
        const stripped = raw.replace(/^export\s+(?=(?:function|const)\b)/gm, '');
        searchBundle = `window.__stDesktopSearch = (() => {\n${stripped}\nreturn { stemWord, tokenize, stripHtml, wordsFor, scoreItem, rank, marks, firstMark, excerpt, remember, lastUsed };\n})();`;
    } catch { searchBundle = null; }
    return searchBundle;
}

let chatScreenBundle = null;
function readChatScreenBundle() {
    if (chatScreenBundle !== null) return chatScreenBundle;
    try {
        const raw = readShared('chatscreen.js');
        const stripped = raw.replace(/^export\s+(?=(?:function|const)\b)/gm, '');
        chatScreenBundle = `window.__stDesktopChatScreen = (() => {\n${stripped}\nreturn { groupOptions, signatureOf, dayMarks, dayLabel, contextLevel, chatTitle, writingText, undoPlace, fullPicture, placePicture, keptPlace, zoomAt, MOST_CLEAR, solidOf, isPicture, backdropOf, loneAngles };\n})();`;
    } catch { chatScreenBundle = null; }
    return chatScreenBundle;
}

let peopleBundle = null;
function readPeopleBundle() {
    if (peopleBundle !== null) return peopleBundle;
    try {
        const raw = readShared('people.js');
        const stripped = raw.replace(/^import [^\n]*\n/m, 'const { chatTitle, dayLabel } = window.__stDesktopChatScreen;\n').replace(/^export\s+(?=(?:function|const)\b)/gm, '');
        peopleBundle = `window.__stDesktopPeople = (() => {\n${stripped}\nreturn { personKey, peopleOf, findPeople, tagChoices, rowsOf, windowOf, agoLabel, chatLabels, lastWords, familyOf, findChats, visited, before, renamedIn, cleanVisits, marksIn, messageNumber, nameNow, remembered };\n})();`;
    } catch { peopleBundle = null; }
    return peopleBundle;
}

let aiBundle = null;
function readAiBundle() {
    if (aiBundle !== null) return aiBundle;
    try {
        const raw = readShared('ai.js');
        const stripped = raw.replace(/^export\s+(?=(?:function|const)\b)/gm, '');
        aiBundle = `window.__stDesktopAi = (() => {\n${stripped}\nreturn { fingerprint, changedKeys, settled, moved };\n})();`;
    } catch { aiBundle = null; }
    return aiBundle;
}

let promptRivalsBundle = null;
// Which prompts don't go together (shared/promptrivals.js); needs the rules of the settings
function readPromptRivalsBundle() {
    if (promptRivalsBundle !== null) return promptRivalsBundle;
    try {
        const raw = readShared('promptrivals.js');
        const stripped = raw.replace(/^import (\{.*\}) from '\.\/presetsettings\.js';$/m, 'const $1 = window.__stDesktopPresetSettings;').replace(/^export \{ APART \};$/m, '').replace(/^export\s+(?=(?:function|const)\b)/gm, '');
        promptRivalsBundle = `window.__stDesktopPromptRivals = (() => {\n${stripped}\nreturn { apartIn, rivalGroups, rivalsOf, clash, together, setApart, setTogether, setFine, setAuto, alike, hintFor };\n})();`;
    } catch { promptRivalsBundle = null; }
    return promptRivalsBundle;
}

let presetSettingsBundle = null;
function readPresetSettingsBundle() {
    if (presetSettingsBundle !== null) return presetSettingsBundle;
    try {
        const raw = readShared('presetsettings.js');
        const stripped = raw.replace(/^export\s+(?=(?:function|const)\b)/gm, '');
        presetSettingsBundle = `window.__stDesktopPresetSettings = (() => {\n${stripped}\nreturn { readSettings, writeSetting, isOn, guessSetting, makeSetting, placeExample, onlyWhen, conditions, checkSettings, applyEdits, variableNames, promptChanges, offers, showSetting, hideSetting, carryOver, previousPreset, QUICK, APART, carryApart, quickRows, inQuick, withQuick, quickSwitch, carryQuick };\n})();`;
    } catch { presetSettingsBundle = null; }
    return presetSettingsBundle;
}

let promptOpsBundle = null;
function readPromptOpsBundle() {
    if (promptOpsBundle !== null) return promptOpsBundle;
    try {
        const raw = readShared('promptops.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?function\b)/gm, '');
        promptOpsBundle = `window.__stDesktopPromptOps = (() => {\n${stripped}\nreturn { hasMacros, classifyPromptCategory, isDividerPrompt, detectAutoSections, reorderMultiMove, movePromptsToLandmark, getPresetOrderList, migratePromptsToPreset, detectCollisions };\n})();`;
    } catch { promptOpsBundle = null; }
    return promptOpsBundle;
}

let shellCode = null;
function readShell() {
    return shellCode ??= fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'page', 'shell.js'), 'utf8');
}
let ideLangBundle = null;
function readIdeLangBundle() {
    if (ideLangBundle !== null) return ideLangBundle;
    try {
        const raw = readShared('ide-lang.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?function\b)/gm, '');
        ideLangBundle = `window.__stDesktopIdeLang = (() => {\n${stripped}\nreturn { extractMacros, scrapeVariables, analyzePromptText, safeDryRunPreview, computeFoldRange };\n})();`;
    } catch { ideLangBundle = null; }
    return ideLangBundle;
}

let macroGuideBundle = null;
function readMacroGuideBundle() {
    if (macroGuideBundle !== null) return macroGuideBundle;
    try {
        const stripped = readShared('macroguide.js').replace(/^export\s+(?=(?:function|const)\b)/gm, '');
        macroGuideBundle = `window.__stDesktopMacroGuide = (() => {\n${stripped}\nreturn { pages, signature, example, groups, placeOf };\n})();`;
    } catch { macroGuideBundle = null; }
    return macroGuideBundle;
}

let promptGraphBundle = null;
function readPromptGraphBundle() {
    if (promptGraphBundle !== null) return promptGraphBundle;
    try {
        const raw = readShared('promptgraph.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        promptGraphBundle = `window.__stDesktopPromptGraph = (() => {\n${stripped}\nreturn { CONTEXT_SOURCE_MAP, MARKER_CONTEXT_LINK, CONTEXT_SLOTS, estimateTokens, extractPromptSnippet, analyzePromptMacros, classifyNodeKind, computeContextCoverage, buildPromptGraph, computeAutoLayout, computeBezierPath, evalBezierMidpoint, segmentHitsBezier, compileDryRunStack, diffPromptSnapshots, exportGraphSvg, reorderBlocksOrder, buildCalmGraphModel, analyzeGraphProblems };\n})();`;
    } catch { promptGraphBundle = null; }
    return promptGraphBundle;
}

let promptEditorBundle = null;
let promptRegexBundle = null;
function readPromptRegexBundle() {
    if (promptRegexBundle !== null) return promptRegexBundle;
    try {
        // (making new ones uses the same rules: both files in one)
        const raw = ['promptregex.js', 'regexmaker.js'].map(f => readShared(f)).join('\n');
        const stripped = raw.replace(/^import .*$/gm, '').replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        promptRegexBundle = `window.__stDesktopPromptRegex = (() => {\n${stripped}\nwindow.__stDesktopRegexMaker = { formatsIn, formatOf, titleOf, makeRegexes, exampleOf, findsWhat, missesGroup, tryOut, LAST };\nreturn { mark, marksOf, ties, tieKeeper, placeFor, sortLike, moveScripts, sameRegex, copyRegexes, regexChanges, keysOf, rememberTies, lostTies, baseOf, replacedSince, baseWith, carryRegexes, kindOf, runsOn, compareOrders, runOne, LINKS, linksIn, withLinks, asMeant, deletedWith, follow, followAll, tiesOfEach, clearOnes, copyLinks, inWords };\n})();`;
    } catch { promptRegexBundle = null; }
    return promptRegexBundle;
}
let presetCameBundle = null;
// The rules for page/presetcame.js; they use a function of those for regexes.
function readPresetCameBundle() {
    if (presetCameBundle !== null) return presetCameBundle;
    try {
        const raw = readShared('presetcame.js');
        const stripped = raw.replace(/^import (\{.*\}) from '\.\/promptregex\.js';$/m, 'const $1 = window.__stDesktopPromptRegex;').replace(/^import (\{.*\}) from '\.\/promptversions\.js';$/m, 'const $1 = window.__stDesktopPromptVersions;').replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        presetCameBundle = `window.__stDesktopPresetCame = (() => {\n${stripped}\nreturn { sameText, sameValue, sameField, sameBody, fullBody, promptsIn, orderIn, isConnection, cleanBody, marksIn, textMarks, versionsOf, alike, putAnew, cameAfter, FIXED, fieldsOf, isStock };\n})();`;
    } catch { presetCameBundle = null; }
    return presetCameBundle;
}
function cameCode() {
    const vr = versionsCode(), pc = readPresetCameBundle();
    return vr && pc ? `${vr}if (!window.__stDesktopPresetCame) { ${pc} }\n    ` : '';
}
let versionRegexBundle = null;
// The rules for regexes of single versions and for putting prompts into one; they use those of two other files.
function readVersionRegexBundle() {
    if (versionRegexBundle !== null) return versionRegexBundle;
    try {
        const from = { promptversions: 'PromptVersions', promptregex: 'PromptRegex' };
        const raw = readShared('versionregex.js');
        const stripped = raw.replace(/^import (\{.*\}) from '\.\/([a-z]+)\.js';$/gm, (m, what, file) => `const ${what} = window.__stDesktop${from[file]};`).replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        versionRegexBundle = `window.__stDesktopVersionRegex = (() => {\n${stripped}\nreturn { regexesOf, follow, only, everyone, release, double, dropped, apart, shortNames, whyNotJoined, joined, joinedLike, carried, applied, arrive, orphaned, countWaiting, pruned, onlyShown };\n})();`;
    } catch { versionRegexBundle = null; }
    return versionRegexBundle;
}
let promptClipBundle = null;
// Prompts in the clipboard and in the copy dialog
function readPromptClipBundle() {
    if (promptClipBundle !== null) return promptClipBundle;
    try {
        const from = { promptversions: 'PromptVersions', promptregex: 'PromptRegex', versionregex: 'VersionRegex' };
        const raw = readShared('promptclip.js');
        const stripped = raw.replace(/^import (\{.*\}) from '\.\/([a-z]+)\.js';$/gm, (m, what, file) => `const ${what} = window.__stDesktop${from[file]};`).replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        promptClipBundle = `window.__stDesktopPromptClip = (() => {\n${stripped}\nreturn { TYPE, toClip, readClip, bring, pastePrompts, pasteText };\n})();`;
    } catch { promptClipBundle = null; }
    return promptClipBundle;
}
const clipCode = () => { const c = readPromptClipBundle(); return c ? `if (!window.__stDesktopPromptClip) { ${c} }\n    ` : ''; };
let sentBundle = null;
// What the AI really gets (page/sent.js); it names prompts as the prompt editor does
function sentCode() {
    if (sentBundle === null) try {
        const raw = readShared('sent.js');
        sentBundle = `window.__stDesktopSent = (() => {\n${raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '')}\nreturn { KINDS, kindOf, textOf, take, squash, process, finish, turned, renamed, asReal, GROUPS, groupOf, meter, round, sample, example };\n})();`;
    } catch { sentBundle = ''; }
    const pe = readPromptEditorBundle();
    return sentBundle ? `${pe ? `if (!window.__stDesktopPromptEditor) { ${pe} }\n    ` : ''}if (!window.__stDesktopSent) { ${sentBundle} }\n    ` : '';
}
let sendOrderBundle = null;
// The order things are sent in (page/sentmove.js, page/loreorder.js)
function sendOrderCode() {
    if (sendOrderBundle === null) try {
        const raw = readShared('sendorder.js');
        sendOrderBundle = `window.__stDesktopSendOrder = (() => {\n${raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '')}\nreturn { inChat, spot, solve, drop, canMove, step, differs, asListed, loreSpot, loreSent, loreTies, loreMove, loreNumber };\n})();`;
    } catch { sendOrderBundle = ''; }
    return sendOrderBundle ? `if (!window.__stDesktopSendOrder) { ${sendOrderBundle} }\n    ` : '';
}
let listKeysBundle = null;
// The same keys in all lists
function listKeysCode() {
    if (listKeysBundle === null) try {
        const raw = readShared('listkeys.js');
        listKeysBundle = `window.__stDesktopListKeys = (() => {\n${raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '')}\nreturn { KEYS, keyHint, latin, listKey, menuKey, moves, jump, makeTyper };\n})();`;
    } catch { listKeysBundle = ''; }
    return listKeysBundle ? `if (!window.__stDesktopListKeys) { ${listKeysBundle} }\n    ` : '';
}
let usualBundle = null;
// The usual settings of SillyTavern's panels, and its own values (page/panels.js)
function usualCode() {
    if (usualBundle === null) try {
        const file = f => readShared(f).replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        usualBundle = `window.__stDesktopUsual = (() => {\n${file('stdefaults.js')}\n${file('usual.js')}\nreturn { PANELS, ST_DEFAULTS, changed, stateOf, hidden };\n})();`;
    } catch { usualBundle = ''; }
    return usualBundle ? `if (!window.__stDesktopUsual) { ${usualBundle} }\n    ` : '';
}
let calmBundle = null;
// The notices, the unsent texts, the thinking format and the extra parameters (page/notices.js, drafts.js, thinkformat.js, params.js), the lorebook as a list (page/lore.js, loreentry.js)
function calmCode() {
    if (calmBundle === null) try {
        const file = f => readShared(f).replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        calmBundle = `window.__stDesktopNotices = (() => {\n${file('notices.js')}\nreturn { isLine, lineTime, explain, KNOWN };\n})();\nwindow.__stDesktopCardName = (() => {\n${file('cardname.js')}\nreturn { fileName, problem, tidy, leftover, sameFolder };\n})();\nwindow.__stDesktopDrafts = (() => {\n${file('drafts.js')}\nreturn { keyOf, clean, read, put, move, moveOwner, merge, fileName, arrive };\n})();\nwindow.__stDesktopThinkFormat = (() => {\n${file('thinkformat.js')}\nreturn { KEY, clean, same, words, isThinkTag, foundIn, split, begins };\n})();\nwindow.__stDesktopParams = (() => {\n${file('params.js')}\nreturn { KEY, texts, empty, print, clean, isUsed, find, decide, pick, freeName, shortName, begins, search, keep, remember, guard, bodyError, quoted, unquote, names, nameList, fields, setField, usualFor, usualOf, note, typed, baseOf, sent, fileName, toFile, fromFile };\n})();\nwindow.__stDesktopModelFit = (() => {\n${file('modelfit.js')}\nreturn { FIELDS, EFFORT, KEY, ORDER, REFUSED_KEY, read, write, fit, limit, levelFor, chosen, way, apply, withBody, refusedOf, refuse, named, valueIn };\n})();\nwindow.__stDesktopLore = (() => {\n${file('lore.js')}\nreturn { kindOf, KINDS, nameOf, underOf, sizeOf, find, FILTERS, passes, moved, hits, why, usedWords, PLACES, placeOf, placed, chanceOf, extras, common, titlesFor, CLIP, toClip, readClip };\n})();\nwindow.__stDesktopTranslate = (() => {\n${file('translate.js')}\nreturn { CODES, langName, guess, cleanPrefs, chose, MOST, trimmed, isShort, sentenceAt, pieces, serviceOf, serviceName, longest, requestFor, whyNot, placeAt };\n})();\nwindow.__stDesktopGreetings = (() => {\n${file('greetings.js')}\nreturn { STORAGE_KEY, DEFAULT_OPTS, cleanOpts, hasAnyOption, parseExtraSigns, cleanGreeting, diffGreeting, previewCard, isGreetingOnlyChat, applyToGreetingChat, buildAiRegexes, sampleAiReply, applyRegexScripts };\n})();`;
    } catch { calmBundle = ''; }
    return calmBundle ? `if (!window.__stDesktopDrafts) { ${calmBundle} }\n    ${sendOrderCode()}` : '';
}
function versionsCode() {
    const rx = readPromptRegexBundle(), pv = readPromptVersionsBundle(), vr = readVersionRegexBundle();
    return rx && pv && vr ? `if (!window.__stDesktopPromptRegex) { ${rx} }\n    if (!window.__stDesktopPromptVersions) { ${pv} }\n    if (!window.__stDesktopVersionRegex) { ${vr} }\n    ` : '';
}
let presetUpdateBundle = null;
// The rules for page/presetupdate.js; they use those of four other files.
function readPresetUpdateBundle() {
    if (presetUpdateBundle !== null) return presetUpdateBundle;
    try {
        const from = { promptversions: 'PromptVersions', presetsettings: 'PresetSettings', versionregex: 'VersionRegex', promptregex: 'PromptRegex', prompteditor: 'PromptEditor', presetcame: 'PresetCame' };
        const raw = readShared('presetupdate.js');
        const stripped = raw.replace(/^import (\{.*\}) from '\.\/([a-z]+)\.js';$/gm, (m, what, file) => `const ${what} = window.__stDesktop${from[file]};`).replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        presetUpdateBundle = `window.__stDesktopPresetUpdate = (() => {\n${stripped}\nreturn { pairPrompts, inCommon, compareVersions, sameFamily, olderOnes, summary, settingName, mapSections, mapStudio, planUpdate, applyUpdate };\n})();`;
    } catch { presetUpdateBundle = null; }
    return presetUpdateBundle;
}
function updateCode() {
    const ps = readPresetSettingsBundle(), pe = readPromptEditorBundle(), pu = readPresetUpdateBundle();
    return cameCode() + (ps && pe && pu ? `if (!window.__stDesktopPresetSettings) { ${ps} }\n    if (!window.__stDesktopPromptEditor) { ${pe} }\n    if (!window.__stDesktopPresetUpdate) { ${pu} }\n    ` : '');
}
let promptVersionsBundle = null;
function readPromptVersionsBundle() {
    if (promptVersionsBundle !== null) return promptVersionsBundle;
    try {
        const raw = readShared('promptversions.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        promptVersionsBundle = `window.__stDesktopPromptVersions = (() => {\n${stripped}\nreturn { KEY, FIRST, bodyOf, withBody, versionsIn, withVersion, addVersion, switchTo, stepTo, renameVersion, removeVersion, asItCame, versionText, asPrompt, lostVariables, versionChange, toOriginal, toMine, withStar };\n})();`;
    } catch { promptVersionsBundle = null; }
    return promptVersionsBundle;
}
function readPromptEditorBundle() {
    if (promptEditorBundle !== null) return promptEditorBundle;
    try {
        const raw = readShared('prompteditor.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        promptEditorBundle = `window.__stDesktopPromptEditor = (() => {\n${stripped}\nreturn { plainName, sizeText, listRows, notInList, placeWords, matches, groupRows, moveIds, stepOrder, sectionsAfterMove, readSent, movedIds, changeLines, landmarkTarget, panePlacement };\n})();`;
    } catch { promptEditorBundle = null; }
    return promptEditorBundle;
}

let tutorialStepsBundle = null;
function readTutorialStepsBundle() {
    if (tutorialStepsBundle !== null) return tutorialStepsBundle;
    try {
        const raw = readShared('tutorialsteps.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        tutorialStepsBundle = `window.__stDesktopTutorialSteps = (() => {\n${stripped}\nreturn { DEFAULT_TUTORIAL_STATE, TRACK_NEW, MOVED, cleanTutorialState, getTrackSteps, shouldAutoPrompt, evaluateStepDone };\n})();`;
    } catch { tutorialStepsBundle = null; }
    return tutorialStepsBundle;
}

let completionModeBundle = null;
function readCompletionModeBundle() {
    if (completionModeBundle !== null) return completionModeBundle;
    try {
        const raw = readShared('completionmode.js');
        const stripped = raw.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        completionModeBundle = `window.__stDesktopCompletionMode = (() => {\n${stripped}\nreturn { apiToCompletionMode, isApiOptionAllowed, isPresetKindAllowed, isMapEntryAllowed, isActionAllowedInMode, isSlashCommandAllowed };\n})();`;
    } catch { completionModeBundle = null; }
    return completionModeBundle;
}

let presetCardBundle = null;
function readPresetCardBundle() {
    if (presetCardBundle !== null) return presetCardBundle;
    try {
        const raw = readShared('presetcard.js');
        const stripped = raw.replace(/^import (\{.*\}) from '\.\/versionregex\.js';$/m, 'const $1 = window.__stDesktopVersionRegex;').replace(/^export\s+(?=(?:async\s+)?(?:function|const)\b)/gm, '');
        presetCardBundle = `window.__stDesktopPresetCard = (() => {\n${stripped}\nreturn { PNG_KEYWORD, EXT_KEY, SCHEMA_VERSION, OPENAI_PROMPT_KEYS, SENSITIVE_FIELDS, crc32, isPngBytes, utf8ToBase64, base64ToUtf8, dataUrlToBytes, bytesToDataUrl, encodePresetPng, decodePresetPng, stripDesktopExtras, splitOpenAiPreset, detectPresetKind, buildExportPackage, inspectImportPackage, mergePresetForImport };\n})();`;
    } catch { presetCardBundle = null; }
    return presetCardBundle;
}

let cm6VendorCache = null;
export function readCm6Bundle() {
    if (cm6VendorCache !== null) return cm6VendorCache;
    try {
        cm6VendorCache = fs.readFileSync(path.join(PAGE_DIR, 'vendor', 'cm6.js'), 'utf8');
    } catch { cm6VendorCache = null; }
    return cm6VendorCache;
}

function callSet(wc, id, on, cfg) {
    const cfgArg = cfg === undefined ? '' : `, ${JSON.stringify(cfg)}`;
    return wc.executeJavaScript(`(() => { const k = window.__stDesktopPageKit; if (!k || !k.parts || !k.parts[${JSON.stringify(id)}]) return 'not possible: the part did not load'; return k.set(${JSON.stringify(id)}, ${on}${cfgArg}); })()`, true);
}

function callConfigure(wc, id, cfg) {
    const cfgArg = cfg === undefined ? 'undefined' : JSON.stringify(cfg);
    return wc.executeJavaScript(`(() => { const k = window.__stDesktopPageKit; if (!k || !k.parts || !k.parts[${JSON.stringify(id)}]) return 'not possible: the part did not load'; return k.configure(${JSON.stringify(id)}, ${cfgArg}); })()`, true);
}
