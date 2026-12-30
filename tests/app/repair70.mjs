// Co-pilot (Batch 70): which extension breaks or slows SillyTavern. Checked with copies in the test SillyTavern, switched off, and
// repaired when the page doesn't come up at all.   node tests/app/repair70.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'repair70'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const NAME = 'PK story', FILE = path.join(DIR, `${NAME}.json`);
fs.rmSync(FILE, { force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

let a, P, Q, fake;
// Three made-up extensions in the clone (and a fourth later), taken out again at the end
const EXTS = path.join(CLONE, 'data', 'default-user', 'extensions'), MADE = ['test-late', 'test-thrower', 'test-breaker', 'test-idle'];
const putExt = (f, name, js) => { fs.mkdirSync(path.join(EXTS, f), { recursive: true }); fs.writeFileSync(path.join(EXTS, f, 'manifest.json'), JSON.stringify({ display_name: name, loading_order: 50, js: 'index.js', author: 'Test', version: '1.0.0', hooks: { activate: 'go' } })); fs.writeFileSync(path.join(EXTS, f, 'index.js'), js); };
const noExts = () => { for (const f of MADE) fs.rmSync(path.join(EXTS, f), { recursive: true, force: true }); };
noExts();
// (a run that was ended in the middle leaves its switches)
if (own) { const x = JSON.parse(own), e = x.extension_settings, l = e?.disabledExtensions || []; if (l.some(n => /\/test-/.test(n))) { e.disabledExtensions = l.filter(n => !/\/test-/.test(n)); fs.writeFileSync(OWN, JSON.stringify(x, null, 4)); } }
putExt('test-late', 'Late one', "export function go() { const t = performance.now(); while (performance.now() - t < 1200); const c = SillyTavern.getContext(); document.querySelector('#send_textarea').addEventListener('input', () => { const u = performance.now(); while (performance.now() - u < 15); }); }");
putExt('test-thrower', 'Throws errors', "export function go() { const c = SillyTavern.getContext(); c.eventSource.on(c.eventTypes.MESSAGE_RECEIVED, function onReply() { c.nothing.there(); }); }");
putExt('test-idle', 'Does nothing', 'export function go() {}');
const waitFor = async (fn, ms = 10000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const until = (e, ms) => waitFor(() => P.ev(e), ms);
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); if (n !== '4-narrow') await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const S = `(await import('/scripts/openai.js')).oai_settings`, last = `[...document.querySelectorAll('#chat .mes')].at(-1).querySelector('.mes_text')`;
const mk = (identifier, name, content, more = {}) => ({ identifier, name, role: 'system', content, ...more }), MANY = Array.from({ length: 200 }, (_, i) => mk(`pk-${i}`, `Rule ${i}`, `Text of rule ${i}.`));
const PRESET = { temperature: 0.83, stream_openai: false, openai_max_context: 64000, prompts: [mk('main', 'Main', 'Write on.', { system_prompt: true }), mk('pk-long', 'Long replies', 'Write at great length, always. '.repeat(60)), ...MANY, { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true }],
    prompt_order: [{ character_id: 100001, order: ['main', 'pk-long', ...MANY.map(p => p.identifier), 'chatHistory'].map(identifier => ({ identifier, enabled: identifier !== 'pk-long' && identifier !== 'pk-3' })) }], extensions: {} };
const J = (say, extra = {}) => ({ text: JSON.stringify({ say, ...extra }) });
const send = async text => { await Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#btnSend').click(); return 'ok'; })()`); await sleep(400); await waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`), 20000); await sleep(300); };
const mouse = async e => { if (/trayList/.test(e)) await Q.ev(`document.querySelector('#seesBox').hidden && document.querySelector('#btnSees').click(); 'ok'`); const [x, y] = await Q.ev(`(n => { n.scrollIntoView({ block: 'nearest' }); const r = n.getBoundingClientRect(); return [r.left + Math.min(r.width / 2, 8), r.top + r.height / 2]; })(${e})`); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await Q.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); await sleep(450); };
const key = async (k, code, text) => { await Q.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: code, ...(text ? { text } : {}) }); await Q.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, windowsVirtualKeyCode: code }); await sleep(450); };
const LINE = l => `[...document.querySelectorAll('#trayList .ctx')].find(r => r.querySelector('.label').textContent === ${JSON.stringify(l)})`, PARTS = l => `(r => r.nextElementSibling?.classList.contains('parts') ? r.nextElementSibling : null)(${LINE(l)})`, PART = (l, p) => `[...${PARTS(l)}.querySelectorAll('.part')].find(x => x.querySelector('.name').textContent === ${JSON.stringify(p)})`;
const line = l => Q.ev(`(r => r && ({ of: r.querySelector('.of')?.textContent || '', tokens: Number(r.querySelector('.tokens').dataset.tokens) }))(${LINE(l)})`), openLine = async l => { await mouse(`${LINE(l)}.querySelector('.more')`); await waitFor(() => Q.ev(`!!${PARTS(l)}?.querySelector('.part, .rule, input')`)); };
const add = async (kind, name) => { await Q.ev(`document.querySelector('#btnAdd').click(); (k => { k.value = '${kind}'; k.dispatchEvent(new Event('change')); })(document.querySelector('#addKind')); 'ok'`); await waitFor(() => Q.ev(`(s => { const o = [...s.options].find(o => o.textContent === ${JSON.stringify(name)}); if (!o) return false; s.value = o.value; s.dispatchEvent(new Event('change')); return true; })(document.querySelector('#addList'))`)); await Q.ev(`document.querySelector('#btnAddOk').click(); 'ok'`); await sleep(900); };
// What goes out for the next message
const asks = async text => { fake.reply(J('Yes.')); await send(text); const m = fake.requests.at(-1).body.messages.filter(x => x.role === 'user').at(-1).content; return { all: m, of: kind => m.match(new RegExp(`<data kind="${kind}"[\\s\\S]*?</data>`))?.[0] || '' }; };
const CARD = "The open character's card", PRE = `Preset: ${NAME}`, BOOK = 'Lorebook: Desktop test lore';

