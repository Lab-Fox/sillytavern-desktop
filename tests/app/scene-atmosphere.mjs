// Electron app test for Scene Atmosphere add-on (Batch 3).
// Runs against a throwaway SillyTavern clone (ST_CLONE) and isolated user data (ST_RUNS).
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const NAME = 'scene-atmosphere-app';
const DATA = path.join(RUNS, NAME);
const ID = 'scene-atmosphere';
const ADDON_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../addons/scene-atmosphere');
const SHOT_DIR = path.join(RUNS, 'scene-atmosphere');
const SHOT_SCENE = path.join(SHOT_DIR, 'panel-scene.png');
const SHOT_STUDIO = path.join(SHOT_DIR, 'panel-studio.png');

const BG_DIR = path.join(CLONE, 'data', 'default-user', 'backgrounds');
const TEST_BG_FILE = 'sa_test_medieval_hearth.png';
const TEST_BG_PATH = path.join(BG_DIR, TEST_BG_FILE);

if (fs.existsSync(TEST_BG_PATH)) {
    throw new Error('Refusing to overwrite existing test background in ST_CLONE.');
}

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

function makeWarmPng(width, height) {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; ihdr[9] = 6;
    const stride = width * 4;
    const raw = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        const rs = y * (stride + 1);
        raw[rs] = 0;
        for (let x = 0; x < width; x++) {
            const p = rs + 1 + x * 4;
            // Warm amber/mahogany gradient simulating a hearth wallpaper
            raw[p] = Math.round(40 + (x / width) * 185);
            raw[p + 1] = Math.round(25 + (1 - y / height) * 120);
            raw[p + 2] = Math.round(18 + (y / height) * 55);
            raw[p + 3] = 255;
        }
    }
    return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', zlib.deflateSync(raw)), makeChunk('IEND', Buffer.alloc(0))]);
}

function copyAddon() {
    fs.rmSync(DATA, { recursive: true, force: true });
    const dest = path.join(DATA, 'extensions', ID);
    fs.mkdirSync(dest, { recursive: true });
    for (const d of fs.readdirSync(ADDON_SRC, { withFileTypes: true })) {
        if (d.isFile()) fs.copyFileSync(path.join(ADDON_SRC, d.name), path.join(dest, d.name));
    }
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        plus: true,
        performance: { mode: 'off', custom: {} },
        desktopExtensions: { [ID]: true },
    }));
}

const until = async (fn, ms = 25000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn();
        if (r) return r;
        await sleep(250);
    }
    return r;
};

fs.mkdirSync(BG_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });
fs.writeFileSync(TEST_BG_PATH, makeWarmPng(320, 180));
copyAddon();

