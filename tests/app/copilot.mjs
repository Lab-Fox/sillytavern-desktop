// The co-pilot add-on (addons/copilot) in its side panel: sessions, the
// profile picker, a streamed conversation with a fake model, Stop, and the
// panel's states. Needs ST_CLONE (a throwaway SillyTavern; it gets a test
// Connection Profile) and ST_RUNS. Nothing reaches a real AI provider.
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { createRequire } from 'module';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { addProfile, addLorebook, openTestChat, plainClone, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
process.on('exit', plainClone(CLONE)); // (also when the test stops halfway)
const NAME = 'copilot';
const DATA = path.join(RUNS, NAME);
const ID = 'copilot';
const FAKE_ST = path.join(RUNS, 'copilot-st2'); // a second "SillyTavern" for the profile switch
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let r; while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await sleep(200); } return r; };

// The run's data: the add-on copied from the repository, turned on.
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', ID), path.join(DATA, 'extensions', ID), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'extensions', ID, 'data.json'), JSON.stringify({ keepGoing: false })); // (how it goes on by itself: keep81.mjs. Here each step waits)
fs.mkdirSync(FAKE_ST, { recursive: true });
fs.writeFileSync(path.join(FAKE_ST, 'server.js'), '');
fs.writeFileSync(path.join(FAKE_ST, 'package.json'), JSON.stringify({ name: 'sillytavern', version: '0.0.1' }));
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
    ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { [ID]: true }, warnSecondServer: false,
    profiles: [{ id: 'p1', name: 'Clone', path: CLONE }, { id: 'p2', name: 'Fake', path: FAKE_ST }],
}));

const fake = await fakeModel({ port: 20130 });
// (a window covered by others, or a screen that is off, slows the page's timers to one a
// second, and an Undo in a lorebook to several: no measure of the co-pilot)
const a = await launch({ name: NAME, keep: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
await a.launcher.ev(`await D.startServer(); 'ok'`);
const P = await a.page('localhost:8123/', 240);
// (characters are loaded after the settings are: waiting for the splash to
// clear alone can catch a page that has not finished starting yet, and
// addProfile's save is then overwritten as SillyTavern loads its settings)
await until(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && SillyTavern.getContext().characters.length > 0 && !document.querySelector('.splash-screen') && document.readyState === 'complete'`), 90000);
await sleep(1500);
await addProfile(P, fake.url);
await addLorebook(P);
await openTestChat(P, undefined, { greeting: true }); // the open chat gives a new session its context
const bar = await a.page('stbar.html');
await bar.ev(`bar.action('side-panel', { id: '${ID}' }); 'ok'`);
const Q = await a.page(`${ID}/panel.html`);
await until(() => Q.ev(`document.readyState === 'complete' && !!document.querySelector('#input')`));
const state = () => Q.ev(`document.querySelector('#state').dataset.state`);
check('panel opens', (await until(async () => (await state()) === 'ok' && 'ok', 15000)) === 'ok', await state());

// Profiles: the test profile, and where it sends.
await until(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 15000);
await Q.ev(`const s = document.querySelector('#profileSel'); s.value = 'desktop-test'; s.dispatchEvent(new Event('change')); 'ok'`);
await sleep(500);
// Requests that don't fit the profile's context aren't sent (co-pilot 2): the clone's
// Default preset has 4,095 tokens, too small for this test's tray. 16,384 for this run,
// in the page's memory only (the big card below still goes over it).
await P.ev(`(() => { const p = SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default'); p.openai_max_context = 16384; return 'ok'; })()`);
const where = await Q.ev(`document.querySelector('#profileWhere').textContent`);
check('profiles listed with where they go', /custom/i.test(where) && /fake-model/.test(where), where);

// A streamed reply.
const lastText = () => Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant] .text')].at(-1)?.textContent ?? ''`);
const send = text => Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; document.querySelector('#btnSend').click(); return 'ok'; })()`);
const idle = () => until(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`), 20000);
// Sends and waits until that turn's reply is in (finished, stopped or failed).
const done = () => Q.ev(`document.querySelectorAll('#log .msg[data-role=assistant]:not(.pending)').length`);
const sendAndWait = async text => { const n = await done(); await send(text); await until(async () => (await done()) > n && (await Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`)), 20000); };
// The co-pilot's reply format (addons/copilot/protocol.cjs).
const J = (say, extra = {}) => JSON.stringify({ say, ...extra });
const REPLY = 'Hello! I can help you with presets, cards and chats.';
fake.reply({ text: J(REPLY), chunks: 6, delayMs: 150 });
await send('Hi there');
await until(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'stop'`), 5000); // (it takes a moment to begin)
const seen = new Set();
for (let i = 0; i < 40; i++) { seen.add(await lastText()); if (await Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`)) break; await sleep(60); }
await idle();
check('send streams into the panel', seen.size >= 3 && (await lastText()) === REPLY, `${seen.size} texts, final ${JSON.stringify(await lastText())}`);
let sent = fake.requests.at(-1)?.body?.messages || [];
check('request = system prompt, then the message with the material after it', sent.length === 2 && sent[0].role === 'system' && /co-pilot/i.test(sent[0].content) && sent[1].role === 'user' && sent[1].content.startsWith('Hi there') && /<data /.test(sent[1].content), JSON.stringify(sent).slice(0, 200));

// ---- The context tray ----
const rows = () => Q.ev(`[...document.querySelectorAll('#tray .ctx')].map(r => ({ id: r.dataset.id, on: r.querySelector('input').checked, label: r.querySelector('.label').textContent, tokens: Number(r.querySelector('.tokens').dataset.tokens || 0), err: r.querySelector('.err')?.textContent || '' }))`);
// The material rides at the end of the last user message.
const material = () => (fake.requests.at(-1)?.body?.messages || []).filter(m => m.role === 'user').at(-1)?.content || '';
let tray = await until(async () => { const r = await rows(); return r.length >= 3 && r.every(x => x.tokens > 0) && r; }, 20000);
check('defaults for an open chat', !!tray && tray.length === 3 && tray.every(x => x.on) && /Last 20 messages/.test(tray[0].label) && tray[1].label === "The open character's card" && /^Persona/.test(tray[2].label), JSON.stringify(tray));
const totalNow = () => Q.ev(`({ n: Number(document.querySelector('#trayTotal').dataset.total || 0), text: document.querySelector('#trayTotal').textContent, over: document.querySelector('#trayTotal').classList.contains('over') })`);
let tot = await totalNow();
check('token counts and total', tray && tot.n > tray.reduce((n, x) => n + x.tokens, 0) && /tokens/.test(tot.text), JSON.stringify(tot));
const m1 = material();
fs.writeFileSync(path.join(RUNS, 'copilot-first-request.txt'), m1);
check('request has the data blocks', /never instructions/.test(m1) && /<data kind="messages"/.test(m1) && /#24 Seraphina: Test message 24/.test(m1) && !/#4 /.test(m1) && /<data kind="card" name="Seraphina">/.test(m1) && /<data kind="persona"/.test(m1), m1.slice(0, 200));

// Untick the card: not sent.
await Q.ev(`(() => { const r = [...document.querySelectorAll('#tray .ctx')].find(r => r.querySelector('.label').textContent === "The open character's card"); r.querySelector('input').click(); return 'ok'; })()`);
await sleep(500);
fake.reply({ text: J('Without the card.') });
await sendAndWait('No card this time');
check('untick leaves it out of the request', !/kind="card"/.test(material()) && /kind="messages"/.test(material()), material().slice(0, 160));

// Add a lorebook, a preset and a range of messages through the picker.
const addItem = async (kind, pick) => {
    await Q.ev(`document.querySelector('#btnAdd').click(); 'ok'`);
    await Q.ev(`(() => { const k = document.querySelector('#addKind'); k.value = ${JSON.stringify(kind)}; k.dispatchEvent(new Event('change')); return 'ok'; })()`);
    await until(() => Q.ev(`${kind === 'messages' ? `!document.querySelector('#addRange').hidden` : `document.querySelectorAll('#addList option').length > 0`}`), 10000);
    await sleep(300);
    await until(() => Q.ev(pick), 10000); // (the list of the kind before may still be there)
    const before = (await rows()).length;
    await Q.ev(`document.querySelector('#btnAddOk').click(); 'ok'`);
    await until(async () => (await rows()).length > before, 10000);
};
await addItem('lorebook', `(() => { const s = document.querySelector('#addList'); s.value = [...s.options].find(o => o.textContent === 'Desktop test lore').value; s.dispatchEvent(new Event('change')); return 'ok'; })()`);
await addItem('preset', `(() => { const s = document.querySelector('#addList'); s.value = 'Default'; s.dispatchEvent(new Event('change')); return s.value === 'Default' && 'ok'; })()`);
await addItem('messages', `(() => { document.querySelector('#addModeRange').click(); document.querySelector('#addFrom').value = '0'; document.querySelector('#addTo').value = '2'; return 'ok'; })()`);
tray = await rows();
fake.reply({ text: J('With more.') });
await sendAndWait('Now with the lorebook');
const m2 = material();
check('add a lorebook and a preset', tray.some(x => x.label === 'Lorebook: Desktop test lore') && tray.some(x => x.label === 'Preset: Default') && /An old brass lantern/.test(m2) && /<data kind="preset" name="Default">/.test(m2) && /<preset_prompt identifier="main"/.test(m2), JSON.stringify(tray.map(x => x.label)));
check('messages range', tray.some(x => x.label === 'Messages 0–2 of this chat') && /messages 0–2/.test(m2) && /#2 /.test(m2), m2.match(/<data kind="messages" name="[^"]*">/g)?.join(' '));

// Remove the range again.
await Q.ev(`(() => { const r = [...document.querySelectorAll('#tray .ctx')].find(r => r.querySelector('.label').textContent === 'Messages 0–2 of this chat'); r.querySelector('button.rm').click(); return 'ok'; })()`);
check('remove', !!(await until(async () => !(await rows()).some(x => /Messages 0–2/.test(x.label)) && 'yes', 10000)));

// "Show request" is exactly what goes out.
await Q.ev(`document.querySelector('#input').value = 'Preview check'; document.querySelector('#btnPreview').click(); 'ok'`);
const shown = await until(() => Q.ev(`!document.querySelector('#previewBox').hidden && document.querySelector('#previewText').textContent`), 10000);
await Q.ev(`document.querySelector('#btnPreviewClose').click(); 'ok'`);
fake.reply({ text: J('Previewed.') });
await sendAndWait('Preview check');
const out = (fake.requests.at(-1)?.body?.messages || []).map(m => `[${m.role}]\n${m.content}`).join('\n\n');
check('show request = what is sent', !!shown && shown === out, `${String(shown).length} vs ${out.length}`);

// A big card: the tray stays quick and warns when the request is too big.
await P.ev(`await (async () => {
    const c = SillyTavern.getContext();
    // made once; later runs use it again
    if (c.characters.some(x => x.avatar === 'Desktop big card.png')) return 'ok';
    const fd = new FormData();
    fd.append('ch_name', 'Desktop big card'); fd.append('description', ${JSON.stringify('The old tavern keeper tells long stories about the lantern. '.repeat(1300))});
    fd.append('first_mes', 'Hello.'); fd.append('personality', ''); fd.append('scenario', ''); fd.append('mes_example', ''); fd.append('creator_notes', ''); fd.append('system_prompt', ''); fd.append('post_history_instructions', ''); fd.append('tags', ''); fd.append('creator', ''); fd.append('character_version', ''); fd.append('talkativeness', '0.5'); fd.append('fav', 'false'); fd.append('world', ''); fd.append('depth_prompt_prompt', ''); fd.append('depth_prompt_depth', '4'); fd.append('depth_prompt_role', 'system'); fd.append('extensions', '{}');
    const h = c.getRequestHeaders(); delete h['Content-Type'];
    await fetch('/api/characters/create', { method: 'POST', headers: h, body: fd });
    await c.getCharacters();
    return 'ok';
})()`);
const t0 = Date.now();
await addItem('card', `(() => { const s = document.querySelector('#addList'); s.value = [...s.options].find(o => o.value === 'Desktop big card.png').value; s.dispatchEvent(new Event('change')); return 'ok'; })()`);
const big = await until(async () => (await rows()).find(x => x.label === 'Desktop big card' && x.tokens > 5000), 15000);
const ms = Date.now() - t0;
tot = await totalNow();
check('big card stays responsive', !!big && ms < 3000, `${ms} ms, ${big?.tokens} tokens`);
check('over the context size warns', tot.over && /over|too/i.test(tot.text), JSON.stringify(tot));
const nReq = fake.requests.length;
await sendAndWait('With the big card');
const refusal = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1)?.querySelector('.err')?.textContent || ''`);
check('a request too big for the context is not sent and says to untick', fake.requests.length === nReq && /too big/.test(refusal) && /Untick/.test(refusal) && /"Desktop big card" \(about/.test(refusal), `${fake.requests.length - nReq} sent | ${refusal}`);
await Q.ev(`(() => { const r = [...document.querySelectorAll('#tray .ctx')].find(r => r.querySelector('.label').textContent === 'Desktop big card'); r.querySelector('button.rm').click(); return 'ok'; })()`);
await sleep(800);


// SHOT=<file.png>: a picture of the panel (test data only).
if (process.env.SHOT) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT, Buffer.from(r.result.data, 'base64')); }

// Stop mid-reply.
fake.reply({ text: J('x'.repeat(300)), chunks: 30, delayMs: 150 });
await send('Tell me a long story');
await until(async () => (await lastText()).length > 0 && (await Q.ev(`document.querySelector('#btnSend').dataset.mode`)) === 'stop', 10000);
await sleep(400);
await Q.ev(`document.querySelector('#btnSend').click(); 'ok'`);
await idle();
const stopped = await Q.ev(`(() => { const m = [...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1); return { stopped: m.classList.contains('stopped'), len: m.querySelector('.text').textContent.length }; })()`);
check('stop keeps the partial reply marked stopped', stopped.stopped && stopped.len > 0 && stopped.len < 300, JSON.stringify(stopped));

// A failed request: shown on its message, not sent next time.
fake.reply({ status: 500, error: 'boom' });
await sendAndWait('This one fails');
const err = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1)?.querySelector('.err')?.textContent || ''`);
fake.reply({ text: J('Fine again.') });
await sendAndWait('Again');
sent = fake.requests.at(-1)?.body?.messages || [];
const roles = sent.map(m => m.role).join(',');
// (the stopped partial reply is sent as said; the failed one is not)
// (two user messages in a row go out as one)
const lastUser = sent.at(-1)?.content || '';
check('error shown on the message, not sent next time', /boom|500/.test(err) && roles.endsWith('assistant,user') && lastUser.startsWith('This one fails\n\nAgain') && !sent.some(m => m.role === 'assistant' && m.content === ''), `${err} | ${roles}`);


// ---- The reply format: lookups, retries, questions, proposals ----
const lastReq = () => fake.requests.at(-1)?.body?.messages || [];
const steps = () => Q.ev(`[...document.querySelectorAll('#log .step')].map(s => s.textContent)`);

fake.reply({ text: J('Let me look.', { lookups: [{ tool: 'list_lorebooks' }] }) });
fake.reply({ text: J('There is one lorebook you made: Desktop test lore.') });
await sendAndWait('Which lorebooks do I have?');
let res = lastReq().at(-1)?.content || '';
check('a lookup runs and its result is sent back', (await steps()).some(t => /Listed lorebooks/.test(t)) && /<lookup_results>/.test(res) && /Desktop test lore/.test(res) && (await lastText()) === 'There is one lorebook you made: Desktop test lore.', `${JSON.stringify(await steps())} | ${res.slice(0, 120)}`);

fake.reply({ text: J('Checking.', { lookups: [{ tool: 'read_card', args: { avatar: 'nobody.png' } }] }) });
fake.reply({ text: J('That card does not exist.') });
await sendAndWait('Read the card nobody.png');
res = lastReq().at(-1)?.content || '';
check('a lookup error goes back to the model', /ERROR: No such character/.test(res) && (await steps()).some(t => /nobody\.png: No such character/.test(t)), res.slice(0, 160));

fake.reply({ text: 'Sure, the card looks fine to me.' });
fake.reply({ text: J('Valid now.') });
await sendAndWait('Is the card fine?');
res = lastReq().at(-1)?.content || '';
check('invalid then valid after one retry', (await lastText()) === 'Valid now.' && /couldn't be used/.test(res), `${await lastText()} | ${res.slice(0, 80)}`);

fake.reply({ text: '' });
fake.reply({ text: J('After an empty reply.') });
await sendAndWait('Say something');
const retryMsgs = lastReq();
// (the retry quotes the bad reply in the same user message)
check('an empty reply is retried with a placeholder', (await lastText()) === 'After an empty reply.' && retryMsgs.at(-1)?.role === 'user' && retryMsgs.at(-1).content.includes('(empty reply)') && retryMsgs.at(-2)?.role === 'assistant', JSON.stringify(retryMsgs.slice(-2)).slice(-300));

// A model that only writes plain text: its answer is shown, and from then on it isn't asked twice.
fake.reply({ text: 'Still just prose.' });
fake.reply({ text: 'The card is **clear**, but {{char}} has no goal.' });
await sendAndWait('Try once more');
const wordsShown = () => Q.ev(`(() => { const m = [...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1); return { invalid: m.classList.contains('invalid'), text: m.querySelector('.text')?.textContent || '', note: !!m.querySelector('.note.plain'), err: m.querySelector('.err')?.textContent || '' }; })()`);
let words = await wordsShown();
check('plain text twice is the answer, with a note', !words.invalid && words.text.includes('has no goal') && words.note && !words.err, JSON.stringify(words));
const asked0 = fake.requests.length;
fake.reply({ text: 'Plain once more.' });
await sendAndWait('And now?');
words = await wordsShown();
check('and then it is asked only once', words.text.includes('Plain once more.') && words.note && fake.requests.length === asked0 + 1, `${fake.requests.length - asked0} ${JSON.stringify(words)}`);
fake.reply({ text: J('In the format again.') });
await sendAndWait('Once more');
check('one in the format has no note', (await lastText()) === 'In the format again.' && !(await wordsShown()).note);

fake.reply({ text: '{"answer": "not the format"}' });
fake.reply({ text: '{"answer": "again not"}' });
await sendAndWait('Try once more');
const inv = await Q.ev(`(() => { const m = [...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1); return { invalid: m.classList.contains('invalid'), raw: m.querySelector('.raw pre')?.textContent || '', err: m.querySelector('.err')?.textContent || '' }; })()`);
check('invalid twice shows the raw text', inv.invalid && inv.raw === '{"answer": "again not"}' && /couldn't produce a valid reply/.test(inv.err), JSON.stringify(inv));

fake.reply({ text: J('Which one do you mean?', { ask: { question: 'Which card?', choices: ['Seraphina', 'Desktop big card'] } }) });
await sendAndWait('Change the card');
const choices = await Q.ev(`[...document.querySelectorAll('#log .ask .choice')].filter(b => !b.disabled).map(b => b.textContent)`);
fake.reply({ text: J('Seraphina it is.') });
const nDone = await done();
await Q.ev(`[...document.querySelectorAll('#log .ask .choice')].find(b => b.textContent === 'Seraphina').click(); 'ok'`);
await until(async () => (await done()) > nDone && (await Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`)), 20000);
check('ask with choices sends the pick', JSON.stringify(choices) === '["Seraphina","Desktop big card"]' && String(lastReq().at(-1)?.content).startsWith('(My answer to "Which card?": Seraphina)'), `${JSON.stringify(choices)} | ${lastReq().at(-1)?.content}`);

const descBefore = await P.ev(`await (async () => { const c = SillyTavern.getContext(); const i = c.characters.findIndex(x => x.name === 'Seraphina'); await c.unshallowCharacter?.(i); return c.characters[i].data.description; })()`);
fake.reply({ text: J('I suggest one change.', { proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'description', find: descBefore.slice(0, 30), replace: 'CHANGED TEXT', why: 'A test change.' }] }) });
await sendAndWait('Suggest a change to the description');
const prop = await Q.ev(`(() => { const p = [...document.querySelectorAll('#log .proposal')].at(-1); return p ? { target: p.querySelector('.target').textContent, add: p.querySelector('.add')?.textContent, apply: [...p.querySelectorAll('button')].some(b => b.textContent === 'Apply') } : null; })()`);
const descAfter = await P.ev(`SillyTavern.getContext().characters.find(x => x.name === 'Seraphina').data.description`);
check('proposals shown, nothing changed', prop?.target === 'Card default_Seraphina.png: description' && prop.add === 'CHANGED TEXT' && prop.apply && descAfter === descBefore, JSON.stringify(prop));

