// Which extension breaks or slows SillyTavern (repair.cjs), with a made-up test SillyTavern that behaves as its extensions tell it,
// and the profile's time per extension (bench.js cpuOf).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { cpuOf } from '../../bench.js';
const require = createRequire(import.meta.url), R = require('../../addons/copilot/repair.cjs');

// ext: { folder: { stops, needs, error, start, use, style, with: folder it only breaks together with, mute, off } }
function made(ext, page = null) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'repair-')), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
    const w = { root, rounds: [], records: [], freed: 0, file: path.join(root, 'data/default-user/settings.json') };
    put('data/default-user/settings.json', JSON.stringify({ power_user: { a: 1 }, extension_settings: { disabledExtensions: Object.keys(ext).filter(k => ext[k].off).map(k => `third-party/${k}`), regex: ['private'], Mine: { apiKey: 'SECRET', color: 'red', list: [{ authToken: 'SECRET', n: 1 }] } } }));
    for (const [k, x] of Object.entries(ext)) put(`${x.all ? 'public/scripts/extensions/third-party' : 'data/default-user/extensions'}/${k}/manifest.json`, JSON.stringify({ display_name: `The ${k}`, version: '1.0', js: 'index.js', dependencies: (x.needs || []).map(n => `third-party/${n}`) }));
    let errors = [], on = [];
    w.api = { sillytavern: { folder: () => root, request: async () => ({ handle: 'default-user' }), page: async (n, a) => (page ? page(n, a) : new Promise(() => {})) }, changes: { record: async x => { w.records.push(x); return 'j'; }, get: () => null },
        bench: { start: async () => {}, borrow: async l => { w.borrowed = l; }, trial: async (f, x) => { w.freed++; assert.equal(x, null); }, errors: () => errors,
            round: async o => { on = w.borrowed.map(b => b.folder).filter(f => !o.off.includes(`third-party/${f}`)); w.rounds.push(on); w.settings = o.settings; errors = on.filter(f => ext[f].error).map(f => ({ from: 'page', level: 'error', where: `/scripts/extensions/third-party/${f}/index.js:3`, text: ext[f].error, count: 1 }));
                const ready = !on.some(f => ext[f].stops || (ext[f].with && on.includes(ext[f].with))); return { ready, ms: 1000 + on.length * 100, times: Object.fromEntries(on.map(f => [`third-party/${f}`, ext[f].start || 20])), error: '' }; },
            measure: async () => ({ value: on.some(f => ext[f].mute) ? { ok: false, error: 'It never came true' } : { ok: true, value: 'ok' }, error: '', cpu: Object.fromEntries(on.map(f => [f, ext[f].use || 5])), style: 100 + on.reduce((n, f) => n + (ext[f].style || 0), 0) }) } };
    w.of = (r, f) => r.list.find(x => x.folder === f)?.verdict; w.done = () => fs.rmSync(root, { recursive: true, force: true }); return w;
}
const many = (n, more) => ({ ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`good${i}`, {}])), ...more });
const run = async (ext, f, o) => { const w = made(ext); try { await f(await R.check(w.api, o), w); assert.equal(w.freed, 1, 'the copies are taken out again'); } finally { w.done(); } };

test('all fine: two starts, and nothing is blamed', () => run(many(8, { quiet: { off: true } }), (r, w) => { assert.equal(w.rounds.length, 2); assert.ok(r.list.filter(x => x.on).every(x => x.verdict === 'fine')); assert.equal(w.of(r, 'quiet'), 'off'); assert.ok(!w.borrowed.some(x => x.folder === 'quiet')); }));
test('one that stops the page is found among sixteen, in few starts', () => run(many(15, { bad: { stops: true } }), (r, w) => { assert.equal(r.list[0].folder, 'bad'); assert.equal(r.list[0].verdict, 'stops'); assert.equal(r.list.filter(x => x.verdict !== 'fine').length, 1); assert.ok(w.rounds.length <= 11, String(w.rounds.length)); assert.equal(r.without, 1); assert.ok(r.all); }));
test('two that stop it, and the others are judged all the same', () => run(many(6, { bad: { stops: true }, worse: { stops: true }, odd: { error: 'TypeError: x is not a function' } }), (r, w) => { assert.equal(w.of(r, 'bad'), 'stops'); assert.equal(w.of(r, 'worse'), 'stops'); assert.equal(w.of(r, 'odd'), 'errors'); }));
test('two that only break it together', () => run(many(4, { aa: { with: 'zz' }, zz: {} }), (r, w) => { assert.equal(w.of(r, 'aa'), 'together'); assert.equal(w.of(r, 'zz'), 'together'); }));
test('one that needs another one is never tried without it', () => run(many(5, { base: {}, child: { needs: ['base'], stops: true } }), (r, w) => { assert.equal(w.of(r, 'child'), 'stops'); assert.equal(w.of(r, 'base'), 'fine'); assert.ok(w.rounds.every(x => !x.includes('child') || x.includes('base'))); }));
test('one with which nobody can write any more', () => run(many(5, { mute: { mute: true } }), (r, w) => { assert.equal(w.of(r, 'mute'), 'breaks'); assert.equal(w.of(r, 'good1'), 'fine'); }));
test('slow: at the start, at work, and in drawing the page', () => run(many(3, { late: { start: 900 }, busy: { use: 700 }, paint: { style: 2000 } }), (r, w) => { for (const f of ['late', 'busy', 'paint']) assert.equal(w.of(r, f), 'slow', f); assert.equal(r.list.find(x => x.folder === 'paint').draw, 2000); assert.equal(w.of(r, 'good0'), 'fine'); }));
test('errors that only come from the test don\'t blame anybody', () => run({ web: { error: 'TypeError: Failed to fetch' }, plug: { error: 'POST /api/plugins/x/y 404' }, real: { error: 'ReferenceError: foo is not defined' } }, (r, w) => { assert.equal(w.of(r, 'web'), 'cut'); assert.equal(w.of(r, 'plug'), 'cut'); assert.equal(w.of(r, 'real'), 'errors'); assert.match(R.inWords(r), /"The web".*may come from the test[\s\S]*perhaps only in the test/); }));
test('settings go along without keys, and not those of SillyTavern itself; or not at all', async () => { await run({ Mine: {} }, (_r, w) => assert.deepEqual(w.settings, { Mine: { apiKey: '', color: 'red', list: [{ authToken: '', n: 1 }] } })); await run({ Mine: {} }, (_r, w) => assert.equal(w.settings, null), { mine: false }); });
test('stopped: it ends, and the copies are gone', async () => { const w = made(many(6, { bad: { stops: true } })), c = new AbortController(); try { await assert.rejects(R.check(w.api, { signal: c.signal, step: x => { if (x.what === 'halves') c.abort(); } }), /Stopped/); assert.equal(w.freed, 1); } finally { w.done(); } });
test('nothing switched on: said, and nothing is started', async () => { const w = made({ a: { off: true } }); try { const r = await R.check(w.api); assert.equal(r.rounds, 0); assert.match(R.inWords(r), /no extensions that are switched on/); } finally { w.done(); } });

