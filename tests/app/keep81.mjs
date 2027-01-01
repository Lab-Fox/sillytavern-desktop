// Co-pilot (Batch 81): it keeps working by itself. Changes written as text calls, empty and broken replies, a plan that goes on after
// each click, a change that couldn't be applied, and how the notes of the app reach the AI with each Prompt Post-Processing.
// A fake model answers: nothing reaches a real provider.
//   node tests/app/keep81.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'keep81'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const CARD = path.join(CLONE, 'data', 'default-user', 'characters', 'default_Seraphina.png'), ownCard = fs.readFileSync(CARD); // (a run that stops halfway leaves no change behind)
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

const began = Date.now(); const lap = n => console.log(`  [${Math.round((Date.now() - began) / 1000)} s] ${n}`);
let a, P, Q, fake;
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const J = (say, extra = {}) => ({ text: JSON.stringify({ say, ...extra }) });
const type = text => Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#btnSend').click(); return 'ok'; })()`);
const idle = () => waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending:not(.proposal)')`), 40000);
const preset = (context, reply) => P.ev(`(() => { const p = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default'); p.openai_max_context = ${context}; p.openai_max_tokens = ${reply}; return 'ok'; })()`);
const last = () => Q.ev(`[...document.querySelectorAll('#log .msg[data-role="assistant"]')].at(-1)?.innerText || ''`);

