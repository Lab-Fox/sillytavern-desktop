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
const snaps = process.env.ST_CARD_TRACKER_USER = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'ct-user-'));
process.on('exit', () => fs.rmSync(snaps, { recursive: true, force: true }));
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
    const heads = [], pictures = { closed: 0 }, asked = [], door = { after: null, seconds: 81489 }; // Chub closes its door after so many
    const server = http.createServer((req, res) => {
        if (req.url.startsWith('/api/')) { asked.push(req.url); }
        if (req.url.startsWith('/api/') && door.after !== null && asked.length > door.after) { res.writeHead(429, { 'retry-after': String(door.seconds) }); res.end('error 1015'); return; }
        if (door.guard) { res.writeHead(403, { 'content-type': 'text/html' }); res.end('<html>blocked</html>'); return; }
        if (door.fault) { res.writeHead(500); res.end(); return; }
        if (req.url.includes('/gone')) { res.writeHead(404); res.end(); return; }
        if (req.url.startsWith('/api/')) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(remote)); return; }
        heads.push([req.method, req.headers.authorization || '']);
        if (pictures.closed) { res.writeHead(429, { 'retry-after': String(pictures.closed) }); res.end(); return; }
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
    const sent = [];
    const api = {
        storage: { get: (k, d) => (store.has(k) ? clone(store.get(k)) : d), set: (k, v) => store.set(k, clone(v)) },
        sillytavern: { url: () => HERE.url, folder: () => root },
        pages: { count: () => 1, addScript() {}, handle: (c, f) => page.set(c, f), run: code => {
            const id = /runJob\("([^"]+)"\)/.exec(code)[1], job = page.get('job-pull')(HERE, id, 't');
            if (!job.claimed) return;
            jobs.push(job.kind);
            page.get('job-done')(HERE, id, fail.has(job.kind) ? { ok: false, error: 'no' } : { ok: true, ...work[job.kind](job) }, 't');
        } },
        sidepanel: { handle: (c, f) => panel.set(c, f), send: m => sent.push(m) }, menu: { add() {} }, log() {},
    };
    main.activate(api);
    const call = (c, a) => panel.get(c)(a);
    try {
        await call('init');
        const run = async () => { await call('check-all'); for (let i = 0; i < 400 && (await call('check-state')).state.running && !(await call('check-state')).state.closedUntil && !(await call('check-state')).state.offline; i++) await new Promise(r => setTimeout(r, 5)); return (await call('check-state')).state; };
        const restart = () => { main.deactivate(); main.activate(api); return call('init'); };
        const pace = async state => { fs.mkdirSync(snaps, { recursive: true }); fs.writeFileSync(path.join(snaps, 'pace.json'), JSON.stringify({ chubPace: state })); await restart(); }; // (as another start finds it)
        const kept = change => { for (const d of fs.readdirSync(path.join(snaps, 'chub'))) for (const f of fs.readdirSync(path.join(snaps, 'chub', d))) { const p = path.join(snaps, 'chub', d, f), e = JSON.parse(fs.readFileSync(p, 'utf8')); change(e); fs.writeFileSync(p, JSON.stringify(e)); } };
        const until = async ok => { for (let i = 0; i < 400 && !await ok(); i++) await new Promise(r => setTimeout(r, 5)); return ok(); };
        await fn({ pace, kept, until, pictures, base, off: () => main.deactivate(), begin: () => { main.deactivate(); main.activate(api); }, asked, door, run, dir, sent, restart, remote, picture, heads, read, write, call, worlds, saveWorld, store, jobs, fail, file, currentColor, check: async () => (await call('check-one', { avatar: 'a.png' })).card, apply: f => call('apply-update', { avatar: 'a.png', selectedFields: f }) });
    } finally {
        main.deactivate();
        server.close();
        delete process.env.ST_CARD_TRACKER_MOCK_BASE;
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(snaps, { recursive: true, force: true });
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
    assert.deepEqual(now.diff.changedFields.map(f => [f.key, f.defaultSelected]), [['system_prompt', false], ['alternate_greetings', false]]);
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
    const all = await t.call('scan');
    assert.deepEqual(all.cards[0].diff.changedFields.map(f => f.key), ['scenario']);
}));

const many = (t, n, more = () => ({})) => { for (let i = 0; i < n; i++) { const c = t.read(); c.data.name = `N${i}`; c.data.extensions.chub.full_path = `maker/n${i}`; Object.assign(c.data, more(i)); fs.writeFileSync(path.join(t.dir, `n${i}.png`), cardPng(c)); } };

