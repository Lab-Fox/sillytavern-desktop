// Performance modes (Batch 13.2-13.5): the drop-down beside "Open SillyTavern",
// the four modes, live page switches, server values at the next server start,
// Custom dialog with limits and low-memory warning, priority/affinity of the
// real server process, extra servers (instances.js) and the GPU restart ask.
// Needs ST_CLONE (a throwaway SillyTavern) and ST_RUNS.
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const NAME = 'perfmode';
const KIT = "require('path').join(require('electron').app.getAppPath(), 'pagekit.js')";
const until = async (fn, ms = 20000, step = 200) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) { r = await fn().catch(() => null); if (r) return r; await sleep(step); }
    return r;
};
const ps = cmd => execFileSync('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', windowsHide: true }).trim();
const serverPids = port => ps(`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server.js --port ${port}*' } | ForEach-Object { $_.ProcessId }`).split(/\s+/).filter(Boolean).map(Number);
const serverDetail = pid => {
    const out = ps(`$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; $c = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}"; if ($p) { [pscustomobject]@{ priority = $p.PriorityClass.ToString(); affinity = $p.ProcessorAffinity.ToInt64(); cmd = $c.CommandLine } | ConvertTo-Json -Compress }`);
    return out ? JSON.parse(out) : null;
};
const threads = (await import('os')).cpus().length;
const allMask = threads >= 64 ? null : Number((1n << BigInt(threads)) - 1n);

