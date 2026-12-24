// Deleted chats, kept by the app for 30 days (deletedchats.js, Batch 27).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as bin from '../../deletedchats.js';

const TMP = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'deleted-'));
const ST = path.join(TMP, 'st'), CH = path.join(ST, 'data', 'default-user', 'chats', 'Ilse'), GR = path.join(ST, 'data', 'default-user', 'group chats');
for (const d of [CH, GR]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(ST, 'server.js'), ''); fs.writeFileSync(path.join(ST, 'package.json'), '{"name":"sillytavern"}');
const write = (dir, n, t = `{"chat_metadata":{}}\n{"mes":"${n} ünd 猫"}`) => { const f = path.join(dir, `${n}.jsonl`); fs.writeFileSync(f, t); fs.utimesSync(f, new Date('2026-01-02T03:04:05Z'), new Date('2026-01-02T03:04:05Z')); return f; };
let now = Date.now(); bin.init({ userData: path.join(TMP, 'app'), clock: () => now });
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('kept, deleted, listed, put back: the same bytes and the same time', async () => {
    const f = write(CH, 'Storm'), was = fs.readFileSync(f), k = await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Storm.jsonl', person: 'char:Ilse.png', file: 'Storm', label: 'Storm' });
    assert.ok(k.id); assert.deepEqual(bin.list({ folder: ST, person: 'char:Ilse.png' }).items, [], 'still there: not deleted');
    fs.rmSync(f); await bin.done({ id: k.id }); const l = bin.list({ folder: ST, person: 'char:Ilse.png' }).items;
    assert.equal(l.length, 1); assert.deepEqual([l[0].id, l[0].file, l[0].label], [k.id, 'Storm', 'Storm']); assert.ok(!('folder' in l[0]) && !JSON.stringify(l).includes(TMP.slice(-8)), 'no paths for the page');
    assert.deepEqual(bin.list({ folder: ST, person: 'char:Other.png' }).items, []);
    assert.deepEqual(await bin.back({ folder: ST, id: k.id }), { ok: true, file: 'Storm' }); assert.ok(fs.readFileSync(f).equals(was)); assert.equal(fs.statSync(f).mtime.toISOString(), '2026-01-02T03:04:05.000Z'); assert.deepEqual(bin.list({ folder: ST, person: 'char:Ilse.png' }).items, []);
});
test('it never writes over a chat that has the name now', async () => {
    const f = write(CH, 'Twice'), k = await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Twice.jsonl', person: 'char:Ilse.png', file: 'Twice', label: '' }); fs.rmSync(f); await bin.done({ id: k.id }); write(CH, 'Twice', 'another');
    const r = await bin.back({ folder: ST, id: k.id }); assert.ok(r.error); assert.equal(fs.readFileSync(f, 'utf8'), 'another');
});
test('of one chat deleted twice only the last copy stands in the list', async () => {
    const f = write(CH, 'Again', 'first'), a = await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Again.jsonl', person: 'char:Ilse.png', file: 'Again' }); fs.rmSync(f); await bin.done({ id: a.id }); await bin.back({ folder: ST, id: a.id }); fs.writeFileSync(f, 'second');
    const b = await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Again.jsonl', person: 'char:Ilse.png', file: 'Again' }); fs.rmSync(f); await bin.done({ id: b.id });
    const l = bin.list({ folder: ST, person: 'char:Ilse.png' }).items.filter(x => x.file === 'Again'); assert.deepEqual(l.map(x => x.id), [b.id]); await bin.back({ folder: ST, id: b.id }); assert.equal(fs.readFileSync(f, 'utf8'), 'second');
});
test('chats of a group, and what is refused', async () => {
    const f = write(GR, '2026-1-1'), k = await bin.keep({ folder: ST, chatRel: 'group chats/2026-1-1.jsonl', person: 'group:7', file: '2026-1-1' }); assert.ok(k.id); fs.rmSync(f); await bin.done({ id: k.id }); assert.equal(bin.list({ folder: ST, person: 'group:7' }).items.length, 1);
    for (const chatRel of ['../server.js', 'chats/../../secrets.json', 'chats/Ilse/none.jsonl', '', 5]) assert.ok((await bin.keep({ folder: ST, chatRel, person: 'x', file: 'x' })).error, String(chatRel));
    assert.ok((await bin.keep({ folder: '', chatRel: 'chats/Ilse/Storm.jsonl' })).error); assert.ok((await bin.back({ folder: ST, id: '../x' })).error); assert.ok((await bin.back({ folder: path.join(TMP, 'elsewhere'), id: k.id })).error, 'only for the folder it came from');
});
test('SillyTavern refused to delete it: nothing is "deleted"', async () => {
    write(CH, 'Stays'); const x = await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Stays.jsonl', person: 'char:Ilse.png', file: 'Stays' }); assert.deepEqual(await bin.done({ id: x.id }), { ok: true, gone: false }); fs.rmSync(path.join(CH, 'Stays.jsonl')); assert.deepEqual((await bin.done({ id: x.id })).gone, true); await bin.back({ folder: ST, id: x.id });
});
test('a character with another file name: its deleted chats come back into the new folder', async () => {
    const f = write(CH, 'Moved'), was = fs.readFileSync(f), x = await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Moved.jsonl', person: 'char:Ilse.png', file: 'Moved' }); fs.rmSync(f); await bin.done({ id: x.id });
    assert.ok((await bin.renamed({ folder: ST, from: 'Ilse.png', to: 'Ilse the Bold.png' })).count >= 1); assert.deepEqual(bin.list({ folder: ST, person: 'char:Ilse.png' }).items, []); const l = bin.list({ folder: ST, person: 'char:Ilse the Bold.png' }).items.find(i => i.file === 'Moved'); assert.ok(l);
    assert.ok((await bin.back({ folder: ST, id: l.id })).ok); assert.ok(fs.readFileSync(path.join(CH, '..', 'Ilse the Bold', 'Moved.jsonl')).equals(was)); assert.ok((await bin.renamed({ folder: ST, from: 'x', to: '../../evil.png' })).error); await bin.renamed({ folder: ST, from: 'Ilse the Bold.png', to: 'Ilse.png' });
});
test('SillyTavern keeps its data elsewhere: no copy (it would be of an old file)', async () => {
    write(CH, 'Else'); fs.writeFileSync(path.join(ST, 'config.yaml'), 'port: 8000\ndataRoot: D:/other/data\n'); assert.ok((await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Else.jsonl', person: 'char:Ilse.png', file: 'Else' })).error);
    for (const same of ['./data', '"data"', "'./data/' # here", path.join(ST, 'data')]) { fs.writeFileSync(path.join(ST, 'config.yaml'), `dataRoot: ${same}\n`); assert.ok((await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Else.jsonl', person: 'char:Ilse.png', file: 'Else' })).id, same); }
    fs.rmSync(path.join(ST, 'config.yaml'));
});
test('after 30 days a copy is gone', async () => {
    const f = write(CH, 'Old'), k = await bin.keep({ folder: ST, chatRel: 'chats/Ilse/Old.jsonl', person: 'char:Ilse.png', file: 'Old' }); fs.rmSync(f); await bin.done({ id: k.id });
    now += 31 * 864e5; assert.deepEqual(bin.list({ folder: ST, person: 'char:Ilse.png' }).items, []); assert.ok((await bin.back({ folder: ST, id: k.id })).error);
});
