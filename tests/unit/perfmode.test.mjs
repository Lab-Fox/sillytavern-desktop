// perfmode.js (Batch 13.1): the Performance modes Off / Auto / High / Custom
// and the values each one gives SillyTavern, tested on made-up PCs from a
// 4 GB laptop to a 64 GB desktop (no PowerShell, no real hardware needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as perf from '../../perfmode.js';

const GPU3070 = { name: 'NVIDIA GeForce RTX 3070', vramGB: 8, integrated: false, vendor: 'nvidia' };
const LAPTOP4 = {
    cores: 4, threads: 4, ramGB: 4, freeGB: 2, libraryMB: 50,
    gpu: { name: 'Intel UHD Graphics 620', vramGB: 0, integrated: true, vendor: 'intel' },
};
const OFFICE8 = { cores: 4, threads: 8, ramGB: 8, freeGB: 4, libraryMB: 400, gpu: null };
const GAMING32 = { cores: 8, threads: 16, ramGB: 32, freeGB: 12, libraryMB: 1400, gpu: GPU3070 };
const DESKTOP64 = { cores: 16, threads: 32, ramGB: 64, freeGB: 30, libraryMB: 3000, gpu: GPU3070 };

test('Off is SillyTavern as it is: nothing extra, 100 MB cache, no heap flag', () => {
    for (const pc of [LAPTOP4, OFFICE8, GAMING32, DESKTOP64]) {
        const p = perf.resolve({ mode: 'off' }, pc, { autoStart: true });
        assert.equal(p.mode, 'off');
        assert.equal(p.smooth, false);
        assert.equal(p.nozip, false);
        assert.equal(p.keepReady, false);
        assert.equal(p.memoryCacheMB, 100);
        assert.equal(p.priority, 'normal');
        assert.equal(p.priorityValue, 0);
        assert.equal(p.cores, pc.threads, 'off keeps every processor');
        assert.equal(p.maxOldSpaceMB, null);
        assert.equal(p.gpu, true);
        assert.deepEqual(perf.serverArgs(p), []);
        assert.deepEqual(perf.serverEnv(p), { SILLYTAVERN_PERFORMANCE_MEMORYCACHECAPACITY: '100mb' });
        assert.deepEqual(perf.appSwitches(p), []);
    }
});

test('Auto: smooth + no zip on every PC, priority normal, all cores, GPU on', () => {
    for (const pc of [LAPTOP4, OFFICE8, GAMING32, DESKTOP64]) {
        const p = perf.resolve('auto', pc, { autoStart: false });
        assert.equal(p.mode, 'auto');
        assert.equal(p.smooth, true);
        assert.equal(p.nozip, true);
        assert.equal(p.keepReady, false, 'Auto keeps ready only when start automatically is already on');
        assert.equal(p.priority, 'normal');
        assert.equal(p.priorityValue, 0);
        assert.equal(p.cores, pc.threads);
        assert.equal(p.gpu, true);
        assert.deepEqual(perf.appSwitches(p), []);
    }
    assert.equal(perf.resolve('auto', GAMING32, { autoStart: true }).keepReady, true);
});

test('Auto cache follows the library and free memory, capped at 500 MB, floor 100 MB', () => {
    const cache = (libraryMB, freeGB) => perf.resolve('auto', { ...GAMING32, libraryMB, freeGB }, {}).memoryCacheMB;
    assert.equal(cache(0, 12), 100);
    assert.equal(cache(50, 2), 100, 'a 4 GB laptop with 2 GB free stays at 100 MB');
    assert.equal(cache(400, 4), 200, '400 MB of cards: 200 MB');
    assert.equal(cache(1400, 12), 500, 'a big library caps at 500 MB');
    assert.equal(cache(3000, 30), 500);
    assert.equal(cache(1400, 1.5), 150, 'little free memory: 100-floor by free memory (1.5 GB -> 150 MB)');
    // Never below 100 MB even when free memory is tiny.
    assert.equal(cache(1400, 0.5), 100);
});

