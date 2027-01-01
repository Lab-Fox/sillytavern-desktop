// Co-pilot (Batches 92 and 93): plugins. One the (fake) model makes is tried in the real closed page, added with a click, used on the real
// open chat, switched off when its file changes, and found again in a zip. What can't get out of that page: tests/sandbox/main.mjs.
//   node tests/app/plugins92.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'plugins92'), USER = path.join(CLONE, 'data', 'default-user'), keep = ['settings.json', 'secrets.json'].map(f => path.join(USER, f)).map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));
fs.writeFileSync(path.join(USER, 'secrets.json'), JSON.stringify({ _migrated: [] })); // (only this test's keys)
const KEY = 'made-up-copilot-key-7Qz', CHAT = 'made-up-chat-key-4Kd', NANO = 'made-up-nano-key-9Wb';

let a, P, Q, fake;
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const J = say => ({ text: JSON.stringify({ say }) });
const set = (sel, v, ev = 'change') => Q.ev(`(() => { const e = document.querySelector('${sel}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('${ev}', { bubbles: true })); return 'ok'; })()`);
const click = sel => Q.ev(`document.querySelector('${sel}').click(); 'ok'`);
const text = sel => Q.ev(`document.querySelector('${sel}')?.textContent || ''`);
const seen = sel => Q.ev(`!!document.querySelector('${sel}')?.checkVisibility()`);
const idle = () => waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending:not(.proposal)')`), 40000);
const last = () => Q.ev(`[...document.querySelectorAll('#log .msg')].at(-1)?.innerText || ''`);
const say = async t => { await set('#input', t, 'input'); await click('#btnSend'); await sleep(500); await idle(); await sleep(200); };

try {
    fake = await fakeModel({ port: 20130 });
    a = await launch({ name: 'plugins92', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await waitFor(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`), 90000);
    await addProfile(P, fake.url);
    await openTestChat(P, 4, { greeting: true }); await sleep(500);
    await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await click('#btnSees');

    await P.ev(`(() => { const p = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default'); p.openai_max_context = 64000; return 'ok'; })()`);
    await Q.ev(`(s => { s.value = 'desktop-test'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#profileSel')); 'ok'`); await sleep(500); await click('#btnSees');


    const PJ = JSON.stringify({ name: 'word-counter', title: 'Word counter', description: 'Counts words in the chat.', version: '1.0.0', may: { chat: true, internet: ['api.example.com'] }, tools: [{ name: 'count_words', about: 'Words per speaker in the last messages.', args: { last: 'number?' } }] });
    const JS = 'tools.count_words = async ({ last = 20 }, api) => {\n    const { messages } = await api.chat(-last);\n    let out = "nothing got out"; try { await fetch("https://example.com/"); out = "IT GOT OUT"; } catch {}\n    return { messages: messages.length, out };\n};';
    const list = async () => (await Q.ev(`await desktopPanel.invoke('plugins')`)).list, sent = () => fake.requests.at(-1).body.messages.map(m => m.content).join('\n'), file = (...p) => path.join(DATA, 'extensions', 'copilot', 'user', 'plugins', 'word-counter', ...p);
    fake.reply({ text: JSON.stringify({ say: 'I build it.', lookups: [{ tool: 'try_plugin', args: { files: { 'plugin.json': PJ, 'tools.js': JS }, tests: [{ tool: 'count_words', args: {}, expect: 'nothing got out' }] } }] }) });
    fake.reply({ text: JSON.stringify({ say: 'It works. It counts words.', proposals: [{ op: 'install_plugin', why: 'asked' }] }) });
    await say('Make a plugin for yourself that counts words'); await waitFor(() => Q.ev(`!!document.querySelector('#log .proposal')`), 20000);
    const tried = sent(), card = await Q.ev(`[...document.querySelectorAll('#log .proposal')].at(-1)?.textContent || ''`);
    check('tried in the closed page, with its guide', /Everything works/.test(tried) && /nothing got out/.test(tried) && /<playbook name="make-plugin">/.test(tried), tried.slice(-500));
    check('its card says what it may do, warns, and shows its files', /Plugin "Word counter"/.test(card) && /read the chat that is open/.test(card) && /could send that there/.test(card) && /tools\.js/.test(card) && /Add and turn on/.test(card), card.slice(0, 500)); await shot('92-card');
    check('nothing is there before the click', (await list()).length === 0);
    await Q.ev(`[...document.querySelectorAll('#log .proposal button')].find(b => b.textContent === 'Add and turn on').click(); 'ok'`); await waitFor(async () => (await list())[0]?.on); check('added and on with the click', (await list())[0]?.on === true && fs.existsSync(file('tools.js')));
    fake.reply({ text: JSON.stringify({ say: '', lookups: [{ tool: 'use_plugin', args: { plugin: 'word-counter', tool: 'count_words', args: { last: 3 } } }] }) }); fake.reply(J('Three.')); await say('How long are the last three?');
    check('used on the open chat, in the real closed page', /"messages": 3/.test(sent()) && /nothing got out/.test(sent()) && /count_words/.test(fake.requests.at(-1).body.messages[0].content) && /Three/.test(await last()), sent().slice(-500));
    await click('#btnBooks'); await waitFor(() => seen('#pluginsList .book')); await Q.ev(`[...document.querySelectorAll('#pluginsList button')].find(b => b.textContent === 'Look').click(); 'ok'`); await sleep(200);
    check('the list says what it did', /What it did lately/.test(await text('#pluginsList')) && /read the chat that is open/.test(await text('#pluginsList')), await text('#pluginsList')); await shot('92-list');
    check('nothing sticks out of the panel', !await Q.ev(`document.documentElement.scrollWidth > innerWidth`));
    fs.appendFileSync(file('tools.js'), '\n// changed by somebody'); await click('#btnBooksClose'); await click('#btnBooks'); await waitFor(async () => /look again/.test(await text('#pluginsList')));
    check('a changed file turns it off', (await list())[0].on === false && /changed: look again/.test(await text('#pluginsList')));
    await click('#pluginsList input[type=checkbox]'); await sleep(300); const first = (await list())[0].on; await click('#pluginsList input[type=checkbox]'); await waitFor(async () => (await list())[0].on); check('on again only after it was looked at', first === false && (await list())[0].on === true);
    await Q.ev(`(() => { const b = [...document.querySelectorAll('#pluginsList button')].find(x => x.textContent === 'Delete'); b.click(); b.click(); })(); 'ok'`); await waitFor(async () => !(await list()).length); check('deleted after asking once', (await list()).length === 0 && !fs.existsSync(file()));
    await click('#btnSkillGet'); await Q.ev(`lookForSkills({ files: [{ path: 'p/plugin.json', text: ${JSON.stringify(PJ)} }, { path: 'p/tools.js', text: ${JSON.stringify(JS)} }] }); 'ok'`); await waitFor(() => seen('#skillFound .book'));
    check('one from elsewhere is shown with what it may do', /Plugin: Word counter/.test(await text('#skillFound')) && /could send that there/.test(await text('#skillFound')) && (await list()).length === 0); await click('#skillFound button.primary'); await waitFor(async () => (await list())[0]?.on); check('and added with a click', (await list())[0]?.on === true);

} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    for (const [f, b] of keep) if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true });
}
finish();
