// Co-pilot's test SillyTavern recovers by itself (Fox, 2027-01-01: "offline and won't restart from my tools"): its server ends, its
// data is damaged, the code it tries never ends, and it was resting. Also what a test can do with the made-up AI.
//   node tests/app/bench78.mjs [--long]      --long: eleven minutes, past SillyTavern's own settings backup, which ended the server before
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'bench78'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
const NAME = 'PK story', FILE = path.join(DIR, `${NAME}.json`);
fs.rmSync(FILE, { force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

let a, P, Q, fake;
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
    a = await launch({ name: 'bench78', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    const info = async () => (await Q.ev("await desktopPanel.invoke('bench')")).info, BENCH = path.join(DATA, 'bench'), JS = "export function onActivate() { const e = document.createElement('div'); e.id = 'pk_mark'; e.textContent = 'there'; document.querySelector('#rightSendForm').prepend(e); }";
    // What the co-pilot hears of one look-up
    const hears = async (lookup, ms = 110000) => { const n = fake.requests.length; fake.reply(J('I try it.', { lookups: [lookup] })); fake.reply(J('Done.')); const t = Date.now(); await send('Build me an extension that shows a mark'); await waitFor(async () => fake.requests.length >= n + 2, ms); await waitFor(() => Q.ev("document.querySelector('#btnSend').dataset.mode === 'send'"), 20000); const m = fake.requests.at(-1).body.messages.map(x => (typeof x.content === 'string' ? x.content : JSON.stringify(x.content))).filter(x => x.includes('<lookup_results>')).at(-1) || ''; return { text: m.slice(m.lastIndexOf('<lookup_results>')), s: Math.round((Date.now() - t) / 1000) }; };
    const TRY = args => ({ tool: 'try_extension', args: { name: 'PK mark', ...args } }), fine = r => /It returned: fine/.test(r.text) && !/ERROR/.test(r.text), TEST = "if (t.text('#pk_mark') !== 'there') throw new Error('no mark'); return 'fine';";
    // (its server: whoever listens on its port)
    const kill = async () => { const port = (await info()).port, pid = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').find(l => l.includes(':' + port + ' ') && /LISTEN|ABH/i.test(l))?.trim().split(/\s+/).at(-1); if (!pid) throw new Error('no server on ' + port); execFileSync('taskkill', ['/PID', pid, '/F']); return pid; };

    let r = await hears(TRY({ files: { 'index.js': JS }, test: TEST })); check('(the extension works in it)', fine(r), r.text.slice(0, 600)); console.log('  first try: ' + r.s + ' s');
    const backups = path.join(BENCH, 'data', 'default-user', 'backups'); check('the folder for SillyTavern\'s settings backups is there after a try', fs.existsSync(backups));

    await kill(); await waitFor(async () => (await info()).state === 'broken', 8000); const i = await info(); check('its server ends: it says so, and never that it runs', i.state === 'broken' && /server ended/.test(i.problem), JSON.stringify(i));
    r = await hears(TRY({ test: TEST })); check('the next try starts it again by itself', fine(r), r.text.slice(0, 600)); console.log('  with a new start: ' + r.s + ' s');
    await kill(); r = await hears(TRY({ test: TEST + ' // at once' })); check('also when it is asked in the same moment', fine(r), r.text.slice(0, 600));

    r = await hears(TRY({ test: 'for (;;) {}' }), 110000); check('a test that never ends: said so', /stopped answering[\s\S]*without end/.test(r.text), r.text.slice(0, 700)); console.log('  found after ' + r.s + ' s');
    r = await hears(TRY({ test: TEST + ' // after' })); check('and the next try works', fine(r), r.text.slice(0, 600));
    r = await hears(TRY({ files: { 'index.js': 'for (;;) {}' }, test: TEST })); check('an extension that never ends: said so, as its fault', /didn't start with it[\s\S]*without end/.test(r.text) && !/ERROR/.test(r.text), r.text.slice(0, 700)); console.log('  found after ' + r.s + ' s');
    r = await hears(TRY({ files: { 'index.js': JS }, test: TEST })); check('corrected: it works', fine(r), r.text.slice(0, 600));

    await Q.ev("await desktopPanel.invoke('benchDo', 'stop'); 'ok'"); r = await hears({ tool: 'read_test', args: {} }); check('it was resting: a look at it starts it', /It was resting[\s\S]*Around the message box/.test(r.text) && (await info()).state === 'running', r.text.slice(0, 500));
    await Q.ev("await desktopPanel.invoke('benchDo', 'stop'); 'ok'"); fs.writeFileSync(path.join(BENCH, 'data', 'default-user', 'settings.json'), '{"broken'); r = await hears(TRY({ test: TEST + ' // damaged' })); check('its settings are damaged: made anew by itself', fine(r), r.text.slice(0, 700)); console.log('  made anew in ' + r.s + ' s');

    r = await hears(TRY({ test: "await t.like({ model: 'kimi-test', postProcessing: 'semi' }); await t.answer({ text: 'I see.', thinking: 'A plan.' }); const a = await t.send('Hello'), m = t.ctx().chat.at(-1), s = t.sent(); await t.answer({ error: 429, text: 'Too many requests' }); return [a, m.extra.reasoning, s.model, s.messages.at(-1).role, s.messages.at(-1).content];" }));
    check('a test gives the made-up AI its thinking, model and format, and sees the whole request', /\["I see\.","A plan\.","kimi-test","user","Hello"\]/.test(r.text), r.text.slice(0, 900));
    r = await hears(TRY({ test: "(await import('/scripts/openai.js')).oai_settings.chat_completion_source = 'nanogpt'; await t.send('Hello'); return 'fine';" })); check('a test that switches the connection hears why that can\'t work', /switched the connection away/.test(r.text), r.text.slice(0, 600));

    r = await hears(TRY({ test: "const a = 1;\nawait t.sleep(10);\nawait t.until(() => a === 2, 300);\nreturn 'fine';" })); check('a test that stops says at which line', /\(line 3 of your test: await t\.until/.test(r.text), r.text.slice(0, 500));
    r = await hears(TRY({ test: "const a = 1;\nif (a) throw new Error('so it is');" })); check('also for an error of its own', /so it is \(line 2 of your test: if \(a\)/.test(r.text), r.text.slice(0, 500));
    r = await hears({ tool: 'read_st_code', args: { search: 'postProcessPrompt | addOneMessage' } }); check('SillyTavern\'s server code: the whole function in one look-up', /src\/prompt-converters\.js, all of it:[\s\S]*PROMPT_PROCESSING_TYPE\.SINGLE[\s\S]*== addOneMessage/.test(r.text), r.text.slice(0, 500));

    if (process.argv.includes('--long')) {
        await Q.ev("await desktopPanel.invoke('benchDo', 'stop'); 'ok'"); const t0 = Date.now(); r = await hears(TRY({ test: TEST + ' // long' })); check('(long: it runs)', fine(r)); const pid = () => execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').find(l => /:2043\d /.test(l.trim().split(/\s+/)[1] + ' ') && l.includes(':' + port + ' '))?.trim().split(/\s+/).at(-1), port = (await info()).port, was = pid();
        await sleep(11 * 60000 - (Date.now() - t0)); const now = await info(); check('eleven minutes later the same server still runs', now.state === 'running' && pid() === was, JSON.stringify(now)); check('SillyTavern made its backup then', fs.readdirSync(backups).some(f => /^settings_/.test(f)), fs.readdirSync(backups).join());
    }
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
