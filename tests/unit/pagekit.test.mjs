// pagekit.js: parts go only into SillyTavern pages (not web tabs), only while
// wanted, come out live when turned off, and say why when they can't work.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as pagekit from '../../pagekit.js';

const AUTO = { mode: 'auto', custom: {} };
const set = perf => ({ performance: perf });
const OFF = { mode: 'off', custom: {} };

beforeEach(() => pagekit.update(set(AUTO)));

function makePage({ messages = 0, chat = true } = {}) {
    const classes = new Set();
    const list = () => ({ length: 0, forEach() {} });
    const makeEl = () => {
        const own = new Set();
        return { classList: { add: c => own.add(c), remove: c => own.delete(c), contains: c => own.has(c) } };
    };
    const page = { messages, classes, observers: [], msgs: [] };
    page.setMessages = n => { page.messages = n; while (page.msgs.length < n) page.msgs.push(makeEl()); page.msgs.length = n; };
    page.setMessages(messages);
    page.styleProps = new Map();
    const styleProto = {
        setProperty(name, value, priority = '') { page.styleProps.set(name, { value: String(value), priority: priority || '' }); },
        getPropertyValue(name) { return page.styleProps.get(name)?.value ?? ''; },
        getPropertyPriority(name) { return page.styleProps.get(name)?.priority ?? ''; },
    };
    page.style = Object.create(styleProto);
    page.window = {};
    page.doc = {
        documentElement: { style: page.style },
        body: {
            classList: {
                toggle(c, on) { const want = on === undefined ? !classes.has(c) : !!on; if (want) classes.add(c); else classes.delete(c); return want; },
                add(c) { classes.add(c); }, remove(c) { classes.delete(c); }, contains: c => classes.has(c),
            },
        },
        querySelector: sel => (sel === '#chat' && chat ? { id: 'chat' } : null),
        querySelectorAll: sel => (sel === '#chat > .mes' ? page.msgs : list()),
        addEventListener() {}, removeEventListener() {},
    };
    page.MutationObserver = class {
        constructor(cb) { this.cb = cb; this.on = false; page.observers.push(this); }
        observe() { this.on = true; }
        disconnect() { this.on = false; }
    };
    return page;
}

function Element() {}
Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, get() { return 0; }, set() {} });
Element.prototype.scrollTo = function () {};

function makeWc(page = makePage()) {
    const handlers = new Map();
    const timers = new Map();
    let nextTimer = 1;
    const wc = {
        page, destroyed: false, css: [], removed: [], scripts: [], timers,
        isDestroyed: () => wc.destroyed,
        getURL: () => 'http://localhost:8123/',
        on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return wc; },
        once(ev, fn) { return wc.on(ev, fn); },
        emit(ev, ...args) { for (const fn of handlers.get(ev) || []) fn(...args); },
        countTimers(ms) { let n = 0; for (const t of timers.values()) if (t.ms === ms) n++; return n; },
        runTimers(ms) { for (const [id, t] of [...timers]) if (t.ms === ms) { timers.delete(id); t.fn(); } },
        async insertCSS(css) { wc.css.push(css); return wc.css.length; },
        async removeInsertedCSS(key) { wc.removed.push(key); },
        async executeJavaScript(code) {
            wc.scripts.push(code);
            const current = wc.page;
            const ctx = vm.createContext({
                window: current.window, document: current.doc, MutationObserver: current.MutationObserver, Element,
                performance: { now: () => 0 },
                setTimeout(fn, ms = 0) { const id = nextTimer++; timers.set(id, { fn, ms }); return id; },
                clearTimeout(id) { timers.delete(id); },
            });
            return vm.runInContext(code, ctx, { timeout: 1000 });
        },
    };
    return wc;
}

function dispose(wc) {
    wc.destroyed = true;
    wc.emit('destroyed');
}