try {
    fake = await fakeModel({ port: 20130 });
    a = await launch({ name: 'keep81', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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
    const bodies = () => fake.requests.map(r => r.body), heard = b => JSON.stringify(b.messages);
    const send = async (text, ...replies) => { for (const r of replies) fake.reply(r); const n = fake.requests.length; await type(text); await waitFor(async () => fake.requests.length >= n + replies.length, 40000); await idle(); return bodies().slice(n); };

    const AV = 'default_Seraphina.png', ed = (field, set) => ({ op: 'edit_card', avatar: AV, field, set, why: 'You asked.' }), use = (...l) => l.map(({ op, ...x }) => `<use_tool name="${op}">${JSON.stringify(x)}</use_tool>`).join('\n');
    const card = f => P.ev(`SillyTavern.getContext().characters.find(c => c.avatar === '${AV}').${f}`), press = async l => { await waitFor(() => Q.ev(`[...document.querySelectorAll('#log button')].some(b => b.textContent === ${JSON.stringify(l)} && !b.disabled)`), 5000); await Q.ev(`[...document.querySelectorAll('#log button')].filter(b => b.textContent === ${JSON.stringify(l)} && !b.disabled).at(-1).click(); 'ok'`); };
    const notes = () => Q.ev(`[...document.querySelectorAll('#log .step.sys summary')].map(x => x.textContent)`), cards = () => Q.ev(`document.querySelectorAll('#log .proposal').length`), fresh = async () => { await Q.ev(`document.querySelector('#btnNew').click(); 'ok'`); await sleep(700); };
    const post = v => P.ev(`(async () => { (await import('/scripts/openai.js')).oai_settings.custom_prompt_post_processing = ${JSON.stringify(v)}; const p = SillyTavern.getContext().extensionSettings.connectionManager.profiles.find(x => x.id === 'desktop-test'); if (p) p['prompt-post-processing'] = ${JSON.stringify(v)}; return 'ok'; })()`);
    const HALF = { text: '{"say": "I change both.", "proposals":' };

    // ---- what Fox's GLM 5 did ----
    let r = await send('Scenario of Seraphina: a pier. Personality: dry.', HALF, { text: use(ed('scenario', 'A pier.'), ed('personality', 'Dry.')) });
    check('an answer that stopped, then text calls: both changes are on cards', r.length === 2 && await cards() === 2 && /I change both\./.test(await last()) && !/<use_tool/.test(await last()), await last());
    check('and the line says what the app told the AI', /The answer stopped before its changes/.test(await last()) && await Q.ev(`/stopped after its answer/.test(document.querySelector('#log details.told pre').textContent)`)); await shot('1-text-calls');

    // ---- empty, and a connection that breaks ----
    await fresh(); r = await send('Hello', { text: '' }, { text: '' }, J('Here I am.')); check('empty twice: asked again, and the answer is there', r.length === 3 && /Here I am\./.test(await last()) && /Nothing came/.test(await last()), await last());
    await fresh(); r = await send('Hello', { ...J('A long answer that is never finished because the line goes down.'), chunks: 6, drop: 3 }, J('The whole answer.')); check('a connection that breaks in the middle: asked again by itself', r.length === 2 && /The whole answer\./.test(await last()) && !/never finished/.test(await last()), await last()); await shot('2-connection');

    // ---- a plan goes on after each click ----
    await fresh(); const steps = ['Scenario', 'Personality', 'Tags'], plan = n => steps.map((text, i) => ({ text, state: i < n ? 'done' : i === n ? 'doing' : 'todo' }));
    await send('Scenario of Seraphina: a boat. Personality: kind. Creator notes: new.', J('First the scenario.', { steps: plan(0), proposals: [ed('scenario', 'A boat.')] })); let n = fake.requests.length;
    fake.reply({ ...J('Now the personality.', { proposals: [ed('personality', 'Kind.')] }), delayMs: 300 }); await press('Apply'); await waitFor(async () => fake.requests.length > n, 15000); await idle(); await sleep(400);
    check('one click, and the next step comes by itself', await card('scenario') === 'A boat.' && await cards() === 2 && (await notes()).some(x => /goes on with its plan \(2 steps left\)/.test(x)), JSON.stringify(await notes())); check('the AI hears it as the app, not as the user', /<system_note>\\nThe user applied 1 of your changes/.test(heard(bodies().at(-1)))); await shot('3-plan');
    n = fake.requests.length; fake.reply(J('And the notes.', { proposals: [ed('creator_notes', 'New.')] })); await press('Apply'); await waitFor(async () => fake.requests.length > n, 15000); await idle(); await sleep(400); n = fake.requests.length; await press('Apply'); await sleep(2500); check('the last step: it stops there', fake.requests.length === n && await card('personality') === 'Kind.', `${fake.requests.length - n}`);
    check('one answer to the user: one menu', await Q.ev(`document.querySelectorAll('#log .dots').length`) === 2);

    // ---- a change that can't be applied ----
    await fresh(); await send('Scenario of Seraphina: a lighthouse', J('Here.', { proposals: [ed('scenario', 'A lighthouse.')] }));
    await P.ev(`await fetch('/api/characters/merge-attributes', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ avatar: '${AV}', scenario: 'My own.', data: { scenario: 'My own.' } }) }).then(() => SillyTavern.getContext().getCharacters()).then(() => 'ok')`);
    n = fake.requests.length; fake.reply(J('Corrected.', { proposals: [ed('scenario', 'A lighthouse, then.')] })); await press('Apply'); await waitFor(async () => fake.requests.length > n, 15000); await idle(); await sleep(300);
    check('changed by hand meanwhile: the AI hears why, and sends it again', /couldn't be applied:/.test(heard(bodies().at(-1))) && await card('scenario') === 'My own.' && /Corrected\./.test(await last()), JSON.stringify(await notes())); await shot('4-failed'); await press('Apply'); await sleep(1500); check('and that one can be applied', await card('scenario') === 'A lighthouse, then.', await card('scenario'));

    // ---- Stop, and the switch ----
    await fresh(); await send('Scenario of Seraphina: a mill. Personality: calm.', J('First.', { steps: plan(0).slice(0, 2), proposals: [ed('scenario', 'A mill.')] })); n = fake.requests.length; fake.reply({ ...J('Second.'), delayMs: 4000 }); await press('Apply'); await waitFor(async () => fake.requests.length > n, 15000); await sleep(300); await Q.ev(`document.querySelector('#btnSend').click(); 'ok'`); await idle(); await sleep(800); check('Stop ends it, and it stays ended', fake.requests.length === n + 1 && /Stopped/.test(await last()), await last());
    fake.reply(J('Second, then.', { proposals: [ed('personality', 'Calm.')] })); await press('Continue'); await sleep(1500); await idle(); check('Continue takes it up where it was', /Second, then\./.test(await last()), await last());
    await Q.ev(`document.querySelector('#goingBox').click(); 'ok'`); await sleep(400); await fresh(); await send('Scenario of Seraphina: a barn. Personality: loud.', J('First.', { steps: plan(0).slice(0, 2), proposals: [ed('scenario', 'A barn.')] })); n = fake.requests.length; await press('Apply'); await sleep(2000); check('switched off: it waits for the user', fake.requests.length === n && await card('scenario') === 'A barn.'); await Q.ev(`document.querySelector('#goingBox').click(); 'ok'`); await sleep(400); check('and on again', await Q.ev(`await desktopPanel.invoke('options').then(o => o.keepGoing)`) === true);

    // ---- how a note arrives with each Prompt Post-Processing ----
    for (const v of ['', 'merge', 'semi', 'strict', 'single', 'semi_tools']) {
        await post(v); await fresh(); r = await send('Personality of Seraphina: wise', HALF, J('-', { proposals: [ed('personality', 'Wise.')] })); const m = r[1].messages, end = m.at(-1), sys = m.filter(x => x.role === 'system').length;
        check(`Prompt Post-Processing "${v || 'none'}": the note is in the last message, as the user's role`, end.role === 'user' && /<system_note>\nYour last reply stopped/.test(String(end.content)) && sys <= 1 && await cards() === 1, JSON.stringify(m.map(x => x.role)));
    }
    await post('');
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    if (own) fs.writeFileSync(OWN, own); fs.writeFileSync(CARD, ownCard);
}
finish();
