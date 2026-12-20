// Layout (Batch 15): left strip with SillyTavern's icons and names, quick bar
// above the chat (Connection, Model, Preset, Persona, Lorebooks), readable
// menus, message buttons on hover with names, "to the end", drawers beside
// the chat (draggable remembered width, one at a time, a second pinned on the
// right), the body class + CSS for SillyTavern's own drawers, off removes
// everything, and each look-changing SillyTavern feature that cannot work is
// said once and the page is left alone. Needs ST_CLONE (throwaway) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, addLorebook } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const DATA = path.join(RUNS, 'pluslayout');
const USER = path.join(CLONE, 'data', 'default-user');
const CLONE_SETTINGS = path.join(USER, 'settings.json');
const OPENAI_DIR = path.join(USER, 'OpenAI Settings');
const AVATARS_DIR = path.join(USER, 'User Avatars');
const WORLDS_DIR = path.join(USER, 'worlds');
const TEST_PRESET = 'Layout test preset';
const TEST_AVATAR = 'user-test.png';
const hadSettings = fs.existsSync(CLONE_SETTINGS) ? fs.readFileSync(CLONE_SETTINGS) : null;
skipWelcome(CLONE);

const snapDir = dir => {
    const m = new Map();
    try { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (fs.statSync(p).isFile()) m.set(f, fs.readFileSync(p)); } } catch { /* none */ }
    return m;
};
const restoreDir = (dir, before) => {
    try {
        for (const f of fs.readdirSync(dir)) if (!before.has(f)) { try { fs.unlinkSync(path.join(dir, f)); } catch { /* gone */ } }
        for (const [f, buf] of before) fs.writeFileSync(path.join(dir, f), buf);
    } catch { /* none */ }
};
const openaiBefore = snapDir(OPENAI_DIR);
const avatarsBefore = snapDir(AVATARS_DIR);
const worldsBefore = snapDir(WORLDS_DIR);

// A second OpenAI preset, a second persona avatar, two Connection Manager
// profiles and a clean look state, so the test starts from a known place.
// (OpenAI-source profiles, so applying them stays local and fast.)
const defaultPreset = path.join(OPENAI_DIR, 'Default.json');
if (fs.existsSync(defaultPreset)) fs.copyFileSync(defaultPreset, path.join(OPENAI_DIR, TEST_PRESET + '.json'));
const defaultAvatar = path.join(AVATARS_DIR, 'user-default.png');
if (fs.existsSync(defaultAvatar)) fs.copyFileSync(defaultAvatar, path.join(AVATARS_DIR, TEST_AVATAR));
try {
    const s = JSON.parse(fs.readFileSync(CLONE_SETTINGS, 'utf8'));
    s.extension_settings = s.extension_settings || {};
    const cm = s.extension_settings.connectionManager && typeof s.extension_settings.connectionManager === 'object'
        ? s.extension_settings.connectionManager : { selectedProfile: '', profiles: [] };
    cm.profiles = (Array.isArray(cm.profiles) ? cm.profiles : []).filter(p => !String(p.id || '').startsWith('layout-test-'));
    for (const [id, name, model] of [['layout-test-a', 'Layout test A', 'gpt-5.6-terra'], ['layout-test-b', 'Layout test B', 'gpt-6.1-sol']]) {
        cm.profiles.push({ id, name, mode: 'cc', api: 'openai', model, preset: TEST_PRESET });
    }
    cm.selectedProfile = '';
    s.extension_settings.connectionManager = cm;
    delete s.extension_settings['Guinevere-UI-Extension'];
    s.world_info = { ...(s.world_info || {}), globalSelect: [] };
    if (s.accountStorage && typeof s.accountStorage === 'object') { delete s.accountStorage.NavLockOn; delete s.accountStorage.LNavLockOn; }
    s.power_user = s.power_user || {};
    Object.assign(s.power_user, { custom_css: '', custom_css_enabled: true, movingUI: false, waifuMode: false });
    s.power_user.personas = { ...(s.power_user.personas || {}), [TEST_AVATAR]: 'Layout Persona' };
    fs.writeFileSync(CLONE_SETTINGS, JSON.stringify(s, null, 4));
} catch (e) { console.log('Clone settings setup failed:', e.message); }

const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
const until = async (fn, ms = 15000, step = 100) => {
    const end = Date.now() + ms;
    let r = null;
    while (Date.now() < end) {
        r = await Promise.resolve().then(fn).catch(() => null);
        if (r) return r;
        await sleep(step);
    }
    return r;
};

