// How the presets came, kept by the app (presetorigins.js).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as O from '../../presetorigins.js';
import { VANISHED_MS } from '../../pluspresets.js';

const made = [], ST = 'F:\\Some\\SillyTavern';
const fresh = () => { const d = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'orig-')); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const files = d => { try { return fs.readdirSync(path.join(d, 'plus', 'origins')); } catch { return []; } };
const T = x => JSON.stringify({ prompts: [{ identifier: 'a', content: x }] });

test('kept packed, given back to the letter, also after a restart; the same content is there once', async () => {
    const d = fresh(); O.init({ userData: d, now: () => 1000 });
    const text = T('ä “quotes” \r\n 日本 '.repeat(500)), r = await O.keep(ST, 'Celia 4.5', { text, how: 'import', rx: { k: 'm|1|' }, rxSeen: null, seen: { a: 'x' } });
    assert.ok(r.ok); assert.deepEqual(r.record, { how: 'import', at: 1000, rx: { k: 'm|1|' }, rxSeen: null, seen: { a: 'x' }, base: null, own: null, missingSince: 0, before: null, body: true });
    await O.keep(ST, 'Other', { text }); assert.equal(files(d).length, 1); assert.ok(fs.statSync(path.join(d, 'plus', 'origins', files(d)[0])).size < text.length / 10);
    O.init({ userData: d }); assert.equal((await O.body('f:/some/sillytavern/', 'Celia 4.5')).text, text); assert.deepEqual(Object.keys(O.all(ST).presets), ['Celia 4.5', 'Other']);
    assert.deepEqual(O.all('F:\\Another').presets, {}); assert.equal((await O.body(ST, 'nobody')).text, null);
});

test('only what is given is changed', async () => {
    const d = fresh(); O.init({ userData: d });
    await O.keep(ST, 'A', { text: T('1'), how: 'import', rx: { k: 'v' } }); await O.keep(ST, 'A', { seen: { a: 'm' } });
    const r = O.all(ST).presets.A; assert.equal(r.how, 'import'); assert.deepEqual(r.rx, { k: 'v' }); assert.deepEqual(r.seen, { a: 'm' }); assert.equal((await O.body(ST, 'A')).text, T('1'));
    await O.keep(ST, 'Marks', { rx: { a: 'b' } }); assert.equal(O.all(ST).presets.Marks.body, false);
});

test('renamed, copied, deleted: files go when nobody needs them', async () => {
    const d = fresh(); O.init({ userData: d });
    await O.keep(ST, 'A', { text: T('1') }); O.copy(ST, 'A', 'B'); O.rename(ST, 'A', 'C'); assert.deepEqual(Object.keys(O.all(ST).presets).sort(), ['B', 'C']); assert.equal(files(d).length, 1);
    O.gone(ST, 'B'); assert.equal(files(d).length, 1); await O.keep(ST, 'C', { text: T('2') }); assert.equal(files(d).length, 1); assert.equal((await O.body(ST, 'C')).text, T('2'));
    O.gone(ST, 'C'); assert.equal(files(d).length, 0); assert.ok(O.gone(ST, 'C').ok && O.rename(ST, 'x', 'y').ok);
});

test('missing presets stay for 30 days, and an empty list means nothing', async () => {
    let t = 5000; const d = fresh(); O.init({ userData: d, now: () => t });
    await O.keep(ST, 'A', { text: T('1') }); await O.keep(ST, 'B', { text: T('2') }); O.sync(ST, []); t += VANISHED_MS * 2; O.sync(ST, []); assert.equal(Object.keys(O.all(ST).presets).length, 2);
    O.sync(ST, ['B']); t += VANISHED_MS - 5; O.sync(ST, ['B']); assert.ok(O.all(ST).presets.A); O.sync(ST, ['A', 'B']); assert.equal(O.all(ST).presets.A.missingSince, 0);
    O.sync(ST, ['B']); t += VANISHED_MS + 5; O.sync(ST, ['B']); assert.deepEqual(Object.keys(O.all(ST).presets), ['B']); assert.equal(files(d).length, 1);
});

test('odd input and a damaged list do no harm', async () => {
    const d = fresh(); O.init({ userData: d });
    for (const [n, w] of [['', { text: T('1') }], ['__proto__', { text: T('1') }], ['A', { text: 'no json' }], ['A', { text: '[1]' }], ['A', null], [5, {}]]) assert.ok((await O.keep(ST, n, w)).error, String(n));
    assert.deepEqual(O.all(ST).presets, {}); await O.keep(ST, 'constructor', { text: T('1'), rx: { ok: 'v', bad: 5, long: 'x'.repeat(100) }, how: 'odd' }); assert.deepEqual(O.all(ST).presets.constructor.rx, { ok: 'v' }); assert.equal(O.all(ST).presets.constructor.how, 'seen');
    const list = path.join(d, 'plus', 'origins.json'), name = files(d)[0]; const j = JSON.parse(fs.readFileSync(list, 'utf8')); Object.values(j.libraries)[0].constructor.file = '..\\..\\x'; fs.writeFileSync(list, JSON.stringify(j)); O.init({ userData: d }); assert.equal((await O.body(ST, 'constructor')).text, null);
    fs.writeFileSync(list, '{ broken'); O.init({ userData: d }); await O.keep(ST, 'New', { text: T('9') }); O.gone(ST, 'New'); assert.ok(files(d).includes(name), 'the files of a damaged list stay'); assert.ok(fs.existsSync(`${list}.broken`));
    O.init({}); assert.ok((await O.keep(ST, 'A', { text: T('1') })).error);
});

