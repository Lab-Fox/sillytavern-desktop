// Speed-test chats (tests/perf/make-chat.mjs): the same seed makes the same
// chat, lengths follow --min/--max, roleplay marks are there, and it never
// writes into a real SillyTavern install.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { chat } from '../perf/make-chat.mjs';

const SCRIPT = fileURLToPath(new URL('../perf/make-chat.mjs', import.meta.url));
const room = () => {
    const r = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'perfchat-'));
    process.on('exit', () => fs.rmSync(r, { recursive: true, force: true }));
    return r;
};

test('the same seed makes the same chat, another seed another chat', () => {
    const a = chat({ messages: 30, min: 300, max: 1000, seed: 7 });
    assert.equal(a, chat({ messages: 30, min: 300, max: 1000, seed: 7 }));
    assert.notEqual(a, chat({ messages: 30, min: 300, max: 1000, seed: 8 }));
});

test('messages have the asked length, alternate character and user, with roleplay marks', () => {
    const lines = chat({ messages: 20, min: 300, max: 400, user: 'U', char: 'C', seed: 3, swipes: 2 }).split('\n').map(l => JSON.parse(l));
    assert.equal(lines.length, 21);
    assert.equal(lines[0].user_name, 'unused');
    const msgs = lines.slice(1);
    for (const [i, m] of msgs.entries()) {
        assert.equal(m.is_user, i % 2 === 1, `message ${i}`);
        assert.equal(m.name, m.is_user ? 'U' : 'C');
        // wrote at least --min tokens (4.2 characters each), at most one paragraph over --max
        assert.ok(m.mes.length >= 300 * 4.2 - 1 && m.mes.length <= 400 * 4.2 + 700, `message ${i}: ${m.mes.length} chars`);
        if (!m.is_user) {
            assert.equal(m.swipes.length, 3);
            assert.equal(m.swipes[0], m.mes);
            assert.equal(m.swipe_id, 0);
            assert.equal(m.swipe_info.length, 3);
        }
    }
    const all = msgs.map(m => m.mes).join('\n');
    assert.match(all, /\*[^*\n]+\*/);   // *actions*
    assert.match(all, /"[^"\n]+"/);     // "speech"
});

test('the command line writes the chat file and reports its size', () => {
    const out = path.join(room(), 'bench.jsonl');
    const r = spawnSync(process.execPath, [SCRIPT, '--out', out, '--messages', '12', '--min', '300', '--max', '1000', '--seed', '5', '--user', 'U', '--char', 'C'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /MB/);
    const lines = fs.readFileSync(out, 'utf8').split('\n');
    assert.equal(lines.length, 13);
    assert.equal(JSON.parse(lines[1]).name, 'C');
    assert.equal(JSON.parse(lines[2]).name, 'U');
});

test('refuses to write into a real SillyTavern install', () => {
    for (const out of [
        'X:\\SillyTavern-Launcher\\SillyTavern\\data\\default-user\\chats\\Guard\\bench.jsonl',
        'X:/SillyTavern-Launcher/SillyTavern/data/default-user/chats/Guard/bench.jsonl',
    ]) {
        const r = spawnSync(process.execPath, [SCRIPT, '--out', out], { encoding: 'utf8' });
        assert.equal(r.status, 1, out);
        assert.match(r.stdout, /real SillyTavern/i);
    }
    // Any other install folder is refused too: a config.yaml above the file.
    const install = room();
    fs.writeFileSync(path.join(install, 'config.yaml'), 'port: 8000\n');
    const r = spawnSync(process.execPath, [SCRIPT, '--out', path.join(install, 'data', 'bench.jsonl')], { encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /real SillyTavern/i);
    // And writing inside a chats folder.
    const chats = room();
    fs.mkdirSync(path.join(chats, 'chats'));
    const r2 = spawnSync(process.execPath, [SCRIPT, '--out', path.join(chats, 'chats', 'bench.jsonl')], { encoding: 'utf8' });
    assert.equal(r2.status, 1, r2.stdout);
    assert.match(r2.stdout, /real SillyTavern/i);
});
