// Batch 43 app test: Add-ons in reach (left bar & top bar menus, amber badges, Manage link),
// character form buttons & damaged picture banner (Card Image Fixer + Card Tracker),
// and Characters list switch ("SillyTavern's list" default | "With chats", persisted).
// ZERO requests to api.chub.ai: Card Tracker uses a pre-seeded local remote cache file.
//   node tests/app/addons43.mjs
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const keep = keepClone(CLONE); // (settings and chats as they were: other suites run on this copy)

const require = createRequire(import.meta.url);
const pngCif = require('../../addons/card-image-fixer/png.cjs');
const remotesMod = require('../../addons/card-tracker/remotes.cjs');

const NAME = 'addons43-app';
const DATA = path.join(RUNS, NAME);
const SHOT_DIR = path.join(RUNS, 'b43');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..');
const CHARS_DIR = path.join(CLONE, 'data', 'default-user', 'characters');
const THUMB_DIR = path.join(CLONE, 'data', 'default-user', 'thumbnails', 'avatar');

const BROKEN_FILE = 'b43_damaged_test.png';
const TRACKED_FILE = 'b43_tracked_test.png';
const HEALTHY_FILE = 'b43_healthy_test.png';
const CREATED = [BROKEN_FILE, TRACKED_FILE, HEALTHY_FILE];

for (const f of CREATED) {
    if (fs.existsSync(path.join(CHARS_DIR, f))) {
        throw new Error(`Refusing to overwrite existing card file in ST_CLONE: ${f}`);
    }
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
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
function wrapChara(pngBuf, cardObj) {
    const iendIdx = pngBuf.length - 12;
    const b64 = Buffer.from(JSON.stringify(cardObj), 'utf8').toString('base64');
    const data = Buffer.concat([Buffer.from('chara\0', 'latin1'), Buffer.from(b64, 'latin1')]);
    return Buffer.concat([pngBuf.subarray(0, iendIdx), makeChunk('tEXt', data), pngBuf.subarray(iendIdx)]);
}
function makeValidPng(cardObj) {
    const w = 128, h = 128;
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) {
        const rs = y * (w * 4 + 1);
        for (let x = 0; x < w; x++) {
            const p = rs + 1 + x * 4;
            const n = ((x * 41 + y * 83 + ((x * y) % 59)) * 13) & 0xff;
            raw[p] = Math.min(255, Math.round((x / w) * 180 + (n % 70)));
            raw[p + 1] = Math.min(255, Math.round((y / h) * 180 + ((n >> 2) % 70)));
            raw[p + 2] = Math.min(255, Math.round((((x + y) / (w + h)) * 160) + ((n >> 3) % 80)));
            raw[p + 3] = 255;
        }
    }
    return wrapChara(Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', zlib.deflateSync(raw)), makeChunk('IEND', Buffer.alloc(0))]), cardObj);
}
function makeRepeatedTileDamagedPng(cardObj) {
    // 256x256 with a repeated 8-pixel noise tile — matches real anti-fingerprinting broken PNGs detected by Card Image Fixer.
    const w = 256, h = 256;
    const tile = [
        [240, 20, 90, 255], [15, 200, 40, 255], [80, 30, 220, 255], [250, 210, 10, 255],
        [10, 90, 180, 255], [190, 50, 150, 255], [60, 240, 200, 255], [140, 120, 30, 255],
    ];
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) {
        const rs = y * (w * 4 + 1);
        for (let x = 0; x < w; x++) {
            const p = rs + 1 + x * 4;
            const px = tile[(y * w + x) % 8];
            raw[p] = px[0]; raw[p + 1] = px[1]; raw[p + 2] = px[2]; raw[p + 3] = px[3];
        }
    }
    return wrapChara(Buffer.concat([PNG_SIG, makeChunk('IHDR', ihdr), makeChunk('IDAT', zlib.deflateSync(raw)), makeChunk('IEND', Buffer.alloc(0))]), cardObj);
}

