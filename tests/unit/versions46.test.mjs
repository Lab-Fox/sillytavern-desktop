// Batch 46 unit & fuzz tests: Card Tracker two-version store, 3-way merge,
// auto-baseline for existing cards, switch Yours <-> Creator's original, Undo,
// and Batch 45 greeting cleanup edit protection. ZERO requests to api.chub.ai.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const versions = require('../../addons/card-tracker/versions.cjs');
const diff = require('../../addons/card-tracker/diff.cjs');
const main = require('../../addons/card-tracker/main.cjs');
const png = require('../../addons/card-tracker/png.cjs');

const clone = v => JSON.parse(JSON.stringify(v));
const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'ascii');
    data.copy(b, 8);
    return b;
};
const cardPng = card => Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
    chunk('IDAT', zlib.deflateSync(Buffer.from([0, 10, 20, 30, 255]))),
    chunk('tEXt', Buffer.from(`chara\0${Buffer.from(JSON.stringify(card)).toString('base64')}`, 'latin1')),
    chunk('IEND', Buffer.alloc(0)),
]);
const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
const deep = (t, s) => { const out = Object.assign({}, t); if (isMap(t) && isMap(s)) for (const k of Object.keys(s)) out[k] = isMap(s[k]) && k in t ? deep(t[k], s[k]) : s[k]; return out; };
const unset = v => { if (isMap(v)) for (const k of Object.keys(v)) if (v[k] === '__@@UNSET@@__') delete v[k]; else unset(v[k]); return v; };
const deepMerge = (t, s) => unset(deep(t, s));

const baseFields = () => ({
    name: 'Mira',
    description: 'Harbour keeper.',
    personality: 'Calm, witty',
    scenario: 'Misty pier at dusk.',
    first_mes: '*She raises a lantern.* "Welcome."',
    mes_example: '<START>\n{{user}}: Hi\n{{char}}: Hello.',
    creator_notes: 'Original notes.',
    system_prompt: '',
    post_history_instructions: '',
    alternate_greetings: ['*Alt one.* "Ready?"', 'Alt two.'],
    tags: ['fantasy', 'harbour'],
    character_book: { entries: [{ keys: ['lantern'], content: 'Warm brass light.' }] },
});

