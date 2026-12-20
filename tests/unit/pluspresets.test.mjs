// SillyTavern+ preset library (Batch 14.1/14.3): kept in app data by
// SillyTavern folder and kind, follows renames and deletes, keeps vanished
// presets 30 days, and sorts by the names alone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as plus from '../../pluspresets.js';

const DAY = 24 * 60 * 60 * 1000;
const made = [];
const tmp = () => {
    const d = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'plus-'));
    made.push(d);
    return d;
};
let dataDir, now, log;

beforeEach(() => {
    dataDir = tmp();
    now = 1_760_000_000_000;
    log = [];
    plus.init({ userData: dataDir, now: () => now, logLine: m => log.push(m) });
});

afterEach(() => {
    for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const ST1 = 'Q:\\SillyTavern\\Main';
const ST2 = 'Q:\\SillyTavern\\Other';

test('kept under app data plus/presets.json, never in SillyTavern', () => {
    plus.meta(ST1, 'openai', 'My Preset', { star: true });
    assert.equal(plus.filePath(), path.join(dataDir, 'plus', 'presets.json'));
    assert.equal(fs.existsSync(plus.filePath()), true);
    assert.equal(fs.existsSync(path.join(dataDir, 'plus', 'presets.json.tmp')), false);
    const raw = JSON.parse(fs.readFileSync(plus.filePath(), 'utf8'));
    assert.equal(raw.libraries[plus.folderKey(ST1)].kinds.openai.presets['My Preset'].star, true);
    assert.equal(fs.existsSync(path.join(dataDir, 'presets.json')), false);
});

test('separate SillyTavern folders and kinds; same name in two kinds is two presets', () => {
    plus.meta(ST1, 'openai', 'Same', { star: true });
    plus.meta(ST1, 'instruct', 'Same', { note: 'other kind' });
    plus.meta(ST2, 'openai', 'Same', { note: 'other folder' });
    const a = plus.load(ST1), b = plus.load(ST2);
    assert.equal(a.kinds.openai.presets.Same.star, true);
    assert.equal(a.kinds.openai.presets.Same.note, '');
    assert.equal(a.kinds.instruct.presets.Same.note, 'other kind');
    assert.equal(a.kinds.instruct.presets.Same.star, false);
    assert.equal(b.kinds.openai.presets.Same.note, 'other folder');
    assert.equal(b.kinds.instruct, undefined);
    // Windows path case/slashes are the same folder.
    assert.equal(plus.folderKey(ST1), plus.folderKey(ST1.toLowerCase().replace(/\\/g, '/')));
});

test('folders: name, colour, one level inside another; deleting keeps presets', () => {
    const parent = plus.addFolder(ST1, 'openai', { name: 'Anime' });
    assert.ok(parent.id);
    assert.match(parent.lib.kinds.openai.folders[0].color, /^#[0-9a-f]{6}$/i);
    const child = plus.addFolder(ST1, 'openai', { name: 'Fantasy', parent: parent.id });
    assert.ok(child.id);
    assert.equal(child.lib.kinds.openai.folders.find(f => f.id === child.id).parent, parent.id);
    // No two levels inside another, no loop.
    assert.equal(plus.addFolder(ST1, 'openai', { name: 'Deep', parent: child.id }).error, 'folders can be one level inside another');
    assert.equal(plus.updateFolder(ST1, 'openai', parent.id, { parent: child.id }).error, 'folders can be one level inside another');
    assert.equal(plus.updateFolder(ST1, 'openai', parent.id, { parent: parent.id }).error, 'a folder cannot be inside itself');
    assert.equal(plus.addFolder(ST1, 'openai', { name: 'anime' }).error, 'a folder with that name exists');
    assert.equal(plus.addFolder(ST1, 'openai', { name: 'Fantasy', parent: parent.id }).error, 'a folder with that name exists');
    assert.equal(plus.addFolder(ST1, 'nope', { name: 'X' }).error, 'unknown preset kind');
    plus.move(ST1, 'openai', ['A', 'B', 'C'], child.id);
    let lib = plus.load(ST1);
    assert.equal(lib.kinds.openai.presets.A.folder, child.id);
    assert.equal(lib.kinds.openai.presets.C.folder, child.id);
    // Delete the parent: child becomes top level, presets in child keep it; presets in parent are unfiled.
    plus.move(ST1, 'openai', ['D'], parent.id);
    lib = plus.deleteFolder(ST1, 'openai', parent.id).lib;
    assert.equal(lib.kinds.openai.folders.find(f => f.id === child.id).parent, null);
    assert.equal(lib.kinds.openai.presets.A.folder, child.id);
    assert.equal(lib.kinds.openai.presets.D.folder, null);
    assert.equal(plus.meta(ST1, 'openai', 'E', { folder: 'gone' }).error, 'folder not found');
    lib = plus.load(ST1);
    assert.equal(lib.kinds.openai.presets.E, undefined); // a failed folder move does not leave an entry
    assert.equal(plus.addFolder(ST1, 'openai', { name: '  ' }).error, 'name missing');
});

test('star, note, last used, how often: nothing kept for an empty entry', () => {
    let r = plus.meta(ST1, 'openai', 'P', { star: true });
    assert.equal(r.lib.kinds.openai.presets.P.star, true);
    r = plus.meta(ST1, 'openai', 'P', { star: false });
    assert.equal(r.lib.kinds.openai.presets.P, undefined);
    r = plus.used(ST1, 'openai', 'P', now);
    assert.equal(r.lib.kinds.openai.presets.P.lastUsed, now);
    assert.equal(r.lib.kinds.openai.presets.P.count, 1);
    now += 5000;
    r = plus.used(ST1, 'openai', 'P', now);
    assert.equal(r.lib.kinds.openai.presets.P.lastUsed, now);
    assert.equal(r.lib.kinds.openai.presets.P.count, 2);
    r = plus.meta(ST1, 'openai', 'P', { note: '  keeps spaces  ' });
    assert.equal(r.lib.kinds.openai.presets.P.note, '  keeps spaces  ');
    assert.equal(r.lib.kinds.openai.presets.P.count, 2);
    // Stored to disk and read back in a new start.
    const again = tmp();
    fs.cpSync(dataDir, again, { recursive: true });
    plus.init({ userData: again, now: () => now, logLine: m => log.push(m) });
    const lib = plus.load(ST1);
    assert.equal(lib.kinds.openai.presets.P.note, '  keeps spaces  ');
    assert.equal(lib.kinds.openai.presets.P.count, 2);
    assert.equal(lib.kinds.openai.presets.P.lastUsed, now);
});

test('follows renames and deletes; a vanished preset keeps its place for 30 days', () => {
    const f = plus.addFolder(ST1, 'context', { name: 'Worlds' });
    plus.meta(ST1, 'context', 'Old', { folder: f.id, star: true, note: 'mine' });
    plus.applySort(ST1, 'context', ['Old', 'Other']);
    let r = plus.rename(ST1, 'context', 'Old', 'New');
    assert.equal(r.lib.kinds.context.presets.Old, undefined);
    assert.equal(r.lib.kinds.context.presets.New.folder, f.id);
    assert.equal(r.lib.kinds.context.presets.New.star, true);
    assert.equal(r.lib.kinds.context.presets.New.note, 'mine');
    assert.deepEqual(r.lib.kinds.context.order, ['New', 'Other']);
    // Renaming an unknown name changes nothing.
    r = plus.rename(ST1, 'context', 'Nobody', 'StillNobody');
    assert.equal(r.lib.kinds.context.presets.StillNobody, undefined);

    // Deleted in SillyTavern: place kept, marked missing.
    r = plus.deleted(ST1, 'context', 'New', now);
    assert.equal(r.lib.kinds.context.presets.New.missingSince, now);
    assert.equal(plus.sync(ST1, 'context', ['Other']).kinds.context.presets.New.missingSince, now);
    // 29 days later: still there.
    now += 29 * DAY;
    assert.equal(plus.load(ST1).kinds.context.presets.New.star, true);
    assert.equal(plus.load(ST1).kinds.context.presets.New.folder, f.id);
    // It comes back under the same name: its place is still there and no longer missing.
    r = plus.sync(ST1, 'context', ['Other', 'New']);
    assert.equal(r.kinds.context.presets.New.missingSince, 0);
    assert.equal(r.kinds.context.presets.New.star, true);
    assert.deepEqual(r.kinds.context.order, ['New', 'Other']);
    // Gone again, and 31 days pass: pruned from presets and from orders.
    plus.deleted(ST1, 'context', 'New', now);
    now += 31 * DAY;
    r = plus.load(ST1);
    assert.equal(r.kinds.context.presets.New, undefined);
    assert.deepEqual(r.kinds.context.order, ['Other']);
    assert.equal(plus.load(ST1).kinds.context.presets.New, undefined);
    // A preset that never had anything kept is not tracked as vanished.
    r = plus.sync(ST1, 'openai', []);
    assert.deepEqual(r.kinds.openai.presets, {});
});

test('reads a damaged or odd store safely and keeps working', () => {
    fs.mkdirSync(path.join(dataDir, 'plus'), { recursive: true });
    fs.writeFileSync(plus.filePath(), '{"libraries":{"k":{"kinds":{"openai":{"folders":[{"id":"!!","name":"x"},{"id":"f1","name":"Good","color":"red","parent":"f1"},{"id":"f2","name":"Kid","parent":"f1"}],"presets":{"P":{"folder":"missing","star":true},"__proto__":{"star":true},"Q":{"note":123}}}}}}}');
    plus.init({ userData: dataDir, now: () => now, logLine: m => log.push(m) });
    const lib = plus.load('k');
    assert.deepEqual(lib.kinds.openai.folders.map(f => f.id), ['f1', 'f2']);
    assert.equal(lib.kinds.openai.folders[1].parent, 'f1');
    assert.equal(lib.kinds.openai.presets.P.folder, null);
    assert.equal(lib.kinds.openai.presets.P.star, true);
    assert.equal(Object.hasOwn(lib.kinds.openai.presets, '__proto__'), false);
    assert.equal(lib.kinds.openai.presets.Q, undefined);
    fs.writeFileSync(plus.filePath(), 'not json');
    plus.init({ userData: dataDir, now: () => now, logLine: m => log.push(m) });
    assert.match(log.join('\n'), /preset library could not be read/);
    assert.deepEqual(plus.load(ST1).kinds, {});
});

test('odd names: emoji, quotes, very long, and names that look like versions', () => {
    const names = ['🎭 Roleplay — "Best" (v2)', "O'Brien's <b>bold</b>", 'L'.repeat(400), 'a\\b/c:d*e?f"g<h>i|j'];
    for (const name of names) {
        const r = plus.meta(ST1, 'openai', name, { star: true });
        assert.equal(r.error, undefined, name.slice(0, 30));
        assert.equal(r.lib.kinds.openai.presets[name].star, true);
    }
    const lib = plus.load(ST1);
    for (const name of names) assert.equal(lib.kinds.openai.presets[name].star, true);
    assert.equal(plus.rename(ST1, 'openai', names[0], 'Renamed 🎉').lib.kinds.openai.presets['Renamed 🎉'].star, true);
});

test('parse names into maker/family and version or date', () => {
    assert.deepEqual(plus.parsePresetName('Writer v1.10').version, [1, 10]);
    assert.equal(plus.parsePresetName('Writer v1.10').family, plus.parsePresetName('Writer v1.2').family);
    assert.equal(plus.parsePresetName('Writer V2').family, plus.parsePresetName('writer v1').family);
    assert.deepEqual(plus.parsePresetName('DeepSeek 2024-06-01').version, [2024, 6, 1]);
    assert.equal(plus.parsePresetName('DeepSeek 2024-06-01').family, plus.parsePresetName('DeepSeek 2025-01-20').family);
    assert.equal(plus.parsePresetName('GPT-4').family, plus.parsePresetName('GPT-4o').family);
    assert.equal(plus.parsePresetName('Mistral - Creative').family, 'mistral');
    assert.equal(plus.parsePresetName('Mistral - Precise').family, 'mistral');
    assert.equal(plus.parsePresetName('Claude 3.5 Sonnet').family, plus.parsePresetName('Claude 3 Opus').family);
});

test('sort for me: families together, versions newest first, preview changes nothing, undo puts it back', () => {
    const names = ['Claude 3 Opus', 'Writer v1.2', 'Alpha', 'Writer v1.10', 'DeepSeek 2024-06-01', 'Claude 3.5 Sonnet', 'Writer v1.9', 'DeepSeek 2025-01-20', 'Beta'];
    const sorted = plus.suggestSort(names);
    assert.equal(sorted.length, names.length);
    assert.deepEqual([...sorted].sort(), [...names].sort());
    // Previews only: the store is untouched.
    assert.equal(plus.load(ST1).kinds.openai, undefined);
    // Families in alphabetical order; Writer versions newest first.
    assert.equal(sorted.indexOf('Alpha') < sorted.indexOf('Beta'), true);
    assert.equal(sorted.indexOf('Beta') < sorted.indexOf('Claude 3.5 Sonnet'), true);
    assert.equal(sorted.indexOf('Claude 3.5 Sonnet') < sorted.indexOf('Claude 3 Opus'), true);
    assert.equal(sorted.indexOf('Claude 3 Opus') < sorted.indexOf('DeepSeek 2025-01-20'), true);
    assert.equal(sorted.indexOf('DeepSeek 2025-01-20') < sorted.indexOf('DeepSeek 2024-06-01'), true);
    assert.equal(sorted.indexOf('DeepSeek 2024-06-01') < sorted.indexOf('Writer v1.10'), true);
    assert.equal(sorted.indexOf('Writer v1.10') < sorted.indexOf('Writer v1.9'), true);
    assert.equal(sorted.indexOf('Writer v1.9') < sorted.indexOf('Writer v1.2'), true);
    // Stable with equal names.
    assert.deepEqual(plus.suggestSort(['B', 'A', 'B']), ['A', 'B', 'B']);

    // Apply, then undo: SillyTavern's own order (or none) comes back.
    plus.applySort(ST1, 'openai', ['Beta', 'Alpha']);
    let lib = plus.applySort(ST1, 'openai', sorted).lib;
    assert.deepEqual(lib.kinds.openai.order, sorted);
    assert.deepEqual(lib.kinds.openai.orderUndo.order, ['Beta', 'Alpha']);
    lib = plus.undoSort(ST1, 'openai').lib;
    assert.deepEqual(lib.kinds.openai.order, ['Beta', 'Alpha']);
    assert.equal(lib.kinds.openai.orderUndo, null);
    // Undo with no saved order: back to SillyTavern's own order.
    plus.applySort(ST1, 'instruct', plus.suggestSort(['B', 'A']));
    assert.deepEqual(plus.load(ST1).kinds.instruct.orderUndo.order, null);
    lib = plus.undoSort(ST1, 'instruct').lib;
    assert.equal(lib.kinds.instruct.order, null);
    // Undo with nothing to undo does nothing.
    lib = plus.undoSort(ST1, 'openai').lib;
    assert.deepEqual(lib.kinds.openai.order, ['Beta', 'Alpha']);
    // The sorted order survives a restart and new presets go after it.
    plus.applySort(ST1, 'openai', sorted);
    plus.init({ userData: dataDir, now: () => now, logLine: m => log.push(m) });
    const lib2 = plus.load(ST1);
    assert.deepEqual(lib2.kinds.openai.order, sorted);
    assert.deepEqual(plus.orderedNames(lib2.kinds.openai.order, [...names, 'Newest']).slice(-1), ['Newest']);
    assert.deepEqual(plus.orderedNames(null, ['b', 'a']), ['b', 'a']);
});
