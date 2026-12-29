// page/later.js and pagekit.js: the prompt list, the prompt editor and the graph go into a page when they are used, not before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as pagekit from '../../pagekit.js';

const tick = () => new Promise(r => setTimeout(r, 0));
const PLUS = { plus: true, plusParts: { strip: true, quickBar: true, picker: true, chatSearch: true, promptPro: true, wheel: false } };

// Which parts were put into the page, and what page/later.js was asked for. (The parts themselves don't run here.)
function makeWc({ layout = 'on' } = {}) {
    const on = new Map(), wc = {
        put: [], later: [], css: [],
        isDestroyed: () => false, getURL: () => 'http://localhost:8123/',
        on(ev, fn) { on.set(ev, [...(on.get(ev) || []), fn]); return wc; }, once(ev, fn) { return wc.on(ev, fn); }, emit(ev) { for (const fn of on.get(ev) || []) fn(); },
        async insertCSS(css) { wc.css.push(css); return wc.css.length; }, async removeInsertedCSS() {},
        async executeJavaScript(code) {
            const part = /sourceURL=stdesk\/(\w+)\.js/.exec(code)?.[1], call = /l\.((?:hold|drop)\("\w+"\))/.exec(code)?.[1];
            if (part) { wc.put.push(part); return part === 'layout' ? layout : 'on'; }
            if (call) { wc.later.push(call); return call.startsWith('hold') ? 'on' : undefined; }
            return 'on';
        },
    };
    return wc;
}
async function open(settings = PLUS, how) {
    await pagekit.update(settings);
    const wc = makeWc(how); pagekit.attach(wc, {}); wc.emit('dom-ready'); await pagekit.update(settings);
    return wc;
}
const LATE = ['promptmgr', 'nodestudio', 'prompteditor'];

test('a new page has none of the three; they count as on', async () => {
    const wc = await open();
    assert.deepEqual(wc.put.filter(p => LATE.includes(p)), []);
    assert.deepEqual(wc.later, LATE.map(p => `hold("${p}")`));
    for (const p of LATE) assert.equal(pagekit.status(wc)[p], 'on');
    assert.ok(wc.put.includes('ide')); // (the large editor for all fields is no prompt tool)
    wc.emit('destroyed');
});

test('the editor brings the list along, the graph comes by itself, and each only once', async () => {
    const wc = await open();
    assert.equal(await pagekit.need(wc, 'prompteditor'), 'on');
    assert.deepEqual(wc.put.filter(p => LATE.includes(p)), ['promptmgr', 'prompteditor']);
    assert.equal(await pagekit.need(wc, 'nodestudio'), 'on');
    await pagekit.need(wc, 'prompteditor'); await pagekit.update(PLUS);
    assert.deepEqual(wc.put.filter(p => LATE.includes(p)), ['promptmgr', 'prompteditor', 'nodestudio']);
    wc.emit('destroyed');
});

test('a reload begins anew', async () => {
    const wc = await open();
    await pagekit.need(wc, 'prompteditor');
    wc.put.length = 0; wc.emit('did-navigate'); wc.emit('dom-ready'); await pagekit.update(PLUS);
    assert.deepEqual(wc.put.filter(p => LATE.includes(p)), []);
    wc.emit('destroyed');
});

test('turned off while they wait: the stand-ins go; on again: they wait again', async () => {
    const wc = await open(), off = { ...PLUS, plusParts: { ...PLUS.plusParts, promptPro: false } };
    wc.later.length = 0; await pagekit.update(off);
    assert.deepEqual(wc.later, LATE.map(p => `drop("${p}")`));
    for (const p of LATE) assert.equal(pagekit.status(wc)[p], 'off');
    wc.later.length = 0; await pagekit.update(PLUS);
    assert.deepEqual(wc.later, LATE.map(p => `hold("${p}")`));
    wc.emit('destroyed');
});

test('without the layout, or when it can\'t work, nothing waits', async () => {
    const without = await open({ ...PLUS, plusParts: { ...PLUS.plusParts, strip: false, quickBar: false } });
    assert.deepEqual(without.put.filter(p => LATE.includes(p)), LATE);
    without.emit('destroyed');
    const broken = await open(PLUS, { layout: 'not possible: test' });
    assert.deepEqual(broken.put.filter(p => LATE.includes(p)), LATE);
    broken.emit('destroyed');
});

test('the layout switched off later: what waited comes', async () => {
    const wc = await open();
    await pagekit.update({ ...PLUS, plusParts: { ...PLUS.plusParts, strip: false, quickBar: false } });
    assert.deepEqual(wc.put.filter(p => LATE.includes(p)), LATE);
    wc.emit('destroyed');
});

test('need: only for what waits, only on a SillyTavern page', async () => {
    const wc = await open();
    for (const what of ['layout', '__proto__', '', undefined]) assert.match(await pagekit.need(wc, what), /^not possible/);
    assert.match(await pagekit.need(makeWc(), 'prompteditor'), /^not possible/);
    wc.emit('destroyed');
});

