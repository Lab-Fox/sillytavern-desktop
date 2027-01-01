// Faults found in the bug hunt of 2027-01-01, where the co-pilot builds and tests: what one try leaves behind for the next, an error that
// is hidden after a restart, an extension that hangs the page while it is used, a try in the middle of a check, a fault of the AI.
//   node tests/app/hunt80.mjs
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'hunt80'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'hunt80', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    const stop = () => Q.ev("await desktopPanel.invoke('benchDo', 'stop'); 'ok'"), BAD = JS + "\nconsole.error('pk says it is broken');";
    // ---- an error of the last try, after the test SillyTavern was started again ----
    let r = await hears(TRY({ files: { 'index.js': BAD }, test: TEST })); check('(a fault is heard)', /pk says it is broken/.test(r.text), r.text.slice(0, 500));
    await stop(); r = await hears(TRY({ test: TEST + ' // again' })); check('after a new start the same fault is still heard', /pk says it is broken/.test(r.text), r.text.slice(0, 500));
    await stop(); r = await hears({ tool: 'read_test', args: {} }); check('a new start begins without the last extension', !/pk_mark/.test(r.text) && !/pk says/.test(r.text), r.text.slice(0, 700));

    // ---- what a try leaves behind ----
    const LEAVE = "const c = t.ctx(); localStorage.setItem('pk_left', '1'); await new Promise((ok, no) => { const q = indexedDB.open('pk_left', 1); q.onsuccess = () => { q.result.close(); ok(); }; q.onerror = no; }); const h = c.getRequestHeaders(), w = await fetch('/api/worldinfo/edit', { method: 'POST', headers: h, body: JSON.stringify({ name: 'pk_left', data: { entries: {} } }) }); const g = await fetch('/api/themes/save', { method: 'POST', headers: h, body: JSON.stringify({ name: 'pk_left' }) }); return w.status + ' ' + g.status;";
    r = await hears(TRY({ files: { 'index.js': JS }, test: LEAVE })); check('(a test leaves things)', /It returned: 200 200/.test(r.text), r.text.slice(0, 500));
    r = await hears(TRY({ test: "const c = t.ctx(), h = c.getRequestHeaders(), s = await (await fetch('/api/settings/get', { method: 'POST', headers: h, body: '{}' })).json(); return JSON.stringify({ local: localStorage.getItem('pk_left'), db: (await indexedDB.databases()).some(d => d.name === 'pk_left'), world: s.world_names.includes('pk_left'), theme: s.themes.some(x => x.name === 'pk_left') });" })); check('the next try begins as at the start: storage, lorebooks, themes', /"local":null,"db":false,"world":false,"theme":false/.test(r.text), (/It returned: .*/.exec(r.text) || [r.text.slice(0, 400)])[0]);

    // ---- a fault of the AI in a test ----
    r = await hears(TRY({ test: "await t.answer({ error: 429, text: 'Too many requests' }); const a = await t.send('Hello'); return 'went on ' + JSON.stringify(a) + ' ' + t.ctx().chat.length;" })); check('a test can go on after a fault it asked for', /went on null 8/.test(r.text), (/Your test.*/.exec(r.text) || [''])[0]);
    r = await hears(TRY({ test: "const s = (await import('/scripts/openai.js')).oai_settings; s.custom_url = 'http://127.0.0.1:1/v1'; await t.send('Hello'); return 'fine';" })); check('no answer at all: said so, with what the page says', /No answer came/.test(r.text), (/Your test.*/.exec(r.text) || [''])[0]); console.log('  heard after ' + r.s + ' s');
    r = await hears({ tool: 'read_st_code', args: { file: 'src/prompt-converters.js', search: 'mergeMessages | postProcessPrompt' } }); check('several names in one file', /postProcessPrompt\(messages/.test(r.text) && /function mergeMessages/.test(r.text), r.text.slice(0, 300));

    // ---- Check my extensions ----
    const EXTS = path.join(CLONE, 'data', 'default-user', 'extensions'), mine = []; const put = (n, js) => { const d = path.join(EXTS, n); mine.push(d); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify({ display_name: n, loading_order: 50, js: 'index.js', author: 'x', version: '1' })); fs.writeFileSync(path.join(d, 'index.js'), js); };
    try {
        put('pk-good', 'window.pkGood = 1;'); put('pk-hangs', "const c = SillyTavern.getContext(); c.eventSource.on(c.eventTypes.MESSAGE_SENT, () => { for (;;) {} });"); put('pk-good2', 'window.pkGood2 = 1;');
        const real = path.join(DATA, 'linked'); fs.mkdirSync(real, { recursive: true }); fs.writeFileSync(path.join(real, 'manifest.json'), JSON.stringify({ display_name: 'pk-linked', loading_order: 50, js: 'index.js', version: '1' })); fs.writeFileSync(path.join(real, 'index.js'), "console.error('pk linked fault', new Error('linked').stack);"); const link = path.join(EXTS, 'pk-linked'); fs.rmSync(link, { recursive: true, force: true }); fs.symlinkSync(real, link, 'junction');
        const t0 = Date.now(), over = () => Q.ev("window.pkCheck || ''"); await Q.ev("desktopPanel.invoke('repairRun', {}).then(() => { window.pkCheck = 'ok'; }, e => { window.pkCheck = 'ERR ' + e.message; }); 'ok'"); await sleep(9000); const during = hears(TRY({ test: TEST + ' // during' }), 420000); const said = await waitFor(over, 400000); r = await during; console.log('  the check took ' + Math.round((Date.now() - t0) / 1000) + ' s');
        const list = (await Q.ev("await desktopPanel.invoke('repair')")).result?.list || [], of = n => list.find(x => x.folder === n); check('the check goes through, with one that hangs the page while it is used', said === 'ok', String(said)); check('and names that one only', of('pk-hangs')?.verdict === 'breaks' && of('pk-good')?.verdict === 'fine' && of('pk-good2')?.verdict === 'fine', JSON.stringify(list.map(x => [x.folder, x.verdict]))); check('a linked folder is checked too', of('pk-linked')?.verdict === 'errors', JSON.stringify(of('pk-linked')));
        check('a try in the middle of it waits, and works', fine(r), r.text.slice(0, 400));
        // the app went away in the middle of a check: nothing of theirs is taken for the start
        fs.writeFileSync(path.join(BENCH, 'data', 'default-user', 'settings.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(BENCH, 'data', 'default-user', 'settings.json'), 'utf8')), extension_settings: { disabledExtensions: [], pkTheirs: { a: 1 } } })); await stop(); fs.writeFileSync(path.join(BENCH, 'data', 'default-user', 'settings.json'), fs.readFileSync(path.join(BENCH, 'base', 'settings.json'), 'utf8').replace('"extension_settings": {', '"extension_settings": {"pkTheirs":{"a":1},')); r = await hears(TRY({ test: "return 'theirs ' + !!t.ctx().extensionSettings.pkTheirs;" })); check('left over from a check that was cut off: gone', /theirs false/.test(r.text), (/It returned: .*/.exec(r.text) || [''])[0]);
    } finally { for (const d of mine) fs.rmSync(d, { recursive: true, force: true }); try { fs.unlinkSync(path.join(EXTS, 'pk-linked')); } catch { try { fs.rmdirSync(path.join(EXTS, 'pk-linked')); } catch { /* gone */ } } }
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
