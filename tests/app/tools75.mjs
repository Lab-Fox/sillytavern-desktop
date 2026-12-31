// Co-pilot (Batches 75 and 76): the model's own tool calls, and what happens without them.
// A fake model answers: nothing reaches a real provider.
//   node tests/app/tools75.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'tools75'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const CARD = path.join(CLONE, 'data', 'default-user', 'characters', 'default_Seraphina.png'), ownCard = fs.readFileSync(CARD); // (a run that stops halfway leaves no change behind)
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

let a, P, Q, fake;
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const J = (say, extra = {}) => ({ text: JSON.stringify({ say, ...extra }) });
const type = text => Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#btnSend').click(); return 'ok'; })()`);
const idle = () => waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending')`), 90000);
const preset = (context, reply) => P.ev(`(() => { const p = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default'); p.openai_max_context = ${context}; p.openai_max_tokens = ${reply}; return 'ok'; })()`);
const last = () => Q.ev(`[...document.querySelectorAll('#log .msg[data-role="assistant"]')].at(-1)?.innerText || ''`);

try {
    fake = await fakeModel({ port: 20175 });
    a = await launch({ name: 'tools75', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await waitFor(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`), 90000);
    await addProfile(P, fake.url); await preset(200000, 20000); await P.ev(`(async () => { (await import('/scripts/openai.js')).oai_settings.custom_prompt_post_processing = ''; return 'ok'; })()`);
    await openTestChat(P, 8, { greeting: true }); await sleep(500);
    await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await Q.ev(`const s = document.querySelector('#profileSel'); s.value = 'desktop-test'; s.dispatchEvent(new Event('change')); 'ok'`); await sleep(800);


    // ---- a turn with the model's own tool calls ----
    // (an address on this PC counts as a small local model, which keeps the format it knows)
    await Q.ev(`await desktopPanel.invoke('setOption', 'tier', 'full').then(() => 'ok')`);
    check('off at first', await Q.ev(`await desktopPanel.invoke('options').then(o => String(o.tools))`) === 'false'); await Q.ev(`await desktopPanel.invoke('setOption', 'tools', true).then(() => 'ok')`);
    const card = () => P.ev(`SillyTavern.getContext().characters.find(c => c.avatar === 'default_Seraphina.png').scenario`), bodies = () => fake.requests.map(r => r.body);
    const send = async (text, ...replies) => { for (const r of replies) fake.reply(r); const n = fake.requests.length; await type(text); await waitFor(async () => fake.requests.length >= n + replies.length, 40000); await idle(); return bodies().slice(n); };
    const EDIT = { name: 'edit_card', args: { avatar: 'default_Seraphina.png', field: 'scenario', set: 'A "green" glade.\nAt dusk.', why: 'Asked.' } };
    fake.reply({ think: 'I need both.', text: 'Reading.', calls: [{ name: 'read_card', args: { avatar: 'default_Seraphina.png' } }, { name: 'list_presets', args: {} }] }); fake.reply({ text: 'I suggest this.', calls: [EDIT], delayMs: 500 });
    await type('Set the scenario to a green glade'); const hint = await waitFor(() => Q.ev(`/Writing the changes|I suggest this/.exec(document.querySelector('#log .pending')?.innerText || '')?.[0]`), 15000); await idle();
    const [q1, q2] = bodies(), names = (q1.tools || []).map(x => x.function.name);
    check('the look-ups and the changes go along as tools', ['read_card', 'edit_card', 'ask_user', 'remember'].every(x => names.includes(x)) && !names.includes('try_extension') && q1.tool_choice === 'auto', names.length);
    check('and the format of before is not asked for', !/exactly one JSON object/.test(JSON.stringify(q1.messages)));
    const i = q2.messages.findIndex(m => m.tool_calls), got = q2.messages.slice(i);
    check('both results come back, each to its call', got.map(m => m.role).join() === 'assistant,tool,tool' && got[0].tool_calls.map(c => c.id).join() === got.slice(1).map(m => m.tool_call_id).join() && /Seraphina/.test(got[1].content) && /Default/.test(got[2].content), JSON.stringify(got.map(m => [m.role, String(m.content).slice(0, 80)])));
    check('with what it thought', got[0].reasoning_content === 'I need both.'); check('the panel says something meanwhile', !!hint, hint);
    check('the steps are shown', await Q.ev(`[...document.querySelectorAll('#log .step > div')].map(d => d.textContent).join('|')`) === 'Read the card default_Seraphina.png|Listed presets');
    const was = await card(); await Q.ev(`[...document.querySelectorAll('#log .proposal button')].find(b => b.textContent === 'Apply').click(); 'ok'`);
    check('a change from a call is applied, quotes and line break too', await waitFor(async () => (await card()) === 'A "green" glade.\nAt dusk.', 15000), await card()); await shot('calls');
    await waitFor(() => Q.ev(`(b => { b?.click(); return !!b; })([...document.querySelectorAll('#log .proposal button')].find(b => b.textContent === 'Undo'))`)); check('and taken back', await waitFor(async () => (await card()) === was, 15000));
    let r = await send('Is it better now?', { text: 'It is as it was.' });
    check('the next message: what became of the change', r[0].messages.some(m => m.role === 'tool' && /undone by the user/.test(m.content)), JSON.stringify(r[0].messages.slice(-4).map(m => [m.role, String(m.content).slice(0, 120)])));
    r = await send('Which one?', { text: 'Two fit.', calls: [{ name: 'ask_user', args: { question: 'This one?', choices: ['Yes, this', 'No'] } }] }); check('a question gets its buttons', await Q.ev(`[...document.querySelectorAll('#log .ask .choice')].map(b => b.textContent).join()`) === 'Yes, this,No');
    // ---- cut off, in one piece, and SillyTavern itself ----
    r = await send('Long one', { text: 'It begins', finish: 'length' }, { text: 'Short now.' }); check('a reply that was cut off is asked for again', r.length === 2 && (await last()).includes('Short now.'), await last());
    await Q.ev(`await desktopPanel.invoke('setOption', 'stream', false).then(() => 'ok')`); r = await send('Once more', { text: 'Reading.', calls: [{ name: 'list_personas', args: {} }] }, { text: 'Done.' });
    check('without streaming the calls arrive too', r[0].stream === false && r[1].messages.at(-1).role === 'tool' && (await last()).includes('Done.'), await last()); await Q.ev(`await desktopPanel.invoke('setOption', 'stream', true).then(() => 'ok')`);
    check('the page\'s other requests go their usual way', await P.ev(`fetch('/version').then(r => r.json()).then(v => !!v.pkgVersion)`));
    // ---- a connection without tools ----
    const model = name => P.ev(`(() => { SillyTavern.getContext().extensionSettings.connectionManager.profiles.find(p => p.id === 'desktop-test').model = '${name}'; return 'ok'; })()`), tier = x => Q.ev(`await desktopPanel.invoke('setOption', 'tier', '${x}').then(() => 'ok')`);
    const refused = async (text, error) => { fake.reply({ status: 400, error }); fake.reply(J('In the other format.')); const n = fake.requests.length; await type(text); await waitFor(async () => fake.requests.length >= n + 2, 30000); await idle(); return bodies().slice(n); };
    await model('second'); r = await refused('And you?', 'tools are not supported');
    check('refused: the same in the co-pilot\'s own format', r.length === 2 && !!r[0].tools && !r[1].tools && !r[1].response_format && /exactly one JSON object/.test(r[1].messages[0].content) && (await last()).includes('In the other format.'), JSON.stringify(r.map(b => [!!b.tools, !!b.response_format])));
    r = await send('Now?', J('Yes.')); check('that is remembered; a model that keeps the format gets no schema', r[0].messages.length > 1 && !r[0].response_format && !r[0].tools);
    await model('third'); await tier('guided'); r = (await send('A small one?', { text: '{"nonsense": 1}' }, J('Yes.'))).slice(1); check('one that got it wrong is held to it by a schema', !r[0].tools && r[0].response_format?.json_schema?.schema?.required?.[0] === 'say' && r[0].response_format.json_schema.strict === false && (await last()).includes('Yes.'), JSON.stringify(r[0].response_format)?.slice(0, 200));
    await model('fifth'); r = await refused('And with that one?', 'response_format'); check('a refused schema is left out', r.length === 2 && !!r[0].response_format && !r[1].response_format && (await last()).includes('In the other format.'), JSON.stringify(r.map(b => [!!b.tools, !!b.response_format])));
    await Q.ev(`document.querySelector('#btnNew').click(); 'ok'`); await sleep(800); await model('second'); await tier('full');
    // ---- prompt post-processing: "none" (as a profile says it) and those for tools let the calls through ----
    const post = v => P.ev(`(() => { SillyTavern.getContext().extensionSettings.connectionManager.profiles.find(p => p.id === 'desktop-test')['prompt-post-processing'] = '${v}'; return 'ok'; })()`), had = [];
    await model('fourth');
    for (const v of ['none', 'semi_tools', 'strict', 'merge']) { await post(v); r = await send(`With ${v}?`, J('Yes.')); had.push(!!r[0].tools); }
    check('post-processing that takes tool calls out of the messages: the other format', had.join() === 'true,true,false,false', had.join()); await post('none'); await model('second');
    // ---- the switch ----
    await Q.ev(`document.querySelector('#btnOptions').click(); 'ok'`); await waitFor(() => Q.ev(`document.querySelector('#toolsBox').checked`)); await shot('options'); await Q.ev(`document.querySelector('#toolsBox').click(); 'ok'`); await sleep(300); await Q.ev(`document.querySelector('#toolsBox').click(); 'ok'`); await sleep(300); await Q.ev(`document.querySelector('#btnOptionsClose').click(); 'ok'`);
    r = await send('With tools?', { text: 'With tools.' }); check('switched on again: asked with tools once more', !!r[0].tools);
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    if (own) fs.writeFileSync(OWN, own); fs.writeFileSync(CARD, ownCard);
}
finish();