test('Auto server memory: Node default, more when the library is very big', () => {
    assert.equal(perf.resolve('auto', LAPTOP4, {}).maxOldSpaceMB, null);
    assert.equal(perf.resolve('auto', OFFICE8, {}).maxOldSpaceMB, null);
    assert.equal(perf.resolve('auto', { ...OFFICE8, libraryMB: 1200 }, {}).maxOldSpaceMB, 4096);
    assert.equal(perf.resolve('auto', GAMING32, {}).maxOldSpaceMB, 4096);
    const p = perf.resolve('auto', GAMING32, {});
    assert.deepEqual(perf.serverArgs(p), ['--max-old-space-size=4096']);
    assert.deepEqual(perf.serverEnv(p), { SILLYTAVERN_PERFORMANCE_MEMORYCACHECAPACITY: '500mb' });
});

test('High: kept ready, 1 GB cache, above normal, 8 GB or half the memory, GPU on', () => {
    const expected = [
        [LAPTOP4, 2048],
        [OFFICE8, 4096],
        [GAMING32, 8192],
        [DESKTOP64, 8192],
    ];
    for (const [pc, heap] of expected) {
        const p = perf.resolve('high', pc, { autoStart: false });
        assert.equal(p.mode, 'high');
        assert.equal(p.smooth, true);
        assert.equal(p.nozip, true);
        assert.equal(p.keepReady, true, 'High keeps SillyTavern ready in the background');
        assert.equal(p.memoryCacheMB, 1024);
        assert.equal(p.priority, 'above normal');
        assert.equal(p.priorityValue, -7);
        assert.equal(p.cores, pc.threads);
        assert.equal(p.maxOldSpaceMB, heap);
        assert.equal(p.gpu, true);
        assert.deepEqual(perf.serverEnv(p), { SILLYTAVERN_PERFORMANCE_MEMORYCACHECAPACITY: '1024mb' });
        assert.deepEqual(perf.serverArgs(p), [`--max-old-space-size=${heap}`]);
    }
});

test('Custom: each switch and value, clamped to what this PC has', () => {
    const p = perf.resolve({ mode: 'custom', custom: {
        smooth: false, nozip: false, keepReady: true, memoryCacheMB: 400, priority: 'high',
        cores: 4, maxOldSpaceMB: 6144, gpu: false,
    } }, GAMING32, { autoStart: false });
    assert.equal(p.mode, 'custom');
    assert.equal(p.smooth, false);
    assert.equal(p.nozip, false);
    assert.equal(p.keepReady, true);
    assert.equal(p.memoryCacheMB, 400);
    assert.equal(p.priority, 'high');
    assert.equal(p.priorityValue, -14);
    assert.equal(p.cores, 4);
    assert.equal(p.maxOldSpaceMB, 6144);
    assert.equal(p.gpu, false);
    assert.equal(perf.serverEnv(p).SILLYTAVERN_PERFORMANCE_MEMORYCACHECAPACITY, '400mb');
    assert.deepEqual(perf.serverArgs(p), ['--max-old-space-size=6144']);
    assert.deepEqual(perf.appSwitches(p), ['--disable-gpu']);
});

