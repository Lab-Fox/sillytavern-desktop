// Batch 30, what Fox sees every minute: the header hides by itself, panels as wide as one wants and over the whole page,
// lorebooks whose names can be read. (The thoughts of the AI and the thinking format: thinking30.mjs)
//   node tests/app/found30.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const USER = path.join(CLONE, 'data', 'default-user'), SET = path.join(USER, 'settings.json'), LB = path.join(USER, 'worlds', 'Found 30.json'), saved = fs.readFileSync(SET);
// As large as Fox's largest lorebook, a quarter of the entries without a title
const words = ['harbour', 'lantern', 'bridge', 'ferry', 'market', 'storm', 'satellite', 'antenna', 'clock tower', 'old mill'];
fs.writeFileSync(LB, JSON.stringify({ entries: Object.fromEntries(Array.from({ length: 211 }, (_, i) => [i, { uid: i, key: [words[i % 10], `${words[(i + 3) % 10]} ${i}`, words[(i + 7) % 10]], keysecondary: [], comment: i % 4 === 1 ? '' : i % 9 === 0 ? `A rather long title of an entry about the ${words[i % 10]} and everything around it, number ${i}` : `The ${words[i % 10]} ${i}`, content: 'The lantern above the bridge. '.repeat(8), constant: i % 7 === 0, disable: i % 5 === 4, selective: true, order: 300 - i, position: i % 3 === 0 ? 4 : 1, depth: 4, probability: 100, useProbability: true, displayIndex: i }])) }));

let a, P;
const K = 'window.__stDesktopPageKit.parts', L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`;
const until = async (e, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const mouse = (x, y, type = 'mouseMoved', more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more });
const click = async (x, y) => { await mouse(x, y); await mouse(x, y, 'mousePressed', { button: 'left', buttons: 1, clickCount: 1 }); await mouse(x, y, 'mouseReleased', { button: 'left', clickCount: 1 }); };
const drag = async (x, y, to) => { await mouse(x, y); await mouse(x, y, 'mousePressed', { button: 'left', buttons: 1, clickCount: 1 }); for (let i = 1; i <= 4; i++) { await mouse(x + (to - x) * i / 4, y, 'mouseMoved', { button: 'left', buttons: 1 }); await sleep(25); } await mouse(to, y, 'mouseReleased', { button: 'left', clickCount: 1 }); await sleep(200); };
const key = async (k, code, vk, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers }); };
const middle = s => P.ev(`(b => [b.x + b.width / 2, b.y + b.height / 2])(${L}.querySelector('${s}').getBoundingClientRect())`);
const look = () => P.ev(`(() => { const r = ${L}, v = s => { const e = r.querySelector(s); return !!e && e.getBoundingClientRect().width > 4; }, c = document.querySelector('#sheld').getBoundingClientRect(), d = document.querySelector('.drawer-content.openDrawer'), p = d?.getBoundingClientRect(), m = document.querySelector('#chat .last_mes');
    return { header: v('.quick'), grip: v('.top-grip'), menu: !r.querySelector('.menu').hidden, kept: r.querySelector('.keep').classList.contains('set'), chat: [c.left, c.top, c.width, c.height].map(Math.round).join(), text: Math.round(m?.getBoundingClientRect().top || 0), panel: d?.id || '', wide: p ? Math.round(p.width) : 0, title: v('.ptitle.left') ? Math.round(r.querySelector('.ptitle.left').getBoundingClientRect().width) : 0, pinned: !!document.querySelector('.stdesk-layout-pinned'), hint: v('.hint') }; })()`);
const is = async (name, want, ms = 1500) => { let now; const ok = () => Object.entries(want).every(([k, v]) => now[k] === v); for (const end = Date.now() + ms; ; await sleep(50)) { now = await look(); if (ok() || Date.now() > end) break; } check(name, ok(), ok() ? '' : JSON.stringify(now)); return now; };
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.panels?.() && !!document.querySelector('[data-stdesk-part="layout"]') && SillyTavern.getContext().characters.length > 0`, 90000);

