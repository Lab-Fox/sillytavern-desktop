// How long from a click until the picture changes (Batch 29), with heavy made-up data: 211 lorebook entries, 172 prompts, 200 regexes, 40 long messages.
//   node tests/app/snap.mjs [--trace] [--plain] [--only <word>]     --trace: what the time goes to; --plain: SillyTavern+ off, for comparison (no limits)
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Alone on the PC: other tests beside it make it slower.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const has = x => process.argv.includes(x), PLAIN = has('--plain'), TRACE = has('--trace'), ONLY = has('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
// At most: ms (the middle of the clicks; the picture comes every 16 ms, a click that does nothing takes 40-50 here), style and
// layout work, after (work that blocks the page later). Before Batch 29: panels 88-120 and 33-38 of style, choosing 112 and 55 of layout.
const PANEL = { ms: 88, style: 15, see: 90 }, LIMITS = {
    'open characters': PANEL, 'open persona': PANEL, 'open lorebooks': PANEL, 'open extensions': { ...PANEL, ms: 104 }, 'open settings': PANEL, 'close a panel': { ms: 72, style: 15 }, 'from one panel to the next': PANEL, 'open the AI panel': { ms: 88, style: 15 },
    'prompt editor: choose another': { ms: 72, layout: 15 }, 'prompt editor: switch one': { ms: 80, late: 60 }, 'prompt editor: What is sent': { ms: 120 }, 'edit a message': { ms: 72, style: 15 }, '⋯ of a message': { ms: 72 },
};
skipWelcome(CLONE);
const putBack = keepClone(CLONE); // settings.json, and the chat it fills with long texts
const USER = path.join(CLONE, 'data', 'default-user'), SET = path.join(USER, 'settings.json'), WORLD = path.join(USER, 'worlds', 'Snap test.json'), PRE = path.join(USER, 'OpenAI Settings', 'Snap test.json'), saved = fs.readFileSync(SET);
const words = n => Array.from({ length: n }, (_, i) => ['lantern', 'harbour', 'quiet', 'the', 'storm', 'walks', 'old', 'and', 'bridge', 'silver'][(i * 7 + n) % 10]).join(' ');
const entries = {}; for (let i = 0; i < 211; i++) entries[i] = { uid: i, key: [`key${i}`], keysecondary: [], comment: `A place in the harbour ${i}`, content: words(120), constant: i % 3 === 0, vectorized: false, selective: true, selectiveLogic: 0, addMemo: true, order: 100, position: i % 2 ? 1 : 4, disable: i % 9 === 0, probability: 100, useProbability: true, depth: 4, group: '', groupOverride: false, groupWeight: 100, role: 0, displayIndex: i };
fs.writeFileSync(WORLD, JSON.stringify({ entries }));
const base = JSON.parse(fs.readFileSync(path.join(CLONE, 'default', 'content', 'presets', 'openai', 'Default.json'), 'utf8'));
const extra = Array.from({ length: 160 }, (_, i) => ({ identifier: `snap-${i}`, name: `Prompt ${i}`, role: 'system', content: `# Heading ${i}\n<rules>\n${Array.from({ length: 6 + i % 40 }, (_, k) => `- **${k}** ${words(18)} {{user}}`).join('\n')}\n</rules>`, system_prompt: false, marker: false, injection_position: 0 }));
base.openai_max_context = 200000; base.max_context_unlocked = true;
base.prompts.push(...extra); for (const o of base.prompt_order) o.order.push(...extra.map((p, i) => ({ identifier: p.identifier, enabled: i % 2 === 0 })));
base.extensions = { regex_scripts: Array.from({ length: 200 }, (_, i) => ({ id: `snap-rx${i}`, scriptName: `Regex ${i}`, findRegex: `/<tag${i}>([\\s\\S]*?)<\\/tag${i}>/g`, replaceString: '$1', trimStrings: [], placement: [2], disabled: i % 3 === 0, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null })) };
fs.writeFileSync(PRE, JSON.stringify(base));
// (extensions of other tests stay off: their work isn't ours)
// Personas with long texts, and SillyTavern's thumbnails off: as on the user's install
const FACES = path.join(USER, 'User Avatars'), face = fs.readdirSync(path.join(USER, 'characters')).find(f => f.endsWith('.png')), mine = Array.from({ length: 10 }, (_, i) => `snap-${i}.png`);
fs.mkdirSync(FACES, { recursive: true }); for (const f of mine) fs.copyFileSync(path.join(USER, 'characters', face), path.join(FACES, f));
process.env.SILLYTAVERN_THUMBNAILS_ENABLED = 'false';
{ const s = JSON.parse(saved); s.extension_settings.disabledExtensions = ['third-party/NemoPresetExt', 'third-party/preset-cards'];
  for (const [i, f] of mine.entries()) { (s.power_user.personas ||= {})[f] = `Snap persona ${i}`; (s.power_user.persona_descriptions ||= {})[f] = { description: words(2600), position: 0 }; }
  fs.writeFileSync(SET, JSON.stringify(s, null, 4)); }

const K = 'window.__stDesktopPageKit.parts', SR = p => `document.querySelector('[data-stdesk-part="${p}"]')?.shadowRoot`;
let a, P; const times = {};
const until = async (e, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => false)) return true; return false; };
const mid = l => [...l].sort((x, y) => x - y)[l.length >> 1];

