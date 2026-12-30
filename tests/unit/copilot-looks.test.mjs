// Looks by the co-pilot (Batch 67): what a look may say, whether one can read it, where its CSS stands, trying, keeping and undoing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'module';
import { plainCss } from '../../themecss.js';
const require = createRequire(import.meta.url);
const L = require('../../addons/copilot/looks.cjs'), protocol = require('../../addons/copilot/protocol.cjs'), playbooks = fs.readFileSync(new URL('../../addons/copilot/playbooks/make-look.md', import.meta.url), 'utf8');

const NOW = { main_text_color: 'rgba(220, 220, 210, 1)', italics_text_color: 'rgba(145, 145, 145, 1)', underline_text_color: 'rgba(188, 231, 207, 1)', quote_text_color: 'rgba(225, 138, 36, 1)', blur_tint_color: 'rgba(23, 23, 23, 1)', chat_tint_color: 'rgba(23, 23, 23, 1)', user_mes_blur_tint_color: 'rgba(30, 30, 30, 0.9)', bot_mes_blur_tint_color: 'rgba(23, 23, 23, 0.9)', shadow_color: 'rgba(0, 0, 0, 1)', border_color: 'rgba(0, 0, 0, 0.5)', blur_strength: 10, shadow_width: 2, font_scale: 1, chat_width: 50 };
function made(css = '') {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-')), file = path.join(folder, 'data', 'default-user', 'settings.json'); fs.mkdirSync(path.dirname(file), { recursive: true });
    const s = { theme: 'Dark Lite', themes: ['Dark Lite'], values: { ...NOW }, css, cssOn: true, trying: null, ready: true }, journal = new Map();
    const save = () => fs.writeFileSync(file, JSON.stringify({ power_user: { ...s.values, custom_css: s.css, theme: s.theme } })); save();
    const api = { css: { check: plainCss }, sillytavern: { folder: () => folder, info: () => ({ running: true }), request: async () => ({ handle: 'default-user' }), page: async (name, a = {}) => {
        if (name === 'look') return structuredClone(s);
        if (name === 'lookTry') { s.trying = a.id ? { id: a.id, values: a.values, css: a.css } : null; return { trying: a.id || null, lost: [] }; }
        if (name === 'lookSet') { Object.assign(s.values, a.values); if (a.css !== null && a.css !== undefined) s.css = a.css; s.trying = null; if (a.saveAs) { s.themes.push(a.saveAs); s.theme = a.saveAs; } else if (a.theme) s.theme = a.theme; save(); return { ok: true }; }
        throw new Error(name); } },
        changes: { record: async e => { journal.set('j1', e); return 'j1'; }, finish: async () => {}, get: async id => journal.get(id) } };
    return { api, s, journal, done: () => fs.rmSync(folder, { recursive: true, force: true }) };
}
const p = (values, css, name = 'Old library') => ({ op: 'change_look', id: 'x', name, values, ...(css === undefined ? {} : { css }) });

test('colors as people and models write them; nothing else gets through', () => {
    assert.deepEqual(L.colorOf('#abc'), [170, 187, 204, 1]); assert.deepEqual(L.colorOf('#11223380'), [17, 34, 51, 0.5]); assert.deepEqual(L.colorOf('rgb(1 2 3 / 50%)'), [1, 2, 3, 0.5]); assert.deepEqual(L.colorOf(' RGBA(1,2,3,.4) '), [1, 2, 3, 0.4]);
    for (const bad of ['red; } body {', 'rgb(300, 1, 1)', '#12', 'url(x)', '', null, 'rgba(1,2,3,4)']) assert.equal(L.colorOf(bad), null, String(bad));
    assert.deepEqual(L.read({ text: '#fff', blur: '4' }).values, { main_text_color: 'rgba(255, 255, 255, 1)', blur_strength: 4 }); assert.match(L.read({ blur: 99 }).problem, /from 0 to 30/); assert.match(L.read({ font: 'x' }).problem, /has no "font"/); assert.deepEqual(L.read({ border_color: '#000' }).values, { border_color: 'rgba(0, 0, 0, 1)' });
});

test('a look that can\'t be read goes back to the model, with the reason', async () => {
    const w = made(); try {
        assert.match((await L.currentOf(w.api, p({ text: '#333333' }))).problem, /"text" can hardly be read on "panel" \(contrast 1\.\d, it needs 4\.5\)/);
        assert.match((await L.currentOf(w.api, p({ text: '#222222', panel: '#f4efe4', chat: '#f4efe4', user_message: '#e8e0d0', ai_message: '#f4efe4', quote: '#f0e8d8', italics: '#555555' }))).problem, /"quote"/);
        assert.equal((await L.currentOf(w.api, p({ text: '#222222', panel: '#f4efe4', chat: '#f4efe4', user_message: '#e8e0d0', ai_message: '#f4efe4', quote: '#8a4a10', italics: '#555555' }))).problem, undefined);
        assert.equal((await L.currentOf(w.api, p({ text: '#333333', panel: 'rgba(0, 0, 0, 0.2)' }))).problem, undefined, 'what is behind it is a picture: nobody knows');
    } finally { w.done(); }
});

