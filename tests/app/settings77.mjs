// Co-pilot (Batch 77): SillyTavern's settings and those of its extensions, found and changed on the real page; and what it knows of
// the setup (connection, Prompt Post-Processing, SillyTavern+). A fake model answers: nothing reaches a real provider.
//   node tests/app/settings77.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { settingsPage } from '../../stsettings.js';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'settings77'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const CARD = path.join(CLONE, 'data', 'default-user', 'characters', 'default_Seraphina.png'), ownCard = fs.readFileSync(CARD); // (a run that stops halfway leaves no change behind)
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'extensions', 'copilot', 'data.json'), JSON.stringify({ keepGoing: false })); // (how it goes on by itself: keep81.mjs. Here each step waits)
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

const began = Date.now(); const lap = n => console.log(`  [${Math.round((Date.now() - began) / 1000)} s] ${n}`);
let a, P, Q, fake;
// A made-up extension with a panel: a switch, a number, a key and an address
const EXT = path.join(CLONE, 'data', 'default-user', 'extensions', 'test-lamp'), put = (f, x) => { fs.mkdirSync(EXT, { recursive: true }); fs.writeFileSync(path.join(EXT, f), x); };
put('manifest.json', JSON.stringify({ display_name: 'Harbor Lamp', loading_order: 50, js: 'index.js', author: 'Test', version: '1.4.0' })); put('README.md', '# Harbor Lamp\n\nType /lamp to light the lamp.\n');
put('index.js', `const c = SillyTavern.getContext(), s = c.extensionSettings.testLamp = { bright: 4, on: false, key: 'SECRET-KEY', url: 'http://secret.example', ...c.extensionSettings.testLamp };
document.querySelector('#extensions_settings2').insertAdjacentHTML('beforeend', '<div id="test_lamp"><div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>Harbor Lamp</b></div><div class="inline-drawer-content"><label class="checkbox_label"><input type="checkbox" id="test_lamp_on"><span>Light it at night</span></label><label for="test_lamp_bright">Brightness</label><input type="number" id="test_lamp_bright" min="1" max="9" step="1"><label for="test_lamp_key">API key</label><input type="text" id="test_lamp_key"><input type="text" id="test_lamp_url"></div></div></div>');
const q = i => document.querySelector(i), save = () => c.saveSettingsDebounced(); q('#test_lamp_on').checked = s.on; q('#test_lamp_bright').value = s.bright; q('#test_lamp_key').value = s.key; q('#test_lamp_url').value = s.url;
q('#test_lamp_on').addEventListener('change', e => { s.on = e.target.checked; save(); }); q('#test_lamp_bright').addEventListener('input', e => { s.bright = Number(e.target.value); save(); });`);
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const J = (say, extra = {}) => ({ text: JSON.stringify({ say, ...extra }) });
const type = text => Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#btnSend').click(); return 'ok'; })()`);
const idle = () => waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending:not(.proposal)')`), 40000);
const preset = (context, reply) => P.ev(`(() => { const p = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default'); p.openai_max_context = ${context}; p.openai_max_tokens = ${reply}; return 'ok'; })()`);
const last = () => Q.ev(`[...document.querySelectorAll('#log .msg[data-role="assistant"]')].at(-1)?.innerText || ''`);

