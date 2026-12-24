// Batch 26: Focus. Only the chat; the left edge brings the strip, the top edge the header. Alt+Z, + and Esc.
//   node tests/app/focus.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const argAt = process.argv.indexOf('--shots'), SHOTS = argAt > 0 ? process.argv[argAt + 1] : '';
let a, P;
const K = 'window.__stDesktopPageKit.parts', L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`;
const until = async (e, ms = 3000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const mouse = async (x, y, type = 'mouseMoved', more = {}) => { await P.send('Input.dispatchMouseEvent', { type, x, y, ...more }); };
const click = async (x, y) => { await mouse(x, y); await mouse(x, y, 'mousePressed', { button: 'left', buttons: 1, clickCount: 1 }); await mouse(x, y, 'mouseReleased', { button: 'left', clickCount: 1 }); };
const key = async (k, code, vk, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers }); };
const altZ = () => key('z', 'KeyZ', 90, 1), esc = () => key('Escape', 'Escape', 27);
const look = () => P.ev(`(() => { const r = ${L}, v = s => { const e = r.querySelector(s); return !!e && !e.hidden && e.getBoundingClientRect().width > 4; }, c = document.querySelector('#sheld').getBoundingClientRect();
    return { focus: document.body.classList.contains('stdesk-focus'), strip: v('.rail'), header: v('.quick'), left: v('.ptitle.left'), right: v('.ptitle.right'), hint: v('.hint'), chat: [c.left, c.top, c.width, c.height].map(Math.round).join(), panel: document.querySelector('.drawer-content.openDrawer:not(.stdesk-layout-pinned)')?.id || '', pinned: !!document.querySelector('.stdesk-layout-pinned')?.offsetParent || !!document.querySelector('.stdesk-layout-pinned')?.getClientRects().length }; })()`);
const is = async (name, want, ms = 1500) => { let now; for (const end = Date.now() + ms; ; await sleep(60)) { now = await look(); if (Object.entries(want).every(([k, v]) => now[k] === v) || Date.now() > end) break; } check(name, Object.entries(want).every(([k, v]) => now[k] === v), JSON.stringify(now)); return now; };
const button = k => P.ev(`(() => { const b = [...${L}.querySelectorAll('.row-btn')].find(x => x.title === '${k}' || x.getAttribute('aria-label') === '${k}' || x.textContent.trim() === '${k}').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.layout && !!${K}?.plus && SillyTavern.getContext().characters.length > 0`, 90000);

try {
    a = await launch({ name: 'focus', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240); await ready();
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 12); await sleep(600); await mouse(700, 400);
    const FULL = '0,0,1400,900', normal = await look();
    check('before: strip and header, no Focus', normal.strip && normal.header && !normal.focus, JSON.stringify(normal));

    // ---- Only the chat ----
    await P.ev(`${K}.layout.openDrawer('#rm_api_block'); 'ok'`); await is('a panel is open', { panel: 'rm_api_block', left: true });
    await altZ(); await is('Alt+Z: only the chat, over the whole page', { focus: true, strip: false, header: false, left: false, panel: '', chat: FULL }); check('the first time it says how to get out', (await look()).hint); await shot('focus');
    check('the chat stays at its end', await P.ev(`(c => c.scrollHeight - c.scrollTop - c.clientHeight < 40)(document.querySelector('#chat'))`));

    // ---- The edges ----
    await mouse(1, 400); await is('left edge: the strip, over the chat', { strip: true, header: false, chat: FULL }); await shot('focus-strip');
    await mouse(700, 420); await is('away: it goes', { strip: false });
    await mouse(3, 400); await sleep(20); await mouse(500, 400); await sleep(400); check('passing the edge quickly brings nothing', !(await look()).strip);
    await mouse(700, 1); await is('top edge: the header, over the chat', { header: true, strip: false, chat: FULL }); await shot('focus-header');
    await mouse(700, 420); await is('and it goes', { header: false });
    await mouse(1, 400, 'mouseMoved', { button: 'left', buttons: 1 }); await sleep(400); check('not while something is dragged or marked', !(await look()).strip); await mouse(700, 400);

    // ---- A panel from the strip ----
    await mouse(1, 300); await is('the strip again', { strip: true }); await click(...await button('Lorebooks')); await is('its panel opens over the chat', { panel: 'WorldInfo', left: true, strip: true, chat: FULL });
    await mouse(900, 500); await sleep(700); await is('it stays while one reads the chat', { panel: 'WorldInfo', strip: true }); await shot('focus-panel');
    await click(1250, 300); await is('a click in the chat closes it, the strip too', { panel: '', strip: false, focus: true }, 3000);
    await P.ev(`${K}.layout.openDrawer('#PersonaManagement'); 'ok'`); await is('a panel opened by the search: over the chat, still Focus', { panel: 'PersonaManagement', focus: true, chat: FULL });
    await esc(); await is('Esc closes the panel first', { panel: '', focus: true }); await sleep(300); await esc(); await is('then Focus; the panel from before is there again', { focus: false, strip: true, header: true, panel: 'rm_api_block' }, 3000);

    // ---- A pinned panel ----
    await P.ev(`${L}.querySelector('.ptitle.left .pin').click(); 'ok'`); await is('pinned at the right', { right: true }); await altZ(); await is('Focus puts the pinned one away', { focus: true, right: false, pinned: false, panel: '', chat: FULL });
    await mouse(1, 400); await is('the strip', { strip: true, right: false }); await P.ev(`${K}.layout.openDrawer('#rm_api_block'); 'ok'`); await is('asked for it opens like every other, over the chat', { panel: 'rm_api_block', left: true, right: false, chat: FULL }); check('there is nothing to pin in Focus', await P.ev(`${L}.querySelector('.ptitle.left .pin').hidden`)); await mouse(900, 500); await sleep(600); await is('and can be used', { panel: 'rm_api_block' });
    await altZ(); await is('Alt+Z again: pinned at the right, as before', { focus: false, right: true, left: false, strip: true }, 4000); check('and it can be pinned again', await P.ev(`!${L}.querySelector('.ptitle.left .pin').hidden`)); await P.ev(`${L}.querySelector('.ptitle.right .close').click(); 'ok'`); await is('all closed', { right: false, left: false, chat: normal.chat });

    // ---- + ----
    const plusRow = n => P.ev(`(() => { const r = document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot; return [...r.querySelectorAll('.item')].find(x => x.dataset.id === 'focus')?.${n}; })()`), openPlus = async () => { await P.ev(`document.querySelector('#options_button').click(); 'ok'`); await sleep(350); };
    await openPlus(); check('+ has "Focus"', /^Focus/.test(await plusRow('textContent.trim()') || ''), await plusRow('textContent')); await plusRow('click()'); await is('it works', { focus: true, strip: false }); await openPlus(); check('there it says "Leave Focus"', /^Leave Focus/.test(await plusRow('textContent.trim()') || ''), await plusRow('textContent')); await plusRow('click()'); await is('and works', { focus: false, strip: true });

    // ---- Esc has other work first ----
    await altZ(); await P.ev(`document.body.dataset.generating = 'true'; 'ok'`); await esc(); await sleep(200); check('Esc while the AI writes: SillyTavern stops it, Focus stays', (await look()).focus); await P.ev(`delete document.body.dataset.generating; 'ok'`); await altZ();
    await altZ(); await P.ev(`${K}.layout.openDrawer('#WorldInfo'); 'ok'`); await is('a panel, and a question of SillyTavern over it', { panel: 'WorldInfo' }); await P.ev(`SillyTavern.getContext().callGenericPopup('Test question', 2); 'ok'`); await until(`!!document.querySelector('dialog[open] .popup-button-cancel')`); await sleep(300); await esc(); check('Esc is for the question', await until(`!document.querySelector('dialog[open]')`)); await is('the panel stays', { panel: 'WorldInfo', focus: true }); await esc(); await is('then the panel goes', { panel: '', focus: true });
    await P.ev(`document.querySelector('#option_toggle_AN').click(); 'ok'`); check('the author\'s note is open', await until(`!!document.querySelector('#floatingPrompt').getClientRects().length`)); await sleep(500); await esc(); check('Esc closes the author\'s note, not Focus', await until(`!document.querySelector('#floatingPrompt').getClientRects().length`, 3000) && (await look()).focus); await altZ(); await sleep(200);
    check('the hint came twice at most', await (async () => { await altZ(); await sleep(150); const h = (await look()).hint; await altZ(); return !h; })());

    // ---- Focus at start ----
    await P.ev(`${K}.layout.setPrefs({ focusStart: true }); 'ok'`); await sleep(200); check('switching it on changes nothing now', !(await look()).focus); await P.send('Page.reload'); await sleep(2500); await ready(); await is('after a start: Focus', { focus: true, strip: false, chat: FULL }, 5000); await P.ev(`${K}.layout.setPrefs({ focusStart: false }); ${K}.layout.setFocus(false); 'ok'`); await is('and out', { focus: false, strip: true });
    check('no slim header, no edge panels any more', await P.ev(`!${K}.intuitive && !document.querySelector('[data-stdesk-part="intuitive"]') && !('minimal' in ${K}.layout.getPrefs())`));

    // ---- Without the strip: SillyTavern's own bar at the top edge ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: false } }); 'ok'`); await sleep(1200); await altZ(); const bar = `getComputedStyle(document.querySelector('#top-bar')).display !== 'none' && !!document.querySelector('#leftNavDrawerIcon').offsetParent`; await mouse(700, 500); await sleep(500);
    check('without the strip: Focus hides SillyTavern\'s bar', !await P.ev(bar) && (await look()).chat === FULL, JSON.stringify(await look())); await mouse(700, 1); check('the top edge brings it', await until(bar, 1500)); await shot('focus-nostrip'); await mouse(700, 500); check('and it goes', await until(`!(${bar})`, 1500));

    // ---- Off means off ----
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); await sleep(1500); check('SillyTavern+ off in Focus: SillyTavern as it is', await P.ev(`!document.querySelector('[data-stdesk-part="layout"]') && ![...document.body.classList].some(c => c.startsWith('stdesk-')) && (${bar})`), await P.ev(`document.body.className`));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); }
finish();
