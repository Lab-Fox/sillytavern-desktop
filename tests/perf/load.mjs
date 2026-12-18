// Where does SillyTavern's loading time go? First load, then three reloads.
// Throwaway clone only; test data defaults to ST-Desktop\.test-runs (the SSD, not S:).
//   Set ST_CLONE (and ST_RUNS; see tests/README.md).
//   node tests\perf\load.mjs --name load [--keep] [--switches "..."]
// Result: <ST_PERF_RUNS>\perf\<name>.json
import fs from 'fs';
import path from 'path';
import { arg, has, RUNS, RESULTS, CLONE, requireClone } from './common.mjs';

requireClone();
process.env.ST_RUNS = RUNS;
const { launch, sleep } = await import('../app/lib.mjs');

const NAME = arg('name', 'load');
const until = async (fn, ms = 120000) => { const end = Date.now() + ms; let r; while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await sleep(50); } return r; };
const a = await launch({ name: `bench-${NAME}`, keep: has('keep'), before: arg('switches', '') ? arg('switches', '').split(' ') : [] });
const out = [];
try {
    const s0 = Date.now();
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    const look = async (label, from) => {
        const ready = await until(() => P.ev(`await (async () => !!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && performance.getEntriesByType('navigation')[0].loadEventEnd > 0 ? performance.now() : 0)()`));
        const r = await P.ev(`(() => {
            const n = performance.getEntriesByType('navigation')[0], all = performance.getEntriesByType('resource').map(r => ({ u: r.name.replace(location.origin, ''), s: r.startTime, q: r.requestStart, f: r.responseStart, e: r.responseEnd, kb: r.transferSize / 1024, size: r.decodedBodySize / 1024, type: r.initiatorType, cached: r.transferSize === 0 || r.transferSize < 400 }));
            const before = all.filter(r => r.e <= n.domContentLoadedEventEnd), js = before.filter(r => /\\.js(\\?|$)/.test(r.u)), med = l => l.sort((x, y) => x - y)[Math.floor(l.length / 2)] || 0;
            // when was nothing being fetched before DOMContentLoaded? (running code, or parsing)
            const busy = before.map(r => [r.s, r.e]).sort((x, y) => x[0] - y[0]); let idle = 0, at = n.responseEnd; for (const [s, e] of busy) { if (s > at) idle += s - at; at = Math.max(at, e); } idle += Math.max(0, n.domContentLoadedEventEnd - at);
            return { html: Math.round(n.responseEnd), dcl: Math.round(n.domContentLoadedEventEnd), files: before.length, js: js.length, jsMB: +(js.reduce((s, r) => s + r.size, 0) / 1024).toFixed(1), sentKB: Math.round(before.reduce((s, r) => s + r.kb, 0)), noFetch: Math.round(idle), waitMed: +med(before.map(r => r.f - r.q)).toFixed(1), queueMed: +med(before.map(r => r.q - r.s)).toFixed(1), waitSum: Math.round(before.reduce((s, r) => s + r.f - r.q, 0)), getSum: Math.round(before.reduce((s, r) => s + r.e - r.f, 0)), getMed: +med(before.map(r => r.e - r.f)).toFixed(1), slow: [...all].sort((x, y) => (y.e - y.s) - (x.e - x.s)).slice(0, 6).map(r => r.u.slice(0, 50) + ' ' + Math.round(r.s) + '+' + Math.round(r.e - r.s)), hidden: document.visibilityState };
        })()`);
        out.push({ label, ready: Math.round(ready), wall: Date.now() - from, ...r });
        console.log(JSON.stringify(out.at(-1)));
    };
    await look('first', s0);
    for (let i = 1; i < 4; i++) { const t = Date.now(); await sleep(800); await P.ev(`setTimeout(() => location.reload(), 10); "ok"`).catch(() => {}); await sleep(1500); await look(`reload ${i}`, t); }
    P.close();
} finally {
    await a.quit();
    fs.mkdirSync(RESULTS, { recursive: true });
    fs.writeFileSync(path.join(RESULTS, `${NAME}.json`), JSON.stringify(out, null, 1));
}