test('a damaged file: it is said, and can be kept anew', async () => {
    const d = fresh(); O.init({ userData: d }); await O.keep(ST, 'A', { text: T('1'), base: { m: '1' }, own: { n: '1' } }); assert.deepEqual([O.all(ST).presets.A.base, O.all(ST).presets.A.own], [{ m: '1' }, { n: '1' }]);
    fs.writeFileSync(path.join(d, 'plus', 'origins', files(d)[0]), ''); const r = await O.body(ST, 'A'); assert.equal(r.text, null); assert.equal(r.broken, true); assert.equal(O.all(ST).presets.A.body, false);
    await O.keep(ST, 'A', { text: T('1') }); assert.equal((await O.body(ST, 'A')).text, T('1'));
});

test('the way back: once there and once again, with what went into it', async () => {
    const d = fresh(); O.init({ userData: d, now: () => 7 }); await O.keep(ST, 'A 1', { text: T('came 1'), how: 'import', own: { m: '1' } }); await O.keep(ST, 'A 2', { text: T('came 2'), how: 'import' });
    assert.ok((await O.before(ST, 'A 1', { text: T('mine 1'), extra: { sections: [1] }, other: { name: 'A 2', text: T('two'), extra: { star: true } } })).ok); O.settle(ST, 'A 1'); assert.deepEqual(O.all(ST).presets['A 1'].before, { name: 'A 1', at: 7 }); assert.equal(O.all(ST).presets['A 1'].how, 'import');
    await O.rename(ST, 'A 1', 'A 2'); await O.keep(ST, 'A 2', { text: T('came 2'), how: 'import', own: {} }); O.init({ userData: d, now: () => 9 }); let b = (await O.beforeOf(ST, 'A 2')).before; assert.deepEqual(b, { name: 'A 1', at: 7, text: T('mine 1'), extra: { sections: [1] }, other: { name: 'A 2', text: T('two'), extra: { star: true } } });
    // back: renamed first, then told
    assert.ok((await O.hold(ST, 'A 2', { text: T('updated'), extra: { sections: [2] } })).ok); await O.rename(ST, 'A 2', 'A 1'); assert.ok(O.back(ST, 'A 1').ok); const r = O.all(ST).presets; assert.equal((await O.body(ST, 'A 1')).text, T('came 1')); assert.deepEqual(r['A 1'].own, { m: '1' }); assert.deepEqual(r['A 1'].before, { name: 'A 2', at: 9 }); assert.equal((await O.body(ST, 'A 2')).text, T('came 2'));
    b = (await O.beforeOf(ST, 'A 1')).before; assert.equal(b.text, T('updated')); assert.deepEqual(b.extra, { sections: [2] }); await O.hold(ST, 'A 1', { text: T('mine 1') }); O.back(ST, 'A 1'); assert.equal((await O.body(ST, 'A 1')).text, T('came 2'));
    // files: none that nobody needs, none missing; a copy has no way back
    O.copy(ST, 'A 1', 'C'); assert.equal(O.all(ST).presets.C.before, null); O.gone(ST, 'A 1'); O.gone(ST, 'A 2'); O.gone(ST, 'C'); assert.equal(files(d).length, 0); assert.deepEqual(await O.beforeOf(ST, 'A 1'), { before: null }); assert.ok((await O.hold(ST, 'A 1', { text: T('x') })).error); assert.ok(O.back(ST, 'A 1').error);
});

test('not saved: the way back there was is there again; not written: nothing changes, no file goes', async () => {
    const d = fresh(); O.init({ userData: d }); await O.keep(ST, 'A', { text: T('came') }); await O.before(ST, 'A', { text: T('oldest') }); O.settle(ST, 'A'); await O.before(ST, 'A', { text: T('older') }); O.settle(ST, 'A', true); assert.equal((await O.beforeOf(ST, 'A')).before.text, T('oldest'));
    await O.hold(ST, 'A', { text: T('now') }); O.back(ST, 'A', true); assert.equal((await O.beforeOf(ST, 'A')).before.text, T('oldest'));
    const list = path.join(d, 'plus', 'origins.json'); fs.rmSync(list); fs.mkdirSync(path.join(list, 'in the way'), { recursive: true }); assert.ok((await O.before(ST, 'A', { text: T('lost?') })).error); assert.equal((await O.beforeOf(ST, 'A')).before.text, T('oldest')); assert.ok((await O.hold(ST, 'A', { text: T('x') })).error);
});

test('two at once: the last one counts, nothing is left over', async () => {
    const d = fresh(); O.init({ userData: d });
    await Promise.all([O.keep(ST, 'A', { text: T('1') }), O.keep(ST, 'A', { text: T('2') }), O.keep(ST, 'B', { text: T('1') })]);
    const texts = [(await O.body(ST, 'A')).text, (await O.body(ST, 'B')).text]; assert.ok([T('1'), T('2')].includes(texts[0])); assert.equal(texts[1], T('1')); assert.ok(files(d).every(f => /^[a-f0-9]{32}\.json\.gz$/.test(f)));
});
