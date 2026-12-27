import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module from 'node:module';

// Stub electron so extensions.js / sidepanel.js / pagekit.js can load under plain Node.
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === 'electron') {
        return {
            net: { fetch: async () => { throw new Error('no network in unit test'); } },
            session: { defaultSession: { listWordsInSpellCheckerDictionary: () => [] }, fromPartition: () => ({ setPermissionRequestHandler() {}, setPermissionCheckHandler() {} }) },
            WebContentsView: class {},
            ipcMain: { handle() {}, on() {} },
            app: { getPath: () => os.tmpdir(), getVersion: () => '1.10.0' },
        };
    }
    return origLoad.apply(this, arguments);
};

// Also intercept ESM imports of electron via data hook isn't needed for register; check if extensions.js imports electron.
const extSrc = fs.readFileSync(new URL('../../extensions.js', import.meta.url), 'utf8');
const spSrc = fs.readFileSync(new URL('../../sidepanel.js', import.meta.url), 'utf8');
const pk = await import('../../pagekit.js');

test('pagekit charaddons starts off and toggles via setCharAddons', async () => {
    assert.ok(pk.PARTS.includes('charaddons'));
    assert.equal(pk.wanted('charaddons'), false);
    await pk.setCharAddons(true);
    assert.equal(pk.wanted('charaddons'), true);
    await pk.setCharAddons(false);
    assert.equal(pk.wanted('charaddons'), false);
});

test('extensions.js validates icon, badge bounds, and exports character button APIs', () => {
    assert.match(extSrc, /SAFE_ICON\s*=/);
    assert.match(extSrc, /export const cleanIcon/);
    assert.match(extSrc, /export const cleanBadge/);
    assert.match(extSrc, /export function hasCharacterButtons/);
    assert.match(extSrc, /export function characterButtons/);
    assert.match(extSrc, /export async function clickCharacterButton/);
    assert.match(extSrc, /badge\(n\)/);
    assert.match(extSrc, /button\(spec\)/);
    assert.match(extSrc, /reg\.charButtons\.clear\(\)/);
    assert.match(extSrc, /entry\.badge = 0/);
});

test('sidepanel.js exposes icon and badge and adds Turn add-ons on or off footer', () => {
    assert.match(spSrc, /icon:\s*icon\s*\|\|\s*'fa-solid fa-puzzle-piece'/);
    assert.match(spSrc, /badge:\s*Number\(badge\)\s*\|\|\s*0/);
    assert.match(spSrc, /Turn add-ons on or off…/);
    assert.match(spSrc, /type:\s*'checkbox'/);
    assert.match(spSrc, /host\.panelChanged\?\.\(\)/);
});

test('add-on manifests include valid Font Awesome icons', () => {
    const safe = /^fa-(solid|regular|brands)\s+fa-[a-z0-9-]+$/;
    const addonsDir = path.resolve(new URL('../../addons', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
    const ids = ['copilot', 'card-image-fixer', 'card-tracker', 'scene-atmosphere', 'char-loadouts', 'story-reader'];
    for (const id of ids) {
        const m = JSON.parse(fs.readFileSync(path.join(addonsDir, id, 'manifest.json'), 'utf8'));
        assert.ok(m.icon && safe.test(m.icon), `${id} should have a valid icon, got: ${m.icon}`);
    }
});

test('people.js defaults to own mode and persists choice via stdesk-people.mode', () => {
    const peopleSrc = fs.readFileSync(new URL('../../page/people.js', import.meta.url), 'utf8');
    assert.match(peopleSrc, /const MODE_KEY = 'stdesk-people\.mode'/);
    assert.match(peopleSrc, /localStorage\.getItem\(MODE_KEY\) === 'list' \? 'list' : 'own'/);
    assert.match(peopleSrc, /modeChanged\?\./);
});
