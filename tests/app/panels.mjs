// Batch 26: SillyTavern's panels with the usual settings first, one column, headings that fold, explanations behind an ⓘ.
//   node tests/app/panels.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
let a, P;
const K = 'window.__stDesktopPageKit.parts', L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`;
const PANELS = { persona: '#PersonaManagement', connection: '#rm_api_block', presets: '#left-nav-panel', formatting: '#AdvancedFormatting', lorebooks: '#WorldInfo', background: '#Backgrounds', settings: '#user-settings-block' };
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 760, height: 1000, scale: 0.8 } })).result.data, 'base64')); } };
const seen = sel => P.ev(`!!document.querySelector('${sel}')?.offsetParent`), open = async k => { await P.ev(`${K}.layout.openDrawer('${PANELS[k]}'); 'ok'`); await sleep(600); };
const more = k => `document.querySelector('${PANELS[k]} [data-stdesk-part="panel-more"]')?.shadowRoot.querySelector('button')`, word = k => P.ev(`${more(k)}?.textContent || ''`), click = async e => { await P.ev(`${e}.click(); 'ok'`); await sleep(350); };
const count = k => P.ev(`[...document.querySelectorAll('${PANELS[k]} :is(input:not([type=hidden]):not([type=file]), select, textarea, .menu_button)')].filter(e => e.offsetParent && !e.closest('.select2')).length`);
// Words that stand alone: a label or heading in sight without a control in sight that belongs to it
const orphans = k => P.ev(`[...document.querySelectorAll('${PANELS[k]} :is(label[for], .range-block-title, h4)')].filter(e => { if (!e.offsetParent || !e.textContent.trim() || e.matches('.menu_button')) return false; const f = e.htmlFor || e.querySelector('label[for]')?.htmlFor, t = f && document.getElementById(f); if (t) return !t.offsetParent && !t.nextElementSibling?.matches('.select2'); const box = e.closest('.range-block') || e.parentElement; return ![...box.querySelectorAll('input, select, textarea, button, .menu_button, .avatar-container, .prompt_order, li')].some(x => x.offsetParent) && ![...(box.nextElementSibling?.querySelectorAll?.('input, select, textarea') || [])].some(x => x.offsetParent); }).map(e => e.textContent.trim().slice(0, 30))`);

try {
    a = await launch({ name: 'panels', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.panels?.() && SillyTavern.getContext().characters.length > 0`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 4); await sleep(800); await P.ev(`await (async () => { localStorage.setItem('stdesk-lore.native', '1'); const l = window.__stDesktopPageKit.parts.plus.lore(); l.disable(); l.enable(); await new Promise(r => setTimeout(r, 700)); return 'ok'; })()`); // (SillyTavern's own controls: ours for lorebooks is tried in lore32)
    check('the panels are on', await P.ev(`${K}.plus.panels().state().on && document.body.classList.contains('stdesk-quiet')`));

    // ---- Usual first, everything one click behind ----
    const usual = {}, all = {};
    for (const k of Object.keys(PANELS)) {
        await open(k); if (await word(k) === 'Usual settings') await click(more(k)); usual[k] = await count(k); await shot(`${k}-usual`);
        const alone = await orphans(k); check(`${k}: no label or heading stands alone`, alone.length === 0, alone.join(' | ')); check(`${k}: "All settings" at its end`, await word(k) === 'All settings', await word(k));
        await click(more(k)); all[k] = await count(k); await shot(`${k}-all`); check(`${k}: more behind it, and back`, all[k] > usual[k] && await word(k) === 'Usual settings', `${usual[k]} -> ${all[k]}`); await click(more(k)); check(`${k}: as before`, await count(k) === usual[k], `${usual[k]} ${await count(k)}`);
    }
    console.log('  controls, usual and all:', JSON.stringify({ usual, all }));
    check('one column, 400 pixels wide', await P.ev(`(() => { const w = document.querySelector('#user-settings-block').getBoundingClientRect().width, x = ['#UI-Theme-Block', '#UI-Customization', '#power-user-options-block'].map(s => document.querySelector(s).getBoundingClientRect().left); return Math.round(w) === 400 && new Set(x.map(Math.round)).size === 1; })()`));

    // ---- What somebody changed stands there ----
    await open('settings'); check('"Message IDs" is one of all settings', !await seen('#mesIDDisplayEnabled')); await P.ev(`document.querySelector('#mesIDDisplayEnabled').click(); 'ok'`); check('switched on it stands with the usual ones', await until(`!!document.querySelector('#mesIDDisplayEnabled').offsetParent`, 2000)); await P.ev(`document.querySelector('#mesIDDisplayEnabled').click(); 'ok'`); await sleep(500); check('and off again it stays (Batch 28)', await seen('#mesIDDisplayEnabled'));
    await P.ev(`(() => { const d = document.createElement('div'); d.id = 'pt-ext'; d.innerHTML = '<label class="checkbox_label"><input type="checkbox" id="pt-ext-box"><small>From an extension</small></label>'; document.querySelector('#UI-Customization > div').append(d); ${K}.plus.panels().soon(); })(); 'ok'`); await sleep(400); check('what an extension puts there stays', await seen('#pt-ext-box')); await P.ev(`document.querySelector('#pt-ext').remove(); 'ok'`);

    // ---- Looking for a setting ----
    await P.ev(`(() => { const i = document.querySelector('#settingsSearch'); i.value = 'swipe'; i.dispatchEvent(new Event('input', { bubbles: true })); })(); 'ok'`); await sleep(400); check('SillyTavern\'s own search: all settings', await word('settings') === 'Usual settings'); await P.ev(`(() => { const i = document.querySelector('#settingsSearch'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })(); 'ok'`); await click(more('settings'));
    await P.ev(`document.querySelector('#user-settings-block .stdesk-fold') && [...document.querySelectorAll('#user-settings-block .stdesk-fold')].find(h => /Miscellaneous/.test(h.textContent)).click(); 'ok'`); await sleep(200); check('a heading folds', !await seen('#smooth_streaming'));
    await P.ev(`${K}.plus.panels().show(document.querySelector('#relaxed_api_urls')); 'ok'`); await sleep(300); check('a setting that is looked for: the panel shows all, its heading unfolds', await seen('#relaxed_api_urls') && await word('settings') === 'Usual settings'); await click(more('settings'));
    await P.ev(`(h => { h.focus(); h.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })([...document.querySelectorAll('#user-settings-block .stdesk-fold')].find(h => /UI Theme/.test(h.textContent))); 'ok'`); await sleep(200); check('with the keyboard too, all that belongs to it', !await seen('#themes') && !await seen('#avatar_style') && await seen('#smooth_streaming')); await shot('settings-folded'); await P.ev(`[...document.querySelectorAll('#user-settings-block .stdesk-fold')].find(h => /UI Theme/.test(h.textContent)).click(); 'ok'`);

    // ---- Explanations ----
    await open('presets'); check('long explanations are an ⓘ with SillyTavern\'s words', await P.ev(`(() => { const box = document.querySelector('#stream_toggle').closest('.range-block'), i = box.querySelectorAll('.stdesk-info'), d = box.querySelector('.toggle-description'); return i.length === 1 && !d.offsetParent && i[0].title.length > 40 && i[0].title.startsWith('Display the response'); })()`), await P.ev(`document.querySelector('#stream_toggle').closest('.range-block').innerText`)); check('one ⓘ each, never more', await P.ev(`![...document.querySelectorAll('.stdesk-info')].some(i => i.parentElement.querySelectorAll('.stdesk-info').length > 1)`));

    { const at = await P.ev(`(i => { i.scrollIntoView({ block: 'center' }); const r = i.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(document.querySelector('#stream_toggle').closest('.range-block').querySelector('.stdesk-info'))`), was = await P.ev(`document.querySelector('#stream_toggle').checked`), press = async () => { for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 }); await sleep(150); }, says = () => seen('#stream_toggle_none, .range-block:has(#stream_toggle) > .toggle-description');
        await press(); const one = [await says(), await P.ev(`document.querySelector('#stream_toggle').checked`)]; await press(); check('a click on the ⓘ shows the words below, and never flips the switch', one[0] === true && one[1] === was && await says() === false && await P.ev(`document.querySelector('#stream_toggle').checked`) === was, JSON.stringify(one));
        await P.ev(`(i => { i.focus(); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })(document.querySelector('#stream_toggle').closest('.range-block').querySelector('.stdesk-info')); 'ok'`); check('with the keyboard too', await says()); }

    // ---- What must never be out of sight ----
    await open('background'); check('the tabs of the backgrounds: for all chats, and for this one', await P.ev(`document.querySelectorAll('#Backgrounds .bg_tab_button').length === 2 && [...document.querySelectorAll('#Backgrounds .bg_tab_button')].every(e => !!e.offsetParent)`));
    await open('connection'); const api = await P.ev(`document.querySelector('#main_api').value`), pick = async v => { await P.ev(`$('#main_api').val('${v}').trigger('change'); 'ok'`); await sleep(700); }; await pick('koboldhorde'); check('AI Horde: its word about privacy stays', await P.ev(`!!document.querySelector('#kobold_horde ul li a[href*="horde"]')?.offsetParent`)); await pick(api);
    check('"Prompt post-processing" is one of all settings', !await seen('#custom_prompt_post_processing')); await P.ev(`(e => { e.value = 'strict'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#custom_prompt_post_processing')); 'ok'`); check('switched to "strict" it stands there', await until(`!!document.querySelector('#custom_prompt_post_processing').offsetParent`, 2500)); await P.ev(`(e => { e.value = ''; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#custom_prompt_post_processing')); 'ok'`); await sleep(300);
    await P.ev(`document.querySelector('#customize_additional_parameters').classList.add('additional_parameters_active'); ${K}.plus.panels().soon(); 'ok'`); await sleep(600); check('additional parameters in use: one row says so, not SillyTavern\'s button too', await P.ev(`!document.querySelector('#customize_additional_parameters').offsetParent && !!document.querySelector('[data-stdesk-part="params"]')?.offsetParent`)); await P.ev(`document.querySelector('#customize_additional_parameters').classList.remove('additional_parameters_active'); 'ok'`);

    // ---- Remembered; off means off ----
    await open('persona'); await click(more('persona')); await P.send('Page.reload'); await sleep(2500); await until(`!!${K}?.plus?.panels?.() && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 60000); await sleep(1500); check('a closed panel costs nothing: worked out when it opens', !await word('lorebooks')); await open('persona'); const kept = await word('persona'); await open('settings'); check('remembered for this panel only', kept === 'Usual settings' && await word('settings') === 'All settings', `${kept} / ${await word('settings')}`); await open('persona'); await click(more('persona'));
    // The layout can't run beside Custom CSS: then SillyTavern's own panels stay as they are.
    await P.ev(`(e => { e.value = 'body { --pt: 1; }'; e.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#customCSS')); 'ok'`); await sleep(400); await a.launcher.ev(`await D.saveSettings({ plusParts: { resume: false } }); 'ok'`); await sleep(1200); check('without our layout (Custom CSS) nothing of the panels is hidden or folds', await P.ev(`!document.body.classList.contains('stdesk-plus-strip') && !document.querySelector('.stdesk-more-hide, .stdesk-fold')`));
    await P.ev(`(e => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#customCSS')); 'ok'`); await sleep(400); await a.launcher.ev(`await D.saveSettings({ plusParts: { resume: true } }); 'ok'`); check('and with it again they are quiet', await until(`document.body.classList.contains('stdesk-plus-strip') && document.body.classList.contains('stdesk-quiet')`, 5000));
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); await sleep(1500);
    check('SillyTavern+ off: nothing of it is left', await P.ev(`!document.querySelector('.stdesk-more-hide, .stdesk-folded, .stdesk-fold, .stdesk-info, [data-stdesk-info], [data-stdesk-part="panel-more"]') && !document.body.classList.contains('stdesk-quiet') && !document.querySelector('#user-settings-block h4[role], #user-settings-block h4[tabindex]')`));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); }
finish();