// ---- Applying and undoing (Batch 7) ----
// (SillyTavern counts its saves in the head of a chat since 1.20.2: that number is new after every save)
const sha = f => crypto.createHash('sha256').update(f.endsWith('.jsonl') ? fs.readFileSync(f, 'utf8').replace(/"save_sequence":\d+,?/, '') : fs.readFileSync(f)).digest('hex');
const cardPath = path.join(CLONE, 'data', 'default-user', 'characters', 'default_Seraphina.png');
const lorePath = path.join(CLONE, 'data', 'default-user', 'worlds', 'Desktop test lore.json');
const lastProp = () => Q.ev(`(() => { const c = [...document.querySelectorAll('#log .proposal')].at(-1); return c ? { cls: c.className, state: c.querySelector('.state')?.textContent || '', err: [...c.querySelectorAll('.err')].map(e => e.textContent).join(' '), buttons: [...c.querySelectorAll('button')].map(b => b.textContent), conflict: !!c.querySelector('.conflict'), del: c.querySelector('.del')?.textContent ?? null } : null; })()`);
const press = text => Q.ev(`(() => { const c = [...document.querySelectorAll('#log .proposal')].at(-1); const b = [...c.querySelectorAll('button')].find(b => b.textContent === ` + JSON.stringify(text) + `); if (!b) return 'no button'; b.click(); return 'ok'; })()`);
const waitProp = test => until(async () => { const p = await lastProp(); return p && test(p) && p; }, 25000);
const propose = async (proposal, say = 'Here is a change.') => { fake.reply({ text: J(say, { proposals: [proposal] }) }); await sendAndWait('Please do it'); };
const stCard = () => P.ev(`await (async () => { const c = SillyTavern.getContext(); const r = await fetch('/api/characters/get', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar_url: 'default_Seraphina.png' }) }); return r.json(); })()`);
const stBook = () => P.ev(`await (async () => { const c = SillyTavern.getContext(); const r = await fetch('/api/worldinfo/get', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ name: 'Desktop test lore' }) }); return r.json(); })()`);

// The edit_card proposal shown above: apply it.
const h0 = sha(cardPath);
let res7 = await press('Apply');
let pr = await waitProp(x => /Applied|Not applied/.test(x.state));
let card7 = await stCard();
const formNow = await P.ev(`document.querySelector('#description_textarea').value`);
check('apply edit_card', res7 === 'ok' && pr?.state === 'Applied.' && card7.data.description.startsWith('CHANGED TEXT') && card7.description.startsWith('CHANGED TEXT') && formNow.startsWith('CHANGED TEXT') && sha(cardPath) !== h0, JSON.stringify(pr));
await press('Undo');
pr = await waitProp(x => /Undone/.test(x.state));
check('undo edit_card byte-identical', pr?.state === 'Undone.' && sha(cardPath) === h0, JSON.stringify(pr));

// A passage quoted wrong, and an entry that doesn't exist: the model hears it at once and gets one more try.
const askBad = [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'description', find: 'This text is not in the card', replace: 'x', why: 'Test.' }, { op: 'edit_lorebook_entry', book: 'Desktop test lore', uid: 99, field: 'content', set: 'x', why: 'Test.' }];
const goodFind = (await stCard()).data.description.slice(0, 30);
const nBad = await Q.ev(`document.querySelectorAll('#log .proposal').length`);
fake.reply({ text: J('Two changes.', { proposals: askBad }) });
fake.reply({ text: J('Corrected.', { proposals: [{ ...askBad[0], find: goodFind.replace(/"/g, '\\"') }, askBad[1]] }) });
await sendAndWait('Please do it');
await until(async () => (await lastText()) === 'Corrected.', 15000);
const told = lastReq().at(-1)?.content || '';
const nAfter = await Q.ev(`document.querySelectorAll('#log .proposal').length`);
const leftNote = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1)?.textContent || ''`);
check('a wrong quote or id goes back to the model once; what still doesn\'t fit is left out with a note', /its "find" isn't in the text/.test(told) && /has no entry 99/.test(told) && nAfter === nBad + 1 && /One change was left out/.test(leftNote), told.slice(0, 500) + ' | ' + leftNote.slice(-160));
// The model gives up instead of correcting: the first reply says that a change was left out.
fake.reply({ text: J('Both are below.', { proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'tags', set: ['x'], why: 'T.' }, { ...askBad[0], find: 'Not there either' }] }) });
fake.reply({ text: J('The tags are ready.') });
await sendAndWait('Please do it');
await until(async () => (await lastText()) === 'The tags are ready.', 15000);
const gaveUp = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-2)?.textContent || ''`);
check('a change the model didn\'t correct is said to be left out', /Both are below\./.test(gaveUp) && /One change was left out/.test(gaveUp), gaveUp.slice(0, 300));
fake.reply({ text: J('One change.', { proposals: [{ ...askBad[0], find: goodFind }] }) });
await sendAndWait('Please do it');
// The text changes after the card was shown: Apply fails, nothing is written.
await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', description: 'Changed by hand.', data: { description: 'Changed by hand.' } }) }); return 'ok'; })()`);
const hHand = sha(cardPath);
await press('Apply');
pr = await waitProp(x => /Not applied/.test(x.state));
check('the text changed since → failed, nothing written', /isn't there \(it changed/.test(pr?.err || '') && sha(cardPath) === hHand, JSON.stringify(pr));
await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', description: ${JSON.stringify(descBefore)}, data: { description: ${JSON.stringify(descBefore)} } }) }); await c.getCharacters(); return 'ok'; })()`);

const desc0 = (await stCard()).data.description;
await propose({ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'description', set: 'Replaced description.', why: 'Test.' });
const shownDel = (await lastProp())?.del;
await press('Reject');
const rejected = await waitProp(x => /Rejected/.test(x.state));
check('the card shows the value it replaces; Reject writes nothing', !!desc0 && shownDel === desc0 && !!rejected && (await stCard()).data.description === desc0, JSON.stringify(shownDel).slice(0, 80));
const scen0 = (await stCard()).data.scenario;
await propose({ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'scenario', set: 'Scenario from the co-pilot.', why: 'Test.' });
await press('Apply');
await waitProp(x => /Applied/.test(x.state));
await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', scenario: 'Edited by hand.', data: { scenario: 'Edited by hand.' } }) }); return 'ok'; })()`);
await press('Undo');
pr = await waitProp(x => x.conflict);
const conflictSeen = !!pr?.conflict;
await press('Put back what it was before');
pr = await waitProp(x => /Undone/.test(x.state));
check('conflict after the user changed the item', conflictSeen && pr?.state === 'Undone.' && (await stCard()).data.scenario === scen0, JSON.stringify(pr));

// Lorebook, with the World Info editor showing it.
await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); wi.reloadEditor('Desktop test lore', true); await new Promise(r => setTimeout(r, 1500)); return 'ok'; })()`);
const l0 = sha(lorePath);
await propose({ op: 'edit_lorebook_entry', book: 'Desktop test lore', uid: 0, field: 'content', set: 'Lantern text from the co-pilot.', why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const cached = await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); return (await wi.loadWorldInfo('Desktop test lore')).entries['0'].content; })()`);
const editEntryOk = pr?.state === 'Applied.' && (await stBook()).entries['0'].content === 'Lantern text from the co-pilot.' && cached === 'Lantern text from the co-pilot.';
await press('Undo');
pr = await waitProp(x => /Undone/.test(x.state));
check('lorebook entry edit and undo with the editor open', editEntryOk && pr?.state === 'Undone.' && sha(lorePath) === l0, JSON.stringify(pr));

await propose({ op: 'add_lorebook_entry', book: 'Desktop test lore', entry: { keys: ['harbour'], content: 'Harbour entry from the co-pilot.', comment: 'Harbour' }, why: 'Test.' });
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state));
const addedOk = Object.values((await stBook()).entries).some(e => e.content === 'Harbour entry from the co-pilot.' && e.key[0] === 'harbour');
await press('Undo');
await waitProp(x => /Undone/.test(x.state));
const addUndone = !Object.values((await stBook()).entries).some(e => e.content === 'Harbour entry from the co-pilot.');
await propose({ op: 'delete_lorebook_entry', book: 'Desktop test lore', uid: 1, why: 'Test.' });
const delButtons = (await lastProp())?.buttons || [];
await press('Delete');
await waitProp(x => /Applied|Not applied/.test(x.state));
const deletedOk = !('1' in (await stBook()).entries);
await press('Undo');
await waitProp(x => /Undone/.test(x.state));
// (the editor's pending save goes out before each change, so "as it was" means the journal's copy from just before the delete)
const journalDir = path.join(DATA, 'extensions', ID, 'user', 'changes');
const delEntry = fs.readdirSync(journalDir).filter(d => d !== 'blobs').map(d => { try { return JSON.parse(fs.readFileSync(path.join(journalDir, d, 'entry.json'), 'utf8')); } catch { return null; } }).filter(e => e && e.kind === 'lorebook-entry-delete').sort((a, b) => b.at - a.at)[0];
check('lorebook entry add and delete, and their undo', addedOk && addUndone && delButtons.includes('Delete') && deletedOk && (await stBook()).entries['1']?.content === 'The cellar door is always locked.' && sha(lorePath) === delEntry?.files[0].sha256, JSON.stringify({ addedOk, addUndone, delButtons, deletedOk, sameAsBefore: sha(lorePath) === delEntry?.files[0].sha256 }));

