// page/shell.js: one Escape, one window at a time, one look for all page parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import vm from 'vm';

function load() {
    let onKey = null;
    class Sheet { replaceSync(t) { this.text = t; } }
    const box = { document: { documentElement: { classList: { contains: () => box.asking } } }, CSSStyleSheet: Sheet, asking: false };
    box.window = box;
    box.addEventListener = (t, f) => { onKey = f; };
    vm.runInNewContext(fs.readFileSync(new URL('../../page/shell.js', import.meta.url), 'utf8'), box);
    const press = (key = 'Escape') => { const e = { key, stopped: 0, preventDefault() {}, stopImmediatePropagation() { this.stopped++; } }; onKey(e); return e.stopped; };
    return { shell: box.__stDesktopShell, press, box };
}
// A window with things open in it.
const win = (n = 0) => { const w = { n, close: () => (w.n > 0 ? (w.n--, true) : false) }; return w; };

test('Escape closes one thing, the topmost; broken parts are passed over', () => {
    const { shell, press, box } = load(), a = win(1), b = win(2);
    shell.esc.register('a', 10, a.close); shell.esc.register('b', 20, b.close); shell.esc.register('broken', 99, () => { throw new Error('x'); });
    assert.deepEqual([press(), a.n, b.n], [1, 1, 1]);
    press();
    assert.deepEqual([press(), a.n, b.n, press()], [1, 0, 0, 0], 'nothing open: the key goes on to SillyTavern');
    a.n = 1; box.asking = true;
    assert.equal(press(), 0, 'the ask mode has its own');
    assert.equal(press('Enter'), 0);
});

test('a window that opens closes the others, with all they have open; Zen and tools stay', () => {
    const { shell } = load(), p = win(3), find = win(1), zen = win(1), studio = win(1);
    for (const [id, w] of [['presets', p], ['plus-find', find], ['layout-zen', zen], ['nodestudio', studio]]) shell.esc.register(id, 1, w.close);
    shell.opening('plus-find');
    assert.deepEqual([p.n, find.n, zen.n, studio.n], [0, 1, 1, 1]);
    shell.opening('nodestudio');
    assert.equal(find.n, 1, 'not one of the windows');
});

test('unfinished work stays: no other window opens over it', () => {
    const { shell, press } = load(), form = win(1), find = win(1), menu = win(1);
    let busy = true;
    shell.esc.register('presets', 1, form.close, () => busy);
    shell.esc.register('plus-find', 2, find.close); shell.esc.register('layout-menu', 3, menu.close);
    assert.equal(shell.opening('plus-hub'), false);
    assert.deepEqual([form.n, find.n, menu.n], [1, 1, 1], 'and nothing else is closed');
    assert.equal(shell.opening('presets'), true, 'its own dialogs are its own');
    busy = false;
    assert.equal(shell.opening('plus-hub'), true);
    assert.equal(form.n, 0);
    form.n = 1; busy = true;
    assert.equal(press(), 1, 'Escape still closes it');
});

test('Escape goes by what is on top: Find, the hub and the presets are above the studio and the editor', () => {
    const code = fs.readdirSync(new URL('../../page/', import.meta.url)).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(new URL(`../../page/${f}`, import.meta.url), 'utf8')).join('\n');
    const at = id => Number(new RegExp(`register\\('${id}', (\\d+)`).exec(code)[1]);
    const order = ['chatfind', 'promptmgr', 'prompteditor', 'nodestudio', 'ide-modal', 'plus-find', 'layout-inspector', 'intuitive-customizer', 'wheel-customizer', 'plus-hub', 'presets', 'tutorial'];
    assert.deepEqual([...order].sort((a, b) => at(a) - at(b)), order);
    assert.equal(new Set(order.map(at)).size, order.length);
});

test('a window that is told no doesn\'t open', () => {
    for (const f of fs.readdirSync(new URL('../../page/', import.meta.url)).filter(x => x.endsWith('.js') && x !== 'shell.js'))
        for (const l of fs.readFileSync(new URL(`../../page/${f}`, import.meta.url), 'utf8').split('\n')) if (l.includes('kit.opening?.(')) assert.match(l, /if \(kit\.opening\?\.\('[\w-]+'\) === false\) return/, f);
});

test('the focus ring leaves text boxes and a part\'s own rules alone', () => {
    const { shell } = load(), t = shell.shadow({ attachShadow: () => ({ adoptedStyleSheets: [] }) }).adoptedStyleSheets[0].text;
    assert.match(t, /:where\([^{]*:focus-visible/);
    assert.doesNotMatch(t, /(^|\n)\s*:focus-visible/);
});

test('every shadow root gets the same look', () => {
    const { shell } = load(), host = () => ({ attachShadow: () => ({ adoptedStyleSheets: [] }) }), a = shell.shadow(host()), b = shell.shadow(host());
    assert.equal(a.adoptedStyleSheets[0], b.adoptedStyleSheets[0]);
    assert.match(a.adoptedStyleSheets[0].text, /mainFontFamily[^]*scrollbar-color/);
});

test('every window that opens says so', () => {
    const code = fs.readdirSync(new URL('../../page/', import.meta.url)).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(new URL(`../../page/${f}`, import.meta.url), 'utf8')).join('\n');
    const list = /const WINDOWS = \[([^\]]+)\]/.exec(code)[1].match(/'[^']+'/g).map(x => x.slice(1, -1));
    for (const id of list) { assert.ok(code.includes(`opening?.('${id}')`), id); assert.ok(code.includes(`register('${id}'`), id); }
    for (const line of code.split('\n')) if (/\.attachShadow\(/.test(line)) assert.ok(/kit\.shadow|const root = host\.attachShadow\(\{ mode: 'open' \}\), s = look/.test(line), `every shadow root comes from the shell: ${line.trim()}`);
});
