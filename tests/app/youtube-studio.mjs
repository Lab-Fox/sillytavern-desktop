// YouTube Studio Batch 1 end-to-end app test:
// - Off control: no top-bar button, no pill, no media webview
// - On: top-bar button, floating Liquid Glass pill in ST, side panel, 5 zero-reload modes
//   (pip, split right/top, full, background at z-index 0 with transparent ST layer, hidden/audio)
// - Playback control round-trip from ST pill to mock YouTube <video>
// - Clean teardown on disable
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Optional: --shot <dir> for cropped UI PNGs.
import fs from 'fs';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADDON_SRC = path.resolve(__dirname, '..', '..', 'addons', 'youtube-studio');
const NAME = 'youtube-studio';
const DATA = path.join(RUNS, NAME);
const shotArgIdx = process.argv.indexOf('--shot');
const SHOT_DIR = shotArgIdx >= 0 ? process.argv[shotArgIdx + 1] : '';

// Local mock YouTube page with a real HTML5 <video> element powered by a canvas stream
// (100% deterministic offline, zero external traffic, real play/pause/seek/volume/loop).
const SB_PREFIX = crypto.createHash('sha256').update('dQw4w9WgXcQ').digest('hex').slice(0, 4);
let mockLoads = 0;
const mockServer = http.createServer((req, res) => {
    if (req.url === '/thumb.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff4e50"/><stop offset="100%" stop-color="#3b1d5e"/></linearGradient></defs><rect width="160" height="90" fill="url(#g)"/><text x="80" y="52" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="18">LO-FI</text></svg>`);
        return;
    }
    if (req.url?.startsWith(`/api/skipSegments/${SB_PREFIX}`)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([{ videoID: 'dQw4w9WgXcQ', segments: [{ UUID: 'sb-test-1', category: 'sponsor', segment: [30, 55] }] }]));
        return;
    }
    if (req.url?.startsWith('/votes?videoId=dQw4w9WgXcQ')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ likes: 50000, dislikes: 4200, rating: 4.7 }));
        return;
    }
    if (req.url?.startsWith(`/api/branding/${SB_PREFIX}`)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ dQw4w9WgXcQ: { titles: [{ title: 'Calm Rain & Hearth Ambience', original: false }] } }));
        return;
    }
    if (req.url?.startsWith('/api/stats/watchtime')) {
        res.writeHead(204);
        res.end();
        return;
    }
    if (req.url?.startsWith('/api/get?')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            trackName: 'Rainy Tavern Ambience',
            artistName: 'Ambient Studio',
            syncedLyrics: '[00:10.00] Rain taps on the window\n[00:15.00] Firelight warms the room\n[00:30.00] Soft chords drift along',
        }));
        return;
    }
    if (req.url === '/us-ping') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ pong: true, source: 'main-xhr' }));
        return;
    }
    if (req.url === '/mock-script.user.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        res.end(`// ==UserScript==
// @name         YT Mock Enhancer
// @version      1.0.0
// @description  Injects custom badge, persists GM value, and tests GM_xmlhttpRequest
// @match        http://127.0.0.1:*/*
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// ==/UserScript==
GM_addStyle('#yt-us-marker { color: #90e0ef; }');
GM_setValue('greeting', 'hello-from-us');
window.__usResult = { got: GM_getValue('greeting'), xhr: null };
GM_xmlhttpRequest({
    method: 'GET',
    url: location.origin + '/us-ping',
    onload(r) { window.__usResult.xhr = r.responseText; },
});`);
        return;
    }
    const isSecond = req.url?.includes('abcdefghijk');
    const title = isSecond ? 'Tavern Fireplace OST' : 'Rainy Tavern Ambience';
    mockLoads += 1;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${title} - YouTube</title>
<style>
  html, body { margin: 0; height: 100%; background: #0e1018; color: #fff; font-family: sans-serif; overflow: hidden; }
  #masthead-container { height: 40px; background: #1c1f2e; display: flex; align-items: center; padding: 0 12px; }
  video { width: 100%; height: calc(100% - 40px); background: #000; display: block; object-fit: cover; }
</style>
</head>
<body>
  <div id="masthead-container">Mock YouTube Header</div>
  <ytd-watch-metadata><h1><yt-formatted-string>${title}</yt-formatted-string></h1><ytd-channel-name><a>Ambient Studio</a></ytd-channel-name></ytd-watch-metadata>
  <video id="v" class="html5-main-video" muted playsinline></video>
  <script>
    window.__mockLoadSeq = ${mockLoads};
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    const ctx = canvas.getContext('2d');
    let frame = 0;
    function paint() {
      frame++;
      const g = ctx.createLinearGradient(0, 0, 320, 180);
      g.addColorStop(0, '#1a1033');
      g.addColorStop(0.5, '#5b2248');
      g.addColorStop(1, '#102542');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 320, 180);
      ctx.fillStyle = 'rgba(255,210,130,0.85)';
      ctx.beginPath();
      ctx.arc(160 + Math.sin(frame / 18) * 60, 90 + Math.cos(frame / 22) * 30, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '16px sans-serif';
      ctx.fillText('LIVE MOCK VIDEO #' + frame, 60, 34);
    }
    paint();
    setInterval(paint, 60);
    const v = document.getElementById('v');
    const stream = canvas.captureStream(15);
    v.srcObject = stream;
    let fakeTime = 12;
    Object.defineProperty(v, 'duration', { get: () => 240, configurable: true });
    Object.defineProperty(v, 'currentTime', {
      get: () => fakeTime,
      set: val => { fakeTime = Number(val) || 0; },
      configurable: true,
    });
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ${JSON.stringify(title)},
        artist: 'Ambient Studio',
        artwork: [{ src: location.origin + '/thumb.svg', sizes: '160x90', type: 'image/svg+xml' }],
      });
    }
  </script>
</body>
</html>`);
});

