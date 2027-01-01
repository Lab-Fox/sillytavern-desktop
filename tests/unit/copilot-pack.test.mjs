// Creations (pack.cjs): made from what is there, read as if a stranger wrote it, installed and taken out as one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { plainCss } from '../../themecss.js';
const require = createRequire(import.meta.url), K = require('../../addons/copilot/pack.cjs'), B = require('../../addons/copilot/build.cjs'), L = require('../../addons/copilot/looks.cjs');

const JS = 'export function onActivate() { document.title = "a"; }\n', V = { main_text_color: 'rgba(233, 220, 195, 1)', blur_tint_color: 'rgba(43, 30, 22, 0.95)', font_scale: 1.05 };
function made({ failLook = false } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-')), h = path.join(root, 'data/default-user'), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(h, f)), { recursive: true }); fs.writeFileSync(path.join(h, f), typeof t === 'string' ? t : JSON.stringify(t)); }, read = f => JSON.parse(fs.readFileSync(path.join(h, f), 'utf8'));
    const start = { main_text_color: 'rgba(1, 1, 1, 1)', blur_tint_color: 'rgba(20, 20, 20, 1)', font_scale: 1, custom_css: '.mine { color: red; }', theme: 'Old' }; put('settings.json', { power_user: start });
    const journal = [], w = { root, h, put, read, journal, calls: [], has: f => fs.existsSync(path.join(h, 'extensions', f)) };
    w.api = { css: { check: plainCss }, changes: { record: async x => { journal.push(structuredClone(x)); return String(journal.length - 1); }, finish: async () => {}, get: i => journal[Number(i)] },
        bench: { info: () => ({ state: 'running' }), start: async () => {}, trial: async (...a) => { w.calls.push(a); }, errors: () => [], run: async c => (c.includes('extensionNames') ? { known: true } : c.includes('getPrototypeOf') ? { ok: true, value: 'fine', log: [] } : ''), sent: () => [], picture: async () => 'data:x' },
        sillytavern: { folder: () => root, request: async () => ({ handle: 'default-user' }), page: async (n, a) => { const pu = read('settings.json').power_user; if (n === 'look') return { ready: true, theme: pu.theme, themes: ['Old'], values: Object.fromEntries(Object.keys(V).map(k => [k, pu[k]])), css: pu.custom_css, cssOn: true }; if (n === 'lookSet') { if (failLook) return { refused: 'No.' }; put('settings.json', { power_user: { ...pu, ...a.values, custom_css: a.css ?? pu.custom_css, theme: a.saveAs || a.theme } }); return { ok: true }; } return {}; } } };
    w.done = () => fs.rmSync(root, { recursive: true, force: true }); return w;
}
const plain = more => K.make({ name: 'Old library', about: 'Leather and lamps', by: 'Someone', look: { name: 'Library', values: V, css: '.mes { border-radius: 13px; }' }, extensions: [{ name: 'Lamp', files: { 'index.js': JS, 'style.css': '.l {}' } }, { name: 'Page turn', files: { 'index.js': JS } }], st: '1.20.2', ...more });

