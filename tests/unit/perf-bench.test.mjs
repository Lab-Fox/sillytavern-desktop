// bench.mjs --compare a b: a plain table of two saved speed runs; and the
// --quick limits, which must fail when a change makes long chats slow again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { judge } from '../perf/common.mjs';

const SCRIPT = fileURLToPath(new URL('../perf/bench.mjs', import.meta.url));
function room() {
    const r = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'perfcmp-'));
    process.on('exit', () => fs.rmSync(r, { recursive: true, force: true }));
    fs.mkdirSync(path.join(r, 'perf'), { recursive: true });
    return r;
}
const run = (args, env) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });

const A = { name: 'base', startToReady: 15000, openChat: { ms: 940, longest: 630 }, showAll: { ms: 3365, longest: 2297 }, typingAll: { ms: 3889, p95: 632.5 }, scrollingAll: { ms: 1601 } };
const B = { name: 'smooth', startToReady: 14000, openChat: { ms: 900, longest: 500 }, showAll: { ms: 3600, longest: 120 }, typingAll: { ms: 500, p95: 55.6 }, scrollingAll: { ms: 900 } };

test('--compare a b prints a table with both values and the change', () => {
    const r = room();
    fs.writeFileSync(path.join(r, 'perf', 'base.json'), JSON.stringify(A));
    fs.writeFileSync(path.join(r, 'perf', 'smooth.json'), JSON.stringify(B));
    const out = run(['--compare', 'base', 'smooth'], { ST_PERF_RUNS: r });
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const lines = out.stdout.trim().split('\n');
    assert.match(lines[0], /metric/);
    assert.match(lines[0], /base/);
    assert.match(lines[0], /smooth/);
    const row = k => lines.find(l => l.startsWith(k));
    assert.ok(row('start to ready'), out.stdout);
    assert.match(row('start to ready'), /15000\s+14000\s+-7%/);
    assert.match(row('show all: longest block'), /2297\s+120\s+-95%/);
    assert.match(row('typing, all shown (p95)'), /632\.5\s+55\.6\s+-91%/);
    assert.match(row('scrolling, all shown'), /1601\s+900\s+-44%/);
});

test('--compare with a missing result says which one is missing', () => {
    const r = room();
    fs.writeFileSync(path.join(r, 'perf', 'base.json'), JSON.stringify(A));
    const out = run(['--compare', 'base', 'nope'], { ST_PERF_RUNS: r });
    assert.equal(out.status, 1);
    assert.match(out.stdout + out.stderr, /nope/);
});

test('the --quick limits pass the smooth run and fail the slow one', () => {
    const smooth = { typingAll: { ms: 491, p95: 55.6 }, scrollingAll: { ms: 926 }, showAll: { ms: 3600, longest: 60 } };
    const slow = { typingAll: { ms: 3889, p95: 632.5 }, scrollingAll: { ms: 5985 }, showAll: { ms: 4751, longest: 2624 } };
    assert.deepEqual(judge(smooth).map(c => c.ok), [true, true, true]);
    for (const c of judge(slow)) assert.equal(c.ok, false, c.name);
    // one slow row is enough to fail
    assert.deepEqual(judge({ ...smooth, showAll: { ms: 4000, longest: 2500 } }).map(c => c.ok), [true, true, false]);
});