// What the trace says about one click: the kinds of work, and the functions that ran longest.
async function traced(run) {
    await P.ev(`window.__trace = []; 'ok'`);
    await P.send('Profiler.enable'); await P.send('Profiler.setSamplingInterval', { interval: 200 }); await P.send('Profiler.start');
    await run();
    const { profile } = (await P.send('Profiler.stop')).result, by = new Map(), node = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
    for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
    const total = new Map();
    profile.samples.forEach((id, i) => { const dt = (profile.timeDeltas[i] || 0) / 1000, seen = new Set(); for (let x = id; x; x = parent.get(x)) { const f = node.get(x).callFrame, k = `${f.functionName || '(nameless)'} ${f.url.split('/').pop().slice(0, 40)}:${f.lineNumber + 1}`; if (seen.has(k)) continue; seen.add(k); total.set(k, (total.get(k) || 0) + dt); } const f = node.get(id).callFrame, k = `${f.functionName || '(nameless)'} ${f.url.split('/').pop().slice(0, 40)}:${f.lineNumber + 1}`; by.set(k, (by.get(k) || 0) + dt); });
    const top = m => [...m].filter(([k]) => !/^\((root|idle|program)\)/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, v]) => `${v.toFixed(1)} ${k}`);
    return { self: top(by), all: top(total) };
}

