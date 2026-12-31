// Co-pilot (Batch 65): the AI's thinking with the messages, all messages instead of the last N, and copying.
//   node tests/app/copilot65.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'copilot65'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'copilot65', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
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

    // ---- The AI's thinking, and all messages ----
    const LABEL = () => Q.ev(`document.querySelector('#trayList .label').textContent`), BOX = `document.querySelector('#trayList .parts')`, choose = async (row, text) => { await mouse(`[...[...${BOX}.querySelectorAll('.many')].find(r => r.querySelector('.what').textContent === '${row}').querySelectorAll('.rule button')].find(b => b.textContent.startsWith('${text}'))`); await sleep(500); };
    const number = async (row, n) => { await Q.ev(`(i => { i.value = '${n}'; i.dispatchEvent(new Event('change')); })([...${BOX}.querySelectorAll('.many')].find(r => r.querySelector('.what').textContent === '${row}').querySelector('input')); 'ok'`); await sleep(500); };
    // (the list is drawn anew while it is still counting: a click can meet a line that is going)
    const openFirst = () => waitFor(async () => { if (await Q.ev(`!!${BOX}?.querySelector('.many')`)) return true; if (!await Q.ev(`!!${BOX}`)) await mouse(`document.querySelector('#trayList .more')`); await sleep(400); return false; });
    await openFirst();
    const rows = await Q.ev(`[...${BOX}.querySelectorAll('.many')].map(r => [r.querySelector('.what').textContent, ...[...r.querySelectorAll('.rule button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : ''))].join(' '))`); check('two choices: how many messages, and whose thinking', /^Messages Last\* All 2\d$/.test(rows[0]) && rows[1] === 'AI thinking None* Last All 2', rows.join(' | ')); await shot('1-closed');
    let r = await asks('One'); check('without a choice no thinking is sent', !/idea about/.test(r.all) && !/Oldest message, thought/.test(r.all));
    await choose('AI thinking', 'All'); check('the line says so', /with thinking$/.test(await LABEL()), await LABEL()); r = await asks('Two'); check('the thinking of the messages that are sent, marked as such', /the AI's thinking before it wrote this message, in the reasoning format SillyTavern is set to \(not part of the message\):\n {2}<think>\n {2}An idea about the bridge\.\n {2}<\/think>/.test(r.of('messages')) && /An idea about the ferry/.test(r.of('messages')) && !/An idea about the start/.test(r.of('messages')), r.of('messages').slice(0, 500));
    await choose('AI thinking', 'Last'); await number('AI thinking', 1); r = await asks('Three'); check('only the last one', /An idea about the ferry/.test(r.all) && !/An idea about the bridge/.test(r.all));
    await choose('Messages', 'All'); check('all messages', /^All messages of the open chat, with thinking$/.test(await LABEL()), await LABEL()); await choose('AI thinking', 'All'); r = await asks('Four'); check('from the first on, with their thinking', /messages 0–\d+/.test(r.of('messages')) && /An idea about the start/.test(r.of('messages')), r.of('messages').slice(0, 300)); await shot('2-all');
    await Q.ev(`document.querySelector('#btnNew').click(); 'ok'`); await sleep(1200); check('a new session starts the same way', await LABEL() === 'All messages of the open chat, with thinking', await LABEL());
    await openFirst(); await choose('Messages', 'Last'); await choose('AI thinking', 'None'); check('and back to the last 20', await LABEL() === 'Last 20 messages of the open chat', await LABEL()); await mouse(`document.querySelector('#trayList .more')`);

    // ---- Copying ----
    await Q.ev(`document.querySelector('#btnJob').click(); 'ok'`);
    const BIG = `**Bold** words, ${'and a rather long first line that goes on to the edge '.repeat(3)}.\nHere it is.`;
    fake.reply(J(BIG)); await send('Copy me'); const clip = async sel => { await Q.ev(`(b => { const w = navigator.clipboard; window.__copied = null; w.writeText = async t => { window.__copied = t; }; b.click(); })(${sel}); 'ok'`); await sleep(150); return Q.ev('window.__copied'); }, MSG = role => `[...document.querySelectorAll('#log .msg[data-role="${role}"]')].at(-1)`;
    check('a reply is copied as it was written', await clip(`${MSG('assistant')}.querySelector('.copy')`) === BIG); const sign = () => Q.ev(`getComputedStyle(${MSG('assistant')}.querySelector('.copy'), '::before').content`); check('the button says so for a moment', await sign() === '"✓"', await sign()); await sleep(1500); check('and is itself again', await sign() === '"⧉"'); check('its sign is no word of the message', !(await Q.ev(`${MSG('assistant')}.textContent`)).includes('⧉'));
    check('my own message too', await clip(`${MSG('user')}.querySelector('.copy')`) === 'Copy me'); const whole = await clip(`document.querySelector('#btnCopyAll')`); check('the whole conversation', whole === `**You:**\nCopy me\n\n**Co-pilot:**\n${BIG}`, whole);
    for (const role of ['user', 'assistant']) { const p = await Q.ev(`(r => [r.left + 20, r.top + 10])(${MSG(role)}.getBoundingClientRect())`); await Q.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await sleep(250); check(`${role}: the button shows under the mouse, and covers no word`, await Q.ev(`(d => { const b = d.querySelector('.copy'), r = b.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(d.querySelector('.text')); return getComputedStyle(b).opacity === '1' && ![...g.getClientRects()].some(q => q.right > r.left + 1 && q.left < r.right && q.bottom > r.top + 1 && q.top < r.bottom - 1) && r.left >= 0; })(${MSG(role)})`)); await shot(`3-copy-${role}`); }
    await Q.send('Emulation.setDeviceMetricsOverride', { width: 300, height: 700, deviceScaleFactor: 1, mobile: false }); await sleep(300); await openFirst(); check('300 px wide: nothing sticks out', await Q.ev(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#tray input, #tray button, .turnacts button')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)`)); await shot('4-narrow');
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
