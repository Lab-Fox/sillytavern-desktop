// What the co-pilot gets of a card, a preset, a lorebook and the chat (Batch 63): the parts under each line, what goes out for each
// choice, what a new session starts with, and that what is left out isn't looked up when the user says so.
//   node tests/app/copilotpick.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real AI provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'copilotpick'), DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings'), OWN = path.join(CLONE, 'data', 'default-user', 'settings.json'), own = fs.existsSync(OWN) ? fs.readFileSync(OWN) : null;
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
    a = await launch({ name: 'copilotpick', keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`, 90000);
    await addProfile(P, fake.url);
    // (its preset is Default, with 4,095 tokens: too small. In the page's memory only)
    await P.ev(`(() => { SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 32000; return 'ok'; })()`);
    await addLorebook(P); await openTestChat(P, 24, { greeting: true }); await sleep(500);
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat[6].is_system = true; await c.saveChat(); })(); 'ok'`);
    await P.ev(`(() => { const i = document.querySelector('#openai_preset_import_file'), d = new DataTransfer(); d.items.add(new File([${JSON.stringify(JSON.stringify(PRESET))}], '${NAME}.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
    await until(`!!document.querySelector('dialog[open] .popup-button-ok')`); await P.ev(`document.querySelector('dialog[open] .popup-button-ok')?.click(); 'ok'`); await sleep(1200);
    check('(the test preset is in use)', await until(`${S}.preset_settings_openai === '${NAME}'`), await P.ev(`${S}.preset_settings_openai`));
    const bar = await a.page('stbar.html');
    await bar.ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`);
    Q = await a.page('copilot/panel.html');
    await waitFor(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
    await Q.ev(`const s = document.querySelector('#profileSel'); s.value = 'desktop-test'; s.dispatchEvent(new Event('change')); 'ok'`); await sleep(500);
    await waitFor(() => Q.ev(`document.querySelectorAll('#trayList .ctx').length >= 3`), 15000);

    // ---- A preset: only what is on ----
    await add('preset', NAME); let l = await line(PRE); check('a preset starts with what is on', l?.of === '201 of 203', JSON.stringify(l)); const small = l.tokens;
    let r = await asks('One'); check('what is off is named, not sent', /Text of rule 2\./.test(r.of('preset')) && !/great length|Text of rule 3\./.test(r.of('preset')) && /name="Long replies"[^>]*state="off"[^>]*left out by the user/.test(r.of('preset')), r.of('preset').slice(0, 900));
    const t0 = Date.now(); await openLine(PRE); console.log(`(203 parts open after ${Date.now() - t0} ms, the click's own wait of 450 in it)`); check('its parts: the settings and every prompt with a text', await Q.ev(`${PARTS(PRE)}.querySelectorAll('.part-list .part').length`) === 203 && await Q.ev(`${PART(PRE, 'Long replies')}.querySelector('.is-off').textContent`) === 'off'); await shot('1-preset');
    await mouse(`${PART(PRE, 'Long replies')}.querySelector('input')`); await waitFor(async () => (await line(PRE)).of === '202 of 203'); await mouse(`${PART(PRE, 'Rule 1')}.querySelector('input')`); await waitFor(async () => (await line(PRE)).of === '201 of 203'); r = await asks('Two'); check('one that is off ticked, one that is on unticked', /great length/.test(r.of('preset')) && !/Text of rule 1\./.test(r.of('preset')) && /Text of rule 2\./.test(r.of('preset')));
    await Q.ev(`document.querySelector('#btnSees').click(); 'ok'`); await sleep(300); // (a message was sent: that goes to the job)
    check('the rule isn\'t shown as chosen any more', await Q.ev(`!${PARTS(PRE)}.querySelector('.rule .on')`)); const top = await Q.ev(`(l => { l.scrollTop = 200; return l.scrollTop; })(${PARTS(PRE)}.querySelector('.part-list'))`); await Q.ev(`${PART(PRE, 'Rule 12')}.querySelector('input').focus({ preventScroll: true }); 'ok'`); await key(' ', 32, ' '); await waitFor(async () => (await line(PRE)).of === '200 of 203');
    check('with the keyboard: the cursor and the list stay where they are', await Q.ev(`document.activeElement === ${PART(PRE, 'Rule 12')}.querySelector('input')`) && Math.abs(await Q.ev(`${PARTS(PRE)}.querySelector('.part-list').scrollTop`) - top) < 40, `${top} ${await Q.ev(`${PARTS(PRE)}.querySelector('.part-list').scrollTop + ' ' + document.activeElement.dataset.at`)}`);
    await Q.ev(`(f => { f.focus(); f.value = 'long'; f.dispatchEvent(new Event('input')); })(${PARTS(PRE)}.querySelector('.find')); 'ok'`); check('find', await Q.ev(`[...${PARTS(PRE)}.querySelectorAll('.part-list .name')].map(n => n.textContent).join()`) === 'Long replies'); await Q.ev(`(f => { f.value = ''; f.dispatchEvent(new Event('input')); })(${PARTS(PRE)}.querySelector('.find')); 'ok'`);
    await mouse(`[...${PARTS(PRE)}.querySelectorAll('.rule button')].find(b => b.textContent === 'All')`); await waitFor(async () => (await line(PRE)).of === ''); l = await line(PRE); check('All: everything, and more tokens', l.of === '' && l.tokens > small, JSON.stringify([small, l])); await mouse(`[...${PARTS(PRE)}.querySelectorAll('.rule button')].find(b => b.textContent === 'None')`); await waitFor(async () => /^0 of/.test((await line(PRE)).of)); r = await asks('Three'); check('None: only names', !/Text of rule|Write on|0\.83/.test(r.of('preset')) && /Rule 7/.test(r.of('preset')));
    await mouse(`[...${PARTS(PRE)}.querySelectorAll('.rule button')].find(b => b.textContent === 'Only what is on')`); await mouse(`${LINE(PRE)}.querySelector('.more')`); check('closed again', await Q.ev(`!${PARTS(PRE)}`));

    // ---- The card and the chat ----
    await openLine(CARD); const fields = await Q.ev(`[...${PARTS(CARD)}.querySelectorAll('.part-list .name')].map(n => n.textContent)`); check('the card\'s fields by the names SillyTavern has', fields.includes('Description') && fields.includes('First message'), fields.join()); await mouse(`${PART(CARD, 'Description')}.querySelector('input')`); await waitFor(async () => !!(await line(CARD)).of); await shot('2-card');
    r = await asks('Four'); check('without its description, and that is said', !/<card_field name="description">/.test(r.of('card')) && /Left out by the user.*description \(/.test(r.of('card')) && /<card_field name="first_mes">/.test(r.of('card')), r.of('card').slice(-500)); await mouse(`${LINE(CARD)}.querySelector('.more')`);
    const CHAT = await Q.ev(`document.querySelector('#trayList .label').textContent`); await openLine(CHAT); check('the chat: how many, and the hidden ones', await Q.ev(`${PARTS(CHAT)}.querySelector('input[type=number]').value`) === '20' && await Q.ev(`/hidden from the AI too \\(1\\)/.test(${PARTS(CHAT)}.textContent)`), await Q.ev(`${PARTS(CHAT)}.textContent`)); await mouse(`${PARTS(CHAT)}.querySelector('input[type=checkbox]')`); r = await asks('Five'); check('without the hidden one', !/#6 /.test(r.of('messages')) && /#7 /.test(r.of('messages')) && /1 hidden from the AI left out/.test(r.of('messages')));
    await Q.ev(`(n => { n.value = '3'; n.dispatchEvent(new Event('change')); })(${PARTS(CHAT)}.querySelector('input[type=number]')); 'ok'`); const LAST3 = 'Last 3 messages of the open chat'; check('fewer messages, in the same place', !!await waitFor(() => Q.ev(`!!${LINE(LAST3)}`))); r = await asks('Six'); check('and only those are sent', (r.of('messages').match(/^#\d+ /gm) || []).length === 3, r.of('messages').slice(0, 200)); await mouse(`${LINE(LAST3)}.querySelector('.more')`);

    // ---- Looking up what was left out ----
    const look = async () => { fake.reply(J('', { lookups: [{ tool: 'read_preset', args: { name: NAME, prompts: ['pk-long'] } }] })); fake.reply(J('Read.')); await send('Look it up'); return fake.requests.at(-1).body.messages.map(m => m.content).join('\n').match(/<lookup_results>[\s\S]*?<\/lookup_results>/g)?.at(-1) || ''; };
    check('it may look it up', /great length/.test(await look())); await openLine(PRE); await mouse(`${PART(PRE, 'It may look up what I left out')}.querySelector('input')`); const got = await look(); check('not any more', !/great length/.test(got) && /left out by the user/.test(got), got); r = await asks('Seven'); check('and it is told to ask', /You can't read these/.test(r.of('preset'))); await mouse(`${PART(PRE, 'It may look up what I left out')}.querySelector('input')`); await mouse(`${LINE(PRE)}.querySelector('.more')`);

    // ---- A lorebook, and a new session ----
    await add('lorebook', 'Desktop test lore'); await openLine(BOOK); check('a lorebook: all its entries', await Q.ev(`${PARTS(BOOK)}.querySelectorAll('.part-list .part').length`) > 0 && (await line(BOOK)).of === ''); await shot('3-book'); await mouse(`${PARTS(BOOK)}.querySelector('.part-list input')`); await waitFor(async () => !!(await line(BOOK)).of);
    await Q.ev(`document.querySelector('#btnNew').click(); 'ok'`); await waitFor(() => Q.ev(`document.querySelectorAll('#trayList .ctx').length === 3 && !document.querySelector('#log .msg')`)); check('(a new session, without the preset)', await Q.ev(`!${LINE(PRE)}`)); check('a new session starts with what was picked', !!await waitFor(() => Q.ev(`!!${LINE(LAST3)} && !!${LINE(CARD)}?.querySelector('.of')`)), await Q.ev(`document.querySelector('#trayList').innerText`)); await add('preset', NAME); await add('lorebook', 'Desktop test lore'); check('the preset and the lorebook too', (await line(PRE)).of === '201 of 203' && !!(await line(BOOK)).of, JSON.stringify([await line(PRE), await line(BOOK)]));

    // ---- A narrow panel ----
    await openLine(PRE); await Q.send('Emulation.setDeviceMetricsOverride', { width: 300, height: 700, deviceScaleFactor: 1, mobile: false }); await sleep(300); check('300 px wide: nothing sticks out', await Q.ev(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#tray input, #tray button, #tray .tokens')].filter(n => n.offsetWidth && !n.closest('.part-list')).every(n => n.getBoundingClientRect().right <= innerWidth)`)); await shot('4-narrow'); await Q.send('Emulation.clearDeviceMetricsOverride');
} catch (e) { check('test ran to the end without an exception', false, `${String(e.stack || e).slice(0, 700)} ${await Q?.ev("document.querySelector('#log')?.innerText.slice(-600)").catch(() => '')}`); } finally {
    try { await a?.quit(); } catch { /* closed */ }
    try { await fake?.close(); } catch { /* closed */ }
    fs.rmSync(FILE, { force: true });
    if (own) fs.writeFileSync(OWN, own);
}
finish();