try {
    fake = await fakeModel({ port: 20130 });
    a = await launch({ name: 'repair70', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`, 90000);
    await addProfile(P, fake.url);
    // (its preset is Default, with 4,095 tokens: too small. In the page's memory only)
    await P.ev(`(() => { SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 32000; return 'ok'; })()`);
    await addLorebook(P); await openTestChat(P, 24, { greeting: true }); await sleep(500);
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat[6].is_system = true; for (const [i, t] of [[2, 'start'], [14, 'bridge'], [22, 'ferry']]) { if (c.chat[i].is_user) throw new Error('not of the AI: ' + i); (c.chat[i].extra ??= {}).reasoning = 'An idea about the ' + t + '.'; } await c.saveChat(); })(); 'ok'`);
    await P.ev(`(() => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(JSON.stringify(PRESET))}], '${NAME}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
    await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok')?.click(); 'ok'`); await sleep(1200);
    check('(the test preset is in use)', await until(`${S}.preset_settings_openai === '${NAME}'`), await P.ev(`${S}.preset_settings_openai`));
    const bar = await a.page('stbar.html');
    await bar.ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await Q.ev(`const s = document.querySelector('#profileSel'); s.value = 'desktop-test'; s.dispatchEvent(new Event('change')); 'ok'`); await sleep(500);
    await waitFor(() => Q.ev(`document.querySelectorAll('#trayList .ctx').length >= 3`), 15000);

    // ---- The check ----
    const box = () => Q.ev(`({ state: document.querySelector('#repairState').textContent, cls: document.querySelector('#repairState').className, run: !document.querySelector('#btnRepairRun').hidden, stop: !document.querySelector('#btnRepairStop').hidden, reload: !document.querySelector('#btnRepairReload').hidden, ask: !document.querySelector('#btnRepairAsk').hidden, rows: [...document.querySelectorAll('.extrow')].map(d => ({ name: d.querySelector('b').textContent, says: d.querySelector('.says').textContent, times: d.querySelector('.msgline')?.textContent || '', btn: d.querySelector('button').textContent, err: d.querySelector('pre')?.textContent || '' })) })`);
    const click = s => Q.ev(`document.querySelector('${s}').click(); 'ok'`), row = async n => (await box()).rows.find(r => r.name === n), done = ms => waitFor(async () => (await box()).run, ms);
    const offNow = () => JSON.parse(fs.readFileSync(OWN, 'utf8')).extension_settings.disabledExtensions, codeOf = () => fs.readdirSync(EXTS).sort().join();
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.extensionSettings.testMark70 = { a: 'testMark70' }; await (await import('/script.js')).saveSettings(); })(); 'ok'`);
    const files = codeOf(), chats = await P.ev(`SillyTavern.getContext().chat.length`);
    await click('#btnRepair'); await sleep(600); let v = await box(); check('it says how many are switched on', /^\d+ extensions switched on\.$/.test(v.state), v.state); await shot('1-before');
    const steps = new Set(); let t0 = Date.now(); await click('#btnRepairRun'); await sleep(300); while (!(await box()).run && Date.now() - t0 < 150000) { steps.add((await box()).state); await sleep(400); } v = await box(); console.log(`  the first check: ${Math.round((Date.now() - t0) / 1000)} s`); console.log(JSON.stringify(v.rows, null, 1).slice(0, 2500));
    check('it says what it is doing', [...steps].some(x => /without extensions/.test(x)) && [...steps].some(x => /with all/.test(x)), [...steps].join(' | ')); check('the slow one', (await row('Late one'))?.says === 'Slow' && /^Loading 1\.[1-9] s, at work (\d{3} ms|\d\.\d s)$/.test((await row('Late one')).times), JSON.stringify(await row('Late one')));
    check('the one with errors, and where', (await row('Throws errors'))?.says === 'Has errors' && /onReply .*index\.js:1/.test((await row('Throws errors')).err), JSON.stringify(await row('Throws errors'))); check('the innocent one', (await row('Does nothing'))?.says === 'Fine', JSON.stringify(await row('Does nothing')));
    check('the state in one line', /to look at\. SillyTavern's page was ready after .* without extensions, .* with all of them\.$/.test(v.state), v.state); check('the user\'s SillyTavern: same extensions, same chat', codeOf() === files && await P.ev(`SillyTavern.getContext().chat.length`) === chats); const bench = path.join(DATA, 'bench', 'data', 'default-user'); check('the copies are gone', !fs.existsSync(path.join(bench, 'extensions')) || !fs.readdirSync(path.join(bench, 'extensions')).length); check('and so are the settings of theirs, in every copy', !/testMark70/.test(['settings.json', ...(fs.existsSync(path.join(bench, 'backups')) ? fs.readdirSync(path.join(bench, 'backups')).filter(f => f.endsWith('.json')).map(f => `backups/${f}`) : [])].map(f => fs.readFileSync(path.join(bench, f), 'utf8')).join(''))); await shot('2-found');

    // ---- Asked, and a card ----
    const n0 = fake.requests.length; fake.reply(J('I look at the check.', { lookups: [{ tool: 'check_extensions', args: {} }] })); fake.reply(J('"Late one" takes over a second at each start.', { proposals: [{ op: 'switch_extension', folder: 'test-late', on: false, why: 'It is the slowest.' }] })); await click('#btnRepairAsk'); await sleep(500); await send(await Q.ev(`document.querySelector('#input').value`));
    const heard = JSON.stringify(fake.requests.at(-1).body.messages); check('the AI hears the result of the check that was made', fake.requests.length === n0 + 2 && /folder test-thrower.*has errors/.test(heard) && /Loading 1\d\d\d ms/.test(heard), String(fake.requests.length - n0));
    const card = () => Q.ev(`(c => ({ title: c.querySelector('.target').textContent, buttons: [...c.querySelectorAll('.actions button')].map(b => b.textContent), err: c.querySelector('.err')?.textContent || '' }))([...document.querySelectorAll('.proposal')].at(-1))`), press = async l => { await Q.ev(`[...[...document.querySelectorAll('.proposal')].at(-1).querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(l)}).click(); 'ok'`); await sleep(1500); };
    let k = await card(); check('the card', k.title === 'Switch off "Late one"' && k.buttons.join() === 'Apply,Reject', JSON.stringify(k)); await press('Apply'); k = await card(); check('Apply: SillyTavern has it switched off', offNow().includes('third-party/test-late') && k.buttons.join() === 'Reload SillyTavern,Undo', JSON.stringify([offNow(), k])); await press('Undo'); check('Undo: on again', !offNow().includes('third-party/test-late'), (await card()).err);

    // ---- One that stops the page from coming up ----
    putExt('test-breaker', 'Stops everything', 'while (true);'); await click('#btnRepair'); await sleep(500); check('a new one is counted', true, (await box()).state);
    await P.send('Page.reload'); await sleep(4000); await click('#btnRepairRun'); await sleep(500); t0 = Date.now(); await done(200000); v = await box(); console.log(`  finding the one that stops it: ${Math.round((Date.now() - t0) / 1000)} s`); check('found: SillyTavern doesn\'t come up with it', v.rows[0]?.name === 'Stops everything' && /doesn't come up with it/.test(v.rows[0].says), JSON.stringify(v).slice(0, 700)); check('the others were judged too', (await row('Does nothing'))?.says === 'Fine' && (await row('Throws errors'))?.says === 'Has errors'); await shot('3-stops');
    await Q.ev(`[...document.querySelectorAll('.extrow')][0].querySelector('button').click(); 'ok'`); await waitFor(async () => (await box()).reload, 15000); check('Turn off works though the page is stuck', offNow().includes('third-party/test-breaker'), (await box()).state); await click('#btnRepairReload');
    await sleep(2500); P = await a.page('localhost:8123/', 240); check('and SillyTavern comes up again', await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 60000)); check('with it switched off', (await waitFor(() => row('Stops everything'), 3000))?.btn === 'Turn on', JSON.stringify(await row('Stops everything')));
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    noExts();
    if (own) fs.writeFileSync(OWN, own);
}
finish();
