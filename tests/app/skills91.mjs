// Co-pilot (Batch 91): skills in the open format. Found in a folder and a zip, shown before they are added, their files read when needed,
// made with a click, and offered after a job with a plan. A fake model answers; GitHub itself isn't asked (see copilot-playbooks.test.mjs).
//   node tests/app/skills91.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'skills91'), USER = path.join(CLONE, 'data', 'default-user'), keep = ['settings.json', 'secrets.json'].map(f => path.join(USER, f)).map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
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
    a = await launch({ name: 'skills91', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    const SKILL = `---\nname: preset-links\ndescription: "Guides for presets. Use when a preset job is hard."\nlicense: MIT\n---\nRead references/links.md and open the guide that fits the problem.`, LINKS = '- https://rentry.org/made-up-guide-1: prose\n- https://rentry.org/made-up-guide-2: pacing';
    const books = () => Q.ev(`await desktopPanel.invoke('playbooks')`);
    await click('#btnBooks'); await sleep(300); await click('#btnSkillGet'); await sleep(200);
    await Q.ev(`(async () => { const i = document.querySelector('#skillFolder'), d = new DataTransfer(); for (const [p, t] of [['my/SKILL.md', ${JSON.stringify(SKILL)}], ['my/references/links.md', ${JSON.stringify(LINKS)}]]) { const f = new File([t], p.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: p }); d.items.add(f); } Object.defineProperty(i, 'files', { value: [...d.files].map((f, k) => Object.defineProperty(f, 'webkitRelativePath', { value: ['my/SKILL.md', 'my/references/links.md'][k] })), configurable: true }); i.dispatchEvent(new Event('change')); })(); 'ok'`);
    await waitFor(() => seen('#skillFound .book')); const found = await text('#skillFound');
    check('a skill from a folder is shown whole before it is added', /preset-links/.test(found) && /open the guide that fits/.test(found) && /made-up-guide-2/.test(found) && !(await books()).some(b => b.name === 'preset-links'), found.slice(0, 300));
    await shot('91-found'); await click('#skillFound button.primary'); await waitFor(async () => (await books()).some(b => b.name === 'preset-links'));
    const mine = (await books()).find(b => b.name === 'preset-links'); check('added with its file, in a folder of its own', mine?.own && mine.files?.[0].path === 'references/links.md' && fs.existsSync(path.join(DATA, 'extensions', 'copilot', 'user', 'playbooks', 'preset-links', 'references', 'links.md')), JSON.stringify(mine));
    await click('#btnSkillClose'); await sleep(200); await shot('91-list');
    check('nothing sticks out of the panel', !await Q.ev(`document.documentElement.scrollWidth > innerWidth`)); await click('#btnBooksClose');
    fake.reply(J('ok')); await say('Hello'); const sys = () => fake.requests.at(-1).body.messages.map(m => m.content).join('\n');
    check('only its line goes with every message', /preset-links: Guides for presets/.test(sys()) && !/open the guide that fits/.test(sys()));
    fake.reply({ text: JSON.stringify({ say: 'Reading.', lookups: [{ tool: 'read_playbook_file', args: { name: 'preset-links', file: 'references/links.md' } }] }) }); fake.reply(J('Pacing is guide 2.'));
    await say('/preset-links which one is for pacing?'); check('used by name: its text goes along, its file when it is read', /<playbook name="preset-links">[\s\S]*read_playbook_file/.test(sys()) && /made-up-guide-2: pacing/.test(sys()) && /guide 2/.test(await last()), (await last()).slice(0, 300));
    fake.reply({ text: JSON.stringify({ say: 'A skill for it.', proposals: [{ op: 'save_playbook', name: 'my-way', description: 'Use when the user wants a preset.', text: 'Number every prompt and keep the user\'s names. Then check the order.', files: { 'examples.md': 'One: Main. Two: Style.' }, why: 'asked' }] }) });
    await say('Save how we did this as a skill'); const card = await Q.ev(`[...document.querySelectorAll('#log .proposal')].at(-1)?.textContent || ''`);
    check('one the co-pilot makes: text and files on its card, asked for', /New skill "my-way"/.test(card) && /Number every prompt/.test(card) && /One: Main/.test(card) && !/wasn't part/.test(card) && !(await books()).some(b => b.name === 'my-way'), card.slice(0, 400)); await shot('91-card');

} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    for (const [f, b] of keep) if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true });
}
finish();
