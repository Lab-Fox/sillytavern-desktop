// The seat test: the real app and a throwaway SillyTavern, with an agent in the model's place (seat.mjs). What the user does is played here:
// writes the next message, applies the cards, picks the first answer. See README.md, "The seat test".
//   node tests/seat/run.mjs --seat <folder> [--context 500000] [--only 1,2,4] [--auto] [--compact 30]
//   (--auto: "Apply changes by itself" is on; --compact: older messages become a summary at so many percent)
// Needs ST_CLONE (a throwaway SillyTavern) and ST_RUNS. Nothing reaches an AI provider.
import fs from 'fs';
import http from 'http';
import path from 'path';
import { launch, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from '../app/lib.mjs';
import { addPeople, removePeople, skipWelcome, keepClone, plainClone } from '../copilot/clone-setup.mjs';
import * as W from './world.mjs';

const arg = (n, d = '') => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const SEAT = path.resolve(arg('seat', path.join(RUNS, 'seat'))), CONTEXT = Number(arg('context', '500000')), ONLY = arg('only') ? arg('only').split(',').map(Number) : null, PORT = 20130;
if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
fs.rmSync(SEAT, { recursive: true, force: true }); fs.mkdirSync(SEAT, { recursive: true });
const LOG = path.join(SEAT, 'log.txt'), log = (...a) => { const t = a.join(' '); console.log(t); fs.appendFileSync(LOG, `${t}\n`); };

// ---- the model's place: a request waits until the agent has answered it ----
let n = 0; const sizes = [];
const server = http.createServer(async (req, res) => {
    if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ object: 'list', data: [{ id: req.url.startsWith('/chat/') ? 'story-model' : 'seat', context_length: 1048576, max_output_tokens: 64000 }] })); return; }
    let raw = ''; for await (const c of req) raw += c;
    // (the chat's own AI, for test replies: it does what the preset says)
    if (req.url.startsWith('/chat/')) { const all = JSON.parse(raw), text = W.storyReply(all.messages.filter(m => m.role === 'system').map(m => m.content).join('\n')); log('  (a test reply was written)'); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'story', object: 'chat.completion', model: 'story-model', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: text } }] })); return; }
    const body = JSON.parse(raw), k = ++n; let gone = false; res.on('close', () => { gone = !res.writableFinished; });
    sizes.push({ k, chars: JSON.stringify(body.messages).length + JSON.stringify(body.tools || []).length, messages: body.messages.length });
    fs.writeFileSync(path.join(SEAT, `${k}.request.json`), JSON.stringify({ messages: body.messages, tools: body.tools, max_tokens: body.max_tokens })); fs.writeFileSync(path.join(SEAT, 'now'), String(k));
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const put = o => res.write(`data: ${JSON.stringify({ id: 'seat', object: 'chat.completion.chunk', model: 'seat', choices: [{ index: 0, finish_reason: null, ...o }] })}\n\n`), file = path.join(SEAT, `${k}.reply.json`);
    for (let i = 0; !fs.existsSync(file) && !gone; i++) { if (i % 40 === 0) res.write(': still thinking\n\n'); await sleep(250); }
    if (gone) { log(`(request ${k} was given up by the app)`); return; }
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (r.text) put({ delta: { content: r.text } });
    r.calls.forEach((c, i) => put({ delta: { tool_calls: [{ index: i, id: `call_${k}_${i}`, type: 'function', function: { name: c.name, arguments: typeof c.args === 'string' ? c.args : JSON.stringify(c.args) } }] } }));
    put({ delta: {}, finish_reason: r.calls.length ? 'tool_calls' : 'stop' }); res.end('data: [DONE]\n\n');
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r)); server.requestTimeout = 0; server.timeout = 0;

// ---- SillyTavern with the made-up story ----
skipWelcome(CLONE); const back = keepClone(CLONE); plainClone(CLONE); const USER = path.join(CLONE, 'data', 'default-user'), DATA = path.join(RUNS, 'seat-app');
const PRESET = { temperature: 1.35, frequency_penalty: 0, presence_penalty: 0, top_p: 1, openai_max_context: 128000, openai_max_tokens: 900, stream_openai: true, wi_format: '{0}', names_behavior: 0, prompts: [...W.PROMPTS.map(({ on, ...x }) => x), ...['worldInfoBefore', 'charDescription', 'chatHistory'].map(identifier => ({ identifier, name: identifier, system_prompt: true, marker: true }))],
    prompt_order: [{ character_id: 100001, order: [...W.PROMPTS.map(x => ({ identifier: x.identifier, enabled: x.on })), ...['worldInfoBefore', 'charDescription', 'chatHistory'].map(identifier => ({ identifier, enabled: true }))] }], extensions: {} };