const a = await launch({ name: NAME, settings: { ...TEST_SETTINGS, autoStart: false, warnSecondServer: false, performance: { mode: 'auto', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const perf = async () => JSON.parse(await a.launcher.ev(`JSON.stringify(await D.perfInfo())`));
const perfSet = async choice => { await a.launcher.ev(`await D.perfSet(${JSON.stringify(choice)}); 'ok'`); };
const smoothStatus = () => a.main.ev(`(() => {
    const kit = require(${KIT});
    const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().startsWith('http://localhost:8123/'));
    return wc ? kit.status(wc).smooth : null;
})()`);
try {
    // ---------- Home: the drop-down beside Open, the menu ----------
    await a.launcher.ev(`await new Promise(r => { if (document.readyState === 'complete') r(); else addEventListener('load', r, { once: true }); }); 'ok'`);
    const ui = await a.launcher.ev(`(() => {
        const open = document.getElementById('btnOpen'), perfBtn = document.getElementById('btnPerf');
        return perfBtn ? {
            label: document.getElementById('perfModeLabel').textContent,
            sameRow: open.parentElement.contains(perfBtn),
            after: !!(open.compareDocumentPosition(perfBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
        } : null;
    })()`);
    check('Home: mode button beside Open, says Auto', ui?.label === 'Auto' && ui.sameRow && ui.after, JSON.stringify(ui));

    await a.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    const menu = await until(async () => {
        const r = await a.launcher.ev(`(() => {
            const pop = document.getElementById('perfPop');
            if (!pop || !pop.classList.contains('show')) return null;
            const opts = [...document.querySelectorAll('#perfOpts .perf-opt')];
            if (opts.length !== 4) return null;
            return {
                opts: opts.map(o => ({ mode: o.dataset.mode, text: o.textContent.replace(/\\s+/g, ' ').trim(), on: o.classList.contains('on') })),
                pc: document.getElementById('perfPc').textContent,
                failedHidden: document.getElementById('perfFailed').hidden,
            };
        })()`);
        return r;
    }, 15000);
    check('menu: Off, Auto, High, Custom with this PC line', menu?.opts.map(o => o.mode).join(',') === 'off,auto,high,custom'
        && /^This PC: \d+ cores?, [\d.]+ GB/.test(menu.pc) && /RTX 3070/.test(menu.pc), JSON.stringify({ pc: menu?.pc }));
    const autoOpt = menu?.opts.find(o => o.mode === 'auto'), highOpt = menu?.opts.find(o => o.mode === 'high');
    check('menu: Auto selected, honest High (memory + ready, no "times faster")', autoOpt?.on && /smooth/i.test(autoOpt.text) && /ready/i.test(highOpt?.text || '') && /memory/i.test(highOpt?.text || '')
        && !menu.opts.some(o => /times faster|×\s*faster/i.test(o.text)), JSON.stringify({ high: highOpt?.text }));
    const info0 = await perf();
    check('perf-info: limits and PC from this PC', info0?.limits?.coresMax === threads && info0?.limits?.cacheMinMB === 100 && info0?.limits?.cacheMaxMB === 2048 && info0?.limits?.heapMinMB === 1024
        && info0?.profiles?.high?.memoryCacheMB === 1024 && info0?.profiles?.off?.memoryCacheMB === 100, JSON.stringify({ limits: info0?.limits, pcLine: info0?.pcLine }));
    check('this PC line: 8 cores, 32 GB, RTX 3070', info0?.pcLine === '8 cores, 32 GB, RTX 3070', String(info0?.pcLine));

    // Parts that don't work here are named in the menu.
    const failedText = await a.launcher.ev(`(() => {
        renderPerfPop({ ...${JSON.stringify(info0)}, failures: [{ part: 'smooth', reason: 'this page has no chat', kind: 'main' }] });
        const el = document.getElementById('perfFailed');
        return el.hidden ? '' : el.textContent;
    })()`);
    check('menu names a part that does not work with this SillyTavern', /smooth/i.test(failedText) && /this page has no chat/.test(failedText), failedText);

    // Close the menu.
    await a.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);

    // ---------- Start server in Auto; switch live through every mode ----------
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext?.().extensionSettings?.connectionManager`), 90000);
    await P.ev(`window.__perfMarker = 11; 'ok'`);
    const st = await smoothStatus();
    check('auto: page part on', st === 'on', String(st));
    const srvAuto = await until(async () => {
        const pids = serverPids(8123);
        return pids.length === 1 ? { pid: pids[0], ...serverDetail(pids[0]) } : null;
    }, 10000);
    const autoInfo = await perf();
    check('auto server: cache chosen, Node\'s own heap, normal priority, all cores',
        autoInfo?.server?.applied?.mode === 'auto' && autoInfo.server.applied.memoryCacheMB >= 100 && autoInfo.server.applied.memoryCacheMB <= 500
        && !/--max-old-space-size/.test(srvAuto?.cmd || '') && srvAuto?.priority === 'Normal' && (allMask == null || srvAuto?.affinity === allMask),
        JSON.stringify({ applied: autoInfo?.server?.applied, srvAuto }));

    // Auto -> Off via the menu: page part off at once, no reload, server settings same on this tiny library.
    await a.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    await until(() => a.launcher.ev(`document.querySelectorAll('#perfOpts .perf-opt').length === 4`), 15000);
    await a.launcher.ev(`document.querySelector('.perf-opt[data-mode="off"]').click(); 'ok'`);
    const offOn = await until(async () => (await smoothStatus()) === 'off' && !!(await P.ev(`window.__perfMarker === 11`)), 8000);
    const offInfo = await perf();
    check('auto -> off: live, no reload, mode saved', !!offOn && offInfo.mode === 'off' && /"mode": "off"/.test(fs.readFileSync(path.join(a.data, 'settings.json'), 'utf8'))
        && (await a.launcher.ev(`document.getElementById('perfModeLabel').textContent`)) === 'Off');
    check('auto -> off: same server values here, no restart needed', offInfo.server.needsRestart === false, JSON.stringify(offInfo.server));

    // Off -> High via the menu: smooth back live; server waits for a restart (cache 1 GB, heap 8 GB, above normal).
    await a.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    await until(() => a.launcher.ev(`document.querySelectorAll('#perfOpts .perf-opt').length === 4`), 15000);
    await a.launcher.ev(`document.querySelector('.perf-opt[data-mode="high"]').click(); 'ok'`);
    const highOn = await until(async () => (await smoothStatus()) === 'on', 8000);
    const highInfo = await until(async () => { const i = await perf(); return i.server.needsRestart ? i : null; }, 8000);
    check('off -> high: smooth on live, server settings wait for restart', !!highOn && highInfo?.mode === 'high' && highInfo?.server?.needsRestart === true
        && highInfo?.profiles?.high?.maxOldSpaceMB === 8192, JSON.stringify({ needs: highInfo?.server?.needsRestart }));
    const oldPid = srvAuto.pid;
    const stillOld = serverPids(8123);
    check('before restart the running server keeps its old values', stillOld.length === 1 && stillOld[0] === oldPid && serverDetail(oldPid)?.priority === 'Normal');

    // The server-options restart hint (Settings) is set, and the menu offers "Restart server".
    const opts = JSON.parse(await a.launcher.ev(`JSON.stringify(await D.serverOptions())`));
    check('needsRestart hint: server-options says restart', opts?.needsRestart === true, JSON.stringify({ needs: opts?.needsRestart }));
    await a.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    const restartBtn = await until(() => a.launcher.ev(`!!document.getElementById('perfRestart') && document.getElementById('perfPop').classList.contains('show')`), 15000);
    check('menu: restart server line when server settings wait', !!restartBtn);
    await a.launcher.ev(`document.getElementById('perfRestart').click(); 'ok'`);
    const highSrv = await until(async () => {
        const pids = serverPids(8123);
        if (pids.length !== 1 || pids[0] === oldPid) return null;
        const d = serverDetail(pids[0]);
        return /--max-old-space-size=8192/.test(d?.cmd || '') ? { pid: pids[0], ...d } : null;
    }, 45000);
    const highAfter = await until(async () => { const i = await perf(); return i.server.needsRestart === false && i.server.applied?.mode === 'high' ? i : null; }, 15000);
    check('restart: High server gets 1 GB cache, 8 GB heap, above normal priority', !!highSrv && highSrv.priority === 'AboveNormal' && (allMask == null || highSrv.affinity === allMask)
        && highAfter?.server?.applied?.memoryCacheMB === 1024, JSON.stringify({ srv: highSrv, applied: highAfter?.server?.applied }));

    // ---------- Custom dialog ----------
    await a.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    await until(() => a.launcher.ev(`document.querySelectorAll('#perfOpts .perf-opt').length === 4`), 15000);
    await a.launcher.ev(`document.querySelector('.perf-opt[data-mode="custom"]').click(); 'ok'`);
    const dlg = await until(async () => {
        return await a.launcher.ev(`(() => {
            const m = document.getElementById('perfModal');
            if (!m || !m.classList.contains('show')) return null;
            const n = id => document.getElementById(id);
            return {
                pc: document.getElementById('perfModalPc').textContent,
                has: !!(n('perfSmooth') && n('perfNozip') && n('perfKeepReady') && n('perfGpu') && n('perfCache') && n('perfCores') && n('perfHeap') && n('perfPriority') && n('btnPerfBackAuto') && n('btnPerfSave')),
                cacheMin: n('perfCache').min, cacheMax: n('perfCache').max,
                heapMin: n('perfHeap').min, heapMax: n('perfHeap').max,
                coresMin: n('perfCores').min, coresMax: n('perfCores').max,
                priorities: [...n('perfPriority').options].map(o => o.value),
            };
        })()`);
    }, 15000);
    check('custom dialog: switches, numbers, priorities and this PC\'s limits', dlg?.has && dlg.cacheMin === '100' && dlg.cacheMax === '2048' && dlg.heapMin === '1024'
        && Number(dlg.heapMax) >= 1024 && dlg.coresMin === '1' && dlg.coresMax === String(threads)
        && dlg.priorities.join(',') === 'normal,above normal,high' && /^This PC:/.test(dlg.pc), JSON.stringify(dlg));

    // Low memory limit shows a warning about SillyTavern getting slow.
    const warn = await a.launcher.ev(`(() => {
        const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('perfCache', '256'); set('perfCores', '2'); set('perfHeap', '1024'); set('perfPriority', 'high');
        document.getElementById('perfNozip').checked = false;
        document.getElementById('perfSmooth').checked = true;
        document.getElementById('perfKeepReady').checked = false;
        document.getElementById('perfGpu').checked = true;
        const w = document.getElementById('perfLowWarn');
        return w && !w.hidden ? w.textContent : '';
    })()`);
    check('custom dialog: warns where a low memory limit makes SillyTavern slow', /slow/i.test(warn) && /memory/i.test(warn), warn);
    await a.launcher.ev(`document.getElementById('btnPerfSave').click(); 'ok'`);
    const customSaved = await until(async () => {
        const i = await perf();
        return i.mode === 'custom' && i.custom.memoryCacheMB === 256 && i.custom.cores === 2 && i.custom.maxOldSpaceMB === 1024 && i.custom.priority === 'high' && i.custom.nozip === false ? i : null;
    }, 8000);
    const modalClosed = await a.launcher.ev(`!document.getElementById('perfModal').classList.contains('show')`);
    check('custom saved: values cleaned and stored, dialog closed', !!customSaved && modalClosed && (await a.launcher.ev(`document.getElementById('perfModeLabel').textContent`)) === 'Custom');

    // Live page switches from Custom: smooth on; nozip off -> server zips again (no reload of page).
    const nozipOff = await until(async () => {
        const r = await P.ev(`await (async () => { const r = await fetch('/script.js', { cache: 'no-store' }); return { enc: r.headers.get('content-encoding'), bytes: (await r.arrayBuffer()).byteLength }; })()`);
        return /gzip|br|deflate/.test(r?.enc || '') ? r : null;
    }, 8000);
    check('custom nozip off: server compresses again, live', !!nozipOff && (await P.ev(`window.__perfMarker === 11`)));

    // Restart server with the new custom values: 256 MB cache, 1 GB heap, 2 cores, high priority.
    const beforePid = serverPids(8123)[0];
    await a.launcher.ev(`D.serverRestart(); 'ok'`);
    const customSrv = await until(async () => {
        const pids = serverPids(8123);
        if (pids.length !== 1 || pids[0] === beforePid) return null;
        const d = serverDetail(pids[0]);
        return /--max-old-space-size=1024/.test(d?.cmd || '') ? { pid: pids[0], ...d } : null;
    }, 45000);
    const customAfter = await until(async () => { const i = await perf(); return i.server.needsRestart === false && i.server.applied?.mode === 'custom' ? i : null; }, 15000);
    check('custom server process: 1 GB heap, 2 cores (affinity 3), high priority', !!customSrv && customSrv.priority === 'High' && customSrv.affinity === 3
        && /--max-old-space-size=1024/.test(customSrv.cmd || ''), JSON.stringify(customSrv));
    check('custom server values recorded: 256 MB cache', customAfter?.server?.applied?.memoryCacheMB === 256 && customAfter?.server?.applied?.cores === 2
        && customAfter?.server?.applied?.maxOldSpaceMB === 1024, JSON.stringify(customAfter?.server?.applied));

    // Back to Auto from the dialog: saved, live parts on (nozip back on -> identity), server waits for restart.
    await a.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    await until(() => a.launcher.ev(`document.querySelectorAll('#perfOpts .perf-opt').length === 4`), 15000);
    await a.launcher.ev(`document.querySelector('.perf-opt[data-mode="custom"]').click(); 'ok'`);
    await until(() => a.launcher.ev(`document.getElementById('perfModal').classList.contains('show')`), 8000);
    await a.launcher.ev(`document.getElementById('btnPerfBackAuto').click(); 'ok'`);
    const backAuto = await until(async () => {
        const i = await perf();
        return i.mode === 'auto' ? i : null;
    }, 8000);
    const scriptBytes = fs.statSync(path.join(CLONE, 'public', 'script.js')).size;
    const nozipBack = await until(async () => {
        const r = await P.ev(`await (async () => { const r = await fetch('/script.js', { cache: 'no-store' }); return { enc: r.headers.get('content-encoding'), bytes: (await r.arrayBuffer()).byteLength }; })()`);
        return r?.enc === null && r.bytes === scriptBytes ? r : null;
    }, 8000);
    check('back to Auto: mode auto, dialog closed, nozip on live', !!backAuto && nozipBack && !(await a.launcher.ev(`document.getElementById('perfModal').classList.contains('show')`))
        && (await a.launcher.ev(`document.getElementById('perfModeLabel').textContent`)) === 'Auto');
    check('back to Auto: server waits for restart (cache 100 MB vs running 256 MB)', backAuto?.server?.needsRestart === true);

    // ---------- Extra servers (instances.js) get the same performance values ----------
    await perfSet({ mode: 'custom', custom: { smooth: true, nozip: true, keepReady: false, memoryCacheMB: 320, cores: 4, maxOldSpaceMB: 2048, priority: 'above normal', gpu: true } });
    const mainBeforeExtra = serverPids(8123)[0];
    await a.main.ev(`(() => { const { Menu } = require('electron'); globalThis.__realBuild = Menu.buildFromTemplate; Menu.buildFromTemplate = t => { globalThis.__menu = t; return { popup() {} }; }; return 'ok'; })()`);
    // Open the SillyTavern window (server already running) and its New SillyTavern menu.
    await a.launcher.ev(`D.openST(); 'ok'`);
    const bar = await a.page('stbar.html');
    await until(() => bar.ev(`typeof bar !== 'undefined' && !!bar.action`), 10000);
    await bar.ev(`bar.action('new-menu'); 'ok'`);
    await until(() => a.main.ev(`!!globalThis.__menu`), 5000);
    await a.main.ev(`(() => { const it = globalThis.__menu.find(i => /This SillyTavern on another port/.test(i.label || '')); return !!it && (it.click(), true); })()`);
    const extraServer = await until(async () => {
        const pids = serverPids(8124).filter(p => p !== mainBeforeExtra);
        if (pids.length !== 1) return null;
        const d = serverDetail(pids[0]);
        return /--max-old-space-size=2048/.test(d?.cmd || '') ? { pid: pids[0], ...d } : null;
    }, 45000);
    await a.main.ev(`(() => { require('electron').Menu.buildFromTemplate = globalThis.__realBuild; return 'ok'; })()`);
    check('extra server: same heap flag, priority and cores', !!extraServer && extraServer.priority === 'AboveNormal' && extraServer.affinity === 15
        && /--max-old-space-size=2048/.test(extraServer.cmd || ''), JSON.stringify(extraServer));
    const extraLogOk = await until(async () => {
        const logs = JSON.parse(await a.launcher.ev(`JSON.stringify((await D.getState()).logs || [])`));
        return logs.some(l => /:8124\] Performance: custom .*cache 320 MB.*memory limit 2048 MB.*priority above normal.*4 cores/.test(l.text)) && logs.length > 0;
    }, 8000);
    check('extra server: performance line in the log (cache 320 MB plus main values)', !!extraLogOk);
    // Main server is still on its old values until its own restart: same pid.
    check('extra server does not restart the main server', serverPids(8123)[0] === mainBeforeExtra);
} finally {
    await a.quit();
}

// ---------- GPU off: asks for an app restart; the restarted app runs with the GPU off ----------
const b = await launch({ name: NAME + '-gpu', settings: { ...TEST_SETTINGS, autoStart: false, performance: { mode: 'custom', custom: { smooth: true, nozip: true, keepReady: false, memoryCacheMB: 200, cores: threads, maxOldSpaceMB: 2048, priority: 'normal', gpu: true } } } });
try {
    await b.launcher.ev(`await new Promise(r => { if (document.readyState === 'complete') r(); else addEventListener('load', r, { once: true }); }); 'ok'`);
    const g0 = await b.main.ev(`require('electron').app.commandLine.hasSwitch('disable-gpu')`);
    check('GPU on by default', g0 === false);
    await b.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    await until(() => b.launcher.ev(`document.querySelectorAll('#perfOpts .perf-opt').length === 4`), 15000);
    await b.launcher.ev(`document.querySelector('.perf-opt[data-mode="custom"]').click(); 'ok'`);
    await until(() => b.launcher.ev(`document.getElementById('perfModal').classList.contains('show')`), 8000);
    await b.launcher.ev(`(() => { const g = document.getElementById('perfGpu'); g.checked = false; g.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('btnPerfSave').click(); return 'ok'; })()`);
    const ask = await until(async () => await b.launcher.ev(`(() => {
        const m = document.getElementById('perfGpuAsk');
        return m && m.classList.contains('show') ? { text: m.textContent.replace(/\\s+/g, ' ').trim(), hasLater: !!document.getElementById('btnPerfLater'), hasNow: !!document.getElementById('btnPerfRelaunch') } : null;
    })()`), 8000);
    check('GPU off asks to restart the app (Restart now / Later)', /restart/i.test(ask?.text || '') && ask?.hasLater && ask?.hasNow, JSON.stringify(ask));
    await b.launcher.ev(`document.getElementById('btnPerfLater').click(); 'ok'`);
    const i1 = JSON.parse(await b.launcher.ev(`JSON.stringify(await D.perfInfo())`));
    check('GPU change saved, applied only after restart', i1.gpu?.disabled === false && i1.gpu?.pending === true && i1.custom?.gpu === false, JSON.stringify(i1.gpu));
    check('not restarted yet: no disable-gpu switch', (await b.main.ev(`require('electron').app.commandLine.hasSwitch('disable-gpu')`)) === false);

    // Restart now through the menu line (the ask's Restart now is the same action).
    await b.launcher.ev(`document.getElementById('btnPerf').click(); 'ok'`);
    await until(() => b.launcher.ev(`document.querySelectorAll('#perfOpts .perf-opt').length === 4 && !document.getElementById('perfRelaunch').hidden`), 15000);
    await b.launcher.ev(`document.getElementById('perfRelaunch').click(); 'ok'`);
    // Like addon-relaunch: close the debug sockets before the app restarts.
    await sleep(300);
    b.launcher.close(); b.main.close();
    await sleep(3000);
    await b.reconnect();
    const g1 = await b.main.ev(`require('electron').app.commandLine.hasSwitch('disable-gpu')`);
    const i2 = JSON.parse(await b.launcher.ev(`JSON.stringify(await D.perfInfo())`));
    check('after app restart: GPU off applied, no pending change', g1 === true && i2.gpu?.disabled === true && i2.gpu?.pending === false && i2.mode === 'custom', JSON.stringify(i2.gpu));
} finally {
    await b.quit();
}
finish();