// ---- the page side ----
function makePage({ api = 'openai', panelOpen = false, bring = true } = {}) {
    const cls = open => { const s = new Set(open ? ['openDrawer'] : []); return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c) }; };
    const panel = { classList: cls(panelOpen) }, seen = [], asked = [], ids = new Map(), users = new Set();
    const kit = { parts: {}, came: { use: (w, y) => (y ? users.add(`came ${w}`) : users.delete(`came ${w}`)) }, sent: { use: (w, y) => (y ? users.add(`sent ${w}`) : users.delete(`sent ${w}`)) } };
    const window = { __stDesktopPageKit: kit, SillyTavern: { getContext: () => ({ mainApi: api }) } };
    const document = { body: { classList: cls(false) }, head: { append: n => ids.set(n.id, n) }, getElementById: id => ids.get(id) || null, createElement: () => ({}), querySelector: s => (s === '#left-nav-panel' ? panel : null) };
    const calls = [], realPart = (id, more) => ({ isOn: () => true, open: async o => { calls.push([id, 'open', o]); return true; }, close: () => { calls.push([id, 'close']); }, ...more });
    window.__stDesktopPlus = { need: async what => {
        asked.push(what); await tick();
        if (!bring) return 'not possible: test';
        for (const id of what === 'prompteditor' ? ['promptmgr', 'prompteditor'] : [what]) {
            kit.later.drop(id, true);
            kit.parts[id] = realPart(id, id === 'prompteditor' ? { canOpen: () => true, panelListOn: () => true, edited: run => { calls.push([id, 'edited']); return run(); }, rivals: async () => null, revealInPanel: p => { calls.push([id, 'reveal', p]); return true; }, inList: { choose: async (a, b) => `${a} ${b}` } } : { getState: () => ({ real: true }), sync: async () => {}, reloadGroups: async () => {} });
        }
        return 'on';
    } };
    vm.runInNewContext(fs.readFileSync(new URL('../../page/later.js', import.meta.url), 'utf8'), { window, document, console, setTimeout, clearTimeout, MutationObserver: class { constructor(fn) { this.fn = fn; } observe() { seen.push(this); } disconnect() { const i = seen.indexOf(this); if (i >= 0) seen.splice(i, 1); } } });
    const openPanel = () => { panel.classList.add('openDrawer'); for (const o of [...seen]) o.fn(); };
    return { kit, document, asked, calls, users, seen, openPanel, hold: () => { for (const id of LATE) assert.equal(kit.later.hold(id), 'on'); } };
}

test('stand-ins look like the parts and ask for nothing', () => {
    const p = makePage(); p.hold();
    const { prompteditor: e, nodestudio: g, promptmgr: m } = p.kit.parts;
    assert.deepEqual([e.isOn(), e.canOpen(), e.panelListOn(), g.isOn(), m.isOn()], [true, true, false, true, true]);
    assert.equal(e.getState().open, false); assert.equal(g.getState().domMounted, false); assert.equal(g.tools().length, 0);
    assert.equal(e.edited(() => 7), 7);
    assert.deepEqual([...p.users], ['came prompteditor', 'sent prompteditor']);
    assert.deepEqual(p.asked, []);
});

test('the panel opens: list and editor come once, SillyTavern\'s list is out of sight until then', async () => {
    const p = makePage(); p.hold(); p.openPanel(); p.openPanel();
    assert.ok(p.document.body.classList.contains('stdesk-pe-soon'));
    await tick(); await tick();
    assert.deepEqual(p.asked, ['prompteditor']);
    assert.ok(!p.document.body.classList.contains('stdesk-pe-soon'));
    assert.ok(!p.kit.parts.prompteditor.later && !p.kit.parts.promptmgr.later && p.kit.parts.nodestudio.later);
    assert.equal(p.seen.length, 0); assert.equal(p.users.size, 2);
});

test('pinned open: they come at once', async () => {
    const p = makePage({ panelOpen: true }); p.hold(); await tick(); await tick();
    assert.deepEqual(p.asked, ['prompteditor']);
});

test('open() waits for the real one and hands everything on, also through an old reference', async () => {
    const p = makePage(); p.hold();
    const old = p.kit.parts.prompteditor;
    assert.equal(await old.open({ view: 'graph' }), true);
    assert.equal(await old.inList.choose('a', 'b'), 'a b');
    assert.equal(await old.rivals(['a']), null); // ("leave it" stays that)
    old.edited(() => 1); await old.open({ id: 'x' });
    assert.deepEqual(p.calls, [['prompteditor', 'open', { view: 'graph' }], ['prompteditor', 'edited'], ['prompteditor', 'open', { id: 'x' }]]);
    assert.deepEqual(p.asked, ['prompteditor']);
});

test('opened twice in a row only the last counts; closed before it came, it stays closed', async () => {
    const p = makePage(); p.hold();
    const e = p.kit.parts.prompteditor, a = e.open({ id: 'a' }), b = e.open({ id: 'b' });
    assert.deepEqual([await a, await b], [false, true]); assert.deepEqual(p.calls, [['prompteditor', 'open', { id: 'b' }]]);
    const g = p.kit.parts.nodestudio, c = g.open({}); g.close();
    assert.equal(await c, false); assert.equal(p.calls.some(x => x[0] === 'nodestudio' && x[1] === 'open'), false);
});

test('it can\'t be had: open() says no, and the next try asks again', async () => {
    const p = makePage({ bring: false }); p.hold(); p.openPanel();
    assert.equal(await p.kit.parts.prompteditor.open(), false);
    assert.ok(!p.document.body.classList.contains('stdesk-pe-soon'));
    await p.kit.parts.prompteditor.open(); assert.equal(p.asked.length, 2);
});

test('another API has no such prompts: nothing is hidden and nothing opens', () => {
    const p = makePage({ api: 'textgenerationwebui' }); p.hold(); p.openPanel();
    assert.equal(p.kit.parts.prompteditor.canOpen(), false); assert.equal(p.kit.parts.prompteditor.revealInPanel('x'), false);
    assert.ok(!p.document.body.classList.contains('stdesk-pe-soon'));
});

test('turned off: nothing of it stays', () => {
    const p = makePage(); p.hold(); const old = p.kit.parts.prompteditor;
    for (const id of LATE) p.kit.later.drop(id);
    assert.deepEqual(Object.keys(p.kit.parts), []); assert.equal(p.seen.length, 0); assert.equal(p.users.size, 0); assert.equal(old.isOn(), false);
});
