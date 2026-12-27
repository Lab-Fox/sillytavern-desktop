// Making settings in the prompt editor (page/ide.js, shared/presetsettings.js): "Make a setting", "Only when...",
// the warnings, and what the AI gets. Also the example preset in docs/examples.
//   node tests/app/settingsmaker.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The AI is a made-up one on this PC.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS, QUICK } from './lib.mjs';
import { openTestChat, skipWelcome, addProfile } from '../copilot/clone-setup.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const PORT = 20134, DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json');
const NAME = 'SM test preset', EXAMPLE = 'Preset with settings';
let a, P, fake;
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(80); } return false; };
const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, C = 'SillyTavern.getContext()', pm = `${C}.getPresetManager('openai')`;
const E = `document.querySelector('.stdesk-ide-host-inline [data-stdesk-ide-editor]').shadowRoot`, ed = id => `${E}.querySelector('[data-guide="${id}"]')`, card = `${E}.querySelector('.mk')`;
const mouse = async (x, y, count = 1) => { await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); for (let n = 1; n <= count; n++) for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: n }); await sleep(200); };
const on = async e => mouse(...await P.ev(`(() => { const e = (${e}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
// The middle of a word in the editor: 1 click = the cursor, 2 = the word, 3 = the line.
const word = async (w, count) => { const p = await P.ev(`(() => { const c = ${E}.querySelector('.cm-content'), t = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); const nodes = [], line = [...c.querySelectorAll('.cm-line')].find(l => l.textContent.includes(${JSON.stringify(w)})); line.scrollIntoView({ block: 'center' }); let i = line.textContent.indexOf(${JSON.stringify(w)}) + 1; const k = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); let n; while ((n = k.nextNode())) { if (i < n.length) break; i -= n.length; } const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getBoundingClientRect(); return [b.left + 1, b.top + b.height / 2]; })()`); await mouse(...p, count); };
const KEYS = { Enter: [13, '\r'], Escape: [27], Tab: [9], z: [90], y: [89] };
const key = async (k, modifiers = 0) => { const v = { key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: KEYS[k][0], modifiers }; await P.send('Input.dispatchKeyEvent', { type: KEYS[k][1] ? 'keyDown' : 'rawKeyDown', ...v, ...(KEYS[k][1] ? { text: KEYS[k][1] } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', ...v }); await sleep(200); };
const put = async (label, v) => { await on(`${card}.querySelector('[aria-label="${label}"]')`); await P.ev(`${E}.activeElement.select?.(); 'ok'`); await P.send('Input.insertText', { text: v }); await sleep(60); };
const press = t => on(`[...${card}.querySelectorAll('button')].find(b => b.textContent === '${t}')`);
const choose = (label, v) => P.ev(`(() => { const s = ${card}.querySelector('[aria-label="${label}"]'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
const form = () => P.ev(`(() => { const c = ${card}; return c.hidden ? null : { name: c.querySelector('[aria-label="Name"]')?.value, kind: c.querySelector('[aria-pressed="true"]')?.textContent, unit: c.querySelector('[aria-label="Unit"]')?.value, text: c.querySelector('.mk-what')?.textContent, hint: c.querySelector('.mk-hint')?.textContent, note: c.querySelector('.mk-note')?.textContent }; })()`);
const TA = `document.querySelector('#completion_prompt_manager_popup_entry_form_prompt')`, now = () => P.ev(`${TA}.value`);
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const send = async () => { const n = fake.requests.length; fake.reply({ text: 'Fine.' }); await P.ev(`await ${C}.generate('regenerate'); 'ok'`); for (let i = 0; i < 60 && fake.requests.length === n; i++) await sleep(100); await sleep(400); return (fake.requests[n]?.body?.messages || []).map(m => m.content); };
const PMOD = `(await import('/scripts/openai.js')).promptManager`;
const edit = async id => { await P.ev(`await (async () => { const m = ${PMOD}; if (!document.querySelector('#left-nav-panel').classList.contains('openDrawer')) window.__stDesktopPageKit.parts.layout.openDrawer('#left-nav-panel'); m.clearEditForm(); m.clearInspectForm(); m.loadPromptIntoEditForm(m.getPromptById('${id}')); m.showPopup(); return 'ok'; })()`); await until(`!!${E}.querySelector('.cm-content') && document.querySelector('.stdesk-ide-host-inline').getBoundingClientRect().height > 50`, 9000); await sleep(700); };
const save = async () => { await P.ev(`document.querySelector('#completion_prompt_manager_popup_entry_form_save').click(); 'ok'`); await sleep(900); };
const badge = () => P.ev(`(b => b.textContent + '|' + b.title)(${E}.querySelector('.diag-badge'))`);
const clean = () => { try { for (const f of fs.readdirSync(DIR)) if (/^(SM test|Preset with settings)/.test(f)) fs.rmSync(path.join(DIR, f), { force: true }); } catch { /* none */ } };
clean();
const own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const START = 'Response Length: 300 words, no more.\nTheme: Dark\nShow thoughts in italics.\nNobody is safe here.\nBe {{char}}.';

try {
    fake = await fakeModel({ port: PORT });
    a = await launch({ name: 'settingsmaker', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !!window.__stDesktopPageKit?.ai && !!window.__stDesktopPageKit.parts?.ide?.isOn?.() && ${C}.characters.length > 0 && !!${L}?.querySelector('.menu') && !document.querySelector('.splash-screen')`, 60000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 860, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 4); await sleep(500);
    await addProfile(P, `http://127.0.0.1:${PORT}/v1`);
    await P.ev(`await ${C}.executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`);
    check('(connected to the made-up AI)', await until(`!document.querySelector('#send_form.no-connection')`));
    await P.ev(`await (async () => { const p = ${pm}, b = Object.assign(structuredClone(p.getCompletionPresetByName('Default')), { temperature: 1, openai_max_tokens: 400, stream_openai: false, chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:${PORT}/v1', custom_model: 'fake-model' });
        const add = (id, content) => { b.prompts.push({ identifier: id, name: id, role: 'system', content, system_prompt: false, marker: false }); b.prompt_order.find(x => x.character_id === 100001).order.unshift({ identifier: id, enabled: true }); };
        add('sm-second', 'Second.'); add('sm-first', ${JSON.stringify(START)}); await p.savePreset('${NAME}', b); p.selectPreset(p.findPreset('${NAME}')); })(); 'ok'`); await sleep(1500);
    const before = await send();

    // A number: only the cursor is in the line
    await edit('sm-first');
    check('the editor has the two buttons', await P.ev(`!!${ed('ui-plus-ide-setting')} && !!${ed('ui-plus-ide-when')}`));
    await word('words', 1); await on(ed('ui-plus-ide-setting')); await shot('1-number');
    const f1 = await form();
    check('a click into the line is enough: name, kind and unit are there', f1?.name === 'Response Length' && f1.kind === 'Number' && f1.unit === 'words' && f1.text === '300', JSON.stringify(f1));
    const fit = await P.ev(`(() => { const c = ${card}.getBoundingClientRect(), h = document.querySelector('.stdesk-ide-host-inline').getBoundingClientRect(); return c.top >= h.top && c.bottom <= h.bottom && c.left >= h.left && c.right <= h.right && ${card}.scrollHeight <= ${card}.clientHeight + 1; })()`);
    check('the form fits', fit);
    const known = new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'guide', 'map.json'), 'utf8')).page.map(e => e.id)), ids = await P.ev(`[...new Set([...${E}.querySelectorAll('button, input, select')].map(e => e.getAttribute('data-guide') || e.closest('[data-guide]')?.getAttribute('data-guide') || 'none: ' + (e.textContent || e.placeholder)))]`);
    check('ask mode knows every button and field of the editor', known.size > 100 && ids.every(id => known.has(id)), JSON.stringify([known.size, ids.filter(id => !known.has(id))]));
    await put('From', '400'); await put('To', '2000'); await press('Make it');
    check('a range that the value is not in: it says so, nothing changes', /300 is not between/.test((await form())?.note) && await now() === START);
    await put('From', '50'); await key('Enter');
    const made = '{{// @setting Response Length | number 50-2000 | words | default 300 }}\n{{setvar::response_length::300}}\n{{trim}}\nResponse Length: {{getvar::response_length}} words, no more.';
    check('made: in SillyTavern\'s own form', await now() === START.replace(/^.*/, made) && await form() === null, await now());
    await key('z', 2); check('one Ctrl+Z takes it back', await now() === START); await key('y', 2); check('and Ctrl+Y makes it again', (await now()).startsWith(made));

    // A list, a switch, only when
    await word('Dark', 2); await on(ed('ui-plus-ide-setting')); await press('List'); await put('Other choices', 'Cozy, Slow burn'); await shot('2-list'); await press('Make it');
    check('a list out of a selected word', /\| choice Dark, Cozy, Slow burn \| default Dark \}\}\n\{\{setvar::theme::Dark\}\}\n\{\{trim\}\}/.test(await now()) && /\nTheme: \{\{getvar::theme\}\}\n/.test(await now()), await now());
    await word('thoughts', 3); await on(ed('ui-plus-ide-setting')); const f2 = await form();
    check('a sentence: on / off', f2?.kind === 'On / off' && /only sent while it is on/.test(f2.hint), JSON.stringify(f2));
    await press('Make it'); check('without a name: it asks for one', /name/i.test((await form())?.note));
    await put('Name', 'Show thoughts'); await key('Enter');
    check('the line is sent only while it is on', (await now()).includes('{{#if .show_thoughts}}Show thoughts in italics.{{/if}}\n'), await now());
    await word('Nobody', 3); await on(ed('ui-plus-ide-when')); await choose('Setting', 'theme'); await choose('Value', 'Dark'); await shot('3-when'); await press('Only send it then');
    check('only when the theme is Dark', (await now()).includes('{{#if {{.theme == Dark}}}}Nobody is safe here.{{/if}}\n'), await now());
    check('the editor has nothing to complain about', await until(`${E}.querySelector('.diag-badge').textContent === '0 issues'`, 3000), await badge());
    await on(ed('ui-plus-ide-setting')); check('Escape closes only the form', await form() !== null); await key('Escape');
    check('the editor stays open', await form() === null && await P.ev(`document.querySelector('.stdesk-ide-host-inline').getBoundingClientRect().height > 50`));
    await word('getvar', 2); await on(ed('ui-plus-ide-setting')); check('a part of a macro is not taken', /whole words/.test((await form())?.hint)); await press('Close');

    // Typing in the find bar while the form is open stays in the find bar
    const kept = await now(); await word('Be', 1); await on(ed('ui-plus-ide-setting')); await on(`${E}.querySelector('[aria-label="Find in prompt"]')`);
    for (const c of 'safe') { await P.send('Input.dispatchKeyEvent', { type: 'keyDown', key: c, text: c }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: c }); await sleep(120); } await key('Enter'); await key('Enter');
    check('typing in the find bar never lands in the prompt', await now() === kept && await P.ev(`${E}.querySelector('[aria-label="Find in prompt"]').value`) === 'safe', await now());
    await P.ev(`(i => { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })(${E}.querySelector('[aria-label="Find in prompt"]'))`);
    if (await form() === null) await on(ed('ui-plus-ide-setting'));

    // Saved with the form open: the panel has them, the AI gets the same as before
    await save();
    check('and a form left open is closed with the window', await P.ev(`${card}.hidden`)); const after = await send();
    check('the AI gets exactly what it got before', JSON.stringify(after) === JSON.stringify(before), JSON.stringify([before[0], after[0]]));
    await P.ev(`window.__stDesktopPageKit.parts.layout.closeAll?.(); 'ok'`);
    await on(`${L}.querySelector('[data-guide="layout-chip-ai"]')`);
    const rows = await P.ev(`[...${QUICK}.querySelectorAll('.ai-settings .ai-setting')].map(r => r.firstChild.textContent + '|' + (r.control.getAttribute('aria-checked') || r.control.value))`);
    check('the small AI panel shows all three', JSON.stringify(rows) === JSON.stringify(['Response Length|300', 'Theme|Dark', 'Show thoughts|true']), JSON.stringify(rows)); await shot('4-panel');
    await P.ev(`(() => { const r = [...${QUICK}.querySelectorAll('.ai-settings .ai-setting')]; r[1].control.value = 'Cozy'; r[1].control.dispatchEvent(new Event('change', { bubbles: true })); r[2].control.click(); return 'ok'; })()`); await sleep(300); await key('Escape');
    const less = await send();
    check('changed there: the other text goes, the new value comes', /Response Length: 300 words, no more\.\nTheme: Cozy\n\s*Be Seraphina\./.test(less.join('\n')), less[0]);

    // Warnings, and a switch when there is no setting yet
    const setText = (id, t) => P.ev(`await (async () => { const m = ${PMOD}; m.serviceSettings.prompts.find(p => p.identifier === '${id}').content = ${JSON.stringify(t)}; await m.saveServiceSettings(); return 'ok'; })()`);
    await P.ev(`await (async () => { const m = ${PMOD}, o = m.getPromptOrderForCharacter(m.activeCharacter), i = o.findIndex(e => e.identifier === 'sm-second'); o.unshift(...o.splice(i, 1)); await m.saveServiceSettings(); return 'ok'; })()`);
    await edit('sm-second'); await word('Second', 3); await on(ed('ui-plus-ide-when')); await sleep(200);
    check('a setting that comes later: it says so before one takes it', /comes later.*above/.test((await form())?.note), JSON.stringify(await form())); await shot('5-later');
    await press('Only send it then'); check('without a number: it asks for one', /needs a number/.test((await form())?.note));
    await put('Value', '500'); check('and the note about the order is back', /comes later/.test((await form())?.note)); await press('Only send it then');
    check('and the editor warns', await until(`/warning/.test(${E}.querySelector('.diag-badge').textContent) && /comes later/.test(${E}.querySelector('.diag-badge').title)`, 3000), await badge());
    await P.ev(`await (async () => { ${PMOD}.hidePopup(); return 'ok'; })()`); await sleep(400);
    await setText('sm-first', 'Nothing.'); await edit('sm-second'); await P.ev(`(() => { const t = ${TA}; t.value = 'Third line here.'; t.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`); await sleep(600);
    await word('line', 3); await on(ed('ui-plus-ide-when')); const f3 = await form();
    check('no setting yet: "Only when" makes an on / off one', f3?.kind === 'On / off' && f3.text === 'Third line here.', JSON.stringify(f3));
    await word('Third', 2); const f4 = await form();
    check('something else selected meanwhile: the form follows', f4?.text === 'Third' || f4?.text === 'Third line here.', JSON.stringify(f4)); await key('Escape');
    await P.ev(`await (async () => { ${PMOD}.hidePopup(); return 'ok'; })()`); await sleep(400);

    // Not where a setting makes no sense
    await P.ev(`await (async () => { await window.__stDesktopPageKit.parts.ide.openModalForTextarea(document.querySelector('#persona_description'), 'Persona'); return 'ok'; })()`); await sleep(700);
    check('the big editor of other fields has no such buttons', await P.ev(`(r => !!r.querySelector('.cm-content') && !r.querySelector('[data-guide="ui-plus-ide-setting"]'))(document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot.querySelector('[data-stdesk-ide-editor]').shadowRoot)`));
    await P.ev(`window.__stDesktopPageKit.parts.ide.closeModalIde(); 'ok'`);

    // The example preset
    const example = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'docs', 'examples', `${EXAMPLE}.json`), 'utf8');
    await P.ev(`await (async () => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(example)}], '${EXAMPLE}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`);
    check('the example preset can be imported', await until(`${pm}.getSelectedPresetName() === '${EXAMPLE}'`)); await sleep(1500);
    const e1 = (await send()).join('\n');
    check('and works: what it sends', e1.includes('about 300 words.') && e1.includes('Keep it warm') && !/Nobody is safe, and|in italics|setvar|@setting|\{\{/.test(e1) && !e1.startsWith('\n'), e1.slice(0, 400));
    await on(`${L}.querySelector('[data-guide="layout-chip-ai"]')`); check('its four settings are in the panel', await P.ev(`${QUICK}.querySelectorAll('.ai-settings .ai-setting').length`) === 4); await key('Escape');
    const warn = await P.ev(`await (async () => { const m = ${PMOD}, S = window.__stDesktopPresetSettings, order = m.getPromptOrderForCharacter(m.activeCharacter); return m.serviceSettings.prompts.flatMap(p => S.checkSettings(p.content || '', { id: p.identifier, prompts: m.serviceSettings.prompts, order })).map(d => d.message); })()`);
    check('no warning in it', Array.isArray(warn) && !warn.length, JSON.stringify(warn));
    await P.ev(`await (async () => { const p = ${pm}; p.selectPreset(p.findPreset('Default')); await new Promise(r => setTimeout(r, 1200)); for (const n of ['${NAME}', '${EXAMPLE}']) await p.deletePreset(n); await new Promise(r => setTimeout(r, 1500)); })().catch(() => {}); 'ok'`);
    P.close();
} catch (e) {
    await shot('stopped').catch(() => {});
    const open = await P?.ev(`JSON.stringify([...document.querySelectorAll('dialog[open], .toast')].map(e => e.innerText.slice(0, 160)))`).catch(() => '');
    check('test ran to the end without an exception', false, `${open} ${String(e.stack || e).slice(0, 700)}`);
} finally { if (a) await a.quit(); await fake?.close(); clean(); if (own) fs.writeFileSync(OWN, own); }
finish();