test('Chub closes its door: stop at once, keep everything, ask nothing more, go on later', () => setup(async t => {
    many(t, 9);
    t.door.after = 4;
    const state = await t.run();
    assert.deepEqual([state.done, state.total, state.running], [4, 10, true]);
    assert.ok(Math.abs(state.closedUntil - Date.now() - 81489000) < 5000);
    assert.equal(t.asked.length, 5); // the one that was refused, and none after it
    const one = await t.call('check-one', { avatar: 'a.png' });
    assert.deepEqual([one.ok, one.reason, one.closedUntil > Date.now()], [false, 'rate-limited', true]);
    assert.equal((await t.call('search-chub', { query: 'x' })).reason, 'rate-limited');
    assert.equal(t.asked.length, 5);

    const again = await t.restart(); // the app was closed meanwhile
    assert.equal(again.cards.filter(c => c.check?.ok).length, 4);
    assert.equal(t.store.get('checkWanted'), true);
    assert.ok((await t.call('check-state')).closedUntil > Date.now());

    await t.pace({ closedUntil: Date.now() - 1, asked: [] }); // the day after
    t.door.after = null;
    const rest = await t.run();
    assert.deepEqual([rest.done, rest.total, rest.finished], [6, 6, true]);
    assert.equal(t.store.get('checkWanted'), false);
    assert.equal((await t.run()).total, 0); // all looked at within a week
}));

test('not more than so many an hour, with a gap, the oldest answers first', () => {
    const { createPace, dueCards } = require('../../addons/card-tracker/checks.cjs');
    let at = 1e12; const store = {};
    const pace = createPace({ get: (k, d) => store[k] ?? d, set: (k, v) => { store[k] = v; } }, { gapMs: 6000, perHour: 100, now: () => at });
    const times = [];
    while (times.length < 357) { const w = pace.wait(); if (w) { at += w; continue; } pace.used(); times.push(at); }
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 6000);
    for (let i = 100; i < times.length; i++) assert.ok(times[i] - times[i - 100] >= 3600000);
    pace.close(5000); assert.equal(pace.wait(), 60000);

    const now = Date.now(), day = 86400000, card = (avatar, more) => ({ avatar, source: { fullPath: `m/${avatar}` }, ...more });
    const known = new Map([['old', { fullPath: 'm/old', ok: true, fetchedAt: now - 9 * day }], ['new', { fullPath: 'm/new', ok: true, fetchedAt: now - day }], ['moved', { fullPath: 'm/else', ok: true, fetchedAt: now }], ['gone', { fullPath: 'm/gone', ok: false, reason: 'not-found', fetchedAt: now - day }], ['fault', { fullPath: 'm/fault', ok: false, reason: 'server-error', fetchedAt: now }]]);
    assert.deepEqual(dueCards([card('old'), card('new'), card('never'), card('moved'), card('gone'), card('fault'), card('ig', { ignored: true }), card('bad', { parseError: 'x' }), { avatar: 'un', source: null }], known, now).map(c => c.avatar), ['never', 'moved', 'fault', 'old']);
});

test('no internet: three tries, then a rest; answers from before stay', () => setup(async t => {
    many(t, 3);
    await t.run();
    process.env.ST_CARD_TRACKER_MOCK_BASE = 'http://127.0.0.1:9';
    const one = await t.call('check-one', { avatar: 'n1.png' });
    assert.equal(one.ok, false);
    assert.equal((await t.call('scan')).cards.filter(c => c.check?.ok).length, 4);
    await t.call('link-card', { avatar: 'n2.png', input: 'maker/other' });
    const state = await t.run();
    assert.deepEqual([state.running, state.offline, state.done, state.againAt > Date.now()], [true, true, 0, true]);
    assert.equal(t.store.get('checkWanted'), true);
    process.env.ST_CARD_TRACKER_MOCK_BASE = t.base; // the internet is back: it goes on by itself
    assert.ok(await t.until(async () => (await t.call('check-state')).state.finished));
    assert.equal((await t.call('check-state')).state.done, 1);
}));

test('what only the user changed is no update; a lorebook Chub doesn\'t give neither', () => setup(async t => {
    t.remote.node.lastActivityAt = '2025-06-01T00:00:00Z'; // the card came 2026-01-01
    t.remote.node.definition.scenario = 'the creator\'s place';
    const mine = await t.check();
    assert.deepEqual([mine.check.hasUpdates, mine.check.mine, mine.diff.changedFields.map(f => [f.key, f.defaultSelected])], [false, true, [['scenario', false]]]);
    t.remote.node.lastActivityAt = '2026-02-01T00:00:00Z'; // only the date: nothing of the text is new
    assert.equal((await t.check()).check.hasUpdates, false);
    t.remote.node.definition.scenario = 'the creator\'s new place';
    assert.equal((await t.check()).check.hasUpdates, true);
    t.remote.node.definition.scenario = 'place';
    const card = t.read(); card.data.character_book = { entries: [entry(['a'], 'b')] }; t.write(card);
    assert.deepEqual((await t.check()).diff.changedFields, []);
}));