test('wanted: auto and high on, off off, custom follows its own switch', () => {
    assert.equal(pagekit.wanted('smooth'), true);
    assert.equal(pagekit.wanted('smooth', { mode: 'auto' }), true);
    assert.equal(pagekit.wanted('smooth', { mode: 'high' }), true);
    assert.equal(pagekit.wanted('smooth', { mode: 'off' }), false);
    assert.equal(pagekit.wanted('smooth', { mode: 'custom', custom: {} }), true);
    assert.equal(pagekit.wanted('smooth', { mode: 'custom', custom: { smooth: true } }), true);
    assert.equal(pagekit.wanted('smooth', { mode: 'custom', custom: { smooth: false } }), false);
});

test('wanted: layout, presets and plus follow SillyTavern+ and per-piece toggles', () => {
    assert.equal(pagekit.wanted('layout'), false);
    assert.equal(pagekit.wanted('layout', false), false);
    assert.equal(pagekit.wanted('layout', true), true);
    assert.equal(pagekit.wanted('layout', { plus: false }), false);
    assert.equal(pagekit.wanted('layout', { plus: true }), true);
    assert.equal(pagekit.wanted('plus', { plus: false }), false);
    assert.equal(pagekit.wanted('plus', { plus: true }), true);
    // Picker-only: layout off, presets on, plus off (no finder/Basic needed).
    const pickerOnly = { plus: true, plusParts: { strip: false, quickBar: false, picker: true, intuitive: false, wheel: false, chatSearch: false, basic: false } };
    assert.equal(pagekit.wanted('presets', pickerOnly), true);
    assert.equal(pagekit.wanted('layout', pickerOnly), false);
    assert.equal(pagekit.wanted('plus', pickerOnly), false);
    // Strip-only: layout on, plus on, presets off.
    const stripOnly = { plus: true, plusParts: { strip: true, quickBar: false, picker: false, basic: false } };
    assert.equal(pagekit.wanted('layout', stripOnly), true);
    assert.equal(pagekit.wanted('plus', stripOnly), true);
    assert.equal(pagekit.wanted('presets', stripOnly), false);
    // Quick-bar-only: layout on, plus off, presets off.
    const quickOnly = { plus: true, plusParts: { strip: false, quickBar: true, picker: false, intuitive: false, wheel: false, chatSearch: false, basic: false } };
    assert.equal(pagekit.wanted('layout', quickOnly), true);
    assert.equal(pagekit.wanted('plus', quickOnly), false);
    assert.equal(pagekit.wanted('presets', quickOnly), false);
    // Basic-only: plus on, layout off, presets off.
    const basicOnly = { plus: true, plusParts: { strip: false, quickBar: false, picker: false, basic: true } };
    assert.equal(pagekit.wanted('plus', basicOnly), true);
    assert.equal(pagekit.wanted('layout', basicOnly), false);
    assert.equal(pagekit.wanted('presets', basicOnly), false);
    // All pieces off: nothing wanted even with master plus on.
    const allPiecesOff = { plus: true, plusParts: { strip: false, quickBar: false, picker: false, intuitive: false, wheel: false, chatSearch: false, promptPro: false, basic: false } };
    assert.equal(pagekit.wanted('plus', allPiecesOff), false);
    assert.equal(pagekit.wanted('layout', allPiecesOff), false);
    assert.equal(pagekit.wanted('presets', allPiecesOff), false);
    assert.equal(pagekit.wanted('intuitive', allPiecesOff), false);
    assert.equal(pagekit.wanted('wheel', allPiecesOff), false);
    assert.equal(pagekit.wanted('chatfind', allPiecesOff), false);
    assert.equal(pagekit.wanted('promptmgr', allPiecesOff), false);
    assert.equal(pagekit.wanted('ide', allPiecesOff), false);
    assert.equal(pagekit.wanted('nodestudio', allPiecesOff), false);
    // Intuitive-only, wheel-only, chatfind-only & promptmgr-only.
    const intuitiveOnly = { plus: true, plusParts: { strip: false, quickBar: false, picker: false, intuitive: true, wheel: false, chatSearch: false, promptPro: false, basic: false } };
    assert.equal(pagekit.wanted('intuitive', intuitiveOnly), true);
    assert.equal(pagekit.wanted('wheel', intuitiveOnly), false);
    assert.equal(pagekit.wanted('chatfind', intuitiveOnly), false);
    assert.equal(pagekit.wanted('promptmgr', intuitiveOnly), false);
    assert.equal(pagekit.wanted('layout', intuitiveOnly), false);
    const wheelOnly = { plus: true, plusParts: { strip: false, quickBar: false, picker: false, intuitive: false, wheel: true, chatSearch: false, promptPro: false, basic: false } };
    assert.equal(pagekit.wanted('wheel', wheelOnly), true);
    assert.equal(pagekit.wanted('intuitive', wheelOnly), false);
    const chatFindOnly = { plus: true, plusParts: { strip: false, quickBar: false, picker: false, intuitive: false, wheel: false, chatSearch: true, promptPro: false, basic: false } };
    assert.equal(pagekit.wanted('chatfind', chatFindOnly), true);
    assert.equal(pagekit.wanted('plus', chatFindOnly), true); // (the search box)
    assert.equal(pagekit.wanted('wheel', chatFindOnly), false);
    const promptMgrOnly = { plus: true, plusParts: { strip: false, quickBar: false, picker: false, intuitive: false, wheel: false, chatSearch: false, promptPro: true, basic: false } };
    assert.equal(pagekit.wanted('promptmgr', promptMgrOnly), true);
    assert.equal(pagekit.wanted('ide', promptMgrOnly), true);
    assert.equal(pagekit.wanted('nodestudio', promptMgrOnly), true);
    assert.equal(pagekit.wanted('chatfind', promptMgrOnly), false);
    // Master off overrides all pieces.
    assert.equal(pagekit.wanted('presets', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('layout', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('plus', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('intuitive', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('wheel', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('chatfind', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('promptmgr', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('ide', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    assert.equal(pagekit.wanted('nodestudio', { plus: false, plusParts: { strip: true, quickBar: true, picker: true, intuitive: true, wheel: true, chatSearch: true, promptPro: true, basic: true } }), false);
    // cleanPlusParts defaults.
    assert.deepEqual(pagekit.cleanPlusParts(null), { strip: true, quickBar: true, picker: true, basic: false, allowCustomCss: false, intuitive: true, wheel: true, chatSearch: true, promptPro: true, resume: true });
    assert.deepEqual(pagekit.cleanPlusParts({ resume: false, strip: false, basic: true, allowCustomCss: true, intuitive: false, wheel: false, chatSearch: false, promptPro: false }), { strip: false, quickBar: true, picker: true, basic: true, allowCustomCss: true, intuitive: false, wheel: false, chatSearch: false, promptPro: false, resume: false });
});

test('a SillyTavern page gets the smooth part when on; message-count class only from 60 shown', async () => {
    const page = makePage({ messages: 10 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    assert.deepEqual(pagekit.status(wc), { smooth: 'off', presets: 'off', layout: 'off', guide: 'off', tutorial: 'off', plus: 'off', intuitive: 'off', wheel: 'off', chatfind: 'off', promptmgr: 'off', ide: 'off', nodestudio: 'off', prompteditor: 'off' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.deepEqual(pagekit.status(wc), { smooth: 'on', presets: 'off', layout: 'off', guide: 'on', tutorial: 'on', plus: 'off', intuitive: 'off', wheel: 'off', chatfind: 'off', promptmgr: 'off', ide: 'off', nodestudio: 'off', prompteditor: 'off' });
    assert.equal(wc.css.length, 3); // smooth, guide and tutorial
    assert.match(wc.css[0], /body\.stdesk-smooth-many #chat > \.mes\s*\{[^}]*content-visibility:\s*auto/);
    assert.match(wc.css[0], /contain-intrinsic-size:\s*auto 600px/);
    assert.match(wc.css[0], /flex-shrink:\s*0/);
    assert.equal(wc.css[0].includes('stdesk-far'), false);
    assert.equal(page.classes.has('stdesk-smooth-many'), false);
    page.setMessages(60);
    page.observers.filter(o => o.on).forEach(o => o.cb());
    assert.equal(page.classes.has('stdesk-smooth-many'), true);
    dispose(wc);
});

test('turning the setting off takes the part out without reload; on puts it back', async () => {
    const page = makePage({ messages: 60 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(page.classes.has('stdesk-smooth-many'), true);
    await pagekit.update(set(OFF));
    assert.deepEqual(pagekit.status(wc), { smooth: 'off', presets: 'off', layout: 'off', guide: 'on', tutorial: 'on', plus: 'off', intuitive: 'off', wheel: 'off', chatfind: 'off', promptmgr: 'off', ide: 'off', nodestudio: 'off', prompteditor: 'off' });
    assert.equal(page.classes.has('stdesk-smooth-many'), false);
    assert.equal(page.observers[0].on, false);
    assert.deepEqual(wc.removed, [1]);
    const before = wc.scripts.length;
    await pagekit.update(set(AUTO));
    assert.deepEqual(pagekit.status(wc), { smooth: 'on', presets: 'off', layout: 'off', guide: 'on', tutorial: 'on', plus: 'off', intuitive: 'off', wheel: 'off', chatfind: 'off', promptmgr: 'off', ide: 'off', nodestudio: 'off', prompteditor: 'off' });
    assert.equal(page.classes.has('stdesk-smooth-many'), true);
    assert.equal(wc.scripts.length, before + 1); // only a set(true) call, the script stays loaded
    dispose(wc);
});

test('typing: Moonlit Echoes --formSheldHeight waits for a pause in a long chat, flushes when off', async () => {
    const page = makePage({ messages: 60 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(page.classes.has('stdesk-smooth-many'), true);
    const style = page.style;
    assert.equal(Object.hasOwn(style, 'setProperty'), true);
    style.setProperty('--formSheldHeight', '100px');
    assert.equal(style.getPropertyValue('--formSheldHeight'), '');
    assert.equal(wc.countTimers(250), 1);
    // A new write replaces the old one and starts the pause over.
    style.setProperty('--formSheldHeight', '120px');
    assert.equal(wc.countTimers(250), 1);
    // Other properties still go through at once.
    style.setProperty('--other', '5px');
    assert.equal(style.getPropertyValue('--other'), '5px');
    wc.runTimers(250);
    assert.equal(style.getPropertyValue('--formSheldHeight'), '120px');
    assert.equal(wc.countTimers(250), 0);
    // Writing the value already shown is dropped.
    style.setProperty('--formSheldHeight', '120px');
    assert.equal(wc.countTimers(250), 0);
    // Off puts the pending write through and returns the style object.
    style.setProperty('--formSheldHeight', '150px');
    assert.equal(style.getPropertyValue('--formSheldHeight'), '120px');
    await pagekit.update(set(OFF));
    assert.equal(style.getPropertyValue('--formSheldHeight'), '150px');
    assert.equal(Object.hasOwn(style, 'setProperty'), false);
    // A held write is dropped when the chat gets short again.
    await pagekit.update(set(AUTO));
    style.setProperty('--formSheldHeight', '160px');
    assert.equal(style.getPropertyValue('--formSheldHeight'), '150px');
    page.setMessages(10);
    page.observers.filter(o => o.on).forEach(o => o.cb());
    assert.equal(page.classes.has('stdesk-smooth-many'), false);
    style.setProperty('--formSheldHeight', '170px');
    assert.equal(style.getPropertyValue('--formSheldHeight'), '170px');
    wc.runTimers(250);
    assert.equal(style.getPropertyValue('--formSheldHeight'), '170px');
    dispose(wc);
});

test('typing: a short chat writes --formSheldHeight at once', async () => {
    const page = makePage({ messages: 10 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(page.classes.has('stdesk-smooth-many'), false);
    page.style.setProperty('--formSheldHeight', '90px');
    assert.equal(page.style.getPropertyValue('--formSheldHeight'), '90px');
    assert.equal(wc.countTimers(250), 0);
    dispose(wc);
});

test('off from the start: nothing is put into the page, no script runs', async () => {
    const page = makePage({ messages: 60 });
    const wc = makeWc(page);
    await pagekit.update(set(OFF));
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(OFF));
    assert.deepEqual(pagekit.status(wc), { smooth: 'off', presets: 'off', layout: 'off', guide: 'on', tutorial: 'on', plus: 'off', intuitive: 'off', wheel: 'off', chatfind: 'off', promptmgr: 'off', ide: 'off', nodestudio: 'off', prompteditor: 'off' });
    assert.equal(wc.css.length, 2); // guide and tutorial stylesheets only
    assert.equal(wc.scripts.length, 2);
    assert.equal(page.classes.has('stdesk-smooth-many'), false);
    assert.equal(Object.hasOwn(page.window, '__stDesktopGuideMap'), true);
    dispose(wc);
});

test('web tabs never get page parts', async () => {
    const wc = makeWc(makePage());
    pagekit.attach(wc, { kind: 'web', anyWeb: true });
    assert.match(pagekit.status(wc).smooth, /^not possible:/);
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(wc.css.length, 0);
    assert.equal(wc.scripts.length, 0);
    assert.match(pagekit.status(wc).smooth, /^not possible:/);
    dispose(wc);
});

test('read-only tabs, other installs, second servers and remote SillyTavern get the part', async () => {
    for (const kind of ['readonly', 'other', 'port', 'remote']) {
        const wc = makeWc(makePage());
        pagekit.attach(wc, { kind, origin: 'http://localhost:8123' });
        wc.emit('dom-ready');
        await pagekit.update(set(AUTO));
        assert.equal(pagekit.status(wc).smooth, 'on', kind);
        dispose(wc);
    }
});

test('a page without a chat says why and no smooth CSS goes in', async () => {
    const wc = makeWc(makePage({ chat: false }));
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.match(pagekit.status(wc).smooth, /^not possible: .*chat/);
    assert.equal(wc.css.length, 2); // guide and tutorial stylesheets only
    assert.match(wc.css[0], /stdesk-guide/);
    assert.equal(wc.removed.length, 0);
    dispose(wc);
});

test('a reload starts over and puts the part into the new document', async () => {
    const wc = makeWc(makePage({ messages: 60 }));
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(pagekit.status(wc).smooth, 'on');
    const scripts = wc.scripts.length, css = wc.css.length;
    wc.page = makePage({ messages: 60 });
    wc.emit('did-navigate');
    assert.equal(pagekit.status(wc).smooth, 'off');
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(pagekit.status(wc).smooth, 'on');
    assert.equal(wc.scripts.length, scripts + 3); // smooth, guide and tutorial load again
    assert.equal(wc.css.length, css + 3);
    assert.equal(wc.page.classes.has('stdesk-smooth-many'), true);
    assert.equal(Object.hasOwn(wc.page.style, 'setProperty'), true);
    dispose(wc);
});

test('a stylesheet inserted while the page navigates is removed again', async () => {
    const wc = makeWc(makePage({ messages: 10 }));
    let release = null;
    wc.insertCSS = css => { wc.css.push(css); return new Promise(r => { release = () => r(77); }); };
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    const done = pagekit.update(set(AUTO));
    await new Promise(r => setImmediate(r));
    assert.equal(typeof release, 'function');
    wc.emit('did-navigate');
    release();
    await done;
    assert.deepEqual(wc.removed, [77]);
    dispose(wc);
});

test('a part that fails to start rolls back and starts on the next update', async () => {
    const page = makePage({ messages: 60 });
    let chatEl = { id: 'chat' };
    Object.defineProperty(chatEl, 'scrollTo', { configurable: false, writable: false, value() {} });
    page.doc.querySelector = sel => (sel === '#chat' ? chatEl : null);
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.match(pagekit.status(wc).smooth, /^not possible:/);
    assert.equal(wc.css.length, 2); // guide and tutorial stylesheets only
    assert.equal(Object.hasOwn(chatEl, 'scrollTop'), false); // rolled back
    assert.equal(page.classes.has('stdesk-smooth-many'), false);
    chatEl = { id: 'chat' };
    await pagekit.update(set(AUTO));
    assert.equal(pagekit.status(wc).smooth, 'on');
    assert.equal(Object.hasOwn(chatEl, 'scrollTop'), true);
    assert.equal(Object.hasOwn(chatEl, 'scrollTo'), true);
    assert.equal(wc.css.length, 3);
    dispose(wc);
});

test('a setting change while the page loads is used once it is ready', async () => {
    const wc = makeWc(makePage());
    pagekit.attach(wc, { kind: 'main' });
    await pagekit.update(set(OFF));
    assert.equal(wc.scripts.length, 0);
    wc.emit('dom-ready');
    await pagekit.update(set(OFF));
    assert.equal(pagekit.status(wc).smooth, 'off');
    assert.equal(wc.scripts.length, 2); // guide and tutorial parts only
    dispose(wc);
});

test('guide is always wanted and loads even with performance off', async () => {
    assert.equal(pagekit.wanted('guide'), true);
    assert.equal(pagekit.wanted('guide', false), true);
    assert.equal(pagekit.wanted('guide', { mode: 'off' }), true);
});

test('guide loads once per document with the map and re-injects after navigation', async () => {
    const page = makePage({ messages: 10 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(pagekit.status(wc).guide, 'on');
    assert.equal(wc.scripts.filter(s => s.includes('__stDesktopGuideMap =')).length, 1);
    assert.ok(page.window.__stDesktopGuideMap.page.length >= 300);
    assert.ok(page.window.__stDesktopGuideMap.bar.length >= 10);
    assert.equal(typeof page.window.__stDesktopPageKit.guide.setAsk, 'function');
    assert.equal(typeof page.window.__stDesktopPageKit.guide.showFromBar, 'function');
    // A later update does not resend the map or reload the part.
    const scripts = wc.scripts.length;
    await pagekit.update(set(OFF));
    assert.equal(wc.scripts.length, scripts + 1); // smooth off only
    assert.equal(wc.scripts.filter(s => s.includes('__stDesktopGuideMap =')).length, 1);
    // A new document gets the map and the part again.
    wc.page = makePage({ messages: 10 });
    wc.emit('did-navigate');
    wc.emit('dom-ready');
    await pagekit.update(set(OFF));
    assert.equal(pagekit.status(wc).guide, 'on');
    assert.equal(wc.scripts.filter(s => s.includes('__stDesktopGuideMap =')).length, 2);
    assert.ok(wc.page.window.__stDesktopGuideMap.page.length >= 300);
    dispose(wc);
});

test('setGuideAsk stores the wish per page, calls the guide and survives navigation', async () => {
    const page = makePage({ messages: 10 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    const guide = page.window.__stDesktopPageKit.guide;
    const calls = [];
    guide.setAsk = on => { calls.push(on); return true; };
    await pagekit.setGuideAsk(wc, true);
    assert.deepEqual(calls, [true]);
    assert.equal(pagekit.status(wc).guide, 'on');
    // A new document loads the guide and gets the ask mode back.
    const beforeNav = wc.scripts.length;
    wc.page = makePage({ messages: 10 });
    wc.emit('did-navigate');
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(wc.scripts.slice(beforeNav).some(s => s.includes('setAsk')), true);
    await pagekit.setGuideAsk(wc, false);
    assert.equal(wc.scripts.at(-1).includes('setAsk'), true);
    dispose(wc);
});

test('guideShowFromBar asks the page guide and reports whether it answered', async () => {
    const page = makePage({ messages: 10 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    const seen = [];
    page.window.__stDesktopPageKit.guide.showFromBar = p => { seen.push(p); return true; };
    const ok = await pagekit.guideShowFromBar(wc, { x: 10, y: 20, name: 'Test' });
    assert.equal(ok, true);
    assert.equal(JSON.stringify(seen), JSON.stringify([{ x: 10, y: 20, name: 'Test' }]));
    // A destroyed page answers no.
    dispose(wc);
    assert.equal(await pagekit.guideShowFromBar(wc, {}), false);
});

test('a closed page is forgotten and updates do not throw', async () => {
    const wc = makeWc(makePage());
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update(set(AUTO));
    assert.equal(pagekit.status(wc).smooth, 'on');
    dispose(wc);
    assert.match(pagekit.status(wc).smooth, /^not possible:/);
    await pagekit.update(set(AUTO));
});

test('togglePlusFind calls the page plus part only when strip is active', async () => {
    const page = makePage({ messages: 10 });
    const wc = makeWc(page);
    pagekit.attach(wc, { kind: 'main' });
    wc.emit('dom-ready');
    await pagekit.update({ performance: OFF, plus: false });
    assert.equal(pagekit.canTogglePlusFind(wc), false);
    assert.equal(await pagekit.togglePlusFind(wc), false);
    let toggled = 0;
    const cfgs = [], opened = [];
    page.window.__stDesktopPageKit = {
        parts: {
            layout: { enable() { return 'on'; }, configure() { return 'on'; }, disable() {} },
            plus: {
                enable(c) { cfgs.push(['en', c]); return 'on'; },
                configure(c) { cfgs.push(['cfg', c]); return 'on'; },
                disable() { cfgs.push(['off']); },
                toggleFind() { toggled++; return true; },
                openFind(o) { opened.push(o); return true; },
            },
        },
        set(id, on, c) {
            const p = this.parts[id];
            if (!p) return 'not possible: missing';
            if (!on) { p.disable?.(); return 'off'; }
            return p.enable ? p.enable(c) : 'on';
        },
        configure(id, c) {
            const p = this.parts[id];
            return p?.configure ? p.configure(c) : 'on';
        },
    };
    // Basic-only: plus is on, but strip is off -> Find must NOT trigger.
    await pagekit.update({ performance: OFF, plus: true, plusParts: { strip: false, quickBar: false, picker: false, intuitive: false, wheel: false, chatSearch: false, promptPro: false, basic: true } });
    assert.equal(pagekit.status(wc).plus, 'on');
    assert.equal(pagekit.canTogglePlusFind(wc), false);
    assert.equal(await pagekit.togglePlusFind(wc), false);
    assert.equal(toggled, 0);
    // Turning strip on live reconfigures plus without re-inserting its CSS and enables Find.
    const cssCount = wc.css.length;
    await pagekit.update({ performance: OFF, plus: true, plusParts: { strip: true, quickBar: false, picker: false, intuitive: false, wheel: false, chatSearch: false, promptPro: false, basic: true } });
    assert.equal(cfgs.some(([op, c]) => op === 'cfg' && c && c.strip === true && c.basic === true), true);
    assert.equal(pagekit.canTogglePlusFind(wc), true);
    assert.equal(await pagekit.togglePlusFind(wc), true);
    assert.equal(await pagekit.openPlusFind(wc), true);
    assert.equal(toggled, 2);
    // The words of the chat are off: Ctrl+F still opens the search box, Ctrl+H has nothing to do.
    assert.equal(pagekit.canToggleChatFind(wc), true);
    assert.equal(await pagekit.openChatFind(wc, { fromShortcut: true }), true);
    assert.equal(JSON.stringify(opened), JSON.stringify([{ chat: true, fromShortcut: true }]));
    assert.equal(pagekit.canToggleChatFind(wc, { replace: true }), false);
    assert.equal(await pagekit.openChatFind(wc, { replace: true, fromShortcut: true }), false);
    // Turning only basic off reconfigures plus without adding CSS.
    const cssAfterStrip = wc.css.length;
    await pagekit.update({ performance: OFF, plus: true, plusParts: { strip: true, quickBar: false, picker: false, intuitive: false, wheel: false, chatSearch: false, promptPro: false, basic: false } });
    assert.equal(wc.css.length, cssAfterStrip);
    assert.ok(cssAfterStrip >= cssCount);
    await pagekit.update({ performance: OFF, plus: false });
    assert.equal(pagekit.canTogglePlusFind(wc), false);
    assert.equal(await pagekit.togglePlusFind(wc), false);
    dispose(wc);
});
