// Co-pilot (Batch 79): one message deleted and brought back, a branch from a message, and back to a message with the changes since
// then taken back; one the user changed since is left alone. A fake model answers: nothing reaches a real provider.
//   node tests/app/talk79.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'talk79'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'talk79', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    const names = ['scenario', 'personality'], card = f => P.ev(`SillyTavern.getContext().characters.find(c => c.avatar === 'default_Seraphina.png').${f}`), texts = () => Q.ev(`[...document.querySelectorAll('#log .msg:not(.goback)')].filter(m => !m.hidden).map(m => m.querySelector('.text')?.textContent || m.querySelector('.note')?.textContent || '').join(' | ')`);
    const edit = (field, set) => J(`The ${field}.`, { proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field, set, why: 'You asked.' }] }), press = async (l, where = '#log') => { await Q.ev(`[...document.querySelectorAll('${where} button')].filter(b => b.textContent === ${JSON.stringify(l)}).at(-1).click(); 'ok'`); await sleep(1300); };
    // (the menu of the message with that text)
    const menu = async (text, item) => { await Q.ev(`[...document.querySelectorAll('#log .msg')].filter(m => m.querySelector('.text')?.textContent === ${JSON.stringify(text)}).at(-1).querySelector('.dots').click(); 'ok'`); await sleep(150); const all = await Q.ev(`[...document.querySelectorAll('#msgMenu button')].filter(b => !b.hidden).map(b => b.textContent).join()`); if (item) { await Q.ev(`[...document.querySelectorAll('#msgMenu button')].find(b => b.textContent === ${JSON.stringify(item)}).click(); 'ok'`); await sleep(700); } return all; }, note = () => Q.ev(`[...document.querySelectorAll('.goback')].at(-1)?.innerText || ''`);
    const was = { scenario: await card('scenario'), personality: await card('personality') };
    await send('Hello', J('Hi.')); await send('Scenario of Seraphina: a pier', edit('scenario', 'A pier.')); await press('Apply'); await send('Personality of Seraphina: dry', edit('personality', 'Dry.')); await press('Apply');
    check('(two changes applied)', await card('scenario') === 'A pier.' && await card('personality') === 'Dry.');

    // ---- the menu, delete and bring back ----
    check('the newest answer: nothing to go back from', await menu('The personality.') === 'Branch from here,Delete'); await shot('1-menu-newest'); await menu('Hi.', 'Delete'); check('one answer deleted', await texts() === 'Hello | Scenario of Seraphina: a pier | The scenario. | Personality of Seraphina: dry | The personality.' && /Deleted from this conversation/.test(await note()), await texts());
    await shot('2-deleted'); await press('Bring back'); check('and brought back to its place', (await texts()).startsWith('Hello | Hi. | Scenario'), await texts());
    await menu('The scenario.', 'Delete'); check('an answer with an applied change: said, and the change stays', /A change from it stays in SillyTavern/.test(await texts()) && await card('scenario') === 'A pier.', await texts()); let r = await send('And now?', J('Fine.')); check('the AI doesn\'t hear of it any more', !/A pier\./.test(JSON.stringify(r[0].messages.filter(m => m.role === 'assistant'))) && /And now/.test(heard(r[0]))); await menu('And now?', 'Delete'); await menu('Fine.', 'Delete');

    // ---- branch ----
    const first = await Q.ev(`document.querySelector('#title, .session, header')?.innerText || ''`); await menu('Hi.', 'Branch from here'); check('a branch ends where it was made', await texts() === 'Hello | Hi.', await texts()); await shot('3-branch');
    const list = await Q.ev(`await (async () => { const s = await desktopPanel.invoke('state', { kind: 'main', folder: ${JSON.stringify(CLONE)} }); return { now: s.current.name, all: s.sessions.map(x => [x.id, x.name, x.count]) }; })()`); check('a session of its own, named after the first', /\(branch\)$/.test(list.now) && list.all.length >= 2, JSON.stringify(list));
    await Q.ev(`await desktopPanel.invoke('sessionOpen', ${JSON.stringify(list.all.find(x => !/branch/.test(x[1]) && x[2] > 3)[0])}, { kind: 'main', folder: ${JSON.stringify(CLONE)} }).then(() => refresh()).then(() => 'ok')`); await sleep(600);

    // ---- go back ----
    await menu('Hi.', 'Go back to here'); check('it says what goes and what is taken back', /Go back to that message\?/.test(await note()) && /2 changes made since then are taken back/.test(await note()) && /scenario/.test(await note()), await note()); await shot('4-go-back');
    // (the user changes one of them by hand before)
    await P.ev(`await fetch('/api/characters/merge-attributes', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', scenario: 'My own pier.', data: { scenario: 'My own pier.' } }) }).then(() => SillyTavern.getContext().getCharacters()).then(() => 'ok')`);
    await press('Go back'); await sleep(1500); check('the one changed by hand is left alone, the other is taken back', await card('scenario') === 'My own pier.' && await card('personality') === was.personality && /You changed this yourself since/.test(await note()) && /1 change taken back/.test(await note()), await note()); await shot('5-changed-by-hand'); check('and the messages are still there', (await texts()).includes('The personality.'));
    await press('Leave it and go back'); await sleep(800); check('back, with that change left', /^Hello \| Hi\./.test(await texts()) && !(await texts()).includes('personality') && await card('scenario') === 'My own pier.', await texts()); await shot('6-back');
    await press('Bring back'); check('the messages can come back', (await texts()).includes('The personality.'), await texts());
    await P.ev(`await fetch('/api/characters/merge-attributes', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', scenario: ${JSON.stringify('A pier.')}, data: { scenario: 'A pier.' } }) }).then(() => SillyTavern.getContext().getCharacters()).then(() => 'ok')`);

    // ---- what is typed, and what was opened, stays ----
    const typed = v => Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`), inBox = () => Q.ev(`document.querySelector('#input').value`);
    await typed('Half a thought'); await sleep(300); await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`); await sleep(900); await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`); await sleep(900); Q = await a.page('copilot/panel.html'); await waitFor(() => Q.ev(`!!document.querySelector('#log .msg')`), 15000); await sleep(500);
    check('the panel closed and opened again: what was typed is there', await inBox() === 'Half a thought', await inBox());
    await Q.ev(`document.querySelector('#btnRepairAsk').click(); 'ok'`); await sleep(200); check('a text put into the box leaves what was typed', /find-fault[^]*Half a thought/.test(await inBox()), await inBox());
    await typed(''); await Q.ev(`document.querySelector('#log details.cost').open = true; 'ok'`); fake.reply({ ...J('Slowly.'), delayMs: 1200 }); await type('One more'); await sleep(900); check('what was opened stays open while the next answer comes', await Q.ev(`document.querySelector('#log details.cost').open`)); await idle();
    await typed('Draft'); await Q.ev(`[...document.querySelectorAll('.turnacts button')].find(b => b.textContent === 'Edit my message').click(); 'ok'`); await sleep(200); await typed('One more, corrected'); await Q.ev(`[...document.querySelectorAll('.turnacts button')].find(b => b.textContent === 'Edit my message').click(); 'ok'`); check('Edit my message twice: the correction stays', await inBox() === 'One more, corrected', await inBox()); await Q.ev(`document.querySelector('#btnNew').click(); 'ok'`); await sleep(900); check('another session: the draft is back', await inBox() === 'Draft', await inBox());
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    if (own) fs.writeFileSync(OWN, own); fs.writeFileSync(CARD, ownCard);
}
finish();
