// How fast is SillyTavern in the app with long chats? Runs on a throwaway clone only.
//   Set ST_CLONE (and ST_RUNS; see tests/README.md):
//   node tests\perf\bench.mjs --messages 1000 --name base [--switches "--x --y"] [--css file] [--all] [--node "--max-old-space-size=8192"] [--presets N] [--throttle 4] [--context 64000]
//   node tests\perf\bench.mjs --compare base smooth     table from two saved runs
//   (--plus: with SillyTavern+ on)
//   node tests\perf\bench.mjs --quick                  1000 messages, checks the Batch 12 limits; exit 1 when one fails
// Times are ms; "long" = time the page was blocked (tasks over 50 ms).
// Results: <ST_PERF_RUNS>\perf\<name>.json (default: ST-Desktop\.test-runs, on the SSD). ST_EXE tests a built app.
import fs from 'fs';
import path from 'path';
import { arg, has, RUNS, RESULTS, CLONE, requireClone, judge } from './common.mjs';
import { chat, text, random } from './make-chat.mjs';

const ROWS = [
    ['start to ready', 'startToReady'],
    ['page DOM loaded', 'load.dom'],
    ['settings/get done', 'load.settingsGet'],
    ['open chat', 'openChat.ms'],
    ['open chat: longest block', 'openChat.longest'],
    ['save chat', 'saveChat.ms'],
    ['save settings', 'saveSettings.ms'],
    ['prompt, first', 'prompt1.ms'],
    ['prompt, again', 'prompt2.ms'],
    ['streamed reply', 'turn.ms'],
    ['typing, 100 shown', 'typing.ms'],
    ['scrolling, 100 shown', 'scrolling.ms'],
    ['edit message', 'edit.ms'],
    ['show all: total', 'showAll.ms'],
    ['show all: longest block', 'showAll.longest'],
    ['typing, all shown', 'typingAll.ms'],
    ['typing, all shown (p95)', 'typingAll.p95'],
    ['scrolling, all shown', 'scrollingAll.ms'],
    ['streamed reply, all shown', 'turnAll.ms'],
];

if (has('compare')) {
    const i = process.argv.indexOf('--compare'), A = process.argv[i + 1], B = process.argv[i + 2];
    if (!A || !B) { console.log('Usage: node tests\\perf\\bench.mjs --compare <name> <name>'); process.exit(1); }
    const read = name => {
        for (const p of [name, path.join(RESULTS, name), path.join(RESULTS, `${name}.json`)]) {
            if (fs.existsSync(p) && fs.statSync(p).isFile()) return JSON.parse(fs.readFileSync(p, 'utf8'));
        }
        return null;
    };
    const a = read(A), b = read(B);
    for (const [name, r] of [[A, a], [B, b]]) if (!r) { console.log(`No result for "${name}" in ${RESULTS}`); process.exit(1); }
    const get = (o, k) => k.split('.').reduce((x, p) => x?.[p], o);
    const show = v => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : '—');
    const change = (x, y) => {
        if (typeof x !== 'number' || typeof y !== 'number' || x === 0) return '—';
        const p = Math.round((y - x) / x * 100);
        return `${p > 0 ? '+' : ''}${p}%`;
    };
    console.log(`${'metric'.padEnd(28)} ${String(a.name || A).slice(0, 10).padStart(10)} ${String(b.name || B).slice(0, 10).padStart(10)} ${'change'.padStart(7)}`);
    for (const [label, key] of ROWS) {
        const x = get(a, key), y = get(b, key);
        if (x === undefined && y === undefined) continue;
        console.log(`${label.padEnd(28)} ${show(x).padStart(10)} ${show(y).padStart(10)} ${change(x, y).padStart(7)}`);
    }
    process.exit(0);
}

requireClone();
process.env.ST_RUNS = RUNS;
const { launch, sleep } = await import('../app/lib.mjs');
const { start: fakeModel } = await import('../copilot/fake-model.mjs');

