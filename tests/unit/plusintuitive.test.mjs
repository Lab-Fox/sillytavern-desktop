// Unit tests for SillyTavern+ Batch 17B Intuitive UI store & pure edge-hit logic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import * as plusintuitive from '../../plusintuitive.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const TMP_BASE = process.env.ST_TEST_DATA || os.tmpdir();
const mkTmp = () => fs.mkdtempSync(path.join(TMP_BASE, 'intuitive-'));

function loadHitEdge() {
    const src = fs.readFileSync(path.join(ROOT, 'page', 'intuitive.js'), 'utf8');
    const win = { __stDesktopPageKit: { parts: {} } };
    vm.runInNewContext(src, {
        window: win,
        document: { body: null, documentElement: { classList: { contains: () => false } } },
        structuredClone,
    });
    return win.__stDesktopPageKit.parts.intuitive._helpers.hitEdge;
}

test('plusintuitive: defaults, clamping, invalid targets, persistence and reset', () => {
    const dir = mkTmp();
    try {
        plusintuitive.init({ userData: dir });
        const init = plusintuitive.load();
        assert.deepEqual(init.config, {
            own: false,
            edges: { left: 'presets', right: 'characters', top: 'quickhud' },
            dwellMs: 120,
            graceMs: 280,
            thicknessPx: 8,
            cornerDeadzonePx: 64,
            showHints: true,
            keepOpenWhileTyping: true,
            autoHideChrome: false,
        });

        // Saved is chosen, also with the usual values; a reset takes that back; it survives a restart.
        assert.equal(plusintuitive.save({ dwellMs: 120 }).config.own, true);
        plusintuitive.init({ userData: dir });
        assert.equal(plusintuitive.load().config.own, true);
        assert.equal(plusintuitive.reset().config.own, false);
        plusintuitive.init({ userData: dir });
        assert.equal(plusintuitive.load().config.own, false);
        // (a file from before this was written down: it counts when it differs)
        fs.writeFileSync(path.join(dir, 'plus', 'intuitive.json'), JSON.stringify({ version: 1, dwellMs: 200 }));
        plusintuitive.init({ userData: dir });
        assert.equal(plusintuitive.load().config.own, true);
        plusintuitive.reset();

        // Partial save merges and clamps out-of-range values and rejects unknown targets.
        const saved = plusintuitive.save({
            edges: { left: 'chats', right: 'evil-target', top: 'strip' },
            dwellMs: 9999,
            graceMs: 10,
            thicknessPx: 1,
            cornerDeadzonePx: 500,
            showHints: false,
            autoHideChrome: true,
        });
        assert.deepEqual(saved.config, {
            own: true,
            edges: { left: 'chats', right: 'characters', top: 'strip' },
            dwellMs: 400,
            graceMs: 150,
            thicknessPx: 4,
            cornerDeadzonePx: 140,
            showHints: false,
            keepOpenWhileTyping: true,
            autoHideChrome: true,
        });

        // Stored under <userData>/plus/intuitive.json and reloads cleanly.
        const file = path.join(dir, 'plus', 'intuitive.json');
        assert.equal(fs.existsSync(file), true);
        plusintuitive.init({ userData: dir });
        assert.deepEqual(plusintuitive.load().config, saved.config);

        // Damaged file falls back safely to defaults.
        fs.writeFileSync(file, '{broken json', 'utf8');
        plusintuitive.init({ userData: dir });
        assert.deepEqual(plusintuitive.load().config.edges, plusintuitive.DEFAULT_CONFIG.edges);

        // Reset restores defaults and writes cleanly.
        plusintuitive.save({ edges: { left: 'off' }, autoHideChrome: true });
        const rst = plusintuitive.reset();
        assert.equal(rst.config.edges.left, 'presets');
        assert.equal(rst.config.autoHideChrome, false);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('hitEdge: respects left/right/top zones, 4 corner deadzones, and off edges', () => {
    const hitEdge = loadHitEdge();
    const cfg = plusintuitive.cleanConfig(null);
    const vw = 1280, vh = 800;

    // Active middle edges trigger.
    assert.equal(hitEdge(2, 400, vw, vh, cfg), 'left');
    assert.equal(hitEdge(vw - 2, 400, vw, vh, cfg), 'right');
    assert.equal(hitEdge(640, 2, vw, vh, cfg), 'top');

    // Center of viewport never triggers.
    assert.equal(hitEdge(640, 400, vw, vh, cfg), null);
    assert.equal(hitEdge(20, 400, vw, vh, cfg), null);
    assert.equal(hitEdge(vw - 20, 400, vw, vh, cfg), null);
    assert.equal(hitEdge(640, 20, vw, vh, cfg), null);

    // All 4 corners inside 64px deadzone NEVER trigger.
    assert.equal(hitEdge(2, 2, vw, vh, cfg), null);
    assert.equal(hitEdge(2, 50, vw, vh, cfg), null);
    assert.equal(hitEdge(50, 2, vw, vh, cfg), null);
    assert.equal(hitEdge(vw - 2, 2, vw, vh, cfg), null);
    assert.equal(hitEdge(vw - 2, vh - 2, vw, vh, cfg), null);
    assert.equal(hitEdge(2, vh - 2, vw, vh, cfg), null);

    // Disabled edges return null.
    const noLeft = plusintuitive.cleanConfig({ edges: { left: 'off', right: 'characters', top: 'off' } });
    assert.equal(hitEdge(2, 400, vw, vh, noLeft), null);
    assert.equal(hitEdge(640, 2, vw, vh, noLeft), null);
    assert.equal(hitEdge(vw - 2, 400, vw, vh, noLeft), 'right');
});
