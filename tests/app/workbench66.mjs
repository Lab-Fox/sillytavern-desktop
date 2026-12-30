// Co-pilot (Batch 66): the Workbench look. Pages over the job, the menu, the line below the box, the colors of SillyTavern's theme, a narrow panel.
//   node tests/app/workbench66.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'workbench66'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'workbench66', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    // ---- The pages: one at a time over the job ----
    const pg = () => Q.ev(`document.body.dataset.page + ' ' + [...document.querySelectorAll('.page')].filter(p => !p.hidden).length + ' ' + (document.querySelector('nav [aria-current]')?.id || '-')`), press = async s => { await Q.ev(`document.querySelector('${s}').click(); 'ok'`); await sleep(250); };
    check('it starts with the job', await pg() === 'job 0 btnJob', await pg());
    for (const [b, want] of [['#btnSees', 'sees 1 btnSees'], ['#btnChanges', 'changes 1 btnChanges'], ['#btnBooks', 'books 1 btnBooks'], ['#btnMemory', 'memory 1 -'], ['#btnSent', 'sent 1 -'], ['#btnOptions', 'options 1 -'], ['#btnFind', 'sessions 1 -'], ['#btnJob', 'job 0 btnJob']]) { await press(b); check(`${b}: its page, and only that one`, await pg() === want, await pg()); await shot(`page${b.slice(4)}`); }
    await press('#btnSees'); await press('#btnPreview'); await waitFor(() => Q.ev(`!document.querySelector('#previewBox').hidden`)); await sleep(150); check('the request stands under "What it sees"', await pg() === 'request 1 btnSees', await pg()); await press('#btnPreviewClose'); check('and goes back there', await pg() === 'sees 1 btnSees', await pg());
    await key('Escape', 27); await sleep(150); check('Escape: back to the job', await pg() === 'job 0 btnJob', await pg());
    await Q.ev(`document.querySelector('#btnMore').focus(); 'ok'`); await key('Enter', 13, '\r'); await sleep(150); await key('ArrowDown', 40); check('the menu with the keyboard', await Q.ev(`!document.querySelector('#menu').hidden && document.activeElement.id === 'btnMemory'`)); await key('Escape', 27); check('Escape closes it, and the button has the cursor', await Q.ev(`document.querySelector('#menu').hidden && document.activeElement.id === 'btnMore'`));

    // ---- House rules being written aren't lost ----
    await press('#btnMemory'); await waitFor(() => Q.ev(`!!document.querySelector('#rulesText').dataset.max`)); await Q.ev(`(r => { r.value = 'Half a rule'; r.dispatchEvent(new Event('input')); })(document.querySelector('#rulesText')); 'ok'`); await press('#btnSees'); await press('#btnMemory'); await sleep(300); check('another page in between: the rules being written are still there', await Q.ev(`document.querySelector('#rulesText').value`) === 'Half a rule');
    await press('#btnMemoryClose'); check('closing asks once', await pg() === 'memory 1 -'); await press('#btnMemoryClose'); await press('#btnMemory'); await sleep(300); check('closed twice: dropped', await Q.ev(`document.querySelector('#rulesText').value`) === ''); await press('#btnJob');

    // ---- The job ----
    await press('#btnChanges'); await waitFor(() => Q.ev(`!!document.querySelector('#keepDays').value`)); check('the numbers for the backups can be read', await Q.ev(`[...document.querySelectorAll('#keepDays, #keepCount')].every(i => i.value && i.getBoundingClientRect().width >= 60)`)); await press('#btnJob');
    const under = () => Q.ev(`document.querySelector('#btnWhere').textContent`); check('below the box: who answers, and how much goes along', /^fake-model, [\d.]+k of 32k tokens$/.test(await under()), await under());
    await Q.ev(`document.querySelector('#btnBooks').click(); 'ok'`); const n = fake.requests.length; fake.reply(J('Here is a change.', { proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'personality', set: 'Calm.' }] })); await send('Change it'); await sleep(400);
    check('sending goes to the job', await pg() === 'job 0 btnJob' && fake.requests.length > n, await pg()); check('what waits for a click is marked', await Q.ev(`[...document.querySelectorAll('#log .msg')].at(-1).classList.contains('wants')`), await Q.ev(`document.querySelector('#log').innerText.slice(-300)`));
    check('the title is the session', await Q.ev(`document.querySelector('#title').textContent`) === 'Change it'); await shot('job');
    { const l = await Q.ev(`(() => { const log = document.querySelector('#log'); log.scrollTop = 0; const a = log.scrollTop; document.querySelector('#btnSees').click(); document.querySelector('#btnJob').click(); return [a, log.scrollTop]; })()`); check('the job keeps its place while another page is open', l[0] === l[1], l.join()); }

    // ---- The colors of SillyTavern's theme ----
    const color = k => Q.ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`), theme = async (t, b, q) => { await P.ev(`(s => { s.setProperty('--SmartThemeBodyColor', '${t}'); s.setProperty('--SmartThemeBlurTintColor', '${b}'); s.setProperty('--SmartThemeQuoteColor', '${q}'); })(document.documentElement.style); 'ok'`); await Q.ev(`await loadTheme(); 'ok'`); };
    await theme('rgba(20, 24, 40, 1)', 'rgba(230, 236, 250, 1)', 'rgb(40, 80, 200)'); check('a light theme', await color('--bg') === 'rgb(230 236 250)' && await color('--accent') === 'rgb(40 80 200)' && await Q.ev(`getComputedStyle(document.documentElement).colorScheme`) === 'light', await color('--bg')); await shot('theme-light');
    await theme('rgb(240, 230, 220)', 'rgba(30, 10, 40, 1)', 'rgb(255, 120, 200)'); check('a dark one', await color('--bg') === 'rgb(30 10 40)' && await color('--accent') === 'rgb(255 120 200)'); await shot('theme-dark');
    await theme('rgb(90, 90, 90)', 'rgb(70, 70, 70)', 'rgb(80, 80, 80)'); check('one that nobody can read: our own colors', await color('--bg') === '#24211f', await color('--bg')); await theme('red; } x', 'none', ''); check('nonsense: our own colors', await color('--bg') === '#24211f');

    // ---- Narrow ----
    await Q.send('Emulation.setDeviceMetricsOverride', { width: 300, height: 700, deviceScaleFactor: 1, mobile: false }); await sleep(300);
    for (const b of ['#btnJob', '#btnSees', '#btnChanges', '#btnBooks', '#btnMemory', '#btnOptions', '#btnFind']) { await press(b); const bad = await Q.ev(`[...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && !e.closest('svg') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.id || e.className || e.tagName).slice(0, 5).join()`); check(`300 px wide, ${b}: nothing sticks out`, !bad && await Q.ev(`document.documentElement.scrollWidth <= innerWidth`), bad); }
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
