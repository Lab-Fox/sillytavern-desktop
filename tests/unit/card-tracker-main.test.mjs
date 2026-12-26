// Card Tracker: main.cjs with real files, a made-up Chub and a page that merges
// like SillyTavern (deepMerge, the word that deletes a key, World Info).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const main = require('../../addons/card-tracker/main.cjs');
const png = require('../../addons/card-tracker/png.cjs');
const diff = require('../../addons/card-tracker/diff.cjs');
const chub = require('../../addons/card-tracker/chub.cjs');

const HERE = { url: 'http://localhost:8000/' };
const clone = v => JSON.parse(JSON.stringify(v));
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); return b; };
const cardPng = (card, color = 1) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])), chunk('IDAT', zlib.deflateSync(Buffer.from([0, color, color, color, 255]))), chunk('tEXt', Buffer.from(`chara\0${Buffer.from(JSON.stringify(card)).toString('base64')}`, 'latin1')), chunk('IEND', Buffer.alloc(0))]);
const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
// SillyTavern's (src/util.js), with its odd answer for an object merged into null: {}.
const deep = (t, s) => { const out = Object.assign({}, t); if (isMap(t) && isMap(s)) for (const k of Object.keys(s)) out[k] = isMap(s[k]) && k in t ? deep(t[k], s[k]) : s[k]; return out; };
const unset = v => { if (isMap(v)) for (const k of Object.keys(v)) if (v[k] === '__@@UNSET@@__') delete v[k]; else unset(v[k]); return v; };
const deepMerge = (t, s) => unset(deep(t, s));
const entry = (keys, content, more = {}) => ({ keys, content, enabled: true, insertion_order: 100, extensions: {}, ...more });

async function setup(fn, { world = null, created = '2026-01-01T00:00:00Z' } = {}) {
    const root = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'ct-main-'));
    const user = path.join(root, 'data', 'default-user'), dir = path.join(user, 'characters'), file = path.join(dir, 'a.png');
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(user, 'worlds'));
    const remote = { node: { fullPath: 'maker/a', topics: ['x'], definition: { name: 'A', personality: 'desc', tavern_personality: '', scenario: 'place', first_message: 'hi', example_dialogs: '', description: 'notes', extensions: {} } } };
    const picture = { etag: '"one"', at: 'Thu, 01 Jan 2025 00:00:00 GMT', color: 9 };
    const heads = [];
    const server = http.createServer((req, res) => {
        if (req.url.startsWith('/api/')) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(remote)); return; }
        heads.push([req.method, req.headers.authorization || '']);
        res.setHeader('etag', picture.etag); res.setHeader('last-modified', picture.at); res.setHeader('content-type', 'image/png');
        res.end(req.method === 'HEAD' ? undefined : cardPng({}, picture.color));
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    remote.node.avatar_url = `${base}/avatar.webp`; remote.node.max_res_url = `${base}/card.png`;
    process.env.ST_CARD_TRACKER_MOCK_BASE = base;

    const write = (card, color) => fs.writeFileSync(file, cardPng(card, color));
    const read = () => png.readCardFromPngFile(file).card;
    write({ spec: 'chara_card_v2', create_date: created, data: { name: 'A', description: 'desc', personality: '', scenario: 'place', first_mes: 'hi', mes_example: '', creator_notes: 'notes', tags: ['x'], extensions: { chub: { full_path: 'maker/a' }, ...(world ? { world: 'W' } : {}) } } });
    const worlds = new Map();
    const saveWorld = (name, data) => { worlds.set(name, clone(data)); fs.writeFileSync(path.join(user, 'worlds', `${name}.json`), JSON.stringify(data)); };
    if (world) saveWorld('W', world);

    const store = new Map(), page = new Map(), panel = new Map(), jobs = [];
    const fail = new Set();
    const work = {
        'merge-attributes': job => { const { avatar, ...rest } = job.payload; write(deepMerge(read(), rest), currentColor()); return {}; },
        'edit-avatar': job => { write(read(), zlib.inflateSync(idat(Buffer.from(job.imageBase64, 'base64')))[1]); return {}; },
        'read-world': job => ({ data: worlds.has(job.name) ? clone(worlds.get(job.name)) : null }),
        'save-world': job => { saveWorld(job.name, job.data || { entries: Object.fromEntries(job.book.entries.map((e, i) => [i, { uid: i, key: e.keys, content: e.content }])) }); return {}; },
    };
    const idat = buf => { for (let p = 8; ;) { const n = buf.readUInt32BE(p); if (buf.toString('ascii', p + 4, p + 8) === 'IDAT') return buf.subarray(p + 8, p + 8 + n); p += n + 12; } };
    const currentColor = () => zlib.inflateSync(idat(fs.readFileSync(file)))[1];
    main.activate({
        storage: { get: (k, d) => (store.has(k) ? clone(store.get(k)) : d), set: (k, v) => store.set(k, clone(v)) },
        sillytavern: { url: () => HERE.url, folder: () => root },
        pages: { count: () => 1, addScript() {}, handle: (c, f) => page.set(c, f), run: code => {
            const id = /runJob\("([^"]+)"\)/.exec(code)[1], job = page.get('job-pull')(HERE, id, 't');
            if (!job.claimed) return;
            jobs.push(job.kind);
            page.get('job-done')(HERE, id, fail.has(job.kind) ? { ok: false, error: 'no' } : { ok: true, ...work[job.kind](job) }, 't');
        } },
        sidepanel: { handle: (c, f) => panel.set(c, f), send() {} }, menu: { add() {} }, log() {},
    });
    const call = (c, a) => panel.get(c)(a);
    const snaps = path.join(path.dirname(require.resolve('../../addons/card-tracker/main.cjs')), 'user');
    const had = fs.existsSync(snaps);
    try {
        await call('init');
        await fn({ remote, picture, heads, read, write, call, worlds, saveWorld, store, jobs, fail, file, currentColor, check: async () => (await call('check-one', { avatar: 'a.png' })).card, apply: f => call('apply-update', { avatar: 'a.png', selectedFields: f }) });
    } finally {
        main.deactivate();
        server.close();
        delete process.env.ST_CARD_TRACKER_MOCK_BASE;
        fs.rmSync(root, { recursive: true, force: true });
        if (!had) fs.rmSync(snaps, { recursive: true, force: true });
    }
}