test('version store saves, loads, isolates per folder, and gives back the records of cards that are gone', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-ver-'));
    try {
        const store = versions.createVersionStore(dir);
        const recA = versions.makeInitialRecord({
            avatar: 'a.png',
            sourcePath: 'maker/a',
            remoteFields: baseFields(),
            remoteMeta: { lastActivityAt: '2026-01-01T00:00:00Z' },
            localFields: baseFields(),
            source: 'matched',
        });
        const recB = { ...recA, avatar: 'b.png', sourcePath: 'maker/b' };
        store.save('F:\\InstallOne', 'a.png', recA);
        store.save('F:\\InstallOne', 'b.png', recB);
        store.save('F:\\InstallTwo', 'a.png', { ...recA, sourcePath: 'other/a' });

        assert.equal(store.get('F:\\InstallOne', 'a.png').sourcePath, 'maker/a');
        assert.equal(store.get('F:\\InstallTwo', 'a.png').sourcePath, 'other/a');

        // 'b.png' is gone from the folder: its record is told, put aside, and never deleted
        const loaded = await store.load('F:\\InstallOne', ['a.png']);
        assert.equal(loaded.size, 1);
        assert.equal(loaded.get('a.png').sourcePath, 'maker/a');
        assert.deepEqual((await store.orphans('F:\\InstallOne', ['a.png'])).map(r => r.avatar), ['b.png']);
        store.setAside('F:\\InstallOne', 'b.png');
        assert.equal(store.get('F:\\InstallOne', 'b.png'), null);
        assert.equal(fs.readdirSync(dir, { recursive: true }).filter(f => /kept.+json$/.test(f)).length, 1);
        assert.equal(store.get('F:\\InstallTwo', 'a.png').sourcePath, 'other/a');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('46.3 auto-baseline handles matched cards, older remote dates, and unknown existing originals', () => {
    const base = baseFields();
    // Exact match -> matched
    assert.deepEqual(
        versions.canAutoEstablishBaseline({
            localFields: base,
            remoteFields: clone(base),
            remoteMeta: { lastActivityAt: '2026-02-01T00:00:00Z' },
            createDate: '2026-01-01T00:00:00Z',
            existingRecord: null,
        }),
        { establish: true, source: 'matched' },
    );

    // Local edited, creator older than create_date -> inferred-date
    const edited = { ...clone(base), description: 'My custom description.' };
    assert.deepEqual(
        versions.canAutoEstablishBaseline({
            localFields: edited,
            remoteFields: base,
            remoteMeta: { lastActivityAt: '2025-10-01T00:00:00Z' },
            createDate: '2026-01-01T00:00:00Z',
            existingRecord: null,
        }),
        { establish: true, source: 'inferred-date' },
    );

    // Local differs AND creator newer than create_date -> cannot infer, must ask once
    assert.deepEqual(
        versions.canAutoEstablishBaseline({
            localFields: edited,
            remoteFields: { ...clone(base), scenario: 'New pier.' },
            remoteMeta: { lastActivityAt: '2026-03-01T00:00:00Z' },
            createDate: '2026-01-01T00:00:00Z',
            existingRecord: null,
        }),
        { establish: false, source: null },
    );

    // Existing record already has original -> never overwrite automatically
    const existing = versions.makeInitialRecord({ avatar: 'a.png', sourcePath: 'm/a', remoteFields: base, remoteMeta: {}, localFields: base, source: 'matched' });
    assert.equal(versions.canAutoEstablishBaseline({ localFields: base, remoteFields: base, remoteMeta: {}, createDate: '2026-01-01', existingRecord: existing }).establish, false);
});

test('46.2 three-way merge separates creator-only, user-only, identical, and conflict edits', () => {
    const v1 = baseFields();
    const rec = versions.makeInitialRecord({
        avatar: 'a.png',
        sourcePath: 'maker/a',
        remoteFields: v1,
        remoteMeta: { lastActivityAt: '2026-01-01T00:00:00Z' },
        localFields: v1,
        source: 'matched',
    });

    const yours = {
        ...clone(v1),
        description: 'User customized description.',       // only-yours
        first_mes: 'She raises a lantern. Welcome.',       // conflict
        personality: 'Bold, fiery',                        // both changed identically
    };
    const v2 = {
        ...clone(v1),
        scenario: 'Stormy lighthouse at midnight.',        // only-creator
        first_mes: '*She raises a storm lantern.* "Ahoy!"',// conflict
        personality: 'Bold, fiery',                        // both changed identically
    };

    const plan = versions.planCardUpdate({ record: rec, localFields: yours, remoteFields: v2, remoteMeta: { lastActivityAt: '2026-02-01T00:00:00Z' } });
    assert.equal(plan.hasBase, true);
    assert.equal(plan.hasUpdates, true);
    assert.equal(plan.byKey.description.status, 'only-yours');
    assert.equal(plan.byKey.description.defaultSelected, false);
    assert.equal(plan.byKey.scenario.status, 'only-creator');
    assert.equal(plan.byKey.scenario.defaultSelected, true);
    assert.equal(plan.byKey.first_mes.status, 'conflict');
    assert.equal(plan.byKey.first_mes.defaultChoice, 'keep');
    assert.equal(plan.byKey.first_mes.defaultSelected, false);
    assert.equal(plan.byKey.personality, undefined); // identical on both sides!

    // Apply taking scenario, keeping first_mes & description
    const applied = versions.applyCardPlan({
        record: rec,
        localFields: yours,
        remoteFields: v2,
        remoteMeta: { lastActivityAt: '2026-02-01T00:00:00Z' },
        selectedFields: ['scenario'],
    });
    assert.equal(applied.nextYoursFields.scenario, 'Stormy lighthouse at midnight.');
    assert.equal(applied.nextYoursFields.description, 'User customized description.');
    assert.equal(applied.nextYoursFields.first_mes, 'She raises a lantern. Welcome.');
    // Creator's original is ALWAYS exact byte-for-byte v2!
    assert.equal(JSON.stringify(applied.nextRecord.original.fields), JSON.stringify(versions.cloneFields(v2)));
});

test('46.2 randomized fuzz: 600 rounds of edits on both sides never lose a word of user edits', () => {
    let seed = 0x5f3759df;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
    const pick = arr => arr[Math.floor(rand() * arr.length)];
    const KEYS = ['description', 'personality', 'scenario', 'first_mes', 'mes_example', 'creator_notes', 'system_prompt', 'post_history_instructions', 'alternate_greetings', 'tags', 'character_book'];

    const mutateField = (val, key, tag) => {
        if (key === 'tags') return [...(val || []), `tag-${tag}`];
        if (key === 'alternate_greetings') return [...(val || []), `Greeting ${tag}`];
        if (key === 'character_book') {
            const entries = clone(val?.entries || []);
            entries.push({ keys: [`k-${tag}`], content: `Lore ${tag}` });
            return { entries };
        }
        return `${String(val ?? '')} [${tag}]`.trim();
    };

    const start = baseFields();
    let rec = versions.makeInitialRecord({
        avatar: 'fuzz.png',
        sourcePath: 'maker/fuzz',
        remoteFields: start,
        remoteMeta: { lastActivityAt: '2026-01-01T00:00:00Z' },
        localFields: start,
        source: 'matched',
    });
    let yours = clone(start);
    let creator = clone(start);

    for (let round = 0; round < 600; round++) {
        const userTouched = new Set();
        const creatorTouched = new Set();
        const nUser = Math.floor(rand() * 4);
        const nCreator = Math.floor(rand() * 4);

        for (let i = 0; i < nUser; i++) {
            const k = pick(KEYS);
            yours[k] = mutateField(yours[k], k, `u${round}`);
            userTouched.add(k);
        }
        for (let i = 0; i < nCreator; i++) {
            const k = pick(KEYS);
            creator[k] = mutateField(creator[k], k, `c${round}`);
            creatorTouched.add(k);
        }

        const expectedYoursBefore = clone(yours);
        const expectedCreator = versions.cloneFields(creator);
        const plan = versions.planCardUpdate({
            record: rec,
            localFields: yours,
            remoteFields: creator,
            remoteMeta: { lastActivityAt: new Date(Date.UTC(2026, 0, 2 + round)).toISOString() },
        });

        const choices = {};
        for (const [k, info] of Object.entries(plan.byKey)) {
            if (info.status === 'only-creator') {
                choices[k] = 'take';
            } else if (info.status === 'conflict') {
                choices[k] = rand() < 0.35 ? 'take' : 'keep';
            } else {
                choices[k] = 'keep';
            }
        }

        const applied = versions.applyCardPlan({
            record: rec,
            localFields: yours,
            remoteFields: creator,
            remoteMeta: { lastActivityAt: new Date(Date.UTC(2026, 0, 2 + round)).toISOString() },
            choices,
        });

        // 1. Original MUST stay byte-for-byte identical to what Chub gave
        assert.equal(JSON.stringify(applied.nextRecord.original.fields), JSON.stringify(expectedCreator), `round ${round}: original drifted`);

        // 2. Every field where user did NOT explicitly choose 'take' MUST retain exact user text
        for (const k of KEYS) {
            if (choices[k] !== 'take') {
                assert.equal(
                    diff.sameValue(k, applied.nextYoursFields[k], expectedYoursBefore[k]),
                    true,
                    `round ${round} field ${k}: lost user edit`,
                );
            } else {
                assert.equal(
                    diff.sameValue(k, applied.nextYoursFields[k], expectedCreator[k]),
                    true,
                    `round ${round} field ${k}: did not apply creator take`,
                );
            }
        }

        // 3. Round-trip switch Yours -> Original -> Yours is 100% lossless
        assert.equal(
            JSON.stringify(applied.nextRecord.yours.fields),
            JSON.stringify(versions.cloneFields(applied.nextYoursFields)),
            `round ${round}: saved yours mismatched`,
        );

        rec = applied.nextRecord;
        yours = clone(applied.nextYoursFields);
    }
});

test('46.1 & 46.4 main.cjs: switch Yours <-> Original, Undo, and greeting cleanup edit protection', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-v46-'));
    const user = path.join(root, 'data', 'default-user');
    const dir = path.join(user, 'characters');
    const file = path.join(dir, 'mira.png');
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(user, 'worlds'), { recursive: true });

    const remoteNode = {
        fullPath: 'maker/mira',
        lastActivityAt: '2026-01-01T00:00:00Z',
        topics: ['fantasy', 'harbour'],
        definition: {
            name: 'Mira',
            personality: 'Harbour keeper.',
            tavern_personality: 'Calm, witty',
            scenario: 'Misty pier at dusk.',
            first_message: '*She raises a lantern.* "Welcome."',
            example_dialogs: '',
            description: 'Original notes.',
            system_prompt: '',
            post_history_instructions: '',
            alternate_greetings: ['*Alt one.* "Ready?"'],
            extensions: {},
        },
    };
    const server = http.createServer((req, res) => {
        if (req.url.startsWith('/api/')) {
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ node: remoteNode }));
            return;
        }
        res.end();
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    remoteNode.avatar_url = `${base}/avatar.png`;
    remoteNode.max_res_url = `${base}/card.png`;
    const prevMock = process.env.ST_CARD_TRACKER_MOCK_BASE;
    process.env.ST_CARD_TRACKER_MOCK_BASE = base;

    const write = card => fs.writeFileSync(file, cardPng(card));
    const read = () => png.readCardFromPngFile(file).card;
    write({
        spec: 'chara_card_v2',
        create_date: '2026-01-15T00:00:00Z',
        data: {
            name: 'Mira',
            description: 'Harbour keeper.',
            personality: 'Calm, witty',
            scenario: 'Misty pier at dusk.',
            first_mes: '*She raises a lantern.* "Welcome."',
            mes_example: '',
            creator_notes: 'Original notes.',
            system_prompt: '',
            post_history_instructions: '',
            alternate_greetings: ['*Alt one.* "Ready?"'],
            tags: ['fantasy', 'harbour'],
            extensions: { chub: { full_path: 'maker/mira' } },
        },
    });

    const store = new Map(), page = new Map(), panel = new Map();
    const HERE = { url: 'http://localhost:8000/' };
    const api = {
        storage: { get: (k, d) => (store.has(k) ? clone(store.get(k)) : d), set: (k, v) => store.set(k, clone(v)) },
        sillytavern: { url: () => HERE.url, folder: () => root },
        pages: {
            count: () => 1,
            addScript() {},
            handle: (c, f) => page.set(c, f),
            run: code => {
                const id = /runJob\("([^"]+)"\)/.exec(code)[1];
                const job = page.get('job-pull')(HERE, id, 't');
                if (!job.claimed) return;
                if (job.kind === 'merge-attributes') {
                    const { avatar, ...rest } = job.payload;
                    write(deepMerge(read(), rest));
                    page.get('job-done')(HERE, id, { ok: true }, 't');
                } else {
                    page.get('job-done')(HERE, id, { ok: true, data: null }, 't');
                }
            },
        },
        sidepanel: { handle: (c, f) => panel.set(c, f), send() {}, badge() {} },
        menu: { add() {} },
        log() {},
    };
    const call = (c, a) => panel.get(c)(a);
    const verDir = process.env.ST_CARD_TRACKER_USER = path.join(root, 'addon-user');

    main.activate(api);
    try {
        await call('init');
        // 1. First check matches Chub v1 -> auto-establishes original baseline
        let res = await call('check-one', { avatar: 'mira.png' });
        assert.equal(res.card.versions.hasOriginal, true);
        assert.equal(res.card.versions.active, 'yours');
        assert.equal(res.card.versions.baseSource, 'matched');

        // 2. User edits description & cleans up first_mes via Batch 45 bridge
        const c = read();
        const prevFm = c.data.first_mes;
        c.data.description = 'My custom harbour keeper.';
        c.data.first_mes = 'She raises a lantern. Welcome.';
        write(c);
        const noted = await page.get('note-user-edit')(HERE, {
            avatar: 'mira.png',
            source: 'greetings-cleanup',
            fields: ['first_mes'],
            before: { first_mes: prevFm },
        });
        assert.deepEqual(noted.ownEdits, ['first_mes']);

        // 3. Creator releases v2 updating scenario (only-creator) AND first_mes (conflict with Batch 45!)
        remoteNode.lastActivityAt = '2026-02-01T00:00:00Z';
        remoteNode.definition.scenario = 'Stormy harbour at dawn.';
        remoteNode.definition.first_message = '*She raises a brighter lantern.* "Welcome aboard!"';
        res = await call('check-one', { avatar: 'mira.png' });
        const byKey = new Map(res.card.diff.changedFields.map(f => [f.key, f]));
        assert.equal(byKey.get('scenario').status, 'only-creator');
        assert.equal(byKey.get('first_mes').status, 'conflict');
        assert.equal(byKey.get('first_mes').ownEditBy, 'greetings-cleanup');
        assert.equal(byKey.get('first_mes').defaultChoice, 'keep');
        assert.equal(byKey.get('description').status, 'only-yours');

        // 4. Apply taking only scenario (keeping cleaned first_mes & custom description)
        const applied = await call('apply-update', { avatar: 'mira.png', selectedFields: ['scenario'], updateOriginal: true });
        assert.equal(applied.ok, true);
        assert.equal(read().data.scenario, 'Stormy harbour at dawn.');
        assert.equal(read().data.description, 'My custom harbour keeper.');
        assert.equal(read().data.first_mes, 'She raises a lantern. Welcome.');

        // 5. Switch to Creator's original -> card becomes exact Chub v2
        const toOrig = await call('switch-version', { avatar: 'mira.png', target: 'original' });
        assert.equal(toOrig.ok, true);
        assert.equal(toOrig.active, 'original');
        assert.equal(read().data.description, 'Harbour keeper.');
        assert.equal(read().data.first_mes, '*She raises a brighter lantern.* "Welcome aboard!"');

        // 6. Switch back to Yours -> restores exact user description and cleaned first_mes
        const toYours = await call('switch-version', { avatar: 'mira.png', target: 'yours' });
        assert.equal(toYours.ok, true);
        assert.equal(toYours.active, 'yours');
        assert.equal(read().data.description, 'My custom harbour keeper.');
        assert.equal(read().data.first_mes, 'She raises a lantern. Welcome.');
        assert.equal(read().data.scenario, 'Stormy harbour at dawn.');

        // 7. Undo clears Batch 45 protection when undone
        const un = await page.get('note-user-edit')(HERE, {
            avatar: 'mira.png',
            source: 'greetings-cleanup',
            fields: ['first_mes'],
            undo: true,
        });
        assert.deepEqual(un.ownEdits, []);

        // 8. Undo snapshot restores card AND version state: the update is there again
        const undone = await call('undo-snapshot', { snapshotId: applied.snapshotId, force: true });
        assert.equal(undone.ok, true);
        assert.equal(read().data.scenario, 'Misty pier at dusk.');
        assert.equal(undone.card.check.hasUpdates, true);
        assert.ok(undone.card.diff.changedFields.some(f => f.key === 'scenario' && f.status === 'only-creator'));
    } finally {
        main.deactivate();
        server.close();
        if (prevMock === undefined) delete process.env.ST_CARD_TRACKER_MOCK_BASE;
        else process.env.ST_CARD_TRACKER_MOCK_BASE = prevMock;
        assert.ok(fs.existsSync(verDir));
        fs.rmSync(root, { recursive: true, force: true });
        delete process.env.ST_CARD_TRACKER_USER;
    }
});
