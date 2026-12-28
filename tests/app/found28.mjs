// What Fox found in daily use (Batch 28): a setting never goes away under the hand, a prompt opens at its beginning,
// the row under a message with "Expand message actions", the header says which chat it is, and no panel squeezes its fields.
//   node tests/app/found28.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const USER = path.join(CLONE, 'data', 'default-user'), SET = path.join(USER, 'settings.json'), PRE = path.join(USER, 'OpenAI Settings', 'Found 28.json'), saved = fs.readFileSync(SET);
const base = JSON.parse(fs.readFileSync(path.join(CLONE, 'default', 'content', 'presets', 'openai', 'Default.json'), 'utf8'));
const own = Array.from({ length: 6 }, (_, i) => ({ identifier: `f28-${i}`, name: `Long ${i}`, role: 'system', content: `# Heading ${i}\n${Array.from({ length: 90 }, (_, k) => `Line ${k} of prompt ${i}: the lantern above the bridge.`).join('\n')}`, system_prompt: false, marker: false }));
base.prompts.push(...own); for (const o of base.prompt_order) o.order.push(...own.map(p => ({ identifier: p.identifier, enabled: true })));
own[3].content = `Use ${Array.from({ length: 9 }, (_, i) => `<lamp${i}>`).join(' ')}\n${own[3].content}`;
base.extensions = { regex_scripts: Array.from({ length: 9 }, (_, i) => ({ id: `f28-rx${i}`, scriptName: `Lamp ${i}`, findRegex: `/<lamp${i}>([\\s\\S]*?)<\\/lamp${i}>/g`, replaceString: '$1', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null })) };
fs.writeFileSync(PRE, JSON.stringify(base));
const PANELS = { persona: '#PersonaManagement', connection: '#rm_api_block', presets: '#left-nav-panel', formatting: '#AdvancedFormatting', lorebooks: '#WorldInfo', background: '#Backgrounds', settings: '#user-settings-block' };
const K = 'window.__stDesktopPageKit.parts', L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, PE = `document.querySelector('[data-stdesk-part="prompteditor"]').shadowRoot`, PIN = `document.querySelector('[data-stdesk-part="panel-pin"]')`;
let a, P;
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async (n, clip) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png', clip: { scale: 1, ...clip } })).result.data, 'base64')); } };
const open = async k => { await P.ev(`${K}.layout.openDrawer('${PANELS[k]}'); 'ok'`); await until(`document.querySelector('${PANELS[k]}').classList.contains('openDrawer')`); await sleep(350); };
const more = k => `document.querySelector('${PANELS[k]} [data-stdesk-part="panel-more"]')?.shadowRoot.querySelector('button')`, word = k => P.ev(`${more(k)}?.textContent || ''`), all = async (k, yes) => { if ((await word(k) === 'Usual settings') !== yes) { await P.ev(`${more(k)}.click(); 'ok'`); await sleep(200); } };
const seen = id => P.ev(`!!document.getElementById('${id}')?.offsetParent`), press = async id => { await P.ev(`document.getElementById('${id}').click(); 'ok'`); await sleep(220); };
const mouse = async (x, y, click) => { await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); if (click) for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(180); };
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.panels?.() && SillyTavern.getContext().characters.length > 0`, 90000);

try {
    a = await launch({ name: 'found28', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready();
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 6); await sleep(600);

    // ---- 28.1 A setting never goes away under the hand (every switch behind "All settings", in all panels) ----
    let tried = 0; const gone = [];
    for (const [k, s] of Object.entries(PANELS)) {
        await open(k); await all(k, false);
        const r = await P.ev(`await (async () => { const p = document.querySelector('${s}'), wait = ms => new Promise(r => setTimeout(r, ms)), out = [], l = [...p.querySelectorAll('input[type=checkbox][id]')].filter(e => e.closest('.stdesk-more-hide') && !e.disabled);
            for (const e of l) { const was = e.checked; e.click(); await wait(130); const came = !!e.offsetParent; e.click(); await wait(130); if (came && !e.offsetParent) out.push(e.id); if (e.checked !== was) e.click(); }
            return [l.length, out]; })()`);
        tried += r[0]; gone.push(...r[1]);
    }
    check('no switch goes away when it is switched back', tried > 80 && !gone.length, `${gone.length} of ${tried}: ${gone.slice(0, 5).join(', ')}`);
    await P.ev(`${K}.plus.panels().reset(); 'ok'`); await sleep(300);

    const FC = 'openai_function_calling', sees = `!!document.getElementById('${FC}')?.offsetParent`;
    await open('presets'); check('"Function calling" is one of all settings', !await seen(FC)); await all('presets', true); await press(FC); await press(FC); await all('presets', false);
    check('touched it stands with the usual ones, back at its first value too', await seen(FC));
    await open('settings'); await open('presets'); check('and when the panel was closed in between', await seen(FC));
    await P.send('Page.reload'); await sleep(2500); await ready(); await sleep(800); await open('presets'); check('and after a restart', await until(sees));

    // ---- The pin: in "All settings", at the setting under the mouse ----
    const over = async id => { const b = await P.ev(`(e => { e.scrollIntoView({ block: 'center' }); const r = (e.closest('label') || e).getBoundingClientRect(); return [r.left + 12, r.top + r.height / 2]; })(document.getElementById('${id}'))`); await sleep(150); await mouse(b[0] + 1, b[1]); await mouse(...b); };
    const pin = () => P.ev(`(h => { const b = h?.shadowRoot.querySelector('button'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, on: b.getAttribute('aria-pressed'), words: b.getAttribute('aria-label') }; })(${PIN})`);
    await over(FC); check('no pin among the usual settings', !await pin());
    await all('presets', true); await over(FC); let p = await pin(); check('in all settings a pin at the setting under the mouse, and it is in', p?.on === 'true', JSON.stringify(p)); await shot('pin', { x: 0, y: 0, width: 520, height: 1000 });
    const was = await P.ev(`document.getElementById('${FC}').checked`); if (p) await mouse(p.x, p.y, true); p = await pin(); check('a click takes it out, the switch stays as it is', p?.on === 'false' && await P.ev(`document.getElementById('${FC}').checked`) === was, JSON.stringify(p));
    await all('presets', false); check('it is behind "All settings" again', !await seen(FC));
    await all('presets', true); await press(FC); await all('presets', false); check('taken out it stays out, whatever its value', !await seen(FC));
    await all('presets', true); await press(FC); await over('squash_system_messages'); p = await pin(); if (p) await mouse(p.x, p.y, true); await all('presets', false); check('another one put in with its pin', await seen('squash_system_messages'));
    await all('presets', true); await over('stream_toggle'); p = await pin(); if (p) await mouse(p.x, p.y, true); await all('presets', false); check('one of the usual ones can be taken out as well', p?.on === 'true' && !await seen('stream_toggle'));
    await P.ev(`${K}.plus.panels().reset(); 'ok'`); await sleep(300); check('reset: as on the first day', await seen('stream_toggle') && !await seen('squash_system_messages') && !await seen(FC));
    // Another preset sets values by itself: what stood there stays while the panel is open
    await P.ev(`document.getElementById('squash_system_messages').checked = true; ${K}.plus.panels().soon(); 'ok'`); await sleep(350); const came = await seen('squash_system_messages');
    await P.ev(`document.getElementById('squash_system_messages').checked = false; ${K}.plus.panels().soon(); 'ok'`); await sleep(350); check('changed by a preset: it comes, and nothing goes while the panel is open', came && await seen('squash_system_messages'));
    await open('settings'); await open('presets'); check('opened anew: only what is usual or changed', !await seen('squash_system_messages'));

    // ---- No field too narrow to read, no choice cut off ----
    for (const [k, s] of Object.entries(PANELS)) {
        if (k === 'lorebooks') continue; // (Batches 31 and 32)
        await open(k); await all(k, true);
        const bad = await P.ev(`[...document.querySelectorAll('${s} :is(input[type=text], input[type=search], input:not([type]), select, textarea)')].filter(e => e.offsetParent && e.clientWidth < 70).map(e => e.id || e.className).slice(0, 6)`);
        check(`${k}: every field can be read`, !bad.length, bad.join(', ')); await all(k, false);
    }

    // ---- 28.4 The header says which chat it is ----
    const head = () => P.ev(`(b => ({ text: b.textContent, there: !b.hidden && b.getBoundingClientRect().width > 0 }))(${L}.querySelector('.quick-chat'))`);
    const h = await head(); check('a chat without a name of its own: its day and length', h.there && /, 6 messages$/.test(h.text), JSON.stringify(h));
    await P.ev(`${L}.querySelector('.quick-chat').click(); 'ok'`); await sleep(600); check('a click opens the chats', await P.ev(`!!${L}.querySelector('.menu .cb-row.now')`).catch(() => false)); await P.ev(`[...${L}.querySelectorAll('.cb-go')].at(-1).click(); 'ok'`); await sleep(600); check('from there to all of them', await P.ev(`document.querySelector('#right-nav-panel').classList.contains('openDrawer')`).catch(() => false));

    // ---- 28.2 A prompt opens at its beginning ----
    await P.ev(`$('#settings_preset_openai option').filter((_, o) => o.textContent === 'Found 28').prop('selected', true).trigger('change'); 'ok'`); if (await until(`!!document.querySelector('dialog[open] .popup-button-ok')`, 5000)) await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`); await sleep(2500);
    const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`;
    await P.ev(`${K}.prompteditor.open(); 'ok'`); await until(`${PL}?.querySelectorAll('.row').length > 6`);
    const choose = async i => { await P.ev(`[...${PL}.querySelectorAll('.row')].find(r => r.dataset.id === 'f28-${i}').querySelector('.name').click(); 'ok'`); await until(`${PE}.querySelector('.text [data-stdesk-ide-editor]')?.shadowRoot.querySelector('.cm-content')?.textContent.includes('of prompt ${i}:')`); await sleep(250); };
    const ED = `${PE}.querySelector('.text [data-stdesk-ide-editor]').shadowRoot`, top = () => P.ev(`Math.round(${ED}.querySelector('.cm-scroller').scrollTop)`), roll = async y => { await P.ev(`${ED}.querySelector('.cm-scroller').scrollTop = ${y}; 'ok'`); await sleep(250); };
    await choose(1); check('the first prompt: at its beginning', await top() === 0); await roll(700); check('scrolled: a line shows that there is more above', await P.ev(`${ED}.querySelector('.cm-host').classList.contains('above')`)); await shot('prompt-scrolled', { x: 0, y: 0, width: 1600, height: 1000 });
    await choose(2); check('another one: at its beginning too', await top() === 0, String(await top())); check('and no line', !await P.ev(`${ED}.querySelector('.cm-host').classList.contains('above')`)); await roll(300);
    await choose(1); check('back to the first: where one was', Math.abs(await top() - 700) < 25, String(await top())); await choose(2); check('and the second', Math.abs(await top() - 300) < 25, String(await top()));
    // (an Undo draws the text anew: it must not jump)
    await roll(500); await P.ev(`[...${PL}.querySelectorAll('.row')].find(r => r.dataset.id === 'f28-2').querySelector('.sw').click(); 'ok'`); await sleep(500); await P.ev(`${ED}.querySelector('.cm-content').blur(); 'ok'`);
    for (const type of ['keyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 }); await sleep(700);
    check('Undo: the text stays where it was', await P.ev(`${PL}.querySelectorAll('.row').length > 6`) && Math.abs(await top() - 500) < 25, String(await top()));
    await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(300); await P.ev(`${K}.prompteditor.open(); 'ok'`); await sleep(900); await choose(1); check('opened anew: at the beginning', await top() === 0, String(await top()));
    await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(300);

    // ---- The regexes of a prompt with a long text: never squeezed (Fox, 2026-12-25) ----
    await P.ev(`${K}.prompteditor.open(); 'ok'`); await sleep(900); await choose(3); await sleep(900);
    const room = () => P.ev(`(() => { const r = ${PE}.querySelector('.regex'), t = ${PE}.querySelector('.text'), p = ${PE}.querySelector('.pane'); return { shown: !r.hidden, high: Math.round(r.getBoundingClientRect().height), needs: r.scrollHeight, text: Math.round(t.getBoundingClientRect().height), pane: p.clientHeight, rows: r.querySelectorAll('.rx').length, inside: t.getBoundingClientRect().bottom <= p.getBoundingClientRect().bottom + 1 }; })()`);
    const shut = await room(); await shot('regex-folded', { x: 0, y: 0, width: 1600, height: 1000 }); check('folded: the whole line can be read', shut.shown && shut.high >= shut.needs && shut.high >= 30, JSON.stringify(shut));
    await P.ev(`${PE}.querySelector('.regex .fold').click(); 'ok'`); await sleep(500); const wide = await room(); await shot('regex-open', { x: 0, y: 0, width: 1600, height: 1000 }); check('unfolded: all nine are in sight, and the text still has room', wide.rows === 9 && wide.high >= wide.needs && wide.text > 300 && wide.inside, JSON.stringify(wide));
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 600, deviceScaleFactor: 1, mobile: false }); await sleep(500); const low = await room(); check('in a small window they share it, both can be used', low.high >= 120 && low.text >= 120 && low.inside, JSON.stringify(low)); await P.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await P.ev(`${PE}.querySelector('.regex .fold').click(); 'ok'`); await sleep(300); await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(300);

    // ---- 28.3 The row under a message, with "Expand message actions" ----
    await P.ev(`(() => { for (const x of document.querySelectorAll('#chat .extraMesButtons')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'f28-ext menu_button'; b.title = 'From an extension'; b.innerHTML = '<i class="fa-solid fa-thumbtack"></i>'; const no = b.cloneNode(true); no.className = 'f28-no menu_button f28-off'; x.append(b, no); } document.head.insertAdjacentHTML('beforeend', '<style>.f28-off { display: none; }</style>'); })(); 'ok'`);
    const row = () => P.ev(`(m => { const r = [...m.querySelectorAll('.mes_buttons .mes_button, .mes_buttons .f28-ext')].filter(e => e.getBoundingClientRect().width > 1 && getComputedStyle(e).visibility !== 'hidden').map(e => ({ c: [...e.classList].find(x => /^(mes_(?!button)|extraMes|sd_|f28)/.test(x)), r: e.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left);
        const card = m.querySelector('.mes_block').getBoundingClientRect(), inset = parseFloat(getComputedStyle(m.querySelector('.mes_block'), '::after').bottom) || 0;
        return { order: r.map(x => x.c), tops: [...new Set(r.map(x => Math.round(x.r.top + x.r.height / 2)))], heights: [...new Set(r.map(x => Math.round(x.r.height)))], gaps: r.slice(1).map((x, i) => Math.round(x.r.left - r[i].r.right)), under: Math.round(Math.min(...r.map(x => x.r.top)) - (card.bottom - inset)) }; })(document.querySelector('#chat .last_mes'))`);
    // (the last message is one of the user's: it has the card)
    const short = await row(); check('short: edit, copy, ⋯', short.order.join() === 'mes_edit,mes_copy,extraMesButtonsHint', JSON.stringify(short)); check('short: below the card', short.under >= 0, String(short.under));
    await P.ev(`document.body.classList.add('expandMessageActions'); 'ok'`); await sleep(300); const long = await row(); await shot('row', { x: 400, y: 600, width: 1100, height: 400 });
    check('all of them: edit and copy first', long.order[0] === 'mes_edit' && long.order[1] === 'mes_copy' && long.order.length > 7, long.order.join()); check('the one of an extension is there, in line and of the same height', long.order.includes('f28-ext') && long.tops.length === 1 && long.heights.length === 1, JSON.stringify([long.tops, long.heights]));
    check('one that its extension hides stays hidden', await P.ev(`[...document.querySelectorAll('.f28-no')].every(e => e.getBoundingClientRect().width === 0)`)); check('evenly spaced', new Set(long.gaps).size === 1, long.gaps.join()); check('below the card', long.under >= 0, String(long.under));
    await P.ev(`document.body.classList.remove('expandMessageActions'); 'ok'`);
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); fs.writeFileSync(SET, saved); fs.rmSync(PRE, { force: true }); }
finish();