fs.mkdirSync(path.join(USER, 'OpenAI Settings'), { recursive: true }); fs.writeFileSync(path.join(USER, 'OpenAI Settings', `${W.PRESET_NAME}.json`), JSON.stringify(PRESET, null, 4));
fs.mkdirSync(path.join(USER, 'worlds'), { recursive: true }); fs.writeFileSync(path.join(USER, 'worlds', `${W.LORE}.json`), JSON.stringify({ entries: W.ENTRIES }, null, 4));
const had = fs.existsSync(path.join(USER, 'extensions')) ? fs.readdirSync(path.join(USER, 'extensions')) : [];
fs.rmSync(DATA, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'addons', 'copilot'), path.join(DATA, 'extensions', 'copilot'), { recursive: true, filter: src => !/[\\/](user|downloads)$|data\.json$/.test(src) });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, sillytavernPath: CLONE, desktopExtensions: { copilot: true }, plus: true, performance: { mode: 'off', custom: {} } }));

let a, P, Q, files = [];
const waitFor = async (fn, ms = 15000) => { let r; for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { r = await fn().catch(() => null); if (r) return r; } return r; };
const call = (name, ...args) => Q.ev(`await desktopPanel.invoke(${[name, ...args].map(x => JSON.stringify(x ?? null)).join(', ')})`);
const TAB = { kind: 'main', folder: CLONE }, now = async () => (await call('state', TAB)).current?.messages || [];
const idle = async () => { for (let quiet = 0; quiet < 3;) { await sleep(700); const s = await call('state', TAB).catch(() => ({ busy: true })); if (s.busy?.asksKind === 'reply') { log('  allows a test reply'); await call('allowTest', true); } quiet = s.busy ? 0 : quiet + 1; } };
// (agents.mjs: the agent gave up)
setInterval(() => { if (fs.existsSync(path.join(SEAT, 'stop'))) { log('BROKE OFF: the agent gave up.'); fs.writeFileSync(path.join(SEAT, 'over'), '1'); a?.quit().finally(() => { tidy(); log('OVER'); process.exit(1); }); fs.rmSync(path.join(SEAT, 'stop')); } }, 2000).unref();
const tidy = () => { back(); fs.rmSync(path.join(USER, 'worlds', `${W.LORE}.json`), { force: true }); for (const f of fs.existsSync(path.join(USER, 'extensions')) ? fs.readdirSync(path.join(USER, 'extensions')) : []) if (!had.includes(f)) fs.rmSync(path.join(USER, 'extensions', f), { recursive: true, force: true }); };
let waiting = 0;
// What a user does with an answer: keeps the notes, applies the cards, picks the first choice.
async function react(from) {
    for (let round = 0; round < 14; round++) {
        const fresh = (await now()).slice(from), cards = fresh.flatMap(m => m.proposals || []).filter(x => x.state === 'pending'), ask = fresh.at(-1)?.ask;
        for (const r of fresh.flatMap(m => m.remembered || [])) if (r.state === 'held') log(`  keeps the note: ${JSON.stringify(await call('rememberSave', r.key)).slice(0, 120)}`);
        if (cards.length) for (const r of await call('applyAll', cards.map(c => c.id))) if (!r.ok) { const own = (/own click/.test(r.error || '') || (round && /not part of what you asked/.test(r.error || ''))) ? /* (after an answer it picked, a user clicks that card) */ await call('apply', r.id).catch(e => ({ ok: false, error: e.message })) : r; if (!own.ok) { waiting++; log(`  NOT APPLIED: ${own.error}`); } }
        if (cards.length) { log(`  applied ${cards.length} card(s): ${cards.map(c => c.op).join(', ')}`); for (const c of cards.filter(x => x.op === 'install_extension')) await call('buildReload', c.id).catch(e => log(`  (reload: ${e.message})`)); if (cards.some(c => c.op === 'install_extension')) await ready(); }
        // (with a plan, or after one that couldn't be applied, the app goes on by itself)
        if (cards.length) { const n1 = (await now()).length; await sleep(800); await idle(); if ((await now()).length > n1) { from = n1; continue; } }
        const last = (await now()).at(-1), open = ((await call('state', TAB)).steps || []).some(s => ['todo', 'doing'].includes(s.state));
        let t; if (ask) { log(`  picks: ${ask.choices?.[0]}`); await call('answer', ask.question, ask.choices?.[0] || W.QUESTION); } else if (open && cards.length) { log('  presses Continue'); await call('goOn'); }
        else if (last?.limit || last?.failedBy) { log('  presses Continue (it had stopped)'); t = last.limit ? 'goOn' : 'carryOn'; await call(t); } else if (!cards.length && round < 2 && /\?\s*$/.test(last?.content || '')) { log(`  answers: ${W.QUESTION}`); await call('send', W.QUESTION); } else { const n1 = (await now()).length; await idle(); if ((await now()).length === n1) return; }
        from = (await now()).length - 1; await idle();
    }
}
const ready = async () => { P = await a.page('localhost:8123/', 240); await waitFor(() => P.ev(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0`), 90000); await sleep(1500); };
try {
    a = await launch({ name: 'seat-app', keep: true }); await a.launcher.ev(`await D.startServer(); 'ok'`); await ready();
    files = await addPeople(P, CLONE, [{ name: W.CHARACTER.name, avatar: '#2b6f77' }]);
    await P.ev(`await (async () => { const c = SillyTavern.getContext(), f = ${JSON.stringify(files[0])}, d = ${JSON.stringify(W.CHARACTER)};
        await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar: f, description: d.description, first_mes: d.first_mes, data: { description: d.description, first_mes: d.first_mes, extensions: { world: ${JSON.stringify(W.LORE)} } } }) });
        await c.getCharacters(); await (await import('/scripts/world-info.js')).updateWorldInfoList?.(); await c.selectCharacterById(SillyTavern.getContext().characters.findIndex(x => x.avatar === f));
        const pm = c.getPresetManager('openai'); await pm.selectPreset(pm.findPreset(${JSON.stringify(W.PRESET_NAME)})); return 'ok'; })()`);
    await waitFor(() => P.ev(`SillyTavern.getContext().chat.length > 0`));
    await P.ev(`await (async () => { const c = SillyTavern.getContext(), t0 = Date.now() - 1e8; c.chat.splice(1); ${JSON.stringify(W.messages())}.forEach((m, i) => { const send_date = new Date(t0 + i * 60000).toISOString(), x = { name: m.user ? c.name1 : c.name2, is_user: m.user, is_system: false, send_date, mes: m.text, extra: {} }; if (!m.user) Object.assign(x, { swipes: [m.text], swipe_id: 0, swipe_info: [{ send_date, extra: {} }] }); c.chat.push(x); }); await c.saveChat(); await c.printMessages(); c.saveSettingsDebounced(); return c.chat.length; })()`);
    // The chat's AI: made up too, at the same program.
    await P.ev(`await (async () => { const o = (await import('/scripts/openai.js')).oai_settings, set = (q, v, e) => { const x = document.querySelector(q); if (x) { x.value = v; $(x).trigger(e); } }; $('#main_api').val('openai').trigger('change'); set('#chat_completion_source', 'custom', 'change'); o.custom_url = 'http://127.0.0.1:${PORT}/chat/v1'; set('#custom_api_url_text', o.custom_url, 'input'); o.custom_model = 'story-model'; set('#custom_model_id', 'story-model', 'input'); $('#api_button_openai').trigger('click'); return 'ok'; })()`);
    log(`the chat's AI: ${await waitFor(() => P.ev(`SillyTavern.getContext().onlineStatus !== 'no_connection' && SillyTavern.getContext().getChatCompletionModel()`), 20000)}`);
    await sleep(2000);
    await (await a.page('stbar.html')).ev(`bar.action('side-panel', { id: 'copilot' }); 'ok'`); Q = await a.page('copilot/panel.html');
    await waitFor(async () => (await call('state', TAB)).available);
    const own = await call('ownSave', { source: 'custom', url: `http://127.0.0.1:${PORT}/v1`, name: 'Seat' });
    await call('ownPick', own.id, 'seat', { context: 1048576, reply: 64000, tools: true }); await call('ownTune', own.id, 'seat', { context: CONTEXT, reply: 32000 }); await call('setOption', 'tools', true); await call('setOption', 'tier', 'full'); /* (an address on this PC counts as a small model else) */ await call('setOption', 'internet', false); if (arg('compact')) await call('setOption', 'compactAt', Number(arg('compact'))); if (process.argv.includes('--auto')) await call('setOption', 'autoApply', true);
    log('READY');
    for (const [i, text] of W.SAYS.entries()) {
        if (ONLY && !ONLY.includes(i + 1)) continue;
        const from = (await now()).length, k = n, t0 = Date.now();
        log(`\n#${i + 1} THE USER: ${text}`); await idle(); await call('send', text); await idle(); await react(from);
        const fresh = (await now()).slice(from), bad = fresh.flatMap(m => m.dropped || []);
        log(`  ${n - k} requests, ${Math.round(sizes.slice(k).reduce((x, s) => x + s.chars, 0) / 4000)}k tokens sent, the largest ${Math.round(Math.max(0, ...sizes.slice(k).map(s => s.chars)) / 4000)}k, ${Math.round((Date.now() - t0) / 1000)} s`);
        { const u = (await call('state', TAB)).current?.summary; if (u?.at > t0) log(`  A SUMMARY WAS WRITTEN (up to message ${u.upTo}, ${u.notes?.length || 0} characters of notes)`); }
        for (const d of bad) log(`  REFUSED: ${d.error}`); for (const m of fresh) { if (m.error) log(`  ERROR: ${m.error}`); if (m.limit) log(`  STOPPED: ${m.note}`); for (const s of m.summary || []) if (/error|too much|couldn't|stopped/i.test(s)) log(`  LOOK-UP: ${s}`); }
        log(`  ITS LAST WORDS: ${fresh.findLast(m => m.role === 'assistant' && m.content)?.content?.slice(0, 1500)}`);
    }
    // ---- what is true now ----
    const s = await call('record').catch(() => ''); if (s) log(`\nA SUMMARY STANDS FOR THE OLDER MESSAGES (${s.length} characters)`);
    await sleep(2000); const mem = await call('memory');
    const end = await P.ev(`await (async () => { const c = SillyTavern.getContext(), o = (await import('/scripts/openai.js')).oai_settings, l = await (await fetch('/api/worldinfo/get', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ name: ${JSON.stringify(W.LORE)} }) })).json();
        const order = o.prompt_order.find(x => x.character_id === 100001)?.order || [], on = new Map(order.map(x => [x.identifier, x.enabled])), form = document.querySelector('#send_form'), near = [...document.querySelectorAll('#form_sheld *, #sheld > *')].filter(e => e.children.length < 6 && /\\d+\\s*words?/i.test(e.innerText || '') && !e.closest('#chat') && e.checkVisibility()).map(e => e.innerText.trim());
        return { prompts: o.prompts.map(p => ({ identifier: p.identifier, name: p.name, content: p.content || '', enabled: !!on.get(p.identifier) })), entries: l.entries, extension: near[0] || '', temperature: o.temp_openai, context: o.openai_max_context }; })()`);
    const result = W.score({ ...end, waiting, notes: (mem.user?.lines?.length || 0) + (mem.setup?.lines?.length || 0) });
    log(''); for (const [what, ok, how = ''] of result) log(`${ok ? 'YES' : 'NO '}  ${what}${how ? `  (${how})` : ''}`);
    log(`\n${result.filter(r => r[1]).length} of ${result.length}; ${n} requests, ${Math.round(sizes.reduce((x, s) => x + s.chars, 0) / 4000)}k tokens sent`);
    fs.writeFileSync(path.join(SEAT, 'session.json'), JSON.stringify(await now(), null, 1));
} catch (e) { log(`BROKE OFF: ${e.stack || e}`); process.exitCode = 1; } finally {
    fs.writeFileSync(path.join(SEAT, 'over'), '1');
    try { await removePeople(P, files); } catch { /* gone */ }
    await a?.quit(); server.closeAllConnections(); server.close(); tidy();
    log('OVER');
}
