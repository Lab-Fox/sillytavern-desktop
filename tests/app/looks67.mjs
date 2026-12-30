// Co-pilot (Batch 67): a look for SillyTavern. Tried on the page, taken back, gone on from, refused, kept as a theme, undone.
//   node tests/app/looks67.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'looks67'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'looks67', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    // ---- A look: on the page at once, nothing saved ----
    const css = k => P.ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`), PU = `(await import('/scripts/power-user.js')).power_user`, card = () => Q.ev(`(c => c && ({ state: c.className, title: c.querySelector('.target').textContent, tones: c.querySelectorAll('.tone').length, buttons: [...c.querySelectorAll('.actions button')].map(b => b.textContent), text: c.innerText }))([...document.querySelectorAll('#log .proposal')].at(-1))`), press = async t => { await Q.ev(`[...[...document.querySelectorAll('#log .proposal')].at(-1).querySelectorAll('.actions button')].find(b => b.textContent === '${t}').click(); 'ok'`); await sleep(1500); };
    const THEMES = path.join(CLONE, 'data', 'default-user', 'themes'), LOOK = { op: 'change_look', name: 'Test library', why: 'Leather and lamplight.', text: '#e9dcc3', italics: '#b9a88a', underline: '#d9b36b', quote: '#e2a95c', panel: 'rgba(43, 30, 22, 0.95)', chat: 'rgba(33, 23, 17, 0.9)', user_message: 'rgba(66, 47, 33, 0.9)', ai_message: 'rgba(43, 30, 22, 0.9)', shadow: '#000000', border: '#5b4330', blur: 6, font_scale: 1.05, css: '.mes { border-radius: 13px; }' };
    fs.rmSync(path.join(THEMES, 'Test library.json'), { force: true }); const was = await P.ev(`({ text: ${PU}.main_text_color, theme: ${PU}.theme, css: ${PU}.custom_css })`), radius = () => P.ev(`getComputedStyle(document.querySelector('#chat .mes')).borderTopLeftRadius`);
    fake.reply(J('An old library: brown leather and lamplight.', { proposals: [LOOK] })); await send('Make SillyTavern look like an old library'); let k = await card();
    check('the playbook for looks went along', /change_look/.test(JSON.stringify(fake.requests.at(-1).body.messages)), ''); check('the card: its colors, Keep and Take back', k?.title === 'Look "Test library"' && k.tones === 12 && k.buttons.join() === 'Keep,Take back', JSON.stringify(k));
    check('it is on the page, and nothing is saved', await css('--SmartThemeBodyColor') === 'rgba(233, 220, 195, 1)' && await radius() === '13px' && await P.ev(`${PU}.main_text_color`) === was.text && await P.ev(`${PU}.custom_css`) === was.css, await css('--SmartThemeBodyColor')); await sleep(400); check('the panel takes its colors too', /^rgb\(4[0-9] /.test(await Q.ev(`await loadTheme(); getComputedStyle(document.documentElement).getPropertyValue('--bg')`)), await Q.ev(`getComputedStyle(document.documentElement).getPropertyValue('--bg')`)); await shot('1-card'); if (SHOTS) fs.writeFileSync(path.join(SHOTS, '1-page.png'), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    await press('Take back'); k = await card(); check('Take back: the page is as it was, the card stays', await css('--SmartThemeBodyColor') === was.text && k.buttons.slice(0, 3).join() === 'Show it,Keep,Reject', JSON.stringify(k?.buttons)); await press('Show it'); check('and shown again', await radius() === '13px');

    // ---- Going on from it, and one that can't be used ----
    fake.reply(J('Darker.', { proposals: [{ op: 'change_look', name: 'Test library', why: 'Darker.', panel: 'rgba(20, 13, 9, 0.96)' }] })); await send('darker'); check('"darker" goes on from the look on the page', await css('--SmartThemeBlurTintColor') === 'rgba(20, 13, 9, 0.96)' && await css('--SmartThemeBodyColor') === 'rgba(233, 220, 195, 1)' && await radius() === '13px');
    const n = fake.requests.length; fake.reply(J('Fog.', { proposals: [{ op: 'change_look', name: 'Fog', why: 'x', text: '#222222', css: '.mes { background: url(https://example.com/a.png) }' }] })); fake.reply(J('Then this.', { proposals: [{ op: 'change_look', name: 'Test library', why: 'x', border: '#7a5a3d' }] })); await send('Now with fog'); await sleep(800);
    check('css from outside: never on the page, and the model hears why', fake.requests.length === n + 2 && /can't be used: line 1/.test(JSON.stringify(fake.requests.at(-1).body.messages)) && !await P.ev(`document.getElementById('stdesk-look-try')?.textContent.includes('example.com')`), JSON.stringify(fake.requests.at(-1).body.messages.at(-1)).slice(-500));
    fake.reply(J('Gone.', { proposals: [{ op: 'change_look', name: 'Hide', why: 'x', css: '#send_form { display: none }' }] })); await send('A theme without the box'); check('a look that hides the message box is taken back by itself', await P.ev(`document.querySelector('#send_textarea').getBoundingClientRect().height > 4 && !document.getElementById('stdesk-look-try')`) && /hides the message box/.test(await Q.ev(`document.querySelector('#log').innerText`)));

    // ---- Keep, and Undo ----
    fake.reply(J('Here.', { proposals: [LOOK] })); await send('The library again, please, as a theme'); await press('Keep'); await until(`${PU}.theme === 'Test library'`, 6000);
    check('Keep: a theme of its own, chosen', await P.ev(`${PU}.theme === 'Test library' && document.querySelector('#themes').value === 'Test library' && ${PU}.main_text_color === 'rgba(233, 220, 195, 1)' && ${PU}.font_scale === 1.05`) && fs.existsSync(path.join(THEMES, 'Test library.json')), await P.ev(`JSON.stringify([${PU}.theme, ${PU}.main_text_color, ${PU}.font_scale, document.querySelector('#themes').value])`)); check('and SillyTavern+ keeps its layout with it', await P.ev(`document.body.classList.contains('stdesk-plus-layout') && document.body.classList.contains('stdesk-plus-strip')`)); k = await card(); check('the card says so', / applied/.test(k.state) && k.buttons.includes('Undo'), JSON.stringify(k));
    await P.send('Page.reload'); await sleep(2500); await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 60000); await sleep(1200); check('it is there after a reload', await css('--SmartThemeBodyColor') === 'rgba(233, 220, 195, 1)' && await P.ev(`${PU}.custom_css.includes('border-radius:13px')`) && await P.ev(`document.body.classList.contains('stdesk-plus-strip')`));
    await waitFor(() => Q.ev(`st.available && !!document.querySelector('#log .proposal')`), 15000); await press('Undo'); await sleep(800); check('Undo: the look they had', await P.ev(`${PU}.main_text_color`) === was.text && await P.ev(`${PU}.theme`) === was.theme && await P.ev(`${PU}.custom_css`) === was.css && await css('--SmartThemeBodyColor') === was.text, await P.ev(`JSON.stringify([${PU}.main_text_color, ${PU}.theme, ${PU}.custom_css])`));
    fs.rmSync(path.join(THEMES, 'Test library.json'), { force: true });
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