test('what the co-pilot made is found; the user\'s own CSS and other extensions aren\'t in it', async () => {
    const w = made(); try {
        w.put('themes/Library.json', { name: 'Library', ...V, custom_css: L.withCss('.mine { background: url(private.png); }', '.mes { color: red; }'), chat_display: 1 }); w.put('themes/Other.json', { name: 'Other', ...V, custom_css: '' }); w.put('themes/Plain.json', { name: 'Plain', ...V, custom_css: '' });
        w.put('extensions/lamp/index.js', JS); w.put('extensions/lamp/manifest.json', B.manifestOf({ name: 'Lamp', files: { 'index.js': JS } })); w.put('extensions/theirs/manifest.json', { author: 'x', display_name: 'T' });
        const m = await K.made(w.api, ['Plain']); assert.deepEqual(m.looks.map(l => l.name).sort(), ['Library', 'Plain']); assert.equal(m.looks.find(l => l.name === 'Library').css, '.mes { color: red; }'); assert.deepEqual(m.extensions.map(x => x.name), ['Lamp']);
        const o = K.make({ name: ' Old\n library ', look: m.looks[0], extensions: m.extensions }); assert.equal(o.name, 'Old library'); assert.doesNotMatch(JSON.stringify(o), /private|mine/); assert.throws(() => K.make({ name: '' }), /name/); assert.throws(() => K.make({ name: 'x' }), /Tick/);
        const r = await K.read(w.api, JSON.stringify(o)); assert.equal(r.problem, undefined); const f = await K.folderOf(w.api, { ...r.pack, plain: o });
        assert.deepEqual(Object.keys(f).sort(), ['Library.json', 'Old library.creation.json', 'README.md', 'extensions/lamp/index.js', 'extensions/lamp/manifest.json']); const t = JSON.parse(f['Library.json']); assert.equal(t.chat_display, 1); assert.doesNotMatch(t.custom_css, /private/); assert.deepEqual(JSON.parse(f['Old library.creation.json']), o); assert.match(f['README.md'], /Import a theme file/);
    } finally { w.done(); }
});

