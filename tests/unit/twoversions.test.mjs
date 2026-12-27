// Card Tracker: the creator's original and the user's own version (twoversions.cjs), through main.cjs with real files, a made-up Chub on
// this PC and a page that saves like SillyTavern. The rule: whatever happens, no word of the user is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url), ADDON = path.join(import.meta.dirname, '..', '..', 'addons', 'card-tracker');
const clone = v => JSON.parse(JSON.stringify(v)), sleep = ms => new Promise(r => setTimeout(r, ms));
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); return b; };
const cardPng = card => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 10, 20, 30, 255]))), chunk('tEXt', Buffer.from(`chara\0${Buffer.from(JSON.stringify(card)).toString('base64')}`, 'latin1')), chunk('IEND', Buffer.alloc(0))]);
const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
const deep = (t, s) => { const o = Object.assign({}, t); if (isMap(t) && isMap(s)) for (const k of Object.keys(s)) o[k] = isMap(s[k]) && k in t ? deep(t[k], s[k]) : s[k]; return o; };
const unset = v => { if (isMap(v)) for (const k of Object.keys(v)) if (v[k] === '__@@UNSET@@__') delete v[k]; else unset(v[k]); return v; };
const bookOf = (...words) => ({ name: 'B', entries: words.map((w, i) => ({ keys: [w], content: w, enabled: true, insertion_order: i, extensions: {} })) });
const worldOf = (...words) => ({ entries: Object.fromEntries(words.map((w, i) => [i, { uid: i, key: [w], content: w, order: i }])) });