test('css: nothing from outside, and only so much', async () => {
    const w = made(); try {
        for (const css of ['@import "https://x.example/a.css";', '.mes { background: url(https://x.example/a.png) }', '.mes { background: url("a.png") }', '.mes { background: \\75 rl(//x.example/a) }', '.mes { background: image-set("https://x.example/a.png" 1x) }']) assert.match((await L.currentOf(w.api, p({}, css))).problem || '', /can't be used/, css);
        assert.match((await L.currentOf(w.api, p({}, 'a'.repeat(31000)))).problem, /too long/); assert.match((await L.currentOf(w.api, p({}, undefined))).problem, /changes nothing/);
        const ok = await L.currentOf(w.api, p({}, '.mes { border-radius: 12px; }\n.mes_text q { color: var(--SmartThemeQuoteColor) }')); assert.equal(ok.problem, undefined); assert.match(ok.css, /border-radius:12px/); assert.doesNotMatch(ok.css, /@layer/);
        assert.equal((await L.currentOf(w.api, p({}, '.mes { background: url(data:image/png;base64,AAAA) }'))).problem, undefined);
    } finally { w.done(); }
});

test('keep and undo: the user\'s own CSS stays, the theme they had comes back', async () => {
    const w = made('.mine { color: red; }'); try {
        const x = p({ quote: '#e0c080' }, '.mes { border-radius: 9px }'); x.shown = await L.currentOf(w.api, x); await L.tryLook(w.api, x); assert.equal(w.s.trying.id, 'x'); assert.equal(w.s.css, '.mine { color: red; }', 'trying saves nothing');
        const r = await L.applyLook(w.api, x); assert.equal(r.ok, true, r.error); assert.equal(w.s.theme, 'Old library'); assert.match(w.s.css, /^\.mine \{ color: red; \}\n\n\/\* Look by Co-pilot \*\/\n[\s\S]*border-radius:9px[\s\S]*\/\* End of the look \*\/\n$/); assert.equal(w.s.trying, null);
        const next = await L.currentOf(w.api, p({}, '.mes { border-radius: 2px }')), all = L.withCss(w.s.css, next.css); assert.equal(all.split('Look by Co-pilot').length, 2, 'one look at a time'); assert.match(all, /\.mine/);
        assert.equal((await L.undoLook(w.api, r.change, w.journal.get('j1'))).ok, true); assert.equal(w.s.css, '.mine { color: red; }'); assert.equal(w.s.values.quote_text_color, NOW.quote_text_color); assert.equal(w.s.theme, 'Dark Lite');
        const again = p({ quote: '#e0c080' }); again.shown = await L.currentOf(w.api, again); const r2 = await L.applyLook(w.api, again); assert.equal(w.s.theme, 'Old library 2', 'a name that is taken gets a number'); w.s.values.quote_text_color = 'rgba(1, 2, 3, 1)';
        assert.ok((await L.undoLook(w.api, r2.change, w.journal.get('j1'))).conflict, 'changed by hand since: asked first');
    } finally { w.done(); }
});

test('"darker": goes on from the look that is being tried', async () => {
    const w = made(); try {
        const one = p({ quote: '#e0c080', blur: 3 }, '.mes { margin: 1px }'); one.shown = await L.currentOf(w.api, one); await L.tryLook(w.api, one);
        const two = await L.currentOf(w.api, p({ border: '#101010' })); assert.equal(two.values.blur_strength, 3); assert.equal(two.values.quote_text_color, 'rgba(224, 192, 128, 1)'); assert.equal(two.values.border_color, 'rgba(16, 16, 16, 1)'); assert.match(two.css, /margin:1px/);
        assert.match(await L.shownLook(w.api), /is being tried[\s\S]*blur: 3[\s\S]*Your css:/);
    } finally { w.done(); }
});

test('a light look brings its own shades for fields and headings, and the model never sees them', async () => {
    const w = made(); try {
        const day = p({ text: '#1d2733', italics: '#3d4a5a', quote: '#1f5fbf', panel: '#f3f7fc', chat: '#ffffff', user_message: '#e4eefb', ai_message: '#ffffff' }, '.mes { border-radius: 8px }', 'Day'); day.shown = await L.currentOf(w.api, day); assert.equal(day.shown.problem, undefined); assert.equal(day.shown.light, true); assert.doesNotMatch(day.shown.css, /black30a/);
        await L.tryLook(w.api, day); assert.match(w.s.trying.css, /--black30a: rgba\(0, 0, 0, 0\.05\)/); assert.doesNotMatch(await L.shownLook(w.api), /black30a/); const more = await L.currentOf(w.api, p({ blur: 1 })); assert.equal(more.css, day.shown.css);
        assert.equal((await L.applyLook(w.api, day)).ok, true); assert.match(w.s.css, /--black30a/); assert.doesNotMatch(L.ownCss(w.s.css), /black30a/); assert.match(L.ownCss(w.s.css), /border-radius:8px/);
        const night = await L.currentOf(w.api, p({ text: '#eeeeee', italics: '#cccccc', quote: '#e0b070', panel: '#1a1a1a', chat: '#1a1a1a', user_message: '#222222', ai_message: '#1a1a1a' })); assert.equal(night.light, false, 'and a dark one after it none');
    } finally { w.done(); }
});

test('the model writes it flat, as every other change; the playbook tells all of it', () => {
    const r = protocol.parse(JSON.stringify({ say: 'There.', proposals: [{ op: 'change_look', name: 'Night train', why: 'x', text: '#eee', blur: 4, css: '.mes { }' }] })); assert.ok(r.ok, r.error); const x = r.reply.proposals[0]; assert.deepEqual(x.values, { text: '#eee', blur: 4 }); assert.equal(x.css, '.mes { }');
    for (const k of [...L.KEYS, 'change_look', 'read_look', 'css', 'name']) assert.ok(playbooks.includes(k), k);
    assert.ok(protocol.parse(JSON.stringify({ say: 'x', lookups: [{ tool: 'read_look', args: {} }] })).ok);
});