await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
const mockPort = mockServer.address().port;
const MOCK_URL = `http://127.0.0.1:${mockPort}/watch?v=dQw4w9WgXcQ`;
const MOCK_URL_2 = `http://127.0.0.1:${mockPort}/watch?v=abcdefghijk`;

function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const d of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, d.name), t = path.join(dst, d.name);
        if (d.isDirectory()) copyDir(s, t);
        else fs.copyFileSync(s, t);
    }
}

function seed(enabled) {
    fs.rmSync(DATA, { recursive: true, force: true });
    const extDst = path.join(DATA, 'extensions', 'youtube-studio');
    copyDir(ADDON_SRC, extDst);
    const MOCK_BASE = `http://127.0.0.1:${mockPort}`;
    fs.writeFileSync(path.join(extDst, 'data.json'), JSON.stringify({
        testAllowedHosts: ['127.0.0.1'],
        testApiBases: { sponsorBlock: MOCK_BASE, returnDislike: MOCK_BASE, deArrow: MOCK_BASE, lrclib: MOCK_BASE },
        settings: { lastUrl: MOCK_URL },
    }, null, 2));
    fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
        ...TEST_SETTINGS,
        sillytavernPath: CLONE,
        desktopExtensions: enabled,
    }));
}

const VIEWS = `(() => {
    const { BaseWindow, BrowserWindow } = require('electron');
    const w = BaseWindow.getAllWindows().find(x => !(x instanceof BrowserWindow) && x.contentView.children.length > 1);
    if (!w) return null;
    const [width, height] = w.getContentSize();
    const views = w.contentView.children.map((v, idx) => ({
        idx,
        url: v.webContents.getURL(),
        id: v.webContents.id,
        visible: v.getVisible(),
        ...v.getBounds(),
    }));
    return { width, height, views };
})()`;

const views = a => a.main.ev(VIEWS);
const tabView = v => v?.views.find(x => x.visible && /localhost:8123/.test(x.url));
const mockView = v => v?.views.find(x => x.url.startsWith(`http://127.0.0.1:${mockPort}`));
const until = async (fn, ms = 20000) => {
    const end = Date.now() + ms;
    let r;
    while (Date.now() < end) {
        r = await fn();
        if (r) return r;
        await sleep(250);
    }
    return r;
};