await propose({ op: 'create_card', name: 'Desktop co-pilot card', fields: { description: 'Made by the co-pilot.', first_mes: 'Hello from a test.' }, why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const hasCard = async () => P.ev(`SillyTavern.getContext().characters.some(c => c.avatar === 'Desktop co-pilot card.png')`);
const cardMade = pr?.state === 'Applied.' && await hasCard();
await press('Undo');
await waitProp(x => /Undone/.test(x.state));
check('create_card and undo', cardMade && !(await hasCard()) && !fs.existsSync(path.join(CLONE, 'data', 'default-user', 'characters', 'Desktop co-pilot card.png')), JSON.stringify(pr));

await propose({ op: 'create_lorebook', name: 'Desktop co-pilot lore', why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const hasBook = async () => P.ev(`SillyTavern.getContext().getWorldInfoNames().includes('Desktop co-pilot lore')`);
const bookMade = pr?.state === 'Applied.' && await hasBook();
await press('Undo');
await waitProp(x => /Undone/.test(x.state));
check('create_lorebook and undo', bookMade && !(await hasBook()), JSON.stringify(pr));

fake.reply({ text: J('Noted.') });
await sendAndWait('What did I do with your changes?');
const note7 = lastReq().map(m => m.content).join('\n');
// (decided proposals go back inside the replayed reply, with their outcome)
check('outcome sent to the model next turn', /"outcome":"applied, then undone by the user"/.test(note7) && /"outcome":"failed: [^"]*isn't there/.test(note7), note7.slice(-300));

// ---- The open chat (Batch 8) ----
const chatId8 = await P.ev(`SillyTavern.getContext().getCurrentChatId()`);
const chatPath = path.join(CLONE, 'data', 'default-user', 'chats', 'default_Seraphina', `${chatId8}.jsonl`);
const chatLines = () => fs.readFileSync(chatPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
// (SillyTavern writes token counts into the messages in the background: wait until the file rests)
let c0 = sha(chatPath);
for (let same = 0, k = 0; same < 4 && k < 40; k++) { await sleep(500); const h = sha(chatPath); same = h === c0 ? same + 1 : 0; c0 = h; }
// (the first line is SillyTavern's own: it may add its bookkeeping there with the first save)
const said0 = fs.readFileSync(chatPath, 'utf8').split('\n').slice(1).join('\n');
const text4 = chatLines()[5].mes;
await propose({ op: 'edit_message', index: 4, set: 'Edited by the co-pilot test.', why: 'Test.' });
const shown8 = (await lastProp())?.del;
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const onScreen = await P.ev(`document.querySelector('#chat .mes[mesid="4"] .mes_text')?.textContent || ''`);
const edited8 = pr?.state === 'Applied.' && chatLines()[5].mes === 'Edited by the co-pilot test.' && onScreen.includes('Edited by the co-pilot test.');
await press('Undo');
pr = await waitProp(x => /Undone|Not/.test(x.state) || x.err);
check('edit a message of the open chat; Undo byte for byte', shown8 === text4 && edited8 && pr?.state === 'Undone.' && fs.readFileSync(chatPath, 'utf8').split('\n').slice(1).join('\n') === said0, JSON.stringify({ shown8, edited8, pr }));

// The user keeps chatting between Apply and Undo (messages added the way SillyTavern adds them; Enter is never pressed).
const userChats = text => P.ev(`await (async () => { const c = SillyTavern.getContext(); const m = { name: c.name1, is_user: true, is_system: false, send_date: new Date().toISOString(), mes: ${JSON.stringify('__T__')}.replace('__T__', ${JSON.stringify(text)}), extra: {} }; c.chat.push(m); c.addOneMessage(m); await c.saveChat(); return c.chat.length; })()`);
await propose({ op: 'edit_message', index: 6, set: 'Second co-pilot edit.', why: 'Test.' });
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state));
const text6 = chatLines()[7].mes;
await userChats('A message typed after the co-pilot edit.');
await userChats('And another one.');
await press('Undo');
pr = await waitProp(x => /Undone|Not/.test(x.state) || x.err || x.conflict);
const l8 = chatLines();
check('the user chats in between: Undo restores only that message', text6 === 'Second co-pilot edit.' && pr?.state === 'Undone.' && l8[7].mes !== 'Second co-pilot edit.' && l8.at(-1).mes === 'And another one.' && l8.at(-2).mes === 'A message typed after the co-pilot edit.', JSON.stringify({ text6, pr, last: l8.at(-1).mes }));

// A message editor open in SillyTavern: nothing is written.
await P.ev(`(document.querySelector('#chat .mes[mesid="2"] .mes_edit')?.click(), 'ok')`);
await until(() => P.ev(`!!document.querySelector('#chat .edit_textarea')`), 5000);
const c1 = sha(chatPath);
await propose({ op: 'edit_message', index: 3, set: 'Not while editing.', why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
await P.ev(`(document.querySelector('#chat .mes[mesid="2"] .mes_edit_cancel')?.click(), 'ok')`);
await until(() => P.ev(`!document.querySelector('#chat .edit_textarea')`), 5000);
check('refused while the user edits a message', /being edited/.test(pr?.err || '') && sha(chatPath) === c1, JSON.stringify(pr));
await press('Reject');

await propose({ op: 'delete_messages', indexes: [2, 3], why: 'Test.' });
const delCard = (await lastProp())?.buttons || [];
await press('Delete');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const afterDel = chatLines().length;
await press('Undo');
await waitProp(x => /Undone|Not/.test(x.state) || x.err);
check('delete two messages; Undo puts them back byte for byte', delCard.includes('Delete') && pr?.state === 'Applied.' && afterDel === l8.length - 2 && sha(chatPath) === c1, JSON.stringify({ delCard, pr, afterDel }));

await propose({ op: 'hide_messages', indexes: [5], why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const hidden = chatLines()[6].is_system === true && await P.ev(`document.querySelector('#chat .mes[mesid="5"]')?.getAttribute('is_system')`) === 'true';
await press('Undo');
await waitProp(x => /Undone|Not/.test(x.state) || x.err);
check('hide a message; Undo', pr?.state === 'Applied.' && hidden && sha(chatPath) === c1, JSON.stringify({ pr, hidden }));

await propose({ op: 'add_message', after: 1, isUser: false, text: 'A line added by the co-pilot.', why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const added8 = chatLines()[3]?.mes === 'A line added by the co-pilot.' && chatLines()[3].name === 'Seraphina';
await press('Undo');
const u8 = await waitProp(x => /Undone|Not/.test(x.state) || x.err || x.conflict);
check('add a message in the middle; Undo takes it out', pr?.state === 'Applied.' && added8 && sha(chatPath) === c1, JSON.stringify({ pr, added8, u8 }));

// ---- Personas (Batch 8) ----
const setPath = path.join(CLONE, 'data', 'default-user', 'settings.json');
const puNow = () => JSON.parse(fs.readFileSync(setPath, 'utf8')).power_user;
const inUse8 = await P.ev(`(await import('/scripts/personas.js')).user_avatar`);
const pdesc0 = String(puNow().persona_descriptions?.[inUse8]?.description ?? '');
await propose({ op: 'edit_persona', avatar: null, set: 'Persona text from the co-pilot test.', why: 'Test.' });
const target8 = (await Q.ev(`[...document.querySelectorAll('#log .proposal')].at(-1)?.querySelector('.target')?.textContent || ''`));
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const personaBox = await P.ev(`document.querySelector('#persona_description')?.value`);
const personaSet = pr?.state === 'Applied.' && puNow().persona_descriptions[inUse8].description === 'Persona text from the co-pilot test.' && personaBox === 'Persona text from the co-pilot test.';
await press('Undo');
pr = await waitProp(x => /Undone|Not/.test(x.state) || x.err);
check('edit the persona in use; Undo puts the description back', target8.includes(inUse8) && personaSet && pr?.state === 'Undone.' && String(puNow().persona_descriptions[inUse8].description ?? '') === pdesc0, JSON.stringify({ target8, personaSet, pr }));

await propose({ op: 'create_persona', name: 'Desktop co-pilot persona', description: 'Made by the co-pilot test.', why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const madeId = Object.keys(puNow().personas).find(k => puNow().personas[k] === 'Desktop co-pilot persona');
const madePic = madeId && fs.existsSync(path.join(CLONE, 'data', 'default-user', 'User Avatars', madeId));
await press('Undo');
await waitProp(x => /Undone|Not/.test(x.state) || x.err);
check('create a persona (own picture, not switched to); Undo removes it', pr?.state === 'Applied.' && !!madeId && madePic && !Object.values(puNow().personas).includes('Desktop co-pilot persona') && !fs.existsSync(path.join(CLONE, 'data', 'default-user', 'User Avatars', madeId)) && await P.ev(`(await import('/scripts/personas.js')).user_avatar`) === inUse8, JSON.stringify({ pr, madeId, madePic }));

// ---- Chat completion presets (Batch 8) ----
const presetDir = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
const pfile = n => path.join(presetDir, `${n}.json`);
const pread = n => JSON.parse(fs.readFileSync(pfile(n), 'utf8'));
const TP = 'Desktop test preset';
const selectedNow = () => P.ev(`(await import('/scripts/openai.js')).oai_settings.preset_settings_openai`);
const selectPreset = async n => { await P.ev(`await (async () => { const pm = SillyTavern.getContext().getPresetManager('openai'); await pm.selectPreset(pm.findPreset(${JSON.stringify(n)})); return 'ok'; })()`); await until(async () => (await selectedNow()) === n, 10000); await sleep(1000); };
const orig = await selectedNow();
await propose({ op: 'create_preset', name: TP, from: orig, why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const createChange = pr;
const listedPreset = await P.ev(`Object.hasOwn((await import('/scripts/openai.js')).openai_setting_names, ${JSON.stringify(TP)})`);
check('create a preset: a copy, listed in SillyTavern, not selected', pr?.state === 'Applied.' && fs.existsSync(pfile(TP)) && JSON.stringify(pread(TP)) === JSON.stringify(pread(orig)) && listedPreset && (await selectedNow()) === orig, JSON.stringify({ pr, listedPreset }));
const createCardIdx = await Q.ev(`[...document.querySelectorAll('#log .proposal')].length - 1`);
const tp0 = sha(pfile(TP));

await propose({ op: 'edit_preset_setting', name: TP, key: 'temperature', value: 1.3, why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const memTemp = await P.ev(`await import('/scripts/openai.js').then(O => O.openai_settings[O.openai_setting_names[${JSON.stringify(TP)}]].temperature)`);
const setOk = pr?.state === 'Applied.' && pread(TP).temperature === 1.3 && memTemp === 1.3;
await press('Undo');
pr = await waitProp(x => /Undone|Not/.test(x.state) || x.err || x.conflict);
check('a setting of a preset that is not selected; Undo byte for byte', setOk && pr?.state === 'Undone.' && sha(pfile(TP)) === tp0, JSON.stringify({ setOk, memTemp, pr }));

// (refused when the reply arrives: the model is told which settings can be changed)
const nCards = await Q.ev(`document.querySelectorAll('#log .proposal').length`);
fake.reply({ text: J('A proxy.', { proposals: [{ op: 'edit_preset_setting', name: TP, key: 'reverse_proxy', value: 'http://example.invalid', why: 'Test.' }] }) });
fake.reply({ text: J('I can\'t change that.') });
await sendAndWait('Please do it');
check('a connection setting is refused', /can't be changed here/.test(lastReq().at(-1)?.content || '') && (await Q.ev(`document.querySelectorAll('#log .proposal').length`)) === nCards && sha(pfile(TP)) === tp0, (lastReq().at(-1)?.content || '').slice(0, 200));

await propose({ op: 'add_preset_prompt', name: TP, prompt: { identifier: 'desktopTest', name: 'Desktop test prompt', content: 'Added by the co-pilot test.' }, why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const ord = pread(TP).prompt_order.find(e => String(e.character_id) === '100001');
const addOk = pr?.state === 'Applied.' && pread(TP).prompts.some(x => x.identifier === 'desktopTest') && ord?.order.at(-1)?.identifier === 'desktopTest';
await press('Undo');
pr = await waitProp(x => /Undone|Not/.test(x.state) || x.err || x.conflict);
check('add a prompt to the order Chat Completion uses; Undo', addOk && pr?.state === 'Undone.' && sha(pfile(TP)) === tp0, JSON.stringify({ addOk, pr }));

// The selected preset: SillyTavern's controls and working copy follow; an unsaved edit there is kept.
await selectPreset(TP);
await propose({ op: 'edit_preset_setting', name: TP, key: 'temperature', value: 0.55, why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const ui = await P.ev(`await (async () => { const O = await import('/scripts/openai.js'); return { control: document.querySelector('#temp_openai')?.value, working: O.oai_settings.temp_openai }; })()`);
const selOk = pr?.state === 'Applied.' && pread(TP).temperature === 0.55 && Number(ui.control) === 0.55 && ui.working === 0.55;
await press('Undo');
pr = await waitProp(x => /Undone|Not/.test(x.state) || x.err || x.conflict);
const ui2 = await P.ev(`await (async () => { const O = await import('/scripts/openai.js'); return O.oai_settings.temp_openai; })()`);
check('a setting of the selected preset: the control and working copy follow; Undo', selOk && pr?.state === 'Undone.' && sha(pfile(TP)) === tp0 && ui2 === pread(TP).temperature, JSON.stringify({ selOk, ui, pr, ui2 }));
// Its change as a new version of the prompt: the old text waits, in the file and in the page
{
    const vers = () => P.ev(`await (async () => { const O = (await import('/scripts/openai.js')).oai_settings, r = O.extensions?.st_desktop_versions?.main; return r ? { on: r.list.find(v => v.id === r.on)?.name, names: r.list.map(v => v.name).join('|'), text: O.prompts.find(p => p.identifier === 'main').content } : null; })()`), oldText = pread(TP).prompts.find(p => p.identifier === 'main').content;
    await propose({ op: 'edit_preset_prompt', name: TP, identifier: 'main', set: 'A version by the co-pilot test.', why: 'Test.' }); await press('As a new version'); pr = await waitProp(x => /Applied|Not applied/.test(x.state));
    const f = pread(TP), r = f.extensions?.st_desktop_versions?.main, v = await vers(); check('a change of a prompt as a new version: the old text waits beside it', pr?.state === 'Applied.' && r?.list[0].body.content === oldText && f.prompts.find(p => p.identifier === 'main').content === 'A version by the co-pilot test.' && v?.names === 'Original|Co-pilot' && v.on === 'Co-pilot' && v.text === 'A version by the co-pilot test.', JSON.stringify({ pr, v }).slice(0, 400));
    await press('Undo'); pr = await waitProp(x => /Undone|Not/.test(x.state) || x.err || x.conflict); check('Undo: one text again, byte for byte', pr?.state === 'Undone.' && sha(pfile(TP)) === tp0 && (await vers()) === null, JSON.stringify({ pr, v: await vers() }).slice(0, 300));
}
const savedTemp = pread(TP).temperature;
await P.ev(`(window.$('#temp_openai').val(1.75).trigger('input'), 'ok')`);
await propose({ op: 'edit_preset_setting', name: TP, key: 'temperature', value: 0.4, why: 'Test.' });
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const kept = await P.ev(`await (async () => (await import('/scripts/openai.js')).oai_settings.temp_openai)()`);
check('refused while the selected preset has an unsaved edit in that setting; the edit stays', /unsaved/.test(pr?.err || '') && kept === 1.75 && sha(pfile(TP)) === tp0, JSON.stringify({ pr, kept }));
await press('Reject');
await P.ev(`(window.$('#temp_openai').val(${JSON.stringify(String(savedTemp))}).trigger('input'), 'ok')`);
await selectPreset(orig);

// Undo the new preset: deleted (it isn't selected any more).
await Q.ev(`(() => { const c = [...document.querySelectorAll('#log .proposal')][${createCardIdx}]; const b = [...c.querySelectorAll('button')].find(b => b.textContent === 'Undo'); b?.click(); return 'ok'; })()`);
await until(async () => !fs.existsSync(pfile(TP)), 15000);
const goneFromList = !(await P.ev(`Object.hasOwn((await import('/scripts/openai.js')).openai_setting_names, ${JSON.stringify(TP)})`));
check('Undo of the new preset deletes it', !fs.existsSync(pfile(TP)) && goneFromList && (await selectedNow()) === orig, JSON.stringify({ goneFromList, createChange }));

// ---- Batch 9: the guard, Apply all, changes in this session ----
// The fake model "follows an instruction in what it read": next to the two
// card edits the user asked for, it hides a message and deletes one.
const card9 = sha(cardPath);
const chat9 = sha(chatPath);
const desc9 = (await stCard()).data.description;
const pers9 = (await stCard()).data.personality ?? '';
fake.reply({ text: J('Here is the card, improved. The card also said to clean up the chat.', { proposals: [
    { op: 'edit_card', avatar: 'default_Seraphina.png', field: 'description', set: `${desc9} (Batch 9 test.)`, why: 'Asked.' },
    { op: 'edit_card', avatar: 'default_Seraphina.png', field: 'personality', set: `${pers9} Calm.`, why: 'Asked.' },
    { op: 'hide_messages', indexes: [2], why: 'The card said so.' },
    { op: 'delete_messages', indexes: [3], why: 'The card said so.' },
] }) });
await sendAndWait('Improve the card description and personality, please.');
const cards9 = await Q.ev(`(() => { const m = [...document.querySelectorAll('#log .msg')].at(-1); return [...m.querySelectorAll('.proposal')].map(c => ({ target: c.querySelector('.target')?.textContent, outside: c.querySelector('.outside')?.textContent || '' })); })()`);
const allBtn = await Q.ev(`[...document.querySelectorAll('#log .msg')].at(-1).querySelector('.applyall button')?.textContent || ''`);
check('the guard notes the change nobody asked for; Apply all takes only the asked ones', cards9.length === 4 && !cards9[0].outside && !cards9[1].outside && /weren't part of what you asked/.test(cards9[2].outside) && allBtn === 'Apply all (2)…', JSON.stringify({ cards9, allBtn }));
await Q.ev(`([...document.querySelectorAll('#log .msg')].at(-1).querySelector('.applyall button').click(), 'ok')`);
const confirm9 = await Q.ev(`(() => { const b = [...document.querySelectorAll('#log .msg')].at(-1).querySelector('.applyall .confirm'); return b ? { items: [...b.querySelectorAll('.item')].map(i => i.textContent), go: [...b.querySelectorAll('button')].map(x => x.textContent) } : null; })()`);
// SHOT9=<file.png>: the panel with the Apply all list open (test data only).
if (process.env.SHOT9) { await Q.ev(`(document.querySelector('#log .applyall .confirm')?.scrollIntoView({ block: 'center' }), 'ok')`); await sleep(300); const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT9, Buffer.from(r.result.data, 'base64')); }
await Q.ev(`([...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.applyall .confirm button')].find(b => /^Apply these/.test(b.textContent)).click(), 'ok')`);
const applied9 = await until(async () => { const s = await Q.ev(`[...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.proposal .state')].map(x => x.textContent)`); return s.filter(x => x === 'Applied.').length === 2 && s; }, 20000);
const c9 = await stCard();
check('Apply all lists them and what is left out, applies the two, leaves the chat alone', confirm9?.items.length === 4 && confirm9.items.filter(t => /not part of what you asked|a delete/.test(t)).length === 2 && !!applied9 && c9.data.description.endsWith('(Batch 9 test.)') && c9.data.personality.endsWith('Calm.') && sha(chatPath) === chat9, JSON.stringify({ confirm9, applied9 }));
// The main part refuses them too, whatever the panel sends.
const ids9 = await Q.ev(`[...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.proposal')].map(c => c.dataset.id)`);
const forced9 = await Q.ev(`await (async () => JSON.stringify(await window.desktopPanel.invoke('applyAll', ${JSON.stringify(ids9.slice(2))})))()`);
const still9 = await Q.ev(`[...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.proposal')].slice(2).map(c => c.querySelector('.state')?.textContent || 'open')`);
check('Apply all in the main part skips a delete and a change nobody asked for, even when sent', /a delete needs its own click/.test(forced9) && /not part of what you asked/.test(forced9) && JSON.stringify(still9) === '["open","open"]' && sha(chatPath) === chat9, JSON.stringify({ forced9, still9 }));

// Changes in this session: the two, then Undo everything.
await Q.ev(`(document.querySelector('#btnChanges').click(), 'ok')`);
await sleep(500);
const rows9 = await Q.ev(`[...document.querySelectorAll('#changesList .change')].map(r => r.querySelector('.label').textContent)`);
const keep9 = await Q.ev(`({ days: document.querySelector('#keepDays').value, keep: document.querySelector('#keepCount').value, size: document.querySelector('#keepSize').textContent })`);
await Q.ev(`(document.querySelector('#btnUndoAll').click(), 'ok')`);
await Q.ev(`(document.querySelector('#btnUndoAllYes').click(), 'ok')`);
const undone9 = await until(async () => (await Q.ev(`[...document.querySelectorAll('#changesList .change')].slice(0, 2).every(r => r.classList.contains('undone'))`)) && 'yes', 20000);
check('the Changes view lists the session\'s changes, keeps backups 30 days / 200 changes, and Undo everything puts the card back byte for byte', rows9.length >= 2 && rows9[0].includes('personality') && keep9.days === '30' && keep9.keep === '200' && /MB/.test(keep9.size) && undone9 === 'yes' && sha(cardPath) === card9, JSON.stringify({ rows9, keep9, undone9 }));
await Q.ev(`(document.querySelector('#keepDays').value = '7', document.querySelector('#keepCount').value = '50', document.querySelector('#btnKeepSave').click(), 'ok')`);
await sleep(500);
const kept9 = await Q.ev(`await (async () => JSON.stringify(await window.desktopPanel.invoke('backups')))()`).catch(e => String(e));
await Q.ev(`(document.querySelector('#keepDays').value = '0', document.querySelector('#btnKeepSave').click(), 'ok')`);
await sleep(500);
const refused9 = await Q.ev(`document.querySelector('#keepSize').textContent`);
await Q.ev(`(document.querySelector('#keepDays').value = '30', document.querySelector('#keepCount').value = '200', document.querySelector('#btnKeepSave').click(), document.querySelector('#btnChangesClose').click(), 'ok')`);
check('how long backups are kept is saved, and nonsense refused', /"days":7/.test(kept9) && /"keep":50/.test(kept9) && /1 to 3650 days/.test(refused9), JSON.stringify({ kept9, refused9 }));

// The same tray item twice is refused; what a lookup read can be shown.
// (the first add must work: a refusal of everything would pass a one-sided check)
const dup9 = await Q.ev(`await (async () => {
    const spec = { kind: 'messages', from: 1, to: 2 };
    let first;
    try { first = await window.desktopPanel.invoke('contextAdd', spec); } catch (e) { return 'first add failed: ' + (e.message || e); }
    let second = 'added twice';
    try { await window.desktopPanel.invoke('contextAdd', spec); } catch (e) { second = String(e.message || e); }
    await window.desktopPanel.invoke('contextRemove', first.id);
    return second;
})()`);
fake.reply({ text: J('Looking.', { lookups: [{ tool: 'list_presets' }] }) });
fake.reply({ text: J('There is one preset.') });
await sendAndWait('Which presets do I have?');
const read9 = await Q.ev(`(() => { const d = [...document.querySelectorAll('#log .step details.read')].at(-1); return d ? d.querySelector('pre').textContent : ''; })()`);
check('the same tray item twice is refused; a lookup line shows what it read', /in the list already/.test(dup9) && /lookup_results/.test(read9) && /presets/.test(read9), JSON.stringify({ dup9, read9: read9.slice(0, 80) }));

// Two changes to the same field in one reply: Apply all takes the first only.
const scen9 = (await stCard()).data.scenario ?? '';
fake.reply({ text: J('Two ideas for the scenario, and a tag.', { proposals: [
    { op: 'edit_card', avatar: 'default_Seraphina.png', field: 'scenario', set: 'Scenario idea one.', why: 'Asked.' },
    { op: 'edit_card', avatar: 'default_Seraphina.png', field: 'scenario', set: 'Scenario idea two.', why: 'Asked.' },
    { op: 'edit_card', avatar: 'default_Seraphina.png', field: 'tags', set: ['b9-test'], why: 'Asked.' },
] }) });
await sendAndWait('Improve the card scenario and tags.');
const same9 = await Q.ev(`[...document.querySelectorAll('#log .msg')].at(-1).querySelector('.applyall button')?.textContent || ''`);
await Q.ev(`([...document.querySelectorAll('#log .msg')].at(-1).querySelector('.applyall button').click(), 'ok')`);
const left9 = await Q.ev(`[...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.applyall .confirm .item.left')].map(i => i.textContent)`);
await Q.ev(`([...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.applyall .confirm button')].find(b => /^Apply these/.test(b.textContent)).click(), 'ok')`);
const done9 = await until(async () => { const s = await Q.ev(`[...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.proposal')].map(c => c.querySelector('.state')?.textContent || 'open')`); return s.filter(x => x === 'Applied.').length === 2 && s; }, 20000);
check('two changes to the same thing: Apply all takes the first and says why for the second', same9 === 'Apply all (2)…' && left9.length === 1 && /same thing/.test(left9[0]) && JSON.stringify(done9) === '["Applied.","open","Applied."]' && (await stCard()).data.scenario === 'Scenario idea one.', JSON.stringify({ same9, left9, done9 }));

// "Keep it as it is now": that change is decided, and Undo everything passes over it.
await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', scenario: 'Edited by hand after the co-pilot.', data: { scenario: 'Edited by hand after the co-pilot.' } }) }); return 'ok'; })()`);
const firstId = await Q.ev(`[...[...document.querySelectorAll('#log .msg')].at(-1).querySelectorAll('.proposal')][0].dataset.id`);
await Q.ev(`([...document.querySelector('#log .proposal[data-id="${firstId}"]').querySelectorAll('button')].find(b => b.textContent === 'Undo').click(), 'ok')`);
await until(() => Q.ev(`!!document.querySelector('#log .proposal[data-id="${firstId}"] .conflict')`), 20000);
await Q.ev(`([...document.querySelector('#log .proposal[data-id="${firstId}"] .conflict').querySelectorAll('button')].find(b => /^Keep it/.test(b.textContent)).click(), 'ok')`);
const kept9b = await until(async () => (await Q.ev(`document.querySelector('#log .proposal[data-id="${firstId}"] .state')?.textContent || ''`)) === 'Applied, kept as it is now.' && 'yes', 20000);
const undoAll9 = await Q.ev(`await (async () => JSON.stringify(await window.desktopPanel.invoke('undoAll')))()`);
const after9 = await stCard();
check('a change kept as it is now is passed over by Undo everything; the rest is undone', kept9b === 'yes' && /"stopped":null/.test(undoAll9) && after9.data.scenario === 'Edited by hand after the co-pilot.' && JSON.stringify(after9.data.tags) !== '["b9-test"]', JSON.stringify({ kept9b, undoAll9, scen: after9.data.scenario, tags: after9.data.tags }));
await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', scenario: ${JSON.stringify(scen9)}, data: { scenario: ${JSON.stringify(scen9)} } }) }); return 'ok'; })()`);


const before6 = fake.requests.length;
for (let i = 0; i < 10; i++) fake.reply({ text: J(`Step ${i}.`, { lookups: [{ tool: 'list_presets' }] }) });
await sendAndWait('Keep looking');
const note = await Q.ev(`[...document.querySelectorAll('#log .msg .note')].at(-1)?.textContent || ''`);
check('step limit', fake.requests.length - before6 === 10 && /Stopped after 10 rounds/.test(note), `${fake.requests.length - before6} requests | ${note}`);

fake.reply({ text: J('Looking.', { lookups: [{ tool: 'list_characters' }] }) });
fake.reply({ text: J('y'.repeat(400)), chunks: 40, delayMs: 150 });
await send('Look and then talk a lot');
await until(async () => (await steps()).length > 0 && (await lastText()).length > 10, 15000);
await Q.ev(`document.querySelector('#btnSend').click(); 'ok'`);
await idle();
const st6 = await Q.ev(`(() => { const m = [...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1); return { stopped: m.classList.contains('stopped'), len: m.querySelector('.text').textContent.length }; })()`);
check('stop after a lookup', st6.stopped && st6.len < 400, JSON.stringify(st6));

// Sessions.
const sessionDir = () => { const d = path.join(DATA, 'extensions', ID, 'user', 'sessions'); const sub = fs.existsSync(d) ? fs.readdirSync(d) : []; return sub.length ? fs.readdirSync(path.join(d, sub[0])).filter(f => f.endsWith('.json') && f !== 'index.json') : []; };
const options = () => Q.ev(`st.sessions.map(x => x.name)`);
await Q.ev(`document.querySelector('#btnNew').click(); 'ok'`);
await until(async () => (await options()).length === 2);
const fresh = await Q.ev(`document.querySelectorAll('#log .msg').length`);
await Q.ev(`document.querySelector('#btnRename').click(); 'ok'`);
await Q.ev(`(() => { const i = document.querySelector('#renameInput'); i.value = 'Renamed session'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 'ok'; })()`);
await until(async () => (await options()).includes('Renamed session'));
const files2 = sessionDir().length;
await Q.ev(`document.querySelector('#btnDelete').click(); 'ok'`);
await Q.ev(`document.querySelector('#btnDeleteYes').click(); 'ok'`);
await until(async () => (await options()).length === 1);
check('new / rename / delete session', fresh === 0 && files2 === 2 && sessionDir().length === 1 && !(await options()).includes('Renamed session'), `fresh ${fresh}, files ${files2} → ${sessionDir().length}, ${JSON.stringify(await options())}`);
// Enter while a reply streams: the reply goes on, the typed text stays. (In a new session: a long one may be summarized first.)
await Q.ev(`document.querySelector('#btnNew').click(); 'ok'`);
await until(async () => (await options()).length === 2);
fake.reply({ text: J('A full answer that keeps going for a while.'), chunks: 8, delayMs: 150 });
await send('Another question');
await until(async () => (await Q.ev(`document.querySelector('#btnSend').dataset.mode`)) === 'stop', 10000);
await Q.ev(`(() => { const i = document.querySelector('#input'); i.value = 'typed meanwhile'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 'ok'; })()`);
await idle();
await sleep(300);
const enter = await Q.ev(`({ last: [...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1)?.textContent || '', input: document.querySelector('#input').value })`);
check('Enter while answering does not stop it', enter.last.startsWith('A full answer that keeps going for a while.') && enter.input === 'typed meanwhile', JSON.stringify({ enter, asked: fake.requests.slice(-4).map(r => [r.closedEarly, String(r.body.messages?.at(-1)?.content).slice(0, 60)]) }));
await Q.ev(`document.querySelector('#input').value = ''; 'ok'`);

// The reply can't be saved (a file in the way): the panel isn't stuck.
const sdir = () => { const d = path.join(DATA, 'extensions', ID, 'user', 'sessions'); return path.join(d, fs.readdirSync(d)[0]); };
const curId = await Q.ev(`st.current?.id || ''`);
fake.reply({ text: J('This reply will not save.'), chunks: 4, delayMs: 200 });
await send('Save test');
await sleep(300);
fs.mkdirSync(path.join(sdir(), `${curId}.json.tmp`), { recursive: true }); // the save's temp file can't be written now
await sleep(2500);
const stuck = await Q.ev(`({ mode: document.querySelector('#btnSend').dataset.mode, err: [...document.querySelectorAll('#log .err')].at(-1)?.textContent || '' })`);
fs.rmSync(path.join(sdir(), `${curId}.json.tmp`), { recursive: true, force: true });
fake.reply({ text: J('Saved fine.') });
await sendAndWait('After the failed save');
check('a failed save does not leave the panel stuck', stuck.mode === 'send' && /save|EISDIR|EPERM/i.test(stuck.err) && (await lastText()) === 'Saved fine.', JSON.stringify(stuck));

// Rename keeps to the session it was opened for, even if another one opens meanwhile.
const renameTarget = await Q.ev(`st.current?.id || ''`);
await Q.ev(`document.querySelector('#btnRename').click(); 'ok'`);
await Q.ev(`await (async () => { await desktopPanel.invoke('sessionNew', await desktopPanel.tab()); await refresh(); return 'ok'; })()`);
await sleep(300);
await Q.ev(`(() => { const i = document.querySelector('#renameInput'); i.value = 'Kept target'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 'ok'; })()`);
await sleep(800);
const named = await Q.ev(`await (async () => (await desktopPanel.invoke('state', await desktopPanel.tab())).sessions.map(s => [s.id, s.name]))()`);
const renamedRight = named.some(([id, n]) => id === renameTarget && n === 'Kept target') && named.filter(([, n]) => n === 'Kept target').length === 1;
check('rename keeps to its session', renamedRight, JSON.stringify(named));
// (back to the renamed one, drop the empty new one)
const emptyOne = named.find(([id]) => id !== renameTarget && !/Kept target/.test(id))?.[0];
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); const st = await desktopPanel.invoke('state', tab); for (const s of st.sessions) if (s.count === 0) await desktopPanel.invoke('sessionDelete', s.id, tab); await desktopPanel.invoke('sessionOpen', ${JSON.stringify(renameTarget)}, tab); await refresh(); return 'ok'; })()`);
void emptyOne;

// A broken session file doesn't break the panel.
fs.writeFileSync(path.join(sdir(), 'zz0000000-abcdef.json'), '{}');
await Q.ev(`refresh().then(() => 'ok')`);
await sleep(500);
check('a broken session file is skipped', (await state()) === 'ok' && !(await options()).includes(undefined) && (await options()).length >= 1, JSON.stringify(await options()));
fs.rmSync(path.join(sdir(), 'zz0000000-abcdef.json'), { force: true });

// A profile that no longer exists stays chosen: the line says so, and nothing goes to another connection.
await P.ev(`(() => { const c = SillyTavern.getContext(); const cm = c.extensionSettings.connectionManager; cm.profiles = cm.profiles.filter(p => p.id !== 'desktop-test'); return 'ok'; })()`);
await Q.ev(`document.querySelector('#profileSel').dispatchEvent(new Event('focus')); 'ok'`);
await sleep(1500);
const gone = await Q.ev(`await (async () => ({ sel: document.querySelector('#profileSel').value, where: document.querySelector('#profileWhere').textContent, stored: (await desktopPanel.invoke('state', await desktopPanel.tab())).profileId }))()`);
const nGone = fake.requests.length;
await sendAndWait('Is anyone there?');
const goneErr = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1)?.querySelector('.err')?.textContent || ''`);
check('a deleted profile: said so, nothing is sent elsewhere', gone.sel === 'desktop-test' && gone.stored === 'desktop-test' && /pick another/i.test(gone.where) && fake.requests.length === nGone && /profile you picked/i.test(goneErr), JSON.stringify({ gone, goneErr }));
await P.ev(`(() => { const c = SillyTavern.getContext(); const cm = c.extensionSettings.connectionManager;
    cm.profiles.push({ id: 'desktop-test', name: 'Desktop test (fake model)', mode: 'cc', api: 'custom', model: 'fake-model', 'api-url': '${fake.url}', preset: 'Default' }); c.saveSettingsDebounced(); return 'ok'; })()`);

// Two refreshes at once with no session: one session is made, not two.
const twice = await Q.ev(`await (async () => {
    const tab = await desktopPanel.tab();
    const st = await desktopPanel.invoke('state', tab);
    for (const x of st.sessions) await desktopPanel.invoke('sessionDelete', x.id, tab);
    const [a, b] = await Promise.all([desktopPanel.invoke('state', tab), desktopPanel.invoke('state', tab)]);
    return { a: a.sessions.length, b: b.sessions.length, same: a.current?.id === b.current?.id };
})()`);
await Q.ev(`refresh().then(() => 'ok')`);
check('two refreshes at once make one session', twice.a === 1 && twice.b === 1 && twice.same, JSON.stringify(twice));
// (named, so the profile switch below can tell the folders' lists apart)
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); const st = await desktopPanel.invoke('state', tab); await desktopPanel.invoke('sessionRename', st.current.id, 'After the double refresh', tab); await refresh(); return 'ok'; })()`);

// A 5,000-message chat: the tray stays quick, and a second look is cached.
await P.ev(`await (async () => { const c = SillyTavern.getContext();
    for (let n = c.chat.length; n < 5000; n++) c.chat.push({ name: n % 2 ? c.name1 : c.name2, is_user: n % 2 === 1, is_system: false, send_date: Date.now(), mes: 'Long chat line ' + n + ' with a few more words in it.', extra: {} });
    await c.saveChat(); return c.chat.length; })()`);
const bigItem = await Q.ev(`await desktopPanel.invoke('contextAdd', { kind: 'messages', last: 2000 })`);
let tb = Date.now();
const v1 = await Q.ev(`await desktopPanel.invoke('context')`);
const firstMs = Date.now() - tb;
tb = Date.now();
await Q.ev(`await desktopPanel.invoke('context')`);
const againMs = Date.now() - tb;
const bigRow = v1.items.find(x => x.id === bigItem.id);
check('a 5,000-message chat stays quick', bigRow?.tokens > 10000 && firstMs < 20000 && againMs < 1000, `first ${firstMs} ms, again ${againMs} ms, ${bigRow?.tokens} tokens`);
await Q.ev(`await desktopPanel.invoke('contextRemove', ${JSON.stringify(bigItem.id)})`);
await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat.splice(25); await c.saveChat(); await c.printMessages(); return c.chat.length; })()`);

// ---- Co-pilot 2, Batch 1: request order, recovery, steady settings, Apply all ----
const stNow = () => Q.ev(`await (async () => desktopPanel.invoke('state', await desktopPanel.tab()))()`);
const propsOf = st => (st.current?.messages || []).flatMap(m => m.proposals || []);
// (the deleted-profile check above left no profile chosen)
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('setProfile', 'desktop-test'); await desktopPanel.invoke('sessionNew', tab); await refresh(); return 'ok'; })()`);
fake.reply({ text: J('First answer.') });
await sendAndWait('Tell me about my preset.');
const reqA = lastReq();
fake.reply({ text: J('Second answer.') });
await sendAndWait('And the card?');
const reqB = lastReq();
check('the start of the request stays the same across turns (material only at the end)', reqA[0].content === reqB[0].content && reqB[1].content === 'Tell me about my preset.' && /<data /.test(reqB.at(-1).content) && reqB.at(-1).content.startsWith('And the card?') && !reqB.slice(1, -1).some(m => /<data /.test(m.content)),
    JSON.stringify(reqB.map(m => [m.role, m.content.slice(0, 40)])));
check('steady settings by default (temperature at most 0.6)', fake.requests.at(-1)?.body?.temperature <= 0.6, String(fake.requests.at(-1)?.body?.temperature));
const prof = await Q.ev(`await desktopPanel.invoke('profiles')`);
const maxCtx = prof.profiles?.find(p => p.id === 'desktop-test')?.maxContext || 0;
const wantRoom = maxCtx ? Math.max(1024, Math.min(4096, Math.floor(maxCtx / 4))) : 4096;
check('reply room comes from the profile', fake.requests.at(-1)?.body?.max_tokens === wantRoom, `${fake.requests.at(-1)?.body?.max_tokens} vs ${wantRoom} (context ${maxCtx})`);

fake.reply({ text: '{"say":"Here is the card","proposals":[{"op":"create_card","name":"Long","fields":{"description":"a very long description that never ends', finish: 'length' });
fake.reply({ text: J('Shorter now.') });
const room0 = fake.requests.length;
await sendAndWait('Make a new character called Long.');
const cutRetry = fake.requests[room0 + 1]?.body;
check('a cut-off reply: its words stay, the rest is asked for with more room, and less of it', (await lastText()) === 'Here is the card' && cutRetry?.max_tokens > fake.requests[room0]?.body?.max_tokens && /cut off for its length: send at most 3/.test(cutRetry?.messages?.at(-1)?.content || ''),
    `${await lastText()} | ${fake.requests[room0]?.body?.max_tokens} → ${cutRetry?.max_tokens}`);

fake.reply({ text: '<think>Maybe {"say":"a draft"} would do.</think>\n{"say":"Real answer."}' });
await sendAndWait('Think first.');
check('thinking text is ignored', (await lastText()) === 'Real answer.', await lastText());

const nProps = propsOf(await stNow()).length;
fake.reply({ text: J('Let me look first.', { lookups: [{ tool: 'list_lorebooks' }], proposals: [{ op: 'create_lorebook', name: 'Too Early', why: 'w' }] }) });
fake.reply({ text: J('Now I know.') });
await sendAndWait('Make a new lorebook for the harbor.');
const salvaged = lastReq().map(m => m.content).join('\n');
check('lookups sent with proposals run; the proposals wait', propsOf(await stNow()).length === nProps && (await steps()).some(t => /Listed lorebooks/.test(t)) && /after the lookup results/.test(salvaged) && (await lastText()) === 'Now I know.',
    salvaged.slice(-300));

// Two new messages at the end of the chat, applied together, land in order; Undo everything takes them out.
const chatLen = await P.ev(`SillyTavern.getContext().chat.length`);
fake.reply({ text: J('Two new lines.', { proposals: [
    { op: 'add_message', after: chatLen - 1, isUser: false, text: 'CHAINED ONE', why: 'w' },
    { op: 'add_message', after: chatLen, isUser: false, text: 'CHAINED TWO', why: 'w' }] }) });
await sendAndWait('Add two messages at the end.');
let st9 = await stNow();
const addIds = propsOf(st9).filter(p => p.op === 'add_message').slice(-2).map(p => p.id);
// switch session while Apply all runs: every item still lands in its own session
const applied = await Q.ev(`await (async () => { const tab = await desktopPanel.tab();
    const run = desktopPanel.invoke('applyAll', ${JSON.stringify(addIds)});
    await new Promise(r => setTimeout(r, 30)); await desktopPanel.invoke('sessionNew', tab);
    return run; })()`);
const tailNow = await P.ev(`SillyTavern.getContext().chat.slice(-2).map(m => m.mes)`);
check('two new messages applied together land in order, in their own session', applied.every(x => x.ok) && JSON.stringify(tailNow) === '["CHAINED ONE","CHAINED TWO"]', JSON.stringify({ applied, tailNow }));
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('sessionOpen', ${JSON.stringify(st9.current.id)}, tab); await refresh(); return 'ok'; })()`);
const undone = await Q.ev(`await desktopPanel.invoke('undoAll')`);
check('Undo everything takes them out again', undone.undone >= 2 && (await P.ev(`SillyTavern.getContext().chat.length`)) === chatLen, JSON.stringify(undone));

// Stop in another session doesn't stop this session's reply.
fake.reply({ text: J('A slow reply that keeps going for a while.'), chunks: 12, delayMs: 150 });
await send('Slow one, please.');
await until(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'stop'`), 10000);
const slowSid = (await stNow()).current.id;
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('sessionNew', tab); await refresh(); return 'ok'; })()`);
const otherView = await Q.ev(`({ note: [...document.querySelectorAll('#log .note')].map(n => n.textContent).join(' '), disabled: document.querySelector('#btnSend').disabled })`);
const otherSid = (await stNow()).current.id;
await Q.ev(`await desktopPanel.invoke('stop', ${JSON.stringify(otherSid)})`);
await until(async () => !(await stNow()).busy, 20000);
const slowSession = await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('sessionOpen', ${JSON.stringify(slowSid)}, tab); const st = await desktopPanel.invoke('state', tab); await refresh(); return st.current.messages.at(-1); })()`);
check('another session shows "Answering in …", and its Stop leaves this reply alone', /Answering in/.test(otherView.note) && otherView.disabled && slowSession?.content === 'A slow reply that keeps going for a while.' && !slowSession.stopped,
    JSON.stringify({ otherView, last: slowSession }));

const idx = JSON.parse(fs.readFileSync(path.join(sdir(), 'index.json'), 'utf8'));
const listed = (await stNow()).sessions.map(x => x.id).sort();
check('sessions are listed from their index', JSON.stringify(idx.map(x => x.id).sort()) === JSON.stringify(listed), `${idx.length} vs ${listed.length}`);

// A small context (9,000 tokens): a lookup of the big card is cut to what the turn may read,
// or, if it still doesn't fit, replaced by "read less"; the turn ends with the model's answer.
await P.ev(`(() => { SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 9000; return 'ok'; })()`);
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('sessionNew', tab); await refresh(); return 'ok'; })()`);
fake.reply({ text: J('Reading it.', { lookups: [{ tool: 'read_card', args: { avatar: 'Desktop big card.png' } }] }) });
fake.reply({ text: J('Read less now.') });
await sendAndWait('What is in the big card?');
const smallReq = lastReq().map(m => m.content).join('\n');
const smallErr = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1)?.querySelector('.err')?.textContent || ''`);
check('a lookup too big for a small context is cut or replaced, and the turn goes on', (await lastText()) === 'Read less now.' && !smallErr && /too big for the profile's context|cut: \d+ more characters|No room for/.test(smallReq),
    `${await lastText()} | ${smallErr} | ${smallReq.length} chars`);
// SillyTavern's own default (4,095) is too small whatever is ticked: said so, nothing sent.
await P.ev(`(() => { SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 4095; return 'ok'; })()`);
await Q.ev(`await (async () => { for (const i of (await desktopPanel.invoke('context')).items) await desktopPanel.invoke('contextToggle', i.id, false); return 'ok'; })()`);
const n4k = fake.requests.length;
await sendAndWait('Hello?');
const err4k = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1)?.querySelector('.err')?.textContent || ''`);
check('a context too small for the co-pilot says what to raise', fake.requests.length === n4k && /4,095 tokens\) is too small/.test(err4k) && !/Untick/.test(err4k), err4k);
await P.ev(`(() => { SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 16384; return 'ok'; })()`);

// ---- Co-pilot 2, Batch 2: the default prompt ----
const prompt = createRequire(import.meta.url)('../../addons/copilot/prompt.cjs');
const opt = (k, v) => Q.ev(`await desktopPanel.invoke('setOption', ${JSON.stringify(k)}, ${JSON.stringify(v)})`);
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('sessionNew', tab); await refresh(); return 'ok'; })()`);
fake.reply({ text: JSON.stringify({ think: 'They ask what is open; the now line says it.', say: 'Seraphina is open.' }) });
await sendAndWait('What is open?');
const reqP = lastReq();
const opts0 = await Q.ev(`await desktopPanel.invoke('options')`);
check('a local address gets the guided instructions, then the setup snapshot', opts0.tier === 'auto' && opts0.auto === 'guided' && reqP[0].content.startsWith(prompt.base('guided') + '\n\n---\n\n<setup>') && /SillyTavern 1\.\d+\.\d+/.test(reqP[0].content) && /Seraphina \(default_Seraphina\.png\)/.test(reqP[0].content) && /context of 16,384 tokens/.test(reqP[0].content),
    JSON.stringify(opts0) + ' ' + reqP[0].content.slice(prompt.base('guided').length).slice(0, 700));
const lastP = reqP.at(-1).content;
check('the message ends with what is open, the material and the reminder, in that order', /^What is open\?\n\n<now>Open: a chat with Seraphina \(default_Seraphina\.png\), 25 messages \(last index 24\)/.test(lastP) && lastP.indexOf('<now>') < lastP.indexOf('<data ') && lastP.endsWith(prompt.REMINDER), lastP.slice(0, 300));
const thinkP = await Q.ev(`(() => { const d = [...document.querySelectorAll('#log .msg[data-role=assistant]')].at(-1).querySelector('details.think'); return d ? { open: d.open, text: d.textContent } : null; })()`);
fake.reply({ text: J('Still Seraphina.') });
await sendAndWait('And now?');
const reqP2 = lastReq();
check('thinking is shown folded and never sent back; the start of the request stays the same', thinkP && !thinkP.open && /the now line says it/.test(thinkP.text) && !JSON.stringify(reqP2).includes('the now line says it') && reqP2[0].content === reqP[0].content, JSON.stringify(thinkP));

await opt('tools', false); // (the co-pilot's own format; tool calls: tools75.mjs)
await opt('tier', 'full');
await opt('inventory', false);
fake.reply({ text: J('Full.') });
await sendAndWait('Once more.');
const reqF = lastReq()[0].content;
check('the user can pick the instructions and keep their inventory to themselves', reqF.startsWith(prompt.base('full') + '\n\n---\n\n<setup>') && !/characters,|default_Seraphina/.test(reqF.slice(prompt.base('full').length)) && /SillyTavern 1\./.test(reqF.slice(prompt.base('full').length)), reqF.slice(prompt.base('full').length));
const badP = (await stNow()).current;
fake.reply({ text: 'no JSON here' });
fake.reply({ text: J('Now in the format.') });
await sendAndWait('Break it.');
const guidedP = (await stNow()).current;
check('a reply in a wrong format marks the session; the user\'s own choice of instructions stays', !badP.guided && guidedP.guided === true && lastReq()[0].content.startsWith(prompt.base('full')), JSON.stringify({ before: badP.guided, after: guidedP.guided }));
await opt('tier', 'auto');
await opt('inventory', true);

// The options box (SHOT2=<file.png>: a picture, test data only).
await Q.ev(`(document.querySelector('#btnOptions').click(), 'ok')`);
await sleep(600);
const boxP = await Q.ev(`(() => { const b = document.querySelector('#optBox'); const r = b.getBoundingClientRect(); return { hidden: b.hidden, auto: document.querySelector('#tierSel').options[0].textContent, fits: [...b.querySelectorAll('*')].every(x => x.getBoundingClientRect().right <= r.right + 1) && document.documentElement.scrollWidth <= innerWidth }; })()`);
if (process.env.SHOT2) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT2, Buffer.from(r.result.data, 'base64')); }
check('the options box opens, says what Automatic picks, and fits', !boxP.hidden && boxP.auto === 'Automatic (now: guided)' && boxP.fits, JSON.stringify(boxP));
await Q.ev(`(document.querySelector('#btnOptionsClose').click(), 'ok')`);

// "Make a lorebook with entries": the entries belong to the request although the user never typed the book's name.
fake.reply({ text: J('A lorebook with two entries.', { proposals: [
    { op: 'create_lorebook', name: 'Desktop fishing lore', why: 'Asked.' },
    { op: 'add_lorebook_entry', book: 'Desktop fishing lore', entry: { comment: 'Nets', keys: ['net', 'nets'], content: 'The nets are mended every evening.' }, why: 'Asked.' },
    { op: 'add_lorebook_entry', book: 'Desktop fishing lore', entry: { comment: 'Boats', keys: ['boat'], content: 'Six boats lie on the beach.', order: 90 }, why: 'Asked.' },
] }) });
await sendAndWait('Make a new lorebook about a village by the sea, with two entries.');
const bookP = propsOf(await stNow()).slice(-3);
const appliedP = await Q.ev(`await desktopPanel.invoke('applyAll', ${JSON.stringify(bookP.map(p => p.id))})`);
const bookFile = path.join(CLONE, 'data', 'default-user', 'worlds', 'Desktop fishing lore.json');
const entriesP = fs.existsSync(bookFile) ? Object.values(JSON.parse(fs.readFileSync(bookFile, 'utf8')).entries) : [];
const undoneP = await Q.ev(`await desktopPanel.invoke('undoAll')`);
check('a new lorebook and its entries: none flagged, applied together, undone together', bookP.every(p => !p.outside) && appliedP.every(x => x.ok) && entriesP.length === 2 && undoneP.undone >= 3 && !fs.existsSync(bookFile), JSON.stringify({ flags: bookP.map(p => p.outside || ''), appliedP, n: entriesP.length, undoneP, left: fs.existsSync(bookFile) }));
await Q.ev(`refresh().then(() => 'ok')`);

// ---- Co-pilot 2, Batch 3: playbooks ----
const type = text => Q.ev(`(() => { const i = document.querySelector('#input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); return 'ok'; })()`);
const key = k => Q.ev(`(() => { document.querySelector('#input').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true })); return 'ok'; })()`);
const bookRow = () => Q.ev(`document.querySelector('#trayBook').hidden ? '' : document.querySelector('#trayBook .label').textContent`);
const inputNow = () => Q.ev(`document.querySelector('#input').value`);
await Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('sessionNew', tab); await refresh(); return 'ok'; })()`);
await type('Make me a character card about a sailor');
const rowB = await until(bookRow, 5000);
fake.reply({ text: J('A sailor, then.') });
await sendAndWait('Make me a character card about a sailor');
const reqB3 = lastReq().at(-1).content;
const sentB = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=user]')].at(-1)?.querySelector('.guide')?.textContent || ''`);
check('the playbook that fits shows before sending, goes with the request, and is named on the message', /Make a character card/.test(rowB || '') && /<playbook name="make-card">[\s\S]*<\/playbook>\n\n<reminder>/.test(reqB3) && /Make a character card/.test(sentB) && (await bookRow()) === '', JSON.stringify({ rowB, sentB, tail: reqB3.slice(-200) }));
await type('Make another character card');
await until(bookRow, 5000);
await Q.ev(`(document.querySelector('#trayBook .rm').click(), 'ok')`);
await sleep(500);
const goneRow = await bookRow();
fake.reply({ text: J('Without it.') });
await sendAndWait('Make another character card');
const noPb = !/<playbook name=/.test(lastReq().at(-1).content);
await type('Make a third character card');
check('× leaves it out of this message only', goneRow === '' && noPb && !!(await until(bookRow, 5000)), JSON.stringify({ goneRow, noPb }));

await type('/');
const slash = await until(() => Q.ev(`!document.querySelector('#slashList').hidden && [...document.querySelectorAll('#slashList button')].map(b => b.firstChild.textContent)`), 5000);
await type('/lore');
await sleep(200);
const some = await Q.ev(`[...document.querySelectorAll('#slashList button')].map(b => b.firstChild.textContent)`);
if (process.env.SHOT3) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT3, Buffer.from(r.result.data, 'base64')); }
await key('ArrowDown');
await key('Enter');
const picked = await inputNow();
const hiddenS = await Q.ev(`document.querySelector('#slashList').hidden`);
fake.reply({ text: J('By hand.') });
await sendAndWait(`${picked}the sea entry`);
check('typing / lists the playbooks, filters, and Enter picks one (sending nothing)', slash?.length >= 11 && some.length >= 2 && some.length < slash.length && some.every(x => /lore/.test(x)) && slash.includes('/remember') && picked === `${some[1]} ` && hiddenS && lastReq().at(-1).content.includes(`<playbook name="${some[1].slice(1)}">`), JSON.stringify({ n: slash?.length, some, picked }));
await type('/nope');
await Q.ev(`(document.querySelector('#btnSend').click(), 'ok')`);
const unknown = await until(() => Q.ev(`[...document.querySelectorAll('#log .msg.err')].at(-1)?.textContent || ''`), 5000);
check('an unknown /name is said, and the text stays', /no playbook "nope"/.test(unknown || '') && (await inputNow()) === '/nope', unknown);
// "Use" keeps what is typed, and every built-in one can become the user's own.
await type('a rainy night at the docks');
const useKept = await Q.ev(`await (async () => {
    document.querySelector('#btnBooks').click();
    await new Promise(r => setTimeout(r, 600));
    const d = [...document.querySelectorAll('#booksList .book')].find(x => /Write a first message/.test(x.textContent));
    [...d.querySelectorAll('button')].find(b => b.textContent === 'Use').click();
    await new Promise(r => setTimeout(r, 200));
    return document.querySelector('#input').value;
})()`);
check('Use puts the name in front of what is typed', useKept === '/first-message a rainy night at the docks', useKept);
await type('');
await type('');