test('a card that is the same as on Chub has no updates', () => setup(async t => {
    const card = await t.check();
    assert.deepEqual([card.check.hasUpdates, card.diff.changedFields], [false, []]);
}));

test('a new picture is noticed: later ones always, the first time only when it is newer than the card', async () => {
    await setup(async t => {
        await t.check();
        t.picture.etag = '"two"';
        const card = await t.check();
        assert.deepEqual(card.diff.changedFields.map(f => [f.key, f.defaultSelected]), [['avatar', false]]);
        const res = await t.apply(['avatar']);
        assert.equal(res.ok, true);
        assert.equal(t.currentColor(), 9);
        assert.equal((await t.check()).check.hasUpdates, false);
        assert.equal((await t.call('undo-snapshot', { snapshotId: res.snapshotId })).ok, true);
        assert.equal(t.currentColor(), 1);
        assert.equal((await t.check()).check.hasUpdates, true);
        assert.equal(t.read().data.description, 'desc');
    });
    await setup(async t => {
        t.picture.at = 'Sun, 01 Mar 2026 00:00:00 GMT';
        assert.equal((await t.check()).check.hasUpdates, true);
        assert.equal((await t.check()).check.hasUpdates, true); // until it is taken or pinned
        await t.call('toggle-pin-field', { avatar: 'a.png', field: 'avatar' });
        assert.equal((await t.check()).check.hasUpdates, false);
    });
});

test('Undo puts everything back exactly, and asks first when something was written later', () => setup(async t => {
    const before = t.read();
    Object.assign(t.remote.node.definition, { scenario: 'new place', personality: 'new desc', embedded_lorebook: { name: 'B', entries: [entry(['k'], 'c')] } });
    const card = await t.check();
    assert.deepEqual(card.diff.changedFields.map(f => f.key).sort(), ['character_book', 'description', 'scenario']);
    const res = await t.apply(['scenario', 'description', 'character_book']);
    assert.equal(res.ok, true);
    assert.equal(t.read().data.character_book.entries.length, 1);
    assert.equal((await t.check()).check.hasUpdates, false);

    const mine = t.read(); mine.data.scenario = 'my own words'; t.write(mine);
    const asks = await t.call('undo-snapshot', { snapshotId: res.snapshotId });
    assert.deepEqual([asks.ok, asks.changedLater], [false, ['Scenario']]);
    assert.equal(t.read().data.scenario, 'my own words');
    assert.equal((await t.call('undo-snapshot', { snapshotId: res.snapshotId, force: true })).ok, true);
    assert.deepEqual(t.read().data, { ...before.data });
}));

