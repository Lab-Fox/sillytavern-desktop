// Settings inside a preset (shared/presetsettings.js) in the AI's small panel (page/aipanel.js):
// shown, changed, saved, sent; and the same preset without SillyTavern+.
//   node tests/app/presetsettings.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The AI is a made-up one on this PC.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS, QUICK, PRESETS_OPEN } from './lib.mjs';
import { openTestChat, skipWelcome, addProfile } from '../copilot/clone-setup.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const PORT = 20133, DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
let a, P, fake;
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(80); } return false; };
const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, K = 'window.__stDesktopPageKit', C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`;
const g = id => `${id.startsWith('ai-') ? QUICK : L}.querySelector('[data-guide="${id}"]')`, menu = `${L}.querySelector('.menu')`;
const click = async ([x, y]) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(180); };
const on = async e => click(await P.ev(`(() => { const e = (${e}); if (e.closest('.ai-panel, [data-stdesk-part]') && !e.closest('.menu')) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
const KEYS = { Enter: [13, '\r'], Escape: [27], Tab: [9], ArrowDown: [40] };
const key = async k => { await P.send('Input.dispatchKeyEvent', { type: KEYS[k][1] ? 'keyDown' : 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: KEYS[k][0], ...(KEYS[k][1] ? { text: KEYS[k][1] } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: KEYS[k][0] }); await sleep(180); };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const isPanel = () => P.ev(PRESETS_OPEN);
const openPanel = async () => { if (!await isPanel()) { await on(g('layout-chip-ai')); await until(PRESETS_OPEN); await sleep(450); } };
const closePanel = async () => { if (await isPanel()) { await on(g('layout-chip-ai')); await until(`!${PRESETS_OPEN}`); await sleep(200); } };
const rowOf = label => `[...${QUICK}.querySelectorAll('.ai-settings .ai-setting')].find(r => r.firstChild.textContent === ${JSON.stringify(label)})`, ctl = label => `${rowOf(label)}.querySelector('[data-guide="ai-setting"]')`;
const rows = () => P.ev(`[...${QUICK}.querySelectorAll('.ai-settings .ai-setting')].map(r => { const c = r.control; return [r.firstChild.textContent, c.tagName.toLowerCase(), c.getAttribute('role') === 'switch' ? c.getAttribute('aria-checked') : c.value].join('|'); })`);
const DOT = `(d => !!d && d.getBoundingClientRect().width > 3)(${L}.querySelector('.ai-dot'))`;
const text = id => P.ev(`${C}.chatCompletionSettings.prompts.find(p => p.identifier === '${id}')?.content`);
const type = async (label, v) => { await openPanel(); await on(ctl(label)); await P.ev(`${ctl(label)}.select(); 'ok'`); await P.send('Input.insertText', { text: v }); await sleep(60); };
const send = async () => { const n = fake.requests.length; fake.reply({ text: 'Fine.' }); await P.ev(`await ${C}.generate('regenerate'); 'ok'`); for (let i = 0; i < 60 && fake.requests.length === n; i++) await sleep(100); await sleep(400); return (fake.requests[n]?.body?.messages || []).map(m => m.content); };
const use = async n => { await P.ev(`(() => { const p = ${pm}; p.selectPreset(p.findPreset('${n}')); return 'ok'; })()`); await sleep(1300); };
const size = () => P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 800, deviceScaleFactor: 1, mobile: false });
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !!${K}?.ai && !!${K}.parts?.presets && ${C}.characters.length > 0 && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('.menu') && !document.querySelector('.splash-screen')`, 60000);

const A = 'PS test preset', B = 'PS plain preset', MANY = 'PS many settings', A2 = 'PS test preset 2';
const noteOf = label => P.ev(`(n => n && !n.hidden && n.classList.contains('ai-note') ? n.textContent : '')(${rowOf(label)}.nextSibling)`), val = label => P.ev(`${ctl(label)}.value`);
const SETTINGS = `{{// @setting Response length | number 50-2000 | words | default 300 }}
{{setvar::length::300}}
{{// @setting Theme | choice Cozy, Dark, Slow burn }}
{{setvar::theme::Dark}}
{{// @setting Show thoughts | switch }}
{{setvar::thoughts::on}}
{{// @setting Writer | text }}
{{setvar::writer::a dry novelist}}
{{trim}}`;
const USE = 'Response Length: {{getvar::length}} words. Written by {{getvar::writer}}.{{if .thoughts}} Show thoughts.{{/if}}{{if {{.theme == Dark}}}} Hope is rare.{{/if}}{{if {{.length > 500}}}} Take time.{{/if}}';
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^PS (test|plain|many)/.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();
// (also after a crash: the macro engine is off in the middle of this)
const OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;

try {
    fake = await fakeModel({ port: PORT });
    a = await launch({ name: 'presetsettings', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await ready(); await size(); await openTestChat(P, 4); await sleep(500);
    await addProfile(P, `http://127.0.0.1:${PORT}/v1`);
    await P.ev(`await ${C}.executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`);
    check('(connected to the made-up AI)', await until(`!document.querySelector('#send_form.no-connection')`));
    await P.ev(`await (async () => { const p = ${pm}, base = () => Object.assign(structuredClone(p.getCompletionPresetByName('Default')), { temperature: 1, openai_max_tokens: 400, stream_openai: false, chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:${PORT}/v1', custom_model: 'fake-model' });
        const add = (b, id, content, first) => { const list = b.prompt_order.find(x => x.character_id === 100001).order; b.prompts.push({ identifier: id, name: id, role: 'system', content, system_prompt: false, marker: false }); list[first ? 'unshift' : 'push']({ identifier: id, enabled: true }); return b; };
        await p.savePreset('${B}', base());
        const many = Array.from({ length: 9 }, (_, i) => '{{// @setting ' + (i ? 'Number ' + i : '<img src=x onerror=window.psBad=1>') + ' | number }}{{setvar::n' + i + '::' + i + '}}').join('\\n') + '{{trim}}';
        await p.savePreset('${MANY}', add(base(), 'ps-many', many, true));
        await p.savePreset('${A2}', add(add(base(), 'ps-settings', ${JSON.stringify(SETTINGS.replace('::300}}', '::222}}'))}, true), 'ps-use', ${JSON.stringify(USE)}));
        await p.savePreset('${A}', add(add(base(), 'ps-settings', ${JSON.stringify(SETTINGS)}, true), 'ps-use', ${JSON.stringify(USE)})); })(); 'ok'`);
    await use(B); await openPanel();
    check('a preset without settings: nothing more in the panel', await P.ev(`!${QUICK}.querySelector('.ai-settings .ai-setting')`) && (await rows()).length === 0); await closePanel();

    // Shown
    await use(A); await openPanel(); await shot('1-settings');
    check('the four settings stand under the preset, with the maker\'s values', JSON.stringify(await rows()) === JSON.stringify(['Response length|input|300', 'Theme|select|Dark', 'Show thoughts|button|true', 'Writer|textarea|a dry novelist']), JSON.stringify(await rows()));
    const box = await P.ev(`(() => { const m = ${QUICK}.querySelector('.ai-panel'), r = m.getBoundingClientRect(), p = document.querySelector('#left-nav-panel').getBoundingClientRect(); return { in: r.left >= p.left && r.right <= p.right, wide: m.scrollWidth > m.clientWidth, high: m.scrollHeight > m.clientHeight + 1, over: [...m.querySelectorAll('.ai-setting')].some(x => x.scrollWidth > x.clientWidth + 1) }; })()`);
    check('all of it fits', box.in && !box.wide && !box.high && !box.over, JSON.stringify(box));
    check('only shown: nothing to save, no way back at the start value', !await P.ev(DOT) && await P.ev(`${rowOf('Response length')}.back.hidden`)); await closePanel();
    const s0 = await send(), said = l => l.find(t => /Response Length/.test(t)) || '';
    check('sent as SillyTavern fills it in, without the settings prompt', said(s0) === 'Response Length: 300 words. Written by a dry novelist.Show thoughts.Hope is rare.' && !s0.some(t => !String(t).trim() || /@setting|setvar/.test(t)), JSON.stringify([said(s0), s0.length]));

    // Changed
    await type('Response length', '600'); await key('Enter');
    check('a number, typed: only the value in the prompt changes', await text('ps-settings') === SETTINGS.replace('::300}}', '::600}}'), await text('ps-settings'));
    check('there is something to save now, and a way back', await until(DOT, 5000) && await P.ev(`!${rowOf('Response length')}.back.hidden && ${g('ai-save')}.getBoundingClientRect().width > 3`)); await shot('2-changed');
    await P.ev(`(() => { const c = ${ctl('Theme')}; c.value = 'Slow burn'; c.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`); await sleep(150);
    await on(ctl('Show thoughts'));
    await type('Writer', 'a poet::like {{char}}'); await key('Escape'); await sleep(200);
    check('a text is kept when Escape closes the panel', !await isPanel() && (await text('ps-settings')).includes('{{setvar::writer}}a poet::like {{char}}{{/setvar}}'), await text('ps-settings'));
    const s1 = await send();
    check('the choices switch the other prompts', said(s1) === 'Response Length: 600 words. Written by a poet::like Seraphina.Take time.', said(s1));

    // Refused, clamped, back
    await type('Response length', 'many'); await key('Enter');
    check('a word is no number: it says so right there and nothing changes', await P.ev(`${rowOf('Response length')}.nextSibling.textContent`) === 'A number from 50 to 2000.' && (await text('ps-settings')).includes('::600}}')); await shot('3-refused');
    await type('Response length', '99999'); await key('Enter');
    check('more than the maker allows: the most there is', (await text('ps-settings')).includes('::2000}}') && await P.ev(`${ctl('Response length')}.value`) === '2000' && !await noteOf('Response length'));
    await on(`${rowOf('Response length')}.back`);
    check('back to the start value', (await text('ps-settings')).includes('::length::300}}') && await P.ev(`${rowOf('Response length')}.back.hidden`));
    await type('Writer', 'two {{open'); await key('Enter');
    check('half a macro is refused', /partner/.test(await noteOf('Writer')) && (await text('ps-settings')).includes('a poet::like')); await closePanel();

    // What was refused stays to be mended
    await openPanel();
    check('it is still there when the panel opens again, with the reason', await val('Writer') === 'two {{open' && /partner/.test(await noteOf('Writer')), await val('Writer'));
    await on(ctl('Show thoughts')); await sleep(1200);
    check('and after another setting was changed', await val('Writer') === 'two {{open' && /partner/.test(await noteOf('Writer')), await val('Writer')); await on(ctl('Show thoughts'));
    await type('Writer', 'half {{again'); await P.ev(`document.querySelectorAll('#toast-container .toast').forEach(e => e.remove()); 'ok'`); await click([700, 500]); await sleep(900);
    check('a click beside the panel: one can see that nothing was changed', await isPanel() ? /partner/.test(await noteOf('Writer')) : /Writer/.test(await P.ev(`document.querySelector('#toast-container')?.innerText || ''`)), await P.ev(`document.querySelector('#toast-container')?.innerText || ''`));
    await type('Writer', 'a poet::like {{char}}'); await key('Enter'); check('mended: the message goes', !await noteOf('Writer') && (await text('ps-settings')).includes('a poet::like')); await closePanel();

    // Another preset with the same settings while one types
    await type('Response length', '911'); await use(A2); await P.ev(`${L}.activeElement?.blur(); 'ok'`); await sleep(300);
    check('half a value never lands in another preset', (await text('ps-settings')).includes('::222}}') && await val('Response length') === '222', await text('ps-settings')); await closePanel();
    await use(A); await P.ev(`document.querySelectorAll('#toast-container .toast').forEach(e => e.remove()); 'ok'`);
    await type('Response length', '600'); await key('Enter'); await P.ev(`(() => { const c = ${ctl('Theme')}; c.value = 'Slow burn'; c.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`); await closePanel();

    // Kept, saved
    const before = await text('ps-settings');
    await sleep(1500); await P.send('Page.reload'); await sleep(2500); await ready(); await size(); await sleep(1500);
    check('after a restart: as it was, and still not saved', await text('ps-settings') === before && await until(DOT, 6000));
    await openPanel(); await on(g('ai-save'));
    let file = ''; for (let i = 0; i < 50 && file !== before; i++) { try { file = JSON.parse(fs.readFileSync(path.join(DIR, `${A}.json`), 'utf8')).prompts.find(p => p.identifier === 'ps-settings').content; } catch { /* being written */ } await sleep(100); }
    check('Save writes it into the preset; the dot goes', file === before && await until(`!${DOT}`, 5000)); await closePanel();
    await use(B); await use(A); await openPanel();
    check('another preset and back: the saved values', (await rows())[1] === 'Theme|select|Slow burn', JSON.stringify(await rows()));

    // By hand, and from SillyTavern's own list
    const setText = (id, t) => P.ev(`(async () => { const m = (await import('/scripts/openai.js')).promptManager; m.serviceSettings.prompts.find(p => p.identifier === '${id}').content = ${JSON.stringify(t)}; await m.saveServiceSettings(); return 'ok'; })()`);
    await setText('ps-settings', SETTINGS.replace('::300}}', '::120}}'));
    check('written into the prompt by hand: the open panel shows it', await until(`${ctl('Response length')}.value === '120'`, 5000)); await closePanel();
    // (the panel first: opened after it, it would close the form)
    const write = async v => { await P.ev(`(c => { c.value = '${v}'; c.dispatchEvent(new Event('change', { bubbles: true })); })(${ctl('Response length')}); 'ok'`); await sleep(250); }; await openPanel();
    await P.ev(`(async () => { const m = (await import('/scripts/openai.js')).promptManager; m.loadPromptIntoEditForm(m.getPromptById('ps-settings')); m.showPopup?.(); return 'ok'; })()`); await sleep(400);
    await write('130');
    const FORM = `document.querySelector('#completion_prompt_manager_popup_entry_form_prompt')`;
    check('SillyTavern\'s own form for this prompt is open: it has the new value too', (await P.ev(`${FORM}.value`)).includes('::130}}'));
    await P.ev(`${FORM}.value += ' // mine'; 'ok'`); await write('140');
    check('also when something was changed in the form, and that stays', /::140}}[\s\S]* \/\/ mine$/.test(await P.ev(`${FORM}.value`))); await closePanel();
    await P.ev(`(async () => { const m = (await import('/scripts/openai.js')).promptManager; m.hidePopup?.(); m.clearEditForm?.(); m.getPromptOrderEntry(m.activeCharacter, 'ps-settings').enabled = false; await m.saveServiceSettings(); return 'ok'; })()`); await sleep(300); await openPanel();
    check('its prompt is switched off: the settings go', await P.ev(`!${QUICK}.querySelector('.ai-settings .ai-setting')`)); await closePanel();
    await use(B); await use(A);

    // In the main prompt: SillyTavern has a second box for it
    const main0 = await text('main');
    await setText('main', '{{// @setting Mood | text }}{{setvar::mood::calm}}Write.'); await P.ev(`document.querySelector('#main_prompt_quick_edit_textarea').value = ${JSON.stringify('{{// @setting Mood | text }}{{setvar::mood::calm}}Write.')}; 'ok'`);
    await type('Mood', 'wild'); await key('Enter'); await closePanel();
    await P.ev(`document.querySelector('#main_prompt_quick_edit_textarea').dispatchEvent(new Event('blur')); 'ok'`); await sleep(300);
    check('a look into SillyTavern\'s quick edit box does not bring the old value back', (await text('main')).includes('::wild}}'), await text('main'));
    await setText('main', main0); await use(B); await use(A);

    // What the panel writes is what SillyTavern reads
    const engine = await P.ev(`(() => { const S = window.__stDesktopPresetSettings, sub = t => ${C}.substituteParams(t), start = '{{// @setting W | text }}{{setvar::psw::x}}[{{getvar::psw}}]', out = [];
        for (const v of ['plain', 'a::b', 'a | b', 'a { b', 'a } b', 'two\\nlines', 'like {{char}}', '{{user}}: "hi"', '', '12.5', '/slash # hash', '😀 é']) { const w = S.writeSetting(start, 'psw', v), got = sub(w.content); if (got !== '[' + sub(v) + ']') out.push([v, got]); } return out; })()`);
    check('every text comes out of SillyTavern as it was typed', Array.isArray(engine) && !engine.length, JSON.stringify(engine));

    // Many, and a name that is no HTML
    await use(MANY); await openPanel(); await shot('4-many');
    check('nine settings: six, and "3 more"', (await rows()).length === 6 && await P.ev(`${g('ai-setting-more')}.textContent`) === '3 more');
    await on(g('ai-setting-more')); check('then all nine', (await rows()).length === 9);
    check('a name is only text', (await rows())[0].startsWith('<img') && !await P.ev(`!!window.psBad`));
    await closePanel(); await use(A); await setText('ps-settings', SETTINGS); 
    // (SillyTavern asks once to turn the engine on when a text has {{if}} or a comment: as if that was answered with No)
    await P.ev(`(await import('/scripts/util/AccountStorage.js')).accountStorage.setItem('slash_command_experimental_engine_warning_shown', 'true'); ${C}.powerUserSettings.experimental_macro_engine = false; ${K}.ai.refresh(); 'ok'`); await openPanel(); await shot('5-engine-off');
    check('the macro engine is off: it says so', await P.ev(`(e => !!e && !e.hidden)([...${QUICK}.querySelectorAll('.ai-body > .ai-hint')].find(e => /Experimental Macro Engine/.test(e.textContent)))`)); 
    await type('Writer', 'like {{char}}'); await key('Enter');
    check('and then a text that needs it is refused, a plain one works', /Macro Engine/.test(await noteOf('Writer')) && await text('ps-settings') === SETTINGS, await text('ps-settings'));
    await type('Writer', 'a poet | a drunk'); await key('Enter'); const old = await P.ev(`${C}.substituteParams(${C}.chatCompletionSettings.prompts.find(p => p.identifier === 'ps-settings').content + 'W={{getvar::writer}} L={{getvar::length}}')`);
    check('and SillyTavern\'s old engine reads it', /W=a poet \| a drunk L=300$/.test(old), old);
    await P.ev(`${C}.powerUserSettings.experimental_macro_engine = true; ${K}.ai.refresh(); 'ok'`); await closePanel(); await use(B);

    // While a reply is written
    await use(A);
    const now0 = /::length::(\d+)/.exec(await text('ps-settings'))[1];
    const n = fake.requests.length; fake.reply({ text: 'Slow.', delayMs: 1500 });
    await P.ev(`window.psRun = ${C}.generate('regenerate').then(() => { window.psDone = true; }); 'ok'`); for (let i = 0; i < 60 && fake.requests.length === n; i++) await sleep(50);
    await type('Response length', '777'); await key('Enter'); await closePanel(); await until(`window.psDone === true`, 9000); await sleep(400);
    check('changed while a reply comes: that one is as it was, the next has it', now0 !== '777' && new RegExp(`Length: ${now0} words`).test(said((fake.requests[n]?.body?.messages || []).map(m => m.content))) && /777 words/.test(said(await send())));

    // A text connection has no such prompts
    await P.ev(`(() => { const s = document.querySelector('#main_api'); s.value = 'textgenerationwebui'; jQuery(s).trigger('change'); return 'ok'; })()`); await sleep(1500); await openPanel();
    check('a text connection: no settings', await P.ev(`!${QUICK}.querySelector('.ai-settings .ai-setting')`)); await closePanel();
    await P.ev(`(() => { const s = document.querySelector('#main_api'); s.value = 'openai'; jQuery(s).trigger('change'); return 'ok'; })()`); await sleep(1500);
    await P.ev(`await ${C}.executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`); await until(`!document.querySelector('#send_form.no-connection')`); await sleep(800); await use(B); await use(A);

    // The same preset without SillyTavern+
    const withPlus = await send();
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); await until(`!document.querySelector('[data-stdesk-part="layout"]')`); await sleep(300);
    const without = await send();
    check('SillyTavern+ off: the AI gets exactly the same', withPlus.length > 1 && /Response Length/.test(said(withPlus)) && JSON.stringify(without) === JSON.stringify(withPlus), JSON.stringify([said(withPlus), said(without)]));
    await P.ev(`await (async () => { const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 1200)); for (const n of ['${A}', '${A2}', '${B}', '${MANY}']) await p.deletePreset(n); await new Promise(r => setTimeout(r, 1500)); })().catch(() => {}); 'ok'`);
    P.close();
} catch (e) {
    await shot('stopped').catch(() => {});
    const on = await P?.ev(`JSON.stringify([...document.querySelectorAll('dialog[open], .toast')].map(e => e.innerText.slice(0, 160)))`).catch(() => '');
    check('test ran to the end without an exception', false, `${on} ${String(e.stack || e).slice(0, 700)}`);
} finally { if (a) await a.quit(); await fake?.close(); clean(); if (own) fs.writeFileSync(OWN, own); }
finish();
