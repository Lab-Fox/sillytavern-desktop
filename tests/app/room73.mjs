// Co-pilot (Batches 73 and 74): room to think, a reply that shows while it is written, and requests that start like the one before.
// A fake model answers: nothing reaches a real provider.
//   node tests/app/room73.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'room73'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'extensions', 'copilot', 'data.json'), JSON.stringify({ keepGoing: false })); // (how it goes on by itself: keep81.mjs. Here each step waits)
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

let a, P, Q, fake;
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const J = (say, extra = {}) => ({ text: JSON.stringify({ say, ...extra }) });
const type = text => Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#btnSend').click(); return 'ok'; })()`);
const idle = () => waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending')`), 90000);
const preset = (context, reply) => P.ev(`(() => { const p = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default'); p.openai_max_context = ${context}; p.openai_max_tokens = ${reply}; return 'ok'; })()`);
const last = () => Q.ev(`[...document.querySelectorAll('#log .msg[data-role="assistant"]')].at(-1)?.innerText || ''`);
const live = () => Q.ev(`(d => d && { head: d.querySelector('summary').textContent, text: d.lastChild.textContent, open: d.open, high: d.lastChild.clientHeight })(document.querySelector('#log .pending details.live'))`);
const room = i => fake.requests.at(i).body.max_tokens ?? fake.requests.at(i).body.max_completion_tokens;
const IDEA = 'The ferry leaves at nine, so she waits. '.repeat(120);

try {
    fake = await fakeModel({ port: 20173 });
    a = await launch({ name: 'room73', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await waitFor(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`), 90000);
    await addProfile(P, fake.url); await preset(1048576, 90000);
    await openTestChat(P, 8, { greeting: true }); await sleep(500);
    await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await Q.ev(`const s = document.querySelector('#profileSel'); s.value = 'desktop-test'; s.dispatchEvent(new Event('change')); 'ok'`); await sleep(800);

    // ---- the thinking, live ----
    fake.reply({ think: IDEA, ...J('She waits for the ferry.'), chunks: 25, delayMs: 120 }); await type('Why does she wait?');
    const first = await waitFor(async () => { const l = await live(); return l?.text && l; }, 20000);
    check('the thinking shows while it goes on', !!first && /^Thinking… \(about [\d,.]+ words\)$/.test(first.head) && first.text.includes('ferry leaves'), JSON.stringify(first)?.slice(0, 200));
    await sleep(1000); const more = await live(); await shot('thinking');
    check('it grows, in a small box', more && more.head !== first.head && more.high > 20 && more.high < 140, JSON.stringify([first?.head, more?.head, more?.high]));
    await Q.ev(`document.querySelector('#log .pending details.live summary').click(); 'ok'`); await sleep(500); check('closed by the user, it stays closed', (await live())?.open === false);
    await idle(); check('then the answer, without it', (await last()).includes('She waits for the ferry.') && !(await Q.ev(`!!document.querySelector('details.live')`)));
    check('the preset\'s reply limit is what the model gets', room(-1) === 90000, room(-1)); check('and it is streamed', fake.requests.at(-1).body.stream === true);

    // ---- all of it used up ----
    fake.reply({ think: IDEA, text: '' }); fake.reply({ think: IDEA, text: '' }); let n = fake.requests.length; await type('Think harder'); await waitFor(async () => fake.requests.length >= n + 2, 30000); await idle();
    check('no answer twice: the preset\'s limit is named', /all its room for thinking.*raise "Max Response Length"/s.test(await last()), (await last()).slice(0, 300)); await shot('used-up');
    await preset(1048576, 300); fake.reply({ think: IDEA, text: '' }); fake.reply(J('Now it works.')); n = fake.requests.length; await type('Again'); await waitFor(async () => fake.requests.length >= n + 2, 30000); await idle();
    check('a preset for short chat replies: 4,096, then 16,000', room(-2) === 4096 && room(-1) === 16000 && (await last()).includes('Now it works.'), [room(-2), room(-1)].join());

    // ---- a model that can't write that much ----
    await preset(1048576, 90000); fake.reply({ status: 400, error: 'max_tokens is too large' }); fake.reply(J('Shorter is fine.')); n = fake.requests.length; await type('And now?'); await waitFor(async () => fake.requests.length >= n + 2, 30000); await idle();
    check('refused for its length: asked for less', room(-2) === 90000 && room(-1) === 8192 && (await last()).includes('Shorter is fine.'), `${room(-2)},${room(-1)} ${(await last()).slice(0, 200)}`);

    // ---- a turn with a look-up, the message after it, and a busy provider ----
    await Q.ev(`document.querySelector('#btnNew')?.click(); 'ok'`); await sleep(800); n = fake.requests.length;
    fake.reply(J('Reading.', { lookups: [{ tool: 'read_card', args: { avatar: 'default_Seraphina.png' } }] })); fake.reply(J('She guards the glade.')); await type('Who is she?'); await waitFor(async () => fake.requests.length >= n + 2, 30000); await idle();
    const [r1, r2] = fake.requests.slice(n).map(r => r.body.messages), same = r1.findIndex((m, i) => m.content !== r2[i]?.content);
    check('the second request starts like the first, up to the closing reminder', same === r1.length - 1 && r1[same].content.startsWith(`${r2[same].content}\n\n<reminder>`) && /<data /.test(r2[same].content) && /^<lookup_results>[\s\S]*<\/lookup_results>\n\n<reminder>/.test(r2.at(-1).content), `${same} of ${r1.length}, ${r2.length}`);
    n = fake.requests.length; fake.reply({ status: 429, error: 'busy' }); fake.reply(J('Still she.')); await type('Sure?');
    check('a busy provider: it says so', await waitFor(() => Q.ev(`/Trying again in a moment/.test(document.querySelector('#log .pending')?.innerText || '')`), 8000)); await shot('busy');
    await waitFor(async () => fake.requests.length >= n + 2, 30000); await idle(); check('and asks again by itself', fake.requests.length === n + 2 && (await last()).includes('Still she.'), (await last()).slice(0, 200));
    check('what it read for the message before is still there', /read_card[\s\S]*Read for an earlier message/.test(fake.requests.at(-1).body.messages.map(m => m.content).join('\n')));

    // ---- in one piece ----
    await Q.ev(`document.querySelector('#btnOptions').click(); 'ok'`); await waitFor(() => Q.ev(`document.querySelector('#streamBox').checked`)); await shot('options');
    await Q.ev(`document.querySelector('#streamBox').click(); document.querySelector('#btnOptionsClose').click(); 'ok'`); await sleep(400);
    fake.reply({ think: IDEA, ...J('All at once.'), delayMs: 1200 }); await type('One more'); await sleep(900); const quiet = await live(); await idle();
    check('switched off: the reply comes in one piece', fake.requests.at(-1).body.stream === false && !quiet && (await last()).includes('All at once.'), String(fake.requests.at(-1).body.stream));
    await Q.send('Emulation.setDeviceMetricsOverride', { width: 300, height: 700, deviceScaleFactor: 1, mobile: false }); await Q.ev(`document.querySelector('#btnOptions').click(); 'ok'`); await sleep(300); check('300 px wide: nothing sticks out', await Q.ev(`document.documentElement.scrollWidth <= innerWidth`));
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    if (own) fs.writeFileSync(OWN, own);
}
finish();