try {
    fake = await fakeModel({ port: 20130 });
    a = await launch({ name: 'settings77', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await waitFor(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`), 90000);
    await addProfile(P, fake.url); await preset(200000, 20000); await P.ev(`(async () => { (await import('/scripts/openai.js')).oai_settings.custom_prompt_post_processing = ''; return 'ok'; })()`);
    await openTestChat(P, 8, { greeting: true }); await sleep(500);
    await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await Q.ev(`const s = document.querySelector('#profileSel'); s.value = 'desktop-test'; s.dispatchEvent(new Event('change')); 'ok'`); await sleep(800);


    await Q.ev(`await desktopPanel.invoke('setOption', 'tier', 'full').then(() => 'ok')`);
    const S77 = o => P.ev(`await (${settingsPage})(${JSON.stringify(o)})`), bodies = () => fake.requests.map(r => r.body), heard = b => JSON.stringify(b.messages);
    const send = async (text, ...replies) => { for (const r of replies) fake.reply(r); const n = fake.requests.length; await type(text); await waitFor(async () => fake.requests.length >= n + replies.length, 40000); await idle(); return bodies().slice(n); };

    lap('ready');
    // ---- what is found on the real page ----
    const t0 = Date.now(), { rows } = await S77({ op: 'list' }), by = k => rows.find(r => r.key === k), places = {}; for (const r of rows) places[r.place] = (places[r.place] || 0) + 1;
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'rows.json'), JSON.stringify(rows, null, 1)); }
    console.log(`  ${rows.length} settings in ${Date.now() - t0} ms, ${JSON.stringify(rows).length} characters`); console.log(JSON.stringify(places));
    check('hundreds of settings, in every panel', rows.length > 300 && ['AI Response Configuration', 'API Connections', 'AI Response Formatting', 'World Info', 'User Settings'].every(p => places[p] > 3), rows.length);
    const bare = rows.filter(r => !r.label && !r.help); check('nearly all have a name', bare.length < rows.length / 20, bare.map(r => r.key).join(', ').slice(0, 600));
    const long = rows.filter(r => r.label.length > 90); console.log('  long names:', long.length, long.slice(0, 12).map(r => `${r.key}: ${r.label.slice(0, 100)}`).join(' | '));
    check('no key, address or field that loads other settings', !/SECRET|secret\.example/.test(JSON.stringify(rows)) && !rows.some(r => r.kind === 'text' && /key|url|proxy|password|secret/i.test(r.key)) && !['main_api', 'themes', 'customCSS', 'connection_profiles', 'settings_preset_openai'].some(by), rows.filter(r => r.kind === 'text').map(r => r.key).join(', '));
    check('the kinds and the limits', by('custom_prompt_post_processing')?.kind === 'choice' && by('custom_prompt_post_processing').options.length === 8 && by('temp_openai')?.preset === 'temperature' && by('temp_textgenerationwebui')?.max === 5 && by('world_info')?.kind === 'choices' && by('auto_scroll_chat_to_bottom')?.kind === 'switch', JSON.stringify([by('temp_openai'), by('temp_textgenerationwebui'), by('world_info')]));
    check('an extension under its own name', by('test_lamp_on')?.place === 'Extensions > Harbor Lamp' && by('test_lamp_bright')?.label === 'Brightness', JSON.stringify(by('test_lamp_on')));

    // ---- set as by hand: the page's own settings hear of it, and it goes back ----
    const PU = `(await import('/scripts/power-user.js')).power_user`, OA = `(await import('/scripts/openai.js')).oai_settings`, TG = `(await import('/scripts/textgen-settings.js')).textgenerationwebui_settings`, WI = `(await import('/scripts/world-info.js'))`, EX = `SillyTavern.getContext().extensionSettings`;
    const TRY = [['custom_prompt_post_processing', 'semi_tools', `${OA}.custom_prompt_post_processing`], ['auto_scroll_chat_to_bottom', null, `${PU}.auto_scroll_chat_to_bottom`], ['streaming_fps', 45, `${PU}.streaming_fps`], ['send_on_enter', '1', `String(${PU}.send_on_enter)`], ['temp_textgenerationwebui', 0.65, `${TG}.temp`], ['seed_textgenerationwebui', 77, `Number(${TG}.seed)`], ['world_info_depth', 6, `${WI}.world_info_depth`], ['world_info_recursive', null, `${WI}.world_info_recursive`], ['test_lamp_on', null, `${EX}.testLamp.on`], ['test_lamp_bright', 7, `${EX}.testLamp.bright`]];
    for (const [key, want, read] of TRY) {
        const r0 = (await S77({ op: 'get', key })).row, was = await P.ev(read), to = want ?? !r0.value, r1 = await S77({ op: 'set', key, value: to, expect: r0.value }), now = await P.ev(read), r2 = await S77({ op: 'set', key, value: r0.value, expect: to }), back = await P.ev(read);
        check(`${key}: set and put back`, r1.ok && r1.value === to && now === to && r2.ok && back === was, JSON.stringify({ was, to, r1, now, back }));
    }
    const wiOpts = by('world_info').options.map(o => o.t); if (wiOpts.length) { const was = by('world_info').value, to = was.includes(wiOpts[0]) ? [] : [wiOpts[0]], r1 = await S77({ op: 'set', key: 'world_info', value: to, expect: was }), now = await P.ev(`${WI}.selected_world_info`); await S77({ op: 'set', key: 'world_info', value: was, expect: to }); check('lorebooks for every chat', r1.ok && JSON.stringify(now) === JSON.stringify(to), JSON.stringify({ to, now, r1 })); } else console.log('  (no lorebook to switch on)');
    check('changed meanwhile: nothing is written', (await S77({ op: 'set', key: 'test_lamp_bright', value: 2, expect: 99 })).changed === true && await P.ev(`${EX}.testLamp.bright`) === 4);

    lap('a whole turn');
    // ---- a whole turn ----
    const cards = () => Q.ev(`[...document.querySelectorAll('#log .proposal')].map(c => ({ title: c.querySelector('.target').textContent, del: c.querySelector('.del')?.textContent, add: c.querySelector('.add')?.textContent, text: c.innerText, buttons: [...c.querySelectorAll('.actions button')].map(b => b.textContent) }))`), press = async l => { await Q.ev(`[...[...document.querySelectorAll('#log .proposal')].at(-1).querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(l)}).click(); 'ok'`); await sleep(1200); };
    let r = await send('Do I use prompt post-processing? If not, turn on semi-strict with tools', J('I look.', { lookups: [{ tool: 'find_settings', args: { search: 'post processing' } }, { tool: 'list_extensions', args: {} }] }), J('You use none. I suggest semi-strict.', { proposals: [{ op: 'change_setting', setting: 'custom_prompt_post_processing', value: 'semi_tools', why: 'You asked for it.' }] }));
    check('it is told what is in use: connection, post-processing, SillyTavern+', /Prompt Post-Processing: none/.test(heard(r[0])) && /the chat's AI: /.test(heard(r[0])) && /SillyTavern\+ is on/.test(heard(r[0])), (/<now>.*?<\/now>/.exec(heard(r[0])) || [''])[0].slice(0, 500));
    check('and finds the setting with its choices, and the extensions', /semi_tools.{0,10}= Semi-strict/.test(heard(r[1])) && /Harbor Lamp.{0,60}version 1\.4\.0/.test(heard(r[1])), heard(r[1]).slice(-900));
    let c = (await cards()).at(-1); check('the card says what, from and to', c.title === 'API Connections: Prompt post-processing' && c.del === 'None' && /^Semi-strict/.test(c.add) && /update the profile/.test(c.text) && c.buttons.join() === 'Apply,Reject', JSON.stringify(c)); await shot('1-card');
    await press('Apply'); check('Apply', await P.ev(`${OA}.custom_prompt_post_processing`) === 'semi_tools', JSON.stringify((await cards()).at(-1)));
    lap('next'); r = await send('And now?', J('Semi-strict.')); check('the next message knows it', /Post-Processing: semi-strict/.test(heard(r[0]))); await press('Undo'); check('Undo', await P.ev(`${OA}.custom_prompt_post_processing`) === '');
    lap('next'); r = await send('How do I use Harbor Lamp, and make it brighter', J('I read its guide.', { lookups: [{ tool: 'read_extension_guide', args: { name: 'Harbor Lamp' } }, { tool: 'find_settings', args: { place: 'Harbor Lamp' } }] }), J('Type /lamp.', { proposals: [{ op: 'change_setting', setting: 'test_lamp_bright', value: 8, why: 'Brighter.' }] }));
    check('the guide and the settings of an extension', /Type \/lamp/.test(heard(r[1])) && /test_lamp_bright/.test(heard(r[1])) && !/SECRET|secret\.example/.test(heard(r[1]))); await press('Apply'); check('its setting is changed', await P.ev(`${EX}.testLamp.bright`) === 8); await shot('2-extension');
    check('and saved', JSON.parse(fs.readFileSync(OWN, 'utf8')).extension_settings.testLamp?.bright === 8);
    lap('next'); r = await send('Set the temperature to 0.8', J('ok', { proposals: [{ op: 'change_setting', setting: 'temp_openai', value: 0.8, why: 'x' }] }), J('In the preset.', { proposals: [{ op: 'edit_preset_setting', name: 'Default', key: 'temperature', value: 0.8, why: 'You asked.' }] })); check('a value of the preset: the model is sent to the preset', r.length === 2 && /edit_preset_setting with the key temperature/.test(heard(r[1])) && /temperature/.test((await cards()).at(-1).title), JSON.stringify((await cards()).at(-1)));
    lap('next'); r = await send('Switch Harbor Lamp off', J('ok', { proposals: [{ op: 'switch_extension', folder: 'test-lamp', on: false, why: 'You asked.' }] })); await press('Apply'); check('an extension is switched off', (await P.ev(`${EX}.disabledExtensions`)).includes('third-party/test-lamp')); await press('Undo'); check('and on again', !(await P.ev(`${EX}.disabledExtensions`)).includes('third-party/test-lamp'));
    lap('next'); r = await send('Switch Quick Reply off', J('ok', { proposals: [{ op: 'switch_extension', folder: 'quick-reply', on: false, why: 'You asked.' }] })); await press('Apply'); check('one of SillyTavern\'s own too', (await P.ev(`${EX}.disabledExtensions`)).includes('quick-reply'), JSON.stringify((await cards()).at(-1))); await press('Undo');

    // ---- another preset and persona, the Author's Note, the Connection Profile saved (Batch 79) ----
    lap('switches'); const CT = `SillyTavern.getContext()`, PRE = `${CT}.getPresetManager('openai').getSelectedPresetName()`, WHO = `(await import('/scripts/personas.js')).user_avatar`, MD = `${CT}.chatMetadata`, now = async e => P.ev(e);
    await P.ev(`await (async () => { const c = ${CT}, pm = c.getPresetManager('openai'); await pm.savePreset('B79 Quiet', { ...structuredClone(pm.getCompletionPresetByName('Default')), temperature: 0.5 }); await pm.selectPreset(pm.findPreset('Default')); c.powerUserSettings.personas['b79.png'] = 'Twin of mine'; c.powerUserSettings.persona_descriptions['b79.png'] = { description: 'Made up.', position: 0 }; c.extensionSettings.connectionManager.profiles.push({ id: 'b79-p', name: 'B79 profile', mode: 'cc', api: 'custom', model: 'old-model', preset: 'Default' }); })(); 'ok'`);
    const one = async (text, p) => { await send(text, J('ok', { proposals: [{ why: 'You asked.', ...p }] })); const c = (await cards()).at(-1); await press('Apply'); await sleep(900); return c; }, undo = async () => { await press('Undo'); await sleep(900); };
    const pre0 = await now(PRE), who0 = await now(WHO), c1 = await one('Switch to the preset B79 Quiet', { op: 'switch_to', what: 'preset', name: 'B79 Quiet' }); check('another preset', c1?.title === 'Switch the preset' && c1.add === 'B79 Quiet' && await now(PRE) === 'B79 Quiet' && Number(await now(`${OA}.temp_openai`)) === 0.5, JSON.stringify([c1, await now(PRE)])); await shot('5-switch'); await undo(); check('and back', await now(PRE) === pre0, await now(PRE));
    await now(`${OA}.temp_openai = 1.37; 'ok'`); await send('Switch to the preset B79 Quiet again', J('ok', { proposals: [{ op: 'switch_to', what: 'preset', name: 'B79 Quiet', why: 'x' }] })); check('unsaved changes of the preset: the card warns', /aren't saved/.test((await cards()).at(-1).text), (await cards()).at(-1).text); await press('Reject'); await now(`await ${CT}.getPresetManager('openai').selectPreset(${CT}.getPresetManager('openai').findPreset('Default')); 'ok'`);
    await one('Switch my persona to Twin of mine', { op: 'switch_to', what: 'persona', name: 'Twin of mine' }); check('another persona', await now(WHO) === 'b79.png', await now(WHO)); await undo(); check('and back', await now(WHO) === who0, `${await now(WHO)} / ${who0}`);
    const note0 = await now(`JSON.stringify([${MD}.note_prompt ?? '', ${MD}.note_depth ?? null])`), c3 = await one("Set the author's note: tense, at depth 2", { op: 'edit_authors_note', text: 'Keep it tense.', depth: 2 }); check("the Author's Note", await now(`${MD}.note_prompt`) === 'Keep it tense.' && Number(await now(`${MD}.note_depth`)) === 2, JSON.stringify(c3)); await shot('6-note'); await undo(); check('and back', (await now(`${MD}.note_prompt`) ?? '') === JSON.parse(note0)[0], await now(`${MD}.note_prompt`));
    await now(`${CT}.extensionSettings.connectionManager.selectedProfile = 'b79-p'; document.getElementById('connection_profiles').value = 'b79-p'; 'ok'`); const PR = `${CT}.extensionSettings.connectionManager.profiles.find(p => p.id === 'b79-p')`; await send('Save my connection profile', J('ok', { proposals: [{ op: 'save_connection_profile', why: 'You asked.' }] })); await press('Apply'); await sleep(2500);
    check('the Connection Profile is saved with what is set now', await now(`'prompt-post-processing' in ${PR} || ${PR}.model !== 'old-model'`), await now(`JSON.stringify(${PR})`)); await undo(); check('and back', await now(`${PR}.model`) === 'old-model' && !(await now(`'prompt-post-processing' in ${PR}`)), await now(`JSON.stringify(${PR})`));
    await now(`${CT}.extensionSettings.connectionManager.selectedProfile = null; await ${CT}.getPresetManager('openai').deletePreset?.('B79 Quiet'); 'ok'`);

    // ---- a turn that breaks off goes on from there ----
    lap('goes on'); const acts = () => Q.ev(`[...document.querySelectorAll('.turnacts button')].map(b => b.textContent).join()`), go = async (...replies) => { for (const x of replies) fake.reply(x); const n = fake.requests.length; await Q.ev(`document.querySelector('.turnacts .goon').click(); 'ok'`); await waitFor(async () => fake.requests.length >= n + replies.length, 30000); await idle(); return bodies().slice(n); };
    r = await send('What does the guide of Harbor Lamp say?', J('I read it.', { lookups: [{ tool: 'read_extension_guide', args: { name: 'Harbor Lamp' } }] }), { status: 401, error: 'no such key' }, { status: 401, error: 'no such key' }); // (SillyTavern passes it on as a bad request: asked twice)
    check('after an error: Continue, then Try again', await acts() === 'Continue,Try again,Edit my message', await acts()); await shot('3-continue');
    r = await go(J('It says /lamp.')); check('one request, with what was looked up', r.length === 1 && /Type \/lamp/.test(heard(r[0])) && (await last()).includes('It says /lamp.') && await acts() === 'Try again,Edit my message', `${r.length} ${await acts()}`);
    const HALF = { text: '{"think": "x", "say": "The lamp burns at dusk.", "proposals":\n\n', finish: 'stop' }; r = await send('Write the lamp a card', HALF, HALF);
    check('it stops before its changes: the answer stays, with a way on', /The lamp burns at dusk\.[^]*before it sent its changes/.test(await last()) && (await acts()).startsWith('Continue') && !/cut off twice/.test(await last()), await last()); await shot('4-stopped');
    // (meanwhile the answer is in view, with the reason for the second request)
    fake.reply(HALF); fake.reply({ ...J('-', { proposals: [{ op: 'create_card', name: 'Buoy', description: 'A buoy.', why: 'Asked.' }] }), delayMs: 1500 }); const n9 = fake.requests.length; await type('Write a card for the buoy'); const mid = await waitFor(() => Q.ev(`(d => /Asking only for those/.test(d?.innerText || '') ? d.innerText : '')(document.querySelector('#log .msg.pending'))`), 15000); await shot('7-asking'); await idle();
    check('the answer stays while only its changes are asked for', /The lamp burns at dusk\./.test(mid || ''), mid); check('and it is the same one afterwards, with the changes', fake.requests.length === n9 + 2 && (await last()).includes('The lamp burns at dusk.') && (await cards()).at(-1).title === 'New card "Buoy"', await last());
    r = await send('Write the lamp a card', HALF, HALF); r = await go(J('Here.', { proposals: [{ op: 'create_card', name: 'Lamp', description: 'A lamp.', why: 'Asked.' }] })); check('Continue brings the changes, and the answer stays', r.length === 1 && /your_answer/.test(heard(r[0])) && (await last()).includes('The lamp burns at dusk.') && (await cards()).at(-1).title === 'New card "Lamp"', JSON.stringify((await cards()).at(-1)));
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(EXT, { recursive: true, force: true }); if (own) fs.writeFileSync(OWN, own); fs.writeFileSync(CARD, ownCard);
}
finish();
