// Co-pilot (Batches 88 to 90): long notes with details, the view of memory with its size and how it saves, notes that are pinned,
// end or belong to a preset, and house rules of any number and length. A fake model answers: nothing reaches a real provider.
//   node tests/app/mem88.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'mem88'), USER = path.join(CLONE, 'data', 'default-user'), keep = ['settings.json', 'secrets.json'].map(f => path.join(USER, f)).map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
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
    a = await launch({ name: 'mem88', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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
    const mem = () => Q.ev(`await desktopPanel.invoke('memory')`), opt = (sel, v) => set(sel, v), sys = () => JSON.stringify(fake.requests.at(-1)?.body?.messages || []);
    const U = Array.from({ length: 13 }, (_, i) => `https://rentry.org/made-up-guide-${i}`);
    // ---- 88: the links ----
    fake.reply({ text: JSON.stringify({ say: 'I kept them.', remember: [{ about: 'setup', text: `Links for building presets: ${U.map(u => `${u} for prose and pacing when replies get samey`).join('; ')}` }] }) });
    await say(`Remember something and save it in your memory. These links help with building presets:\n${U.join('\n')}`);
    const card = await Q.ev(`(d => d && { cls: d.className, open: !!d.querySelector('details.more'), text: d.innerText })([...document.querySelectorAll('#log .remembered')].at(-1))`);
    let v = await mem();
    check('a note of any length is kept, with all links in its details', card?.cls.includes('saved') && card.open && v.setup.lines.length === 1 && U.every(u => v.setup.lines[0]?.more.includes(u)) && v.setup.used <= 300, JSON.stringify({ card, used: v.setup.used, last: await last() }).slice(0, 600));
    await shot('88-note'); fake.reply(J('Hi')); await click('#btnNew').catch(() => {}); await sleep(500); await say('Hello');
    check('only its line is sent', /details: [\d,]+ characters/.test(sys()) && !sys().includes(U[12]), sys().slice(0, 200));
    // ---- the view ----
    await click('#btnMemory'); await waitFor(() => Q.ev(`!!document.querySelector('#memoryShelves .memline')`));
    check('the view says what goes with every message', /about [\d,]+ tokens/.test(await text('#memoryCost')), await text('#memoryCost'));
    check('details are folded in the view, and open', await Q.ev(`(d => { const was = d.open; d.open = true; return !was && d.innerText.includes('guide-12'); })(document.querySelector('.memline details.more'))`));
    await Q.ev(`[...document.querySelector('.memline').querySelectorAll('button')].find(b => b.textContent === 'Edit').click(); 'ok'`); await sleep(200);
    await Q.ev(`(r => { const t = r.querySelector('textarea'); t.value = 'Only one guide now'; t.dispatchEvent(new Event('input')); const d = r.querySelector('input[type=date]'); d.value = '2999-01-31'; [...r.querySelectorAll('button')].find(b => b.textContent === 'Save').click(); })(document.querySelector('.memline')); 'ok'`);
    await waitFor(async () => (await mem()).setup.lines[0].until); v = await mem();
    check('details and a last day are edited by hand', v.setup.lines[0].more === 'Only one guide now' && v.setup.lines[0].until === '2999-01-31', JSON.stringify(v.setup.lines[0]));
    await sleep(300); await Q.ev(`[...document.querySelector('.memline').querySelectorAll('button')].find(b => b.textContent === 'Pin').click(); 'ok'`); await waitFor(async () => (await mem()).setup.lines[0].pin);
    check('pinned, and it says so', /pinned, until 2999-01-31/.test(await waitFor(() => Q.ev(`/pinned/.test(document.querySelector('.memline')?.innerText) && document.querySelector('.memline').innerText`)) || ''));
    for (let i = 0; i < 30; i++) await Q.ev(`await desktopPanel.invoke('memoryAdd', { about: 'setup', text: 'Made-up fact number ${i} about the harbour, the mill and the old ferry ${i}.' })`);
    await opt('#memorySize', 'small'); await waitFor(async () => (await mem()).size === 'small'); await sleep(400); v = await mem();
    check('a small size sends fewer lines and loses none', v.setup.lines.length === 31 && v.setup.sent.length < 20 && v.setup.sent.includes(v.setup.lines[0].id) && /looked up only/.test(await text('#memoryShelves')), JSON.stringify([v.setup.lines.length, v.setup.sent.length]));
    await shot('89-memory');
    await opt('#memorySize', 'own'); await Q.ev(`(i => { i.value = 12000; i.dispatchEvent(new Event('change')); })(document.querySelector('#memoryChars')); 'ok'`); await waitFor(async () => (await mem()).size === 12000); v = await mem();
    check('a number of one\'s own', v.setup.sent.length === 31 && Math.abs(v.user.max + v.setup.max - 12000) < 3);
    await opt('#memorySave', 'ask'); await waitFor(async () => (await mem()).save === 'ask');
    check('a shelf for the selected preset', /About the preset /.test(await text('#memoryShelves')), (await text('#memoryShelves')).slice(0, 300));
    // ---- 90: rules ----
    await click('#btnRuleAdd'); await sleep(300); const LONG = `Number every prompt. ${'And keep what is there. '.repeat(400)}`;
    await Q.ev(`(d => { const t = d.querySelector('input[type=text]'); t.value = 'My presets'; t.dispatchEvent(new Event('input')); const x = d.querySelector('textarea'); x.value = ${JSON.stringify(LONG)}; x.dispatchEvent(new Event('input')); const c = d.querySelector('[data-kind=preset]'); c.click(); })(document.querySelector('#ruleList .rule')); 'ok'`);
    await shot('90-rule-form'); await Q.ev(`[...document.querySelectorAll('#ruleList .rule button')].find(b => b.textContent === 'Save').click(); 'ok'`); await waitFor(async () => (await mem()).ruleList.length); v = await mem();
    check('a rule of 9,000 characters for presets only', v.ruleList[0]?.text.length > 9000 && v.ruleList[0].where.join() === 'preset' && /My presets[\s\S]*for presets/.test(await waitFor(() => Q.ev(`/My presets/.test(document.querySelector('#ruleList').textContent) && document.querySelector('#ruleList').textContent`)) || ''), JSON.stringify(v.ruleList[0]?.where));
    check('nothing sticks out of the panel', !await Q.ev(`document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#memoryBox *')].some(e => e.getBoundingClientRect().right > innerWidth + 1)`));
    await Q.ev(`document.querySelector('#ruleList').scrollIntoView(); 'ok'`); await shot('90-rules');
    await click('#btnMemoryClose'); await sleep(300);
    fake.reply(J('ok')); await say('Change my preset so that replies are shorter'); check('it goes along for a preset', sys().includes('Number every prompt.'));
    fake.reply(J('ok')); await say('Is the greeting of this card good?'); check('and not for a card', !sys().includes('Number every prompt.'));
    fake.reply({ text: JSON.stringify({ say: 'Noted.', remember: [{ about: 'user', text: 'Hates greetings that end with a question.' }] }) }); await say('I hate greetings that end with a question, never do that');
    check('"only after my click" asks', /you chose to confirm/.test(await Q.ev(`[...document.querySelectorAll('#log .remembered')].at(-1)?.innerText || ''`)));
    // ---- 94: all of it ----
    await click('#btnMemory'); await waitFor(async () => /tokens of yours/.test(await text('#keepsCost'))); check('one line says what all of it costs', /rules [\d,]+, notes [\d,]+, lines about your skills [\d,]+, plugins [\d,]+/.test(await text('#keepsCost')), await text('#keepsCost'));
    const BACK = JSON.stringify({ what: 'SillyTavern Desktop Co-pilot', v: 1, at: '2027-01-02T00:00:00Z', memory: { v: 1, user: [{ id: 'm1', text: 'Likes tea.' }], rules: 'Be brief.', ruleList: [] }, skills: [], plugins: [] });
    await Q.ev(`(() => { const i = document.querySelector('#keepsFile'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(BACK)}], 'b.json')); i.files = d.files; i.dispatchEvent(new Event('change')); })(); 'ok'`); await waitFor(async () => /1 note, 1 rule/.test(await text('#keepsNote'))); const asks = (await mem()).user.lines.every(x => x.text !== 'Likes tea.');
    await Q.ev(`document.querySelector('#keepsNote').scrollIntoView(); 'ok'`); await shot('94-back'); await click('#keepsNote button.danger'); await waitFor(async () => /Brought back/.test(await text('#keepsNote'))); v = await mem();
    check('a backup is looked at first, then brought back', asks && v.user.lines.length === 1 && v.user.lines[0].text === 'Likes tea.' && v.rules === 'Be brief.' && v.ruleList.length === 0 && await Q.ev(`document.querySelector('#rulesText').value`) === 'Be brief.');

} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    for (const [f, b] of keep) if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true });
}
finish();