const QUICK = has('quick');
const N = +arg('messages', 1000), NAME = arg('name', QUICK ? 'quick' : 'base'), CARD = `Bench ${N}`, USER = path.join(CLONE, 'data', 'default-user');
const SMOOTH = arg('smooth', 'on'), PLUS = has('plus'); // --plus: with SillyTavern+ on
const out = { name: NAME, messages: N, quick: QUICK, smooth: SMOOTH, plus: PLUS, switches: arg('switches', ''), node: arg('node', ''), css: arg('css', ''), at: new Date().toISOString() };
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; let r; while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await sleep(100); } return r; };
if (out.node) process.env.NODE_OPTIONS = out.node;

// presets, as many people have them
const presets = +arg('presets', 0), PDIR = path.join(USER, 'OpenAI Settings');
for (let i = 0; i < presets; i++) { const p = JSON.parse(fs.readFileSync(path.join(CLONE, 'default', 'content', 'presets', 'openai', 'Default.json'), 'utf8')); (p.prompts || []).push({ identifier: `x${i}`, name: 'Extra', role: 'system', content: text(4000, random(i)) }); fs.writeFileSync(path.join(PDIR, `Bench preset ${String(i).padStart(3, '0')}.json`), JSON.stringify(p)); }

const fake = QUICK ? null : await fakeModel({ port: 20130 });
const t0 = Date.now();
const a = await launch({ name: `bench-${NAME}`, before: out.switches ? out.switches.split(' ') : [], settings: { ...(SMOOTH === 'off' && { performance: { mode: 'off', custom: {} } }), ...(PLUS && { plus: true }) } });
try {
    const s0 = Date.now();
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true`), 120000);
    out.startToReady = Date.now() - s0;
    await sleep(QUICK ? 500 : 3000);
    // Bring the SillyTavern window to the front. Chromium's native occlusion keeps
    // a covered page hidden (no frames, no long tasks), so minimize + restore it.
    if (await P.ev(`document.visibilityState`) !== 'visible') {
        await a.main.ev(`const { BaseWindow } = require('electron'); for (const w of BaseWindow.getAllWindows()) if (w.getTitle() !== 'SillyTavern Desktop') w.minimize(); 'ok'`).catch(() => {});
        await sleep(500);
        await a.main.ev(`const { BaseWindow } = require('electron'); for (const w of BaseWindow.getAllWindows()) if (w.getTitle() !== 'SillyTavern Desktop') { w.setAlwaysOnTop(true); w.restore(); w.show(); w.moveTop(); w.focus(); } 'ok'`).catch(() => {});
        await sleep(1000);
        await a.main.ev(`const { BaseWindow } = require('electron'); for (const w of BaseWindow.getAllWindows()) if (w.getTitle() !== 'SillyTavern Desktop') w.setAlwaysOnTop(false); 'ok'`).catch(() => {});
        await sleep(300);
    } else {
        await a.main.ev(`const { BaseWindow } = require('electron'); for (const w of BaseWindow.getAllWindows()) if (w.getTitle() !== 'SillyTavern Desktop') { w.show(); w.moveTop(); w.focus(); } 'ok'`).catch(() => {});
    }
    if (out.css) await P.ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(fs.readFileSync(out.css, 'utf8'))}; document.head.append(s); return 'ok'; })()`);
    if (+arg('throttle', 1) > 1) { out.throttle = +arg('throttle', 1); await P.send('Emulation.setCPUThrottlingRate', { rate: out.throttle }); }
    out.load = await P.ev(`(() => { const n = performance.getEntriesByType('navigation')[0], r = performance.getEntriesByType('resource'); return { ttfb: Math.round(n.responseStart), dom: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), files: r.length, kb: Math.round(r.reduce((s, x) => s + (x.transferSize || 0), 0) / 1024), settingsGet: Math.round(r.find(x => /settings.get/.test(x.name))?.responseEnd || 0), charsAll: Math.round(r.find(x => /characters.all/.test(x.name))?.responseEnd || 0) }; })()`);
    // the card and its chat, written while nothing has it open
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); if (!c.characters.some(x => x.name === '${CARD}')) { await fetch('/api/characters/create', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ ch_name: '${CARD}', file_name: '${CARD}', description: 'A card for speed tests.', first_mes: 'Hello.' }) }); await c.getCharacters(); } return 'ok'; })()`);
    const file = await P.ev(`SillyTavern.getContext().characters.find(x => x.name === '${CARD}').chat`);
    const dir = path.join(USER, 'chats', CARD);
    fs.mkdirSync(dir, { recursive: true });
    const made = chat({ messages: N, user: 'User', char: CARD, seed: N });
    fs.writeFileSync(path.join(dir, `${file}.jsonl`), made);
    out.chatMB = +(made.length / 1048576).toFixed(2);
    // watch what blocks the page, and the frames
    await P.ev(`(() => { window.bench = { long: [], frames: [], rec: false }; new PerformanceObserver(l => { for (const e of l.getEntries()) bench.long.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] });
        let last = 0; const f = t => { if (bench.rec && last) bench.frames.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
        bench.paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
        bench.run = async fn => { const t = performance.now(); bench.frames = []; bench.rec = true; let error = ''; try { await fn(); } catch (e) { error = String(e); } const js = performance.now() - t; await bench.paint(); await bench.paint(); bench.rec = false; const end = performance.now(); await new Promise(r => setTimeout(r, 60));
            const long = bench.long.filter(([s, d]) => s + d > t && s < end); const fr = [...bench.frames].sort((x, y) => x - y);
            return { ms: Math.round(end - t), js: Math.round(js), long: Math.round(long.reduce((n, [, d]) => n + d, 0)), longest: Math.round(Math.max(0, ...long.map(x => x[1]))), frames: fr.length, p95: fr.length ? +fr[Math.floor(fr.length * 0.95)].toFixed(1) : 0, worst: fr.length ? +fr.at(-1).toFixed(1) : 0, ...(error ? { error } : {}) }; };
        return 'ok'; })()`);
    const run = async (name, code) => { out[name] = await P.ev(`await bench.run(async () => { const c = SillyTavern.getContext(), S = await import('/script.js'); ${code} })`).catch(e => ({ error: String(e.message || e).slice(0, 200) })); console.log(name.padEnd(16), JSON.stringify(out[name])); await sleep(700); };
    const typing = `const t = document.querySelector('#send_textarea'); for (let i = 0; i < 40; i++) { t.value += 'word '; t.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => requestAnimationFrame(r)); } t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true }));`;
    const scrolling = `const e = document.querySelector('#chat'); e.scrollTop = e.scrollHeight; for (let i = 0; i < 120; i++) { e.scrollTop -= 160; await new Promise(r => requestAnimationFrame(r)); }`;

    if (has('all')) await P.ev(`(await import('/scripts/power-user.js')).power_user.chat_truncation = 0; 'ok'`);
    const pick = `await c.selectCharacterById(c.characters.findIndex(x => x.name === '${CARD}'));`;
    await run('openChat', pick);
    out.inChat = await P.ev(`SillyTavern.getContext().chat.length`);
    out.drawn = await P.ev(`document.querySelectorAll('#chat .mes').length`);

    // With the smooth part on, "Show all" is the app's own control (pieces of 25,
    // progress, Stop); with it off, SillyTavern's raw call, as a control.
    const showAll = `const host = document.querySelector('#show_more_messages > [data-stdesk-part="smooth"]');
        if (host && host.shadowRoot) {
            const all = host.shadowRoot.querySelector('button.all');
            if (all && !all.disabled) {
                all.click();
                for (let i = 0; i < 4000; i++) {
                    await new Promise(r => setTimeout(r, 10));
                    const b = document.querySelector('#show_more_messages');
                    if (!b) break;
                    const h = b.querySelector('[data-stdesk-part="smooth"]');
                    const busy = h?.shadowRoot?.querySelector('.busy');
                    if (!busy || busy.hidden) break;
                }
                await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
            } else { await S.showMoreMessages(100000); }
        } else { await S.showMoreMessages(100000); }`;

    if (QUICK) {
        await run('showAll', showAll);
        await run('typingAll', typing);
        await run('scrollingAll', scrolling);
    } else {
        await run('saveChat', `await c.saveChat();`);
        await run('saveChat2', `await c.saveChat();`);
        await run('saveSettings', `await S.saveSettings();`);
        await P.ev(`await (async () => { const c = SillyTavern.getContext(), s = c.chatCompletionSettings; s.chat_completion_source = 'custom'; s.custom_url = '${fake.url}'; s.custom_model = 'fake-model'; s.stream_openai = true; s.openai_max_context = ${+arg('context', 64000)}; s.openai_max_tokens = 1000; (await import('/script.js')).setOnlineStatus?.('Valid'); return 'ok'; })()`);
        // the prompt: built twice (the token counts are kept after the first time)
        await run('prompt1', `await c.generate('normal', {}, true);`);
        await run('prompt2', `await c.generate('normal', {}, true);`);
        // a whole turn: the user's message, the prompt, 400 pieces of streamed text, the save
        fake.reply({ text: text(800, random(99)), chunks: 400, delayMs: 8 });
        const before = fake.requests.length;
        const wait = (async () => { const t = Date.now(); while (fake.requests.length === before && Date.now() - t < 60000) await sleep(5); return Date.now() - t; })();
        const turn = run('turn', `document.querySelector('#send_textarea').value = 'And then?'; await c.generate('normal');`);
        out.sendToRequest = await wait;
        await turn;
        console.log('sendToRequest', out.sendToRequest);
        await sleep(1500);
        // typing, scrolling, the big drawers
        await run('typing', typing);
        await run('scrolling', scrolling);
        for (const [k, sel] of [['drawerPresets', '#leftNavDrawerIcon'], ['drawerCards', '#rightNavDrawerIcon']]) { await run(k, `document.querySelector('${sel}').click(); await new Promise(r => setTimeout(r, 350));`); await run(`${k}Shut`, `document.querySelector('${sel}').click(); await new Promise(r => setTimeout(r, 350));`); }
        await run('edit', `const m = document.querySelector('#chat .mes.last_mes'); m.querySelector('.mes_edit').click(); await new Promise(r => setTimeout(r, 50)); m.querySelector('.mes_edit_done').click();`);
        await run('showAll', showAll);
        await run('scrollingAll', scrolling);
        await run('typingAll', typing);
        fake.reply({ text: text(800, random(98)), chunks: 400, delayMs: 8 });
        await run('turnAll', `document.querySelector('#send_textarea').value = 'And then?'; await c.generate('normal');`);
        out.heapMB = await P.ev(`Math.round(performance.memory.usedJSHeapSize / 1048576)`);
        out.nodes = await P.ev(`document.getElementsByTagName('*').length`);
        out.memory = await a.main.ev(`require('electron').app.getAppMetrics().map(m => [m.type, Math.round(m.memory.workingSetSize / 1024)])`).catch(() => null);
    }
    P.close();
} catch (e) { out.error = String(e.stack || e).slice(0, 400); console.log(out.error); } finally {
    await a.quit();
    if (fake) await fake.close();
    if (fs.existsSync(PDIR)) for (const f of fs.readdirSync(PDIR)) if (/^Bench preset/.test(f)) fs.rmSync(path.join(PDIR, f));
    fs.mkdirSync(RESULTS, { recursive: true });
    // the limits: always printed; they fail the run (exit code 1) in --quick
    if (out.typingAll || out.scrollingAll || out.showAll) {
        out.limits = judge(out);
        for (const c of out.limits) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  -> ${c.info}`);
        if (QUICK && out.limits.some(c => !c.ok)) process.exitCode = 1;
    }
    fs.writeFileSync(path.join(RESULTS, `${NAME}.json`), JSON.stringify(out, null, 1));
    console.log('total', Math.round((Date.now() - t0) / 1000), 's', JSON.stringify({ ready: out.startToReady, mb: out.chatMB, inChat: out.inChat, drawn: out.drawn, heap: out.heapMB, nodes: out.nodes }));
}
