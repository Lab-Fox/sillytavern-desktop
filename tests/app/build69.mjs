// Co-pilot (Batch 69): an extension, from a wish to the user's SillyTavern: tried in the test SillyTavern, corrected, installed, loaded, changed, undone.
//   node tests/app/build69.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'build69'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'build69', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    // ---- Wish, first try with a fault, corrected, proposed ----
    const EXT = path.join(CLONE, 'data', 'default-user', 'extensions', 'message-counter'); fs.rmSync(EXT, { recursive: true, force: true });
    const card = (n = -1) => Q.ev(`(c => c && ({ state: c.className, title: c.querySelector('.target').textContent, text: c.innerText, files: [...c.querySelectorAll('.code summary')].map(x => x.textContent), powers: [...c.querySelectorAll('.powers li')].map(x => x.textContent), pic: c.querySelector('.extpic')?.naturalWidth || 0, plus: [...c.querySelectorAll('.plus')].map(x => x.textContent.trim()), buttons: [...c.querySelectorAll('.actions button')].map(b => b.textContent), err: c.querySelector('.err')?.textContent || '' }))([...document.querySelectorAll('.proposal')].at(${n}))`);
    const press = async (label, ms = 1200, n = -1) => { await Q.ev(`[...[...document.querySelectorAll('.proposal')].at(${n}).querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(label)}).click(); 'ok'`); await sleep(ms); };
    const JS = "const NAME = 'message_counter';\nconst ctx = () => SillyTavern.getContext();\nfunction draw() {\n    let e = document.querySelector('#message_counter');\n    if (!e) { e = document.createElement('div'); e.id = 'message_counter'; document.querySelector('#rightSendForm').prepend(e); }\n    e.textContent = String(ctx().chat.lenght.toFixed(0));\n}\nexport function onActivate() {\n    const { eventSource, eventTypes } = ctx();\n    for (const t of ['CHAT_CHANGED', 'USER_MESSAGE_RENDERED', 'CHARACTER_MESSAGE_RENDERED', 'MESSAGE_DELETED']) eventSource.on(eventTypes[t], draw);\n    draw();\n}\n";
    const TEST = "const n = () => Number(t.text('#message_counter')); if (n() !== t.ctx().chat.length) throw new Error('It shows ' + n()); await t.send('Hello'); if (n() !== t.ctx().chat.length) throw new Error('After a message: ' + n()); return 'It shows ' + n();";
    const replies = (...l) => l.forEach(r => fake.reply(r)), T = args => ({ lookups: [{ tool: 'try_extension', args }] }), from = fake.requests.length;
    replies(J('I build a small counter beside the message box.', T({ name: 'Message counter', files: { 'index.js': JS, 'style.css': '#message_counter { opacity: 0.7; }' }, test: TEST })), J('A typing mistake: I correct it.', T({ edits: [{ file: 'index.js', find: 'lenght.toFixed(0)', replace: 'length' }], test: TEST })), J('It shows the number of messages beside the message box.', { proposals: [{ op: 'install_extension', why: 'Tested with a new message.' }] }));
    const t0 = Date.now(); await send('Build me an extension that shows the number of messages beside the message box'); await waitFor(async () => (await card())?.buttons.includes('Install'), 90000); await sleep(600); let k = await card(); console.log(`  from the wish to the card: ${Math.round((Date.now() - t0) / 1000)} s`);
    const sent = fake.requests.slice(from).map(r => JSON.stringify(r.body.messages)); check('three requests, with the playbook, and nothing of cards or the chat', sent.length === 3 && /try_extension/.test(sent[0]) && !/<data kind=\\?"(card|messages|persona)/.test(sent[0]), String(sent.length));
    check('it hears the fault with its line', /What went wrong/.test(sent[1]) && /at draw \(index\.js:6:\d+\)/.test(sent[1]) && /toFixed/.test(sent[1]), (/What went wrong:[\s\S]{0,700}/.exec(sent[1].slice(sent[1].lastIndexOf('<lookup_results>'))) || [''])[0]); check('and that its test passed', /Your test ran to its end. It returned: It shows 9/.test(sent[2]), sent[2].slice(sent[2].lastIndexOf('Your test') - 100).slice(0, 400)); check('more room for a reply with code', fake.requests.at(-1).body.max_tokens > 8000, String(fake.requests.at(-1).body.max_tokens));
    check('the card: name, files, what it can do, a picture, Install', k?.title === 'Extension "Message counter"' && k.files.some(f => /^index\.js \(\d+ lines\)/.test(f)) && k.files.some(f => /^manifest\.json/.test(f)) && k.powers.join() === 'Reads the open chat' && k.pic > 300 && k.buttons.join() === 'Install,Try it yourself,Reject', JSON.stringify({ ...k, text: '' })); check('nothing is installed before the click', !fs.existsSync(EXT)); await shot('1-card');
    await press('Try it yourself', 9000); check('Try it yourself: the test window opens with it', await waitFor(async () => (await Q.ev(`await desktopPanel.invoke('bench')`)).info.visible, 15000)); { const port = (await Q.ev(`await desktopPanel.invoke('bench')`)).info.port, B = await a.page(`127.0.0.1:${port}/`); check('and it counts there', await B.ev(`document.querySelector('#message_counter')?.textContent`) === '7'); }

    // ---- Installed, loaded in the user's SillyTavern ----
    await press('Install'); k = await card(); check('Install: its files are in the user\'s data', fs.existsSync(path.join(EXT, 'index.js')) && JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).author === 'SillyTavern Desktop Co-pilot' && k.buttons.join() === 'Reload SillyTavern,Undo', JSON.stringify(k.buttons) + k.err); await shot('2-installed');
    const loaded = async () => { await sleep(1500); P = await a.page('localhost:8123/', 240); return until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`, 60000).then(r => P.ev(`SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 32000; 'ok'`).then(() => r)); };
    await press('Reload SillyTavern'); await loaded(); await openTestChat(P, 5); await P.ev(`await (async () => { const c = SillyTavern.getContext(); await c.eventSource.emit(c.eventTypes.CHAT_CHANGED, c.getCurrentChatId()); })(); 'ok'`); await sleep(500); const count = () => P.ev(`document.querySelector('#message_counter')?.textContent ?? null`); check('it runs in the user\'s SillyTavern', await count() === await P.ev(`String(SillyTavern.getContext().chat.length)`), String(await count())); check('the button is gone from the card', (await waitFor(async () => (await card()).buttons.join() === 'Undo', 5000)) === true, (await card()).buttons.join());

    // ---- Changed later ----
    const later = fake.requests.length; replies(J('With a word.', T({ edits: [{ file: 'index.js', find: 'String(ctx().chat.length)', replace: "ctx().chat.length + ' messages'" }], test: "if (!/^7 messages$/.test(t.text('#message_counter'))) throw new Error('no'); return 'ok';" })), J('Done.', { proposals: [{ op: 'install_extension', why: 'The word is there now.' }] }));
    await send('make it say "messages" too'); await waitFor(async () => (await card())?.buttons.includes('Install'), 60000); k = await card(); check('"make it ...": goes on from it, and its old code isn\'t sent again', /make-extension|try_extension/.test(JSON.stringify(fake.requests[later].body.messages.at(-1))) && !/lenght/.test(JSON.stringify(fake.requests[later].body.messages)), '');
    check('the card shows what is new', /a new version/.test(k.title) && k.files.some(f => /index\.js .*changed/.test(f)) && k.plus.some(x => /messages'/.test(x)) && k.plus.length <= 3, JSON.stringify([k.title, k.files, k.plus])); await Q.ev(`[...[...document.querySelectorAll('.proposal')].at(-1).querySelectorAll('.code')].find(d => /index/.test(d.textContent)).open = true; 'ok'`); await shot('3-changed');
    await press('Install'); await press('Undo'); check('Undo: the version before is back', /String\(ctx\(\)\.chat\.length\)/.test(fs.readFileSync(path.join(EXT, 'index.js'), 'utf8'))); await press('Undo', 1200, -2); check('Undo of the first one: it is gone', !fs.existsSync(EXT)); await press('Reload SillyTavern', 1200, -2); await loaded(); check('and after a reload it is gone from the page', await count() === null);
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