// Which elements get new styles at one click, why, and which rules cost the most (Chromium's own trace; the browser's endpoint has it)
async function styles(which) {
    const port = new URL((await a.list())[0].webSocketDebuggerUrl).port, v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), s = new WebSocket(v.webSocketDebuggerUrl), ev = []; let id = 0, done; const wait = new Map();
    await new Promise(r => { s.onopen = r; }); s.onmessage = m => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d); if (d.method === 'Tracing.dataCollected') ev.push(...d.params.value); if (d.method === 'Tracing.tracingComplete') done(); };
    const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); s.send(JSON.stringify({ id, method, params })); });
    const L = SR('layout'), go = { settings: `${L}.querySelector('[data-guide="layout-open-settings"]').click()`, close: `${L}.querySelector('.ptitle.left .close').click()`, edit: `document.querySelector('#chat .last_mes .mes_edit').click()` };
    for (const w of which.split(',')) {
        ev.length = 0; await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking', 'disabled-by-default-blink.debug', 'blink.debug'] } });
        await P.ev(`${go[w]}; 'ok'`); await sleep(700); const end = new Promise(r => { done = r; }); await send('Tracing.end'); await end;
        const st = ev.filter(e => e.name === 'UpdateLayoutTree' && e.dur > 1000); console.log(`\n## ${w}: ${st.map(e => `${(e.dur / 1000).toFixed(1)} ms for ${e.args.elementCount} elements`).join(', ')}`);
        const inv = new Map(); for (const e of ev) if (/Invalidat|ScheduleStyleRecalc/.test(e.name)) { const d = e.args.data || {}, k = [e.name, d.nodeName, d.reason, d.extraData, d.changedClass, d.changedAttribute, d.invalidationSet && 'set'].filter(Boolean).join(' '); inv.set(k, (inv.get(k) || 0) + 1); } console.log([...inv].sort((x, y) => y[1] - x[1]).slice(0, 22).map(([k, n]) => `  ${n} x ${k.slice(0, 200)}`).join('\n'));
        { const why = new Map(); for (const e of ev) { const d = e.args.data; if (/^StyleInvalidator/.test(e.name) && /tagName/.test(d.reason)) { const k = JSON.stringify(d.selectors || d.invalidationList || d.extraData || Object.keys(d)).slice(0, 420); why.set(k, (why.get(k) || 0) + 1); } } console.log([...why].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `  by tag ${n} x ${k}`).join('\n')); }
        const sel = new Map(); for (const e of ev) if (e.name === 'SelectorStats') for (const q of e.args.selector_stats?.selector_timings || []) { const r = sel.get(q.selector) || [0, 0, 0]; r[0] += q['elapsed (us)']; r[1] += q.match_attempts; r[2] += q.match_count; sel.set(q.selector, r); } console.log([...sel].sort((x, y) => y[1][0] - x[1][0]).slice(0, 16).map(([k, r]) => `  ${(r[0] / 1000).toFixed(2)} ms, tried ${r[1]}, fits ${r[2]}: ${k.slice(0, 170)}`).join('\n'));
    }
    s.close();
}

// A real click; ms until the picture after it (Event Timing), and the work in the time after it.
// there: what must be in sight (see); its time goes from the press of the button to the picture that has it.
async function tap(name, el, { n = 5, wait = 650, before = '', there = '' } = {}) {
    if (ONLY && !name.includes(ONLY)) return;
    const ms = [], late = [], see = [], part = { script: 0, style: 0, layout: 0 }, met = async () => Object.fromEntries((await P.send('Performance.getMetrics')).result.metrics.map(m => [m.name, m.value]));
    for (let i = 0; i < n; i++) {
        if (before) { await P.ev(`${before}; 'ok'`); await sleep(400); }
        const target = typeof el === 'function' ? el(i) : el;
        const at = await P.ev(`(e => { if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(${target})`).catch(() => null);
        if (!at) { times[name] = null; return; }
        await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1] }); await sleep(120);
        await P.ev(`window.__t = { ev: 0, late: 0 }; window.__po?.disconnect(); window.__po = new PerformanceObserver(l => { for (const e of l.getEntries()) { if (e.entryType === 'event') __t.ev = Math.max(__t.ev, e.duration); else __t.late += e.duration; } }); __po.observe({ type: 'event', durationThreshold: 16 }); __po.observe({ type: 'longtask' }); window.__see = 0;
            window.addEventListener('pointerdown', e => { const t0 = e.timeStamp, there = () => { try { return ${there ? (typeof there === 'function' ? there(i) : there) : 'false'}; } catch { return false; } }, look = () => { if (there()) requestAnimationFrame(t => { __see = t - t0; }); else if (performance.now() - t0 < 600) requestAnimationFrame(look); }; requestAnimationFrame(look); }, { once: true, capture: true }); 'ok'`);
        const m0 = await met(), go = async () => { for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 }); await sleep(wait); };
        if (TRACE && i === n - 1) { const t = await traced(go); console.log(`\n### ${name}\nin itself: ${t.self.join('\n   ')}\nwith what it calls: ${t.all.join('\n   ')}`); break; }
        await go();
        const m1 = await met(), t = await P.ev(`({ ...__t, see: __see })`); ms.push(t.ev); if (there) see.push(Math.round(t.see) || 999); late.push(t.late);
        part.script += m1.ScriptDuration - m0.ScriptDuration; part.style += m1.RecalcStyleDuration - m0.RecalcStyleDuration; part.layout += m1.LayoutDuration - m0.LayoutDuration;
    }
    times[name] = { ms: mid(ms), worst: Math.max(...ms), see: there ? mid(see) : '', late: Math.round(mid(late)), ...Object.fromEntries(Object.entries(part).map(([k, x]) => [k, Math.round(x * 1000 / ms.length)])) };
}

