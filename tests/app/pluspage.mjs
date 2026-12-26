// Batch 26: one page "SillyTavern+" in Settings; the app keeps the main switch and a way to it; the wheel is off for new users.
//   node tests/app/pluspage.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const argAt = process.argv.indexOf('--shots'), SHOTS = argAt > 0 ? process.argv[argAt + 1] : '';
let a, P;
const K = 'window.__stDesktopPageKit.parts', L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, PG = `document.querySelector('[data-stdesk-part="plus-page"]')`, R = `${PG}?.shadowRoot`;
const until = async (e, ms = 3000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 760, height: 900, scale: 1 } })).result.data, 'base64')); } };
const parts = async () => a.launcher.ev(`(await D.getState()).settings.plusParts`), row = id => `${R}.querySelector('[data-id="${id}"]')`, flip = async id => { await P.ev(`${row(id)}.click(); 'ok'`); await sleep(700); }, isOn = id => P.ev(`${row(id)}?.checked`);
const seen = `!!${PG}?.offsetParent`, tab = n => `[...${L}.querySelectorAll('.ptitle.left .ptab')].find(b => b.textContent.trim() === '${n}')`;
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more }), hold = async () => { await mouse('mouseMoved', 700, 400); await mouse('mousePressed', 700, 400, { button: 'right', buttons: 2, clickCount: 1 }); await sleep(450); const open = await P.ev(`!!${K}.wheel?.getState?.().wheelOpen`); await mouse('mouseReleased', 700, 400, { button: 'right', clickCount: 1 }); await sleep(200); return open; };

