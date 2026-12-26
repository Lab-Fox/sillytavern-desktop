import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const png = require('../../addons/card-tracker/png.cjs');
const scanner = require('../../addons/card-tracker/scanner.cjs');
const diff = require('../../addons/card-tracker/diff.cjs');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c ^= buf[i];
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
}

function makeCardPng(cardObj, opts = {}) {
    const keyword = opts.keyword || 'chara';
    const chunkType = opts.chunkType || 'tEXt';
    const b64 = Buffer.from(JSON.stringify(cardObj), 'utf8').toString('base64');

    const chunks = [];
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(1, 0);
    ihdr.writeUInt32BE(1, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    chunks.push(makeChunk('IHDR', ihdr));

    if (chunkType === 'tEXt') {
        chunks.push(makeChunk('tEXt', Buffer.concat([Buffer.from(keyword + '\0', 'latin1'), Buffer.from(b64, 'latin1')])));
    } else if (chunkType === 'zTXt') {
        const z = zlib.deflateSync(Buffer.from(b64, 'latin1'));
        chunks.push(makeChunk('zTXt', Buffer.concat([Buffer.from(keyword + '\0', 'latin1'), Buffer.from([0]), z])));
    } else if (chunkType === 'iTXt') {
        const header = Buffer.from(`${keyword}\0\0\0\0\0`, 'latin1');
        chunks.push(makeChunk('iTXt', Buffer.concat([header, Buffer.from(b64, 'utf8')])));
    }

    if (opts.extraChunk) chunks.push(opts.extraChunk);
    chunks.push(makeChunk('IEND', Buffer.alloc(0)));
    return Buffer.concat([PNG_SIG, ...chunks]);
}

test('png.cjs reads tEXt (V2), zTXt, and iTXt (V3 preferred over V2)', () => {
    const v2 = {
        spec: 'chara_card_v2',
        data: {
            name: 'Aria',
            description: 'Knight of the north.',
            tags: ['fantasy', 'knight'],
            extensions: { chub: { full_path: 'maker/aria-123' } },
        },
    };
    const rText = png.readCardFromPngBuffer(makeCardPng(v2, { chunkType: 'tEXt', keyword: 'chara' }));
    assert.equal(rText.ok, true);
    assert.equal(rText.spec, 'v2');
    assert.equal(rText.chunk, 'chara');
    assert.equal(png.extractCardFields(rText.card).name, 'Aria');

    const rZtxt = png.readCardFromPngBuffer(makeCardPng(v2, { chunkType: 'zTXt', keyword: 'chara' }));
    assert.equal(rZtxt.ok, true);
    assert.equal(png.extractCardFields(rZtxt.card).description, 'Knight of the north.');

    const v3 = { spec: 'chara_card_v3', data: { name: 'Aria V3', description: 'Updated v3.' } };
    const v3B64 = Buffer.from(JSON.stringify(v3), 'utf8').toString('base64');
    const v3Chunk = makeChunk('iTXt', Buffer.concat([Buffer.from('ccv3\0\0\0\0\0', 'latin1'), Buffer.from(v3B64, 'utf8')]));
    const rBoth = png.readCardFromPngBuffer(makeCardPng(v2, { extraChunk: v3Chunk }));
    assert.equal(rBoth.ok, true);
    assert.equal(rBoth.spec, 'v3');
    assert.equal(rBoth.chunk, 'ccv3');
    assert.equal(png.extractCardFields(rBoth.card).name, 'Aria V3');
});

test('png.cjs rejects invalid PNGs and truncated chunks cleanly', () => {
    assert.equal(png.readCardFromPngBuffer(Buffer.from('not a png')).ok, false);
    const badLen = Buffer.alloc(20);
    PNG_SIG.copy(badLen, 0);
    badLen.writeUInt32BE(99999, 8);
    badLen.write('tEXt', 12, 'ascii');
    const res = png.readCardFromPngBuffer(badLen);
    assert.equal(res.ok, false);
    assert.match(res.error, /Truncated/i);
});

test('scanner.cjs parseChubPath handles valid paths/URLs and rejects invalid inputs', () => {
    assert.equal(scanner.parseChubPath('Alice/cool-bot-123'), 'Alice/cool-bot-123');
    assert.equal(scanner.parseChubPath('https://chub.ai/characters/Alice/cool-bot-123?tab=info#top'), 'Alice/cool-bot-123');
    assert.equal(scanner.parseChubPath('https://www.characterhub.org/characters/Bob/hero_2/'), 'Bob/hero_2');
    assert.equal(scanner.parseChubPath('../etc/passwd'), null);
    assert.equal(scanner.parseChubPath('Alice/a..b'), null);
    assert.equal(scanner.parseChubPath('https://evil.example/characters/Alice/bot'), null);
    assert.equal(scanner.parseChubPath('only-one-segment'), null);
});

test('scanner.cjs detectCardSource enforces priority order', () => {
    const fields = {
        creator_notes: 'Originally from https://characterhub.org/characters/notesAuthor/notes-bot',
        extensions: {
            source_url: 'https://chub.ai/characters/urlAuthor/url-bot',
            chub: { full_path: 'metaAuthor/meta-bot' },
        },
    };
    assert.equal(scanner.detectCardSource(fields, { 'a.png': { fullPath: 'manualAuthor/manual-bot' } }, 'a.png').via, 'manual');
    assert.equal(scanner.detectCardSource(fields, {}, 'a.png').fullPath, 'metaAuthor/meta-bot');
    assert.equal(scanner.detectCardSource({ ...fields, extensions: { source_url: fields.extensions.source_url } }, {}, 'a.png').fullPath, 'urlAuthor/url-bot');
    assert.equal(scanner.detectCardSource({ creator_notes: fields.creator_notes, extensions: {} }, {}, 'a.png').fullPath, 'notesAuthor/notes-bot');
    assert.equal(scanner.detectCardSource({ creator_notes: 'No link here', extensions: {} }, {}, 'a.png'), null);
});

test('scanner.cjs scanCharactersDir summarizes linked, unlinked, ignored, and corrupt PNGs', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-scan-'));
    try {
        fs.writeFileSync(path.join(dir, 'linked.png'), makeCardPng({
            spec: 'chara_card_v2',
            data: { name: 'Linked', extensions: { chub: { full_path: 'creator/linked' } } },
        }));
        fs.writeFileSync(path.join(dir, 'unlinked.png'), makeCardPng({
            spec: 'chara_card_v2',
            data: { name: 'Unlinked', extensions: {} },
        }));
        fs.writeFileSync(path.join(dir, 'ignored.png'), makeCardPng({
            spec: 'chara_card_v2',
            data: { name: 'Ignored', extensions: { chub: { full_path: 'creator/ignored' } } },
        }));
        fs.writeFileSync(path.join(dir, 'corrupt.png'), Buffer.from('broken'));
        fs.writeFileSync(path.join(dir, 'note.txt'), 'skip me');

        const how = { ignored: { 'ignored.png': true }, pinnedFields: { 'linked.png': ['first_mes'] } };
        const cache = new Map();
        const res = await scanner.scanCharactersDir(dir, how, cache);
        assert.deepEqual(res.summary, { total: 4, linked: 1, unlinked: 1, ignored: 1, errors: 1 });
        const linked = res.cards.find(c => c.avatar === 'linked.png');
        assert.equal(linked.source.fullPath, 'creator/linked');
        assert.deepEqual(linked.pinnedFields, ['first_mes']);
        assert.equal(res.cards.find(c => c.avatar === 'corrupt.png').parseError !== null, true);

        // Again: only a changed file is read, one that is gone is gone.
        const kept = cache.get('linked.png');
        fs.writeFileSync(path.join(dir, 'unlinked.png'), makeCardPng({ spec: 'chara_card_v2', data: { name: 'Now with a longer name', extensions: {} } }));
        fs.rmSync(path.join(dir, 'corrupt.png'));
        const again = await scanner.scanCharactersDir(dir, how, cache);
        assert.equal(cache.get('linked.png'), kept);
        assert.deepEqual(again.cards.map(c => c.name), ['Ignored', 'Linked', 'Now with a longer name']);
        assert.deepEqual(scanner.summarize(again.cards.map(c => scanner.dress(c, { ignored: {} }))), { total: 3, linked: 2, unlinked: 1, ignored: 0, errors: 0 });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('diff.cjs normalizeChubNode uses exact Chub -> Tavern V2 mapping', () => {
    const norm = diff.normalizeChubNode({
        node: {
            id: 42,
            fullPath: 'foxmaker/knight-42',
            lastActivityAt: '2026-12-01T00:00:00Z',
            starCount: 99,
            nTokens: 512,
            max_res_url: 'https://avatars.charhub.io/42.png',
            topics: ['Fantasy', 'Knight'],
            definition: {
                name: 'Sir Rowen',
                personality: 'Full character description text',
                tavern_personality: 'Stoic, loyal',
                scenario: 'Castle gate at dusk.',
                first_message: 'Halt, traveler.',
                example_dialogs: '<START>\n{{user}}: Hi',
                description: 'Author changelog note v2',
                system_prompt: 'Stay in medieval tone.',
                post_history_instructions: 'Keep replies vivid.',
                alternate_greetings: ['Welcome inside.'],
                embedded_lorebook: { name: 'Realm', entries: [{ keys: ['gate'], content: 'Old stone gate.' }] },
                extensions: { chub: { full_path: 'foxmaker/knight-42' } },
            },
        },
    });
    assert.equal(norm.ok, true);
    assert.equal(norm.fields.name, 'Sir Rowen');
    assert.equal(norm.fields.description, 'Full character description text');
    assert.equal(norm.fields.personality, 'Stoic, loyal');
    assert.equal(norm.fields.creator_notes, 'Author changelog note v2');
    assert.equal(norm.fields.first_mes, 'Halt, traveler.');
    assert.deepEqual(norm.fields.tags, ['Fantasy', 'Knight']);
    assert.equal(norm.fields.character_book.entries.length, 1);
    assert.equal(norm.remoteMeta.avatarUrl, 'https://avatars.charhub.io/42.png');
});

test('diff.cjs ignores CRLF-only diffs, honors pinnedFields, and builds merge/undo payloads', () => {
    const local = {
        name: 'Aria',
        description: 'Line 1\r\nLine 2  \r\n',
        first_mes: 'Hello old.',
        tags: ['fantasy', 'magic'],
        alternate_greetings: ['Alt 1'],
        character_book: { entries: [{ keys: ['a'], content: 'one' }] },
        creator_notes: 'v1',
    };
    const remote = {
        name: 'Aria',
        description: 'Line 1\nLine 2\n', // CRLF + trailing spaces only -> NO diff
        first_mes: 'Hello new!\nWelcome back.',
        tags: ['Magic', 'adventure'],
        alternate_greetings: ['Alt 1', 'Alt 2'],
        character_book: { entries: [{ keys: ['a'], content: 'one' }, { keys: ['b'], content: 'two' }] },
        creator_notes: 'v2',
    };

    const res = diff.diffCard(local, remote, { pinnedFields: ['first_mes'], avatarChanged: true });
    assert.equal(res.hasUpdates, true);
    assert.equal(res.unchangedFields.includes('description'), true);
    assert.equal(res.unchangedFields.includes('name'), true);
    assert.equal(res.stats.pinnedChangedCount, 1);

    const fm = res.changedFields.find(f => f.key === 'first_mes');
    assert.equal(fm.pinned, true);
    assert.equal(fm.defaultSelected, false);
    assert.equal(fm.added, 2);
    assert.equal(fm.removed, 1);

    const tags = res.changedFields.find(f => f.key === 'tags');
    assert.deepEqual(tags.addedTags, ['adventure']);
    assert.deepEqual(tags.removedTags, ['fantasy']);

    const av = res.changedFields.find(f => f.key === 'avatar');
    assert.equal(av.defaultSelected, false);

    const selected = ['creator_notes', 'tags', 'alternate_greetings', 'avatar'];
    const mergePayload = diff.buildMergePayload('Aria.png', remote, selected);
    assert.equal(mergePayload.avatar, 'Aria.png');
    assert.equal(mergePayload.data.creator_notes, 'v2');
    assert.deepEqual(mergePayload.tags, ['Magic', 'adventure']);
    assert.deepEqual(mergePayload.data.alternate_greetings, ['Alt 1', 'Alt 2']);
    assert.equal('avatar' in mergePayload.data, false);

    const undoPayload = diff.buildUndoPayload('Aria.png', local, selected);
    assert.equal(undoPayload.data.creator_notes, 'v1');
    assert.deepEqual(undoPayload.tags, ['fantasy', 'magic']);
    assert.deepEqual(undoPayload.data.alternate_greetings, ['Alt 1']);
});