function copyAddon(id) {
    const src = path.join(ROOT, 'addons', id);
    const dest = path.join(DATA, 'extensions', id);
    fs.mkdirSync(dest, { recursive: true });
    for (const d of fs.readdirSync(src, { withFileTypes: true })) {
        if (d.isFile()) fs.copyFileSync(path.join(src, d.name), path.join(dest, d.name));
    }
    return dest;
}

function setupData() {
    fs.rmSync(DATA, { recursive: true, force: true });
    fs.mkdirSync(DATA, { recursive: true });
    copyAddon('card-image-fixer');
    const ctDir = copyAddon('card-tracker');
    // Pre-seed a cached update for TRACKED_FILE so zero requests to Chub ever happen.
    const store = remotesMod.createRemoteStore(path.join(ctDir, 'user', 'chub'));
    store.save(CLONE, TRACKED_FILE, {
        fullPath: 'testauthor/b43-tracked',
        ok: true,
        fetchedAt: Date.now(),
        fields: {
            name: 'B43 Tracked',
            description: 'Updated description from mock cache.',
            personality: 'Brave and curious.',
            scenario: 'A quiet harbor town.',
            first_mes: 'Hello from the updated card!',
            mes_example: '',
            creator_notes: '',
            system_prompt: '',
            post_history_instructions: '',
            alternate_greetings: [],
            tags: ['fantasy'],
        },
        remoteMeta: {
            fullPath: 'testauthor/b43-tracked',
            lastActivityAt: new Date().toISOString(),
        },
        reason: null,
        error: null,
    });
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        plus: true,
        performance: { mode: 'off', custom: {} },
        desktopExtensions: {},
    }));
}

function writeTestCards() {
    fs.writeFileSync(path.join(CHARS_DIR, BROKEN_FILE), makeRepeatedTileDamagedPng({
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: { name: 'B43 Damaged', description: 'Test damaged card.', personality: '', scenario: '', first_mes: 'Hi!', mes_example: '', tags: ['anime'] },
    }));
    fs.writeFileSync(path.join(CHARS_DIR, TRACKED_FILE), makeValidPng({
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: {
            name: 'B43 Tracked',
            description: 'Original local description.',
            personality: 'Brave and curious.',
            scenario: 'A quiet harbor town.',
            first_mes: 'Hello from the old card.',
            mes_example: '',
            creator_notes: '',
            system_prompt: '',
            post_history_instructions: '',
            alternate_greetings: [],
            tags: ['fantasy'],
            extensions: { chub: { full_path: 'testauthor/b43-tracked' } },
        },
    }));
    fs.writeFileSync(path.join(CHARS_DIR, HEALTHY_FILE), makeValidPng({
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: { name: 'B43 Healthy', description: 'Normal healthy card.', personality: '', scenario: '', first_mes: 'Hello.', mes_example: '', tags: [] },
    }));
}

function cleanTestCards() {
    for (const f of CREATED) {
        fs.rmSync(path.join(CHARS_DIR, f), { force: true });
        fs.rmSync(path.join(THUMB_DIR, f), { force: true });
    }
}

const until = async (fn, ms = 25000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        try { const v = await fn(); if (v) return v; } catch { /* retry */ }
        await sleep(120);
    }
    return false;
};

const cropShot = async (page, rect, outName) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const x = Math.max(0, Math.floor(rect.x));
    const y = Math.max(0, Math.floor(rect.y));
    const width = Math.max(40, Math.ceil(rect.width));
    const height = Math.max(40, Math.ceil(rect.height));
    const r = await page.send('Page.captureScreenshot', {
        format: 'png',
        clip: { x, y, width, height, scale: 1 },
    });
    fs.writeFileSync(path.join(SHOT_DIR, outName), Buffer.from(r.result.data, 'base64'));
};