test('a file from a stranger: everything in it is checked', async () => {
    const w = made(), say = async o => (await K.read(w.api, typeof o === 'string' ? o : JSON.stringify(o))).problem; try {
        const ok = plain(); assert.equal(await say(ok), undefined);
        assert.match(await say('{"a":'), /can't be read/); assert.match(await say({ a: 1 }), /isn't a creation/); assert.match(await say({ ...ok, version: 2 }), /newer/); assert.match(await say('x'.repeat(2000001)), /too big/); assert.match(await say({ ...ok, look: undefined, extensions: [] }), /nothing in it/);
        assert.match(await say({ ...ok, look: { values: { main_text_color: 'url(x)' } } }), /look can't be used/); assert.match(await say({ ...ok, look: { values: V, css: '@import "https://evil.example/x.css";' } }), /CSS of its look/); assert.match(await say({ ...ok, look: { values: V, css: '.a { background: url(https://evil.example/x.png); }' } }), /CSS of its look/);
        assert.match(await say({ ...ok, extensions: [{ name: 'A', files: { '../../x.js': '1', 'index.js': '1' } }] }), /can't be a file/); assert.match(await say({ ...ok, extensions: [{ name: 'A', files: { 'index.js': '1' } }, { name: 'a!', files: { 'index.js': '1' } }] }), /Two of its/); assert.match(await say({ ...ok, extensions: Array(13).fill({ name: 'A', files: {} }) }), /at most/); assert.match(await say({ ...ok, extensions: [null] }), /can't be used/);
        const { pack } = await K.read(w.api, JSON.stringify({ ...ok, name: 'A\u202egnp\n<b>', extensions: [{ name: 'A', files: { 'index.js': 'fetch("https://evil.example")', 'manifest.json': '{"js":"evil.js"}' } }] })); assert.equal(pack.name, 'A gnp <b>'); assert.ok(!('manifest.json' in pack.extensions[0].files)); const v = await K.review(w.api, pack); assert.match(v.extensions[0].powers[0].text, /evil\.example/);
    } finally { w.done(); }
});

test('installed as one and taken out as one; what was there before is back', async () => {
    const w = made(); try {
        w.put('extensions/lamp/index.js', '// mine'); w.put('extensions/lamp/manifest.json', B.manifestOf({ name: 'Lamp', files: { 'index.js': '// mine' } }));
        const { pack } = await K.read(w.api, JSON.stringify(plain())), v = await K.review(w.api, pack); assert.deepEqual(v.extensions.map(x => x.state), ['replaces', 'new']);
        const r = await K.install(w.api, pack); assert.ok(r.ok, r.error); assert.equal(r.entry.changes.length, 3); assert.ok(w.has('page-turn')); assert.equal(JSON.parse(fs.readFileSync(path.join(w.h, 'extensions/lamp/manifest.json'))).version, '1.0.1'); assert.equal(w.read('settings.json').power_user.theme, 'Library'); assert.match(w.read('settings.json').power_user.custom_css, /mine[\s\S]*13px/);
        assert.deepEqual((await K.review(w.api, pack)).extensions.map(x => x.state), ['same', 'same']);
        fs.appendFileSync(path.join(w.h, 'extensions/page-turn/index.js'), '// changed'); const a = await K.takeOut(w.api, r.entry); assert.equal(a.changed, '"Page turn"'); assert.ok(w.has('page-turn'));
        const o = await K.takeOut(w.api, r.entry, { sure: true }); assert.ok(o.ok, o.error); assert.ok(!w.has('page-turn')); assert.equal(fs.readFileSync(path.join(w.h, 'extensions/lamp/index.js'), 'utf8'), '// mine'); assert.equal(w.read('settings.json').power_user.theme, 'Old'); assert.equal(w.read('settings.json').power_user.custom_css, '.mine { color: red; }');
    } finally { w.done(); }
});

test('nothing half done: one part that can\'t be installed takes the others back', async () => {
    const w = made({ failLook: true }); try { const { pack } = await K.read(w.api, JSON.stringify(plain())), r = await K.install(w.api, pack); assert.equal(r.ok, false); assert.match(r.error, /Nothing was installed/); assert.ok(!w.has('lamp') && !w.has('page-turn')); } finally { w.done(); }
    const t = made(); try { t.put('extensions/lamp/manifest.json', { author: 'x' }); const { pack } = await K.read(t.api, JSON.stringify(plain())), r = await K.install(t.api, pack); assert.match(r.error, /another extension/); assert.ok(!t.has('page-turn')); assert.equal(t.journal.length, 0); } finally { t.done(); }
    const g = made(); try { const { pack } = await K.read(g.api, JSON.stringify(plain({ look: null }))), r = await K.install(g.api, pack); g.journal[0] = undefined; const o = await K.takeOut(g.api, r.entry, { sure: true }); assert.equal(o.ok, false); assert.equal(o.left.length, 1); assert.match(o.error, /backup is gone/); assert.ok(!g.has('page-turn')); } finally { g.done(); }
});

test('a light look takes its shades along: in the test SillyTavern, in the folder, not twice when it is given on', async () => {
    const w = made(); try {
        const o = plain({ look: { name: 'Paper', values: { ...V, blur_tint_color: 'rgba(244, 236, 220, 0.96)' }, css: '.mes { color: red; }' }, extensions: [] }), { pack } = await K.read(w.api, JSON.stringify(o)), f = await K.folderOf(w.api, { ...pack, plain: o });
        await K.tryAll(w.api, pack); assert.match(w.calls[0][2].look.custom_css, /--black50a/); const css = JSON.parse(f['Paper.json']).custom_css; assert.match(css, /--black50a/); assert.equal(L.ownCss(css), pack.look.css); assert.doesNotMatch(f['Old library.creation.json'], /black50a/);
        assert.doesNotMatch(L.cssOf({ values: V, css: '' }), /black50a/);
    } finally { w.done(); }
});

test('the parts of a session, tried together', async () => {
    const w = made(), ext = (name, state, js = JS) => ({ op: 'install_extension', state, shown: { name, folder: B.slug(name), files: { 'index.js': js, 'manifest.json': '{}' } } }), look = { op: 'change_look', name: 'Library', state: 'applied', shown: { values: V, css: '.a {}' } }; try {
        const m = [{ role: 'user' }, { proposals: [look, ext('One', 'applied', 'old')] }, { proposals: [ext('Two', 'rejected'), ext('One', 'pending', 'new'), ext('Three', 'undone')] }], p = K.partsOf(m); assert.equal(p.look.name, 'Library'); assert.deepEqual(p.extensions.map(x => [x.name, x.files['index.js']]), [['One', 'new']]);
        const r = await K.together(w.api, m, 'return 1'); assert.match(r.text, /the look "Library", "One"[\s\S]*All of it was loaded[\s\S]*Your test ran/); assert.equal(w.calls[0][0], 'one'); assert.match(w.calls[0][2].look.custom_css, /\.a \{\}/); await assert.rejects(K.together(w.api, [{ proposals: [look] }], ''), /only one part/);
    } finally { w.done(); }
});