try {
    a = await launch({ name: 'pluspage', settings: { ...TEST_SETTINGS, plus: true, plusMoved: 26, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    check('new users: no right-click wheel', (await parts()).wheel === false, JSON.stringify(await parts())); check('"basic" and the edge panels are no switches any more', !('basic' in await parts()) && !('intuitive' in await parts()));
    check('Home: one switch, one button, no list of pieces', await a.launcher.ev(`!!document.querySelector('#homePlus') && !!document.querySelector('#btnPlusPage') && !document.querySelector('#plusPop, [id^=plusPart], #plusCompletionMode')`));
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240); const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.layout && !!${K}?.plus?.openPage && SillyTavern.getContext().characters.length > 0`, 90000);
    await ready(); await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }); await openTestChat(P, 4); await sleep(500);

    // ---- A tab in Settings ----
    await P.ev(`${K}.layout.openDrawer('#user-settings-block'); 'ok'`); check('Settings has the tab', await until(`!!${tab('SillyTavern+')}`)); await P.ev(`${tab('SillyTavern+')}.click(); 'ok'`);
    check('it shows the page instead of the settings', await until(`${seen} && !document.querySelector('#themes').offsetParent`)); check('the tab is the marked one', await P.ev(`${tab('SillyTavern+')}.classList.contains('active') && !${tab('Settings')}.classList.contains('active')`));
    const items = await P.ev(`[...${R}.querySelectorAll('input, button')].filter(e => e.getClientRects().length).map(e => e.dataset.id)`), words = await P.ev(`${R}.querySelector('.page').innerText.trim().split(/\\s+/).length`);
    check('names, Focus at start, where I stopped, wheel, own CSS, translate; word list, keys, tutorial, reset', items.join() === 'names,focusStart,resume,wheel,allowCustomCss,translate,words,keys,tutorial,reset', items.join()); check('few words', words <= 34, String(words)); console.log('  words:', words); await shot('pluspage');
    await P.ev(`${tab('Settings')}.click(); 'ok'`); check('the tab "Settings" leads back', await until(`!${seen} && !!document.querySelector('#themes').offsetParent`)); await P.ev(`${tab('SillyTavern+')}.click(); 'ok'`); await until(seen);

    // ---- The switches ----
    await flip('names'); check('names beside the icons', await P.ev(`document.body.classList.contains('stdesk-rail-names')`) && await isOn('names')); await flip('focusStart'); check('Focus at start', await P.ev(`${K}.layout.getPrefs().focusStart === true && !document.body.classList.contains('stdesk-focus')`));
    await flip('resume'); check('open where I stopped: off, and saved by the app', (await parts()).resume === false && await isOn('resume') === false); await flip('allowCustomCss'); check('own CSS', (await parts()).allowCustomCss === true && await isOn('allowCustomCss'));
    check('the wheel can\'t be opened while it is off', !await hold()); await flip('wheel'); check('the wheel: on, with a button to edit it', (await parts()).wheel === true && await P.ev(`!!${row('wheelEdit')}?.getClientRects().length`)); await sleep(300); check('holding the right button opens it', await hold());
    check('the page stayed open through all of it', await P.ev(seen)); await P.ev(`${row('wheelEdit')}.click(); 'ok'`); check('its editor', await until(`${K}.wheel.getState().customizerOpen`)); await P.ev(`${K}.wheel.closeCustomizer?.(); 'ok'`); await sleep(200);

    // ---- Word list, keys, tutorial ----
    await P.ev(`${row('words')}.click(); 'ok'`); check('the word list', await until(`!!document.querySelector('[data-stdesk-part="chatfind"]')?.shadowRoot?.querySelector('.bar, .cf-bar, input')?.getClientRects().length`)); await P.ev(`${K}.chatfind.close(); 'ok'`);
    await P.ev(`${row('keys')}.click(); 'ok'`); const keys = `document.querySelector('[data-stdesk-part="plus-keys"]')?.shadowRoot`; check('the list of keys', await until(`!!${keys}`)); const said = await P.ev(`${keys}.textContent`); check('with Focus, without what is gone', /Focus/.test(said) && !/Zen|Intuitive|Hub/.test(said)); await shot('keys');
    for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); check('Esc closes it', await until(`!${keys}`)); await P.ev(`document.activeElement?.blur?.(); window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Slash', ctrlKey: true, bubbles: true })); 'ok'`); check('Ctrl+/ too', await until(`!!${keys}`)); await P.ev(`${K}.plus.closeKeys(); 'ok'`);

    // ---- Closing and finding ----
    await P.ev(`${L}.querySelector('.ptitle.left .close').click(); 'ok'`); await sleep(500); await P.ev(`${K}.layout.openDrawer('#user-settings-block'); 'ok'`); await sleep(400); check('opened again, the gear shows the settings', await P.ev(`!${seen} && !!document.querySelector('#themes').offsetParent`)); await P.ev(`${L}.querySelector('.ptitle.left .close').click(); 'ok'`); await sleep(400);
    await P.ev(`${K}.plus.openFind(); 'ok'`); await sleep(300); await P.ev(`(() => { const i = document.querySelector('[data-stdesk-part="plus"]').shadowRoot.querySelector('input'); i.value = 'sillytavern+ settings'; i.dispatchEvent(new Event('input', { bubbles: true })); })(); 'ok'`); await sleep(600); const F = `document.querySelector('[data-stdesk-part="plus"]').shadowRoot`; check('the search finds it', await P.ev(`${F}.textContent.includes('SillyTavern+ settings')`)); check('and nothing of what is gone', await P.ev(`!/Edge panels|all connections/.test(${F}.textContent)`)); await P.ev(`${K}.plus.closeFind(); 'ok'`);
    await P.ev(`${K}.plus.openPage(); 'ok'`); await until(seen); await P.ev(`${K}.plus.openFind(); 'ok'`); await sleep(300); await P.ev(`(() => { const i = ${F}.querySelector('input'); i.value = 'smooth streaming'; i.dispatchEvent(new Event('input', { bubbles: true })); })(); 'ok'`); await sleep(600); const hit = `[...${F}.querySelectorAll('[data-guide="ui-plus-find-item"]')].find(r => /Smooth streaming/i.test(r.textContent))`; check('with the page open the search finds SillyTavern\'s settings too', await P.ev(`!!${hit}`)); await P.ev(`${hit}?.click(); 'ok'`); check('and leads to them', await until(`!${seen} && !!document.querySelector('#smooth_streaming').offsetParent`)); await P.ev(`${K}.plus.closeFind(); ${L}.querySelector('.ptitle.left .close')?.click(); 'ok'`); await sleep(400);
    check('the app opens it: from Home', (await a.launcher.ev(`(await D.openPlusPage()).ok`)) === true && await until(seen));

    // ---- Something switched off before ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { quickBar: false, picker: false } }); 'ok'`); await sleep(900); check('what is switched off is named', await until(`/Header/.test(${R}.querySelector('.off')?.textContent || '') && /Preset/.test(${R}.querySelector('.off').textContent)`), await P.ev(`${R}.querySelector('.off')?.textContent`)); await shot('pluspage-off'); await flip('partsOn'); check('one click switches it on', (await parts()).quickBar && (await parts()).picker && await until(`!${R}.querySelector('.off')`));

    // ---- Without the strip there is a way back on the page itself ----
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: false } }); 'ok'`); await sleep(900); await P.ev(`${K}.plus.openPage(); 'ok'`); check('without the strip: the page, with a way back', await until(`${seen} && !!${row('back')}?.getClientRects().length`)); await shot('pluspage-nostrip'); await P.ev(`${row('back')}.click(); 'ok'`); check('back to the settings', await until(`!${seen} && !!document.querySelector('#themes').offsetParent`)); check('SillyTavern\'s own panels are left as they are', await P.ev(`!document.body.classList.contains('stdesk-quiet') && !document.querySelector('.stdesk-more-hide')`)); await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: true } }); 'ok'`); await sleep(900);

    // ---- Reset ----
    await P.ev(`localStorage.setItem('stdesk-layout.dockWidth', '300'); localStorage.setItem('pt-other', '1'); 'ok'`); await P.ev(`${K}.plus.openPage(); 'ok'`); await until(seen); await P.ev(`${row('reset')}.click(); 'ok'`); check('reset asks first', await until(`!!${row('resetYes')}?.getClientRects().length`) && (await parts()).wheel === true); await P.ev(`${row('resetNo')}.click(); 'ok'`); check('and can be left', await P.ev(`!${row('resetYes')}?.getClientRects().length`)); await P.ev(`${row('reset')}.click(); 'ok'`); await flip('resetYes'); const now = await parts();
    check('as on the first day', now.resume && !now.wheel && !now.allowCustomCss && !await isOn('names') && !await isOn('focusStart') && await P.ev(`!localStorage.getItem('stdesk-layout.dockWidth') && localStorage.getItem('pt-other') === '1'`), JSON.stringify(now)); await P.ev(`localStorage.removeItem('pt-other'); 'ok'`);
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); await sleep(1500); check('SillyTavern+ off: the page is gone, the settings are there', await P.ev(`!${PG} && !document.querySelector('#user-settings-block').hasAttribute('data-stdesk-view') && getComputedStyle(document.querySelector('#user-settings-block-content')).display !== 'none'`));
    check('and the app says it can\'t be opened', (await a.launcher.ev(`(await D.openPlusPage()).ok`)) !== true);
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); }
finish();