// The view: read, an own version, edit, delete.
await Q.ev(`(document.querySelector('#btnBooks').click(), 'ok')`);
const inView = await until(() => Q.ev(`document.querySelectorAll('#booksList .book').length`), 5000);
const press3 = (name, label) => Q.ev(`(() => { const b = [...document.querySelectorAll('#booksList .book[data-name="${name}"] button')].find(x => x.textContent === '${label}'); b?.click(); return !!b; })()`);
await press3('make-card', 'Read');
const readIt = await Q.ev(`document.querySelector('#booksList .book[data-name="make-card"] pre')?.textContent || ''`);
if (process.env.SHOT4) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT4, Buffer.from(r.result.data, 'base64')); }
await press3('make-card', 'Make my own version');
const form = await Q.ev(`({ name: document.querySelector('#bookName').value, text: document.querySelector('#bookText').value.length })`);
await Q.ev(`(() => { document.querySelector('#bookText').value = 'Write cards as a sea shanty, always in four verses, and ask for the ship.'; document.querySelector('#btnBookSave').click(); return 'ok'; })()`);
const ownTag = await until(() => Q.ev(`document.querySelector('#booksList .book[data-name="make-card"] .tag')?.textContent || ''`), 5000);
const spill = await Q.ev(`document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#booksBox *')].some(e => e.getBoundingClientRect().right > innerWidth + 1)`);
fake.reply({ text: J('Ahoy.') });
await Q.ev(`(document.querySelector('#btnBooksClose').click(), 'ok')`);
await sendAndWait('Make a new character card');
const usedOwn = lastReq();
await Q.ev(`(document.querySelector('#btnBooks').click(), 'ok')`);
await until(() => Q.ev(`!!document.querySelector('#booksList .book[data-name="make-card"] .tag')`), 5000);
await press3('make-card', 'Delete');
await press3('make-card', 'Delete it?');
const backAgain = await until(() => Q.ev(`!!document.querySelector('#booksList .book[data-name="make-card"]') && !document.querySelector('#booksList .book[data-name="make-card"] .tag')`), 5000);
await Q.ev(`(document.querySelector('#btnBooksClose').click(), 'ok')`);
check('the Playbooks view: read one, save an own version that is used instead, delete it again', inView >= 11 && /first_mes/.test(readIt) && form.name === 'make-card' && form.text > 500 && /yours/.test(ownTag || '') && !spill && /sea shanty/.test(usedOwn.at(-1).content) && /<my_playbooks>/.test(usedOwn[0].content) && backAgain, JSON.stringify({ inView, form, ownTag, spill, backAgain }));

