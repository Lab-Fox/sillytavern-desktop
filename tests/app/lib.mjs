// Starts the app on throwaway data and talks to it over CDP.
// Set ST_RUNS (a folder for test data) and ST_CLONE (a throwaway SillyTavern).
import { spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const RUNS = process.env.ST_RUNS || path.join(ROOT, '.test-runs');
export const CLONE = process.env.ST_CLONE;

let pass = 0, fail = 0;
export const check = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  -> ${info}` : ''}`); };
// The Quick settings in SillyTavern's panel "Presets" (page/aipanel.js, Batch 51), and whether the panel is open.
export const QUICK = `document.querySelector('[data-stdesk-part="quick"]').shadowRoot`;
export const PRESETS_OPEN = `document.querySelector('#left-nav-panel').classList.contains('openDrawer')`;
export const finish = () => { console.log(`\n${pass}/${pass + fail} passed`); process.exitCode = fail ? 1 : 0; };

async function socket(url) {
    const s = new WebSocket(url);
    await new Promise(r => { s.onopen = r; });
    let id = 0; const wait = new Map();
    s.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } };
    const send = (method, params = {}) => new Promise((r, j) => {
        const i = ++id; wait.set(i, r); s.send(JSON.stringify({ id: i, method, params }));
        setTimeout(() => j(new Error(`timeout ${method} ${String(params.expression || "").slice(0, 160)}`)), 30000);
    });
    const ev = async e => {
        const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true, replMode: true, includeCommandLineAPI: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };
    return { send, ev, close: () => s.close() };
}

export const TEST_SETTINGS = { language: 'en', port: 8123, host: 'localhost', autoStart: false, checkUpdatesOnLaunch: false, checkAppUpdates: false, confirmBeforeQuit: false, plusNews: false, tutorial: { answered: true, track: 'experienced', step: 0, done: true } };

// { name, settings, exe, app, args, appData } -> { launcher, main, page(endsWith), quit, reconnect }
// ST_EXE tests a built app instead of the source. appData: run without
// --user-data-dir (the app picks its own data folder) and with this folder
// standing in for %APPDATA%\SillyTavern Desktop; the caller seeds it.
// keepHead: SillyTavern+'s header is pinned, so it can be clicked by its place (false: it hides by itself, as for everybody).
export async function launch({ name, settings = {}, exe = process.env.ST_EXE, app = exe ? '-' : ROOT, args = [], before = [], keep = false, appData = null, keepHead = true }) {
    const data = appData ? null : path.join(RUNS, name);
    if (data) {
        if (!keep) fs.rmSync(data, { recursive: true, force: true });
        fs.mkdirSync(data, { recursive: true });
        if (!keep) fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, ...(CLONE ? { sillytavernPath: CLONE } : {}), ...settings }));
    }
    // Two free ports. (Taken by another test running beside this one, we would steer its window.)
    const free = p => new Promise(r => { const s = net.createServer().once('error', () => r(false)).listen(p, '127.0.0.1', () => s.close(() => r(true))); });
    let cdp, ins;
    do { cdp = 9200 + Math.floor(Math.random() * 390) * 2; ins = cdp + 1; } while (!await free(cdp) || !await free(ins));
    const bin = exe || path.join(ROOT, 'node_modules/electron/dist/electron.exe');
    const env = appData ? { ...process.env, ST_DESKTOP_APPDATA: appData } : process.env;
    // `before`: switches in front of the app folder (`electron --x . …`).
    // A dark or covered screen would stop the page's frames and slow its timers: tests don't depend on it.
    const awake = ['--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
    const proc = spawn(bin, [...before, ...(app === '-' ? [] : [app]), ...(data ? [`--user-data-dir=${data}`] : []), `--remote-debugging-port=${cdp}`, `--inspect=${ins}`, ...awake, ...args], { stdio: 'ignore', env });
    const list = async () => (await fetch(`http://127.0.0.1:${cdp}/json/list`)).json();
    const ready = async (s, end) => {
        // (the address is there before the page is: until the page itself has it)
        for (let i = 0; keepHead && /:\d+\/$/.test(end) && i < 40; i++) { if (await s.ev(`location.port ? (localStorage.setItem('stdesk-layout.headKeep', '1'), window.__stDesktopPageKit?.parts?.layout?.setPrefs?.({ keepHead: true }), localStorage.getItem('stdesk-layout.headKeep')) : ''`).catch(() => '') === '1') break; await sleep(100); }
        return s;
    };
    const page = async (end, tries = 80) => {
        for (let i = 0; i < tries; i++) {
            try { const p = (await list()).find(x => x.url.endsWith(end)); if (p) return await ready(await socket(p.webSocketDebuggerUrl), end); } catch { /* starting */ }
            await sleep(500);
        }
        throw new Error(`no page ${end}`);
    };
    const a = { page, list, data, proc };
    // After the app restarted itself (same ports: a relaunch keeps the arguments).
    a.reconnect = async () => {
        a.launcher = await page('launcher.html', 120);
        await sleep(3000);
        // (on a busy PC its script takes longer)
        for (let i = 0; i < 80 && !await a.launcher.ev(`typeof D !== 'undefined'`).catch(() => false); i++) await sleep(250);
        const t = await (await fetch(`http://127.0.0.1:${ins}/json/list`)).json();
        a.main = await socket(t[0].webSocketDebuggerUrl);
        return a;
    };
    await a.reconnect();
    a.quit = async () => {
        try { await a.launcher.ev(`await D.stopServer(); 'ok'`); } catch { /* not running */ }
        await sleep(1500);
        // Send the quit on a timer and close every socket: an open debug
        // connection keeps the main process alive.
        await a.main.ev(`const { app } = require('electron'); setTimeout(() => app.quit(), 300); 'ok'`).catch(() => {});
        a.launcher.close(); a.main.close();
        // A relaunched copy is not our child: wait for its debug port to close.
        for (let i = 0; i < 30; i++) { await sleep(500); try { await list(); } catch { break; } }
        if (proc.exitCode === null) { await Promise.race([new Promise(r => proc.once('exit', r)), sleep(5000)]); if (proc.exitCode === null) proc.kill(); }
    };
    return a;
}