try {
    // 1. Control: add-on OFF -> no bar button, no pill, no media view
    seed({});
    let a = await launch({ name: NAME, keep: true });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    let bar = await a.page('stbar.html');
    await until(() => views(a).then(tabView));
    let st = await a.page('localhost:8123/');
    await sleep(600);
    check('off: no top-bar button', await bar.ev(`document.querySelectorAll('#addonBarBtns button').length === 0`));
    check('off: no floating pill in ST', await st.ev(`!document.getElementById('st-yt-studio-pill')`));
    check('off: no media view', !(await views(a).then(mockView)));
    st.close(); bar.close();
    await a.quit();
    await sleep(900);

    // 2. Add-on ON: top-bar button + floating pill + 5 zero-reload modes + playback control
    mockLoads = 0;
    seed({ 'youtube-studio': true });
    a = await launch({ name: NAME, keep: true });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    bar = await a.page('stbar.html');
    await until(() => views(a).then(tabView));
    st = await a.page('localhost:8123/');

    const hasBarBtn = await until(() => bar.ev(`!!document.querySelector('#addonBarBtns button[data-ext-id="youtube-studio"]')`), 10000);
    check('on: top-bar button shows', hasBarBtn);

    const hasPill = await until(() => st.ev(`!!document.getElementById('st-yt-studio-pill')`), 10000);
    check('on: floating Liquid Glass pill shows in ST tab', hasPill);

    // Lazy creation: still 0 mock loads until user clicks top-bar button / opens player
    check('on: lazy webview (0 loads before opening)', mockLoads === 0, `loads=${mockLoads}`);

    // Click top-bar button -> opens in PiP mode
    await bar.ev(`document.querySelector('#addonBarBtns button[data-ext-id="youtube-studio"]').click(); 'ok'`);
    let v = await until(async () => {
        const x = await views(a);
        const mv = mockView(x);
        return mv && mv.visible ? x : null;
    }, 15000);
    const mvPip = mockView(v);
    const tvPip = tabView(v);
    check('pip: webview opened floating above ST tab', Boolean(mvPip && tvPip && mvPip.idx > tvPip.idx && mvPip.width === 380 && mvPip.height === 214),
        JSON.stringify({ mvPip, tvPip }));
    check('pip: top-bar button marked active', await until(() => bar.ev(`document.querySelector('#addonBarBtns button[data-ext-id="youtube-studio"]')?.classList.contains('on')`), 5000));

    // Wait for bridge metadata to sync into the floating pill
    const pillTitle = await until(() => st.ev(`(() => { const t = document.querySelector('#st-yt-studio-pill .ytp-title')?.textContent; return t && t.includes('Rainy Tavern') ? t : null; })()`), 10000);
    check('bridge: video title synced into ST pill', Boolean(pillTitle), String(pillTitle));

    // Playback control from inside ST pill -> plays mock <video>
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="playMain"]').click(); 'ok'`);
    const isPlaying = await until(() => st.ev(`document.querySelector('#st-yt-studio-pill [data-act="playMain"]')?.textContent?.includes('⏸') || false`), 8000);
    check('controls: Play button starts video and updates pill', isPlaying);
    check('controls: top-bar shows playing dot', await until(() => bar.ev(`!!document.querySelector('#addonBarBtns button[data-ext-id="youtube-studio"] .play-dot')`), 5000));

    // Seek + Loop round-trip
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="loop"]').click(); 'ok'`);
    check('controls: loop toggles on', await until(() => st.ev(`document.querySelector('#st-yt-studio-pill [data-act="loop"]')?.classList.contains('on')`), 5000));

    if (SHOT_DIR) {
        fs.mkdirSync(SHOT_DIR, { recursive: true });
        await until(() => st.ev(`(() => { const p = document.getElementById('preloader'); return !p || getComputedStyle(p).display === 'none' || getComputedStyle(p).opacity === '0'; })()`), 12000);
        await sleep(300);
        // Cropped top bar screenshot
        const barShot = await bar.send('Page.captureScreenshot', { format: 'png' });
        if (barShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'bar-yt-button.png'), Buffer.from(barShot.result.data, 'base64'));
        // Cropped floating pill screenshot
        const pillRect = await st.ev(`(() => { const r = document.getElementById('st-yt-studio-pill').getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: r.width + 16, height: r.height + 16, scale: 1 }; })()`);
        const pillShot = await st.send('Page.captureScreenshot', { format: 'png', clip: pillRect });
        if (pillShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'st-floating-pill.png'), Buffer.from(pillShot.result.data, 'base64'));
    }

    // Mode 2: Split right
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-mode="split"]').click(); 'ok'`);
    v = await until(async () => {
        const x = await views(a);
        const mv = mockView(x), tv = tabView(x);
        return mv && tv && mv.x === tv.width && mv.height === tv.height ? x : null;
    }, 8000);
    check('split: docks beside ST tab cleanly', Boolean(v), v && JSON.stringify({ tv: tabView(v), mv: mockView(v) }));

    // Mode 3: Full browse
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-mode="full"]').click(); 'ok'`);
    v = await until(async () => {
        const x = await views(a);
        const mv = mockView(x), tv = tabView(x);
        return mv && tv && mv.width === x.width && mv.idx > tv.idx ? x : null;
    }, 8000);
    check('full: fills window below top bar', Boolean(v), v && JSON.stringify({ mv: mockView(v), W: v.width }));

    // Mode 4: Video Background behind transparent ST tab
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-mode="background"]').click(); 'ok'`);
    v = await until(async () => {
        const x = await views(a);
        const mv = mockView(x), tv = tabView(x);
        return mv && tv && mv.idx === 0 && tv.idx > mv.idx && mv.visible ? x : null;
    }, 8000);
    check('background: media view sits at z-index 0 behind ST view', Boolean(v), v && JSON.stringify({ mv: mockView(v), tv: tabView(v) }));
    check('background: ST page activates transparent background class', await until(() => st.ev(`document.documentElement.classList.contains('st-yt-bg-active')`), 5000));
    const ytPage = await a.page('watch?v=dQw4w9WgXcQ');
    check('background: YouTube chrome hidden via injected bg style', await until(() => ytPage.ev(`!!document.getElementById('yt-studio-bg-mode-css')`), 5000));

    // Mode 5: Audio-Only (hidden)
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-mode="hidden"]').click(); 'ok'`);
    v = await until(async () => {
        const x = await views(a);
        const mv = mockView(x);
        return mv && mv.visible === false ? x : null;
    }, 8000);
    check('audio-only: media view hidden without destroying', Boolean(v));
    check('audio-only: ST transparent background class removed', await until(() => st.ev(`!document.documentElement.classList.contains('st-yt-bg-active')`), 5000));
    check('audio-only: YouTube chrome style removed', await until(() => ytPage.ev(`!document.getElementById('yt-studio-bg-mode-css')`), 5000));

    // Zero reloads across ALL 5 mode switches!
    const seqAfter = await ytPage.ev(`window.__mockLoadSeq`);
    check('zero reloads across all 5 mode switches', mockLoads === 1 && seqAfter === 1, `mockLoads=${mockLoads}, seq=${seqAfter}`);
    ytPage.close();

    // Side panel opens and responds (Batch 1 + Batch 2 tabs: BG clarity, Favorites, Pins)
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="panel"]').click(); 'ok'`);
    const panel = await a.page('youtube-studio/panel.html');
    const panelOk = await until(() => panel.ev(`document.getElementById('nowTitle')?.textContent?.includes('Rainy Tavern')`).catch(() => false), 10000);
    check('side panel: shows live Now Playing metadata', panelOk);

    // Batch 2: Cinema Video Background Sides-clear clarity + contain fit
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-mode="background"]').click(); 'ok'`);
    await panel.ev(`document.querySelector('#panelTabs [data-tab="bg"]').click(); 'ok'`);
    await panel.ev(`document.querySelector('#clarityBtns [data-clarity="sides"]').click(); 'ok'`);
    await panel.ev(`document.querySelector('#fitBtns [data-fit="contain"]').click(); 'ok'`);
    check('batch2 bg: sides-clear class applied on ST page', await until(() => st.ev(`document.documentElement.classList.contains('st-yt-bg-sides')`), 5000));
    const ytPageBg = await a.page('watch?v=dQw4w9WgXcQ');
    check('batch2 bg: contain fit applied in YouTube bg CSS', await until(() => ytPageBg.ev(`document.getElementById('yt-studio-bg-mode-css')?.textContent?.includes('object-fit: contain')`), 5000));
    ytPageBg.close();
    if (SHOT_DIR) {
        const bgTabShot = await panel.send('Page.captureScreenshot', { format: 'png' });
        if (bgTabShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'panel-bg-tab.png'), Buffer.from(bgTabShot.result.data, 'base64'));
    }

    // Batch 2: Save to Favorites Library from floating pill star drawer
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="favDrawer"]').click(); 'ok'`);
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="saveCur"]').click(); 'ok'`);
    check('batch2 favs: saved current video shows in pill drawer', await until(() => st.ev(`document.querySelector('#st-yt-studio-pill .ytp-fav-name')?.textContent?.includes('Rainy Tavern')`), 5000));
    if (SHOT_DIR) {
        await sleep(200);
        const pillRect2 = await st.ev(`(() => { const r = document.getElementById('st-yt-studio-pill').getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: r.width + 16, height: r.height + 16, scale: 1 }; })()`);
        const pillFavShot = await st.send('Page.captureScreenshot', { format: 'png', clip: pillRect2 });
        if (pillFavShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'st-pill-favs.png'), Buffer.from(pillFavShot.result.data, 'base64'));
    }
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="favDrawer"]').click(); 'ok'`);

    // Batch 2: Per-Character Pin + Suggest banner -> 1-click Switch to second video
    await panel.ev(`document.querySelector('#panelTabs [data-tab="library"]').click(); 'ok'`);
    const pinRes = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'pinCurrent', { scope: 'character', avatar: 'default_Seraphina.png', label: 'Seraphina', url: ${JSON.stringify(MOCK_URL_2)}, title: 'Tavern Fireplace OST', mode: 'pip' })`);
    check('batch2 pins: pinned character media saved', Boolean(pinRes?.pins?.length === 1), JSON.stringify(pinRes?.pins?.length));
    // Trigger context change for default_Seraphina.png -> Suggest banner appears on pill
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'contextChanged', { avatar: 'default_Seraphina.png', charName: 'Seraphina', chatId: 'chat_test' })`);
    check('batch2 pins: suggest banner appears on floating pill', await until(() => st.ev(`(() => { const b = document.querySelector('#st-yt-studio-pill .ytp-banner'); return b && !b.hidden && b.textContent.includes('Tavern Fireplace OST'); })()`), 6000));
    if (SHOT_DIR) {
        const libTabShot = await panel.send('Page.captureScreenshot', { format: 'png' });
        if (libTabShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'panel-library-tab.png'), Buffer.from(libTabShot.result.data, 'base64'));
    }
    // Click Switch on banner -> loads second mock video in PiP mode
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="bannerAccept"]').click(); 'ok'`);
    check('batch2 pins: 1-click Switch loads pinned video & mode', await until(() => st.ev(`document.querySelector('#st-yt-studio-pill .ytp-title')?.textContent?.includes('Tavern Fireplace OST')`), 10000));

    // Batch 2: Continue Watching resume persists and seeks on reload
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'setResume', { enabled: true, autoStart: false, url: ${JSON.stringify(MOCK_URL)}, title: 'Rainy Tavern Ambience', currentTime: 75, mode: 'pip' })`);
    const stAfterResume = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'resumeNow')`);
    check('batch2 resume: resumeNow restores saved URL & mode', Boolean(stAfterResume?.url?.includes('dQw4w9WgXcQ') && stAfterResume?.mode === 'pip'));
    const ytResumed = await a.page('watch?v=dQw4w9WgXcQ');
    check('batch2 resume: seeks video to saved timestamp (75s)', await until(() => ytResumed.ev(`Math.floor(document.getElementById('v')?.currentTime || 0) === 75`), 8000));

    // ---------- Batch 3: Morphe-Inspired Power Pack ----------
    // RYD + SponsorBlock marker on scrub bar
    check('batch3 ryd: dislike count (4.2K) displayed in ST pill', await until(() => st.ev(`document.querySelector('#st-yt-studio-pill .ytp-sub')?.textContent?.includes('4.2K')`), 6000));
    check('batch3 sb: sponsor segment marker rendered on scrub bar', await until(() => st.ev(`document.querySelectorAll('#st-yt-studio-pill .ytp-markers .ytp-seg').length >= 1`), 6000));

    // Seek into SponsorBlock segment [30, 55] -> auto-skips to 55 + shows Unskip toast -> click Unskip jumps back to 30
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'cmd', 'seek', { seconds: 35 })`);
    check('batch3 sb: auto-skips sponsor segment to 55s', await until(() => ytResumed.ev(`Math.floor(document.getElementById('v')?.currentTime || 0) === 55`), 6000));
    check('batch3 sb: Unskip toast appears on floating pill', await until(() => st.ev(`(() => { const b = document.querySelector('#st-yt-studio-pill .ytp-banner'); return b && !b.hidden && b.textContent.includes('SponsorBlock skipped sponsor'); })()`), 6000));
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="bannerAccept"]').click(); 'ok'`);
    check('batch3 sb: clicking Unskip jumps back to 30s', await until(() => ytResumed.ev(`Math.floor(document.getElementById('v')?.currentTime || 0) === 30`), 6000));

    // DeArrow clean title toggle
    await panel.ev(`document.querySelector('#panelTabs [data-tab="power"]').click(); 'ok'`);
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'setPower', { deArrow: true, ghostPlay: true, declutter: { hideShorts: true } })`);
    check('batch3 dearrow: clean title replaces raw title in pill', await until(() => st.ev(`document.querySelector('#st-yt-studio-pill .ytp-title')?.textContent?.includes('Calm Rain & Hearth Ambience')`), 6000));
    check('batch3 declutter: hideShorts CSS injected into YouTube view', await until(() => ytResumed.ev(`document.getElementById('yt-studio-power-css')?.textContent?.includes('ytd-reel-shelf-renderer')`), 5000));

    // Ghost Play blocks /api/stats/watchtime via webRequest filter
    await ytResumed.ev(`fetch('/api/stats/watchtime?docid=dQw4w9WgXcQ').catch(() => 'blocked'); 'ok'`);
    check('batch3 ghost: history telemetry request blocked & counted', await until(async () => {
        const s = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'state')`);
        return (s?.stats?.blockedHistory || 0) >= 1;
    }, 5000));

    // Never Nag auto-dismisses "Continue watching?" dialog
    await ytResumed.ev(`(() => {
        const d = document.createElement('yt-confirm-dialog-renderer');
        d.style.cssText = 'position:fixed;left:10px;top:10px;display:block;';
        d.innerHTML = '<span>Video paused. Continue watching?</span><button id="confirm-button" onclick="this.parentElement.dataset.clicked=1;this.parentElement.style.display=\\'none\\'">Yes</button>';
        document.body.appendChild(d);
    })()`);
    check('batch3 neverNag: auto-dismisses idle confirm dialog', await until(() => ytResumed.ev(`document.querySelector('yt-confirm-dialog-renderer')?.dataset?.clicked === '1'`), 5000));

    // A-B Section Loop + Bookmarks
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'abSetA', 10)`);
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'abSetB', 20)`);
    await ytResumed.ev(`document.getElementById('v').currentTime = 25; 'ok'`);
    check('batch3 ab-loop: wraps playback from 25s back to 10s', await until(() => ytResumed.ev(`Math.floor(document.getElementById('v')?.currentTime || 0) === 10`), 5000));
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'abClear')`);
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'bmAdd', { time: 15, label: 'Chorus' })`);
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'bmJump', 15)`);
    check('batch3 bookmarks: saved and jumps to 15s', await until(() => ytResumed.ev(`Math.floor(document.getElementById('v')?.currentTime || 0) === 15`), 5000));

    if (SHOT_DIR) {
        await sleep(200);
        const pwShot = await panel.send('Page.captureScreenshot', { format: 'png' });
        if (pwShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'panel-power-tab.png'), Buffer.from(pwShot.result.data, 'base64'));
    }

    // ---------- Batch 4: Web Audio EQ, Sleep, Auto-Duck, Adaptive Glass, Lyrics, Hotkeys ----------
    await panel.ev(`document.querySelector('#panelTabs [data-tab="audio"]').click(); 'ok'`);

    // 1) Web Audio EQ + Loudness Normalization activates audio graph
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'setAudio', { eqPreset: 'bass', normalize: true, autoDuck: true, duckLevel: 0.2, pauseWhenMuted: true })`);
    check('batch4 audio: Web Audio EQ & normalizer graph attached', await until(async () => {
        const s = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'state')`);
        return Boolean(s?.playback?.audioEngineActive);
    }, 6000));

    // 2) Auto-Duck lowers gain factor to 0.2 during TTS, restores to 1 after
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'ttsSpeaking', true)`);
    check('batch4 duck: gain ducks to 0.2 while ST TTS speaks', await until(async () => {
        const s = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'state')`);
        return s?.ttsDucked === true && Math.abs((s?.playback?.gainFactor ?? 1) - 0.2) < 0.05;
    }, 6000));
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'ttsSpeaking', false)`);
    check('batch4 duck: gain restores to 1.0 after TTS ends', await until(async () => {
        const s = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'state')`);
        return s?.ttsDucked === false && Math.abs((s?.playback?.gainFactor ?? 0) - 1) < 0.05;
    }, 6000));

    // 3) Sleep timer starts & cancels cleanly
    const slOn = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'sleepStart', 15)`);
    check('batch4 sleep: countdown active (~15m)', (slOn?.sleepRemainingSec || 0) > 800, String(slOn?.sleepRemainingSec));
    const slOff = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'sleepCancel')`);
    check('batch4 sleep: cancel clears timer', slOff?.sleepRemainingSec === 0);

    // 4) Pause When Muted pauses playback automatically
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'cmd', 'play')`);
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'cmd', 'toggleMute')`);
    check('batch4 pauseWhenMuted: pauses video on mute', await until(() => ytResumed.ev(`document.getElementById('v')?.paused === true`), 5000));

    // 5) Adaptive Liquid Glass extracts dominant accent color from video frame
    check('batch4 glass: dominant accentColor extracted and applied to pill', await until(() => st.ev(`/^#[0-9a-f]{6}$/i.test(document.getElementById('st-yt-studio-pill')?.style.getPropertyValue('--yt-accent')?.trim() || '')`), 6000));

    // 6) Synced Lyrics drawer highlights active line (15s) and click-to-seek jumps to 30s
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="lyricsDrawer"]').click(); 'ok'`);
    check('batch4 lyrics: active synced line highlighted for 15s', await until(() => st.ev(`document.querySelector('#st-yt-studio-pill .ytp-lyric-line.active')?.textContent?.includes('Firelight warms')`), 6000));
    await st.ev(`document.querySelector('#st-yt-studio-pill .ytp-lyric-line[data-lyric-time="30"]').click(); 'ok'`);
    check('batch4 lyrics: clicking lyric line seeks video to 30s', await until(() => ytResumed.ev(`Math.floor(document.getElementById('v')?.currentTime || 0) === 30`), 6000));
    await st.ev(`document.querySelector('#st-yt-studio-pill [data-act="lyricsDrawer"]').click(); 'ok'`);

    // 7) Hotkey Alt+Shift+B toggles Video Background Mode, but NOT when typing in an input
    await st.ev(`(() => { const inp = document.createElement('input'); inp.id = 'yt-test-inp'; document.body.appendChild(inp); inp.focus(); inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', altKey: true, shiftKey: true, bubbles: true })); inp.remove(); })()`);
    await sleep(250);
    check('bug-hunt hotkey: ignored inside focused text input', await st.ev(`!document.documentElement.classList.contains('st-yt-bg-active')`));
    await st.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', altKey: true, shiftKey: true, bubbles: true })); 'ok'`);
    check('batch4 hotkey: Alt+Shift+B toggles background mode', await until(() => st.ev(`document.documentElement.classList.contains('st-yt-bg-active')`), 6000));

    // Bug-hunt: bg.autoMute + pauseWhenMuted does NOT pause the background video
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'setBg', { autoMute: true })`);
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'cmd', 'play')`);
    await sleep(600);
    check('bug-hunt bg-mute: pauseWhenMuted does not pause silent background video', await ytResumed.ev(`document.getElementById('v')?.muted === true && document.getElementById('v')?.paused === false`));
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'setBg', { autoMute: false })`);

    if (SHOT_DIR) {
        await sleep(250);
        const auShot = await panel.send('Page.captureScreenshot', { format: 'png' });
        if (auShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'panel-audio-tab.png'), Buffer.from(auShot.result.data, 'base64'));
    }

    // ---------- Batch 5: Chrome Extensions Bridge + Built-in Userscript Manager ----------
    await panel.ev(`document.querySelector('#panelTabs [data-tab="ext"]').click(); 'ok'`);

    // 1) Chrome extensions list is exposed in state
    const extState = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'state')`);
    check('batch5 crx: chromeExtensions list exposed in state', Array.isArray(extState?.chromeExtensions));

    // 2) Fetch .user.js preview from mock URL
    const preview = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'usFetchPreview', ${JSON.stringify(`http://127.0.0.1:${mockPort}/mock-script.user.js`)})`);
    check('batch5 us: URL fetch preview parses @name and @grant', preview?.meta?.name === 'YT Mock Enhancer' && preview?.meta?.grant?.includes('GM_xmlhttpRequest'), JSON.stringify(preview?.meta));

    // 3) Install fetched userscript -> GM_addStyle + GM_setValue/GM_getValue + GM_xmlhttpRequest all run
    const afterInstall = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'usSave', ${JSON.stringify({ code: preview.code, sourceUrl: preview.sourceUrl, enabled: true })})`);
    const usId = afterInstall?.userscripts?.find(x => x.meta?.name === 'YT Mock Enhancer')?.id;
    check('batch5 us: installed script saved and active', Boolean(usId));
    check('batch5 us: GM_addStyle injected style tag into YouTube view', await until(() => ytResumed.ev(`!!document.querySelector('style[data-yt-studio-us]')`), 5000));
    const usRes = await until(() => ytResumed.ev(`window.__usResult && window.__usResult.xhr ? window.__usResult : null`), 6000);
    check('batch5 us: GM_getValue & GM_xmlhttpRequest work end-to-end', Boolean(usRes?.got === 'hello-from-us' && String(usRes?.xhr || '').includes('"pong":true')), JSON.stringify(usRes));
    // Verify GM_setValue persisted to data.json
    const persistedUs = await until(async () => {
        try {
            const raw = JSON.parse(fs.readFileSync(path.join(DATA, 'extensions', 'youtube-studio', 'data.json'), 'utf8'));
            return raw?.usStorage?.[usId]?.greeting === 'hello-from-us';
        } catch { return false; }
    }, 5000);
    check('batch5 us: GM_setValue persisted to add-on storage', persistedUs);

    // 4) Broken userscript is isolated (reports error status, player keeps working)
    const brokenCode = `// ==UserScript==\n// @name Broken Test Script\n// @match http://127.0.0.1:*/*\n// ==/UserScript==\nthrow new Error('broken_script_boom');`;
    const afterBroken = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'usSave', ${JSON.stringify({ code: brokenCode, enabled: true })})`);
    const brokenScript = afterBroken?.userscripts?.find(x => x.meta?.name === 'Broken Test Script');
    check('batch5 us: broken script error isolated & reported in state', Boolean(brokenScript?.status === 'error' && String(brokenScript?.error || '').includes('broken_script_boom')), JSON.stringify(brokenScript));
    check('batch5 us: YouTube player bridge unaffected after broken script', await ytResumed.ev(`Boolean(window.__ytStudio?.readState?.()?.ok)`));

    if (SHOT_DIR) {
        await sleep(250);
        const extShot = await panel.send('Page.captureScreenshot', { format: 'png' });
        if (extShot?.result?.data) fs.writeFileSync(path.join(SHOT_DIR, 'panel-ext-tab.png'), Buffer.from(extShot.result.data, 'base64'));
    }

    // 4b) Security: raw page script cannot invoke gm:xhr without per-session token
    const spoofXhr = await ytResumed.ev(`await window.__stAddonWebview.invoke('gm:xhr', 'wrong-token', ${JSON.stringify(usId)}, { url: location.origin + '/us-ping' })`);
    check('bug-hunt sec: unauthorized gm:xhr from page rejected', spoofXhr?.ok === false && String(spoofXhr?.error || '').includes('Unauthorized'), JSON.stringify(spoofXhr));

    // 5) Toggle off disables script & removes injected <style>, remove deletes cleanly
    const afterToggle = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'usToggle', ${JSON.stringify(usId)}, false)`);
    check('batch5 us: toggle off disables script', afterToggle?.userscripts?.find(x => x.id === usId)?.enabled === false);
    check('bug-hunt us: toggle off removes injected GM_addStyle tag', await until(() => ytResumed.ev(`!document.querySelector('style[data-yt-studio-us="${usId}"]')`), 4000));
    await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'usRemove', ${JSON.stringify(usId)})`);
    const afterRemove = await st.ev(`await window.SillyTavernDesktop.invoke('youtube-studio', 'usRemove', ${JSON.stringify(brokenScript?.id || '')})`);
    check('batch5 us: remove deletes scripts cleanly', (afterRemove?.userscripts?.length || 0) === 0);

    ytResumed.close();

    panel.close();

    // Disable add-on -> clean teardown (Off means off)
    await a.launcher.ev(`await D.extSetEnabled('youtube-studio', false); 'ok'`);
    check('disable: top-bar button removed', await until(() => bar.ev(`document.querySelectorAll('#addonBarBtns button').length === 0`), 8000));
    check('disable: floating pill removed from ST', await until(() => st.ev(`!document.getElementById('st-yt-studio-pill')`), 8000));
    check('disable: media view destroyed', await until(async () => !(await views(a).then(mockView)), 8000));

    st.close();
    bar.close();
    await a.quit();
} finally {
    mockServer.closeAllConnections?.();
    mockServer.close();
}

finish();