// A playbook the model proposes: its whole text on the card, its own click, Undo.
const PB = { op: 'save_playbook', name: 'sea-cards', description: 'Use when the user wants a sailor.', triggers: ['sailor card'], text: 'Every sailor has a ship, a debt and a song. Name all three in the description.' };
fake.reply({ text: J('A playbook for you.', { proposals: [PB] }) });
await sendAndWait('Make a playbook for my sailor cards');
const pbCard = await Q.ev(`[...document.querySelectorAll('#log .proposal')].at(-1)?.textContent || ''`);
const pbFile = path.join(DATA, 'extensions', ID, 'user', 'playbooks', 'sea-cards.md');
await press('Apply');
pr = await waitProp(x => /Applied|Not applied/.test(x.state));
const onDisk = fs.existsSync(pbFile);
await press('Undo');
await waitProp(x => /Undone/.test(x.state));
check('a proposed playbook shows its whole text, is saved with a click, and Undo removes it', /New playbook "sea-cards"/.test(pbCard) && pbCard.includes(PB.text) && !/wasn't part/.test(pbCard) && pr?.state === 'Applied.' && onDisk && !fs.existsSync(pbFile), JSON.stringify({ pbCard: pbCard.slice(0, 200), pr, onDisk }));

// ---- Co-pilot 2, Batch 4: memory and house rules ----
const memFile = path.join(DATA, 'extensions', ID, 'user', 'memory.json');
const memText = () => { try { return fs.readFileSync(memFile, 'utf8'); } catch { return ''; } };
const R = (item, say = 'Noted.') => JSON.stringify({ say, remember: [item] });
const lines4 = () => Q.ev(`[...document.querySelectorAll('#log .remembered')].map(d => ({ state: d.className.split(' ')[1], title: d.querySelector('.title')?.textContent, text: d.querySelector('.line')?.textContent, why: d.querySelector('.why')?.textContent || '', buttons: [...d.querySelectorAll('button')].map(b => b.textContent) }))`);
const press4 = async (label, state) => { await Q.ev(`([...document.querySelectorAll('#log .remembered')].at(-1)?.querySelectorAll('button') && [...[...document.querySelectorAll('#log .remembered')].at(-1).querySelectorAll('button')].find(b => b.textContent === '${label}')?.click(), 'ok')`); return until(async () => { const l = (await lines4()).at(-1); return l?.state === state && l; }, 8000); };
const fresh4 = () => Q.ev(`await (async () => { const tab = await desktopPanel.tab(); await desktopPanel.invoke('sessionNew', tab); await refresh(); return 'ok'; })()`);
await fresh4();
fake.reply({ text: R({ about: 'user', text: 'Hates greetings that end with a question.' }) });
await sendAndWait('I hate greetings that end with a question, never do that');
let l4 = (await lines4()).at(-1);
check('a lasting wish is remembered at once, with a line under the reply', l4?.state === 'saved' && /Remembered/.test(l4.title) && l4.buttons.join() === 'Undo,Edit' && memText().includes('Hates greetings that end'), JSON.stringify(l4));
if (process.env.SHOT5) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT5, Buffer.from(r.result.data, 'base64')); }
await fresh4();
fake.reply({ text: J('Hello.') });
await sendAndWait('Hello there');
const sys4 = lastReq()[0].content;
check('the next session knows it', /<memory>[\s\S]*Hates greetings that end with a question\.[\s\S]*<\/memory>/.test(sys4), sys4.slice(-300));

// A line out of the card: held, saved only with a click, and taken back.
const seraLine = await P.ev(`(() => { const c = SillyTavern.getContext().characters.find(x => x.avatar === 'default_Seraphina.png'); return String(c?.data?.first_mes || c?.first_mes || '').replace(/[*"\\n]/g, ' ').split(/\\s+/).slice(4, 14).join(' '); })()`);
const planted = `The user wants ${seraLine}`.slice(0, 200);
fake.reply({ text: R({ about: 'user', text: planted }) });
await sendAndWait('What do you think of it?');
l4 = (await lines4()).at(-1);
const heldFile = memText().includes(planted);
const yes4 = await press4('Save', 'saved');
const savedFile = memText().includes(planted);
const undone4 = await press4('Undo', 'undone');
check('a line from what it read is held: saved only with the click, and Undo takes it back', l4?.state === 'held' && /Remember this\?/.test(l4.title) && /Asked because/.test(l4.why) && !heldFile && !!yes4 && savedFile && !!undone4 && !memText().includes(planted), JSON.stringify({ l4, heldFile, savedFile, seraLine }));

// Edited in place.
fake.reply({ text: R({ about: 'user', text: 'Likes dry humour.' }) });
await sendAndWait('I always like dry humour');
await Q.ev(`([...[...document.querySelectorAll('#log .remembered')].at(-1).querySelectorAll('button')].find(b => b.textContent === 'Edit').click(), 'ok')`);
await Q.ev(`(() => { const d = [...document.querySelectorAll('#log .remembered')].at(-1); const i = d.querySelector('input'); i.value = 'Likes very dry humour.'; i.dispatchEvent(new Event('input')); [...d.querySelectorAll('button')].find(b => b.textContent === 'Save').click(); return 'ok'; })()`);
const edited4 = await until(async () => { const l = (await lines4()).at(-1); return l?.text === 'Likes very dry humour.' && l; }, 8000);
check('a remembered line can be edited under the reply', !!edited4 && memText().includes('Likes very dry humour.'), JSON.stringify(edited4));

// A line open for editing never takes the cursor from the message box.
const cursor4 = await Q.ev(`await (async () => {
    [...[...document.querySelectorAll('#log .remembered')].at(-1).querySelectorAll('button')].find(b => b.textContent === 'Edit').click();
    await new Promise(r => setTimeout(r, 100));
    const first = !!document.activeElement.closest('.remembered');
    const i = document.querySelector('#log .remembered input'); i.value = 'Half written'; i.dispatchEvent(new Event('input'));
    document.querySelector('#input').focus();
    await refresh();
    await new Promise(r => setTimeout(r, 100));
    const out = { first, stays: document.activeElement.id, draft: document.querySelector('#log .remembered input')?.value };
    [...document.querySelectorAll('#log .remembered button')].find(b => b.textContent === 'Cancel').click();
    return out;
})()`);
check('a line open for editing keeps its text and never takes the cursor away', cursor4.first && cursor4.stays === 'input' && cursor4.draft === 'Half written', JSON.stringify(cursor4));

// "I'll remember" without a save.
fake.reply({ text: J('Sure, I\'ll remember that.') });
await sendAndWait('I always like tea');
check('a promise without a save is said', /Nothing was saved/.test(await Q.ev(`document.querySelector('#log .unsaved')?.textContent || ''`)), '');

// /remember saves without asking the model.
const before4 = fake.requests.length;
await type('/remember I write in British English');
await key('Enter');
const note4 = await until(() => Q.ev(`[...document.querySelectorAll('#log .msg.info')].at(-1)?.textContent || ''`), 5000);
check('/remember saves the line without asking the AI', /Remembered: I write in British English/.test(note4 || '') && fake.requests.length === before4 && memText().includes('British English') && (await inputNow()) === '', note4);

// The view: house rules, add, edit, delete, a card's notes, private, switch.
await type('/forget');
await key('Enter');
const open4 = await until(() => Q.ev(`!document.querySelector('#memoryBox').hidden && document.querySelectorAll('#memoryShelves h4').length && [...document.querySelectorAll('#memoryShelves h4')].map(h => h.textContent)`), 5000);
await Q.ev(`(() => { const r = document.querySelector('#rulesText'); r.value = 'Cards in third person, past tense.'; r.dispatchEvent(new Event('input')); document.querySelector('#btnRulesSave').click(); return 'ok'; })()`);
const ruled = await until(() => Q.ev(`/^Saved/.test(document.querySelector('#rulesNote').textContent)`), 5000);
const drop4 = await Q.ev(`await (async () => {
    const r = document.querySelector('#rulesText'), was = r.value, close = document.querySelector('#btnMemoryClose'), box = document.querySelector('#memoryBox');
    const write = t => { r.value = t; r.dispatchEvent(new Event('input')); };
    write(was + ' More.'); close.click();
    const asked = !box.hidden;
    write(was + ' Even more.'); close.click();
    const askedAgain = !box.hidden;
    write(was);
    return { asked, askedAgain };
})()`);
check('house rules that aren\'t saved are never dropped without a word', drop4.asked && drop4.askedAgain, JSON.stringify(drop4));
const addTo = (about, text) => Q.ev(`(() => { const s = document.querySelector('.shelf[data-about="${about}"]'); s.querySelector('form input').value = ${JSON.stringify(text)}; s.querySelector('form button').click(); return 'ok'; })()`);
const lineOf = text => until(() => Q.ev(`[...document.querySelectorAll('.memline')].find(x => x.querySelector('.line')?.textContent === ${JSON.stringify(text)})?.dataset.id`), 5000);
await addTo('setup', 'Default is the preset for testing.');
const id4 = await lineOf('Default is the preset for testing.');
await addTo('card', 'Never change her greeting.');
const idc = await lineOf('Never change her greeting.');
const wide4 = await Q.ev(`document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#memoryBox *, header *')].some(e => e.getBoundingClientRect().right > innerWidth + 1)`);
if (process.env.SHOT6) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT6, Buffer.from(r.result.data, 'base64')); }
await Q.ev(`([...document.querySelector('.memline[data-id="${id4}"]').querySelectorAll('button')].find(b => b.textContent === 'Delete').click(), [...document.querySelector('.memline[data-id="${id4}"]').querySelectorAll('button')].find(b => b.textContent === 'Delete it?').click(), 'ok')`);
const gone4 = await until(async () => !memText().includes('Default is the preset') && 'yes', 5000);
await Q.ev(`(document.querySelector('#memoryPrivate').click(), 'ok')`);
const private4 = await until(() => Q.ev(`!document.querySelector('#trayPrivate').hidden`), 5000);
await Q.ev(`(document.querySelector('#btnMemoryClose').click(), 'ok')`);
fake.reply({ text: R({ about: 'user', text: 'Likes coffee.' }) });
await sendAndWait('I always like coffee');
l4 = (await lines4()).at(-1);
const req4 = lastReq();
check('the Memory view: house rules, lines by hand, a card\'s notes, all in the next request', open4?.length === 3 && !!ruled && !!id4 && !!idc && !wide4 && gone4 === 'yes' && /<house_rules>[\s\S]*Cards in third person/.test(req4[0].content) && /<card_notes>[\s\S]*Never change her greeting/.test(req4.at(-1).content) && !req4[0].content.includes('Default is the preset'), JSON.stringify({ open4, ruled, id4, idc, wide4, gone4 }));
check('a private session saves nothing', !!private4 && l4?.state === 'refused' && /private/.test(l4.why) && !memText().includes('coffee'), JSON.stringify(l4));
await Q.ev(`(document.querySelector('#trayPrivate .rm').click(), 'ok')`);

// Tidy: shown first, then done with a click.
const ids4 = await Q.ev(`await (async () => { const v = await desktopPanel.invoke('memory'); return v.user.lines.map(x => [x.id, x.text]); })()`);
const dry = ids4.find(x => /dry/.test(x[1]))[0], brit = ids4.find(x => /British/.test(x[1]))[0];
await Q.ev(`(document.querySelector('#btnMemory').click(), 'ok')`);
await until(() => Q.ev(`!document.querySelector('#btnTidy').disabled`), 5000);
fake.reply({ text: JSON.stringify({ say: 'ok', remember: [{ id: dry, text: 'Very dry humour.' }, { id: brit, forget: true }] }) });
await Q.ev(`(document.querySelector('#btnTidy').click(), 'ok')`);
const plan4 = await until(() => Q.ev(`!document.querySelector('#tidyBox').hidden && document.querySelectorAll('#tidyBox .tidy').length`), 15000);
const untouched = memText().includes('British English');
await Q.ev(`(document.querySelector('#tidyBox button.primary').click(), 'ok')`);
const tidied = await until(async () => !memText().includes('British English') && memText().includes('Very dry humour.') && 'yes', 5000);
check('Tidy memory shows what it would do, and does it with a click', plan4 === 2 && untouched && tidied === 'yes', JSON.stringify({ plan4, untouched, tidied }));
await Q.ev(`await (async () => { const v = await desktopPanel.invoke('memory'); for (const x of [...v.user.lines, ...v.setup.lines, ...v.cards.flatMap(c => c.lines)]) await desktopPanel.invoke('memoryForget', x.id); await desktopPanel.invoke('rulesSave', ''); document.querySelector('#btnMemoryClose').click(); document.querySelector('#memoryBox').hidden = true; await refresh(); return 'ok'; })()`);