try {
    a = await launch({ name: 'snap', settings: { ...TEST_SETTINGS, plus: !PLAIN, performance: { mode: 'auto', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && SillyTavern.getContext().characters.length > 0${PLAIN ? '' : ` && !!${K}?.plus?.panels?.()`}`, 90000);
    await P.send('Performance.enable'); await P.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1040, deviceScaleFactor: 1, mobile: false });
    await openTestChat(P, 40); await sleep(400);
    const long = Array.from({ length: 30 }, () => `*${words(40)}* "${words(20)}"`).join('\n\n');
    await P.ev(`const c = SillyTavern.getContext(); c.chat.forEach((m, i) => { if (i % 2 === 0) { m.mes = ${JSON.stringify(long)}; if (m.swipes) m.swipes[m.swipe_id || 0] = m.mes; } }); await c.saveChat(); await c.reloadCurrentChat(); 'ok'`); await sleep(1500);
    check('the chat is a long one', await P.ev(`document.querySelector('#chat').scrollHeight > 20000`), String(await P.ev(`document.querySelector('#chat').scrollHeight`)));
    await P.ev(`$('#settings_preset_openai option').filter((_, o) => o.textContent === 'Snap test').prop('selected', true).trigger('change'); 'ok'`);
    // (SillyTavern asks whether the regexes of the preset may run)
    if (await until(`!!document.querySelector('dialog[open] .popup-button-ok')`, 5000)) await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`);
    await sleep(3000); check('nothing lies over the page', !await P.ev(`!!document.querySelector('dialog[open]')`));
    if (has('--shot')) fs.writeFileSync(process.argv[process.argv.indexOf('--shot') + 1], Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    if (has('--styles')) { await styles(process.argv[process.argv.indexOf('--styles') + 1]); throw new Error('probe only'); }
    if (has('--probe')) { console.log(JSON.stringify(await P.ev(fs.readFileSync(process.argv[process.argv.indexOf('--probe') + 1], 'utf8')), null, 1)); throw new Error('probe only'); }
    if (PLAIN) {
        for (const [n, s] of [['Characters', '#rightNavHolder'], ['Lorebooks', '#WI-SP-button'], ['Settings', '#user-settings-button'], ['Presets', '#ai-config-button']]) await tap(`open ${n}`, `document.querySelector('${s} .drawer-toggle')`, { n: 6, before: `[...document.querySelectorAll('.openDrawer')].forEach(d => d.closest('.drawer')?.querySelector('.drawer-toggle')?.click())`, there: `document.querySelector('${s} .drawer-content').getBoundingClientRect().height > 300` });
    } else {
        const L = SR('layout'), PE = SR('prompteditor'), rail = g => `${L}.querySelector('[data-guide="layout-open-${g}"]')`, away = `${L}.querySelector('.ptitle.left .close')?.click()`;
        const BOX = { characters: '#right-nav-panel', persona: '#PersonaManagement', lorebooks: '#WorldInfo', extensions: '#rm_extensions_block', settings: '#user-settings-block' }, stands = g => `(r => r.height > 300 && r.width > 200)(document.querySelector('${BOX[g]}').getBoundingClientRect())`;
        for (const g of Object.keys(BOX)) await tap(`open ${g}`, rail(g), { before: away, there: stands(g) });
        // (our own list of characters, with the pictures: SillyTavern's is the usual one since Batch 43)
        await P.ev(`window.__stDesktopPageKit.people.setMode('list'); ${K}.layout.openDrawer('#right-nav-panel'); 'ok'`); await sleep(1200); for (let i = 0; i < 60 && !await P.ev(`[...${SR('people')}.querySelectorAll('.face img')].some(i => i.naturalWidth > 0)`); i++) await sleep(100);
        const pics = await P.ev(`[...${SR('people')}.querySelectorAll('.face img')].map(i => [i.naturalWidth, i.src.slice(0, 5)])`); check('the list of characters shows small copies of the pictures', pics.length > 0 && pics.every(([w]) => w > 20 && w <= 200), JSON.stringify(pics.slice(0, 3)));
        const said = await P.ev(`[...document.querySelectorAll('#user_avatar_block .ch_description')].map(d => d.textContent.length)`); check('the rows of the personas hold no whole texts', said.length > 3 && Math.max(...said) < 400 && await P.ev(`Object.values(SillyTavern.getContext().powerUserSettings.persona_descriptions).some(d => d.description.length > 10000)`), String(said));
        await tap('close a panel', `${L}.querySelector('.ptitle.left .close')`, { before: `${K}.layout.openDrawer('#user-settings-block')` });
        await tap('from one panel to the next', i => rail(i % 2 ? 'lorebooks' : 'settings'), { n: 6, there: i => stands(i % 2 ? 'lorebooks' : 'settings') });
        await tap('open the AI panel', rail('ai'), { before: `document.body.click(); ${away}` });
        await P.ev(`document.body.click(); ${K}.layout.openDrawer('#left-nav-panel'); 'ok'`); await sleep(1200);
        await tap('switch a prompt in the panel', i => `document.querySelector('[data-stdesk-part="promptlist"]').shadowRoot.querySelectorAll('.row .sw')[${12 + i}]`, { wait: 1000 });
        await P.ev(`${away}; ${K}.prompteditor.open(); 'ok'`); await until(`${SR('promptlist')}?.querySelectorAll('.row').length > 100`); await sleep(1500);
        const row = (i, c) => `[...${SR('promptlist')}.querySelectorAll('.row')].find(r => r.dataset.id === 'snap-${i}').querySelector('${c}')`;
        await P.ev(`${row(3, '.name')}.click(); 'ok'`); await sleep(900);
        await tap('prompt editor: choose another', i => row(4 + i, '.name'), { n: 7 });
        await tap('prompt editor: switch one', i => row(5 + i, '.sw'), { wait: 1100 });
        await tap('prompt editor: What is sent', `[...${PE}.querySelectorAll('button')].find(b => b.textContent === 'What is sent')`, { wait: 1200, before: `[...${PE}.querySelectorAll('button')].find(b => b.textContent === 'Text').click()` });
        await P.ev(`${K}.prompteditor.close(); 'ok'`); await sleep(400);
        await tap('edit a message', `document.querySelector('#chat .last_mes .mes_edit')`, { before: `document.querySelector('#chat .last_mes .mes_edit_cancel')?.offsetParent && document.querySelector('#chat .last_mes .mes_edit_cancel').click()` });
        await P.ev(`document.querySelector('#chat .last_mes .mes_edit_cancel')?.click(); 'ok'`); await sleep(400);
        await tap('⋯ of a message', `document.querySelector('#chat .last_mes .extraMesButtonsHint')`, { before: `document.body.click()` });
    }
    console.log(`\n${'click'.padEnd(34)} ${'middle'.padStart(7)} ${'worst'.padStart(6)} ${'after'.padStart(6)} ${'there'.padStart(6)}   script/style/layout`);
    for (const [k, v] of Object.entries(times)) console.log(k.padEnd(34), v ? `${String(v.ms).padStart(7)} ${String(v.worst).padStart(6)} ${String(v.late).padStart(6)} ${String(v.see).padStart(6)}   ${v.script}/${v.style}/${v.layout}` : 'not there');
    if (!PLAIN && !TRACE) for (const [k, max] of Object.entries(LIMITS)) if (k in times) check(`${k}: ${Object.entries(max).map(([w, n]) => `${w} at most ${n}`).join(', ')}`, !!times[k] && Object.entries(max).every(([w, n]) => times[k][w] <= n), JSON.stringify(times[k]));
    P.close();
} catch (e) { check('ran to the end', false, e?.stack || String(e)); } finally { if (a) await a.quit().catch(() => {}); putBack(); fs.rmSync(WORLD, { force: true }); fs.rmSync(PRE, { force: true }); for (const f of mine) fs.rmSync(path.join(FACES, f), { force: true }); }
finish();
