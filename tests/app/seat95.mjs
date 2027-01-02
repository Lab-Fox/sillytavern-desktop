// Co-pilot (Batch 95): when older messages become a summary is the user's choice, changes that apply by themselves, a test reply of the
// chat's AI that touches nothing, and a page that loads anew while the co-pilot works.
//   node tests/app/seat95.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. A fake model answers: nothing reaches a real provider.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { openTestChat, skipWelcome, keepClone, plainClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE); const back = keepClone(CLONE); plainClone(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(RUNS, 'seat95'); fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));
let a, P, Q, fake;
const waitFor = async (fn, ms = 15000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const shot = async n => { if (SHOTS) { const [w, h] = await Q.ev(`[innerWidth, innerHeight]`); await Q.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(250); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await Q.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); await Q.send('Emulation.clearDeviceMetricsOverride'); } };
const call = (name, ...args) => Q.ev(`await desktopPanel.invoke(${[name, ...args].map(x => JSON.stringify(x ?? null)).join(', ')})`);
const click = sel => Q.ev(`document.querySelector('${sel}').click(); 'ok'`), text = sel => Q.ev(`document.querySelector('${sel}')?.innerText || ''`);
const set = (sel, v, ev = 'change') => Q.ev(`(() => { const e = document.querySelector('${sel}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('${ev}', { bubbles: true })); return 'ok'; })()`);
const idle = () => waitFor(() => Q.ev(`document.querySelector('#btnSend').dataset.mode === 'send' && !document.querySelector('#log .pending:not(.proposal)')`), 60000);
const say = async t => { await set('#input', t, 'input'); await click('#btnSend'); await sleep(500); await idle(); await sleep(300); };
const ready = async () => { P = await a.page('localhost:8123/', 240); await waitFor(() => P.ev(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`), 90000); };
const TAB = { kind: 'main', folder: CLONE }, messages = async () => (await call('state', TAB)).current.messages;
const J = (say, more = {}) => ({ text: JSON.stringify({ say, ...more }) }), sent = i => JSON.stringify(fake.requests.at(i).body.messages);
const chat = () => P.ev(`JSON.stringify(SillyTavern.getContext().chat.map(m => [m.mes, m.swipes?.length, m.swipe_id]))`);
try {
    fake = await fakeModel({ port: 20130 }); fake.models.list = [{ id: 'large-one', context_length: 1048576 }];
    a = await launch({ name: 'seat95', keep: true }); await a.launcher.ev(`await D.startServer(); 'ok'`); await ready(); await openTestChat(P, 6, { greeting: true });
    await P.ev(`await (async () => { const o = (await import('/scripts/openai.js')).oai_settings, put = (q, v, e) => { const x = document.querySelector(q); if (x) { x.value = v; $(x).trigger(e); } }; $('#main_api').val('openai').trigger('change'); put('#chat_completion_source', 'custom', 'change'); o.custom_url = '${fake.url}'; put('#custom_api_url_text', o.custom_url, 'input'); o.custom_model = 'story-model'; put('#custom_model_id', 'story-model', 'input'); $('#api_button_openai').trigger('click'); return 'ok'; })()`);
    await waitFor(() => P.ev(`SillyTavern.getContext().onlineStatus !== 'no_connection'`), 20000);
    await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`); Q = await a.page('copilot/panel.html'); await waitFor(async () => (await call('state', TAB)).available);
    const own = await call('ownSave', { source: 'custom', url: fake.url, name: 'Mine' }); await call('ownPick', own.id, 'large-one', { context: 1048576, reply: 32000, tools: true }); await call('ownTune', own.id, 'large-one', { context: 500000 });
    await Q.ev(`location.reload(); 'ok'`).catch(() => {}); await sleep(1500); Q = await a.page('copilot/panel.html'); await waitFor(() => Q.ev(`document.querySelector('#btnWhere').textContent.includes('500k')`));

    // ---- when the older messages become a summary ----
    await click('#btnSees'); await waitFor(() => Q.ev(`document.querySelector('#compactAt').selectedOptions[0]?.textContent.includes('400k')`));
    check('the page "What it sees" says when the older messages become a summary', await Q.ev(`document.querySelector('#compactRow').checkVisibility() && document.querySelector('#compactAt').selectedOptions[0].textContent`) === '80% of the context (400k tokens)', await text('#compactRow'));
    await set('#compactAt', '60'); await waitFor(async () => (await call('options')).compactAt === 60); await sleep(400);
    check('another one is kept', await Q.ev(`document.querySelector('#compactAt').selectedOptions[0].textContent`) === '60% of the context (300k tokens)' && JSON.parse(fs.readFileSync(path.join(DATA, 'extensions', 'copilot', 'data.json'), 'utf8')).compactAt === 60); await shot('1-compact');
    await click('#btnJob'); const long = `A long wish. ${'The ledger of the harbor. '.repeat(9000)}`; // (about 50,000 tokens: more than the 40,000 that were the end before)
    fake.reply(J('First.')); await say(long); fake.reply(J('Second.')); await say('And now?');
    check('a long conversation goes along whole in a large context', fake.requests.length === 2 && sent(-1).includes('The ledger of the harbor. The ledger') && !(await messages()).some(m => m.summary && m.upTo) && !sent(-1).includes('<session_record>\\n'), `${fake.requests.length} requests`);
    fake.reply({ text: 'Where things are now: the mill.' }); await set('#input', '/compact keep the boats', 'input'); await click('#btnSend'); await waitFor(async () => fake.requests.length === 3); await sleep(800); await idle();
    check('/compact with a wish: the notes are asked for with it', /keep the boats/.test(sent(-1)) && /exact next step/.test(sent(-1)), sent(-1).slice(0, 200)); fake.reply(J('Third.')); await say('Go on then');
    check('and the next message has the record instead', /<session_record>\\n/.test(sent(-1)) && /the mill/.test(sent(-1)));

    // ---- applied without a click ----
    await call('sessionNew', TAB); await click('#btnMore'); await click('#btnOptions'); await waitFor(() => Q.ev(`document.querySelector('#autoBox').checkVisibility()`));
    check('off at first', await Q.ev(`document.querySelector('#autoBox').checked`) === false); await shot('2-options'); await click('#autoBox'); await waitFor(async () => (await call('options')).autoApply); await click('#btnOptionsClose');
    const before = fake.requests.length; fake.reply(J('I change the scenario.', { proposals: [{ op: 'edit_card', avatar: 'default_Seraphina.png', field: 'scenario', set: 'A glade at dusk.', why: 'asked' }] })); fake.reply(J('Done: the scenario is a glade at dusk.')); await say('Set the scenario of this card to a glade at dusk'); await waitFor(async () => (await messages()).at(-1)?.content?.startsWith('Done'), 20000); await idle();
    const scenario = () => P.ev(`await (async () => { const c = SillyTavern.getContext(); return (await (await fetch('/api/characters/get', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar_url: 'default_Seraphina.png' }) })).json()).data.scenario; })()`), card = (await messages()).flatMap(m => m.proposals || [])[0];
    check('a change is applied by itself, and the AI hears it and goes on', card.state === 'applied' && await scenario() === 'A glade at dusk.' && fake.requests.length === before + 2 && /applied now/.test(sent(-1)), `${card.state} ${card.error || ''} ${fake.requests.length - before}`); await shot('3-applied');
    const u = await call('undo', card.id); check('and can be undone', u.ok && await scenario() !== 'A glade at dusk.', JSON.stringify(u));
    fake.reply(J('I delete them.', { proposals: [{ op: 'delete_messages', indexes: [5], why: 'asked' }] })); await say('Delete message 5'); await sleep(600);
    check('a delete still waits for the click', (await messages()).at(-1).proposals[0].state === 'pending' && JSON.parse(await chat()).length === 6); await call('setOption', 'autoApply', false);

    // ---- a test reply ----
    await call('sessionNew', TAB); const was = await chat(), n0 = fake.requests.length; fake.reply(J('', { lookups: [{ tool: 'try_reply', args: {} }, { tool: 'chat_stats', args: {} }] }));
    await set('#input', 'What would she say now?', 'input'); await click('#btnSend'); const asked = await waitFor(() => Q.ev(`document.querySelector('#log .ask.net')?.innerText || ''`), 15000);
    check('a test reply is asked for first, with what it costs', /test reply/.test(asked) && /costs as much as one reply/.test(asked) && fake.requests.length === n0 + 1, asked); await shot('4-ask');
    fake.reply({ text: 'The lantern flickers. "Stay," she says.' }); fake.reply(J('She would ask you to stay.')); await Q.ev(`[...document.querySelectorAll('#log .ask.net button')].find(b => b.textContent === 'Allow').click(); 'ok'`); await sleep(500); await idle();
    const test = fake.requests.at(-2)?.body; check('it is the chat\'s own request: its model, its prompt, without the last reply', test?.model === 'story-model' && !JSON.stringify(test.messages).includes('Test message 5') === false && test.messages.length > 3, `${test?.model} ${test?.messages.length}`);
    check('the co-pilot reads it, and the chat is untouched', /Stay,/.test(sent(-1)) && /end with a question/.test(sent(-1)) && await chat() === was);

    await P.ev(`await (async () => { const o = (await import('/scripts/openai.js')).oai_settings; o.prompts.push({ identifier: 'seat95', name: 'Mine', role: 'system', content: 'The lamps are always lit.', system_prompt: false }); o.prompt_order.find(x => x.character_id === 100001).order.unshift({ identifier: 'seat95', enabled: true }); return 'ok'; })()`);
    const n1 = fake.requests.length; fake.reply(J('', { lookups: [{ tool: 'read_next_prompt', args: {} }] })); fake.reply(J('I see it.')); await say('What would be sent now?');
    check('what would be sent next can be read, and nothing is sent for it', /nothing was sent/.test(sent(-1)) && /The lamps are always lit/.test(sent(-1)) && /\(the chat\)/.test(sent(-1)) && fake.requests.length === n1 + 2 && await chat() === was, /What SillyTavern would send[^.]{0,120}/.exec(sent(-1))?.[0]);

    // ---- a sentence taken out of the whole chat leaves no empty marks ----
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); for (const i of [2, 4]) { const m = c.chat[i]; m.mes = '*A shiver ran down her spine.*\\n\\n"Stay," she said. *A shiver ran down her spine. She waited.*'; if (m.swipes) m.swipes[m.swipe_id || 0] = m.mes; } await c.saveChat(); await c.printMessages(); return 'ok'; })()`);
    fake.reply(J('I take it out.', { proposals: [{ op: 'replace_in_chat', find: 'A shiver ran down her spine.', replace: '', why: 'asked' }] })); await say('Take "A shiver ran down her spine." out of the chat messages'); const cut = (await messages()).flatMap(m => m.proposals || []).at(-1), dirty = await chat(), did = await call('apply', cut.id), clean = JSON.parse(await chat());
    check('a sentence taken out of the chat leaves no empty marks', did.ok && [2, 4].every(i => clean[i][0] === '"Stay," she said. *She waited.*'), JSON.stringify(clean[2])); const un = await call('undo', cut.id); check('and Undo brings it back exactly', un.ok && await chat() === dirty, JSON.stringify(un));

    // ---- an extension's test can swipe, edit and delete ----
    await call('sessionNew', TAB); const EXT = `export function onActivate() { const c = () => SillyTavern.getContext(), box = Object.assign(document.createElement('div'), { id: 'seat95_line' }); document.querySelector('#form_sheld').prepend(box); const draw = () => { const m = c().chat.findLast(x => !x.is_user); box.textContent = m ? m.mes.split(/\\s+/).length + ' words' : ''; }; for (const e of ['CHAT_CHANGED', 'CHARACTER_MESSAGE_RENDERED', 'MESSAGE_UPDATED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED']) c().eventSource.on(c().eventTypes[e], draw); draw(); }`;
    const TEST = `await t.answer('One two three'); await t.send('Hello'); const a = t.text('#seat95_line'); const said = await t.swipe('Just four words here'); const b = t.text('#seat95_line'); await t.edit(-1, 'Two words'); const c = t.text('#seat95_line'); const n = t.ctx().chat.length; await t.remove(); return [a, said, b, c, n - t.ctx().chat.length].join(' | ');`;
    fake.reply(J('I try it.', { lookups: [{ tool: 'try_extension', args: { name: 'Seat line', files: { 'index.js': EXT }, test: TEST } }] })); fake.reply(J('It works.')); await set('#input', 'Make an extension that counts the words of the last reply', 'input'); await click('#btnSend'); await sleep(500);
    await waitFor(async () => /It works/.test((await messages()).at(-1)?.content || ''), 120000); const got = /It returned: [^\\]*/.exec(sent(-1))?.[0] || /Your test stopped[^\\]*/.exec(sent(-1))?.[0];
    check('a test of an extension swipes, edits and deletes', got === 'It returned: 3 words | Just four words here | 4 words | 2 words | 1', got);

    // ---- SillyTavern's page loads anew while a message is on its way ----
    await call('sessionNew', TAB); fake.reply(J('Hello.')); await say('Hello'); await P.ev(`setTimeout(() => location.reload(), 30); 'ok'`).catch(() => {}); await sleep(250); fake.reply(J('Still here.')); await say('Are you there?'); await ready();
    check('a message sent while the page loads waits for it', /Still here/.test((await messages()).at(-1).content) && /Open: a chat with/.test(sent(-1)) && !/No chat is open/.test(sent(-1)), `${(await messages()).at(-1).error || ''} ${(await messages()).at(-1).content.slice(0, 80)} | ${/<now>(?:Open|No)[^<]{0,160}/.exec(sent(-1))?.[0]}`);
} catch (e) { check('no error', false, e.stack); } finally {
    await a?.quit(); await fake?.close(); back();
}
finish();