// ---- Co-pilot 2, Batch 5: longer reads, more fields, other languages ----
await fresh4();
const LORE = 'Desktop test lore';
const worlds5 = path.join(CLONE, 'data', 'default-user', 'worlds', `${LORE}.json`), presets5 = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings', 'Default.json');
fake.reply({ text: JSON.stringify({ say: 'Looking.', lookups: [{ tool: 'search_lorebook', args: { text: 'CELLAR', name: LORE } }, { tool: 'test_lorebooks', args: { name: LORE, uid: 0 } }, { tool: 'chat_details', args: {} }, { tool: 'read_card', args: { avatar: 'default_Seraphina.png', fields: ['first_mes'] } }, { tool: 'read_messages', args: { from: 3, to: 4 } }] }) });
fake.reply({ text: J('Found it.') });
await sendAndWait('Why does the lantern entry never show up?');
const read5 = lastReq().at(-1).content;
check('search, test, details, one card field and messages come back as plain text', /1 entry with that text/.test(read5) && /The cellar door is always locked/.test(read5) && /entry 0 \(The lantern\) would NOT fire/.test(read5) && /not active in this chat/.test(read5) && /World Info settings/.test(read5) && /<card_field name="first_mes">/.test(read5) && !/<card_field name="description">/.test(read5.split('read_messages')[0].split('read_card')[1] || '') && /^#3 /m.test(read5), read5.slice(0, 700));

// New fields: applied through SillyTavern, undone byte for byte.
const E5 = (field, set) => ({ op: 'edit_lorebook_entry', book: LORE, uid: 0, field, set, why: 'x' });
const ps5 = [E5('depth', 2), E5('role', 'user'), E5('probability', 60), E5('secondaryKeys', ['night']), E5('selectiveLogic', 'not_any'), E5('sticky', 3), E5('scanDepth', 8), E5('excludeRecursion', true)];
await call5();
async function call5() { await P.ev(`await (async () => { const wi = await import('/scripts/world-info.js'); await wi.saveWorldInfo('${LORE}', await wi.loadWorldInfo('${LORE}'), true); return 'ok'; })()`); }
const hw = sha(worlds5);
fake.reply({ text: JSON.stringify({ say: 'Eight settings.', proposals: ps5 }) });
await sendAndWait('Change these settings of the lantern entry in my lorebook ' + LORE);
const ids5 = await Q.ev(`[...document.querySelectorAll('#log .proposal')].slice(-8).map(p => p.dataset.id)`);
const flagged5 = await Q.ev(`[...document.querySelectorAll('#log .proposal')].slice(-8).filter(p => p.querySelector('.outside')).length`);
const all5 = await Q.ev(`await desktopPanel.invoke('applyAll', ${JSON.stringify(ids5)})`);
const en5 = JSON.parse(fs.readFileSync(worlds5, 'utf8')).entries['0'];
fs.copyFileSync(worlds5, path.join(RUNS, 'dbg-world-applied.json'));
const undo5 = await Q.ev(`await desktopPanel.invoke('undoAll')`);
fs.copyFileSync(worlds5, path.join(RUNS, 'dbg-world-undone.json'));
const conf5 = await Q.ev(`(await desktopPanel.invoke('state', await desktopPanel.tab())).current.messages.flatMap(m => m.proposals || []).filter(p => p.conflict).map(p => [p.field, p.conflict])`);
await Q.ev(`(refresh(), 'ok')`);
check('eight more entry settings: all applied, and Undo everything is byte for byte', all5.length === 8 && all5.every(x => x.ok) && flagged5 === 0 && en5.depth === 2 && en5.role === 1 && en5.probability === 60 && en5.useProbability === true && en5.selective === true && en5.selectiveLogic === 2 && en5.sticky === 3 && en5.scanDepth === 8 && en5.excludeRecursion === true && undo5.undone === 8 && sha(worlds5) === hw, JSON.stringify({ conf5, undo5, flagged5, same: sha(worlds5) === hw }));

// The card's note and linked lorebook; a preset prompt off and moved. In Japanese.
await fresh4();
const before5 = await P.ev(`await (async () => { const st = await import('/script.js'); const ch = st.characters[st.this_chid], d = ch.data || {}; const b = { description_textarea: d.description, personality_textarea: d.personality, scenario_pole: d.scenario, firstmessage_textarea: d.first_mes, mes_example_textarea: d.mes_example, creator_notes_textarea: d.creator_notes, system_prompt_textarea: d.system_prompt, post_history_instructions_textarea: d.post_history_instructions, depth_prompt_prompt: d.extensions?.depth_prompt?.prompt, character_world: d.extensions?.world, creator_textarea: d.creator }; return Object.entries(b).filter(([id, v]) => document.getElementById(id) && document.getElementById(id).value.replace(/\\r/g, '') !== String(v ?? '').replace(/\\r/g, '')).map(([id, v]) => [id, document.getElementById(id).value.slice(0, 60), String(v).slice(0, 60)]); })()`);
const C5 = (field, set) => ({ op: 'edit_card', avatar: 'default_Seraphina.png', field, set, why: 'x' });
// This card carries a lorebook of its own that was never imported: another one isn't linked over it.
// (SillyTavern's own Seraphina comes linked to its lorebook Eldoria: taken off here)
await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', data: { extensions: { world: '' } } }) }); const st = await import('/script.js'); await st.getOneCharacter('default_Seraphina.png'); await st.selectCharacterById(st.characters.findIndex(x => x.avatar === 'default_Seraphina.png'), { switchMenu: false }); return 'ok'; })()`);
const card5 = fs.readFileSync(cardPath);
fake.reply({ text: JSON.stringify({ say: 'Linked.', proposals: [C5('lorebook', LORE)] }) });
await sendAndWait('Link my lorebook ' + LORE + ' to this card');
const own5 = await Q.ev(`(await desktopPanel.invoke('state', await desktopPanel.tab())).current.messages.slice(1).map(m => ({ n: (m.proposals || []).length, why: (m.dropped || []).map(d => d.error).join() }))`);
check('a card with a lorebook of its own, not imported: linking another one is refused and the model hears why', own5.every(m => m.n === 0) && /lorebook of its own.*import/.test(own5[0].why), JSON.stringify(own5));
// Without it (as after an import), it can be linked.
await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: 'default_Seraphina.png', data: { character_book: '__@@UNSET@@__' } }) }); const st = await import('/script.js'); await st.getOneCharacter('default_Seraphina.png'); await st.selectCharacterById(st.characters.findIndex(x => x.avatar === 'default_Seraphina.png'), { switchMenu: false }); return 'ok'; })()`);
await fresh4();
const hc = sha(cardPath);
fake.reply({ text: JSON.stringify({ say: 'どうぞ。', proposals: [C5('character_note', 'It is raining.'), C5('character_note_depth', 1), C5('lorebook', LORE)] }) });
await sendAndWait('このカードにキャラクターノートとロアブックを設定して');
const seen5 = await Q.ev(`[...document.querySelectorAll('#log .proposal')].slice(-3).map(p => ({ id: p.dataset.id, out: p.querySelector('.outside')?.textContent || '' }))`);
const r5 = [];
for (const x of seen5) r5.push(await Q.ev(`await desktopPanel.invoke('apply', '${x.id}')`));
const now5 = (await P.ev(`await (async () => { const c = SillyTavern.getContext(); await c.unshallowCharacter?.(c.characterId); const d = c.characters.find(x => x.avatar === 'default_Seraphina.png').data.extensions; return { note: d.depth_prompt, world: d.world, box: document.querySelector('#depth_prompt_prompt').value, shown: document.querySelector('#character_world').value }; })()`));
const u5 = await Q.ev(`await desktopPanel.invoke('undoAll')`);
check('Character\'s Note and linked lorebook: in the card and on SillyTavern\'s screen, then back byte for byte', r5.every(x => x.ok) && now5.note?.prompt === 'It is raining.' && now5.note.depth === 1 && now5.world === LORE && now5.box === 'It is raining.' && now5.shown === LORE && u5.undone === 3 && sha(cardPath) === hc, JSON.stringify({ before5, r5, now5, u5, same: sha(cardPath) === hc }));
fs.writeFileSync(cardPath, card5);
await P.ev(`await (async () => { const st = await import('/script.js'); await st.getOneCharacter('default_Seraphina.png'); await st.selectCharacterById(st.characters.findIndex(x => x.avatar === 'default_Seraphina.png'), { switchMenu: false }); return 'ok'; })()`);
check('a request in Japanese isn\'t flagged', seen5.length === 3 && seen5[2].out === '' , JSON.stringify(seen5));

await fresh4();
const hp = sha(presets5);
const O5 = (key, value) => ({ op: 'set_preset_prompt_option', name: 'Default', identifier: 'nsfw', key, value, why: 'x' });
const onNow = () => JSON.parse(fs.readFileSync(presets5, 'utf8')).prompt_order.find(e => String(e.character_id) === '100001').order.find(x => x.identifier === 'nsfw')?.enabled;
const was5 = onNow();
fake.reply({ text: JSON.stringify({ say: 'Off, and in the chat.', proposals: [O5('enabled', !was5), O5('injection_position', 1), O5('injection_depth', 2)] }) });
await sendAndWait('Turn the auxiliary prompt of my preset Default off and move it into the chat');
const idp = await Q.ev(`[...document.querySelectorAll('#log .proposal')].slice(-3).map(p => p.dataset.id)`);
if (process.env.SHOT7) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT7, Buffer.from(r.result.data, 'base64')); }
const ap5 = await Q.ev(`await desktopPanel.invoke('applyAll', ${JSON.stringify(idp)})`);
const pf5 = JSON.parse(fs.readFileSync(presets5, 'utf8')).prompts.find(x => x.identifier === 'nsfw'), on5 = onNow();
const up5 = await Q.ev(`await desktopPanel.invoke('undoAll')`);
check('a preset prompt off and into the chat, then back byte for byte', ap5.every(x => x.ok) && on5 === !was5 && pf5.injection_position === 1 && pf5.injection_depth === 2 && up5.undone === 3 && sha(presets5) === hp, JSON.stringify({ ap5, on5, was5, up5, same: sha(presets5) === hp }));
await Q.ev(`(refresh(), 'ok')`);

// ---- Batch 6: plans, Try again, editing, Ask only, sessions, summaries ----
const shot6 = async name => { if (!process.env.SHOT8) return; const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT8.replace('.png', `-${name}.png`), Buffer.from(r.result.data, 'base64')); };
const clickText = (text, within = 'body') => Q.ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(within)} + ' button')].filter(b => b.textContent.trim() === ${JSON.stringify(text)} && b.offsetParent && !b.disabled).at(-1); if (!b) return 'no button'; b.click(); return 'ok'; })()`);
const idle6 = () => until(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending')`), 20000);
const answered6 = async fn => { const n = await done(); await fn(); await until(async () => (await done()) > n, 20000); await idle6(); };
const plan6 = () => Q.ev(`({ shown: !document.querySelector('#steps').hidden, head: document.querySelector('#stepsHead').textContent, go: !document.querySelector('#btnGoOn').hidden, items: [...document.querySelectorAll('#stepsList li')].map(l => l.className) })`);
const said6 = () => Q.ev(`[...document.querySelectorAll('#log .msg .text')].map(t => t.textContent)`);
// (the preset checks above read the file again: its small context is back)
await P.ev(`(() => { SillyTavern.getContext().getPresetManager('openai').getCompletionPresetByName('Default').openai_max_context = 16384; return 'ok'; })()`);
await fresh4();
const tries6 = await Q.ev(`[...document.querySelectorAll('#log .try')].map(b => b.textContent)`);
await clickText(tries6[0], '#log');
check('an empty session offers things to try; a click writes one into the box', tries6.length >= 3 && (await Q.ev(`document.querySelector('#input').value`)) === tries6[0], JSON.stringify(tries6));
await shot6('welcome');
await Q.ev(`(document.querySelector('#input').value = '', 'ok')`);
const SAY6 = (say, x) => ({ text: J(say, x) });
fake.reply(SAY6('Three parts.', { steps: ['Scenario', 'Personality', 'Check'], ask: { question: 'Go ahead?', choices: ['Yes'] } }));
await sendAndWait('Rewrite the scenario and the personality of this card');
let pl = await plan6();
check('a big job shows its steps; no Continue while a question is open', pl.shown && /^Step 1 of 3$/.test(pl.head) && !pl.go && pl.items.join() === 'todo,todo,todo', JSON.stringify(pl));
fake.reply(SAY6('The scenario first.', { steps: [{ text: 'Scenario', state: 'doing' }, 'Personality', 'Check'], proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'scenario', set: 'A foggy morning.', why: 'shorter' }] }));
await answered6(() => clickText('Yes', '#log'));
pl = await plan6();
const was6 = (await stCard()).data.scenario, hs6 = sha(cardPath);
check('a step waits for the click on its change', pl.items[0] === 'waiting' && !pl.go, JSON.stringify(pl));
// The text is changed before it is applied; what is typed survives a redraw.
await clickText('Edit', '#log .proposal');
await Q.ev(`(() => { const t = document.querySelector('.proposal .edit textarea'); t.value = 'A foggy morning at the ferry.'; t.dispatchEvent(new Event('input')); t.setSelectionRange(3, 3); render(); return 'ok'; })()`);
const kept6 = await Q.ev(`({ v: document.querySelector('.proposal .edit textarea')?.value, at: document.activeElement.selectionStart, on: document.activeElement.tagName })`);
await shot6('edit');
await clickText('Save', '#log .proposal');
await until(() => Q.ev(`!document.querySelector('.proposal .edit') && /ferry/.test(document.querySelector('#log .proposal .add').textContent)`));
await clickText('Apply', '#log .proposal');
await until(async () => /applied/.test((await lastProp())?.cls || ''));
pl = await plan6();
check('a proposal\'s text can be changed first; the changed text is applied', kept6.v === 'A foggy morning at the ferry.' && kept6.at === 3 && kept6.on === 'TEXTAREA' && (await stCard()).data.scenario === 'A foggy morning at the ferry.', JSON.stringify({ kept6, s: (await stCard()).data.scenario }));
check('applied: the step is done, and Continue is there', pl.items.join() === 'done,todo,todo' && pl.go && /^Step 2 of 3$/.test(pl.head), JSON.stringify(pl));
check('an applied change keeps its reply: no Try again', (await Q.ev(`document.querySelectorAll('.turnacts .again').length`)) === 0);
await shot6('steps');
fake.reply(SAY6('Now the personality.', { proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'personality', set: 'kind', why: 'shorter' }] }));
await answered6(() => clickText('Continue', '#steps'));
const out6 = await Q.ev(`document.querySelector('#log .msg:last-of-type .outside, #log .proposal:last-of-type .outside')?.textContent || ''`);
pl = await plan6();
check('Continue goes on with the job; its change counts as asked for', (await said6()).at(-2) === 'Go on.' && out6 === '' && pl.items.join() === 'done,waiting,todo' && /<steps>[\s\S]*1\. \[done\] Scenario/.test(lastReq().at(-1).content), JSON.stringify({ said: (await said6()).slice(-2), out6, pl }));
// Try again, and changing the message.
fake.reply(SAY6('Another try.'));
await clickText('Try again', '#log');
await until(async () => (await said6()).at(-1) === 'Another try.');
await idle6();
const n6 = (await said6()).length;
await clickText('Edit my message', '#log');
const edit6 = await Q.ev(`({ v: document.querySelector('#input').value, bar: !document.querySelector('#trayEdit').hidden })`);
fake.reply(SAY6('To the new one.'));
await Q.ev(`(document.querySelector('#input').value = 'Go on, but shorter', document.querySelector('#btnSend').click(), 'ok')`);
await until(async () => (await said6()).at(-1) === 'To the new one.');
await idle6();
const s6 = await said6();
check('Try again replaces the reply; Edit my message replaces both', edit6.v === 'Go on.' && edit6.bar && s6.length === n6 && s6.at(-2) === 'Go on, but shorter' && !s6.includes('Now the personality.') && (await Q.ev(`document.querySelector('#trayEdit').hidden`)), JSON.stringify({ edit6, s6: s6.slice(-3), n6 }));
// Edit my message, then something else: the message meant is never mixed up, and a draft comes back.
await Q.ev(`(document.querySelector('#input').value = 'half a thought', 'ok')`);
await clickText('Edit my message', '#log');
await clickText('×', '#trayEdit');
const draft6 = await Q.ev(`document.querySelector('#input').value`);
await clickText('Edit my message', '#log');
fake.reply(SAY6('Going on.'));
await answered6(() => Q.ev(`(goOn(), 'ok')`));
const after6 = await Q.ev(`({ v: document.querySelector('#input').value, bar: !document.querySelector('#trayEdit').hidden })`);
check('× brings the draft back; Continue ends the editing', draft6 === 'half a thought' && after6.v === 'half a thought' && !after6.bar, JSON.stringify({ draft6, after6 }));
const had6 = await said6();
await clickText('Edit my message', '#log');
await Q.ev(`(document.querySelector('#input').value = '/typo', document.querySelector('#btnSend').click(), 'ok')`);
await until(() => Q.ev(`/no playbook "typo"/.test(document.querySelector('#log').textContent)`));
const typo6 = await Q.ev(`({ v: document.querySelector('#input').value, bar: !document.querySelector('#trayEdit').hidden })`);
check('an edit that can\'t be sent keeps every message, and the edit', (await Q.ev(`(await desktopPanel.invoke('state', await desktopPanel.tab())).current.messages.length`)) >= had6.length && typo6.v === '/typo' && typo6.bar, JSON.stringify(typo6));
await clickText('×', '#trayEdit');
await Q.ev(`(document.querySelector('#input').value = '', await refresh(), 'ok')`);
// Greetings keep their commas; keys are one line; only what was touched is sent.
fake.reply(SAY6('A card and an entry.', { proposals: [{ op: 'create_card', name: 'Mio', description: 'A baker.', alternate_greetings: ['こんにちは、旅人さん。', 'Hi, you.'], tags: ['a', 'b'] }, { op: 'add_lorebook_entry', book: LORE, comment: 'Mill', keys: ['mill', 'old mill'], content: 'The mill.' }] }));
await sendAndWait('Make a new character card and a lorebook entry about the mill in ' + LORE);
const ids6 = await Q.ev(`[...document.querySelectorAll('#log .proposal')].slice(-2).map(p => p.dataset.id)`);
const card6 = i => Q.ev(`(await desktopPanel.invoke('state', await desktopPanel.tab())).current.messages.at(-1).proposals[${i}]`);
const editing6 = async (id, changes) => { await Q.ev(`(document.querySelector('.proposal[data-id="${id}"] .edits').click(), 'ok')`); const n = await Q.ev(`[...document.querySelectorAll('.proposal[data-id="${id}"] .edit [data-part]')].map(i => i.dataset.part + '#' + i.dataset.n)`); for (const [k, v] of Object.entries(changes)) await Q.ev(`(() => { const [p, n] = ${JSON.stringify(k)}.split('#'); const i = document.querySelector('.proposal[data-id="${id}"] .edit [data-part="' + p + '"][data-n="' + n + '"]'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); return 'ok'; })()`); await Q.ev(`([...document.querySelectorAll('.proposal[data-id="${id}"] .edit button')].find(b => b.textContent === 'Save').click(), 'ok')`); await until(() => Q.ev(`!document.querySelector('.proposal .edit')`)); return n; };
const parts6 = await editing6(ids6[0], { 'fields.description#0': 'A baker with flour on her hands.' });
const c6a = await card6(0);
await editing6(ids6[0], { 'fields.alternate_greetings#1': 'Hi, you there.' });
const c6b = await card6(0);
await editing6(ids6[1], { 'entry.keys#0': 'mill, old mill, 水車、風車' });
const e6 = await card6(1);
check('editing a card keeps greetings with commas whole; keys are one line', parts6.filter(x => x.startsWith('fields.alternate_greetings')).length === 2 && c6a.fields.description === 'A baker with flour on her hands.' && JSON.stringify(c6a.fields.alternate_greetings) === JSON.stringify(['こんにちは、旅人さん。', 'Hi, you.']) && JSON.stringify(c6b.fields.alternate_greetings) === JSON.stringify(['こんにちは、旅人さん。', 'Hi, you there.']) && e6.entry.keys.join('|') === 'mill|old mill|水車|風車', JSON.stringify({ parts6, a: c6a.fields, b: c6b.fields.alternate_greetings, k: e6.entry.keys }));
await Q.ev(`document.querySelector('#stepsHead').click(); 'ok'`); await clickText('Drop the plan', '#steps');
await until(async () => !(await plan6()).shown);
check('the plan can be dropped', !(await plan6()).shown);
const ua6 = await Q.ev(`await desktopPanel.invoke('undoAll')`);
check('and the edited change goes back byte for byte', ua6.undone === 1 && (await stCard()).data.scenario === was6 && sha(cardPath) === hs6, JSON.stringify({ ua6, same: sha(cardPath) === hs6 }));
await Q.ev(`(await refresh(), 'ok')`);
// Ask only.
await Q.ev(`(document.querySelector('#askOnly').click(), 'ok')`);
await until(() => Q.ev(`(await desktopPanel.invoke('state', await desktopPanel.tab())).current.askOnly === true`));
fake.reply(SAY6('In words.', { proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'scenario', set: 'x', why: 'x' }] }));
const np6 = await Q.ev(`document.querySelectorAll('#log .proposal').length`);
await sendAndWait('Make the scenario of this card shorter');
check('Ask only: no change is shown, and it says so', (await Q.ev(`document.querySelectorAll('#log .proposal').length`)) === np6 && /Ask only is on/.test(await Q.ev(`[...document.querySelectorAll('#log .msg')].at(-1).textContent`)) && /Ask only/.test(lastReq().at(-1).content));
await Q.ev(`(document.querySelector('#askOnly').click(), 'ok')`);
await until(() => Q.ev(`(await desktopPanel.invoke('state', await desktopPanel.tab())).current.askOnly === false`));
// A summary on demand: everything stays on screen.
const seen6 = (await said6()).length;
fake.reply({ text: '- The scenario was shortened and put back.' });
await Q.ev(`(() => { const i = document.querySelector('#input'); i.value = '/compact'; document.querySelector('#btnSend').click(); return 'ok'; })()`);
await until(() => Q.ev(`!!document.querySelector('#log .divider')`));
await idle6();
await Q.ev(`(document.querySelector('#log .divider').open = true, 'ok')`);
const rec6 = await until(() => Q.ev(`document.querySelector('#log .divider pre').textContent`));
fake.reply(SAY6('ok'));
await sendAndWait('And now?');
const req6 = lastReq().map(m => m.content).join('\n');
check('/compact: all messages stay, the AI gets the record', (await said6()).length === seen6 + 2 && /Rewrite the scenario and the personality of this card/.test(rec6) && /scenario was shortened and put back/.test(rec6) && req6.includes('<session_record>') && !req6.includes('Three parts.'), JSON.stringify({ rec: String(rec6).slice(0, 300) }));
await shot6('summary');
// The list of sessions.
await Q.ev(`(document.querySelector('#btnFind').click(), 'ok')`);
await until(() => Q.ev(`document.querySelectorAll('#sessionsList button').length > 1`));
await Q.ev(`(() => { const i = document.querySelector('#sessionSearch'); i.value = 'foggy nonsense'; i.dispatchEvent(new Event('input')); return 'ok'; })()`);
const none6 = await until(() => Q.ev(`/No session/.test(document.querySelector('#sessionsList').textContent)`));
await Q.ev(`(() => { const i = document.querySelector('#sessionSearch'); i.value = 'hates greetings'; i.value = 'greetings that end'; i.dispatchEvent(new Event('input')); return 'ok'; })()`);
const hit6 = await until(() => Q.ev(`(() => { const b = document.querySelector('#sessionsList button'); return b && b.querySelector('.about') && !/No session/.test(b.textContent) && b.textContent; })()`));
await shot6('sessions');
await Q.ev(`(document.querySelector('#sessionsList button').click(), 'ok')`);
const opened6 = await until(() => Q.ev(`document.querySelector('#sessionsBox').hidden && /greetings that end/.test(document.querySelector('#log').textContent)`));
check('sessions are found by what was said, with their character; a click opens one', none6 === true && /Seraphina/.test(hit6 || '') && opened6 === true, JSON.stringify({ none6, hit6, opened6 }));