test('Custom defaults and limits: 100 MB - 2 GB cache, 1 GB - 3/4 RAM heap, 1 - all cores', () => {
    const d = perf.resolve({ mode: 'custom', custom: {} }, GAMING32);
    assert.equal(d.smooth, true);
    assert.equal(d.nozip, true);
    assert.equal(d.keepReady, false);
    assert.equal(d.memoryCacheMB, 200);
    assert.equal(d.priority, 'normal');
    assert.equal(d.cores, 16);
    assert.equal(d.maxOldSpaceMB, 2048);
    assert.equal(d.gpu, true);
    assert.deepEqual(perf.appSwitches(d), []);

    const lim = perf.limits(LAPTOP4);
    assert.equal(lim.cacheMinMB, 100);
    assert.equal(lim.cacheMaxMB, 2048);
    assert.equal(lim.heapMinMB, 1024);
    assert.equal(lim.heapMaxMB, 3072, 'three quarters of 4 GB');
    assert.equal(lim.coresMax, 4);
    assert.equal(lim.coresMin, 1);

    const over = perf.resolve({ mode: 'custom', custom: {
        memoryCacheMB: 9000, maxOldSpaceMB: 999999, cores: 999, priority: 'warp speed', gpu: 'no',
    } }, LAPTOP4);
    assert.equal(over.memoryCacheMB, 2048);
    assert.equal(over.maxOldSpaceMB, 3072);
    assert.equal(over.cores, 4);
    assert.equal(over.priority, 'normal');
    assert.equal(over.gpu, true, 'only an explicit false turns the GPU off');

    const under = perf.resolve({ mode: 'custom', custom: {
        memoryCacheMB: 1, maxOldSpaceMB: 1, cores: 0,
    } }, GAMING32);
    assert.equal(under.memoryCacheMB, 100);
    assert.equal(under.maxOldSpaceMB, 1024);
    assert.equal(under.cores, 1);

    const big = perf.limits(DESKTOP64);
    assert.equal(big.heapMaxMB, 49152, 'three quarters of 64 GB');
    assert.equal(big.coresMax, 32);
});

test('high limit of custom heap never drops below 1 GB on a tiny PC', () => {
    const lim = perf.limits({ ...LAPTOP4, ramGB: 1, threads: 2, cores: 2 });
    assert.equal(lim.heapMinMB, 1024);
    assert.ok(lim.heapMaxMB >= lim.heapMinMB);
    assert.equal(perf.resolve({ mode: 'custom', custom: { maxOldSpaceMB: 50000 } }, { ...LAPTOP4, ramGB: 1 }).maxOldSpaceMB, lim.heapMaxMB);
});

test('profiles() gives all four modes at once for the menu', () => {
    const all = perf.profiles({ mode: 'custom', custom: { smooth: false } }, GAMING32, { autoStart: true });
    assert.deepEqual(Object.keys(all), ['off', 'auto', 'high', 'custom']);
    assert.equal(all.off.mode, 'off');
    assert.equal(all.auto.keepReady, true);
    assert.equal(all.high.memoryCacheMB, 1024);
    assert.equal(all.custom.smooth, false);
});

test('pc line names cores, memory and graphics card the short way', () => {
    assert.equal(perf.pcLine(GAMING32), '8 cores, 32 GB, RTX 3070');
    assert.equal(perf.pcLine({ ...LAPTOP4 }), '4 cores, 4 GB, UHD Graphics 620');
    assert.equal(perf.pcLine({ ...LAPTOP4, cores: 1 }), '1 core, 4 GB, UHD Graphics 620');
    assert.equal(perf.pcLine(OFFICE8), '4 cores, 8 GB, no graphics card');
});

