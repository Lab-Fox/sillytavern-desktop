// Folder rules: protected Windows folders, the system drive, the best drive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protectedFolder, onSystemDrive, pickDrive } from '../../folders.js';

const ENV = {
    SystemDrive: 'C:', SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files',
    'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramW6432: 'C:\\Program Files', ProgramData: 'C:\\ProgramData',
};

test('protected folders, any case, slashes or trailing slash', () => {
    for (const p of ['C:\\Windows', 'c:/windows/system32', 'C:\\Program Files\\', 'C:\\PROGRAM FILES (X86)\\Thing', 'C:\\ProgramData\\x']) {
        assert.equal(protectedFolder(p, ENV), true, p);
    }
});

test('normal folders are not protected, even on C:', () => {
    for (const p of ['C:\\Games\\SillyTavern', 'D:\\Program Files', 'C:\\Program Files Extra', 'C:\\Users\\someone\\SillyTavern', 'E:\\']) {
        assert.equal(protectedFolder(p, ENV), false, p);
    }
});

test('system drive', () => {
    assert.equal(onSystemDrive('C:\\Games', ENV), true);
    assert.equal(onSystemDrive('c:/x', ENV), true);
    assert.equal(onSystemDrive('D:\\Games', ENV), false);
    assert.equal(onSystemDrive('\\\\server\\share\\x', ENV), false);
});

const GB = 1024 ** 3;
test('best drive: fixed, not the system drive, most free space', () => {
    const list = [
        { root: 'C:\\', type: 'fixed', free: 500 * GB },
        { root: 'D:\\', type: 'fixed', free: 100 * GB },
        { root: 'E:\\', type: 'fixed', free: 300 * GB },
        { root: 'F:\\', type: 'removable', free: 900 * GB },
        { root: 'Z:\\', type: 'network', free: 900 * GB },
    ];
    assert.equal(pickDrive(list, ENV), 'E:\\');
});

test('best drive: only the system drive, or others nearly full', () => {
    assert.equal(pickDrive([{ root: 'C:\\', type: 'fixed', free: 50 * GB }], ENV), 'C:\\');
    assert.equal(pickDrive([{ root: 'C:\\', type: 'fixed', free: 50 * GB }, { root: 'D:\\', type: 'fixed', free: 1 * GB }], ENV), 'C:\\');
    assert.equal(pickDrive([], ENV), 'C:\\');
});

// ---- putting an updated add-on in place (folders.js swapKeeping, recoverKept) ----
import fs from 'fs';
import os from 'os';
import path from 'path';
import { swapKeeping, recoverKept } from '../../folders.js';
const KEEP = ['data.json', 'user'];
const put = (d, files) => { for (const [k, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, k)), { recursive: true }); fs.writeFileSync(path.join(d, k), v); } };
const get = (d, k) => { try { return fs.readFileSync(path.join(d, k), 'utf8'); } catch { return null; } };
function room() { const r = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'sw-')); process.on('exit', () => fs.rmSync(r, { recursive: true, force: true })); return r; }

test('an update keeps what the add-on saved, by moving it', () => {
    const r = room(), dest = path.join(r, 'copilot'), tmp = path.join(r, '.get-copilot');
    put(dest, { 'manifest.json': 'old', 'gone.js': 'x', 'data.json': '{"a":1}', 'user/sessions/s.json': 'talk' });
    put(tmp, { 'manifest.json': 'new', 'user/readme.txt': 'from the zip' });
    const was = fs.statSync(path.join(dest, 'user', 'sessions', 's.json')).ino;
    swapKeeping(tmp, dest, KEEP);
    assert.deepEqual([get(dest, 'manifest.json'), get(dest, 'gone.js'), get(dest, 'data.json'), get(dest, 'user/sessions/s.json')], ['new', null, '{"a":1}', 'talk']);
    assert.equal(fs.statSync(path.join(dest, 'user', 'sessions', 's.json')).ino, was, 'moved, not copied');
    assert.equal(fs.existsSync(`${dest}.old`), false);
});

test('an update that was cut off: what was saved comes back', () => {
    const r = room(), dest = path.join(r, 'copilot');
    // the new one in place, the user's folder still in .old
    put(dest, { 'manifest.json': 'new' });
    put(`${dest}.old`, { 'manifest.json': 'old', 'user/a.json': '1', 'data.json': '2' });
    // the new one never got there
    put(path.join(r, 'other.old'), { 'manifest.json': 'old', 'user/b.json': '3' });
    // a newer one is there already: the old one waits, nothing is thrown away
    put(path.join(r, 'third'), { 'manifest.json': 'new', 'user/c.json': 'new' });
    put(path.join(r, 'third.old'), { 'user/c.json': 'old' });
    recoverKept(r, KEEP);
    assert.deepEqual([get(dest, 'user/a.json'), get(dest, 'data.json'), get(dest, 'manifest.json')], ['1', '2', 'new']);
    assert.deepEqual([get(path.join(r, 'other'), 'manifest.json'), get(path.join(r, 'other'), 'user/b.json')], ['old', '3']);
    assert.equal(get(path.join(r, 'third'), 'user/c.json'), 'new');
    assert.equal(get(path.join(r, 'third.old'), 'user/c.json'), 'old');
    assert.equal(fs.existsSync(`${dest}.old`), false);
    recoverKept(r, KEEP); // again: nothing happens
});