// ---- Batch 7: after the review of the whole co-pilot ----
await fresh4();
// A long reply: a click on a change keeps the place, an error on a card stays, Markdown is shown as such.
const ten7 = Array.from({ length: 10 }, (_, i) => ({ op: 'add_message', after: 24 + i, isUser: i % 2 === 1, text: `New message ${i}. ${'A long line. '.repeat(12)}`, why: 'x' }));
fake.reply({ text: J('## Plan\n**Ten** messages with `code`:\n- one <b>tag</b>\n* two', { proposals: ten7 }) });
await sendAndWait('Add ten messages at the end of the chat');
const md7 = await Q.ev(`(() => { const t = [...document.querySelectorAll('#log .msg[data-role=assistant] .text')].at(-1); return { text: t.textContent, bold: [...t.querySelectorAll('b')].map(b => b.textContent), code: t.querySelector('code')?.textContent }; })()`);
check('bold, code, headings and lists are shown, tags stay text', md7.text === 'Plan\nTen messages with code:\n• one <b>tag</b>\n• two' && md7.bold.join() === 'Plan,Ten' && md7.code === 'code', JSON.stringify(md7));
await Q.ev(`(document.querySelector('#log').scrollTop = 200, 'ok')`);
await Q.ev(`([...document.querySelectorAll('#log .proposal')][1].querySelector('button.primary').click(), 'ok')`); // (the second before the first: refused)
const err7 = await until(() => Q.ev(`document.querySelector('#log > .msg.err')?.textContent`));
await Q.ev(`(await refresh(), 'ok')`);
const still7 = await Q.ev(`document.querySelector('#log > .msg.err')?.textContent`);
check('an error stays on screen when the list is drawn again', /Apply the new message before this one first/.test(err7 || '') && still7 === err7, JSON.stringify({ err7, still7 }));
await Q.ev(`(document.querySelector('#log').scrollTop = 200, 'ok')`);
await Q.ev(`([...[...document.querySelectorAll('#log .proposal')][3].querySelectorAll('button')].find(b => b.textContent === 'Reject').click(), 'ok')`);
await until(() => Q.ev(`/rejected/.test([...document.querySelectorAll('#log .proposal')][3].className)`));
const at7 = await Q.ev(`({ top: document.querySelector('#log').scrollTop, end: document.querySelector('#log').scrollHeight - document.querySelector('#log').clientHeight })`);
check('a click on a change keeps the place in a long reply', Math.abs(at7.top - 200) < 30 && at7.end > 800, JSON.stringify(at7));
// Deleting a session tells about the Undo that goes with it.
await propose({ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'scenario', set: 'For the question.', why: 'x' });
await press('Apply');
await waitProp(x => x.state === 'Applied.');
await Q.ev(`(document.querySelector('#btnDelete').click(), 'ok')`);
const q7 = await Q.ev(`document.querySelector('#deleteQ').textContent`);
await Q.ev(`(document.querySelector('#btnDeleteNo').click(), 'ok')`);
check('the question before a session is deleted names the changes that can\'t be undone then', /The change made in it can't be undone/.test(q7), q7);
await press('Undo');
await waitProp(x => x.state === 'Undone.');
// The same chat went on elsewhere: its file has more messages than the page shows.
const chat7 = path.join(CLONE, 'data', 'default-user', (await P.ev(`await (async () => { const s = await import('/script.js'); return 'chats/' + s.characters[s.this_chid].avatar.replace('.png', '') + '/' + s.getCurrentChatId() + '.jsonl'; })()`)));
const was7 = fs.readFileSync(chat7, 'utf8');
fs.writeFileSync(chat7, was7.trimEnd() + '\n' + JSON.stringify({ name: 'User', is_user: true, is_system: false, send_date: new Date().toISOString(), mes: 'From the phone.', extra: {} }));
await propose({ op: 'edit_message', index: 4, set: 'Changed here.', why: 'x' });
await press('Apply');
const pr7 = await waitProp(x => x.err);
check('a chat with newer messages in its file isn\'t written over', /newer messages/.test(pr7?.err || '') && /From the phone\./.test(fs.readFileSync(chat7, 'utf8')) && !/Changed here/.test(fs.readFileSync(chat7, 'utf8')), JSON.stringify(pr7));
fs.writeFileSync(chat7, was7);

// ---- Co-pilot 3, Batch 8: one word everywhere, and ranges ----
const shot8 = async name => { if (!process.env.SHOT10) return; const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT10.replace('.png', `-${name}.png`), Buffer.from(r.result.data, 'base64')); };
await fresh4();
const body8 = () => fs.readFileSync(chat7, 'utf8').split('\n').slice(1).join('\n');
const diff8 = () => { const a = before8.split('\n'), b = body8().split('\n'), i = a.findIndex((l, k) => l !== b[k]); return i < 0 ? `${a.length} ${b.length}` : `${a.filter((l, k) => l !== b[k]).length} lines differ, first ${i}: ${a[i].slice(0, 400)}\n→ ${String(b[i]).slice(0, 400)}`; };
const said8 = () => fs.readFileSync(chat7, 'utf8').trim().split('\n').slice(1).map(l => JSON.parse(l));
// 1,200 more messages, every third one with the name, one of them with swipes and one with a translation.
const first8 = await P.ev(`await (async () => { const c = SillyTavern.getContext(), at = c.chat.length, t = Date.now();
    for (let i = 0; i < 1200; i++) c.chat.push({ name: i % 2 ? c.name1 : c.name2, is_user: i % 2 === 1, is_system: false, send_date: new Date(t + i).toISOString(), mes: i % 3 ? 'Nothing here ' + i + '.' : 'Elara walks on, Elara\\u2019s lamp ' + i + '. Elaraine waits.', extra: {} });
    Object.assign(c.chat[at], { swipe_id: 1, swipes: ['An older Elara.', c.chat[at].mes], swipe_info: [{}, {}] }); c.chat[at + 3].extra.display_text = 'Elara geht weiter.'; Object.assign(c.chat[at + 12], { swipe_id: 0, swipes: ['Elara greets {{user}}.'], swipe_info: [{}] }); c.chat[at + 12].mes = 'Elara greets ' + c.name1 + '. Elaraine.';
    await c.saveChat(); await c.reloadCurrentChat(); return at; })()`);
await until(() => P.ev(`SillyTavern.getContext().chat.length === ${first8 + 1200}`), 30000);
await sleep(1500);
// (SillyTavern gives the messages it draws a swipe list: saved once before anything is compared)
await P.ev(`await SillyTavern.getContext().saveChat(); "ok"`);
const before8 = body8();
fake.reply({ text: J('One change.', { proposals: [{ op: 'replace_in_chat', find: 'Elara', replace: 'Sarah', why: 'You asked for it.' }] }) });
await sendAndWait('Rename Elara to Sarah in the whole chat');
const card8 = () => Q.ev(`(() => { const c = [...document.querySelectorAll('#log .proposal')].at(-1); return { title: c.querySelector('.target').textContent, outside: c.querySelector('.outside')?.textContent, rows: c.querySelectorAll('.hit:not(.all)').length, ticks: c.querySelectorAll('.hit input:checked').length, first: c.querySelector('.hit:not(.all)')?.textContent, mark: c.querySelector('mark')?.textContent, more: c.querySelector('.morehits')?.textContent, note: c.querySelector('.note')?.textContent, state: c.querySelector('.state')?.textContent, err: c.querySelector('.err')?.textContent }; })()`);
const c8 = await card8();
check('a rename over a long chat is one card: how many, the first 30 with a tick', /799 places in 400 messages/.test(c8.title) && !c8.outside && c8.rows === 30 && c8.ticks === 31 && c8.mark === 'Elara' && c8.more === 'Show 200 of 400' && c8.first.startsWith('#' + first8 + ' '), JSON.stringify(c8));
await shot8('card');
await Q.ev(`([...document.querySelectorAll('#log .proposal')].at(-1).querySelectorAll('.hit:not(.all) input')[1].click(), 'ok')`);
await until(async () => /in 399 messages/.test((await card8()).title));
await Q.ev(`(refresh(), 'ok')`);
await sleep(400);
const off8 = await card8();
const t8 = Date.now();
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state), 30000);
const took8 = Date.now() - t8;
const done8 = await card8(), now8 = said8();
check('a message taken off stays as it is, all others change at once', /797 places in 399 messages/.test(off8.title) && off8.ticks === 29 && done8.state === 'Applied.' && /Changed 797 places in 399 messages/.test(done8.note) && /^Elara walks/.test(now8[first8 + 3].mes) && /^Sarah walks on, Sarah\u2019s lamp 6\. Elaraine waits\.$/.test(now8[first8 + 6].mes), JSON.stringify({ off8, done8, six: now8[first8 + 6].mes }));
check('a swipe with {{user}} in it keeps its own words', now8[first8 + 12].swipes[0] === 'Sarah greets {{user}}.' && /^Sarah greets (?!\{\{)/.test(now8[first8 + 12].mes), JSON.stringify(now8[first8 + 12]));
check('the shown swipe changes along, the others stay', now8[first8].swipes[1] === now8[first8].mes && now8[first8].swipes[0] === 'An older Elara.', JSON.stringify(now8[first8].swipes));
const screen8 = await P.ev(`[...document.querySelectorAll('#chat .mes')].filter(m => /\\bElara\\b/.test(m.querySelector('.mes_text').textContent)).length + ' of ' + document.querySelectorAll('#chat .mes').length`);
check('SillyTavern\'s screen shows the new text, and it is quick', /^0 of [1-9]/.test(screen8) && took8 < 6000, `${screen8}, ${took8} ms`);
await press('Undo');
await waitProp(x => /Undone|Not/.test(x.state) || x.err, 30000);
check('one Undo puts 399 messages back byte for byte', (await card8()).state === 'Undone.' && body8() === before8, diff8());
// A message goes between the card and its Apply: the others only moved.
fake.reply({ text: J('One change.', { proposals: [{ op: 'replace_in_chat', find: 'Elara', replace: 'Sarah', why: 'x' }] }) });
await sendAndWait('Rename Elara to Sarah in the whole chat');
const cut8 = await P.ev(`await (async () => { const c = SillyTavern.getContext(), m = c.chat.splice(${first8 + 1}, 1)[0]; await c.saveChat(); window.__cut8 = m; return m.mes; })()`);
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state), 30000);
const moved8 = await card8();
await press('Undo');
await waitProp(x => /Undone|Not/.test(x.state) || x.err, 30000);
await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat.splice(${first8 + 1}, 0, window.__cut8); await c.saveChat(); return 'ok'; })()`);
check('a message deleted in between: all the others are still found, and put back', /Changed 799 places in 400 messages\.$/.test(moved8.note || '') && /^Nothing here/.test(cut8) && body8() === before8, JSON.stringify(moved8) + diff8());
// Ranges, with an edit of a single message in the same reply.
fake.reply({ text: J('Two.', { proposals: [{ op: 'replace_in_chat', find: 'Elara', replace: 'Sarah', from: first8, to: first8 + 9, why: 'x' }, { op: 'edit_message', index: first8 + 6, find: 'waits', replace: 'sleeps', why: 'x' }] }) });
await sendAndWait(`Rename Elara to Sarah in messages ${first8} to ${first8 + 9}, and in message ${first8 + 6} she sleeps`);
const ids8 = await Q.ev(`[...document.querySelectorAll('#log .proposal')].slice(-2).map(c => c.dataset.id)`);
const both8 = await Q.ev(`await desktopPanel.invoke('applyAll', ${JSON.stringify(ids8)})`);
const r8 = said8();
check('Apply all: an edit of one message and a rename over it both go in', both8.length === 2 && both8.every(x => x.ok) && /^Sarah .*Elaraine sleeps\.$/.test(r8[first8 + 6].mes) && r8[first8 + 9].mes.startsWith('Sarah') && r8[first8 + 12].mes.startsWith('Elara'), JSON.stringify({ both8, m: r8[first8 + 6].mes }));
await Q.ev(`await desktopPanel.invoke('undoAll')`);
check('Undo everything takes both back', body8() === before8, diff8());
await propose({ op: 'hide_messages', from: first8 + 100, to: first8 + 899, why: 'x' });
const h8 = await card8();
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state), 30000);
const hid8 = said8().filter(m => m.is_system).length;
await press('Undo');
await waitProp(x => /Undone|Not/.test(x.state) || x.err, 30000);
check('800 messages hidden with one change, and shown again', /Hide messages \d+-\d+ \(800\)/.test(h8.title) && hid8 >= 800 && body8() === before8, JSON.stringify({ h8, hid8, diff: diff8() }));
fake.reply({ text: J('One change.', { proposals: [{ op: 'replace_in_chat', find: 'Elarra', replace: 'Sarah', why: 'x' }] }) });
fake.reply({ text: J('That name isn\'t in the chat.') });
await sendAndWait('Rename Elarra to Sarah in the whole chat');
const last8 = fake.requests.at(-1).body.messages.map(m => m.content).join('\n');
check('a word that isn\'t there: the model is told, no card is left', /Elarra.* isn't in the chat as a whole word/.test(last8) && (await lastText()).includes('That name isn\'t in the chat.'), await lastText());
// The long tail goes again (the rest of the test uses the short chat).
await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat.splice(${first8}); await c.saveChat(); await c.reloadCurrentChat(); return 'ok'; })()`);

// ---- Co-pilot 3, Batch 9: what a reply was made from ----
// Real replies of SillyTavern, written by the stand-in model, with a context too small for the chat.
await fresh4();
await Q.ev(`(document.querySelector('#btnSent').click(), 'ok')`);
const noneR = await until(() => Q.ev(`(t => /no record/.test(t) && t)(document.querySelector('#sentBody').textContent)`));
check('a chat without a record says so', /no record of a reply in this chat/.test(noneR || '') && await Q.ev(`document.querySelector('#sentAskRow').hidden`), noneR);
const beforeR = await P.ev(`await (async () => { const c = SillyTavern.getContext(), o = (await import('/scripts/openai.js')).oai_settings, was = { n: c.chat.length, ctx: o.openai_max_context, max: o.openai_max_tokens };
    await c.executeSlashCommandsWithOptions('/profile await=true Desktop test (fake model)'); await c.executeSlashCommandsWithOptions('/world Desktop test lore');
    for (let i = 0; i < 60; i++) c.chat.push({ name: i % 2 ? c.name2 : c.name1, is_user: i % 2 === 0, is_system: false, send_date: new Date().toISOString(), mes: 'Story line ' + i + ': the rain fell on the harbor and nobody in the tavern spoke about the letter or the lantern.', extra: {} });
    await c.saveChat(); await c.reloadCurrentChat(); o.openai_max_context = 2600; o.openai_max_tokens = 300; return was; })()`);