let app;
try {
    app = await launch({ name: NAME, keep: true });
    await app.launcher.ev(`await D.startServer(); 'ok'`);
    const bar = await app.page('stbar.html');
    await until(() => bar.ev(`document.querySelector('#btnPanel')?.hidden === false`), 20000);

    const stPage = await app.page(':8123/');
    await until(() => stPage.ev(`Boolean(window.SillyTavern?.getContext?.()?.getRequestHeaders && window.__stSceneAtmosphere)`).catch(() => false), 25000);

    // Open Scene Atmosphere side panel
    await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
    const P = await app.page(`${ID}/panel.html`);
    await until(() => P.ev(`document.readyState === 'complete' && document.querySelectorAll('#quickThemeGrid .swatch-card').length === 12`).catch(() => false), 15000);

    // 1. All 12 built-in themes rendered
    const swatchCount = await P.ev(`document.querySelectorAll('#quickThemeGrid .swatch-card').length`);
    check('12 built-in themes render in Scene tab', swatchCount === 12, String(swatchCount));

    // 2. Apply Medieval Cottage & Tavern (with SillyTavern+ ON)
    const stPlusOn = await until(() => stPage.ev(`Boolean(document.querySelector('[data-stdesk-part]'))`).catch(() => false), 10000);
    check('SillyTavern+ active before theme apply', Boolean(stPlusOn));
    await P.ev(`document.querySelector('#quickThemeGrid .swatch-card[data-theme-id="medieval-hearth"]').click(); 'ok'`);
    const medApplied = await until(() => stPage.ev(`document.documentElement.getAttribute('data-scene-theme') === 'medieval-hearth' && Boolean(document.getElementById('st-scene-atmosphere-style')) && Boolean(document.getElementById('st-scene-ambient'))`).catch(() => false), 10000);
    check('medieval-hearth applies theme attr, style, and ambient div', Boolean(medApplied));
    const medCss = await stPage.ev(`document.getElementById('st-scene-atmosphere-style')?.textContent || ''`);
    check('medieval-hearth overrides --SmartThemeQuoteColor', medCss.includes('--SmartThemeQuoteColor:'));
    const onGeo = await stPage.ev(`({ sw: document.getElementById('sheld')?.getBoundingClientRect().width || 0, sh: document.getElementById('sheld')?.getBoundingClientRect().height || 0, fh: document.getElementById('send_form')?.getBoundingClientRect().height || 0 })`);
    check('SillyTavern+ ON layout geometry stays intact under medieval-hearth', onGeo.sw > 200 && onGeo.sh > 100 && onGeo.fh > 20, JSON.stringify(onGeo));

    // Capture Scene tab screenshot
    const s1 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_SCENE, Buffer.from(s1.result.data, 'base64'));
    check('panel-scene.png saved', fs.existsSync(SHOT_SCENE) && fs.statSync(SHOT_SCENE).size > 2000);

    // 3. Switch to Modern Cozy Home
    await P.ev(`document.querySelector('#quickThemeGrid .swatch-card[data-theme-id="modern-home"]').click(); 'ok'`);
    const modApplied = await until(() => stPage.ev(`document.documentElement.getAttribute('data-scene-theme') === 'modern-home'`).catch(() => false), 10000);
    check('switches cleanly to modern-home', Boolean(modApplied));

    // 4. Reset -> 100% clean teardown
    await P.ev(`document.querySelector('#btnReset').click(); 'ok'`);
    const cleared = await until(() => stPage.ev(`document.documentElement.getAttribute('data-scene-theme') === null && document.getElementById('st-scene-atmosphere-style') === null && document.getElementById('st-scene-ambient') === null`).catch(() => false), 10000);
    check('Reset removes theme attr, style tag, and ambient div completely', Boolean(cleared));

    // 4b. SillyTavern+ OFF live toggle compatibility + clean teardown
    await app.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
    const stPlusOff = await until(() => stPage.ev(`!document.querySelector('[data-stdesk-part]')`).catch(() => false), 10000);
    check('SillyTavern+ toggled OFF cleanly', Boolean(stPlusOff));
    await P.ev(`document.querySelector('#quickThemeGrid .swatch-card[data-theme-id="cyberpunk-neon"]').click(); 'ok'`);
    const cyberApplied = await until(() => stPage.ev(`document.documentElement.getAttribute('data-scene-theme') === 'cyberpunk-neon'`).catch(() => false), 10000);
    const offGeo = await stPage.ev(`({ sw: document.getElementById('sheld')?.getBoundingClientRect().width || 0, sh: document.getElementById('sheld')?.getBoundingClientRect().height || 0, fh: document.getElementById('send_form')?.getBoundingClientRect().height || 0 })`);
    check('SillyTavern+ OFF applies cyberpunk-neon without breaking layout', Boolean(cyberApplied) && offGeo.sw > 200 && offGeo.sh > 100 && offGeo.fh > 20, JSON.stringify(offGeo));
    await P.ev(`document.querySelector('#btnReset').click(); 'ok'`);
    const offCleared = await until(() => stPage.ev(`document.documentElement.getAttribute('data-scene-theme') === null && document.getElementById('st-scene-atmosphere-style') === null && document.getElementById('st-scene-ambient') === null`).catch(() => false), 10000);
    check('SillyTavern+ OFF Reset tears down theme completely', Boolean(offCleared));
    await app.launcher.ev(`await D.saveSettings({ plus: true }); 'ok'`);
    await until(() => stPage.ev(`Boolean(document.querySelector('[data-stdesk-part]'))`).catch(() => false), 10000);

    // 5. Custom Dynamic Theme Studio + CSS Sanitizer + Live Preview
    await P.ev(`document.querySelector('#tabThemes').click(); 'ok'`);
    await P.ev(`document.querySelector('#btnNewTheme').click(); 'ok'`);
    await until(() => P.ev(`!document.querySelector('#themeEditorModal').hidden`).catch(() => false), 5000);

    await P.ev(`(() => {
        document.querySelector('#edName').value = 'Test Cozy Bakery';
        document.querySelector('#edBadge').value = 'Bakery';
        document.querySelector('#edKeywords').value = 'bakery, croissant, oven';
        [...document.querySelectorAll('#edEras .pill')].find(p => p.textContent === 'fantasy')?.click();
        document.querySelector('#edFont').value = 'serif';
        document.querySelector('#edFrame').value = 'ornate';
        document.querySelector('#edAmbient').value = 'candlelight';
        document.querySelector('#edCustomCss').value = '.mes { border-radius: 14px; display: none; width: 5px; }';
        document.querySelector('#edCustomCss').dispatchEvent(new Event('input'));
        return 'ok';
    })()`);
    const warnShown = await until(() => P.ev(`!document.querySelector('#edCssWarn').hidden && document.querySelector('#edCssWarn').textContent.includes('display')`).catch(() => false), 8000);
    check('Theme Studio live-preview flags forbidden layout CSS', Boolean(warnShown));

    // Capture Theme Studio screenshot
    const s2 = await P.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(SHOT_STUDIO, Buffer.from(s2.result.data, 'base64'));
    check('panel-studio.png saved', fs.existsSync(SHOT_STUDIO) && fs.statSync(SHOT_STUDIO).size > 2000);

    await P.ev(`document.querySelector('#btnEdSave').click(); 'ok'`);
    const customApplied = await until(() => stPage.ev(`document.documentElement.getAttribute('data-scene-theme') === 'test-cozy-bakery'`).catch(() => false), 10000);
    check('custom theme saved and applied live', Boolean(customApplied));
    const customCss = await stPage.ev(`document.getElementById('st-scene-atmosphere-style')?.textContent || ''`);
    const cssWithoutMedia = customCss.replace(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\}\s*\}/i, '');
    check('custom CSS keeps safe border-radius and strips display:none / width:5px',
        cssWithoutMedia.includes('border-radius: 14px;') && !cssWithoutMedia.includes('display: none') && !cssWithoutMedia.includes('width: 5px'),
        cssWithoutMedia.slice(-220));

    // 6. Export JSON check via IPC
    const exp = await P.ev(`await desktopPanel.invoke('export-theme', { id: 'test-cozy-bakery' })`);
    check('export-theme returns valid st-scene-atmosphere-theme JSON',
        exp?.ok && exp.json.includes('"st-scene-atmosphere-theme"') && exp.json.includes('Test Cozy Bakery'));

    // 7. Delete custom theme clears active state
    await P.ev(`document.querySelector('.theme-row[data-theme-id="test-cozy-bakery"] button:last-child').click(); 'ok'`);
    const deleted = await until(() => stPage.ev(`document.documentElement.getAttribute('data-scene-theme') === null`).catch(() => false), 10000);
    check('deleting active custom theme cleanly clears page theme', Boolean(deleted));

    // 8. Backgrounds tab: apply local background globally + Undo BG
    const origBg = await stPage.ev(`await window.__stSceneAtmosphere.getCurrentGlobalBg()`);
    await P.ev(`document.querySelector('#tabBg').click(); 'ok'`);
    const bgTileReady = await until(() => P.ev(`Boolean(document.querySelector('#localBgGrid .bg-tile[data-file="${TEST_BG_FILE}"]'))`).catch(() => false), 10000);
    check('Backgrounds tab lists seeded local background', Boolean(bgTileReady));

    await P.ev(`document.querySelector('#localBgGrid .bg-tile[data-file="${TEST_BG_FILE}"] button.primary').click(); 'ok'`);
    const bgApplied = await until(async () => {
        const bg1 = await stPage.ev(`document.querySelector('#bg1')?.style?.backgroundImage || ''`).catch(() => '');
        const cur = await stPage.ev(`await window.__stSceneAtmosphere.getCurrentGlobalBg()`).catch(() => '');
        return Boolean(String(bg1).includes(TEST_BG_FILE) && cur === TEST_BG_FILE);
    }, 10000);
    const bg1Now = await stPage.ev(`document.querySelector('#bg1')?.style?.backgroundImage || ''`).catch(() => '');
    const curNow = await stPage.ev(`await window.__stSceneAtmosphere.getCurrentGlobalBg()`).catch(() => '');
    const bgMeta = await stPage.ev(`({ tiles: document.querySelectorAll('.bg_example[bgfile]').length, hasTile: Boolean(document.querySelector('#bg_menu_content .bg_example[bgfile="${TEST_BG_FILE}"]') || document.querySelector('.bg_example[bgfile="${TEST_BG_FILE}"]')), locked: Boolean(document.querySelector('.bg_example.locked-background')) })`).catch(() => ({}));
    const noticeText = await P.ev(`document.querySelector('#noticeBar')?.textContent || ''`).catch(() => '');
    check('applying local background updates global #bg1 and /bg', Boolean(bgApplied), JSON.stringify({ bg1: bg1Now, currentBg: curNow, ...bgMeta, noticeText }));

    const undoEnabled = await until(() => P.ev(`!document.querySelector('#btnUndoBg').disabled`).catch(() => false), 5000);
    check('Undo BG button enables after applying global background', Boolean(undoEnabled));
    await P.ev(`document.querySelector('#btnUndoBg').click(); 'ok'`);
    if (origBg) {
        const bgRestored = await until(async () => {
            const bg1 = await stPage.ev(`document.querySelector('#bg1')?.style?.backgroundImage || ''`).catch(() => '');
            const cur = await stPage.ev(`await window.__stSceneAtmosphere.getCurrentGlobalBg()`).catch(() => '');
            return Boolean(String(bg1).includes(origBg) && cur === origBg);
        }, 10000);
        const undoBg1 = await stPage.ev(`document.querySelector('#bg1')?.style?.backgroundImage || ''`).catch(() => '');
        const undoCur = await stPage.ev(`await window.__stSceneAtmosphere.getCurrentGlobalBg()`).catch(() => '');
        check('Undo BG restores previous global background', Boolean(bgRestored), JSON.stringify({ origBg, bg1: undoBg1, currentBg: undoCur }));
    }

    // 9. Match UI colors to background opens Theme Studio with readable matched palette
    await P.ev(`[...document.querySelectorAll('#localBgGrid .bg-tile[data-file="${TEST_BG_FILE}"] button')].find(b => b.textContent === 'Match UI').click(); 'ok'`);
    const matchOpened = await until(() => P.ev(`!document.querySelector('#themeEditorModal').hidden && document.querySelector('#edContrast').textContent.includes(':1')`).catch(() => false), 10000);
    const contrastText = await P.ev(`document.querySelector('#edContrast').textContent`);
    check('Match UI generates readable palette and opens Theme Studio live', Boolean(matchOpened), contrastText);
    await P.ev(`document.querySelector('#btnEdCancel').click(); 'ok'`);

    bar.close();
    P.close();
    stPage.close();
} finally {
    if (app) await app.quit().catch(() => {});
    await sleep(600);
    try { if (fs.existsSync(TEST_BG_PATH)) fs.rmSync(TEST_BG_PATH, { force: true }); } catch {}
}

finish();