let a, P, bar;
const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`;
const K = 'window.__stDesktopPageKit';
const views = () => a.main.ev(`(() => { const { BaseWindow } = require('electron'); const w = BaseWindow.getAllWindows().find(w => w.getTitle() !== 'SillyTavern Desktop'); if (!w) return null; return w.contentView.children.map(v => ({ ...v.getBounds(), url: v.webContents?.getURL?.() || '' })); })()`);
const panelView = async () => ((await views()) || []).find(v => v.url.startsWith('file:') && !v.url.endsWith('stbar.html')) || null;

try {
    writeTestCards();
    setupData();
    a = await launch({ name: NAME, keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    bar = await a.page('stbar.html', 60);
    const ready = await until(() => P.ev(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!${K}?.people`), 60000);
    check('page ready', !!ready);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await P.ev(`await SillyTavern.getContext().getCharacters(); 'ok'`);
    await sleep(400);

    // 1. ZERO add-ons enabled
    const zero = await P.ev(`(() => ({
        addonsHidden: ${L}.querySelector('[data-guide="layout-addons"]').hidden,
        charNodes: document.querySelectorAll('[data-stdesk-part="char-addons"]').length,
    }))()`);
    const zeroBar = await bar.ev(`document.querySelector('#btnPanel').hidden`);
    check('0 add-ons: left bar icon, top bar button, and char DOM all hidden/empty', zero.addonsHidden && zero.charNodes === 0 && zeroBar, JSON.stringify({ ...zero, zeroBar }));

    // 2. 43.4 Characters list switch: defaults to SillyTavern's list, remembers switch
    await P.ev(`localStorage.removeItem('stdesk-people.mode'); ${L}.querySelector('[data-guide="layout-open-characters"]').click(); 'ok'`);
    await sleep(500);
    const pDef = await P.ev(`({
        ...${K}.people.state(),
        ownPressed: ${L}.querySelector('[data-guide="people-mode-own"]')?.getAttribute('aria-pressed'),
        listPressed: ${L}.querySelector('[data-guide="people-mode-list"]')?.getAttribute('aria-pressed'),
        sortVis: document.querySelector('#character_sort_order').getBoundingClientRect().height > 4,
    })`);
    check('43.4 Characters defaults to SillyTavern\'s list', pDef.mode === 'own' && pDef.view === 'own' && pDef.ownPressed === 'true' && pDef.listPressed === 'false' && pDef.sortVis, JSON.stringify(pDef));

    // Screenshot: Characters header with switch
    const hdrRect = await P.ev(`(() => { const r = ${L}.querySelector('.ptitle.left').getBoundingClientRect(); const rail = ${L}.querySelector('.rail').getBoundingClientRect(); return { x: rail.left, y: 0, width: r.right - rail.left + 8, height: 120 }; })()`);
    await cropShot(P, hdrRect, 'characters-switch.png');

    // Switch to With chats and verify persistence across reload
    await P.ev(`${L}.querySelector('[data-guide="people-mode-list"]').click(); 'ok'`);
    await sleep(300);
    const afterSwitch = await P.ev(`({ mode: ${K}.people.state().mode, view: ${K}.people.state().view, saved: localStorage.getItem('stdesk-people.mode') })`);
    check('43.4 switching to With chats updates view and saves', afterSwitch.mode === 'list' && afterSwitch.view === 'list' && afterSwitch.saved === 'list', JSON.stringify(afterSwitch));

    await P.ev(`location.reload(); 'ok'`);
    await sleep(1000);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!${K}?.people`), 60000);
    await P.ev(`${L}.querySelector('[data-guide="layout-open-characters"]').click(); 'ok'`);
    await sleep(500);
    const afterReload = await P.ev(`({ mode: ${K}.people.state().mode, view: ${K}.people.state().view })`);
    check('43.4 With chats remembered after reload', afterReload.mode === 'list' && afterReload.view === 'list', JSON.stringify(afterReload));

    // Switch back to SillyTavern's list
    await P.ev(`${L}.querySelector('[data-guide="people-mode-own"]').click(); 'ok'`);
    await sleep(300);

    // Stub the native "Turn on add-on?" confirmation dialog so test toggles run headless (same code path as clicking Turn on).
    await a.main.ev(`const { dialog } = require('electron'); dialog.showMessageBox = async () => ({ response: 0 }); 'ok'`);

    // 3. Turn ON 1 add-on: Card Image Fixer -> direct open (1 click), amber badge
    await a.launcher.ev(`await D.extSetEnabled('card-image-fixer', true); 'ok'`);
    const cifBtn = await until(() => P.ev(`(() => { const b = ${L}.querySelector('[data-guide="layout-addons"]'); const c = b?.querySelector('.addons-badge'); return b && !b.hidden && c && !c.hidden && Number(c.textContent) >= 1 ? { badge: c.textContent, label: b.getAttribute('aria-label') } : false; })()`), 20000);
    check('43.1 1 add-on (Card Image Fixer): left bar button visible with amber badge', !!cifBtn && Number(cifBtn.badge) >= 1, JSON.stringify(cifBtn));
    const bar1 = await bar.ev(`({ hidden: document.querySelector('#btnPanel').hidden, badge: document.querySelector('#panelBadge').textContent, badgeHidden: document.querySelector('#panelBadge').hidden })`);
    check('43.1 1 add-on: top bar button visible with amber badge', !bar1.hidden && !bar1.badgeHidden && Number(bar1.badge) >= 1, JSON.stringify(bar1));

    // Single click opens panel directly (no popup)
    await P.ev(`${L}.querySelector('[data-guide="layout-addons"]').click(); 'ok'`);
    const opened1 = await until(() => panelView().then(v => v?.url.includes('card-image-fixer')), 15000);
    const popStillHidden = await P.ev(`${L}.querySelector('.addons-pop').hidden`);
    check('43.1 1 add-on: clicking left bar opens panel directly with no popup', !!opened1 && popStillHidden);
    // Second click closes it
    await P.ev(`${L}.querySelector('[data-guide="layout-addons"]').click(); 'ok'`);
    const closed1 = await until(() => panelView().then(v => !v), 10000);
    check('43.1 1 add-on: second click closes panel', !!closed1);

    // 4. Turn ON 2nd add-on: Card Tracker -> menu with icons, badges, Manage link
    await a.launcher.ev(`await D.extSetEnabled('card-tracker', true); 'ok'`);
    const twoReady = await until(() => P.ev(`(() => { const b = ${L}.querySelector('[data-guide="layout-addons"]'); return b && !b.hidden && b.getAttribute('aria-label') === 'Add-ons'; })()`), 20000);
    await sleep(800);
    check('43.1 2 add-ons: left bar button switches to Add-ons menu mode', !!twoReady);

    // Open menu by keyboard
    await P.ev(`(() => { const b = ${L}.querySelector('[data-guide="layout-addons"]'); b.focus(); b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); })()`);
    await sleep(250);
    const popState = await P.ev(`(() => {
        const pop = ${L}.querySelector('.addons-pop');
        const items = [...pop.querySelectorAll('[role="menuitem"]')].map(b => ({
            guide: b.dataset.guide,
            text: b.querySelector('.addons-label')?.textContent?.trim(),
            count: b.querySelector('.addons-count')?.textContent?.trim() || '',
            icon: b.querySelector('i')?.className || '',
        }));
        const r = pop.getBoundingClientRect();
        return { hidden: pop.hidden, items, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, focused: ${L}.activeElement?.dataset?.guide || '' };
    })()`);
    check('43.1 2 add-ons: popup shows both icons, names, amber counts, and Turn add-ons on or off',
        !popState.hidden
        && popState.inView
        && popState.focused === 'layout-addons-item'
        && popState.items.some(i => i.text === 'Card Image Fixer' && Number(i.count) >= 1 && /fa-image/.test(i.icon))
        && popState.items.some(i => i.text === 'Card Tracker' && Number(i.count) === 1 && /fa-arrows-rotate/.test(i.icon))
        && popState.items.at(-1)?.text === 'Turn add-ons on or off…',
        JSON.stringify(popState));

    // Screenshot: left bar Add-ons popup menu
    const popRect = await P.ev(`(() => { const r = ${L}.querySelector('.addons-pop').getBoundingClientRect(); const rail = ${L}.querySelector('.rail').getBoundingClientRect(); return { x: rail.left, y: Math.max(0, r.top - 16), width: r.right - rail.left + 20, height: innerHeight - Math.max(0, r.top - 16) }; })()`);
    await cropShot(P, popRect, 'addons-menu.png');

    // Keyboard navigation: ArrowDown, Escape
    await P.ev(`${L}.querySelector('.addons-pop').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); 'ok'`);
    const nextFocus = await P.ev(`${L}.activeElement?.querySelector?.('.addons-label')?.textContent?.trim() || ''`);
    await P.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(150);
    const afterEsc = await P.ev(`({ hidden: ${L}.querySelector('.addons-pop').hidden, backOnBtn: ${L}.activeElement?.dataset?.guide === 'layout-addons' })`);
    check('43.1 keyboard ArrowDown + Escape works', nextFocus !== '' && afterEsc.hidden && afterEsc.backOnBtn, JSON.stringify({ nextFocus, afterEsc }));

    // Narrow window clamp (820x640)
    await P.send('Emulation.setDeviceMetricsOverride', { width: 820, height: 640, deviceScaleFactor: 1, mobile: false });
    await P.ev(`${L}.querySelector('[data-guide="layout-addons"]').click(); 'ok'`);
    await sleep(200);
    const narrow = await P.ev(`(() => { const r = ${L}.querySelector('.addons-pop').getBoundingClientRect(); return { ok: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, w: innerWidth, h: innerHeight }; })()`);
    check('43.1 popup stays inside narrow 820x640 window', narrow.ok, JSON.stringify(narrow));
    await P.ev(`${L}.querySelector('[data-guide="layout-addons"]').click(); 'ok'`);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    // Manage link opens launcher on Extensions -> Desktop
    await P.ev(`${L}.querySelector('[data-guide="layout-addons"]').click(); 'ok'`);
    await sleep(150);
    await P.ev(`${L}.querySelector('[data-guide="layout-addons-manage"]').click(); 'ok'`);
    const managed = await until(() => a.launcher.ev(`document.querySelector('#page-extensions')?.classList.contains('show') && !document.querySelector('#extDesktop').hidden`), 8000);
    check('43.1 "Turn add-ons on or off…" opens launcher Extensions -> Desktop', !!managed);

    // 5. 43.2 & 43.3 Character form buttons and damaged picture banner
    const openCharForm = async file => {
        await P.ev(`(async () => { const c = SillyTavern.getContext(); const idx = c.characters.findIndex(x => x.avatar === ${JSON.stringify(file)}); if (idx < 0) throw new Error('card not found: ' + ${JSON.stringify(file)}); await c.selectCharacterById(idx); document.querySelector('#rm_button_selected_ch')?.click(); })()`);
        await sleep(500);
    };

    // Damaged card
    await openCharForm(BROKEN_FILE);
    const dmg = await until(() => P.ev(`(() => {
        const btn = document.querySelector('.stdesk-char-addon-btn[data-ext-id="card-image-fixer"]');
        const badge = document.querySelector('.stdesk-avatar-badge');
        const notice = document.querySelector('.stdesk-char-notice');
        const link = notice?.querySelector('.stdesk-char-notice-link');
        return btn && badge && notice && link ? { amber: btn.classList.contains('stdesk-amber'), badge: badge.textContent, notice: notice.textContent.trim(), link: link.textContent.trim() } : false;
    })()`), 10000);
    check('43.2 & 43.3 damaged card shows amber button, ! badge, and damaged notice',
        !!dmg && dmg.amber && dmg.badge === '!' && /This picture is damaged\./.test(dmg.notice) && dmg.link === 'Find a new one',
        JSON.stringify(dmg));

    // Screenshot: character form top (avatar ! badge + buttons + damaged notice)
    const formRect = await P.ev(`(() => {
        const p = document.querySelector('#right-nav-panel').getBoundingClientRect();
        const n = document.querySelector('.stdesk-char-notice').getBoundingClientRect();
        return { x: p.left, y: 0, width: p.width, height: Math.min(innerHeight, n.bottom + 24) };
    })()`);
    await cropShot(P, formRect, 'character-damaged.png');

    // Click "Find a new one" -> opens Card Image Fixer panel
    await P.ev(`document.querySelector('.stdesk-char-notice-link').click(); 'ok'`);
    const openedFixer = await until(() => panelView().then(v => v?.url.includes('card-image-fixer')), 12000);
    check('43.3 clicking "Find a new one" opens Card Image Fixer panel', !!openedFixer);
    await P.ev(`${L}.querySelector('[data-guide="layout-addons"]').click(); 'ok'`);
    await sleep(100);
    await P.ev(`${L}.querySelector('[data-addon-id="card-image-fixer"]')?.click(); 'ok'`);
    await sleep(300);

    // Tracked card with cached update
    await openCharForm(TRACKED_FILE);
    const trk = await until(() => P.ev(`(() => {
        const btn = document.querySelector('.stdesk-char-addon-btn[data-ext-id="card-tracker"]');
        const badge = document.querySelector('.stdesk-avatar-badge');
        return btn ? { amber: btn.classList.contains('stdesk-amber'), title: btn.title, hasBadge: !!badge } : false;
    })()`), 10000);
    check('43.2 tracked card with cached update shows amber Card Tracker button and no ! badge', !!trk && trk.amber && !trk.hasBadge, JSON.stringify(trk));

    // Click Card Tracker button -> opens Card Tracker panel
    await P.ev(`document.querySelector('.stdesk-char-addon-btn[data-ext-id="card-tracker"]').click(); 'ok'`);
    const openedTracker = await until(() => panelView().then(v => v?.url.includes('card-tracker')), 12000);
    check('43.2 clicking Card Tracker button opens Card Tracker panel', !!openedTracker);

    // Healthy unlinked card -> nothing injected
    await openCharForm(HEALTHY_FILE);
    await sleep(400);
    const hlt = await P.ev(`document.querySelectorAll('[data-stdesk-part="char-addons"]').length`);
    check('43.2 & 43.3 healthy unlinked card shows zero buttons and zero banner', hlt === 0, String(hlt));

    // 6. Turn both add-ons OFF -> zero DOM anywhere
    await a.launcher.ev(`await D.extSetEnabled('card-image-fixer', false); await D.extSetEnabled('card-tracker', false); 'ok'`);
    const cleaned = await until(() => P.ev(`(() => ({
        addonsHidden: ${L}.querySelector('[data-guide="layout-addons"]').hidden,
        charNodes: document.querySelectorAll('[data-stdesk-part="char-addons"]').length,
        badgeHosts: document.querySelectorAll('[data-stdesk-badge-host]').length,
    }))()`).then(r => r.addonsHidden && r.charNodes === 0 && r.badgeHosts === 0 && r), 15000);
    const cleanedBar = await until(() => bar.ev(`document.querySelector('#btnPanel').hidden`), 10000);
    check('Off means off: turning both add-ons off leaves zero DOM and hides both buttons', !!cleaned && !!cleanedBar, JSON.stringify({ cleaned, cleanedBar }));

    P.close();
    bar.close();
} catch (e) {
    check('ran to the end', false, e?.stack || String(e));
} finally {
    if (a) await a.quit().catch(() => {});
    cleanTestCards();
}
keep();
finish();