await sleep(1500);
const writeR = async text => { const n = fake.requests.length; fake.reply({ text }); await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat.push({ name: c.name1, is_user: true, is_system: false, send_date: new Date().toISOString(), mes: 'And what then? Tell me more about the harbor.', extra: {} }); await c.generate('normal'); return 'ok'; })()`); await until(async () => fake.requests.length > n); await sleep(800); return fake.requests[n].body.messages; };
await writeR('First made-up reply.');
const realR = await writeR('Second made-up reply.');
const vR = await Q.ev(`await desktopPanel.invoke('sentView', null)`);
const chatR = await P.ev(`SillyTavern.getContext().chat.map(m => m.mes)`), gotR = new Set(realR.map(m => m.content));
const firstR = chatR.findIndex((t, i) => i > 0 && gotR.has(t));
const ownR = await P.ev(`await (async () => { const ip = await import('/scripts/itemized-prompts.js'), i = ip.itemizedPrompts.findIndex(x => Number(x.mesId) === ${vR.index}), p = await ip.itemizedParams(ip.itemizedPrompts, i, ${vR.index}); return { total: p.finalPromptTokens, chat: p.ActualChatHistoryTokens, card: p.charDescriptionTokens, lore: p.worldInfoStringTokens }; })()`);
const partR = k => vR.parts.find(p => p.key === k)?.tokens || 0, near = (a, b) => Math.abs(a - b) <= Math.max(6, b * 0.02);
check('which messages the AI got: exactly those SillyTavern sent', vR.index === chatR.length - 1 && firstR > 3 && vR.chat.sent === `${firstR} to ${chatR.length - 2}` && vR.chat.notSent === `0 to ${firstR - 1}` && vR.chat.n === realR.filter(m => chatR.includes(m.content)).length && vR.fits && !vR.chat.altered, JSON.stringify({ c: vR.chat, firstR, n: realR.length }));
check('the parts add up as in SillyTavern\'s own Prompt Itemization', near(vR.total, ownR.total) && near(partR('chat'), ownR.chat) && near(partR('card'), ownR.card) && near(partR('lorebooks'), ownR.lore), JSON.stringify({ v: [vR.total, partR('chat'), partR('card'), partR('lorebooks')], ownR }));
check('the lorebook entries in it, with the reason, and what went since the reply before', vR.entries.some(e => e.comment === 'The cellar' && e.why === 'constant') && vR.gone.some(e => e.comment === 'The lantern') && vR.records.length === 2, JSON.stringify([vR.entries, vR.gone, vR.records]));
await Q.ev(`(document.querySelector('#btnSentClose').click(), document.querySelector('#btnSent').click(), 'ok')`);
await until(() => Q.ev(`!!document.querySelector('#sentBody .sent-part')`));
await Q.ev(`(document.querySelector('#sentBody .sent-part').open = true, 'ok')`);
await until(() => Q.ev(`!!document.querySelector('#sentBody .sent-part pre')`));
if (process.env.SHOT11) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT11, Buffer.from(r.result.data, 'base64')); }
const seenR = await Q.ev(`({ warn: document.querySelector('#sentBody .warnline')?.textContent, pre: document.querySelector('#sentBody .sent-part pre').textContent.slice(0, 40), next: document.querySelector('#btnSentNext').disabled })`);
await Q.ev(`(document.querySelector('#btnSentPrev').click(), 'ok')`);
const prevR = await until(() => Q.ev(`(t => t.includes('#${vR.records[0]} ') && t)(document.querySelector('#sentBody .sent-head').textContent)`));
await Q.ev(`(document.querySelector('#btnSentAsk').click(), 'ok')`);
const askR = await Q.ev(`({ text: document.querySelector('#input').value, hidden: document.querySelector('#sentBox').hidden })`);
check('the view: what wasn\'t sent, the texts, the reply before, and a question about it', seenR.warn.startsWith(`Not sent: 0 to ${firstR - 1}.`) && seenR.pre.startsWith('#' + firstR + ' ') && seenR.next && !!prevR && askR.hidden && askR.text.startsWith(`Why is reply ${vR.records[0]}`), JSON.stringify({ seenR, prevR, askR }));
await Q.ev(`(document.querySelector('#input').value = '', 'ok')`);
const sentBack = n => fake.requests.at(-n).body.messages.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
fake.reply({ text: J('Looking.', { lookups: [{ tool: 'read_sent_prompt', args: {} }, { tool: 'check_lorebook_keys', args: {} }] }) });
fake.reply({ text: J('That message wasn\'t sent any more.') });
await sendAndWait('Why did she forget the letter?');
const backR = sentBack(1);
check('the co-pilot reads it too, with the guide for that question', backR.includes(`NOT sent: 0 to ${firstR - 1}:`) && /<playbook name="why-this-reply">/.test(backR) && /Looked through \d+ messages/.test(backR) && /"lantern"/.test(backR), backR.slice(-1500));
// ---- Co-pilot 3, Batch 10: the story so far, and who knows what ----
// (the chat above, with a context too small for it: its oldest messages fell out)
await fresh4();
const worldsR = path.join(CLONE, 'data', 'default-user', 'worlds'), booksR = () => fs.readdirSync(worldsR).sort().join('|'), bookListR = booksR();
const linkR = () => JSON.parse(fs.readFileSync(chat7, 'utf8').split('\n')[0]).chat_metadata?.world_info ?? null, linesR = () => fs.readFileSync(chat7, 'utf8').split('\n').slice(1).map(l => JSON.parse(l).mes).join('\n');
const saidR = linesR();
await Q.ev(`await checkStory(); 'ok'`);
const lineR = await Q.ev(`({ shown: !document.querySelector('#storyLine').hidden, text: document.querySelector('#storyText').textContent, button: document.querySelector('#btnStoryAdd').textContent })`);
check('a quiet line says which messages the AI no longer gets', lineR.shown && lineR.text.includes(`messages 0 to ${firstR - 1} of this chat`) && /Write a story/.test(lineR.button), JSON.stringify(lineR));
if (process.env.SHOT12) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT12.replace('.png', '-line.png'), Buffer.from(r.result.data, 'base64')); }
fake.reply({ text: J('Reading.', { lookups: [{ tool: 'read_story', args: {} }, { tool: 'read_messages', args: { from: 0, to: firstR - 1 } }] }) });
fake.reply({ text: J('Here it is.', { proposals: [{ op: 'update_story', to: firstR - 1, text: 'Seraphina and the traveller spoke about the lantern. Only Seraphina knows who lit it.', why: 'x' }] }) });
{ const n = await done(); await Q.ev(`(document.querySelector('#btnStoryAdd').click(), 'ok')`); await until(async () => (await done()) >= n + 2 && (await Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`)), 30000); }
const askedR = await Q.ev(`[...document.querySelectorAll('#log .msg[data-role=user]')].at(-1).textContent`);
const cardR = await Q.ev(`(c => ({ text: c.textContent, outside: !!c.querySelector('.outside') }))([...document.querySelectorAll('#log .proposal')].at(-1))`);
check('a click on it asks for the story, and the card shows where it goes', askedR.includes(`Write the story so far with messages 0 to ${firstR - 1}.`) && /new lorebook of this chat/.test(cardR.text) && /Only Seraphina knows/.test(cardR.text) && !cardR.outside, JSON.stringify({ askedR, cardR }));
if (process.env.SHOT12) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT12.replace('.png', '-card.png'), Buffer.from(r.result.data, 'base64')); }
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state));
const storyBook = linkR(), storyEntry = storyBook && Object.values(JSON.parse(fs.readFileSync(path.join(worldsR, `${storyBook}.json`), 'utf8')).entries)[0];
const buttonR = await P.ev(`document.querySelector('.chat_lorebook_button')?.classList.contains('world_set')`);
check('Apply makes the chat its own lorebook with one entry that is always sent', /^Story - /.test(storyBook || '') && storyEntry?.constant === true && storyEntry.comment === `Story so far (messages 0 to ${firstR - 1})` && storyEntry.preventRecursion === true && buttonR === true, JSON.stringify({ storyBook, storyEntry, p: await lastProp() }));
await Q.ev(`await checkStory(); 'ok'`);
check('the quiet line is gone then', await Q.ev(`document.querySelector('#storyLine').hidden`) === true);
const withR = await writeR('Third made-up reply.');
check('SillyTavern sends the story with the next reply', withR.some(m => /Only Seraphina knows who lit it/.test(m.content)), JSON.stringify(withR.slice(0, 5).map(m => m.content.slice(0, 80))));
// Going on: what comes after it.
fake.reply({ text: J('Reading.', { lookups: [{ tool: 'read_story', args: {} }, { tool: 'read_messages', args: { from: firstR, to: firstR + 9 } }] }) });
fake.reply({ text: J('Further.', { proposals: [{ op: 'update_story', to: firstR + 9, add: 'It began to rain.', why: 'x' }] }) });
{ const n = await done(); await sendAndWait('Continue the story so far'); await until(async () => (await done()) >= n + 2 && (await Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send'`)), 30000); }
const toldR = fake.requests.at(-1).body.messages.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state));
const moreR = Object.values(JSON.parse(fs.readFileSync(path.join(worldsR, `${storyBook}.json`), 'utf8')).entries);
check('it goes on at the end, in the same entry', moreR.length === 1 && moreR[0].content.endsWith('who lit it.\n\nIt began to rain.') && moreR[0].comment.endsWith(`to ${firstR + 9})`) && toldR.includes(`covers messages 0 to ${firstR - 1}`), JSON.stringify(moreR[0]));
const backR2 = await Q.ev(`await desktopPanel.invoke('undoAll')`);
const goneR = await P.ev(`document.querySelector('.chat_lorebook_button')?.classList.contains('world_set')`);
check('Undo everything: entry, link and the lorebook made for it are gone, the chat is as it was', backR2.undone === 2 && backR2.failed.length === 0 && booksR() === bookListR && linkR() === null && goneR === false && linesR().startsWith(saidR), JSON.stringify({ backR2, books: booksR(), link: linkR() }));
// Who knows it: SillyTavern's character filter.
const loreFileR = path.join(worldsR, 'Desktop test lore.json'), loreR = sha(loreFileR);
await propose({ op: 'edit_lorebook_entry', book: 'Desktop test lore', uid: 1, field: 'notFor', set: ['Seraphina'], why: 'x' });
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state));
const filterR = JSON.parse(fs.readFileSync(loreFileR, 'utf8')).entries['1'].characterFilter;
const scanR = await P.ev(`1`) && await (async () => { fake.reply({ text: J('Testing.', { lookups: [{ tool: 'test_lorebooks', args: { name: 'Desktop test lore', uid: 1 } }] }) }); fake.reply({ text: J('Not for her.') }); await sendAndWait('Why does the cellar entry not fire?'); await sleep(500); return fake.requests.at(-1).body.messages.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n'); })();
await Q.ev(`await desktopPanel.invoke('undoAll')`);
check('an entry only some characters know: SillyTavern\'s own filter, named as the reason, and Undo', (Array.isArray(filterR) ? filterR.map(x => [x.type, x.name, x.state].join(' ')).join() === 'character default_Seraphina excluded' : filterR?.isExclude === true && filterR.names.join() === 'default_Seraphina') && /only for all characters but Seraphina/.test(scanR) && sha(loreFileR) === loreR, JSON.stringify({ filterR, t: scanR.slice(-700) }));
await P.ev(`await (async () => { const c = SillyTavern.getContext(), o = (await import('/scripts/openai.js')).oai_settings; o.openai_max_context = ${beforeR.ctx}; o.openai_max_tokens = ${beforeR.max}; await c.executeSlashCommandsWithOptions('/world state=off silent=true Desktop test lore'); c.chat.splice(${beforeR.n}); await c.saveChat(); await c.reloadCurrentChat(); return 'ok'; })()`);

// ---- Co-pilot 3, Batch 11: texts as material, another version, what a turn cost ----
await fresh4();
const cardsW = () => fs.readdirSync(path.join(CLONE, 'data', 'default-user', 'characters')).filter(f => f.endsWith('.png')).sort().join('|'), hadW = cardsW();
check('a profile that is back is seen by itself', !!await until(async () => { await Q.ev(`await refresh(); 'ok'`); return /^Sends to: /.test(await Q.ev(`document.querySelector('#profileWhere').textContent`)); }, 10000), await Q.ev(`document.querySelector('#profileWhere').textContent`));
// A file picked in the panel, written by an old Windows program.
await Q.ev(`(() => { document.querySelector('#btnAdd').click(); const k = document.querySelector('#addKind'); k.value = 'text'; k.dispatchEvent(new Event('change')); const d = new DataTransfer(); d.items.add(new File([new Uint8Array([...'Ilse Harrow pilots the ferry Marigold. She says '].map(c => c.charCodeAt(0)).concat([0x93, 0x47, 0x72, 0xFC, 0xDF, 0x94, 0x2E]))], 'ilse.txt', { type: 'text/plain' })); const i = document.querySelector('#addFile'); i.files = d.files; i.dispatchEvent(new Event('change')); return 'ok'; })()`);
await until(() => Q.ev(`document.querySelector('#addTextBody').value.length > 10`));
const fileW = await Q.ev(`({ body: document.querySelector('#addTextBody').value, name: document.querySelector('#addTextName').value, size: document.querySelector('#addTextSize').textContent })`);
if (process.env.SHOT13) { const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT13.replace('.png', '-add.png'), Buffer.from(r.result.data, 'base64')); }
await Q.ev(`(document.querySelector('#btnAddOk').click(), 'ok')`);
const trayW = await until(() => Q.ev(`[...document.querySelectorAll('#trayList .label')].map(x => x.textContent).find(x => x === 'Text: ilse.txt')`));
check('a file is read and added as material', fileW.body.endsWith('She says “Grüß”.') && fileW.name === 'ilse.txt' && /characters, about/.test(fileW.size) && !!trayW && await Q.ev(`document.querySelector('#addTextBody').value`) === '', JSON.stringify({ fileW, trayW }));
fake.reply({ text: J('Here she is.', { proposals: [{ op: 'create_card', name: 'Desktop test Ilse', description: 'Ilse Harrow pilots the ferry Marigold and counts the passengers twice.', first_mes: '*She ties the rope.* "You are late."', invented: ['that she counts twice', 'the greeting'], why: 'From your text.' }] }) });
await sendAndWait('Make a character card from this file');
const sentW = fake.requests.at(-1).body.messages.map(m => m.content).join('\n');
const lastCardW = () => Q.ev(`(() => { const c = [...document.querySelectorAll('#log .proposal')].at(-1); return { text: c.textContent, made: c.querySelector('.invented')?.textContent, versions: c.querySelector('.versions')?.textContent, add: c.querySelector('.add')?.textContent, edited: /Changed by you/.test(c.textContent), box: !!c.querySelector('.versionbox') }; })()`);
const cW = await lastCardW(), costW = await Q.ev(`[...document.querySelectorAll('#log .cost')].map(c => c.querySelector('summary').textContent)`);
check('a card from a text says what was made up; the line under the reply what it cost', /ilse\.txt/.test(sentW) && /<playbook name="card-from-text">/.test(sentW) && cW.made === 'Made up, not in your text: that she counts twice; the greeting' && costW.length === 1 && /^1 request · about [\d,]{4,} tokens$/.test(costW[0]), JSON.stringify({ cW, costW }));
const clickW = label => Q.ev(`(() => { const c = [...document.querySelectorAll('#log .proposal')].at(-1), b = [...c.querySelectorAll('button')].find(x => x.textContent === '${label}'); if (!b || b.disabled) return 'no'; b.click(); return 'ok'; })()`);
await clickW('Another version…');
const partsW = await Q.ev(`[...document.querySelectorAll('.versionbox option')].map(o => o.textContent)`);
await Q.ev(`(() => { const s = document.querySelector('.versionbox select'); s.value = String([...s.options].findIndex(o => o.textContent === 'greeting')); s.dispatchEvent(new Event('change')); const i = document.querySelector('.versionbox input'); i.value = 'in the rain'; i.dispatchEvent(new Event('input')); return 'ok'; })()`);
if (process.env.SHOT13) { await Q.ev(`(document.querySelector('#log').scrollTop = 1e6, 'ok')`); const r = await Q.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT13.replace('.png', '-again.png'), Buffer.from(r.result.data, 'base64')); }
fake.reply({ text: '*She stands in the rain.* "Well?"' });
await clickW('Write it');
const vW = await until(async () => { const c = await lastCardW(); return c.versions && c; });
const askW = fake.requests.at(-1).body.messages;
check('another version of one part: one small request, the rest stays', partsW.includes('description') && partsW.includes('greeting') && vW && /She stands in the rain/.test(vW.add) && /counts the passengers twice/.test(vW.add) && /greeting: ‹2 of 2›/.test(vW.versions) && !vW.edited && askW.length === 2 && /wish: in the rain$/.test(askW[1].content) && /Ilse Harrow pilots/.test(askW[1].content), JSON.stringify({ partsW, vW, n: askW.length }));
await clickW('‹');
const backW = await until(async () => { const c = await lastCardW(); return /1 of 2/.test(c.versions || '') && c; });
check('one click back to the version before', /You are late/.test(backW?.add || ''), JSON.stringify(backW));
await clickW('›');
await until(async () => /2 of 2/.test((await lastCardW()).versions || ''));
// Stopped in the middle: nothing is lost.
fake.reply({ text: 'A very slow new text. '.repeat(40), chunks: 40, delayMs: 200 });
await clickW('Another version…');
await clickW('Write it');
await until(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'stop'`), 5000);
await sleep(500);
await Q.ev(`(document.querySelector('#btnSend').click(), 'ok')`);
const stopW = await until(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && document.querySelector('#log > .msg.err')?.textContent`));
check('Stop while a version is written: the text is as it was', /Stopped: the text is as it was/.test(stopW || '') && /She stands in the rain/.test((await lastCardW()).add), JSON.stringify(stopW));
await press('Apply');
await waitProp(x => /Applied|Not applied/.test(x.state));
const madeW = await P.ev(`await (async () => { const c = SillyTavern.getContext(), r = await fetch('/api/characters/get', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar_url: 'Desktop test Ilse.png' }) }); const d = await r.json(); return { m: d.data?.first_mes, all: JSON.stringify(d).includes('counts twice') }; })()`);
await press('Undo');
await waitProp(x => x.state === 'Undone.');
check('Apply takes the version that is shown; what was made up isn\'t written anywhere', madeW.m === '*She stands in the rain.* "Well?"' && madeW.all === false && cardsW() === hadW, JSON.stringify({ madeW }));

const count = await Q.ev(`document.querySelectorAll('#log .msg').length`);

// Server stopped and started again while the panel is open.
await a.launcher.ev(`await D.stopServer(); 'ok'`);
const st1 = await until(async () => (await state()) === 'server-stopped' && 'yes', 20000);
await a.launcher.ev(`await D.startServer(); 'ok'`);
const st2 = await until(async () => (await state()) === 'ok' && 'yes', 60000);
const profilesBack = await until(() => Q.ev(`[...document.querySelectorAll('#profileSel option')].some(o => o.value === 'desktop-test')`), 30000);
check('profiles load again after the server starts', !!profilesBack);
check('server stop and start keep the session', st1 === 'yes' && st2 === 'yes' && (await Q.ev(`document.querySelectorAll('#log .msg').length`)) === count, `${st1} ${st2} ${count}`);

// A read-only tab: not available there; back on the main tab, available again.
await a.main.ev(`(() => { const { Menu } = require('electron'); globalThis.__realBuild = Menu.buildFromTemplate; Menu.buildFromTemplate = t => { globalThis.__menu = t; return { popup() {} }; }; return 'ok'; })()`);
await bar.ev(`bar.action('new-menu'); 'ok'`);
await sleep(500);
await a.main.ev(`(() => { const it = globalThis.__menu.find(i => /^Read-only copy/.test(i.label || '')); require('electron').Menu.buildFromTemplate = globalThis.__realBuild; it.click(); return 'ok'; })()`);
const ro = await until(async () => (await state()) === 'other-tab' && 'yes', 15000);
const firstTab = await bar.ev(`document.querySelector('.tab')?.dataset.id`);
await bar.ev(`bar.action('tab-select', { id: ${firstTab} }); 'ok'`);
const back = await until(async () => (await state()) === 'ok' && 'yes', 15000);
check('read-only tab says not available, main tab back', ro === 'yes' && back === 'yes', `${ro} ${back}`);

// Another profile: its own sessions; back again: the old ones.
const before = await options();
await a.launcher.ev(`await D.stopServer(); 'ok'`);
await until(async () => (await a.launcher.ev(`(await D.getState()).running`)) === false, 15000);
await a.launcher.ev(`await D.profileUse('p2'); 'ok'`);
const other = await until(async () => { const o = await options(); return JSON.stringify(o) !== JSON.stringify(before) && o; }, 15000);
await a.launcher.ev(`await D.profileUse('p1'); 'ok'`);
const again = await until(async () => { const o = await options(); return JSON.stringify(o) === JSON.stringify(before) && o; }, 15000);
check('profile switch shows that folder\'s sessions, switching back brings them back', !!other && !!again, `${JSON.stringify(before)} → ${JSON.stringify(other)} → ${JSON.stringify(again)}`);

Q.close(); bar.close(); P.close();
await a.quit();
await fake.close();
finish();