test('switching: by SillyTavern\'s own switch; when its page is stuck, in its settings file with a copy kept', async () => {
    const seen = [], w = made({ a: {} }, async (n, x) => { seen.push([n, x]); return { ok: true }; }); try { const r = await R.turn(w.api, 'a', false); assert.equal(r.how, 'page'); assert.deepEqual(seen, [['extensionSwitch', { name: 'third-party/a', on: false }]]); assert.equal(w.records.length, 0); await assert.rejects(R.turn(w.api, 'zzz', false), /isn't there/); } finally { w.done(); }
    const s = made({ a: {} }, async () => ({ ok: false })); try { const r = await R.turn(s.api, 'a', false); assert.equal(r.how, 'file'); const f = JSON.parse(fs.readFileSync(s.file, 'utf8')); assert.deepEqual(f.extension_settings.disabledExtensions, ['third-party/a']); assert.deepEqual(f.power_user, { a: 1 }); assert.equal(f.extension_settings.Mine.apiKey, 'SECRET'); assert.deepEqual(s.records[0].files, ['data/default-user/settings.json']); await R.turn(s.api, 'a', true); assert.deepEqual(JSON.parse(fs.readFileSync(s.file, 'utf8')).extension_settings.disabledExtensions, []); } finally { s.done(); }
    const b = made({ a: {} }, async () => ({ ok: true })); try { assert.match((await R.currentOf(b.api, { folder: 'q', on: false })).problem, /no extension/); assert.match((await R.currentOf(b.api, { folder: 'a', on: true })).problem, /on already/); assert.equal((await R.currentOf(b.api, { folder: 'a', on: false })).name, 'The a'); } finally { b.done(); }
});

test('a profile\'s time goes to the nearest extension up the callers', () => {
    const n = (id, url, children = [], functionName = 'f') => ({ id, children, callFrame: { url, functionName } }), tp = f => `http://127.0.0.1:1/scripts/extensions/third-party/${f}/index.js`;
    const p = { nodes: [n(1, '', [2, 5, 7], '(root)'), n(2, 'http://127.0.0.1:1/script.js', [3]), n(3, tp('My%20One'), [4]), n(4, 'http://127.0.0.1:1/lib/jquery.js'), n(5, '', [], '(idle)'), n(7, tp('b'), [8]), n(8, tp('c'))], samples: [2, 4, 5, 8, 7, 3], timeDeltas: [0, 2000, 3000, 9000, 4000, 1000, 5000] };
    assert.deepEqual(cpuOf(p), { '': 2, 'My One': 8, c: 4, b: 1 });
});

// Bug hunt of 2027-01-01
test('two with which nobody can write any more: both are named', () => run(many(5, { mute: { mute: true }, still: { mute: true } }), (r, w) => { assert.equal(w.of(r, 'mute'), 'breaks'); assert.equal(w.of(r, 'still'), 'breaks'); assert.equal(w.of(r, 'good1'), 'fine'); }));
test('a folder that is a link is an extension too, as SillyTavern sees it', async () => { const w = made({ a: {} }); try { const real = path.join(w.root, 'elsewhere'); fs.mkdirSync(real); fs.writeFileSync(path.join(real, 'manifest.json'), '{"display_name":"Linked","js":"index.js"}'); fs.symlinkSync(real, path.join(w.root, 'data/default-user/extensions/linked'), 'junction'); assert.ok((await R.installed(w.api)).list.some(x => x.folder === 'linked')); } finally { w.done(); } });