test('a lorebook that lives in World Info: said, not chosen by itself, updated there too, and back', () => setup(async t => {
    const old = clone(t.worlds.get('W'));
    t.remote.node.definition.embedded_lorebook = { entries: [entry(['k'], 'c'), entry(['m'], 'd')] };
    const field = (await t.check()).diff.changedFields.find(f => f.key === 'character_book');
    assert.equal(field.defaultSelected, false);
    assert.match(field.note, /"W" in World Info/);
    const res = await t.apply(['character_book']);
    assert.equal(res.ok, true);
    assert.equal(Object.keys(t.worlds.get('W').entries).length, 2);
    t.saveWorld('W', { entries: { ...t.worlds.get('W').entries, 7: { uid: 7, key: ['mine'], content: 'mine' } } });
    assert.deepEqual((await t.call('undo-snapshot', { snapshotId: res.snapshotId })).changedLater, ['Embedded Lorebook']);
    assert.equal((await t.call('undo-snapshot', { snapshotId: res.snapshotId, force: true })).ok, true);
    assert.deepEqual(t.worlds.get('W'), old);
}, { world: { entries: { 0: { uid: 0, key: ['old'], content: 'old' } }, name: 'W' } }));

test('what is only here isn\'t taken away unasked', () => setup(async t => {
    const card = t.read();
    Object.assign(card.data, { system_prompt: 'my prompt', character_book: { entries: [entry(['a'], 'b')] }, alternate_greetings: ['mine'] });
    t.write(card);
    await t.call('scan');
    const now = await t.check();
    assert.deepEqual(now.diff.changedFields.map(f => [f.key, f.defaultSelected]), [['system_prompt', false], ['alternate_greetings', false], ['character_book', false]]);
}));

test('SillyTavern\'s own way to write a lorebook is no change', () => {
    const chubs = { entries: [{ keys: ['a', ' b'], content: 'x\r\n', enabled: true, insertion_order: 5, position: 'before_char', secondary_keys: ['z'], selective: false, extensions: {} }] };
    const sts = { name: 'W', entries: [{ id: 0, keys: ['a', 'b'], secondary_keys: ['z'], comment: '', content: 'x', constant: false, selective: false, insertion_order: 5, enabled: true, position: 'before_char', use_regex: true, extensions: { position: 0, depth: 4, probability: 100 } }] };
    assert.equal(diff.sameValue('character_book', chubs, sts), true);
    const deepOne = { entries: [{ ...chubs.entries[0], extensions: { position: 4 } }] };
    for (const [k, v] of [['depth', 0], ['role', 2], ['probability', 10], ['sticky', 3], ['scan_depth', 2], ['case_sensitive', true], ['group', 'g'], ['vectorized', true], ['exclude_recursion', true], ['match_scenario', true]]) {
        const other = clone(deepOne); other.entries[0].extensions[k] = v;
        assert.equal(diff.sameValue('character_book', deepOne, other), false, k);
    }
    for (const [k, v] of [['content', 'y'], ['enabled', false], ['constant', true], ['insertion_order', 6], ['keys', ['a']], ['position', 'after_char']]) {
        const other = clone(chubs); other.entries[0][k] = v;
        assert.equal(diff.sameValue('character_book', chubs, other), false, k);
    }
});

test('a card with "character_book: null" gets the lorebook', () => setup(async t => {
    const card = t.read(); card.data.character_book = null; t.write(card);
    t.remote.node.definition.embedded_lorebook = { name: 'B', entries: [entry(['k'], 'c')] };
    await t.check();
    const res = await t.apply(['character_book']);
    assert.equal(res.ok, true, res.error);
    assert.equal(t.read().data.character_book.entries.length, 1);
    assert.equal((await t.call('undo-snapshot', { snapshotId: res.snapshotId })).ok, true);
    assert.equal(t.read().data.character_book ?? null, null);
}));

test('a name SillyTavern can\'t store as it is is no update', () => setup(async t => {
    const card = t.read(); card.data.name = 'ReZero  Emilia'; t.write(card);
    t.remote.node.definition.name = 'Re:Zero / "Emilia"?';
    assert.equal((await t.check()).check.hasUpdates, false);
    t.remote.node.definition.name = 'Someone else';
    assert.equal((await t.check()).check.hasUpdates, true);
    assert.equal(diff.sameValue('name', '???', '***'), false);
}));