test('process priority and affinity masks: pure parts and apply', () => {
    assert.equal(perf.priorityValue('normal'), 0);
    assert.equal(perf.priorityValue('above normal'), -7);
    assert.equal(perf.priorityValue('high'), -14);
    assert.equal(perf.affinityMask(1), 1n);
    assert.equal(perf.affinityMask(4), 0xfn);
    assert.equal(perf.affinityMask(16), 0xffffn);

    const calls = [];
    const deps = {
        setPriority: (pid, v) => calls.push(['priority', pid, v]),
        setAffinity: (pid, mask) => calls.push(['affinity', pid, mask]),
    };
    const high = perf.resolve('high', GAMING32);
    assert.deepEqual(perf.applyProcess(1234, high, deps), { priority: true, affinity: false });
    assert.deepEqual(calls, [['priority', 1234, -7]]);

    calls.length = 0;
    const custom = perf.resolve({ mode: 'custom', custom: { cores: 4, priority: 'normal' } }, GAMING32);
    assert.deepEqual(perf.applyProcess(77, custom, deps), { priority: false, affinity: true });
    assert.deepEqual(calls, [['affinity', 77, 0xfn]]);

    calls.length = 0;
    const off = perf.resolve('off', GAMING32);
    assert.deepEqual(perf.applyProcess(5, off, deps), { priority: false, affinity: false });
    assert.deepEqual(calls, [], 'normal priority and all cores: nothing to call');

    // A failed system call is reported, never thrown into the server start.
    const broken = { setPriority: () => { throw new Error('denied'); }, setAffinity: () => { throw new Error('denied'); } };
    const c2 = perf.resolve({ mode: 'custom', custom: { cores: 2, priority: 'high' } }, GAMING32);
    assert.deepEqual(perf.applyProcess(9, c2, broken), { priority: false, affinity: false });
});

test('detect() takes the primary graphics card and shortens its name', async () => {
    const pc = await perf.detect({
        threads: 16, cores: 8, ramGB: 32, freeGB: 12, libraryMB: 1400,
        gpus: [{ name: 'Intel UHD Graphics 770', vramGB: 0, integrated: true, vendor: 'intel' }, GPU3070],
    });
    assert.equal(pc.cores, 8);
    assert.equal(pc.threads, 16);
    assert.equal(pc.ramGB, 32);
    assert.equal(pc.gpu.name, 'NVIDIA GeForce RTX 3070');
    assert.equal(pc.gpu.short, 'RTX 3070');
    assert.equal(perf.pcLine(pc), '8 cores, 32 GB, RTX 3070');
    const onlyIgpu = await perf.detect({ threads: 8, cores: 4, ramGB: 8, freeGB: 3, libraryMB: 10, gpus: [LAPTOP4.gpu] });
    assert.equal(onlyIgpu.gpu.integrated, true);
    assert.equal(onlyIgpu.gpu.short, 'UHD Graphics 620');
});

test('unknown mode falls back to Auto; malformed choice never throws', () => {
    assert.equal(perf.resolve('nonsense', GAMING32).mode, 'auto');
    assert.equal(perf.resolve(null, GAMING32).mode, 'auto');
    assert.equal(perf.resolve({ mode: 'custom', custom: null }, GAMING32).mode, 'custom');
});

// Keep a guard that our made-up PCs really span 4 GB to 64 GB.
test('made-up PCs cover 4 GB to 64 GB', () => {
    assert.equal(Math.min(LAPTOP4.ramGB, OFFICE8.ramGB, GAMING32.ramGB, DESKTOP64.ramGB), 4);
    assert.equal(Math.max(LAPTOP4.ramGB, OFFICE8.ramGB, GAMING32.ramGB, DESKTOP64.ramGB), 64);
});

test('cleanChoice keeps a valid persisted choice and drops junk', () => {
    assert.deepEqual(perf.cleanChoice('high'), { mode: 'high', custom: {} });
    assert.deepEqual(perf.cleanChoice({ mode: 'custom', custom: {
        smooth: false, nozip: true, keepReady: 1, gpu: 'no', memoryCacheMB: '400.7', cores: 4.9,
        priority: 'High', maxOldSpaceMB: 3072, junk: true,
    } }), { mode: 'custom', custom: {
        smooth: false, nozip: true, memoryCacheMB: 400, cores: 4, priority: 'high', maxOldSpaceMB: 3072,
    } });
    assert.deepEqual(perf.cleanChoice({ mode: 'warp', custom: null }), { mode: 'auto', custom: {} });
    assert.deepEqual(perf.cleanChoice(null), { mode: 'auto', custom: {} });
    assert.deepEqual(perf.cleanChoice({ mode: 'custom', custom: { gpu: true, keepReady: true } }), { mode: 'custom', custom: { gpu: true, keepReady: true } });
});