test('a guard page is a closed door, not a private card; a Chub out of order is left alone after five', () => setup(async t => {
    many(t, 9);
    t.door.guard = true;
    const shut = await t.run();
    assert.deepEqual([shut.done, shut.running, shut.closedUntil > Date.now()], [0, true, true]);
    await t.call('cancel-check'); await t.pace({}); t.door.guard = false; t.door.fault = true;
    const fault = await t.run();
    assert.deepEqual([fault.done, fault.offline, fault.running], [5, true, true]);
}));

test('a check during the first scan knows what was answered; one that was turned off meanwhile asks nothing', () => setup(async t => {
    many(t, 20);
    await t.run();
    const n = t.asked.length;
    t.begin(); void t.call('init');
    const again = await t.call('check-all');
    assert.deepEqual([again.state.total, again.cards.filter(c => c.check?.ok).length], [0, 21]);
    t.kept(e => { e.fetchedAt = 0; });
    t.begin(); const late = t.call('check-all'); t.off();
    assert.equal((await late).ok, false);
    await new Promise(r => setTimeout(r, 60));
    assert.equal(t.asked.length, n);
    t.begin();
}));

test('the picture\'s server has had enough: that closes the door too, and what was known stays', () => setup(async t => {
    many(t, 3);
    assert.equal((await t.run()).done, 4);
    t.picture.etag = '"two"';
    assert.deepEqual((await t.check()).diff.changedFields.map(f => f.key), ['avatar']);
    t.pictures.closed = 86400;
    assert.deepEqual((await t.check()).diff.changedFields.map(f => f.key), ['avatar']);
    assert.ok((await t.call('check-state')).closedUntil > Date.now() + 80000000);
    assert.equal((await t.call('apply-update', { avatar: 'a.png', selectedFields: ['avatar'] })).ok, false);
}));

test('an old answer is asked for again before it is written', () => setup(async t => {
    t.remote.node.definition.scenario = 'version 2';
    await t.check();
    t.kept(e => { e.fetchedAt -= 200 * 86400000; });
    await t.restart();
    t.remote.node.definition.scenario = 'version 5';
    const first = await t.apply(['scenario']);
    assert.deepEqual([first.ok, first.card.diff.changedFields[0].key, t.read().data.scenario], [false, 'scenario', 'place']);
    assert.match(first.error, /newer version/);
    assert.equal((await t.apply(['scenario'])).ok, true);
    assert.equal(t.read().data.scenario, 'version 5');
}));

test('a file nobody can write doesn\'t end a check; a fault ends it and says so', async () => {
    const { createChecks, createPace, createPaceFile } = require('../../addons/card-tracker/checks.cjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-pace-')), pace = createPace(createPaceFile(dir), { gapMs: 0 }); // (a folder: every write fails)
    const targets = [1, 2, 3].map(i => ({ avatar: `${i}`, fullPath: 'm/x' }));
    let state, faults = [];
    const good = createChecks({ pace, fetchOne: async () => ({ ok: true }), onResult() {}, onChange: s => { state = s; } });
    await good.start(targets);
    assert.deepEqual([state.done, state.finished], [3, true]);
    const bad = createChecks({ pace, fetchOne: async () => { throw new Error('odd'); }, onResult() {}, onChange: s => { state = s; }, onError: e => faults.push(e.message) });
    await bad.start(targets);
    assert.deepEqual([state.running, state.broken, faults], [false, true, ['odd']]);
    bad.shut(); await bad.start(targets); assert.equal(faults.length, 1);
    fs.rmSync(dir, { recursive: true });
});

test('the dates of a card', () => {
    const { cardDate } = require('../../addons/card-tracker/checks.cjs');
    assert.equal(cardDate('2023-5-12 @21h 32m 29s 228ms'), new Date(2023, 4, 12, 21, 32, 29).getTime());
    assert.equal(cardDate('2026-01-01T00:00:00Z'), Date.UTC(2026, 0, 1)); assert.ok(Number.isNaN(cardDate(undefined)));
});

test('a card that is gone from Chub', () => setup(async t => {
    await t.call('link-card', { avatar: 'a.png', input: 'maker/gone' });
    const state = await t.run();
    assert.deepEqual([state.done, state.failed], [1, 1]);
    const again = await t.restart();
    assert.equal(again.cards[0].check.reason, 'not-found');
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
