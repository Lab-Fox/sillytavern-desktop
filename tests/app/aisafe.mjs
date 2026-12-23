// The AI's small panel and the preset window when something goes wrong or two things happen at
// once: a Save that fails, work on another preset, a model with lower limits, an add-on that asks
// in the middle of a reply, small windows, the keyboard.
//   node tests/app/aisafe.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The AI is a made-up one on this PC.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, addProfile } from '../copilot/clone-setup.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const PORT = 20130, DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
const A = 'AS preset one', B = 'AS preset two', C = 'AS preset three', FILE = path.join(DIR, `${A}.json`);
let a, P, fake;
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(80); } return false; };
const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, W = `document.querySelector('[data-stdesk-part="presets"]').shadowRoot`, K = 'window.__stDesktopPageKit';
const g = id => `${L}.querySelector('[data-guide="${id}"]')`, menu = `${L}.querySelector('.menu')`;
const click = async ([x, y]) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(180); };
const on = async e => click(await P.ev(`(() => { const e = (${e}); if (e.closest('.row')) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
const KEYS = { Escape: 27, Enter: 13, Tab: 9 };
const key = async (k, text) => { await P.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: KEYS[k], ...(k === 'Enter' ? { text: '\r' } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: KEYS[k] }); await sleep(180); };
const seg = (id, t) => `[...${L}.querySelectorAll('[data-guide="${id}"]')].find(b => (b.firstElementChild || b).textContent.trim() === '${t}')`;
const isPanel = () => P.ev(`(() => { const m = ${menu}; return !m.hidden && !!m.querySelector('.ai-panel'); })()`);
const openPanel = async () => { if (!await isPanel()) await on(g('layout-chip-ai')); };
const DOT = `(d => !!d && d.getBoundingClientRect().width > 3)(${L}.querySelector('.ai-dot'))`, dot = () => P.ev(DOT);
const oai = k => P.ev(`SillyTavern.getContext().chatCompletionSettings.${k}`);
const put = (id, v) => P.ev(`(() => { const i = document.querySelector('${id}'); i.value = '${v}'; jQuery(i).trigger('input'); return 'ok'; })()`);
const pm = `SillyTavern.getContext().getPresetManager('openai')`;
const use = async n => { await P.ev(`(() => { const p = ${pm}; p.selectPreset(p.findPreset('${n}')); return 'ok'; })()`); await sleep(1300); };
const saved = async (k, v) => { for (let i = 0; i < 40; i++) { try { if (JSON.parse(fs.readFileSync(FILE, 'utf8'))[k] === v) return true; } catch { /* being written */ } await sleep(80); } return false; };
const send = async what => { const n = fake.requests.length; fake.reply({ text: 'Fine.' }); fake.reply({ text: 'Fine.' }); await P.ev(`await (async () => { ${what}; })(); 'ok'`); for (let i = 0; i < 60 && fake.requests.length === n; i++) await sleep(100); await sleep(500); return fake.requests.slice(n).map(r => r.body); };
const openWindow = async () => { await on(`${g('layout-chip-preset')}.querySelector('.chip-text')`); await until(`!${W}.querySelector('.overlay').hidden`); await until(`!!${row(A)}`, 3000); await sleep(400); }; // (500 presets on a busy PC take a moment)
const isWindow = () => P.ev(`!${W}.querySelector('.overlay').hidden`);
const closeAll = async () => { for (let i = 0; i < 4; i++) await key('Escape'); };
const row = n => `[...${W}.querySelectorAll('.row')].find(r => r.dataset.name === '${n}')`;
const item = t => `[...${W}.querySelectorAll('.menu-item')].find(b => b.textContent.trim() === '${t}')`;
const rowMenu = async (n, t) => { await on(`${row(n)}.querySelector('.rname')`.replace('.rname', '.more')); await on(item(t)); await sleep(300); };
const size = (width, height) => P.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^AS preset/.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();

try {
    fake = await fakeModel({ port: PORT });
    a = await launch({ name: 'aisafe', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!${K}?.parts?.presets`, 90000);
    await until(`!!document.querySelector('#chat .welcomePanel')`, 15000);
    await size(1340, 800); await openTestChat(P, 4); await sleep(400);
    await addProfile(P, `http://127.0.0.1:${PORT}/v1`);
    await P.ev(`await SillyTavern.getContext().executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`);
    check('(connected to the made-up AI)', await until(`!document.querySelector('#send_form.no-connection')`));
    await P.ev(`await (async () => { localStorage.removeItem('stdesk-ai'); const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')); Object.assign(b, { temperature: 1.2, openai_max_tokens: 400, openai_max_context: 100000, max_context_unlocked: true, stream_openai: false, chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:${PORT}/v1', custom_model: 'fake-model' }); for (const n of ${JSON.stringify([C, B, A])}) await p.savePreset(n, structuredClone(b)); })(); 'ok'`);
    await use(A); await P.ev(`await SillyTavern.getContext().executeSlashCommandsWithOptions('/api custom'); 'ok'`); await sleep(900);
    check('(nothing changed yet)', !await dot() && await P.ev(`${pm}.getSelectedPresetName()`) === A);

    // 1. A Save that fails
    await put('#openai_max_tokens', 555); await until(DOT, 5000);
    await P.ev(`(() => { window.asFetch = window.fetch; window.fetch = (u, o) => /api\\/presets\\/save/.test(String(u)) ? Promise.resolve(new Response('{}', { status: 500 })) : window.asFetch(u, o); return 'ok'; })()`);
    await openPanel(); await on(g('ai-save')); await sleep(4500);
    check('a Save that fails: still not saved', await dot());
    await closeAll(); await openWindow(); await on(row(B)); await sleep(500);
    await P.ev(`[...${W}.querySelectorAll('.modal button')].find(b => /^Save$/.test(b.textContent.trim()))?.click(); 'ok'`); await sleep(4500);
    check('and the window doesn\'t switch away from it', await P.ev(`${pm}.getSelectedPresetName()`) === A && await oai('openai_max_tokens') === 555);
    await P.ev(`window.fetch = window.asFetch; 'ok'`); await closeAll();
    await use(A); await put('#openai_max_tokens', 555); await until(DOT, 5000);

    // 2. Work on another preset
    await openWindow(); await rowMenu(C, 'Delete…'); await P.ev(`[...${W}.querySelectorAll('.modal button')].find(b => /^Delete/.test(b.textContent.trim()))?.click(); 'ok'`);
    const gone = await (async () => { for (let i = 0; i < 50; i++) { if (!fs.existsSync(path.join(DIR, `${C}.json`))) return true; await sleep(100); } return false; })(); await sleep(1500);
    check('another preset deleted: the one in use is still not saved', gone && await dot() && await oai('openai_max_tokens') === 555, String(gone));
    await closeAll();

    // 3. SillyTavern's own Save
    await use(A); await put('#openai_max_tokens', 560); await until(DOT, 5000);
    await P.ev(`document.querySelector('#update_oai_preset').click(); 'ok'`);
    check('saved with SillyTavern\'s own button: the dot goes', await saved('openai_max_tokens', 560) && await until(`!(${DOT})`, 4000));

    // 4. A model that takes less
    const source = await P.ev(`document.querySelector('#chat_completion_source').value`);
    await P.ev(`(() => { const s = document.querySelector('#chat_completion_source'); s.value = 'openai'; jQuery(s).trigger('change'); return 'ok'; })()`); await sleep(900);
    await P.ev(`(() => { const u = document.querySelector('#oai_max_context_unlocked'); if (u.checked) { u.checked = false; jQuery(u).trigger('input'); } const m = document.querySelector('#model_openai_select'); m.value = [...m.options].map(o => o.value).find(v => v === 'gpt-4') || m.options[0].value; jQuery(m).trigger('change'); return 'ok'; })()`); await sleep(2500);
    const low = await oai('openai_max_context');
    const un = await P.ev(`${K}.parts.presets.unsaved()`);
    check('a model with a smaller context: nothing to save', low < 100000 && !un.includes('openai_max_context') && !un.includes('temperature'), JSON.stringify([low, un]));
    await put('#top_p_openai', '0.5');
    check('what one changes oneself still counts', await until(`${K}.parts.presets.unsaved().includes('top_p')`, 6000), JSON.stringify([await oai('top_p_openai'), await P.ev(`${K}.parts.presets.unsaved()`)]));
    await P.ev(`(() => { const s = document.querySelector('#chat_completion_source'); s.value = '${source}'; jQuery(s).trigger('change'); return 'ok'; })()`); await sleep(600); await use(B); await use(A);
    await P.ev(`await SillyTavern.getContext().executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`); await until(`!document.querySelector('#send_form.no-connection')`); await sleep(900);

    // 5. An add-on asks in the middle of a reply
    await openPanel(); await on(seg('ai-style', 'Wild')); await closeAll();
    await P.ev(`(() => { const c = SillyTavern.getContext(); let once = true; window.asAsk = async type => { if (type === 'quiet' || !once) return; once = false; await c.generateQuietPrompt({ quietPrompt: 'Sum up.' }); }; c.eventSource.on(c.eventTypes.GENERATION_AFTER_COMMANDS, window.asAsk); return 'ok'; })()`);
    const two = await send(`SillyTavern.getContext().generate('regenerate')`);
    check('an add-on asks in the middle of a reply: Wild is for the reply, not for its question', two.length === 2 && two[1].temperature > two[0].temperature, JSON.stringify(two.map(b => b.temperature)));
    await P.ev(`(() => { const c = SillyTavern.getContext(); c.eventSource.removeListener(c.eventTypes.GENERATION_AFTER_COMMANDS, window.asAsk); return 'ok'; })()`);

    // 5, 11. Text connections (their events by hand; nothing is sent)
    const api = v => P.ev(`(() => { const s = document.querySelector('#main_api'); s.value = '${v}'; jQuery(s).trigger('change'); return 'ok'; })()`);
    await api('textgenerationwebui'); await sleep(1500);
    const text = await P.ev(`await (async () => { const c = SillyTavern.getContext(), t = c.eventTypes, e = c.eventSource, out = {};
        await e.emit(t.GENERATION_STARTED, 'normal', {}, false);
        await e.emit(t.GENERATION_STARTED, 'quiet', {}, false); const q = { temperature: 1 }; await e.emit(t.GENERATE_AFTER_DATA, q, false); out.quiet = q.temperature;
        const r = { temperature: 1 }; await e.emit(t.GENERATE_AFTER_DATA, r, false); out.reply = r.temperature;
        const x = { temperature: 1 }; await e.emit(t.GENERATE_AFTER_DATA, x, false); out.after = x.temperature; return out; })()`);
    check('a text connection: Wild for the reply, not for a question in the middle of it', text.quiet === 1 && text.reply === 1.3 && text.after === 1, JSON.stringify(text));
    await sleep(1200); const t0 = await dot(), was = await P.ev(`document.querySelector('#amount_gen').value`);
    await openPanel(); await on(g('ai-limit')); await P.ev(`${g('ai-limit')}.select(); 'ok'`); await P.send('Input.insertText', { text: String(+was + 33) }); await key('Enter');
    check('a text connection: Limit is part of the preset, so there is something to save', !t0 && await until(DOT, 5000), JSON.stringify([t0, was]));
    await closeAll(); await api('novel'); await sleep(2500);
    check('its limit isn\'t a change in another service\'s preset', !await dot(), JSON.stringify(await P.ev(`${K}.parts.presets.unsaved()`)));
    await api('textgenerationwebui'); await sleep(800); await put('#amount_gen', was); await sleep(300); await api('openai'); await sleep(1500);
    await openPanel(); if (await P.ev(`${seg('ai-style', 'Wild')}.getAttribute('aria-pressed')`) === 'true') await on(seg('ai-style', 'Preset')); await closeAll();

    // 14. Limit typed with real keys, then a click in the chat
    await openPanel(); await on(g('ai-limit')); await P.ev(`${g('ai-limit')}.select(); 'ok'`); await P.send('Input.insertText', { text: '432' }); await click([700, 420]); await sleep(300);
    check('a number typed and a click beside the panel: it counts', !await isPanel() && await oai('openai_max_tokens') === 432, String(await oai('openai_max_tokens')));
    await openPanel(); await on(g('ai-limit')); await P.ev(`${g('ai-limit')}.select(); 'ok'`); await P.send('Input.insertText', { text: '433' }); await key('Escape'); await sleep(300);
    check('and with Escape', !await isPanel() && await oai('openai_max_tokens') === 433, String(await oai('openai_max_tokens')));

    // 6. The window stays inside the page
    await use(A);
    await P.ev(`await (async () => { const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('${A}')); for (let i = 10; i < 34; i++) await p.savePreset('AS preset ' + i, structuredClone(b)); p.selectPreset(p.findPreset('${A}')); })(); 'ok'`); await sleep(1500);
    await size(1340, 560);
    await on(g('layout-open-ai')); await on(g('ai-preset')); await sleep(500);
    const head = `${W}.querySelector('[data-collapse="all"], .sec-head[data-collapse]')`;
    if (await P.ev(`!!${head}`)) { await P.ev(`(() => { const l = ${W}.querySelector('.list'); return 'ok'; })()`); for (let i = 0; i < 2; i++) { if (i) { await closeAll(); await on(g('layout-open-ai')); await on(g('ai-preset')); await sleep(500); } await on(`${W}.querySelector('[data-collapse="all"]')`); await sleep(250);
        const b = await P.ev(`(r => [Math.round(r.top), Math.round(r.bottom), innerHeight])(${W}.querySelector('.panel').getBoundingClientRect())`); check(`${i ? 'opened again' : 'a section closed'}: the whole window is in the page`, b[0] >= 0 && b[1] <= b[2], JSON.stringify(b)); } }
    else check('(there are sections)', false);
    await closeAll(); await size(1340, 430); await put('#openai_max_tokens', 600); await use(A); await sleep(300);
    await on(g('layout-open-ai')); await put('#openai_max_tokens', 611); await until(`!!${g('ai-save')}?.getBoundingClientRect().width`, 5000); await sleep(200);
    const pb = await P.ev(`(r => [Math.round(r.top), Math.round(r.bottom), innerHeight])(${menu}.getBoundingClientRect())`);
    check('"Not saved" appears while the panel is open: it stays in the page', pb[0] >= 0 && pb[1] <= pb[2], JSON.stringify(pb));
    await closeAll(); await size(1340, 800); await use(A);

    // 9. A click beside a menu only closes it
    await openWindow(); await on(row(B)); // (chosen: B)
    await sleep(1500); await use(A); await openWindow();
    await on(`${row(A)}.querySelector('.more')`); const m1 = await P.ev(`!${W}.querySelector('.menu').hidden`);
    await P.ev(`${row(B)}.scrollIntoView({ block: 'nearest' }); 'ok'`); await on(`${row(B)}.querySelector('.star')`.replace('.star', '.rname')); await sleep(900);
    check('a click on a row beside an open menu only closes the menu', m1 && await P.ev(`${W}.querySelector('.menu').hidden`) && await isWindow() && await P.ev(`${pm}.getSelectedPresetName()`) === A);
    await on(`${W}.querySelector('.top .more')`); await on(`${W}.querySelector('.top .more')`);
    check('⋯ again closes its menu', await P.ev(`${W}.querySelector('.menu').hidden`) && await isWindow());
    await on(`${W}.querySelector('.top .more')`); await click([300, 700]);
    check('a click beside the window closes the menu first, then the window', await isWindow() && await P.ev(`${W}.querySelector('.menu').hidden`)); await click([300, 700]); check('(then the window)', !await isWindow());

    // 10. Details remembered, a narrow page
    await P.ev(`localStorage.setItem('stdesk-presets.details', '1'); 'ok'`); await size(660, 800); await sleep(300);
    await P.ev(`${K}.parts.presets.openFor(document.querySelector('#settings_preset_openai')); 'ok'`); await sleep(600);
    check('a narrow page starts with the list, whatever is remembered', await P.ev(`${W}.querySelector('.list').getBoundingClientRect().width > 100`) && await P.ev(`localStorage.getItem('stdesk-presets.details')`) === '1');
    await closeAll(); await P.ev(`localStorage.removeItem('stdesk-presets.details'); 'ok'`); await size(1340, 800); await sleep(300);

    // 12. No temperature last time: still to be picked
    await P.ev(`await (async () => { const c = SillyTavern.getContext(), drop = d => { delete d.temperature; }; c.eventSource.makeFirst(c.eventTypes.CHAT_COMPLETION_SETTINGS_READY, drop); window.asDrop = drop; })(); 'ok'`);
    await send(`SillyTavern.getContext().generate('regenerate')`); await P.ev(`(() => { const c = SillyTavern.getContext(); c.eventSource.removeListener(c.eventTypes.CHAT_COMPLETION_SETTINGS_READY, window.asDrop); return 'ok'; })()`);
    await openPanel(); await on(seg('ai-style', 'Wild')); await closeAll();
    const w = (await send(`SillyTavern.getContext().generate('regenerate')`))[0];
    check('Style can be picked although the model took no temperature last time', w?.temperature > 1.2, String(w?.temperature));

    // 13. The keyboard
    const at = () => P.ev(`(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e?.closest?.('[data-guide]')?.dataset.guide || e?.className || e?.tagName; })()`);
    await P.ev(`${g('layout-open-ai')}.focus(); 'ok'`); await key('Enter'); const k1 = await at(); await key('Escape'); const k2 = await at();
    check('by keyboard: Enter goes into the panel, Escape back to its icon', k1 === 'ai-model' && k2 === 'layout-open-ai', JSON.stringify([k1, k2]));
    await openWindow(); let stop = ''; for (let i = 0; i < 6 && stop !== 'ui-preset-row-more'; i++) { await key('Tab'); stop = await at(); }
    if (stop === 'ui-preset-row-more') await key('Enter'); const k3 = await P.ev(`!${W}.querySelector('.menu').hidden && ${W}.activeElement?.classList.contains('menu-item')`);
    check('by keyboard: the ⋯ of a preset can be reached and opens its menu', stop === 'ui-preset-row-more' && k3, JSON.stringify([stop, k3]));
    await closeAll();
} catch (e) { check('test ran to the end without an exception', false, String(e.stack || e)); }
finally { // (SillyTavern must not be left with a preset that is gone: the next suite would start with it)
    try { await P?.ev(`await (async () => { localStorage.removeItem('stdesk-ai'); const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 1500)); for (const n of [...document.querySelector('#settings_preset_openai').options].map(o => o.text).filter(t => /^AS preset/.test(t))) await p.deletePreset(n); await new Promise(r => setTimeout(r, 1800)); })(); 'ok'`); } catch { /* closed */ }
    await a?.quit(); await fake?.close(); clean(); }
finish();
