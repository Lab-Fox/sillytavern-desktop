// Co-pilot (Batch 71): an overhaul. A look and two extensions in one session, tried together, saved as a file and as a folder, taken back,
// and installed again from the file as somebody else would.   node tests/app/overhaul71.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'overhaul71'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'overhaul71', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    // ---- An overhaul: a look and two extensions ----
    const EXTS = path.join(CLONE, 'data', 'default-user', 'extensions'), THEMES = path.join(CLONE, 'data', 'default-user', 'themes'), OUT = path.join(RUNS, 'overhaul71-out'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
    const clean = () => { for (const f of ['test-lamp', 'test-pages']) fs.rmSync(path.join(EXTS, f), { recursive: true, force: true }); for (const f of fs.readdirSync(THEMES)) if (/^Test ship/.test(f)) fs.rmSync(path.join(THEMES, f), { force: true }); }; clean();
    const card = (n = -1) => Q.ev(`(c => c && ({ title: c.querySelector('.target').textContent, buttons: [...c.querySelectorAll('.actions button')].map(b => b.textContent), err: c.querySelector('.err')?.textContent || '' }))([...document.querySelectorAll('.proposal')].at(${n}))`), press = async (label, ms = 1200, n = -1) => { await Q.ev(`[...[...document.querySelectorAll('.proposal')].at(${n}).querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(label)}).click(); 'ok'`); await sleep(ms); };
    const PU = `(await import('/scripts/power-user.js')).power_user`, was = await P.ev(`({ text: ${PU}.main_text_color, theme: ${PU}.theme })`), have = f => fs.existsSync(path.join(EXTS, f, 'index.js'));
    const ext = (id, text) => `export function onActivate() { const e = document.createElement('div'); e.id = '${id}'; e.textContent = '${text}'; e.style.color = 'var(--SmartThemeQuoteColor)'; document.querySelector('#sheld').prepend(e); }`;
    const LOOK = { op: 'change_look', name: 'Test ship', why: 'Night watch.', text: '#dfe7f2', quote: '#7fd0ff', panel: 'rgba(12, 18, 30, 0.95)', chat: 'rgba(10, 15, 26, 0.9)', user_message: 'rgba(22, 34, 56, 0.9)', ai_message: 'rgba(14, 22, 38, 0.9)', css: '#chat .mes { border-radius: 12px; }' }, L = (tool, args) => ({ lookups: [{ tool, args }] }), I = { proposals: [{ op: 'install_extension', why: 'Tested.' }] };
    const STEPS = ['The look', 'A lamp over the chat', 'A page number', 'Try it all together'].map(text => ({ text, state: 'todo' }));
    fake.reply(J('I read the guides.', { lookups: [{ tool: 'read_playbook', args: { name: 'make-look' } }, { tool: 'read_playbook', args: { name: 'make-extension' } }] }));
    fake.reply(J('A ship at night. First the look.', { steps: STEPS, proposals: [LOOK] })); await send('I want a total overhaul: turn SillyTavern into a ship at night'); check('the playbook for overhauls went along, and nothing of cards or the chat', /try_together/.test(JSON.stringify(fake.requests.at(-1).body.messages)) && !/<data kind=\\?"(card|messages)/.test(JSON.stringify(fake.requests.at(-1).body.messages)));
    { const m = fake.requests.at(-1).body.messages.map(x => x.content).join('\n'); check('with the guides for looks and for extensions', ['make-overhaul', 'make-look', 'make-extension'].every(n => m.includes(`<playbook name="${n}">`))); }
    await press('Keep', 2500); check('the look is kept', await P.ev(`${PU}.theme`) === 'Test ship', (await card())?.err);
    for (const [name, id, text] of [['Test lamp', 'test_lamp', 'Lamp lit'], ['Test pages', 'test_pages', 'Page 1']]) { fake.reply(J('Now this.', L('try_extension', { name, files: { 'index.js': ext(id, text) }, test: `if (!t.seen('#${id}')) throw new Error('not there'); return 'there';` }))); fake.reply(J('Ready.', I)); await send('go on'); await waitFor(async () => (await card())?.buttons.includes('Install'), 60000); await press('Install'); }
    check('"go on" keeps all three guides', ['make-overhaul', 'make-look', 'make-extension'].every(n => fake.requests.at(-1).body.messages.map(x => x.content).join('\n').includes(`<playbook name="${n}">`)));
    check('both extensions are installed', have('test-lamp') && have('test-pages'));
    const n0 = fake.requests.length; fake.reply(J('All at once.', L('try_together', { test: "for (const s of ['#test_lamp', '#test_pages']) if (!t.seen(s)) throw new Error(s); return getComputedStyle(document.querySelector('#test_lamp')).color + ' ' + getComputedStyle(document.querySelector('#chat .mes')).borderTopLeftRadius;" }))); fake.reply(J('It fits together.')); await send('go on'); await waitFor(async () => fake.requests.length >= n0 + 2, 60000); await sleep(800);
    const heard = JSON.stringify(fake.requests.at(-1).body.messages); check('tried together: the look and both, in the test SillyTavern', /Tried together: the look \\"Test ship\\", \\"Test lamp\\", \\"Test pages\\"/.test(heard) && /returned: rgb\(127, 208, 255\) 12px/.test(heard), (/Tried together[\s\S]{0,600}/.exec(heard) || [''])[0]);

    // ---- Saved: a file, and a folder ----
    const says = () => Q.ev(`document.querySelector('#madeSays').textContent`), fill = (s, v) => Q.ev(`(i => { i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('${s}')); 'ok'`), click = s => Q.ev(`document.querySelector('${s}').click(); 'ok'`), FILE1 = path.join(OUT, 'ship.creation.json');
    await a.main.ev(`(() => { const { dialog } = require('electron'); dialog.showSaveDialog = async (...x) => { globalThis.asked = x.at(-1); return { canceled: false, filePath: ${JSON.stringify(FILE1)} }; }; dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(OUT)}] }); return 'ok'; })()`);
    await click('#btnMade'); await sleep(800); const ticks = await Q.ev(`[...document.querySelectorAll('#madeList label')].map(l => (l.querySelector('input').checked ? '+' : '-') + l.textContent.trim())`); check('what this session made is ticked', ['+Look "Test ship"', '+Extension "Test lamp"', '+Extension "Test pages"'].every(x => ticks.includes(x)) && ticks.filter(x => x[0] === '+').length === 3, ticks.join(', ')); check('no name: it can\'t be saved', await Q.ev(`document.querySelector('#btnMadeFile').disabled`));
    await fill('#madeName', 'Ship at night'); await fill('#madeAbout', 'A calm night watch.'); await fill('#madeBy', 'Tester'); await shot('1-mine'); await click('#btnMadeFile'); await waitFor(async () => /^Saved/.test(await says())); const o = JSON.parse(fs.readFileSync(FILE1, 'utf8')); check('the file: name, look, two extensions, nothing else', o.name === 'Ship at night' && o.look.name === 'Test ship' && o.extensions.length === 2 && Object.keys(o).join() === 'format,version,name,about,by,sillytavern,app,look,extensions', Object.keys(o).join()); check('no path or name of this PC in it', !/[A-Z]:\\\\|Users/.test(fs.readFileSync(FILE1, 'utf8')) && /^Ship at night\.creation\.json$/.test(path.basename(await a.main.ev('globalThis.asked.defaultPath'))));
    await click('#btnMadeFolder'); await waitFor(async () => /^Saved.*Ship at night$/.test(await says())); const dir = path.join(OUT, 'Ship at night'), theme = JSON.parse(fs.readFileSync(path.join(dir, 'Test ship.json'), 'utf8')); check('the folder: a theme, ordinary extensions and a guide', fs.existsSync(path.join(dir, 'README.md')) && fs.existsSync(path.join(dir, 'extensions', 'test-lamp', 'manifest.json')) && theme.name === 'Test ship' && /12px/.test(theme.custom_css), fs.readdirSync(dir).join());

    // ---- One Undo for all of it ----
    await click('#btnMadeClose'); for (const n of [-1, -2]) { await press('Undo', 1000, n); } await press('Undo', 2500, -3); check('taken back: extensions and look', !have('test-lamp') && !have('test-pages') && await P.ev(`${PU}.main_text_color`) === was.text && await P.ev(`${PU}.theme`) === was.theme); clean();

    // ---- Opened by somebody else ----
    const open = async file => { await Q.send('DOM.enable'); const { result } = await Q.send('Runtime.evaluate', { expression: "document.querySelector('#madeFile')" }).then(r => r.result?.result ? r.result : r); await Q.send('DOM.setFileInputFiles', { files: [file], objectId: result.objectId }); await sleep(900); };
    await click('#btnMade'); await sleep(500); fs.writeFileSync(path.join(OUT, 'bad.json'), JSON.stringify({ ...o, look: { ...o.look, css: '@import url(https://example.com/x.css);' } })); await open(path.join(OUT, 'bad.json')); check('a bad one is refused, with why', /CSS of its look can't be used/.test(await says()) && await Q.ev(`document.querySelector('#madeReview').hidden`), await says());
    await open(FILE1); const rev = () => Q.ev(`(r => ({ hidden: r.hidden, text: r.textContent, buttons: [...r.querySelectorAll(':scope > .row button')].map(b => b.textContent), pic: [...r.querySelectorAll('.extpic')].filter(i => !i.hidden && i.naturalWidth > 300).length, tones: r.querySelectorAll('.tone').length }))(document.querySelector('#madeReview'))`), rp = l => Q.ev(`[...document.querySelectorAll('#madeReview > .row button')].find(b => b.textContent === '${l}').click(); 'ok'`);
    let r = await rev(); check('it is shown: who, what, a warning, the parts', !r.hidden && /By Tester/.test(r.text) && /code from somebody else/.test(r.text) && /Look "Test ship"/.test(r.text) && /Extension "Test pages"/.test(r.text) && r.tones >= 6 && r.buttons.join() === 'Install,Try it first,Close', JSON.stringify(r).slice(0, 500)); check('nothing is installed yet', !have('test-lamp')); await shot('2-review');
    await rp('Try it first'); await waitFor(async () => (await rev()).buttons.includes('Try it again'), 60000); r = await rev(); check('tried first: it works, with a picture', /It works in the test SillyTavern/.test(r.text) && r.pic === 1, r.text.slice(0, 400)); await sleep(300); await shot('3-tried');
    await rp('Install'); await waitFor(async () => /is installed/.test(await says()), 20000); check('installed as one', have('test-lamp') && have('test-pages') && /^Test ship/.test(await P.ev(`${PU}.theme`)), `${await says()} ${await P.ev(`${PU}.theme`)}`); await Q.ev(`document.querySelector('#madeSays button').click(); 'ok'`); await sleep(2000); P = await a.page('localhost:8123/', 240); await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 60000); check('and it runs in their SillyTavern', await until(`!!document.querySelector('#test_lamp') && !!document.querySelector('#test_pages')`, 10000));
    const inst = () => Q.ev(`[...document.querySelectorAll('#madeInstalled .extrow')].map(d => d.textContent)`); check('and it isn\'t offered as the user\'s own', !(await Q.ev(`document.querySelector('#madeList').textContent`)).includes('Test lamp')); check('it stands in the list', (await inst()).length === 1 && /Ship at night.*By Tester/.test((await inst())[0]), JSON.stringify(await inst())); await shot('4-installed');
    await Q.ev(`[...document.querySelectorAll('#madeInstalled button')].find(b => b.textContent === 'Take out').click(); 'ok'`); await waitFor(async () => /is taken out/.test(await says()), 20000); check('Take out: all of it, in one click', !have('test-lamp') && !have('test-pages') && await P.ev(`${PU}.theme`) === was.theme && !(await inst()).length, await says()); clean();
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
