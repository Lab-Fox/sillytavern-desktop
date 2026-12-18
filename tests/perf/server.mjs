// How fast does SillyTavern's server start and answer, with 450 made-up cards
// and 94 presets of 350 KB? Throwaway clone only; data goes to <ST_PERF_RUNS>\perf-server-data (SSD).
//   Set ST_CLONE (and ST_RUNS; see tests/README.md).
//   node tests\perf\server.mjs
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { spawn, execFileSync } from 'child_process';
import { text, random } from './make-chat.mjs';
import { CLONE, RUNS, requireClone } from './common.mjs';

requireClone();
const DATA = path.join(RUNS, 'perf-server-data'), USER = path.join(DATA, 'default-user');
const CACHE = path.join(RUNS, 'perf-node-cache'), sleep = ms => new Promise(r => setTimeout(r, ms));

async function once({ env = {}, args = [], priority = '' } = {}) {
    const t0 = performance.now();
    const p = spawn('node', [...args, 'server.js', '--port', '8199', '--dataRoot', DATA, '--listen', 'false', '--browserLaunchEnabled', 'false'], { cwd: CLONE, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    if (priority) execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${p.pid}).PriorityClass = '${priority}'`]);
    await new Promise((r, j) => { const on = d => { if (/listening on/i.test(d)) r(); }; p.stdout.on('data', on); p.stderr.on('data', on); p.on('exit', () => j(new Error('exit'))); setTimeout(() => j(new Error('late')), 90000); });
    const out = { listening: Math.round(performance.now() - t0) };
    const r0 = await fetch('http://127.0.0.1:8199/csrf-token'), token = (await r0.json()).token, cookie = r0.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const post = async (u, b) => { const t = performance.now(), r = await fetch('http://127.0.0.1:8199' + u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token, cookie }, body: JSON.stringify(b) }); const buf = await r.arrayBuffer(); return [Math.round(performance.now() - t), +(buf.byteLength / 1048576).toFixed(1), r.status]; };
    out.settings = await post('/api/settings/get', {});
    out.chars = await post('/api/characters/all', {});
    out.settings2 = await post('/api/settings/get', {});
    out.chars2 = await post('/api/characters/all', {});
    out.rssMB = +execFileSync('powershell.exe', ['-NoProfile', '-Command', `[Math]::Round((Get-Process -Id ${p.pid}).WorkingSet64 / 1MB)`], { encoding: 'utf8' }).trim();
    p.kill(); await new Promise(r => p.on('exit', r)); await sleep(300);
    return out;
}

if (!fs.existsSync(path.join(USER, 'bench-ready'))) {
    fs.rmSync(DATA, { recursive: true, force: true });
    await once().catch(() => {}); // makes the folders
    const { write } = await import(pathToFileURL(path.join(CLONE, 'src/character-card-parser.js')).href);
    const img = fs.readFileSync(path.join(CLONE, 'default/content/default_Seraphina.png')), chars = path.join(USER, 'characters');
    for (let i = 0; i < 450; i++) {
        const rnd = random(i + 1), name = `Bench ${i}`, d = { name, description: text(900, rnd), personality: text(80, rnd), scenario: text(80, rnd), first_mes: text(400, rnd), mes_example: text(400, rnd), alternate_greetings: [text(300, rnd), text(300, rnd)], tags: ['a', 'b'], creator_notes: text(50, rnd), character_book: i % 3 ? undefined : { entries: Array.from({ length: 20 }, (_, k) => ({ keys: ['k' + k], content: text(150, rnd), enabled: true, insertion_order: k, extensions: {} })) }, extensions: {} };
        fs.writeFileSync(path.join(chars, `${name}.png`), write(img, JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', ...d, data: d })));
    }
    const base = JSON.parse(fs.readFileSync(path.join(CLONE, 'default/content/presets/openai/Default.json'), 'utf8'));
    for (let i = 0; i < 94; i++) { const p = structuredClone(base); for (let k = 0; k < 40; k++) p.prompts.push({ identifier: `x${k}`, name: `Part ${k}`, role: 'system', content: text(2000, random(i * 100 + k)) }); fs.writeFileSync(path.join(USER, 'OpenAI Settings', `Bench ${i}.json`), JSON.stringify(p)); }
    fs.writeFileSync(path.join(USER, 'bench-ready'), '');
    await once();
}

const VARIANTS = {
    plain: {},
    compileCache: { env: { NODE_COMPILE_CACHE: CACHE } },
    threads16: { env: { UV_THREADPOOL_SIZE: '16' } },
    semiSpace64: { args: ['--max-semi-space-size=64'] },
    memory8192: { args: ['--max-old-space-size=8192'] },
    high: { priority: 'High' },
    lazy: { env: { SILLYTAVERN_PERFORMANCE_LAZYLOADCHARACTERS: 'true' } },
    allThree: { env: { NODE_COMPILE_CACHE: CACHE, UV_THREADPOOL_SIZE: '16' }, args: ['--max-semi-space-size=64'] },
};
const med = l => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)], rows = {};
await once({ env: { NODE_COMPILE_CACHE: CACHE } }); // fills the compile cache
for (let round = 0; round < 3; round++) for (const [k, v] of Object.entries(VARIANTS)) { const r = await once(v).catch(e => ({ error: e.message })); (rows[k] ||= []).push(r); }
console.log('variant'.padEnd(14), 'listening settings(1st) chars(1st) settings(2nd) chars(2nd) server MB');
for (const [k, l] of Object.entries(rows)) { const g = f => med(l.filter(x => !x.error).map(f)); console.log(k.padEnd(14), [g(x => x.listening), g(x => x.settings[0]), g(x => x.chars[0]), g(x => x.settings2[0]), g(x => x.chars2[0]), g(x => x.rssMB)].map(x => String(x).padStart(9)).join(' ')); }
console.log('MB sent: settings', rows.plain[0].settings?.[1], 'characters', rows.plain[0].chars?.[1], 'lazy characters', rows.lazy[0].chars?.[1]);
