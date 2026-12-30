// The test SillyTavern (Batch 68): made, started, looked at, its errors, what it can't reach, started anew and removed; the user's own stays as it is.
//   node tests/app/bench68.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'bench68'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const NAME = 'PK story', FILE = path.join(DIR, `${NAME}.json`);
fs.rmSync(FILE, { force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

let lastPort = 20432, a, P, Q, fake;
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
    a = await launch({ name: 'bench68', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    // ---- Made and started from the panel ----
    const BENCH = path.join(DATA, 'bench'), CODE = path.join(BENCH, 'SillyTavern'), press = async s => { await Q.ev(`document.querySelector('${s}').click(); 'ok'`); await sleep(250); }, line = () => Q.ev(`document.querySelector('#benchState').textContent`), runs = (ms = 100000) => waitFor(async () => /^It (runs|didn't work)/.test(await line()), ms);
    // (what is the user's: neither read into it nor changed by it)
    const snap = () => { const out = []; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^(_webpack|_cache|thumbnails|backups)$/.test(e.name)) walk(p); } else out.push(`${p} ${fs.statSync(p).size}`); } }; walk(path.join(CLONE, 'data')); return out.sort().join('\n'); }, before = snap(), modules = fs.readdirSync(path.join(CLONE, 'node_modules')).length;
    await press('#btnBench'); await sleep(400); check('not made yet, and it says so', /isn't made yet/.test(await line()), await line()); const t0 = Date.now(); await press('#btnBenchStart'); await waitFor(async () => /…$/.test(await line()), 5000); check('it says what it is doing', /…$/.test(await line()), await line()); await runs();
    check('it runs', /^It runs: SillyTavern 1\./.test(await line()), await line()); console.log(`  first start: ${Math.round((Date.now() - t0) / 1000)} s`); check('a picture of its page', !!await waitFor(() => Q.ev(`(i => !i.hidden && i.complete && i.naturalWidth > 500)(document.querySelector('#benchPicture'))`), 10000)); check('no errors at a clean start', await Q.ev(`document.querySelector('#benchErrors').textContent`) === 'No errors in it.', await Q.ev(`document.querySelector('#benchErrors').innerText`)); await shot('1-running');

    // ---- What is in it, and what isn't ----
    const size = d => { let n = 0; const walk = x => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const p = path.join(x, e.name); if (e.isSymbolicLink()) continue; if (e.isDirectory()) walk(p); else n += fs.statSync(p).size; } }; walk(d); return Math.round(n / 1e6); }; console.log(`  on the disk: ${size(CODE)} MB of SillyTavern, ${size(path.join(BENCH, 'data'))} MB of data`);
    check('SillyTavern\'s own files only: no data, settings, extensions or plugins of the user', !['data', 'config.yaml', 'plugins', '.git'].some(f => fs.existsSync(path.join(CODE, f))) && fs.readdirSync(path.join(CODE, 'public', 'scripts', 'extensions', 'third-party')).filter(f => f !== '.gitkeep').length === 0, fs.readdirSync(CODE).join()); check('its modules are a link', fs.lstatSync(path.join(CODE, 'node_modules')).isSymbolicLink());
    const B = await a.page(`127.0.0.1:${(await Q.ev(`await desktopPanel.invoke('bench')`)).info.port}/`, 60), BC = 'SillyTavern.getContext()'; check('made-up people, a chat with thinking and a second version', await B.ev(`${BC}.characters.map(c => c.name).filter(n => ['Lantern Keeper', 'Ferry Captain'].includes(n)).length === 2 && ${BC}.chat.some(m => m.extra?.reasoning) && ${BC}.chat.some(m => m.swipes?.length > 1)`)); check('nothing of the user\'s: another list of characters', await B.ev(`${BC}.name1`) === 'Tester');

    // ---- What goes wrong is collected; nothing gets out ----
    await B.ev(`setTimeout(() => { throw new Error('Bench test fault'); }, 0); console.error('Bench console fault'); alert('nobody sees this'); 'ok'`); const out = await B.ev(`await Promise.all(['https://example.com/x', 'http://127.0.0.1:8123/', 'http://localhost:8123/'].map(u => fetch(u, { mode: 'no-cors' }).then(() => 'reached', () => 'held back')))`); check('neither the internet nor the user\'s SillyTavern can be reached', out.every(x => x === 'held back'), JSON.stringify(out)); await sleep(500); await press('#btnBenchLook'); await sleep(900);
    const said = await Q.ev(`document.querySelector('#benchErrors').innerText`); check('the panel shows it all', /Bench test fault/.test(said) && /Bench console fault/.test(said) && /Held back[\s\S]*example\.com/.test(said), said.slice(0, 900)); await shot('2-errors');
    const n0 = await B.ev(`${BC}.chat.length`); await B.ev(`document.querySelector('#send_textarea').value = 'What do you see?'; document.querySelector('#send_but').click(); 'ok'`); for (let i = 0; i < 100 && await B.ev(`${BC}.chat.length < ${n0} + 2 || document.body.dataset.generating === 'true'`); i++) await sleep(150); check('its made-up AI answers', await B.ev(`${BC}.chat.at(-1).mes.length > 40 && !${BC}.chat.at(-1).is_user`), await B.ev(`${BC}.chat.at(-1).mes.slice(0, 200)`));
    await press('#btnJob'); fake.reply(J('I look.', { lookups: [{ tool: 'read_test', args: {} }] })); fake.reply(J('There is a fault.')); await send('What went wrong in the test SillyTavern?'); const got = JSON.stringify(fake.requests.at(-1).body.messages); check('the co-pilot can read it: the errors, and the page in words', /Bench test fault/.test(got) && /Around the message box/.test(got) && /Lantern Keeper/.test(got), got.slice(-1500));

    const seen = async () => (await Q.ev(`await desktopPanel.invoke('bench')`)).info.visible; await press('#btnBench'); await press('#btnBenchShow'); check('its window opens', await seen()); await a.main.ev(`require('electron').BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Test SillyTavern').close(); 'ok'`); await sleep(500); check('closing it only hides it: it runs on', !await seen() && /^It runs/.test(await line()));
    await B.ev(`setTimeout(() => window.close(), 50); 'ok'`).catch(() => {}); await waitFor(async () => /didn't work/.test(await line()), 12000); check('a script that closes its page: said so, and nothing is left running', /A script closed its page/.test(await line()), await line()); await press('#btnBenchStart'); await runs(); await sleep(500);

    // ---- Stop, start again, anew, remove ----
    await press('#btnBench'); await press('#btnBenchStop'); await waitFor(async () => /isn't running/.test(await line()), 15000); check('Stop', /isn't running/.test(await line()), await line()); const t1 = Date.now(); await press('#btnBenchStart'); await runs(); check('and again', /^It runs/.test(await line()), await line()); console.log(`  second start: ${Math.round((Date.now() - t1) / 1000)} s`); await sleep(600);
    check('the user\'s SillyTavern: not one file is different', snap() === before);
    await press('#btnBenchReset'); check('Start anew asks once', /sure\?/.test(await Q.ev(`document.querySelector('#btnBenchReset').textContent`))); await press('#btnBenchReset'); await waitFor(async () => /isn't running/.test(await line()), 20000); check('its data is gone, its files stay', !fs.existsSync(path.join(BENCH, 'data')) && fs.existsSync(path.join(CODE, 'server.js')));
    await press('#btnBenchRemove'); await press('#btnBenchRemove'); await waitFor(async () => /isn't made yet/.test(await line()), 20000); check('Remove: all of it, and the user\'s modules are untouched', !fs.existsSync(BENCH) && fs.readdirSync(path.join(CLONE, 'node_modules')).length === modules && fs.existsSync(path.join(CLONE, 'node_modules', 'express', 'package.json')), await line());
    await press('#btnBenchStart'); await runs(); lastPort = (await Q.ev(`await desktopPanel.invoke('bench')`)).info.port; check('(running while the app quits)', /^It runs/.test(await line()), await line());
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    { const t = Date.now(); let ok = true; try { await a?.quit(); } catch { ok = false; } check('the app quits with it, in good time', ok && Date.now() - t < 20000, String(Date.now() - t)); await sleep(1500); check('and no server of it is left', !await fetch(`http://127.0.0.1:${lastPort}/`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false)); }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