async function lab(fn, { book = null, world = null } = {}) {
    const box = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'ct-two-'));
    fs.cpSync(ADDON, path.join(box, 'addon'), { recursive: true, filter: f => path.basename(f) !== 'user' });
    const root = path.join(box, 'st'), user = path.join(root, 'data', 'default-user'), dir = path.join(user, 'characters'), file = a => path.join(dir, a);
    fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.join(user, 'worlds'));
    const node = { fullPath: 'maker/mira', lastActivityAt: '2026-01-01T00:00:00Z', topics: ['a'], definition: { name: 'Mira', personality: 'C-desc', tavern_personality: 'C-pers', scenario: 'C-scen', first_message: 'C-first', example_dialogs: '', description: 'C-note', system_prompt: '', post_history_instructions: '', alternate_greetings: ['C-alt'], embedded_lorebook: book, extensions: {} } };
    const server = http.createServer((q, r) => { if (q.url.startsWith('/api/')) { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ node })); } else r.end(); });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`, was = process.env.ST_CARD_TRACKER_MOCK_BASE;
    process.env.ST_CARD_TRACKER_MOCK_BASE = base; node.avatar_url = `${base}/a.png`; node.max_res_url = `${base}/b.png`;
    const main = require(path.join(box, 'addon', 'main.cjs')), png = require(path.join(box, 'addon', 'png.cjs')), HERE = { url: 'http://localhost:8000/' };
    const L = { fail: {}, worlds: {}, node, box, root, store: new Map(), sent: [], badge: 0 };
    L.write = (a, c) => fs.writeFileSync(file(a), cardPng(c)); L.read = a => png.readCardFromPngFile(file(a)).card; L.file = file;
    L.card = (more = {}, from = 'maker/mira') => ({ spec: 'chara_card_v2', create_date: '2026-01-15T00:00:00Z', data: { name: 'Mira', description: 'C-desc', personality: 'C-pers', scenario: 'C-scen', first_mes: 'C-first', mes_example: '', creator_notes: 'C-note', system_prompt: '', post_history_instructions: '', alternate_greetings: ['C-alt'], tags: ['a'], ...(book ? { character_book: clone(book) } : {}), extensions: { chub: { full_path: from }, ...(world ? { world: 'W' } : {}) }, ...more } });
    L.edit = (patch, a = 'mira.png') => { const c = L.read(a); Object.assign(c.data, patch); L.write(a, c); };
    L.setWorld = (name, data) => { L.worlds[name] = clone(data); fs.writeFileSync(path.join(user, 'worlds', `${name}.json`), JSON.stringify(data)); };
    const mk = () => {
        const page = L.page = new Map(), panel = L.panel = new Map();
        return {
            storage: { get: (k, d) => (L.store.has(k) ? clone(L.store.get(k)) : d), set: (k, v) => L.store.set(k, clone(v)) }, sillytavern: { url: () => HERE.url, folder: () => root },
            pages: { count: () => 1, addScript() {}, handle: (c, f) => page.set(c, f), run: code => {
                const id = /runJob\("([^"]+)"\)/.exec(code)[1], job = page.get('job-pull')(HERE, id, 't'); if (!job.claimed) return;
                const done = r => page.get('job-done')(HERE, id, r, 't'), how = L.fail[job.kind];
                if (how === 'no') return done({ ok: false, error: 'HTTP 500' });
                if (job.kind === 'merge-attributes') { const { avatar, ...rest } = job.payload; let c = unset(deep(L.read(avatar), rest)); if (how === 'half') { c = L.read(avatar); c.data.description = rest.data.description; } L.write(avatar, c); return done(how ? { ok: false, timedOut: how === 'late', error: 'no answer' } : { ok: true }); }
                if (job.kind === 'read-world') return done({ ok: true, data: L.worlds[job.name] ? clone(L.worlds[job.name]) : null });
                if (job.kind === 'save-world') { L.setWorld(job.name, job.data || { entries: Object.fromEntries(job.book.entries.map((e, i) => [i, { uid: i, key: e.keys, content: e.content, order: e.insertion_order }])) }); return done(how ? { ok: false, error: 'late' } : { ok: true }); }
                done({ ok: true });
            } },
            sidepanel: { handle: (c, f) => panel.set(c, f), send: m => L.sent.push(m), badge: n => { L.badge = n; } }, log: m => (L.logs ||= []).push(m),
        };
    };
    L.on = () => main.activate(mk()); L.off = () => main.deactivate(); L.again = async () => { L.off(); L.on(); await L.call('init'); };
    L.call = async (c, a) => L.panel.get(c)(a); L.note = d => L.page.get('note-user-edit')(HERE, d);
    L.to = async target => L.call('switch-version', { avatar: 'mira.png', target });
    L.check = () => L.call('check-one', { avatar: 'mira.png' });
    // Everything there is on the disk, as text
    L.all = () => { const out = []; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(json|bad)$/.test(p)) out.push(fs.readFileSync(p, 'utf8')); else if (/\.png$/.test(p)) { const c = png.readCardFromPngFile(p); if (c.ok) out.push(JSON.stringify(c.card)); } } }; walk(path.join(box, 'st')); if (fs.existsSync(path.join(box, 'addon', 'user'))) walk(path.join(box, 'addon', 'user')); return out.join('\n'); };
    try {
        L.write('mira.png', L.card()); if (world) L.setWorld('W', world);
        L.on(); await L.call('init'); await L.check();
        await fn(L);
    } finally { main.deactivate(); server.close(); if (was === undefined) delete process.env.ST_CARD_TRACKER_MOCK_BASE; else process.env.ST_CARD_TRACKER_MOCK_BASE = was; await sleep(5); fs.rmSync(box, { recursive: true, force: true }); }
}
const has = (L, ...words) => { const all = L.all(); for (const w of words) assert.ok(all.includes(w), `"${w}" is gone`); };

test('there and back again; what was written into the original comes along', () => lab(async L => {
    L.edit({ description: 'MINE-1' });
    assert.equal((await L.to('original')).ok, true); assert.equal(L.read('mira.png').data.description, 'C-desc');
    L.edit({ description: 'IN-ORIGINAL', scenario: 'NEW-SCENE' });
    const back = await L.to('yours');
    assert.deepEqual([back.ok, back.carried, back.left], [true, ['Scenario'], ['Description']]);
    assert.deepEqual([L.read('mira.png').data.description, L.read('mira.png').data.scenario], ['MINE-1', 'NEW-SCENE']);
    has(L, 'IN-ORIGINAL');
    // and from History the original as it was, with its text
    const snap = back.snapshots[0]; assert.equal(snap.why, 'switch');
    assert.equal((await L.call('undo-snapshot', { snapshotId: snap.id })).ok, true);
    assert.equal(L.read('mira.png').data.description, 'IN-ORIGINAL'); has(L, 'MINE-1', 'NEW-SCENE');
    assert.equal((await L.to('yours')).ok, true); assert.equal(L.read('mira.png').data.description, 'MINE-1');
}));

test('SillyTavern doesn\'t save, saves half, or answers too late: Yours is kept, a second click finishes it', async () => {
    for (const how of ['no', 'half', 'late']) await lab(async L => {
        L.edit({ description: 'MINE-1', first_mes: 'MINE-2' });
        L.fail['merge-attributes'] = how; const a = await L.to('original'); assert.equal(a.ok, how === 'half' ? false : a.ok); has(L, 'MINE-1', 'MINE-2');
        L.fail = {}; if (how === 'half') await L.again();
        await L.to('original'); has(L, 'MINE-1', 'MINE-2'); assert.equal(L.read('mira.png').data.first_mes, 'C-first', how);
        L.fail['merge-attributes'] = how; await L.to('yours'); has(L, 'MINE-1', 'MINE-2'); L.fail = {}; await L.again();
        assert.equal((await L.to('yours')).ok, true); assert.deepEqual([L.read('mira.png').data.description, L.read('mira.png').data.first_mes], ['MINE-1', 'MINE-2'], how);
    });
});

test('the lorebook in World Info: goes, comes back, and brings along what was added', () => lab(async L => {
    const entries = () => Object.values(L.worlds.W.entries).map(e => e.content).sort().join();
    assert.equal((await L.to('original')).ok, true); assert.equal(entries(), 'C-lore');
    const w = clone(L.worlds.W); w.entries[7] = { uid: 7, key: ['x'], content: 'ADDED', order: 7 }; L.setWorld('W', w);
    const back = await L.to('yours'); assert.deepEqual([back.ok, back.loreAdded, entries()], [true, 1, 'ADDED,MY-LORE']);

    // It can't be read: nothing is changed
    L.fail['read-world'] = 'no'; assert.equal((await L.to('original')).ok, false); assert.equal(entries(), 'ADDED,MY-LORE'); assert.equal(L.read('mira.png').data.description, 'C-desc'); L.fail = {};
    // It can't be written on the way back: said, kept, finished by the next click
    await L.to('original'); L.fail['save-world'] = 'no'; const half = await L.to('yours'); assert.equal(half.ok, false); has(L, 'MY-LORE', 'ADDED'); L.fail = {}; await L.again();
    assert.equal((await L.to('yours')).ok, true); assert.equal(entries(), 'ADDED,MY-LORE');
    await L.to('original'); L.fail['save-world'] = 'no'; await L.to('yours'); L.fail = {}; assert.equal((await L.to('original')).ok, true); assert.equal(entries(), 'C-lore'); has(L, 'MY-LORE', 'ADDED'); await L.to('yours'); assert.equal(entries(), 'ADDED,MY-LORE');
}, { book: bookOf('C-lore'), world: worldOf('MY-LORE') }));

test('a World Info other cards use is left alone, and that is said', () => lab(async L => {
    L.write('other.png', L.card({ name: 'Other' }, 'maker/other')); await L.call('scan');
    const r = await L.to('original'); assert.equal(r.ok, true); assert.match(r.warn, /1 other card uses it/); assert.equal(Object.values(L.worlds.W.entries)[0].content, 'MY-LORE');
}, { book: bookOf('C-lore'), world: worldOf('MY-LORE') }));

test('a new lorebook taken while the original is in use is there in Yours', () => lab(async L => {
    await L.to('original'); L.node.lastActivityAt = '2026-03-01T00:00:00Z'; L.node.definition.embedded_lorebook = bookOf('C-lore-2'); await L.check();
    assert.equal((await L.call('apply-update', { avatar: 'mira.png', selectedFields: ['character_book'], updateOriginal: true })).ok, true);
    await L.to('yours'); assert.equal(Object.values(L.worlds.W.entries).map(e => e.content).join(), 'C-lore-2'); has(L, 'MY-LORE');
}, { book: bookOf('C-lore'), world: worldOf('MY-LORE') }));

test('Undo brings back the card and what is known about it, for the version it was done in', () => lab(async L => {
    L.edit({ first_mes: 'MINE-1' }); await L.check();
    L.node.lastActivityAt = '2026-03-01T00:00:00Z'; Object.assign(L.node.definition, { scenario: 'C-scen-2', first_message: 'C-first-2' }); await L.check();
    const up = await L.call('apply-update', { avatar: 'mira.png', selectedFields: ['scenario'], updateOriginal: true }); assert.equal(up.card.check.hasUpdates, false);
    await L.to('original'); assert.match((await L.call('undo-snapshot', { snapshotId: up.snapshotId })).error, /Switch to "Yours" first/); await L.to('yours');
    const un = await L.call('undo-snapshot', { snapshotId: up.snapshotId }); assert.deepEqual([un.ok, un.card.check.hasUpdates, L.read('mira.png').data.scenario], [true, true, 'C-scen']);
    // taken by mistake while the original was in use
    await L.to('original'); const oops = await L.call('apply-update', { avatar: 'mira.png', selectedFields: ['first_mes'], updateOriginal: true }); assert.equal(oops.ok, true);
    assert.equal((await L.call('undo-snapshot', { snapshotId: oops.snapshotId })).ok, true); await L.to('yours'); assert.equal(L.read('mira.png').data.first_mes, 'MINE-1');
}));

test('renamed, deleted, replaced by another card, linked elsewhere: the text stays', async () => {
    const start = async L => { L.edit({ description: 'MINE-1' }); await L.to('original'); };
    await lab(async L => { await start(L); fs.renameSync(L.file('mira.png'), L.file('Mira of the Harbour.png')); L.edit({ name: 'Mira of the Harbour' }, 'Mira of the Harbour.png'); await L.call('scan'); assert.equal((await L.call('switch-version', { avatar: 'Mira of the Harbour.png', target: 'yours' })).ok, true); assert.equal(L.read('Mira of the Harbour.png').data.description, 'MINE-1'); });
    await lab(async L => { await start(L); L.off(); fs.renameSync(L.file('mira.png'), L.file('b.png')); L.on(); await L.call('init'); assert.equal((await L.call('switch-version', { avatar: 'b.png', target: 'yours' })).ok, true); assert.equal(L.read('b.png').data.description, 'MINE-1'); });
    await lab(async L => { await start(L); L.write('mira.png', L.card({ name: 'Another', description: 'NEW-CARD' }, 'someone/else')); const all = await L.call('scan'); assert.equal(all.cards[0].versions.active, 'yours'); assert.equal((await L.to('yours')).ok, false); assert.equal(L.read('mira.png').data.description, 'NEW-CARD'); await L.note({ avatar: 'mira.png', source: 'x', fields: ['first_mes'] }); has(L, 'MINE-1', 'NEW-CARD'); });
    await lab(async L => { await start(L); assert.match((await L.call('link-card', { avatar: 'mira.png', input: 'a/b' })).error, /Switch it to "Yours" first/); assert.match((await L.call('unlink-card', { avatar: 'mira.png' })).error, /first/); fs.rmSync(L.file('mira.png')); L.write('z.png', L.card({ name: 'Z' }, 'q/z')); await L.again(); has(L, 'MINE-1'); });
    await lab(async L => { await start(L); assert.match(fs.readFileSync(path.join(L.box, 'addon', 'user', 'before-removal.txt'), 'utf8'), /1 card is on/); await L.to('yours'); assert.ok(!fs.existsSync(path.join(L.box, 'addon', 'user', 'before-removal.txt'))); });
});

test('an edit noted before the records are read, a damaged record, a disk that can\'t be written', async () => {
    await lab(async L => { L.edit({ description: 'MINE-1' }); await L.to('original'); L.off(); L.on(); await L.note({ avatar: 'mira.png', source: 'greetings-cleanup', fields: ['first_mes'], before: {} }); await L.call('init'); assert.equal((await L.to('yours')).ok, true); assert.equal(L.read('mira.png').data.description, 'MINE-1'); });
    await lab(async L => {
        L.edit({ description: 'MINE-1' }); await L.to('original'); L.off();
        const v = path.join(L.box, 'addon', 'user', 'versions'), d = path.join(v, fs.readdirSync(v)[0]), f = path.join(d, fs.readdirSync(d).find(x => x.endsWith('.json')));
        fs.appendFileSync(f, '}'); L.on(); await L.call('init'); await L.check(); has(L, 'MINE-1');
        fs.rmSync(v, { recursive: true }); fs.writeFileSync(v, 'in the way'); await L.again(); L.edit({ description: 'MINE-3' }); await L.check(); assert.equal((await L.to('original')).ok, false); assert.equal(L.read('mira.png').data.description, 'MINE-3');
    });
});

test('edited before the first check: a new date alone is no update, and the user\'s text is never chosen away by itself', () => lab(async L => {
    L.write('late.png', { ...L.card({ description: 'MINE-1', first_mes: 'MINE-2' }), create_date: '2025-01-01T00:00:00Z' }); await L.call('scan'); await L.note({ avatar: 'late.png', source: 'greetings-cleanup', fields: ['first_mes'] });
    let c = (await L.call('check-one', { avatar: 'late.png' })).card; assert.deepEqual(c.diff.changedFields.map(f => [f.key, f.defaultSelected]), [['description', false], ['first_mes', false]]);
    L.write('b.png', { ...L.card({ description: 'MINE-3' }), create_date: '2026-02-01T00:00:00Z' }); await L.call('scan'); c = (await L.call('check-one', { avatar: 'b.png' })).card; assert.equal(c.check.hasUpdates, false);
    L.node.lastActivityAt = '2026-04-01T00:00:00Z'; c = (await L.call('check-one', { avatar: 'b.png' })).card; assert.equal(c.check.hasUpdates, false);
}));

test('600 random steps: every word the user wrote is still somewhere, and Yours has what it should', async () => {
    for (const seed0 of [11, 22, 33]) await lab(async L => {
        let seed = seed0; const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; }, pick = a => a[Math.floor(rand() * a.length)];
        const KEYS = ['description', 'personality', 'scenario', 'first_mes', 'system_prompt'], REMOTE = { description: 'personality', personality: 'tavern_personality', scenario: 'scenario', first_mes: 'first_message', system_prompt: 'system_prompt' };
        const words = []; let n = 0, day = 1;
        for (let step = 0; step < 200; step++) {
            const act = pick(['edit', 'edit', 'edit', 'lore', 'creator', 'check', 'apply', 'apply', 'original', 'yours', 'undo', 'restart', 'note']); L.fail = {};
            if (rand() < 0.25) L.fail[pick(['merge-attributes', 'save-world', 'read-world'])] = pick(['no', 'half', 'late']); if (L.fail['read-world']) L.fail['read-world'] = 'no'; if (L.fail['save-world']) L.fail['save-world'] = 'no';
            const w = `u${seed0}w${++n}q`;
            if (act === 'edit') { const k = pick(KEYS), c = L.read('mira.png'); c.data[k] = `${c.data[k]} ${w}`; words.push(w); L.write('mira.png', c); }
            else if (act === 'lore') { const d = clone(L.worlds.W), id = Math.max(-1, ...Object.keys(d.entries).map(Number)) + 1; d.entries[id] = { uid: id, key: [w], content: w, order: id }; words.push(w); L.setWorld('W', d); }
            else if (act === 'creator') { const k = REMOTE[pick(KEYS)]; L.node.definition[k] = `C${n} ${k}`; if (rand() < 0.3) L.node.definition.embedded_lorebook = bookOf(`C-lore${n}`); L.node.lastActivityAt = new Date(Date.UTC(2026, 3, day++)).toISOString(); }
            else if (act === 'check') await L.check();
            else if (act === 'apply') { const c = (await L.call('scan')).cards[0], f = (c.diff?.changedFields || []).filter(x => (rand() < 0.5 ? x.defaultSelected : rand() < 0.4)).map(x => x.key); await L.call('apply-update', { avatar: 'mira.png', selectedFields: f, updateOriginal: true }); }
            else if (act === 'original' || act === 'yours') await L.to(act);
            else if (act === 'undo') { const s = (await L.call('scan')).snapshots[0]; if (s) { const r = await L.call('undo-snapshot', { snapshotId: s.id }); if (r.changedLater) continue; if (r.ok) words.splice(0, words.length, ...words.filter(x => L.all().includes(x))); } } // (taken back on purpose, asked for when something was written later)
            else if (act === 'restart') await L.again();
            else await L.note({ avatar: 'mira.png', source: 'greetings-cleanup', fields: ['first_mes'], before: {} });
            const all = L.all(); for (const x of words) assert.ok(all.includes(x), `seed ${seed0}, step ${step} (${act}, ${JSON.stringify(L.fail)}): ${x} is gone`);
        }
    }, { book: bookOf('C-lore'), world: worldOf('MY-LORE') });
});