let a, P;
let fail = 0;
const passFail = () => {};
try {
    a = await launch({
        name: 'pluslayout',
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    const evA = async e => {
        const r = await P.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true, includeCommandLineAPI: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };
    const status = async () => a.main.ev(`(() => {
        const kit = require(${KIT});
        const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123'));
        return wc ? kit.status(wc) : null;
    })()`);
    const setPlus = async on => {
        await a.launcher.ev(`await D.saveSettings({ plus: ${on} }); 'ok'`);
        await until(() => evA(`document.body.classList.contains('stdesk-plus-layout') === ${on} && !!document.querySelector('[data-stdesk-part="layout"]') === ${on}`), 8000, 80);
    };
    const mouseMove = (x, y) => P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    const mousePress = (x, y) => P.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    const mouseRelease = (x, y) => P.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });

    // Wait for SillyTavern to be ready, with the layout part on.
    await until(() => evA(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (SillyTavern.getContext().getWorldInfoNames()?.length || 0) > 0 && !document.querySelector('.splash-screen')`), 90000, 250);
    await evA(`(() => { for (const id of ['NavLockOn', 'LNavLockOn']) { try { SillyTavern.getContext().accountStorage.removeItem(id); } catch { /* none */ } } const c = SillyTavern.getContext(); for (const sel of ['#lm_button_panel_pin', '#WI_panel_pin']) { const el = document.querySelector(sel); if (el) el.checked = false; } c.powerUserSettings.personas['${TEST_AVATAR}'] = 'Layout Persona'; return 'ok'; })()`);
    await sleep(600);
    await openTestChat(P, 40);
    await addLorebook(P);
    await sleep(1200);
    const ready = await until(() => evA(`document.body.classList.contains('stdesk-plus-layout') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && document.querySelectorAll('#chat > .mes').length >= 40`), 15000);
    const st0 = await status();
    check('layout part on for SillyTavern+ without a reload', !!ready && st0?.layout === 'on', JSON.stringify(st0));

    // ---- 15.1: left strip with SillyTavern icons and names in order ----
    const strip = await evA(`(() => {
        const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const rows = [...root.querySelectorAll('.rail .row')];
        return {
            keys: rows.map(r => r.dataset.panel),
            names: rows.map(r => r.querySelector('.row-name')?.textContent.trim()),
            icons: rows.map(r => !!r.querySelector('.row-icon')),
            namesVisible: rows.map(r => (r.querySelector('.row-name')?.getBoundingClientRect().width || 0) > 4),
            railW: Math.round(root.querySelector('.rail').getBoundingClientRect().width),
            topIconsHidden: getComputedStyle(document.querySelector('#top-settings-holder .drawer-toggle')).display === 'none',
        };
    })()`);
    check('strip order and names: Characters, Persona, Connection, Presets, Formatting, Lorebooks, Extensions, Background, Settings',
        JSON.stringify(strip.keys) === JSON.stringify(['characters', 'persona', 'connection', 'presets', 'formatting', 'lorebooks', 'extensions', 'background', 'settings'])
        && JSON.stringify(strip.names) === JSON.stringify(['Characters', 'Persona', 'Connection', 'Presets', 'Formatting', 'Lorebooks', 'Extensions', 'Background', 'Settings']),
        JSON.stringify({ keys: strip.keys, names: strip.names }));
    check('strip shows SillyTavern icons and names at 1280; SillyTavern\'s own top icons are hidden',
        strip.icons.every(Boolean) && strip.namesVisible.every(Boolean) && strip.railW >= 144 && strip.railW <= 152 && strip.topIconsHidden,
        JSON.stringify(strip));

    const rowClick = (panel, what = '.row-btn') => evA(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; const row = root.querySelector('.rail .row[data-panel="${panel}"]'); if (!row) throw new Error('no row ${panel}'); row.querySelector('${what}').click(); return 'ok'; })()`);
    const waitOpen = (id, on = true, ms = 4000) => until(() => evA(`document.querySelector('${id}')?.classList.contains('openDrawer') === ${on}`), ms, 30);

    await P.send('Emulation.setDeviceMetricsOverride', { width: 820, height: 766, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    const narrow = await evA(`(() => {
        const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const rows = [...root.querySelectorAll('.rail .row')];
        const railB = root.querySelector('.rail').getBoundingClientRect();
        const firstIcon = rows[0].querySelector('.row-icon').getBoundingClientRect();
        const sheldB = document.querySelector('#sheld').getBoundingClientRect();
        return { innerW: innerWidth, innerH: innerHeight, railW: Math.round(railB.width), railH: Math.round(railB.height), iconInRail: firstIcon.width > 4 && firstIcon.top >= 0 && firstIcon.bottom <= railB.bottom, namesShown: rows.filter(r => (r.querySelector('.row-name')?.getBoundingClientRect().width || 0) > 1).length, icons: rows.filter(r => (r.querySelector('.row-icon')?.getBoundingClientRect().width || 0) > 4).length, chatX: Math.round(sheldB.x), chatW: Math.round(sheldB.width) };
    })()`);
    check('below 900px the strip shows only the icons (52px wide), full height, and the chat stays beside it',
        narrow.innerW === 820 && narrow.railW >= 48 && narrow.railW <= 56 && narrow.namesShown === 0 && narrow.icons === 9
        && narrow.railH >= narrow.innerH - 2 && narrow.iconInRail && narrow.chatX >= narrow.railW - 2 && narrow.chatX <= narrow.railW + 2 && narrow.chatW <= 820 - narrow.railW + 2,
        JSON.stringify(narrow));
    await rowClick('characters');
    await waitOpen('#right-nav-panel');
    await sleep(120);
    const narrowDrawer = await evA(`(() => {
        const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const railW = Math.round(root.querySelector('.rail').getBoundingClientRect().width);
        const r = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width), right: Math.round(b.right) }; };
        return { railW, drawer: r(document.querySelector('#right-nav-panel')), chat: r(document.querySelector('#sheld')) };
    })()`);
    check('at 820px an open drawer stays beside the chat, not over it (not full width)',
        narrowDrawer.drawer.x >= narrowDrawer.railW - 1 && narrowDrawer.drawer.right <= narrowDrawer.chat.x + 1 && narrowDrawer.drawer.w < 500 && narrowDrawer.chat.x >= narrowDrawer.railW + narrowDrawer.drawer.w - 1,
        JSON.stringify(narrowDrawer));
    await rowClick('characters');
    await waitOpen('#right-nav-panel', false);
    await P.send('Emulation.clearDeviceMetricsOverride');
    await sleep(200);

    const geom = () => evA(`(() => {
        const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; };
        const root = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        return {
            rail: root ? Math.round(root.querySelector('.rail').getBoundingClientRect().width) : 0,
            chat: r(document.querySelector('#chat')),
            draws: ['#right-nav-panel', '#PersonaManagement', '#rm_api_block', '#left-nav-panel', '#AdvancedFormatting', '#WorldInfo', '#rm_extensions_block', '#Backgrounds', '#user-settings-block'].map(sel => ({ sel, open: document.querySelector(sel)?.classList.contains('openDrawer'), pinned: document.querySelector(sel)?.classList.contains('stdesk-layout-pinned'), r: r(document.querySelector(sel)) })),
        };
    })()`);

    // ---- 15.1: drawers beside the chat, one at a time, pinned second on the right ----
    await rowClick('characters');
    const charsOpen = await waitOpen('#right-nav-panel');
    let g = await geom();
    const ch = g.draws[0];
    check('Characters opens SillyTavern\'s own drawer beside the chat, over none of it',
        charsOpen && ch.open && ch.r.x >= g.rail - 1 && ch.r.right <= g.chat.x + 1 && ch.r.w >= 240 && ch.r.h > 500 && g.chat.w > 300,
        JSON.stringify({ ch, chat: g.chat, rail: g.rail }));

    await rowClick('lorebooks');
    const loreOpen = await waitOpen('#WorldInfo');
    await waitOpen('#right-nav-panel', false);
    g = await geom();
    const openCount = g.draws.filter(d => d.open).length;
    const lo = g.draws.find(d => d.sel === '#WorldInfo');
    check('opening a second drawer closes the first (one at a time), also beside the chat',
        loreOpen && openCount === 1 && lo.open && lo.r.x >= g.rail - 1 && lo.r.right <= g.chat.x + 1 && lo.r.h > 500,
        JSON.stringify({ openCount, lo, chat: g.chat }));

    await rowClick('persona');
    await waitOpen('#PersonaManagement');
    await rowClick('persona', '.row-pin');
    const pinnedNow = await until(() => evA(`(() => { const el = document.querySelector('#PersonaManagement'); return el.classList.contains('stdesk-layout-pinned') && el.classList.contains('pinnedOpen') && !document.querySelector('#WorldInfo').classList.contains('openDrawer'); })()`), 5000, 40);
    g = await geom();
    const pe = g.draws.find(d => d.sel === '#PersonaManagement');
    check('pin moves a drawer to the right, freeing the left side', !!pinnedNow && pe.pinned && pe.open && pe.r.x >= g.chat.right - 1 && pe.r.w >= 240, JSON.stringify({ pe, chat: g.chat }));

    await rowClick('lorebooks');
    const bothOpen = await until(() => evA(`document.querySelector('#WorldInfo')?.classList.contains('openDrawer') && document.querySelector('#PersonaManagement')?.classList.contains('openDrawer')`), 5000, 40);
    await sleep(100);
    g = await geom();
    const lo2 = g.draws.find(d => d.sel === '#WorldInfo');
    const pe2 = g.draws.find(d => d.sel === '#PersonaManagement');
    check('a second drawer opens on the left while the pinned one stays on the right; chat remains between them',
        !!bothOpen && lo2.open && !lo2.pinned && lo2.r.x >= g.rail - 1 && lo2.r.right <= g.chat.x + 1 && pe2.pinned && pe2.open && g.chat.right <= pe2.r.x + 1 && g.chat.w > 120,
        JSON.stringify({ lo2, pe2, chat: g.chat }));

    await rowClick('persona', '.row-pin'); // unpin: goes back to the left, closing the left one
    const unpinned = await until(() => evA(`(() => { const el = document.querySelector('#PersonaManagement'); return el.classList.contains('openDrawer') && !el.classList.contains('stdesk-layout-pinned') && !document.querySelector('#WorldInfo').classList.contains('openDrawer') && !document.querySelector('#top-settings-holder .drawer-content.pinnedOpen'); })()`), 5000, 40);
    g = await geom();
    const pe3 = g.draws.find(d => d.sel === '#PersonaManagement');
    check('unpinning returns it to the left and closes the left one; pinned state cleaned', !!unpinned && pe3.open && !pe3.pinned && pe3.r.right <= g.chat.x + 1 && g.chat.x >= g.rail + pe3.r.w - 1, JSON.stringify({ pe3, chat: g.chat, rail: g.rail }));

    await rowClick('persona');
    await waitOpen('#PersonaManagement', false);
    g = await geom();
    check('clicking the strip icon again closes the drawer', g.draws.every(d => !d.open));

    // ---- 15.1: drawer width draggable and remembered ----
    await rowClick('lorebooks');
    await waitOpen('#WorldInfo');
    await sleep(120);
    g = await geom();
    const loW0 = g.draws.find(d => d.sel === '#WorldInfo').r.w;
    const handle = await evA(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; const h = root.querySelector('.resize-handle.left'); const b = h.getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), w: Math.round(b.width), hidden: h.hidden }; })()`);
    await mouseMove(handle.x, handle.y);
    await mousePress(handle.x, handle.y);
    for (let i = 1; i <= 6; i++) { await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handle.x + i * 15, y: handle.y, button: 'left', buttons: 1 }); await sleep(20); }
    await mouseRelease(handle.x + 90, handle.y);
    await sleep(200);
    g = await geom();
    const loW1 = g.draws.find(d => d.sel === '#WorldInfo').r.w;
    const stored1 = await evA(`localStorage.getItem('stdesk-layout.dockWidth')`);
    check('dragging the drawer edge resizes it and saves the width', !handle.hidden && loW1 >= loW0 + 60 && loW1 <= loW0 + 120 && Number(stored1) === loW1 && g.chat.x === g.rail + loW1,
        JSON.stringify({ handle, loW0, loW1, stored1, chat: g.chat, rail: g.rail }));
    await rowClick('lorebooks');
    await waitOpen('#WorldInfo', false);
    await rowClick('lorebooks');
    await waitOpen('#WorldInfo');
    await sleep(120);
    g = await geom();
    check('the dragged width is remembered when the drawer opens again', g.draws.find(d => d.sel === '#WorldInfo').r.w === loW1, JSON.stringify({ now: g.draws.find(d => d.sel === '#WorldInfo').r.w, loW1 }));
    await rowClick('lorebooks');
    await waitOpen('#WorldInfo', false);

    // ---- 15.2: quick bar ----
    const quick = await evA(`(() => {
        const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot;
        const t = s => root.querySelector(s)?.textContent.trim() || '';
        const chips = {};
        for (const c of root.querySelectorAll('.quick .chip')) chips[c.dataset.chip] = c.textContent.trim();
        return { char: t('.quick-char'), chat: t('.quick-chat'), chips, bar: root.querySelector('.quick').getBoundingClientRect().toJSON() };
    })()`);
    check('quick bar above the chat shows character and chat name, then Connection, Model, Preset, Persona, Lorebooks',
        quick.char === 'Seraphina' && quick.chat.startsWith('Seraphina - ') && ['connection', 'model', 'preset', 'persona', 'lorebooks'].every(k => k in quick.chips)
        && quick.chips.preset === 'Default' && quick.chips.lorebooks === 'Lorebooks (0)'
        && Math.round(quick.bar.y) === 0 && quick.bar.height >= 30,
        JSON.stringify(quick));

    const chipClick = chip => evA(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; root.querySelector('.quick .chip[data-chip="${chip}"]').click(); return 'ok'; })()`);
    const menuItems = () => evA(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; const m = root.querySelector('.menu'); return { hidden: m.hidden, items: [...m.querySelectorAll('.menu-item')].map(b => ({ text: b.textContent.trim(), value: b.dataset.value, active: b.classList.contains('active') })) }; })()`);
    const clickMenuItem = value => evA(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; const b = root.querySelector('.menu .menu-item[data-value="${value}"]'); if (!b) throw new Error('no item ${value}'); b.click(); return 'ok'; })()`);
    const chipText = chip => evA(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.quick .chip[data-chip="${chip}"]').textContent.trim()`);

    // Preset first (the model and connection have not been changed yet, so
    // the current preset has no unsaved changes): opens the SillyTavern+
    // picker on the chip, choosing one applies it (2 clicks)
    await chipClick('preset');
    const pickerOpen = await until(() => evA(`(() => { const h = document.querySelector('[data-stdesk-part="presets"]'); const o = h?.shadowRoot?.querySelector('.overlay'); return !!o && !o.hidden && [...h.shadowRoot.querySelectorAll('.row')].some(r => r.dataset.name === '${TEST_PRESET}'); })()`), 5000, 80);
    const presetHint = await evA(`(() => { const h = document.querySelector('[data-stdesk-part="presets"]'); const chip = document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.quick .chip[data-chip="preset"]').getBoundingClientRect(); const panel = h?.shadowRoot?.querySelector('.panel')?.getBoundingClientRect(); return { chip: { x: Math.round(chip.x), y: Math.round(chip.y), bottom: Math.round(chip.bottom) }, panel: panel ? { x: Math.round(panel.x), y: Math.round(panel.y), w: Math.round(panel.width), h: Math.round(panel.height) } : null }; })()`);
    await evA(`(() => { const h = document.querySelector('[data-stdesk-part="presets"]'); const row = [...h.shadowRoot.querySelectorAll('.row')].find(r => r.dataset.name === '${TEST_PRESET}'); row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })); return 'ok'; })()`);
    const presetApplied = await until(() => evA(`SillyTavern.getContext().getPresetManager('openai').getSelectedPresetName() === '${TEST_PRESET}'`), 8000, 100);
    const presetChip = await chipText('preset');
    check('Preset chip opens the SillyTavern+ picker and switches in 2 clicks', !!pickerOpen && !!presetApplied && presetChip === TEST_PRESET && !!presetHint.panel && Math.abs(presetHint.panel.x - presetHint.chip.x) < 300,
        JSON.stringify({ pickerOpen, presetApplied, presetChip, presetHint }));

    // Model: list, switch in 2 clicks
    const modelBefore = await evA(`SillyTavern.getContext().getChatCompletionModel()`);
    const mLabel0 = await chipText('model');
    await chipClick('model');
    const mm = await menuItems();
    await clickMenuItem('gpt-6.1-sol');
    const modelChanged = await until(() => evA(`SillyTavern.getContext().getChatCompletionModel() === 'gpt-6.1-sol'`), 3000, 60);
    check('Model chip lists SillyTavern\'s models and switches in 2 clicks', !mm.hidden && mm.items.length >= 50 && mm.items.some(i => i.value === 'gpt-6.1-sol') && !!modelChanged && (await chipText('model')).includes('gpt-6.1-sol'),
        JSON.stringify({ before: modelBefore, label: mLabel0, items: mm.items.length, now: await chipText('model') }));

    // Connection: profiles list, switch in 2 clicks
    const cmBefore = await evA(`SillyTavern.getContext().extensionSettings.connectionManager.profiles.map(p => p.name)`);
    await chipClick('connection');
    const cmMenu = await menuItems();
    await clickMenuItem('layout-test-a');
    const connA = await until(() => evA(`SillyTavern.getContext().extensionSettings.connectionManager.selectedProfile === 'layout-test-a'`), 6000, 80);
    const chipA = await chipText('connection');
    await chipClick('connection');
    await clickMenuItem('layout-test-b');
    const connB = await until(() => evA(`SillyTavern.getContext().extensionSettings.connectionManager.selectedProfile === 'layout-test-b'`), 6000, 80);
    const chipB = await chipText('connection');
    const connModel = await evA(`SillyTavern.getContext().getChatCompletionModel()`);
    check('Connection chip lists Connection Manager profiles and switches in 2 clicks', cmBefore.includes('Layout test A') && cmBefore.includes('Layout test B') && !cmMenu.hidden && cmMenu.items.some(i => i.text.includes('Layout test A')) && !!connA && chipA.includes('Layout test A') && !!connB && chipB.includes('Layout test B') && connModel === 'gpt-6.1-sol',
        JSON.stringify({ cmBefore, menu: cmMenu.items.map(i => i.text), connA, connB, chipA, chipB, connModel }));

    // Persona: list, switch in 2 clicks
    await chipClick('persona');
    const pm = await menuItems();
    const pickPersona = await evA(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; const b = [...root.querySelectorAll('.menu .menu-item')].find(x => x.textContent.trim().includes('Layout Persona')); if (!b) throw new Error('no persona item'); b.click(); return b.dataset.value; })()`);
    const personaChanged = await until(() => evA(`(async () => (await import('/scripts/personas.js')).user_avatar === '${TEST_AVATAR}')()`), 5000, 100);
    const personaChip = await until(() => evA(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.quick .chip[data-chip="persona"]').textContent.trim() === 'Layout Persona'`), 3000, 80);
    check('Persona chip lists SillyTavern personas and switches in 2 clicks', !pm.hidden && pm.items.some(i => i.text.includes('Layout Persona')) && !!personaChanged && !!personaChip,
        JSON.stringify({ items: pm.items.map(i => i.text), pickPersona, personaChanged, personaChip }));

    // Lorebooks: list with state, toggle (2 clicks), count on the chip
    await chipClick('lorebooks');
    const lm = await menuItems();
    await clickMenuItem('Desktop test lore');
    const loreOn = await until(() => evA(`(async () => { const c = SillyTavern.getContext(); const wi = await import('/scripts/world-info.js'); return [...document.querySelector('#world_info').selectedOptions].some(o => o.text === 'Desktop test lore') && (wi.selected_world_info || []).includes('Desktop test lore'); })()`), 4000, 80);
    const loreChip1 = await chipText('lorebooks');
    await clickMenuItem('Desktop test lore');
    const loreOff = await until(() => evA(`(async () => { const wi = await import('/scripts/world-info.js'); return ![...document.querySelector('#world_info').selectedOptions].some(o => o.text === 'Desktop test lore') && !(wi.selected_world_info || []).includes('Desktop test lore'); })()`), 4000, 80);
    const loreChip0 = await chipText('lorebooks');
    await evA(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 'ok'`);
    await sleep(100);
    const loreMenuClosed = await evA(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.menu').hidden`);
    check('Lorebooks chip lists lorebooks and toggles them in 2 clicks with the active count',
        !lm.hidden && lm.items.some(i => i.text.includes('Desktop test lore')) && lm.items.some(i => i.text.includes('Eldoria')) && !!loreOn && loreChip1 === 'Lorebooks (1)' && !!loreOff && loreChip0 === 'Lorebooks (0)' && loreMenuClosed === true,
        JSON.stringify({ items: lm.items.map(i => i.text), loreOn, loreChip1, loreOff, loreChip0, loreMenuClosed }));

    // ---- 15.3: readable groups and names in the two menus beside the text box ----
    const optBtn = await evA(`(() => { const b = document.querySelector('#options_button').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
    await mouseMove(optBtn.x, optBtn.y);
    await sleep(80);
    await mousePress(optBtn.x, optBtn.y);
    await mouseRelease(optBtn.x, optBtn.y);
    await sleep(250);
    const optMenu = await evA(`(() => {
        const menu = document.querySelector('#options');
        const groups = [...menu.querySelectorAll('.options-content .stdesk-layout-group')].map(g => g.textContent.trim());
        const item = document.querySelector('#option_toggle_AN');
        const itemI = document.querySelector('#option_delete_mes');
        return { shown: getComputedStyle(menu).display !== 'none', groups, opacity: item ? getComputedStyle(item).opacity : null, opacity2: itemI ? getComputedStyle(itemI).opacity : null, font: item ? parseFloat(getComputedStyle(item).fontSize) : 0 };
    })()`);
    await mousePress(optBtn.x, optBtn.y);
    await mouseRelease(optBtn.x, optBtn.y);
    await sleep(150);
    check('options menu has readable groups and names (Chat, Message, Tools), full opacity', optMenu.shown && JSON.stringify(optMenu.groups) === JSON.stringify(['Tools', 'Chat', 'Message']) && optMenu.opacity === '1' && optMenu.opacity2 === '1' && optMenu.font >= 13,
        JSON.stringify(optMenu));
    await mouseMove(2, 2);
    await sleep(150);

    await evA(`document.querySelector('#extensionsMenuButton').click(); 'ok'`);
    await sleep(250);
    const extMenu = await evA(`(() => {
        const menu = document.querySelector('#extensionsMenu');
        const item = [...menu.querySelectorAll('.extension_container > div')].find(el => getComputedStyle(el).display !== 'none');
        return { shown: getComputedStyle(menu).display !== 'none', before: getComputedStyle(menu, '::before').content, opacity: item ? getComputedStyle(item).opacity : null, text: item ? item.textContent.trim() : '' };
    })()`);
    await evA(`document.querySelector('#extensionsMenuButton').click(); 'ok'`);
    await sleep(150);
    check('extensions menu has a readable heading and names at full opacity', extMenu.shown && /Extensions/.test(extMenu.before) && extMenu.opacity === '1' && extMenu.text.length > 0,
        JSON.stringify(extMenu));

    // ---- 15.3: message buttons on hover with their names ----
    await mouseMove(2, 2);
    await sleep(150);
    const beforeHover = await evA(`(() => {
        const mes = [...document.querySelectorAll('#chat > .mes')].find(m => { const r = m.getBoundingClientRect(); return r.top >= 40 && r.bottom <= innerHeight - 80; });
        const b = mes.getBoundingClientRect();
        return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), extra: getComputedStyle(mes.querySelector('.extraMesButtons')).display, hint: getComputedStyle(mes.querySelector('.extraMesButtonsHint')).display };
    })()`);
    await mouseMove(beforeHover.x, beforeHover.y);
    await sleep(200);
    const onHover = await evA(`(() => {
        const mes = [...document.querySelectorAll('#chat > .mes')].find(m => { const r = m.getBoundingClientRect(); return r.top >= 40 && r.bottom <= innerHeight - 80; });
        const extra = mes.querySelector('.extraMesButtons');
        const copy = mes.querySelector('.mes_copy');
        const b = copy.getBoundingClientRect();
        return { extra: getComputedStyle(extra).display, hint: getComputedStyle(mes.querySelector('.extraMesButtonsHint')).display, copy: { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } };
    })()`);
    await mouseMove(onHover.copy.x, onHover.copy.y);
    await sleep(250);
    const labelOnHover = await evA(`(() => {
        const mes = [...document.querySelectorAll('#chat > .mes')].find(m => { const r = m.getBoundingClientRect(); return r.top >= 40 && r.bottom <= innerHeight - 80; });
        const copy = mes.querySelector('.mes_copy');
        const after = getComputedStyle(copy, '::after');
        return { content: after.content, display: after.display, opacity: getComputedStyle(copy).opacity };
    })()`);
    await mouseMove(2, 2);
    await sleep(120);
    check('message buttons show on hover (in place of the ellipsis) and each button shows its name on hover',
        beforeHover.extra === 'none' && onHover.extra !== 'none' && onHover.hint === 'none' && /Copy/.test(labelOnHover.content) && labelOnHover.opacity === '1',
        JSON.stringify({ beforeHover, onHover, labelOnHover }));

    // ---- 15.3: "to the end" button when scrolled up ----
    const chatScroll = await evA(`(() => { const c = document.querySelector('#chat'); return { scrollH: c.scrollHeight, clientH: c.clientHeight, top: c.scrollTop }; })()`);
    await evA(`(() => { const c = document.querySelector('#chat'); c.scrollTop = 0; c.dispatchEvent(new Event('scroll')); return 'ok'; })()`);
    await sleep(250);
    const endBtn = await evA(`(() => { const root = document.querySelector('[data-stdesk-part="layout"]').shadowRoot; const b = root.querySelector('.scroll-end'); const r = b.getBoundingClientRect(); return { hidden: b.hidden, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) }; })()`);
    await evA(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.scroll-end').click(); 'ok'`);
    const atEnd = await until(() => evA(`(() => { const c = document.querySelector('#chat'); return c.scrollTop + c.clientHeight >= c.scrollHeight - 12; })()`), 4000, 80);
    await sleep(200);
    const endHidden = await evA(`document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('.scroll-end').hidden`);
    check('"to the end" shows when scrolled up and returns the chat to the end', chatScroll.scrollH > chatScroll.clientH && !endBtn.hidden && endBtn.w > 20 && endBtn.h > 20 && !!atEnd && endHidden === true,
        JSON.stringify({ chatScroll, endBtn, atEnd, endHidden }));

    // ---- 15.4: off removes the class, the CSS and our elements; on puts them back ----
    await setPlus(false);
    const offState = await evA(`(() => ({
        body: document.body.classList.contains('stdesk-plus-layout'),
        host: !!document.querySelector('[data-stdesk-part="layout"]'),
        groups: document.querySelectorAll('.stdesk-layout-group').length,
        topIconsShown: getComputedStyle(document.querySelector('#top-settings-holder .drawer-toggle')).display !== 'none',
        drawerPos: getComputedStyle(document.querySelector('#PersonaManagement')).position,
        varLeft: document.body.style.getPropertyValue('--stdesk-layout-dock'),
        varRight: document.body.style.getPropertyValue('--stdesk-layout-right'),
    }))()`);
    const offStatus = await status();
    check('off removes the body class, our elements and CSS: SillyTavern page is back to its own look', !offState.body && !offState.host && offState.groups === 0 && offState.topIconsShown && offState.drawerPos === 'absolute' && !offState.varLeft && !offState.varRight && offStatus?.layout === 'off',
        JSON.stringify({ offState, offStatus }));

    // Drawer speed: SillyTavern's own toggle (layout off) vs our strip (layout on).
    const measurePersona = mode => evA(`(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const toggle = document.querySelector('#persona-management-button .drawer-toggle');
        const el = document.querySelector('#PersonaManagement');
        const root = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const times = [];
        for (let i = 0; i < 7; i++) {
            if (el.classList.contains('openDrawer')) { toggle.click(); await wait(60); while (el.classList.contains('openDrawer')) await wait(10); }
            const t0 = performance.now();
            if ('${mode}' === 'on') root.querySelector('.rail .row[data-panel="persona"] .row-btn').click(); else toggle.click();
            let frames = 0;
            while (!el.classList.contains('openDrawer') && frames++ < 120) await new Promise(r => requestAnimationFrame(r));
            const tOpen = performance.now() - t0;
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const tPaint = performance.now() - t0;
            times.push({ open: tOpen, paint: tPaint });
            toggle.click();
            await wait(50);
            while (el.classList.contains('openDrawer')) await wait(10);
        }
        const med = k => times.map(x => x[k]).sort((a, b) => a - b)[3];
        return { open: med('open'), paint: med('paint') };
    })()`);
    // Ensure all drawers are closed after turning off.
    await evA(`(() => { for (const el of document.querySelectorAll('.openDrawer')) { const t = el.closest('.drawer')?.querySelector('.drawer-toggle'); if (t) t.click(); } return 'ok'; })()`);
    await sleep(300);
    await evA(`(() => { document.querySelector('#persona-management-button .drawer-toggle').click(); return 'ok'; })()`);
    await sleep(400);
    const offDrawer = await evA(`(() => { const el = document.querySelector('#PersonaManagement'); const r = el.getBoundingClientRect(); return { open: el.classList.contains('openDrawer'), x: Math.round(r.x), w: Math.round(r.width), pos: getComputedStyle(el).position }; })()`);
    await evA(`document.querySelector('#persona-management-button .drawer-toggle').click(); 'ok'`);
    await sleep(350);
    check('with layout off, SillyTavern drawers open in their own place as before', offDrawer.open && offDrawer.pos === 'absolute' && offDrawer.x === 320 && offDrawer.w === 640, JSON.stringify(offDrawer));
    const speedOff = await measurePersona('off');
    await setPlus(true);
    await until(() => evA(`document.body.classList.contains('stdesk-plus-layout')`), 6000, 80);
    const speedOn = await measurePersona('on');
    check('drawers open as fast with the layout as SillyTavern does today (measured)',
        speedOn.open <= speedOff.open + 20 && speedOn.paint <= speedOff.paint + 35 && speedOn.open < 100,
        JSON.stringify({ speedOff, speedOn }));

    // ---- 15.5: look-changers that cannot work say why once and leave the page alone ----
    const conflicts = [
        { name: 'Moonlit Echoes theme', set: `SillyTavern.getContext().powerUserSettings.theme = 'Moonlit Echoes'; 'ok'`, clear: `SillyTavern.getContext().powerUserSettings.theme = 'Dark Lite'; 'ok'`, reason: 'Moonlit Echoes' },
        { name: 'Guinevere UI extension', set: `SillyTavern.getContext().extensionSettings['Guinevere-UI-Extension'] = { enabled: true }; 'ok'`, clear: `delete SillyTavern.getContext().extensionSettings['Guinevere-UI-Extension']; 'ok'`, reason: 'Guinevere' },
        { name: 'seeker', set: `document.body.classList.add('seeker'); 'ok'`, clear: `document.body.classList.remove('seeker'); 'ok'`, reason: 'seeker' },
        { name: 'movable UI', set: `SillyTavern.getContext().powerUserSettings.movingUI = true; 'ok'`, clear: `SillyTavern.getContext().powerUserSettings.movingUI = false; 'ok'`, reason: 'movable UI' },
        { name: 'pinned panels', set: `document.querySelector('#lm_button_panel_pin').checked = true; 'ok'`, clear: `document.querySelector('#lm_button_panel_pin').checked = false; 'ok'`, reason: 'pinned' },
        { name: 'custom CSS', set: `(() => { const pu = SillyTavern.getContext().powerUserSettings; pu.custom_css = 'body { outline: 1px solid red; }'; pu.custom_css_enabled = true; return 'ok'; })()`, clear: `(() => { const pu = SillyTavern.getContext().powerUserSettings; pu.custom_css = ''; return 'ok'; })()`, reason: 'custom CSS' },
        { name: 'visual novel mode', set: `SillyTavern.getContext().powerUserSettings.waifuMode = true; 'ok'`, clear: `SillyTavern.getContext().powerUserSettings.waifuMode = false; 'ok'`, reason: 'visual novel' },
    ];
    const origTheme = await evA(`SillyTavern.getContext().powerUserSettings.theme`);
    conflicts[0].clear = `SillyTavern.getContext().powerUserSettings.theme = ${JSON.stringify(origTheme)}; 'ok'`;
    for (const c of conflicts) {
        await evA(c.set);
        await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
        await until(() => evA(`!document.body.classList.contains('stdesk-plus-layout') && !document.querySelector('[data-stdesk-part="layout"]')`), 6000, 60);
        await a.launcher.ev(`await D.saveSettings({ plus: true }); 'ok'`);
        const st = await until(async () => { const s = await status(); return s && /^not possible:/.test(s.layout || '') ? s : null; }, 8000, 120);
        const left = await evA(`({ body: document.body.classList.contains('stdesk-plus-layout'), host: !!document.querySelector('[data-stdesk-part="layout"]'), topShown: getComputedStyle(document.querySelector('#top-settings-holder .drawer-toggle')).display !== 'none', groups: document.querySelectorAll('.stdesk-layout-group').length, pre: !!document.querySelector('[data-stdesk-part="presets"]') })`);
        check(`${c.name}: layout says why once and leaves the page alone`, !!st && st.layout.includes(c.reason) && /^not possible:/.test(st.layout) && !left.body && !left.host && left.topShown && left.groups === 0 && left.pre,
            JSON.stringify({ status: st?.layout, left }));
        await evA(c.clear);
        await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`);
        await until(() => evA(`!document.body.classList.contains('stdesk-plus-layout')`), 6000, 60);
        await a.launcher.ev(`await D.saveSettings({ plus: true }); 'ok'`);
        const back = await until(() => evA(`document.body.classList.contains('stdesk-plus-layout') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot`), 8000, 80);
        const st2 = await status();
        check(`${c.name} cleared: layout works again`, !!back && st2?.layout === 'on', JSON.stringify(st2));
    }
} catch (e) {
    fail = 1;
    console.log('ERROR', e && e.stack || e);
} finally {
    try { if (a) await a.quit(); } catch { /* gone */ }
    try { if (hadSettings) fs.writeFileSync(CLONE_SETTINGS, hadSettings); } catch { /* none */ }
    restoreDir(OPENAI_DIR, openaiBefore);
    restoreDir(AVATARS_DIR, avatarsBefore);
    restoreDir(WORLDS_DIR, worldsBefore);
}
if (fail) { check('pluslayout ran to the end', false, 'stopped on an error'); }
finish();
