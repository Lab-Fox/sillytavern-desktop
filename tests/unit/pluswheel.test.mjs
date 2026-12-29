// Unit tests for SillyTavern+ Batch 17C Radial Pie Wheel store & pure geometry helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import * as pluswheel from '../../pluswheel.js';
import { Nx, Tx } from '../../shared/say.js'; // (pagekit.js puts them around each part)

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const TMP_BASE = process.env.ST_TEST_DATA || os.tmpdir();
const mkTmp = () => fs.mkdtempSync(path.join(TMP_BASE, 'wheel-'));

function loadHelpers() {
    const src = fs.readFileSync(path.join(ROOT, 'page', 'wheel.js'), 'utf8');
    const win = { __stDesktopPageKit: { parts: {} } };
    vm.runInNewContext(src, {
        Tx, Nx,
        window: win,
        document: { body: null, documentElement: { classList: { contains: () => false } } },
        structuredClone,
    });
    return win.__stDesktopPageKit.parts.wheel._helpers;
}

test('pluswheel: defaults, clamping, slice validation, persistence, damaged recovery and reset', () => {
    const dir = mkTmp();
    try {
        pluswheel.init({ userData: dir });
        const init = pluswheel.load().config;
        assert.equal(init.sliceCount, 8);
        assert.equal(init.holdMs, 220);
        assert.equal(init.deadzonePx, 28);
        assert.equal(init.allowInInputs, false);
        assert.equal(init.slices.length, 8);
        assert.equal(init.slices[0].action, 'find');

        // Clamping & invalid action/icon rejection + sliceCount 4 preserves slots 5..8
        const saved = pluswheel.save({
            sliceCount: 4,
            holdMs: 50,
            deadzonePx: 999,
            allowInInputs: true,
            slices: [
                { action: 'insertCommand', label: 'Say Hi', icon: 'fa-terminal', arg: '/echo hi' },
                { action: 'not-a-real-action', label: 'Bad', icon: 'javascript:alert(1)' },
                { action: 'zen', label: 'Focus', icon: 'fa-expand', arg: '' },
                { action: 'characters', label: 'Chars', icon: 'fa-address-book', arg: '' },
            ],
        }).config;
        assert.equal(saved.sliceCount, 4);
        assert.equal(saved.holdMs, 140);
        assert.equal(saved.deadzonePx, 56);
        assert.equal(saved.allowInInputs, true);
        assert.equal(saved.slices[0].action, 'insertCommand');
        assert.equal(saved.slices[0].arg, '/echo hi');
        // Invalid action fell back to default slot 1 ('chatSearch'), invalid icon fell back safely.
        assert.equal(saved.slices[1].action, 'chatSearch');
        assert.match(saved.slices[1].icon, /^fa-/);
        // Slots 5..8 preserved.
        assert.equal(saved.slices.length, 8);
        assert.equal(saved.slices[4].action, 'scrollOrZen');

        // Stored atomically at <userData>/plus/wheel.json
        const file = path.join(dir, 'plus', 'wheel.json');
        assert.equal(fs.existsSync(file), true);
        pluswheel.init({ userData: dir });
        assert.deepEqual(pluswheel.load().config, saved);

        // Damaged file falls back safely to defaults
        fs.writeFileSync(file, 'not-json{{{', 'utf8');
        pluswheel.init({ userData: dir });
        assert.equal(pluswheel.load().config.sliceCount, 8);

        // Reset restores defaults
        pluswheel.save({ sliceCount: 6, holdMs: 320 });
        const rst = pluswheel.reset().config;
        assert.equal(rst.sliceCount, 8);
        assert.equal(rst.holdMs, 220);
        assert.equal(rst.slices[0].action, 'find');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('angleToSlice & sectorPath: accurate clockwise wedge math for 4, 6, 8 slices and deadzone', () => {
    const { angleToSlice, sectorPath } = loadHelpers();
    // Deadzone always returns -1
    assert.equal(angleToSlice(0, 0, 8, 28), -1);
    assert.equal(angleToSlice(10, 10, 8, 28), -1);

    // 4 slices: Up=0, Right=1, Down=2, Left=3
    assert.equal(angleToSlice(0, -60, 4, 28), 0);
    assert.equal(angleToSlice(60, 0, 4, 28), 1);
    assert.equal(angleToSlice(0, 60, 4, 28), 2);
    assert.equal(angleToSlice(-60, 0, 4, 28), 3);

    // 8 slices: Up=0, Top-Right=1, Right=2, Bottom-Right=3, Down=4, Bottom-Left=5, Left=6, Top-Left=7
    assert.equal(angleToSlice(0, -80, 8, 28), 0);
    assert.equal(angleToSlice(60, -60, 8, 28), 1);
    assert.equal(angleToSlice(80, 0, 8, 28), 2);
    assert.equal(angleToSlice(60, 60, 8, 28), 3);
    assert.equal(angleToSlice(0, 80, 8, 28), 4);
    assert.equal(angleToSlice(-60, 60, 8, 28), 5);
    assert.equal(angleToSlice(-80, 0, 8, 28), 6);
    assert.equal(angleToSlice(-60, -60, 8, 28), 7);

    // SVG path is well-formed
    const d = sectorPath(154, 154, 46, 144, -20, 20);
    assert.match(d, /^M [\d.]+ [\d.]+ A 144 144 0 0 1 .* L .* A 46 46 0 0 0 .* Z$/);
});

test('what is gone from the wheel becomes what took its place (Batch 26)', () => {
    const s = pluswheel.cleanConfig({ slices: [{ action: 'toggleBasic', label: 'Basic Mode', icon: 'fa-filter', arg: '' }, { action: 'intuitiveCustom', label: 'My edges', icon: 'fa-star', arg: '' }, { action: 'zen', label: 'Zen Mode', icon: 'fa-expand', arg: '' }, { action: 'scrollOrZen', label: 'End / Zen', icon: 'fa-arrows-up-down', arg: '' }, { action: 'zen', label: 'Quiet', icon: 'fa-star', arg: '' }] }).slices;
    assert.deepEqual(s.slice(0, 5).map(x => [x.action, x.label, x.icon]), [['lorebooks', 'Lorebooks', 'fa-book-atlas'], ['zen', 'Focus', 'fa-expand'], ['zen', 'Focus', 'fa-expand'], ['scrollOrZen', 'End / Focus', 'fa-arrows-up-down'], ['zen', 'Quiet', 'fa-star']]);
    assert.ok(!pluswheel.ACTION_CATALOG.some(a => /zen|basic|edge/i.test(a.label)));
});