try {
    a = await launch({ name: 'found30', keepHead: false, settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready();
    const size = (width, height) => P.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await size(1600, 900); check('the first time it says where the header is', (await look()).hint);
    await openTestChat(P, 14); await sleep(500); await mouse(800, 500);

    // ---- 30.1 The header hides by itself ----
    const free = await is('the chat begins at the top, no header', { header: false, grip: true, chat: '60,0,1540,900' }, 3000); await shot('header-hidden');
    await mouse(800, 20); const came = await is('the mouse near the top brings it', { header: true, grip: false }); check('nothing in the chat moves', came.chat === free.chat && came.text === free.text, JSON.stringify([free, came])); await shot('header');
    await mouse(800, 60); await sleep(600); check('a little below it, it stays', (await look()).header); await mouse(800, 500); await is('away: it goes', { header: false });
    await mouse(800, 15); await sleep(40); await mouse(800, 400); await sleep(400); check('passing by brings nothing', !(await look()).header);
    await mouse(800, 15, 'mouseMoved', { button: 'left', buttons: 1 }); await sleep(400); check('not while text is marked', !(await look()).header); await mouse(800, 400);
    await mouse(20, 10); await sleep(400); check('not above the icons', !(await look()).header);
    await mouse(800, 10); await is('there', { header: true }); await click(...await middle('.quick .chip[data-chip="model"]')); await is('its list opens', { menu: true }); await mouse(700, 700); await sleep(800); check('it stays while its list is open', (await look()).header);
    await key('Escape', 'Escape', 27); await is('the list closed and the mouse gone: it goes too', { menu: false, header: false });
    await P.ev(`${L}.querySelector('.top-grip').focus(); 'ok'`); await key('Enter', 'Enter', 13); await sleep(100); await P.ev(`${L}.querySelector('.top-grip').click(); 'ok'`); await is('by touch or keyboard: the small line at the top', { header: true });
    await mouse(800, 10); await sleep(100); await click(...await middle('.keep')); const kept = await is('its pin keeps it, and the chat makes room', { header: true, kept: true, chat: '60,46,1540,854' }); await mouse(800, 500); await sleep(700); check('also when the mouse is gone', (await look()).header); check('the end of the chat stays in sight', await P.ev(`(c => c.scrollHeight - c.scrollTop - c.clientHeight < 40)(document.querySelector('#chat'))`)); void kept;
    await P.send('Page.reload'); await sleep(1500); await ready(); await size(1600, 900); await P.ev(`await (async () => { const c = SillyTavern.getContext(); if (!c.chat.length) await c.selectCharacterById(c.characters.findIndex(x => x.name === 'Seraphina')); return 'ok'; })()`); await until(`!!document.querySelector('#chat .last_mes')`); await is('and after a restart', { header: true, kept: true }, 4000); check('the hint came once', !(await look()).hint);
    await click(...await middle('.keep')); await mouse(800, 500); await is('let go: it hides again', { header: false, kept: false });
    await key('z', 'KeyZ', 90, 1); await is('Focus: as before', { header: false, grip: false, chat: '0,0,1600,900' }); await key('z', 'KeyZ', 90, 1); await is('and out of it', { header: false, grip: true, chat: '60,0,1540,900' });

    // ---- 30.4 Panels with room ----
    const open = async s => { await P.ev(`${K}.layout.openDrawer('${s}'); 'ok'`); await until(`document.querySelector('${s}').classList.contains('openDrawer')`); await sleep(250); };
    const edge = async to => { const h = await middle('.resize-handle.left'); await drag(h[0], 500, to); };
    await open('#WorldInfo'); await is('a panel opens in its usual width', { panel: 'WorldInfo', wide: 400 });
    await edge(1580); const most = await is('dragged as wide as the window allows: the chat keeps 360', { wide: 1180, chat: '1240,0,360,900' }); check('the title is as wide as the panel', most.title === 1180); await edge(860);
    await open('#PersonaManagement'); await is('another panel has its own width', { panel: 'PersonaManagement', wide: 400 }); await open('#WorldInfo'); await is('each is remembered', { panel: 'WorldInfo', wide: 800 });
    await size(1000, 900); await is('a small window: less is shown', { wide: 580 }); await size(1600, 900); await is('large again: as it was dragged', { wide: 800 });
    await mouse(1300, 600); const before = await look(); await P.ev(`${L}.querySelector('.ptitle.left .size').click(); 'ok'`); const big = await is('Enlarge: over the whole page', { wide: 1540, title: 1540, header: false, grip: false }); check('the chat below it isn\'t laid out anew', big.chat === before.chat); await shot('enlarged');
    await key('Escape', 'Escape', 27); await is('Esc: as wide as before', { panel: 'WorldInfo', wide: 800 });
    await P.ev(`${L}.querySelector('.ptitle.left .pin').click(); 'ok'`); await is('pinned at the right', { pinned: true, title: 0 }); await P.ev(`${L}.querySelector('.ptitle.right .size').click(); 'ok'`); await is('a pinned one can be enlarged too', { pinned: false, wide: 1540 }); await P.ev(`${L}.querySelector('.ptitle.left .size').click(); 'ok'`); await is('and is pinned again after it', { pinned: true, title: 0 }); await P.ev(`${L}.querySelector('.ptitle.right .close').click(); 'ok'`); await is('closed', { panel: '' });
    await open('#left-nav-panel'); await P.ev(`${L}.querySelector('.ptitle.left .size').click(); 'ok'`); await is('the AI enlarged', { panel: 'left-nav-panel', wide: 1540 }); await P.ev(`[...${L}.querySelectorAll('.ptitle.left .ptab')].find(b => b.textContent === 'Formatting').click(); 'ok'`); await is('its tabs keep the size', { panel: 'AdvancedFormatting', wide: 1540 }); await open('#PersonaManagement'); await is('another icon starts normal', { panel: 'PersonaManagement', wide: 400 });

    const enlarge = async s => { await open(s); await P.ev(`${L}.querySelector('.ptitle.left .size').click(); 'ok'`); await sleep(250); };
    await enlarge('#WorldInfo'); await P.ev(`${K}.chatfind.open({ query: 'lantern' }); 'ok'`); await is('words are looked for in the chat: no panel stands over it', { panel: 'WorldInfo', wide: 800 }); await P.ev(`${K}.chatfind.close(); 'ok'`);
    await enlarge('#right-nav-panel'); await P.ev(`await (async () => { const c = SillyTavern.getContext(); await c.openCharacterChat(c.getCurrentChatId()); return 'ok'; })()`); await is('a chat chosen in the enlarged list: it is small again', { panel: 'right-nav-panel', wide: 400 }, 4000);

    // ---- 30.3 Lorebooks: the names ----
    await open('#WorldInfo'); await edge(616); await is('dragged to the width of Fox\'s picture', { wide: 556 }); await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); await wi.updateWorldInfoList(); localStorage.setItem('stdesk-lore.native', '1'); K0.disable(); K0.enable(); await new Promise(r => setTimeout(r, 600)); await wi.showWorldEditor('Found 30'); return 'ok'; })()`.replaceAll('K0', `${K}.plus.lore()`)); await until(`document.querySelectorAll('#world_popup_entries_list .world_entry').length > 20`, 9000); await sleep(500);
    const rows = () => P.ev(`[...document.querySelectorAll('#world_popup_entries_list .world_entry')].map(e => { const t = e.querySelector('textarea[name=comment]'), b = s => e.querySelector(s).getBoundingClientRect(), n = t.getBoundingClientRect(), c = getComputedStyle(t, '::placeholder'); return { name: t.value, hint: t.placeholder, digits: [...e.querySelectorAll('.WIEnteryHeaderControls input')].every(i => i.scrollWidth <= i.clientWidth), wide: Math.round(n.width), cut: t.scrollHeight - t.clientHeight, above: b('select[name=position]').top >= n.bottom - 2, high: Math.round(e.getBoundingClientRect().height), one: Math.abs(b('select[name=position]').top - b('input[name=probability]').top) < 6 && Math.abs(b('select[name=position]').top - b('.delete_entry_button').top) < 12, inside: b('.delete_entry_button').right <= document.querySelector('#WorldInfo').getBoundingClientRect().right, pale: Number(c.opacity) }; })`);
    for (const [name, to, least] of [['556 pixels, as in Fox\'s picture', 0, 330], ['400 pixels', 460, 180], ['340 pixels', 400, 130]]) {
        if (to) await edge(to);
        const r = await rows(), untitled = r.filter(x => !x.name);
        check(`${name}: every name has room`, r.length > 20 && r.every(x => x.wide >= least), String(Math.min(...r.map(x => x.wide)))); check(`${name}: none is cut off`, r.every(x => x.cut <= 2), JSON.stringify(r.filter(x => x.cut > 2).slice(0, 2)));
        check(`${name}: place, order and chance below it, nothing outside`, r.every(x => x.above && x.inside && x.digits), JSON.stringify(r.find(x => !x.above || !x.inside || !x.digits) || '')); if (to !== 400) check(`${name}: they stand in one line`, r.every(x => x.one), JSON.stringify(r.find(x => !x.one) || ''));
        check(`${name}: without a title the keywords can be read`, untitled.length > 4 && untitled.every(x => x.hint.includes(', ') && x.pale > 0.8), JSON.stringify(untitled[0])); await shot(`lore-${to || 616}`);
    }
    await P.ev(`${L}.querySelector('.ptitle.left .size').click(); 'ok'`); await sleep(400); const whole = await rows(); check('enlarged: one line each, SillyTavern\'s own order', whole.every(x => !x.above && x.wide > 600), JSON.stringify(whole[0])); await shot('lore-enlarged');
    const first = `document.querySelector('#world_popup_entries_list .world_entry')`; await P.ev(`${first}.querySelector('.inline-drawer-toggle').click(); 'ok'`); check('an entry unfolds as before', await until(`!!${first}.querySelector('textarea[name=content]')?.offsetParent`));
    await key('Escape', 'Escape', 27); await is('Esc', { panel: 'WorldInfo', wide: 340 }); await P.ev(`${K}.layout.reset(); 'ok'`); await is('reset: as on the first day', { wide: 400, kept: false });

    // ---- Off means off ----
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); await sleep(1200); check('SillyTavern+ off: nothing of it is left', await P.ev(`!document.querySelector('[data-stdesk-part="layout"]') && ![...document.body.classList].some(c => c.startsWith('stdesk-')) && !document.querySelector('.stdesk-layout-big, .stdesk-layout-roomy') && getComputedStyle(document.querySelector('#top-bar')).display !== 'none'`), await P.ev(`document.body.className`));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); fs.writeFileSync(SET, saved); fs.rmSync(LB, { force: true }); }
finish();