test('Check looks at the card as it is now', () => setup(async t => {
    const card = t.read(); card.data.first_mes = 'rewritten here'; t.write(card);
    assert.deepEqual((await t.check()).diff.changedFields.map(f => f.key), ['first_mes']);
    card.data.first_mes = 'hi'; card.data.scenario = 'mine, longer'; t.write(card);
    const all = await t.call('check-all');
    assert.deepEqual(all.cards[0].diff.changedFields.map(f => f.key), ['scenario']);
}));

test('a change far down in a long text is shown, with its line number', () => {
    const text = n => Array.from({ length: 900 }, (_, i) => `line ${i}${i === n ? ' new' : ''}`).join('\n');
    const d = diff.computeLineDiff(text(-1), text(850));
    assert.deepEqual([d.added, d.removed, d.truncated, d.hunks.length, d.hunks[0].length], [1, 1, false, 1, 6]);
    assert.equal(d.hunks[0].find(l => l.type === 'add').newLine, 851);
    const rnd = (() => { let s = 5; return n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >>> 12) % n; }; })();
    for (let k = 0; k < 2000; k++) { // the shown lines, put on the old text, give the new one
        const make = () => Array.from({ length: rnd(12) }, () => 'abc'[rnd(3)]);
        const a = make(), b = make(), out = diff.computeLineDiff(a.join('\n'), b.join('\n'), { context: 50 });
        const ops = out.hunks.flat();
        if (!ops.length) continue;
        assert.equal(ops.filter(o => o.type !== 'add').map(o => o.line).join('\n'), a.join('\n'));
        assert.equal(ops.filter(o => o.type !== 'del').map(o => o.line).join('\n'), b.join('\n'));
    }
});

test('a download that breaks off or never ends is an answer, not an exception', async () => {
    const res = body => ({ status: 200, ok: true, headers: { get: () => null }, body });
    const get = (body, more) => chub.fetchAvatarBuffer('https://avatars.charhub.io/x', { rateLimiter: async () => {}, fetchImpl: async () => res(body), ...more });
    const broken = await get(new ReadableStream({ pull(c) { c.error(new Error('terminated')); } }));
    assert.deepEqual([broken.ok, broken.reason], [false, 'network-error']);
    const endless = await get(new ReadableStream({}), { downloadMs: 50 });
    assert.match(endless.error, /took too long/);
});

test('a link at the end of a sentence', () => {
    const { detectCardSource } = require('../../addons/card-tracker/scanner.cjs');
    assert.equal(detectCardSource({ creator_notes: 'Original: https://chub.ai/characters/maker/a.' }).fullPath, 'maker/a');
});

test('a step that fails is said, and Undo covers what was done', () => setup(async t => {
    t.remote.node.definition.scenario = 'new';
    t.picture.etag = '"one"';
    await t.check();
    t.fail.add('edit-avatar');
    const res = await t.apply(['scenario', 'avatar']);
    assert.equal(res.ok, false);
    assert.match(res.error, /text is updated, but the picture isn't/);
    assert.deepEqual([res.applied, res.snapshots.length, res.snapshots[0].appliedFields], [['scenario'], 1, ['scenario']]);
    t.fail.clear(); t.fail.add('merge-attributes');
    t.remote.node.definition.scenario = 'newer';
    await t.check();
    const none = await t.apply(['scenario']);
    assert.deepEqual([none.ok, none.snapshots.length], [false, 1]);
}));

test('Ignore, Link and Unlink read no files, and the token stays with the API', () => setup(async t => {
    t.store.set('chubToken', 'secret');
    await t.check();
    assert.deepEqual(t.heads, [['HEAD', '']]);
    fs.writeFileSync(t.file, 'broken');
    const ig = await t.call('toggle-ignore', { avatar: 'a.png', ignored: true });
    assert.deepEqual([ig.summary.ignored, ig.cards[0].name], [1, 'A']);
    const link = await t.call('link-card', { avatar: 'a.png', input: 'other/one' });
    assert.equal(link.cards[0].source.fullPath, 'other/one');
    assert.equal((await t.call('unlink-card', { avatar: 'a.png' })).cards[0].source.fullPath, 'maker/a');
}));

test('the token goes to the API only', async () => {
    const seen = [];
    const fetchImpl = async (url, o) => { seen.push([new URL(url).host, o.headers.Authorization || '']); return { status: 200, ok: true, headers: { get: () => null } }; };
    for (const u of ['https://api.chub.ai/x', 'https://avatars.charhub.io/x']) await chub.safeFetch(u, { fetchImpl, rateLimiter: async () => {}, headers: { Authorization: 'Bearer s' } });
    assert.deepEqual(seen, [['api.chub.ai', 'Bearer s'], ['avatars.charhub.io', '']]);
});
