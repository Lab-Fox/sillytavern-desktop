// SillyTavern Desktop — main process
// Wraps the SillyTavern server as a hidden child process and
// renders it in a dedicated Chromium window. No cmd, ever.
import { app, BrowserWindow, Menu, Tray, nativeImage, ipcMain, shell, dialog, clipboard, session, screen, safeStorage } from 'electron';
import { spawn, execFileSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import http from 'http';
import { fileURLToPath } from 'url';
import { setupUserscripts } from './userscripts.js';
import * as mx from './maintenance.js';
import * as setup from './setup.js';
import * as themes from './themes.js';
import * as themeicon from './themeicon.js';
import * as themepkg from './themepackage.js';
import * as studio from './themestudio.js';
import { check as checkTheme } from './themecheck.js';
import { StWindow, windowOf, isKeptReadyHidden } from './shell.js';
import { MODES as LAYERS, shiftDown } from './winlayer.js';
import { initThemeRoute, guardFileRequests } from './themeroute.js';
import { initAddonPages } from './addonpages.js';
import * as instances from './instances.js';
import { createBench } from './bench.js';
import { createWeb } from './web.js';
import { createSandbox } from './sandbox.js';
import { start as startBenchAi } from './bench-ai.js';
import * as ext from './extensions.js';
import * as side from './sidepanel.js';
import * as media from './mediaview.js';
import * as stconsole from './stconsole.js';
import './consolelog.js';
import * as capture from './capture.js';
import { client as stClient } from './stclient.js';
import * as stpage from './stpage.js';
import * as appUpdate from './appupdate.js';
import * as lan from './lan.js';
import * as prof from './profiles.js';
import * as dl from './downloader.js';
import * as hist from './history.js';
import * as mig from './migrate.js';
import * as sx from './stextensions.js';
import * as rt from './runtime.js';
import * as imp from './importer.js';
import * as bs from './backupsched.js';
import * as remote from './remote.js';
import * as cm from './contextmenu.js';
import * as addons from './addons.js';
import * as crx from './chromeext.js';
import * as pagekit from './pagekit.js';
import * as pluspresets from './pluspresets.js';
import * as presetorigins from './presetorigins.js';
import * as pluswheel from './pluswheel.js';
import * as pluschatfind from './pluschatfind.js';
import * as deletedchats from './deletedchats.js';
import * as recorder from './recorder.js';
import { createRescue, PAGE_WORKS, pageSays } from './serverrescue.js';
import { createLogFilter } from './logtext.js';
import * as pluspromptmgr from './pluspromptmgr.js';
import * as plusstudio from './plusstudio.js';
import { DEFAULT_TUTORIAL_STATE, cleanTutorialState } from './shared/tutorialsteps.js';
import * as perfmode from './perfmode.js';
import { GUARD as KEPT_READY_GUARD } from './keptready.js';
import { attachNoZip, isOwnServerUrl } from './nozip.js';
import * as i18n from './i18n.js';
import { t } from './i18n.js';
import https from 'https';
import * as so from './serveropts.js';
import * as tunnel from './tunnel.js';
import * as pc from './pccheck.js';
import * as ai from './aiapps.js';
import { TOOLS } from './aiapps-media.js';
import * as folders from './folders.js';
import * as datadir from './datadir.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Packaged builds run from inside a read-only asar — settings and logs must
// live in userData, and the default SillyTavern path must be computed from
// the real exe location (portable exe sits in <root>/ST-Desktop/dist).
// Where the data lives is decided here, before Electron opens anything in it
// (datadir.js). ST_DESKTOP_APPDATA stands in for %APPDATA%\SillyTavern Desktop in tests.
const OLD_DATA = process.env.ST_DESKTOP_APPDATA || app.getPath('userData');
const DATA_DIR = datadir.resolveDataDir({
    argv: process.argv, exePath: process.execPath, portableDir: process.env.PORTABLE_EXECUTABLE_DIR,
    appData: OLD_DATA, packaged: app.isPackaged,
});
if (DATA_DIR.kind === 'move') DATA_DIR.dir = datadir.runMove(OLD_DATA, DATA_DIR.beside);
if (DATA_DIR.kind !== 'flag' && DATA_DIR.dir !== app.getPath('userData')) {
    fs.mkdirSync(DATA_DIR.dir, { recursive: true });
    app.setPath('userData', DATA_DIR.dir);
    app.setPath('sessionData', DATA_DIR.dir);
}
const USER_DATA = app.getPath('userData');
fs.mkdirSync(USER_DATA, { recursive: true });
// npm's cache goes with the app's data (npm otherwise fills %LOCALAPPDATA%).
process.env.npm_config_cache = path.join(USER_DATA, 'npm-cache');
const SETTINGS_FILE = path.join(USER_DATA, 'settings.json');
const DEBUG_LOG = path.join(USER_DATA, 'desktop-debug.log');

// Folders around the app itself, searched first when looking for
// SillyTavern. Portable builds self-extract to a temp dir before running,
// so process.execPath is useless there — electron-builder hands us
// PORTABLE_EXECUTABLE_DIR instead.
function exeBases() {
    if (!app.isPackaged) return [path.resolve(__dirname, '..')];
    const bases = [];
    if (process.env.PORTABLE_EXECUTABLE_DIR) bases.push(process.env.PORTABLE_EXECUTABLE_DIR);
    bases.push(path.dirname(process.execPath));
    return bases;
}

// ---------- settings ----------
// sillytavernPath starts empty: on first launch the app searches for an
// install (see ensureInstall) or asks the user, so the exe can live anywhere.
const DEFAULT_SETTINGS = {
    sillytavernPath: '',
    profiles: [],               // [{ id, name, path }] — SillyTavern folders to switch between (profiles.js)
    remotes: [],                // [{ id, name, url, user, password: { enc } }] — SillyTavern on other computers (remote.js)
    port: 8000,
    host: '127.0.0.1',
    windowWidth: 1280,
    windowHeight: 800,
    windowFullScreen: false,
    sidePanelWidth: side.DEFAULT_WIDTH, // an add-on's side panel in the SillyTavern window (px)
    windowLayer: 'normal',      // SillyTavern window: 'normal' | 'top' (always on top) | 'bottom' (stays in background)
    tabs: true,                 // pages SillyTavern/extensions open become tabs instead of windows
    warnSecondServer: true,     // explain the shared-data risk before a second server on the same folder
    desktopExtensions: {},      // id → true for desktop extensions the user turned on
    consoleFont: '',            // console/log font; '' = the built-in pixel font
    consoleFontSize: 18,
    consoleColors: {},          // the user's colours for the console: { err: '#rrggbb', … } (consolelog.js, COLOURS); {} = the theme's
    stConsoleHeight: stconsole.DEFAULT_HEIGHT, // the console inside the SillyTavern window (stconsole.js), px
    oneWindow: true,            // while a SillyTavern window is open the launcher is out of the way and has no taskbar button
    uiFont: '',                 // the app's font: '' = Departure Mono, a built-in id (themes.UI_FONTS) or an installed font
    uiZoom: 100,                // launcher size in percent (themes.ZOOMS)
    autoStart: true,      // start server + open ST window immediately on app launch
    confirmBeforeQuit: true,
    closeToTray: false,         // closing the launcher hides it to the tray; the server keeps running
    backupBeforeUpdate: true,   // zip data/ before every update or branch switch
    checkUpdatesOnLaunch: true, // git fetch on startup so the dashboard can say "update available"
    updateOnLaunch: false,      // update SillyTavern on startup, before the server starts
    checkAppUpdates: true,      // look for a new release of this app on startup (never installs by itself)
    appPreview: false,          // also offer pre-releases of this app (preview channel, appupdate.js)
    lanAccess: false,           // phones/tablets on the same network may open SillyTavern (see lan.js)
    lanUser: 'user',            // with lanPassword: SillyTavern's login for other devices
    lanPassword: '',
    backupKeep: 10,             // automatic backups kept; manual ones are never pruned
    backupSchedule: 'off',      // 'off' | 'start' | 'daily' | 'weekly' (backupsched.js)
    backupScheduleScope: 'active', // 'active' profile or 'all' profiles
    backupScheduleDir: '',      // '' = backups/desktop in each SillyTavern folder
    backupScheduleKeep: 7,      // scheduled backups kept per profile
    ownRuntime: false,          // use this app's own Node.js and Git (runtime.js) instead of the PC's
    extInstallNoticeSeen: false, // the "extensions run code" note before installing from the app
    searchEngine: 'google',     // right-click → Search for selected text (contextmenu.js SEARCH_ENGINES)
    inspectMenu: false,         // "Inspect element" in the right-click menu (for extension makers)
    chromeExtDisabled: [],      // Chrome extension ids turned off (installed but not loaded; chromeext.js)
    theme: 'sillytavern',       // launcher theme id (see themes.js)
    themesKept: [],             // themes with CSS the user said yes to, as "<id>:<hash of the CSS>"
    themeAnimations: 'on',      // a theme's moving parts: on, focused (only while the launcher has focus), off
    themeOptions: {},           // the user's choices per theme: { "<id>": { "<option>": value } }
    themeWatch: false,          // for theme authors: apply the active theme's files as they change
    themeScenes: [],            // live scenes the user allowed, as "<id>:<hash of the scene's files>"
    themeScenesAsked: [],       // the same for scenes the user has answered about, yes or no
    language: '',               // the app's language (i18n.js); '' = Windows' language
    syncStLanguage: true,       // a language change also sets SillyTavern's own language (where it has it)
    stLanguage: null,           // { code, done: [partitions] } after a change: each session gets it once
    serverOverrides: {},        // SillyTavern options the app sets as SILLYTAVERN_* variables (serveropts.js); config.yaml is never written
    https: false,               // serve SillyTavern over https with the app's own certificate (serveropts.certificate)
    companions: [],             // [{ id, name, path, args, stop }] programs started with SillyTavern ("Start with SillyTavern")
    appsDir: '',                // AI apps and models (aiapps.js); '' = "ai-apps" next to the SillyTavern folder
    appOptions: {},             // app id → { model, ctx, layers, port, … }
    appAutostart: {},           // app id → true: started with SillyTavern
    civitaiKey: null,           // { enc } (safeStorage) — Civitai API key for picture-model downloads; never sent to the launcher
    performance: { mode: 'auto', custom: {} }, // Off / Auto / High / Custom (pagekit.js, perfmode.js); custom: { smooth: bool, … }
    plus: false,                // SillyTavern+ (pagekit.js, page/presets.js, page/layout.js, page/plus.js); off until asked
    plusParts: { ...pagekit.DEFAULT_PLUS_PARTS }, // its switches; most are on the page "SillyTavern+" in SillyTavern's Settings (page/pluspage.js)
    plusMoved: 26,              // (settings from before Batch 26 don't have it: pagekit.movePlusParts)
    plusNews: false,            // the card "Things moved" is still to be shown
    tutorial: { ...DEFAULT_TUTORIAL_STATE }, // Interactive Tutorial progress (Batch 18)
};
function loadSettings() {
    try {
        const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')), s = { ...DEFAULT_SETTINGS, ...raw };
        Object.assign(s, pagekit.movePlusParts(raw));
        delete s.completionMode; delete s.completionAuto; // (what is shown always follows the connection now)
        s.tutorial = cleanTutorialState(s.tutorial);
        return s;
    } catch {
        return { ...DEFAULT_SETTINGS, plusParts: { ...pagekit.DEFAULT_PLUS_PARTS }, tutorial: { ...DEFAULT_TUTORIAL_STATE } };
    }
}
// Write then rename: a crash mid-write must not wipe the settings.
function saveSettings(s) {
    fs.writeFileSync(`${SETTINGS_FILE}.tmp`, JSON.stringify(s, null, 4));
    fs.renameSync(`${SETTINGS_FILE}.tmp`, SETTINGS_FILE);
}
let settings = loadSettings();
// Settings from before profiles: the folder in use becomes the first profile.
if (prof.normalize(settings)) saveSettings(settings);
// Graphics card off (Custom, perfmode.js) is a Chromium switch: it only
// takes effect when this process starts. The menu asks to restart for it.
if (perfmode.resolve(settings.performance, {}).gpu === false) app.commandLine.appendSwitch('disable-gpu');
// What the launcher gets: everything but the phone-access password and the
// remote logins (the launcher asks for remote.list() instead).
const publicSettings = () => ({ ...settings, remotes: undefined, civitaiKey: undefined, lanPassword: settings.lanPassword ? '********' : '' });
let userscriptsDir = path.join(USER_DATA, 'userscripts');
const systemLanguage = () => { try { return i18n.detect(app.getPreferredSystemLanguages()); } catch { return 'en'; } };
i18n.setLanguage(settings.language || systemLanguage());

// Chromium's native occlusion stays on: together with backgroundThrottling
// (see stWebPreferences) a SillyTavern window hidden behind other windows
// stops drawing. (It used to be turned off because the top bar came back
// blank after "Stay in background"; that no longer happens, checked 2026-10-31.)

// ---------- single instance lock ----------
// `--quit` comes from the installer before it replaces the app: it closes a
// running copy and never starts one itself.
const quitOnly = process.argv.includes('--quit');
const gotLock = app.requestSingleInstanceLock() && !quitOnly;
if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', (_e, argv) => {
        if (!argv.includes('--quit')) {
            // "Open with SillyTavern Desktop" while the app runs.
            const files = importArgs(argv), w = !files.length && oneWindowNow() && [...stWins].find(x => !x.isDestroyed() && !x.hidden);
            // (its icon clicked again while SillyTavern is open: back to SillyTavern)
            if (w) w.focus(); else showLauncher();
            if (files.length) offerImport(files);
            return;
        }
        // will-quit stops the servers and writes the log.
        logLine('Closing for the installer (update or uninstall).');
        isQuitting = true;
        app.quit();
    });
}

// ---------- server manager ----------
// attached: we found a server we didn't spawn, so we can't stop it.
const rescueRules = createRescue();
let rescuing = false; // it ended by itself and starts again
const forFile = createLogFilter();
const serverState = { child: null, running: false, attached: false, startedAt: 0, logs: [], envKey: '', perfKey: '', applied: null };

function broadcast(channel, ...args) {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, ...args);
    if (channel === 'server-started' || channel === 'server-stopped') { ext.emit(channel); updateTray(); }
    if (channel === 'profiles') applyThemeIcons();
}

// The server prints in bursts of hundreds of lines at startup. Lines are
// collected for a moment and then written and sent to the launcher together,
// instead of one disk write and one message per line.
const LOG_FLUSH_MS = 60;
const LOG_MAX_BYTES = 2 * 1024 * 1024; // then the old log moves to desktop-debug.old.log
let pendingLog = [], pendingFile = [];
let logStream = null;
let logBytes = 0; // size of the current log file, counted while writing

// Checked while the app runs too: a long session used to grow the log far
// past the limit, since the size was only looked at on launch.
function openLog() {
    logBytes = 0;
    try {
        const size = fs.statSync(DEBUG_LOG).size;
        if (size > LOG_MAX_BYTES) fs.renameSync(DEBUG_LOG, DEBUG_LOG.replace(/\.log$/, '.old.log'));
        else logBytes = size;
    } catch { /* no log yet */ }
    logStream = fs.createWriteStream(DEBUG_LOG, { flags: 'a' });
    logStream.on('error', () => { /* disk hiccup — don't die over it */ });
}
function rotateLog() {
    const old = logStream;
    logStream = null;
    // Renamed once the old stream's last write is on disk.
    old.end(() => { if (!logStream) openLog(); });
}

function flushLog({ sync = false } = {}) {
    if (!pendingLog.length) return;
    const lines = pendingLog;
    const text = `${pendingFile.join('\n')}\n`;
    pendingLog = []; pendingFile = [];
    if (sync) { try { fs.appendFileSync(DEBUG_LOG, text); } catch { /* quitting anyway */ } } else {
        if (!logStream) openLog();
        logStream.write(text);
        logBytes += Buffer.byteLength(text);
        if (logBytes > LOG_MAX_BYTES) rotateLog();
    }
    if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('server-log', lines);
    stconsole.send(lines);
    // An error nobody has seen: a dot on the console's button in the SillyTavern window.
    const { added, changed } = seenLog.add(lines);
    if (!consoleError && !stconsole.anyOpen() && [...added, ...changed].some(e => e.level === 'err')) { consoleError = true; stWins.forEach(w => { if (!w.isDestroyed()) w.push(); }); }
}
const seenLog = globalThis.StConsoleLog.createLog();
let consoleError = false;
const LOG_KEPT = 6000, LOG_LINE_MAX = 20000; // (one line can be a picture of several MB)
let clearedAt = 0; // the SillyTavern window's console was emptied then

// src: 'app' (this app), 'out' or 'err' (what SillyTavern's server prints). The console tells them apart; a line keeps
// its spaces at the front, they say what belongs together (consolelog.js).
function logLine(line, src) {
    // Strip ANSI color codes — the server colors its output for terminals.
    const now = new Date(), at = `[${now.toLocaleTimeString()}] `, server = src === 'out' || src === 'err', text = String(line).replace(/\x1b\[[0-9;]*m/g, '');
    const entry = { at: now.getTime(), src: server ? src : 'app', text: (text.length > LOG_LINE_MAX ? `${text.slice(0, LOG_LINE_MAX)} …` : text).trimEnd() };
    serverState.logs.push(entry);
    if (serverState.logs.length > LOG_KEPT) serverState.logs.splice(0, LOG_KEPT / 10);
    if (!pendingLog.length) setTimeout(flushLog, LOG_FLUSH_MS);
    pendingLog.push(entry);
    pendingFile.push(at + forFile(server ? `${src === 'err' ? '[stderr] ' : ''}${text.trim()}` : text)); // (the file is what people send along: no chats in it)
}
pagekit.init({ logLine });
if (recorder.init({ userData: USER_DATA, version: app.getVersion(), env: process.env, on: settings.recorder !== false, logLine })) { recorder.watchApp(); pagekit.setRecorder(recorder.isOn()); app.on('will-quit', () => recorder.flush(true)); }
capture.initCapture({
    isRecorderOn: () => recorder.isOn(),
    mark: (raw, wc) => recorder.mark(raw, wc),
    marks: () => recorder.marks(), changeMark: (t, word) => recorder.changeMark(t, word), pictureFile: name => recorder.pictureFile(name),
    lastMark: () => { const n = recorder.isOn() && recorder.marks()[0]; return n && Date.now() - n.t < 45 * 60000 ? { t: n.t, word: String(n.word || '').slice(0, 90) } : null; },
    openFolder: () => { fs.mkdirSync(recorder.folder(), { recursive: true }); shell.openPath(recorder.folder()); },
    nameOf: tokens => { const id = recorder.placeOf(tokens); return id ? recorder.wordsOf(id) : ''; },
    logLine,
    getMoment: async stWin => {
        const wc = stWin?.active?.view?.webContents;
        if (!wc || wc.isDestroyed()) return null;
        return Promise.race([
            wc.executeJavaScript(`(() => { const r = window.__stDesktopPageKit?.parts?.recorder; return typeof r?.moment === 'function' ? r.moment() : null; })()`, false).catch(() => null),
            new Promise(resolve => setTimeout(() => resolve(null), 300)),
        ]);
    },
});
pagekit.update(settings);
pluspresets.init({ userData: USER_DATA, logLine });
presetorigins.init({ userData: USER_DATA, logLine });
pluswheel.init({ userData: USER_DATA, logLine });
pluschatfind.init({ userData: USER_DATA, logLine });
deletedchats.init({ userData: USER_DATA, logLine });
pluspromptmgr.init({ userData: USER_DATA, logLine });
plusstudio.init({ userData: USER_DATA, logLine });

// A kept-ready hidden page asks for the quiet guard (keptready.js, Batch 13.3).
ipcMain.on('st:kept-ready-guard', e => {
    e.returnValue = isKeptReadyHidden(e.sender) ? KEPT_READY_GUARD : null;
});

// ---------- performance modes (perfmode.js, Batch 13) ----------
// What this PC can do (cores, memory, graphics card, library size) is read
// once and kept for a short while: the menu and every server start use it.
let pcCache = null; // { at, pc }
let pcPending = null;
function fallbackPc() {
    const threads = Math.max(1, os.cpus().length);
    return {
        cores: Math.max(1, Math.ceil(threads / 2)), threads,
        ramGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
        freeGB: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
        gpus: [], gpu: null, libraryMB: 0,
    };
}
async function pcFacts({ fresh = false } = {}) {
    if (!fresh && pcCache && Date.now() - pcCache.at < 20000) return pcCache.pc;
    if (pcPending) return pcPending;
    pcPending = (async () => {
        try {
            const pc = await perfmode.detect({ stRoot: stRoot(), fresh });
            pcCache = { at: Date.now(), pc };
        } catch (e) {
            logLine(`ERROR: could not read this PC's performance info: ${e.message}`);
            if (!pcCache) pcCache = { at: Date.now(), pc: fallbackPc() };
        }
        return pcCache.pc;
    })().finally(() => { pcPending = null; });
    return pcPending;
}
const perfOptions = () => ({ autoStart: settings.autoStart });
// Sync form for needsRestart(): uses the cached PC (or a safe guess before
// the first detect has finished).
const currentProfile = (pc = pcCache?.pc || fallbackPc()) => perfmode.resolve(settings.performance, pc, perfOptions());
const perfKey = p => JSON.stringify({ cache: p.memoryCacheMB, heap: p.maxOldSpaceMB ?? null, cores: p.cores, priority: p.priority });
const appliedOf = p => ({
    mode: p.mode, memoryCacheMB: p.memoryCacheMB, priority: p.priority,
    cores: p.cores, maxOldSpaceMB: p.maxOldSpaceMB, gpu: p.gpu,
});
// Page parts that said they cannot work on the SillyTavern pages now open.
function collectFailures() {
    const out = [];
    for (const w of stWins) {
        if (w.isDestroyed?.()) continue;
        for (const tab of w.tabs) {
            const inst = tab.instance;
            if (!inst || inst.anyWeb || inst.kind === 'remote') continue;
            const wc = tab.view.webContents;
            if (wc.isDestroyed()) continue;
            let st = {};
            try { st = pagekit.status(wc) || {}; } catch { continue; }
            for (const [part, v] of Object.entries(st)) {
                if (typeof v === 'string' && v.startsWith('not possible:')) {
                    out.push({ part, reason: v.replace(/^not possible:\s*/, ''), kind: inst.kind });
                }
            }
        }
    }
    return out;
}
async function perfInfo() {
    const pc = await pcFacts();
    const prof = currentProfile(pc);
    const cleaned = perfmode.cleanChoice(settings.performance);
    const disabled = app.commandLine.hasSwitch('disable-gpu');
    return {
        mode: prof.mode,
        custom: cleaned.custom,
        autoStart: settings.autoStart,
        pcLine: perfmode.pcLine(pc),
        limits: perfmode.limits(pc),
        profiles: perfmode.profiles(settings.performance, pc, perfOptions()),
        server: { applied: serverState.applied, needsRestart: needsRestart() },
        gpu: { disabled, pending: (prof.gpu === false) !== disabled },
        failures: collectFailures(),
    };
}

// The main server's address: https when it runs with the app's certificate.
const scheme = () => (settings.https ? 'https' : 'http');
const mainUrl = () => `${scheme()}://${settings.host}:${settings.port}/`;
// A request to this PC's own SillyTavern (its certificate is our own, so no CA check).
function probeLocal(url, timeout, onRes, onFail) {
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, { timeout, rejectUnauthorized: false }, onRes);
    req.on('timeout', () => { req.destroy(); onFail(); });
    req.on('error', onFail);
}
function checkPortOpen() {
    return new Promise(resolve => {
        // Either scheme: a server started elsewhere may use the other one.
        let left = 2, done = false;
        const answer = ok => { if (done) return; if (ok) { done = true; resolve(true); } else if (--left === 0) resolve(false); };
        for (const s of ['http', 'https']) {
            probeLocal(`${s}://${settings.host}:${settings.port}/`, 2500, res => { res.resume(); answer(res.statusCode < 500); }, () => answer(false));
        }
    });
}

// Everything the main server gets on top of the usual variables: phone access,
// the remote link, HTTPS and the SillyTavern options chosen in Settings.
let tunnelWanted = false; // the remote link is on (never remembered across launches)
let tailscaleOn = false;  // Tailscale's addresses may connect (phone access on)
let httpsCert = null;
function mainServerEnv() {
    const env = { ...so.env(settings.serverOverrides), ...lan.serverEnv(settings) };
    if (settings.lanAccess && tailscaleOn && env.SILLYTAVERN_WHITELIST) {
        env.SILLYTAVERN_WHITELIST = JSON.stringify([...JSON.parse(env.SILLYTAVERN_WHITELIST), tunnel.TAILSCALE_RANGE]);
    }
    if (tunnelWanted && settings.lanPassword) {
        // Tunnel visitors come through cloudflared; the password is the gate.
        Object.assign(env, {
            SILLYTAVERN_WHITELISTMODE: 'false',
            SILLYTAVERN_BASICAUTHMODE: 'true',
            SILLYTAVERN_BASICAUTHUSER_USERNAME: settings.lanUser || 'user',
            SILLYTAVERN_BASICAUTHUSER_PASSWORD: settings.lanPassword,
        });
    }
    if (settings.https) {
        try {
            httpsCert = so.certificate(path.join(USER_DATA, 'certs'), ['127.0.0.1', ...lan.localNetworks().map(n => n.address)]);
            Object.assign(env, so.httpsEnv(httpsCert));
        } catch (e) { logLine(`ERROR: could not make the HTTPS certificate: ${e.message}`); }
    }
    return env;
}
// The login the running server asks for (phone access or the remote link), else null.
const serverLogin = () => (serverState.running && serverState.env?.SILLYTAVERN_BASICAUTHMODE === 'true'
    ? { user: serverState.env.SILLYTAVERN_BASICAUTHUSER_USERNAME, password: serverState.env.SILLYTAVERN_BASICAUTHUSER_PASSWORD } : null);
const envKey = env => JSON.stringify(Object.entries(env).filter(([k]) => k !== 'SILLYTAVERN_SSL_CERTPATH' && k !== 'SILLYTAVERN_SSL_KEYPATH').sort());

// ---------- start with SillyTavern ----------
// Programs or scripts started with the server; those marked `stop` end with it.
const companionKids = new Map(); // id → child process
function startCompanion(c) {
    if (companionKids.has(c.id)) return true;
    const file = String(c.path || '');
    if (!fs.existsSync(file)) { logLine(`Start with SillyTavern: "${c.name}" is not at ${file} anymore.`); return false; }
    const ext = path.extname(file).toLowerCase();
    const args = String(c.args || '').match(/"[^"]*"|\S+/g)?.map(a => a.replace(/^"|"$/g, '')) || [];
    if (['.lnk', '.url'].includes(ext)) { shell.openPath(file); logLine(`Started "${c.name}".`); return true; }
    const [cmd, cmdArgs] = ext === '.ps1' ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file, ...args]]
        : ['.bat', '.cmd'].includes(ext) ? ['cmd.exe', ['/c', file, ...args]] : [file, args];
    try {
        const kid = spawn(cmd, cmdArgs, { cwd: path.dirname(file), detached: !c.stop, stdio: 'ignore', windowsHide: false });
        kid.on('error', e => { companionKids.delete(c.id); logLine(`Could not start "${c.name}": ${e.message}`); });
        kid.on('exit', () => companionKids.delete(c.id));
        if (c.stop) companionKids.set(c.id, kid);
        else kid.unref();
        logLine(`Started "${c.name}".`);
        return true;
    } catch (e) { logLine(`Could not start "${c.name}": ${e.message}`); return false; }
}
// When the app quits, wait for taskkill: an async one never ran before the app was gone.
function stopCompanions({ wait = false } = {}) {
    for (const [id, kid] of companionKids) {
        const args = ['/PID', String(kid.pid), '/T', '/F'];
        if (wait) { try { execFileSync('taskkill', args, { windowsHide: true, stdio: 'ignore', timeout: 5000 }); } catch { /* already gone */ } }
        else spawn('taskkill', args, { windowsHide: true });
        companionKids.delete(id);
    }
}

let elevatedOk = false;
// autoStart, the Open button and the tray can ask at the same moment. The
// checks below wait (port, admin question, Tailscale) before `running` is set,
// so a second call shares the start in progress instead of spawning another node.
let serverStarting = null;
let startCancelled = false; // Stop was clicked while a start was still waiting
function startServer() {
    serverStarting ||= startServerNow().finally(() => { serverStarting = null; });
    return serverStarting;
}
async function startServerNow() {
    startCancelled = false;
    if (serverState.running) { logLine('Server is already running.'); return; }
    // An update, restore or branch switch is changing SillyTavern's files.
    if (busyStopsServer) { logLine(`Busy with "${busyTask}" — the server starts again when it has finished.`); return; }
    if (await checkPortOpen()) {
        logLine(`Port ${settings.port} is already serving - a SillyTavern server is running elsewhere. Attaching to it instead of starting a duplicate.`);
        serverState.running = true;
        serverState.attached = true;
        serverState.startedAt = Date.now();
        serverState.applied = null;
        serverState.perfKey = '';
        broadcast('server-started');
        return;
    }
    const stRoot = settings.sillytavernPath;
    if (!setup.isStRoot(stRoot)) {
        logLine(stRoot ? `ERROR: SillyTavern not found at ${stRoot}. Choose your SillyTavern folder.` : 'Choose your SillyTavern folder first.');
        broadcast('refresh');
        return;
    }
    // SillyTavern asks never to run it as administrator. Asked once per run.
    if (folders.isElevated() && !elevatedOk) {
        if (!await confirm(t('This app is running as administrator'), t('SillyTavern asks not to run it as administrator: files it makes then belong to the admin account, and other programs (or SillyTavern started normally) can\'t change them. Close the app and start it normally.'), t('Start anyway'))) {
            logLine('Not started: the app runs as administrator.');
            return;
        }
        elevatedOk = true;
    }
    warnMisplacedUserscripts(stRoot);
    logLine(`Starting SillyTavern server from ${stRoot} ...`);
    if (settings.lanAccess) tailscaleOn = (await tunnel.tailscale()).running;
    const extraEnv = mainServerEnv();
    if (settings.lanAccess) {
        const where = lan.phoneAddresses(settings.port, scheme()).map(a => a.url).join(' or ');
        logLine(where ? `Phone access is on: open ${where} on a device on the same network.` : 'Phone access is on, but this PC is not on a home network right now.');
        const older = dl.olderStatus(instances.describe(stRoot).version);
        if (older) logLine(`WARNING: phone access is on with SillyTavern ${instances.describe(stRoot).version}, which is ${older.newer} release${older.newer === 1 ? '' : 's'} behind ${older.latest}${older.fixes.length ? ', and newer releases fixed security problems' : ''}. Other devices on your network can reach it; update it or turn phone access off.`);
        if (lan.hasWhitelistTxt(stRoot)) logLine('WARNING: SillyTavern\'s whitelist.txt decides who may connect, not this app. Add your network there, or remove the file.');
    }
    const opts = Object.keys(so.clean(settings.serverOverrides));
    if (opts.length) logLine(`SillyTavern options set by this app: ${opts.join(', ')}.`);
    if (settings.https) logLine('HTTPS is on (this app\'s own certificate).');
    // The checks above can wait a while (the admin question stays open until
    // answered): Stop, or an update that began meanwhile, wins.
    if (startCancelled) { logLine('Server start cancelled.'); return; }
    if (busyStopsServer) { logLine(`Busy with "${busyTask}" — the server starts again when it has finished.`); return; }
    // Pass the port explicitly so the Settings value is what the server binds to.
    // Performance mode (perfmode.js): cache env var, Node memory limit, priority and cores.
    const pc = await pcFacts();
    if (startCancelled) { logLine('Server start cancelled.'); return; }
    if (busyStopsServer) { logLine(`Busy with "${busyTask}" — the server starts again when it has finished.`); return; }
    const profile = currentProfile(pc);
    const perfEnv = perfmode.serverEnv(profile);
    const child = spawn('node', [...perfmode.serverArgs(profile), 'server.js', '--port', String(settings.port)], {
        cwd: stRoot,
        windowsHide: true,
        env: instances.serverEnv({ ...extraEnv, ...perfEnv }),
        shell: false,
    });
    const applied = perfmode.applyProcess(child.pid, profile);
    serverState.child = child;
    child.url = mainUrl(); // (the settings may say something else by the time it ends)
    serverState.env = extraEnv;
    serverState.envKey = envKey(extraEnv); // to tell when a settings change needs a restart
    serverState.perfKey = perfKey(profile);
    serverState.applied = appliedOf(profile);
    logLine(perfmode.describe(profile, applied));
    serverState.running = true;
    serverState.startedAt = Date.now();
    broadcast('server-started');
    for (const c of settings.companions) startCompanion(c);
    for (const id of ai.autostartIds()) ai.start(id);

    // If node can't even be spawned (ENOENT etc.) we get 'error', not 'exit'.
    child.on('error', err => {
        if (serverState.child !== child) return; // an older server, already replaced
        serverState.running = false;
        serverState.child = null;
        logLine(`ERROR: failed to launch node: ${err.message}`);
        stopCompanions(); // started above; no 'exit' follows a failed spawn
        onMainServerGone();
        broadcast('server-stopped');
    });
    mx.onLines(child.stdout, l => { if (l.trim()) { if (!child.up && /is listening on/.test(l)) child.up = true; logLine(l, 'out'); } });
    mx.onLines(child.stderr, l => { if (l.trim()) logLine(l, 'err'); });
    child.on('exit', (code) => {
        if (serverState.child !== child) { // its 'error' already ran, or a newer server took over
            if (serverState.child) logLine(`An older server exited with code ${code}.`);
            return;
        }
        serverState.running = false;
        serverState.child = null;
        logLine(`Server exited with code ${code}.`);
        stopCompanions();
        const wasKeptReady = keptReadyServer;
        onMainServerGone();
        // The link points at this server; a restart for new settings brings it back.
        const next = child.stopping || isQuitting || busyStopsServer ? 'no' : rescueRules.next({ up: !!child.up });
        rescuing = next === 'restart';
        if (tunnel.running() && !restartingForSettings && !rescuing) tunnel.stop();
        broadcast('server-stopped');
        if (rescuing) rescueServer(child.url, wasKeptReady).catch(e => logLine(`ERROR: starting again failed: ${e.message}`)).finally(() => { rescuing = false; });
        else if (next === 'give-up') {
            logLine('ERROR: The server keeps ending by itself, so it isn\'t started again. The lines above say why.');
            sayInPages('error', t('SillyTavern\'s server keeps stopping by itself. The launcher\'s console says why; Start there tries again.'), true);
        }
    });
}

// The server ended and nobody asked it to: start it again. The open pages keep what they show and what is typed in them.
const mainPages = () => [...stWins].filter(w => !w.isDestroyed()).flatMap(w => w.tabs.filter(tab => tab.instance?.kind !== 'remote' && !tab.instance?.anyWeb && tab.instance?.url === mainInstance().url).map(tab => tab.view.webContents)).filter(wc => !wc.isDestroyed());
function sayInPages(kind, text, stays) { for (const wc of mainPages()) wc.executeJavaScript(pageSays(kind, text, stays)).catch(() => {}); }
async function rescueServer(oldUrl, wasKeptReady) {
    logLine('The server ended by itself. Starting it again...');
    sayInPages('warning', t('SillyTavern\'s server stopped by itself. It is starting again; what you typed stays.'));
    await new Promise(r => setTimeout(r, 1000));
    if (isQuitting || busyStopsServer) return; // (the task starts it when it is through: runTask)
    const moved = mainUrl() !== oldUrl; // another port or HTTPS was chosen while it ran
    if (moved && tunnel.running()) tunnel.stop();
    await startServer();
    if (busyStopsServer) return;
    if (!serverState.running) { if (tunnel.running()) tunnel.stop(); return; }
    waitForServerThenOpen({ openVisible: false, then: async () => {
        logLine('The server is running again.');
        if (wasKeptReady && !visibleStWindow() && !serverState.attached) keptReadyServer = true; // it stops with "kept ready", as before
        if (moved) { sayInPages('warning', t('SillyTavern\'s server is running again, but at its new address from the settings. Copy what you typed, then open SillyTavern again.'), true); return; }
        for (const wc of mainPages()) {
            const works = await Promise.race([wc.executeJavaScript(PAGE_WORKS).catch(() => false), new Promise(r => setTimeout(r, 10000, false))]);
            if (wc.isDestroyed()) continue;
            if (works) wc.executeJavaScript(pageSays('success', t('SillyTavern\'s server is running again.'))).catch(() => {});
            else wc.reload();
        }
    } });
}
let restartingForSettings = false;
// The server runs with other variables, memory limit, priority or cores than
// the settings now ask for.
const needsRestart = () => serverState.running && !serverState.attached
    && (serverState.envKey !== envKey(mainServerEnv()) || serverState.perfKey !== perfKey(currentProfile()));

// Browser userscripts dropped into plugins/ make SillyTavern try (and fail)
// to load them as server plugins. Point the user at the right place.
function warnMisplacedUserscripts(stRoot) {
    let files = [];
    try { files = fs.readdirSync(path.join(stRoot, 'plugins')).filter(f => f.endsWith('.user.js')); } catch { return; }
    for (const f of files) {
        logLine(`WARNING: plugins/${f} is a browser userscript, not a server plugin — SillyTavern will fail to load it. Move it to the userscripts folder (launcher → Open userscripts folder).`);
    }
}

function stopServer() {
    if (serverState.attached) {
        // Not ours to kill — just detach so the UI reflects reality.
        logLine('This server was started outside the app; detaching. Stop it from where it was launched.');
        serverState.attached = false;
        serverState.running = false;
        broadcast('server-stopped');
        return;
    }
    // Several quit paths call this; one taskkill is enough.
    if (serverStarting && !serverState.child) { startCancelled = true; return; } // still checking: don't spawn
    if (!serverState.child || serverState.child.stopping) return;
    serverState.child.stopping = true;
    logLine('Stopping server...');
    // taskkill /T kills the whole process tree (node spawns children e.g. transformers)
    if (process.platform === 'win32') {
        spawn('taskkill', ['/PID', String(serverState.child.pid), '/T', '/F'], { windowsHide: true });
    } else {
        serverState.child.kill('SIGTERM');
    }
}

// Start the server if needed, then open the window once it answers. Nothing
// to wait for when it didn't start (no install, busy, node missing).
async function startAndOpen() {
    keptReadyBlocked = false;
    clearKeptReadyTimer();
    await startServer();
    if (serverState.running) waitForServerThenOpen();
}

// Tabs of a SillyTavern on another computer have nothing to do with this PC's server or extensions.
const onThisPc = inst => inst?.kind !== 'remote';

// Poll the server until it answers, then open the ST window.
let waitingForServer = false;
function waitForServerThenOpen({ reload = false, openVisible = true, then = null } = {}) {
    // autoStart and the Open button can both land here; only one poller at a time.
    if (waitingForServer) return;
    waitingForServer = true;
    const started = Date.now();
    const timeout = 120000; // transformers.js can take a while on first run
    const tryFetch = () => {
        probeLocal(mainUrl(), 3000, res => {
            res.resume();
            if (res.statusCode && res.statusCode < 500) {
                waitingForServer = false;
                if (reload) stWins.forEach(w => w.reloadAll(onThisPc));
                then?.();
                if (openVisible) openSillyTavernWindow({ tuck: !reload }); // (a task that started it again: whoever is in the launcher stays there)
                // A task restarted a server that only had a hidden kept-ready page.
                else ensureKeptReady().catch(e => logLine(`ERROR: kept ready failed: ${e.message}`));
            }
            else retry();
        }, retry);
    };
    const retry = () => {
        if (!serverState.running) { waitingForServer = false; logLine('Server process died during startup — giving up on opening the window.'); return; }
        if (Date.now() - started > timeout) { waitingForServer = false; logLine('Timed out waiting for the server to respond.'); return; }
        setTimeout(tryFetch, 1000);
    };
    tryFetch();
}

// ---------- maintenance tasks ----------
// One task at a time. Tasks that change SillyTavern's files stop the server
// first (Windows locks files a running node process holds) and start it
// again afterwards if it was running.
let busyTask = '';
let busyStopsServer = false; // the running task needs the server stopped

function stopServerAndWait() {
    return new Promise(resolve => {
        if (!serverState.running) return resolve(true);
        if (serverState.attached) {
            logLine('The server was started outside this app — stop it there first.');
            return resolve(false);
        }
        const timer = setTimeout(() => { logLine('ERROR: the server did not stop within 20 seconds.'); resolve(false); }, 20000);
        serverState.child.once('exit', () => { clearTimeout(timer); setTimeout(() => resolve(true), 500); });
        stopServer();
    });
}

async function runTask(label, fn, { needsStopped = true } = {}) {
    if (busyTask) { logLine(`Busy with "${busyTask}" — wait for it to finish.`); return false; }
    busyTask = label;
    busyStopsServer = needsStopped;
    broadcast('busy', busyTask);
    let restart = false;
    let hadVisibleSt = false;
    try {
        // Extra servers on the same folder hold its files too; their tabs close.
        if (needsStopped) await instances.stopAll(stRoot());
        if (needsStopped && rescuing && !serverState.running) { // it ended by itself a moment ago: it starts after the task
            hadVisibleSt = visibleStWindow();
            restart = true;
        }
        if (needsStopped && serverState.running) {
            hadVisibleSt = [...stWins].some(w => !w.isDestroyed() && !w.hidden);
            restart = !serverState.attached;
            if (!(await stopServerAndWait())) return false;
        }
        return await fn();
    } catch (e) {
        logLine(`ERROR: ${e.message}`);
        return false;
    } finally {
        busyTask = '';
        busyStopsServer = false;
        broadcast('busy', '');
        broadcast('refresh');
        if (restart) startServer().then(() => waitForServerThenOpen({ reload: true, openVisible: hadVisibleSt }));
        else scheduleKeptReady();
    }
}

async function confirm(message, detail, okLabel) {
    // From the tray or the SillyTavern window the launcher may be hidden: no owner then.
    const owner = launcherWin && !launcherWin.isDestroyed() && launcherWin.isVisible() ? [launcherWin] : [];
    const { response } = await dialog.showMessageBox(...owner, {
        type: 'question', buttons: [okLabel, t('Cancel')], defaultId: 0, cancelId: 1, message, detail,
    });
    return response === 0;
}

const stRoot = () => settings.sillytavernPath;
const keep = () => settings.backupKeep;

// ---------- windows ----------
let launcherWin = null;
const stWins = new Set(); // SillyTavern windows (several when tabs are off)
let isQuitting = false;   // set once quitting is decided; closing the launcher then really closes it

// ---------- kept ready (perfmode keepReady, Batch 13.3) ----------
// In High (or Auto with "start the server with the app" on, or Custom's
// switch) the server and a hidden SillyTavern page wait ready once the
// launcher is idle: Open only shows the window. Never below 4 GB free memory.
// The page loads in a window that is never shown, muted and with keptready.js.
const KEPT_READY_IDLE_MS = 2500;
const KEPT_READY_WATCH_MS = 1000;
let keptReadyWin = null;      // hidden StWindow waiting to be shown
let keptReadyTimer = null;    // idle timer before starting it
let keptReadyWatch = null;    // free memory watch while it waits
let keptReadyServer = false;  // the server runs only because of kept ready
let keptReadyBlocked = false; // user stopped the server; no kept ready until a start
let keptReadyBusy = false;    // starting the server / loading the hidden page

const keptReadyFreeLow = () => {
    try { return os.freemem() < perfmode.FREE_MEMORY_FLOOR_GB * 1024 ** 3; } catch { return false; }
};
const visibleStWindow = () => [...stWins].some(w => !w.isDestroyed() && !w.hidden);
const keptReadyDesired = () => !isQuitting && !keptReadyBlocked && setup.isStRoot(stRoot()) && !!currentProfile().keepReady;
const keptReadyWanted = () => keptReadyDesired() && !busyTask && !waitingForServer;
function clearKeptReadyTimer() {
    if (keptReadyTimer) { clearTimeout(keptReadyTimer); keptReadyTimer = null; }
}
function stopKeptReadyWatch() {
    if (keptReadyWatch) { clearInterval(keptReadyWatch); keptReadyWatch = null; }
}
function closeKeptReadyWindow() {
    const w = keptReadyWin;
    keptReadyWin = null;
    if (w && !w.isDestroyed()) { try { w.win.close(); } catch { /* already gone */ } }
}
// Closes the hidden window and stops a server started only for it.
function teardownKeptReady(reason, { stopSrv = true } = {}) {
    clearKeptReadyTimer();
    stopKeptReadyWatch();
    const hadWin = !!keptReadyWin;
    closeKeptReadyWindow();
    if (reason) logLine(reason);
    const ours = keptReadyServer;
    keptReadyServer = false;
    if (stopSrv && ours && serverState.running && !serverState.attached) stopServer();
    if (hadWin) { pushWindowState(); updateTray(); }
}
// The main server exited or failed to start: a hidden page is dead too.
function onMainServerGone() {
    if (keptReadyServer) keptReadyServer = false;
    if (!keptReadyWin) return;
    clearKeptReadyTimer();
    stopKeptReadyWatch();
    closeKeptReadyWindow();
    pushWindowState();
    updateTray();
}
// One visible SillyTavern window means kept ready is no longer needed.
function otherWindowShown(instance) {
    clearKeptReadyTimer();
    const usesMain = instance && (instance.kind === 'main' || instance.kind === 'readonly' || instance.url === mainInstance().url);
    const ours = keptReadyServer;
    if (!keptReadyWin) {
        if (ours && usesMain) keptReadyServer = false; // the visible window owns the server now
        return;
    }
    keptReadyServer = false;
    stopKeptReadyWatch();
    closeKeptReadyWindow();
    if (ours && !usesMain && serverState.running && !serverState.attached) stopServer();
}
function keptReadyRevealed(w) {
    if (keptReadyWin === w) keptReadyWin = null;
    keptReadyServer = false; // the user has the window now: the server is theirs
    stopKeptReadyWatch();
    if (settings.windowFullScreen && !w.isDestroyed()) {
        try { w.win.setFullScreen(true); } catch { /* gone */ }
    }
    pushWindowState();
    updateTray();
    // The page works normally again: no mute, no quiet guard.
    for (const tab of w.tabs) {
        const wc = tab.view.webContents;
        if (wc.isDestroyed()) continue;
        const off = 'window.__stDesktopKeptReadyHidden = false;';
        try {
            for (const frame of wc.mainFrame.framesInSubtree) frame.executeJavaScript(off).catch(() => {});
        } catch { /* frame going away */ }
        try { wc.executeJavaScript(off).catch(() => {}); } catch { /* gone */ }
    }
}
function scheduleKeptReady(delay = KEPT_READY_IDLE_MS) {
    clearKeptReadyTimer();
    if (keptReadyWin || keptReadyBusy) return;
    if (keptReadyBlocked || isQuitting || !keptReadyDesired()) return;
    keptReadyTimer = setTimeout(() => {
        keptReadyTimer = null;
        ensureKeptReady().catch(e => logLine(`ERROR: kept ready failed: ${e.message}`));
    }, delay);
}
// Poll until this PC's server answers (it may still be starting).
function waitForMainServerReady(timeout = 120000) {
    return new Promise(resolve => {
        const started = Date.now();
        let done = false;
        const finish = ok => { if (done) return; done = true; resolve(ok); };
        const stopNow = () => !serverState.running || !keptReadyWanted() || visibleStWindow() || keptReadyFreeLow();
        const retry = () => {
            if (done) return;
            if (stopNow()) return finish(false);
            if (Date.now() - started > timeout) return finish(false);
            setTimeout(attempt, 200);
        };
        const attempt = () => {
            if (done) return;
            if (stopNow()) return finish(false);
            probeLocal(mainUrl(), 2500, res => {
                res.resume();
                if (res.statusCode && res.statusCode < 500) finish(true);
                else retry();
            }, retry);
        };
        attempt();
    });
}
async function ensureKeptReady() {
    if (keptReadyBusy) return;
    if (keptReadyWin && !keptReadyWin.isDestroyed()) return;
    if (!keptReadyWanted() || visibleStWindow()) return;
    if (keptReadyFreeLow()) return;
    keptReadyBusy = true;
    // True when kept ready may still go on; false after a visible window,
    // a pending Open or a stopped/off mode has taken over.
    const stillOurs = () => {
        if (waitingForServer || visibleStWindow()) {
            keptReadyServer = false; // the visible window or Open owns the server now
            return false;
        }
        if (busyTask) {
            if (keptReadyServer) keptReadyServer = false; // the task's end re-arms kept ready
            return false;
        }
        if (!keptReadyWanted()) { teardownKeptReady(null); return false; }
        return true;
    };
    try {
        if (!serverState.running) {
            await startServer();
            if (!serverState.running) return;
            keptReadyServer = !serverState.attached;
        }
        if (!stillOurs()) return;
        if (keptReadyFreeLow()) {
            if (keptReadyServer) {
                logLine('Kept ready stopped: less than 4 GB of memory is free.');
                teardownKeptReady(null);
            }
            return;
        }
        const up = await waitForMainServerReady();
        if (!up) {
            if (!stillOurs()) return;
            if (!serverState.running) { keptReadyServer = false; return; }
            if (keptReadyFreeLow()) {
                if (keptReadyServer) teardownKeptReady('Kept ready stopped: less than 4 GB of memory is free.');
                return;
            }
            if (keptReadyServer) teardownKeptReady('Kept ready stopped: the server did not answer in time.');
            return;
        }
        if (!stillOurs()) return;
        if (keptReadyWin && !keptReadyWin.isDestroyed()) return;
        const w = createStWindow(mainInstance(), { hidden: true, keptReady: true, onReveal: keptReadyRevealed });
        keptReadyWin = w;
        stopKeptReadyWatch();
        keptReadyWatch = setInterval(() => {
            if (isQuitting) { stopKeptReadyWatch(); return; }
            if (!keptReadyWin && !keptReadyServer) { stopKeptReadyWatch(); return; }
            if (!keptReadyDesired()) {
                teardownKeptReady('Kept ready stopped: the performance mode no longer keeps SillyTavern ready.');
                return;
            }
            if (keptReadyFreeLow()) {
                teardownKeptReady('Kept ready stopped: less than 4 GB of memory is free.');
                return;
            }
        }, KEPT_READY_WATCH_MS);
        updateTray();
        pushWindowState();
    } finally {
        keptReadyBusy = false;
    }
}

// A larger launcher (Settings → Size) needs a larger window, or the pages get
// squeezed below the width they're laid out for (at 150 % the smallest
// window was only 536 px wide inside). As large as the screen allows.
const LAUNCHER_MIN = [820, 560];
function fitLauncherToZoom() {
    if (!launcherWin || launcherWin.isDestroyed()) return;
    const z = (settings.uiZoom || 100) / 100;
    const area = screen.getDisplayMatching(launcherWin.getBounds()).workAreaSize;
    const minW = Math.min(Math.round(LAUNCHER_MIN[0] * z), area.width);
    const minH = Math.min(Math.round(LAUNCHER_MIN[1] * z), area.height);
    launcherWin.setMinimumSize(minW, minH);
    const [w, h] = launcherWin.getSize();
    if (!launcherWin.isMaximized() && (w < minW || h < minH)) launcherWin.setSize(Math.max(w, minW), Math.max(h, minH));
}

function createLauncherWindow() {
    launcherWin = new BrowserWindow({
        width: 1040,
        height: 720,
        minWidth: 820,
        minHeight: 560,
        resizable: true,
        backgroundColor: themes.get(activeThemeId()).colors.bg,
        title: 'SillyTavern Desktop',
        icon: currentThemeIcon().img || path.join(__dirname, 'icon.ico'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    Menu.setApplicationMenu(null);
    // The only frames in the launcher are a theme's sealed scenes, and CSP doesn't
    // cover WebRTC: without this one could send packets to any address.
    launcherWin.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    launcherWin.loadFile('launcher.html').catch(() => {});
    launcherWin.webContents.on('did-finish-load', () => {
        if (pendingNavigate && launcherWin && !launcherWin.isDestroyed()) {
            const p = pendingNavigate;
            pendingNavigate = null;
            launcherWin.webContents.send('navigate', p);
        }
    });
    // In the main process, so it works however broken a theme leaves the page.
    launcherWin.webContents.on('before-input-event', (e, input) => {
        if (input.type !== 'keyDown' || input.isAutoRepeat) return;
        if (input.key === 'F8' && !input.control && !input.alt && !input.meta && !input.shift) {
            e.preventDefault();
            capture.start({ win: launcherWin, from: 'launcher' });
            return;
        }
        if (!input.control || !input.alt || !input.shift || input.key.toLowerCase() !== 't') return;
        e.preventDefault();
        logLine('Theme reset to the default (Ctrl+Alt+Shift+T).');
        setTheme(themes.BUILTIN[0].id);
    });
    attachLauncherMenu(launcherWin.webContents);
    fitLauncherToZoom();
    // With the tray on, closing only hides the launcher.
    launcherWin.on('close', e => {
        if (isQuitting) return;
        if (tray) {
            e.preventDefault();
            launcherWin.hide();
            if (!trayHintShown) {
                trayHintShown = true;
                tray.displayBalloon({ iconType: 'info', title: t('SillyTavern Desktop is still running'), content: serverState.running ? t('The server keeps running. Click the tray icon to open the launcher.') : t('Click the tray icon to open the launcher.') });
            }
            return;
        }
        if (!visibleStWindow() && serverState.running && settings.confirmBeforeQuit) {
            if (confirmQuitDialog(launcherWin) !== 0) {
                e.preventDefault();
                return;
            }
            isQuitting = true;
        }
    });
    // Windows shutting down or signing out must not be held up by the tray.
    launcherWin.on('minimize', () => { if (oneWindowNow()) setTimeout(() => { if (launcherWin && !launcherWin.isDestroyed() && launcherWin.isMinimized()) { launcherTucked = true; launcherWin.hide(); } }, 0); });
    launcherWin.on('show', () => { if (consoleError) { consoleError = false; stWins.forEach(w => w.push()); } });
    launcherWin.on('query-session-end', () => { isQuitting = true; });
    launcherWin.on('session-end', () => { isQuitting = true; });
    launcherWin.on('closed', () => {
        setTimeout(benchAlone, 0);
        launcherWin = null;
        // Without a tray or any visible SillyTavern window, tear down the hidden
        // kept-ready window so window-all-closed fires instead of hanging invisibly.
        if (!tray && !visibleStWindow()) teardownKeptReady(null, { stopSrv: false });
    });
}

// ---------- language ----------
// The app's language changes at once: the launcher and the top bars reload,
// menus and dialogs use it from then on. SillyTavern's own language is a
// localStorage value per session; after a change every session gets it once
// (so choosing another one in SillyTavern later sticks).
let stLangReload = false; // open SillyTavern pages still show the old language
// SillyTavern keeps the language per session and address (another port is another value).
const partKey = (instance, wc) => {
    let host = '';
    try { host = new URL(wc.getURL()).host; } catch { /* not loaded yet */ }
    return `${instance.webPreferences?.partition || 'default'}|${host}`;
};
function stLanguageTo(wc, instance, reload) {
    const s = settings.stLanguage;
    if (!/^https?:/.test(wc.getURL())) return false; // a status page, not SillyTavern yet
    const key = partKey(instance, wc);
    if (!s || s.code !== i18n.current().st || s.done.includes(key)) return false;
    s.done.push(key);
    saveSettings(settings);
    const code = JSON.stringify(s.code);
    wc.executeJavaScript(`try { if (localStorage.getItem('language') !== ${code}) { localStorage.setItem('language', ${code}); ${reload ? 'location.reload();' : ''} } } catch {}`).catch(() => {});
    return true;
}
function setAppLanguage(id) {
    if (id && !i18n.byId(id)) return false;
    const before = i18n.current().id;
    settings.language = id;
    i18n.setLanguage(id || systemLanguage());
    const code = i18n.current().st, other = i18n.current().id !== before;
    settings.stLanguage = settings.syncStLanguage && code ? { code, done: [] } : null;
    let open = 0;
    for (const w of stWins) for (const tab of w.tabs) if (!tab.instance.anyWeb && (stLanguageTo(tab.view.webContents, tab.instance, false) || (other && /^https?:/.test(tab.view.webContents.getURL())))) open++; // (SillyTavern+ and Ask mode change with the next load, too)
    stLangReload = open > 0;
    saveSettings(settings);
    logLine(`Language: ${i18n.current().english}.`);
    if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.reload();
    mainInstance();
    if (readOnlyInst) readOnlyInstance();
    for (const w of stWins) w.reloadBar();
    stconsole.reload();
    updateTray();
    return true;
}
const languageMenu = () => i18n.LANGUAGES.map(l => ({
    label: l.id === 'en' ? l.name : `${l.name} — ${l.english}`, type: 'radio', checked: i18n.current().id === l.id, click: () => setAppLanguage(l.id),
}));
ipcMain.on('i18n-dict', e => {
    e.returnValue = { ...i18n.forPage(), chosen: settings.language, system: systemLanguage(), stSync: settings.syncStLanguage, stReload: stLangReload && stWins.size > 0 };
});
ipcMain.handle('set-language', (_e, id) => setAppLanguage(String(id || '')));
ipcMain.handle('set-st-language-sync', (_e, on) => {
    settings.syncStLanguage = !!on;
    saveSettings(settings);
    broadcast('settings', publicSettings());
    return true;
});
ipcMain.handle('st-language-reload', async () => {
    stLangReload = false;
    for (const w of stWins) w.reloadAll(inst => !inst.anyWeb);
    return true;
});

// ---------- tray ----------
// Only there while the closeToTray setting is on.
let tray = null;
let trayHintShown = false;

function trayMenu() {
    const w = stWindowState();
    return [
        { label: !w.open ? t('Open SillyTavern') : w.minimized ? t('Restore SillyTavern') : t('Show SillyTavern'), click: () => (serverState.running ? openSillyTavernWindow() : startAndOpen()) },
        ...(w.open && !w.minimized ? [{ label: t('Minimize SillyTavern'), click: minimizeStWindows }] : []),
        { label: t('Show launcher'), click: showLauncher },
        ...(settings.profiles.length > 1 ? [{ label: t('Profile'), submenu: profileMenu() }] : []),
        ...(settings.remotes.length ? [{ label: t('Open on another computer'), submenu: remoteMenuItems(null) }] : []),
        { label: `${t('Language')} (Language)`, submenu: languageMenu() },
        { type: 'separator' },
        serverState.running
            ? { label: t('Stop server'), enabled: !busyTask, click: () => {
                keptReadyBlocked = true;
                const had = !!(keptReadyWin || keptReadyServer);
                teardownKeptReady(had ? 'Kept ready stopped: the server was stopped.' : null);
                stopServer();
            } }
            : { label: t('Start server'), enabled: !busyTask, click: () => {
                keptReadyBlocked = false;
                clearKeptReadyTimer();
                startServer().then(() => scheduleKeptReady());
            } },
        { type: 'separator' },
        { label: t('Quit'), click: () => app.quit() },
    ];
}

function updateTray() {
    if (tray) tray.setToolTip(`SillyTavern Desktop — ${serverState.running ? t('server running') : t('server stopped')}`);
}

function syncTray() {
    if (settings.closeToTray && !tray) {
        tray = new Tray(currentThemeIcon().img || path.join(__dirname, 'icon.ico'));
        tray.on('click', showLauncher);
        tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate(trayMenu())));
        updateTray();
    } else if (!settings.closeToTray && tray) {
        tray.destroy();
        tray = null;
        // A launcher hidden to the tray would be unreachable without it.
        if (launcherWin && !launcherWin.isVisible() && !launcherTucked) showLauncher();
    }
}

// Shared by the main ST window and any tab it opens (e.g. Character Library).
// The preload runs in sub-frames too so userscripts reach embedded iframes.
function stWebPreferences() {
    return {
        preload: path.join(__dirname, 'st-preload.js'),
        nodeIntegrationInSubFrames: true,
        contextIsolation: true,
        nodeIntegration: false,
        // Like a browser tab: a minimized, covered or inactive tab stops
        // drawing. Off, an animated background kept the GPU busy behind
        // other windows. (GM_openInTab helper windows set their own.)
        backgroundThrottling: true,
    };
}

// Only web and mail links go to the system. Anything else (file:, custom
// app protocols) could start a program, so it is dropped.
function openExternalSafe(url) {
    try {
        if (['http:', 'https:', 'mailto:'].includes(new URL(url).protocol)) shell.openExternal(url);
        else logLine(`Blocked a link to ${url.slice(0, 120)}: only web links open outside SillyTavern.`);
    } catch { /* not a URL */ }
}

function isLocal(url) {
    try {
        const u = new URL(url);
        return u.hostname === settings.host || u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
    } catch { return false; }
}
// Ports of extra SillyTavern servers this app started on this PC (port → server).
// A server's port leaves again when it stops: a later unrelated program on it
// is not ours.
const ownPorts = new Map();
const isOwnHttpUrl = url => isOwnServerUrl(url, settings.host, settings.port, ownPorts);
// Checked per request, so turning zipping back on in a mode switch takes
// effect at once (nozip.js attaches one listener per session).
const nozipCheck = url => isOwnHttpUrl(url) && perfmode.nozipOn(settings.performance);

// A remote SillyTavern's pages stay on its own address; local ones on this PC.
// Web tabs (the Chrome Web Store, pages Chrome extensions open) may show any website.
const insideOf = instance => url => {
    if (instance?.anyWeb) return /^(https?|chrome-extension):/i.test(url);
    if (!instance?.origin) return isLocal(url);
    try { return new URL(url).origin === instance.origin; } catch { return false; }
};

// Which SillyTavern instance a page belongs to (pluspresets finds its folder).
const pageInstances = new WeakMap();
// --- ST-specialized browser behavior ---
// Keeps a page on the local server; external links go to the real browser.
// host: the StWindow the page lives in, which takes new pages as tabs.
// instance: the SillyTavern the page belongs to; pages it opens stay in it.
function lockToServer(wc, host, instance) {
    // Desktop extensions and Chrome extensions belong to SillyTavern pages;
    // web tabs (other websites) get neither the page scripts nor a session of their own.
    if (!instance.anyWeb) {
        pageInstances.set(wc, instance);
        ext.attachPage(wc);
        recorder.watchPage(wc);
        pagekit.attach(wc, instance);
        crx.attachSession(wc.session, instance.webPreferences?.partition || '');
    }
    attachPageMenu(wc, host, instance);
    if (!instance.anyWeb) wc.on('did-finish-load', () => stLanguageTo(wc, instance, true));
    const inside = insideOf(instance);
    wc.on('will-navigate', (e, url) => { if (!inside(url)) { e.preventDefault(); openExternalSafe(url); } });
    wc.setWindowOpenHandler(({ url, disposition }) => {
        // about:blank is how extensions open a tab and fill it in afterwards.
        if (!inside(url) && url !== 'about:blank') {
            openExternalSafe(url);
            return { action: 'deny' };
        }
        const allow = { action: 'allow', overrideBrowserWindowOptions: { icon: currentThemeIcon().img || path.join(__dirname, 'icon.ico'), autoHideMenuBar: true, webPreferences: instance.webPreferences } };
        // Real popups (window.open with a size) stay windows, as in a browser.
        // The window the tab is in now (tabs can be dragged to other windows).
        const owner = host && (windowOf(wc) || host);
        if (settings.tabs && owner && !owner.isDestroyed() && disposition !== 'new-window') {
            allow.createWindow = options => owner.adoptTab(options, { background: disposition === 'background-tab', instance });
            // Electron closes opened pages with their opener; tabs shouldn't
            // vanish when the tab that opened them is closed.
            allow.outlivesOpener = true;
        }
        return allow;
    });
    wc.on('did-create-window', child => { child.setMenu(null); lockToServer(child.webContents, null, instance); });
}

// Right-click menu of a SillyTavern page. Links and images of the same
// SillyTavern open as tabs of its window (a popup's: the first window).
function attachPageMenu(wc, host, instance) {
    cm.attach(wc, {
        inside: insideOf(instance),
        openTab: url => {
            const own = windowOf(wc) || host;
            const w = own && !own.isDestroyed() ? own
                : ([...stWins].find(x => !x.isDestroyed() && !x.hidden) || [...stWins].find(x => !x.isDestroyed()));
            if (w) { w.openUrl(url, instance); w.focus(); }
        },
        openExternal: openExternalSafe,
        search: () => settings.searchEngine,
        inspect: () => settings.inspectMenu,
        translate: page => (pagekit.canTranslate(page) ? text => pagekit.translateMarked(page, text) : null),
        extra: (p, page) => [...ext.contextItems(p, page), ...crx.contextItems(page, p)],
    });
}

// ---------- web tabs and Chrome extensions (chromeext.js) ----------
// A tab for a website: the Chrome Web Store, or a page a Chrome extension
// opens (its options, its sign-in). In the extension's session, so the
// extension sees it; without SillyTavern's preload or desktop extensions.
const webInsts = new Map();
function webInstance(partition = '') {
    if (!webInsts.has(partition)) {
        webInsts.set(partition, {
            kind: 'web', anyWeb: true, url: crx.STORE_URL, chip: 'web',
            tip: t('A website (the Chrome Web Store or a page a Chrome extension opened)'), info: t('Website'),
            webPreferences: { ...(partition ? { partition } : {}), contextIsolation: true, nodeIntegration: false },
        });
    }
    return webInsts.get(partition);
}
const firstStWin = () => [...stWins].find(w => !w.isDestroyed() && !w.hidden) || [...stWins].find(w => !w.isDestroyed());
function openWebTab(url, partition = '', { windowId, focus = true } = {}) {
    const inst = webInstance(partition);
    const wins = [...stWins].filter(x => !x.isDestroyed());
    let w = wins.find(x => x.win.id === windowId) || wins.find(x => !x.hidden && x.win.isFocused()) || wins.find(x => !x.hidden) || wins[0];
    if (!w) {
        w = createStWindow({ ...inst, url });
        return w.active;
    }
    const tab = w.openUrl(url, inst);
    if (focus) w.focus();
    return tab;
}
function openChromeStore() { openWebTab(crx.STORE_URL); }

function initChrome() {
    return crx.initChromeExtensions({
        userData: USER_DATA, logLine,
        settings: () => settings,
        saveSettings: () => saveSettings(settings),
        createTab: (url, { partition, active, windowId }) => {
            const tab = openWebTab(url || crx.STORE_URL, partition, { windowId, focus: active });
            return [tab.view.webContents, windowOf(tab.view.webContents).win];
        },
        createWindow: (url, partition) => createStWindow({ ...webInstance(partition), url }).win,
        // Like Chrome's tabs.update({ active }): switches the tab, doesn't pull the window to the front.
        selectTab: wc => { const w = windowOf(wc); if (w) w.activate(w.tabById(wc.id)); },
        closeTab: wc => { const w = windowOf(wc); w?.closeTab(w.tabById(wc.id)); },
        confirmInstall: confirmChromeInstall,
        changed: () => { broadcast('chrome-ext'); stWins.forEach(w => w.push()); },
    });
}

async function confirmChromeInstall({ name, manifest, icon }) {
    const d = crx.describe(manifest);
    const lines = [
        d.everySite ? t('It can read and change every page you open in SillyTavern, including what you type in chats.') : t('It can read and change the pages it was made for.'),
        t('Chrome extensions only partly work in apps like this one: some features may be missing.'),
    ];
    if (d.missing.length) lines.push(t('Not available here: {list}.', { list: d.missing.join(', ') }));
    // No parent window: with the SillyTavern window as parent the box
    // sometimes never appeared (and the store's install waited forever).
    const opts = {
        type: 'question', buttons: [t('Add extension'), t('Cancel')], defaultId: 0, cancelId: 1, noLink: true,
        title: t('Add Chrome extension'), message: t('Add "{name}"?', { name }), detail: lines.join('\n\n'),
        ...(icon && !icon.isEmpty() ? { icon: icon.resize({ width: 48, height: 48 }) } : {}),
    };
    try {
        const { response } = await dialog.showMessageBox(opts);
        return response === 0;
    } catch (err) {
        logLine(`ERROR: could not ask about the Chrome extension "${name}": ${err.message}`);
        return false;
    }
}

// The launcher: only its text fields get a menu (cut, copy, paste).
function attachLauncherMenu(wc) {
    wc.on('context-menu', (_e, p) => {
        if (!p.isEditable && !p.selectionText?.trim()) return;
        const items = cm.build(wc, { ...p, linkURL: '', mediaType: 'none' }, { openExternal: openExternalSafe, inspect: () => settings.inspectMenu });
        if (items.length) Menu.buildFromTemplate(items).popup({ window: launcherWin });
    });
}

// ---------- SillyTavern instances ----------
// What a tab or window shows: the main server, a read-only view of it, the
// same folder on another port, or another install. `chip` goes after the
// tab's title, `info` in the bar for the active tab, `tip` on hover.
const sameDir = (a, b) => !!a && !!b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const versionText = d => [d.version, d.branch].filter(Boolean).join(' ');
let mainInst = null;
let readOnlyInst = null;

function mainInstance() {
    const url = mainUrl();
    if (!mainInst) mainInst = { kind: 'main', url, webPreferences: stWebPreferences() };
    else mainInst.url = url;
    const d = instances.describe(stRoot());
    const name = prof.active(settings)?.name;
    return Object.assign(mainInst, {
        chip: `:${settings.port}`,
        tip: `${name ? `${name}: ` : ''}${t('SillyTavern {version} on port {port}', { version: versionText(d), port: String(settings.port) })}`,
        info: `${name ? `${name} · ` : ''}${versionText(d)} · :${settings.port}`,
    });
}

// Same server, but every save, delete and send is blocked (see instances.js).
function readOnlyInstance() {
    instances.readOnlySession();
    attachNoZip(session.fromPartition(instances.READ_ONLY_PARTITION), nozipCheck);
    const d = instances.describe(stRoot());
    readOnlyInst ||= { kind: 'readonly', readOnly: true, webPreferences: { ...stWebPreferences(), partition: instances.READ_ONLY_PARTITION } };
    return Object.assign(readOnlyInst, {
        url: mainInstance().url,
        chip: `${t('read-only')} :${settings.port}`,
        tip: t('Read-only SillyTavern {version} on port {port} (nothing is saved or sent)', { version: d.version, port: String(settings.port) }),
        info: `${t('READ-ONLY')} · ${d.version} · :${settings.port}`,
    });
}

// A second server: this install on another port, or another install.
// The test SillyTavern (bench.js). Its hidden window must not keep the app alive when every other one is closed.
let bench = null, web = null;
const benchAlone = () => { if (bench && (!launcherWin || launcherWin.isDestroyed()) && ![...stWins].some(w => !w.isDestroyed())) { web?.close(); bench.quit().catch(() => {}); } };

async function extraInstance(dir, kind) {
    const port = await instances.freePort(settings.port + 1, [settings.port]);
    const d = instances.describe(dir);
    const second = kind === 'port';
    // Another install is named by its profile (if it has one) in the tip and the bar.
    const name = second ? '' : settings.profiles.find(p => prof.sameDir(p.path, dir))?.name || '';
    const pc = await pcFacts();
    if (startCancelled) { logLine('Server start cancelled.'); return; }
    if (busyStopsServer) { logLine(`Busy with "${busyTask}" — the server starts again when it has finished.`); return; }
    const profile = currentProfile(pc);
    const srv = instances.startServer(dir, port, second ? 'second server' : name || `SillyTavern ${d.version}`, {
        env: perfmode.serverEnv(profile),
        args: perfmode.serverArgs(profile),
        profile,
    });
    const partition = instances.partitionFor(dir);
    ownPorts.set(port, srv);
    attachNoZip(session.fromPartition(partition), nozipCheck);
    const inst = {
        kind, server: srv, dir,
        url: `http://${settings.host}:${port}/`,
        webPreferences: { ...stWebPreferences(), partition },
        chip: second ? `:${port} · ${t('2nd')}` : `${d.version} :${port}`,
        tip: second ? t('SillyTavern {version} on port {port} (second server, same folder)', { version: versionText(d), port: String(port) }) : `${name ? `${name}: ` : ''}${t('SillyTavern {version} on port {port}', { version: versionText(d), port: String(port) })} (${dir})`,
        info: second ? `${versionText(d)} · :${port} · ${t('2nd server')}` : `${name ? `${name} · ` : ''}${versionText(d)} · :${port} · ${dir}`,
        onUnused: () => instances.stopServer(srv),
    };
    // Tabs of a server that stopped (or crashed) would only show an error.
    srv.child.once('exit', () => {
        if (ownPorts.get(port) === srv) ownPorts.delete(port);
        stWins.forEach(w => w.closeTabsOf(inst));
    });
    return inst;
}

// SillyTavern on another computer. Its own lasting browser session per
// entry: a login there stays, and nothing mixes with this PC's SillyTavern.
const remoteInsts = new Map();
function remoteInstance(r) {
    const u = new URL(r.url);
    const inst = remoteInsts.get(r.id) || { kind: 'remote', remoteId: r.id, webPreferences: { ...stWebPreferences(), partition: `persist:remote-${r.id}` } };
    remoteInsts.set(r.id, inst);
    return Object.assign(inst, {
        url: r.url, origin: u.origin,
        // The chip stays short (tab titles need the room); the bar's info has the address.
        chip: r.name.length > 14 ? `${r.name.slice(0, 13)}…` : r.name,
        tip: `${r.name}: ${t('SillyTavern at {host}', { host: u.host })}`, info: `${r.name} · ${u.host}`,
    });
}

async function openRemote(id, from) {
    const r = remote.get(settings, id);
    if (!r) return false;
    if (remote.insecure(r.url) && !r.httpOk) {
        const { response, checkboxChecked } = await dialog.showMessageBox({
            type: 'warning', buttons: [t('Open anyway'), t('Cancel')], defaultId: 1, cancelId: 1,
            message: t('"{name}" uses plain http outside your home network.', { name: r.name }),
            detail: `${r.url}\n\n${t('Your password and everything you write travel unencrypted, so others on the way could read them. Use an https address, or a private network such as Tailscale, if you can.')}`,
            checkboxLabel: t('Don\'t warn again for this one'),
        });
        if (response !== 0) return false;
        if (checkboxChecked) { r.httpOk = true; saveSettings(settings); }
    }
    logLine(`Opening "${r.name}" (${new URL(r.url).host}).`);
    openInstance(remoteInstance(r), from);
    return true;
}
const remoteMenuItems = from => remote.list(settings).map(r => ({ label: menuText(`${r.name} — ${new URL(r.url).host}`), click: () => openRemote(r.id, from) }));

// In the window it was asked from as a tab, or in a window of its own.
function openInstance(inst, from) {
    const w = from && !from.isDestroyed() ? from
        : ([...stWins].find(x => !x.isDestroyed() && !x.hidden) || [...stWins].find(x => !x.isDestroyed()));
    if (settings.tabs && w) { w.newTab(inst); w.focus(); }
    else createStWindow(inst);
    if (!from) tuckLauncher();
}

async function openSecondServer(from) {
    if (settings.warnSecondServer) {
        const { response, checkboxChecked } = await dialog.showMessageBox({
            type: 'warning', buttons: [t('Start second server'), t('Cancel')], defaultId: 0, cancelId: 1,
            message: t('Run a second server on the same SillyTavern folder?'),
            detail: t('Both servers use the same chats, characters, presets and settings. If you change the same thing in both, the one that saves last wins. To only look at presets or chats, a read-only copy is safer.'),
            checkboxLabel: t("Don't show this again"),
        });
        if (response !== 0) return;
        if (checkboxChecked) { settings.warnSecondServer = false; saveSettings(settings); }
    }
    openExtra(stRoot(), 'port', from);
}

function openExtra(dir, kind, from) {
    extraInstance(dir, kind).then(inst => openInstance(inst, from), e => logLine(`ERROR: could not start SillyTavern from ${dir}: ${e.message}`));
}

// Other installs for the New SillyTavern menu. Found in the background:
// the search looks at every drive, and menus are built synchronously.
let otherInstalls = [];
function refreshInstalls() {
    setTimeout(() => { otherInstalls = setup.detectInstalls(exeBases()).filter(i => !sameDir(i.path, stRoot())); }, 0);
}

function newSillyTavernMenu(w) {
    const where = settings.tabs ? 'tab' : 'window';
    refreshInstalls();
    const others = otherFolders();
    return [
        { label: settings.tabs ? t('Another tab of this SillyTavern') : t('Another window of this SillyTavern'), accelerator: settings.tabs ? 'Ctrl+T' : undefined, registerAccelerator: false, click: () => openInstance(mainInstance(), w) },
        { label: t('Read-only copy (browse without saving or sending)'), click: () => openInstance(readOnlyInstance(), w) },
        { label: t('This SillyTavern on another port'), click: () => openSecondServer(w) },
        { type: 'separator' },
        ...(others.length
            ? others.map(o => ({ label: menuText(o.label), click: () => openExtra(o.path, 'other', w) }))
            : [{ label: t('No other SillyTavern installs found'), enabled: false }]),
        ...(settings.remotes.length ? [{ type: 'separator' }, { label: t('On other computers'), enabled: false }, ...remoteMenuItems(w)] : []),
        { type: 'separator' },
        { label: t('Chrome Web Store (add Chrome extensions)'), click: openChromeStore },
    ];
}

// "&" marks a keyboard shortcut in Windows menus; "&&" shows one.
const menuText = s => s.replace(/&/g, '&&');

// Other SillyTavern folders to open next to this one: profiles first (by
// name), then installs found on this PC that have no profile.
function otherFolders() {
    const named = settings.profiles
        .filter(p => !prof.sameDir(p.path, stRoot()) && setup.isStRoot(p.path))
        .map(p => ({ path: p.path, label: `${p.name} — SillyTavern ${instances.describe(p.path).version}` }));
    const unnamed = otherInstalls
        .filter(i => !settings.profiles.some(p => prof.sameDir(p.path, i.path)))
        .map(i => ({ path: i.path, label: `SillyTavern ${i.version} — ${i.path}` }));
    return [...named, ...unnamed];
}

// Pick the SillyTavern the app runs: tray menu and the window's menu.
function profileMenu() {
    return settings.profiles.map(p => ({
        label: menuText(p.name), type: 'radio', checked: prof.sameDir(p.path, stRoot()),
        enabled: !busyTask && setup.isStRoot(p.path), click: () => useProfile(p.id),
    }));
}

function openSillyTavernWindow({ tuck = true } = {}) {
    openMainWindow();
    if (tuck) tuckLauncher();
}
function openMainWindow() {
    const wins = [...stWins];
    const w = wins.find(x => x.tabs.some(t => t.instance.kind === 'main'));
    // Only other SillyTavern open (a remote one, a read-only copy): add this PC's as a tab.
    if (!w && wins.length) { openInstance(mainInstance(), wins[0]); return; }
    if (w) {
        // Minimized together from the launcher, so restored together too.
        wins.forEach(x => { if (x !== w && x.win.isMinimized()) x.win.restore(); });
        w.focus();
        return;
    }
    createStWindow(mainInstance());
}

// extra: { tab, x, y } for a tab dragged out of another window; also
// { hidden, keptReady, onReveal } for the hidden kept-ready window (Batch 13.3).
// The top bar's entries of the Ask mode map (guide/map.json, Batch 16).
let guideBarCache = null, guideBarLang = '';
function guideBarMap() {
    if (!guideBarCache || guideBarLang !== i18n.current().id) {
        guideBarLang = i18n.current().id;
        try {
            const map = i18n.translateMap(JSON.parse(fs.readFileSync(path.join(__dirname, 'guide', 'map.json'), 'utf8')));
            guideBarCache = Array.isArray(map?.bar) ? map.bar : [];
        } catch { guideBarCache = []; }
    }
    return guideBarCache;
}

function createStWindow(instance, extra = {}) {
    const hidden = !!extra.hidden;
    let revealed = false;
    const w = new StWindow({
        instance,
        ...extra,
        hidden,
        keptReady: !!extra.keptReady,
        onReveal: stWin => { revealed = true; media.onWindowReady(stWin); try { extra.onReveal?.(stWin); } catch { /* caller's problem */ } },
        width: extra.width ?? settings.windowWidth,
        height: extra.height ?? settings.windowHeight,
        fullScreen: extra.tab || hidden ? false : settings.windowFullScreen,
        layer: settings.windowLayer,
        colors: themes.get(activeThemeId()).colors,
        font: () => themes.uiFontCss(settings.uiFont),
        themeCss: () => themeCss.bar,
        themeOptions: () => activeOptions().state,
        motion: () => settings.themeAnimations === 'on',
        icon: currentThemeIcon().img || path.join(__dirname, 'icon.ico'),
        appLogo: () => currentThemeIcon().dataUrl,
        focusLauncher: showLauncher,
        toggleConsole: w => stconsole.toggle(w),
        consoleState: w => ({ open: stconsole.isOpen(w), error: consoleError }),
        setupPage: lockToServer,
        tabsEnabled: () => settings.tabs,
        menu: stWindowMenu,
        newMenu: newSillyTavernMenu,
        detach: detachTab,
        tabHook: (event, tab, w) => {
            const wc = tab.view.webContents;
            if (event === 'bound') crx.tabAdded(wc, w.win);
            else if (event === 'activated') { crx.tabSelected(wc); side.tabChanged(w); }
            else if (event === 'releasing') crx.tabMoving(wc);
        },
        chromePartition: wc => crx.partitionForBar(wc),
        panels: () => side.available(),
        sidePanel: (w, at, id) => side.toggle(w, id, at),
        barButtons: () => ext.barButtons(),
        barButtonClick: (w, extId, btnId, at) => ext.clickBarButton(extId, btnId, w, at),
        capture: (w, from) => capture.start({ win: w.win, stWin: w, from: from || 'st' }),
        guideMap: guideBarMap,
        // (with the header of SillyTavern+ the page has its own button for the same box)
        chatSearchEnabled: () => !!(settings.plus && (settings.plusParts?.strip === false || settings.plusParts?.quickBar === false) && ['chatSearch', 'wheel'].some(p => settings.plusParts[p] !== false)),
        // Remember size and full screen — saved once on close, not on every resize
        // (not from windows made for a dragged-out tab or never-shown kept-ready pages)
        onClose: ({ width, height, fullScreen }) => {
            if (extra.tab || (hidden && !revealed)) return;
            Object.assign(settings, { windowWidth: width, windowHeight: height, windowFullScreen: fullScreen });
            saveSettings(settings);
        },
    });
    stWins.add(w);
    if (!hidden) {
        clearKeptReadyTimer();
        otherWindowShown(instance);
        media.onWindowReady(w);
    }
    w.win.on('close', e => {
        if (isQuitting || tray || launcherWin || w.hidden) return;
        if (!serverState.running || !settings.confirmBeforeQuit) return;
        const otherVisible = [...stWins].some(x => x !== w && !x.isDestroyed() && !x.hidden);
        if (otherVisible) return;
        if (confirmQuitDialog(w.win) !== 0) {
            e.preventDefault();
            return;
        }
        isQuitting = true;
    });
    w.win.on('minimize', () => { pushWindowState(); media.onWindowMinimize(w, true); });
    w.win.on('restore', () => { pushWindowState(); media.onWindowMinimize(w, false); });
    w.win.on('closed', () => {
        setTimeout(benchAlone, 0);
        side.windowClosed(w);
        media.onWindowClosed(w);
        stconsole.windowClosed(w);
        stWins.delete(w);
        pushWindowState();
        syncOneWindow();
        // Closing the last visible SillyTavern window: kept ready waits hidden again
        // only when the launcher or tray is still around to reopen it.
        if (!w.hidden && (launcherWin || tray)) scheduleKeptReady();
    });
    pushWindowState();
    return w;
}

// Add-ons' requests to SillyTavern (api.sillytavern.request): one session of the app's own.
const addonSt = stClient(() => mainUrl(), () => serverLogin());

// The page add-ons' named functions run in: this PC's main SillyTavern, the
// active tab of the focused window first.
function mainStPage() {
    const origin = new URL(mainUrl()).origin;
    const ok = tab => tab?.instance.kind === 'main' && !tab.view.webContents.isDestroyed() && tab.view.webContents.getURL().startsWith(origin);
    const wins = [...stWins].filter(w => !w.isDestroyed() && !w.hidden).sort((a, b) => b.win.isFocused() - a.win.isFocused());
    const tab = wins.map(w => w.active).find(ok) || wins.flatMap(w => w.tabs).find(ok);
    return tab?.view.webContents || null;
}

// What a side panel's add-on is told about its window's active tab.
function panelTabInfo(stWin) {
    const tab = stWin.active;
    if (!tab) return { kind: null, url: null, folder: null };
    const inst = tab.instance;
    const wc = tab.view.webContents;
    // A second server keeps its folder when the profile switches (only the
    // new folder's extra servers stop), so it says which folder it serves.
    const folder = inst.kind === 'main' || inst.kind === 'readonly' ? stRoot() : inst.dir || null;
    return { kind: inst.kind || null, url: wc.isDestroyed() ? null : wc.getURL(), folder };
}

// A tab dragged out of a window's tab strip (at = screen point, or null from
// the tab's menu): onto another SillyTavern window's tabs, or into a new
// window there. The page moves as it is, nothing reloads.
function detachTab(from, tab, at) {
    const target = at && [...stWins].find(o => o !== from && !o.isDestroyed() && o.barContains(at));
    if (target) {
        from.releaseTab(tab);
        target.takeTab(tab);
        return;
    }
    if (from.tabs.length < 2) return; // already alone in its window
    const b = from.win.getNormalBounds();
    const wa = screen.getDisplayNearestPoint(at || { x: b.x, y: b.y }).workArea;
    // At most 80% of the screen (the source may be maximized), all of it on screen.
    const width = Math.min(b.width, Math.round(wa.width * 0.8));
    const height = Math.min(b.height, Math.round(wa.height * 0.8));
    const pos = at ? { x: at.x - 120, y: at.y - 16 } : { x: b.x + 32, y: b.y + 32 };
    pos.x = Math.max(wa.x, Math.min(pos.x, wa.x + wa.width - width));
    pos.y = Math.max(wa.y, Math.min(pos.y, wa.y + wa.height - height));
    from.releaseTab(tab);
    createStWindow(tab.instance, { tab, width, height, ...pos });
}

// What the launcher's Home shows: Open, Show or Restore, and Minimize.
function stWindowState() {
    const wins = [...stWins].filter(w => !w.isDestroyed() && !w.hidden);
    return { open: wins.length, minimized: wins.length > 0 && wins.every(w => w.win.isMinimized()) };
}
function pushWindowState() {
    if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('st-windows', stWindowState());
}
function minimizeStWindows() {
    stWins.forEach(w => { if (!w.isDestroyed() && !w.hidden) w.win.minimize(); });
}

// Right-click menu of the SillyTavern window's top bar.
function stWindowMenu(w) {
    const layerItem = (mode, label) => ({
        label, type: 'radio', checked: w.layer === mode, layerItem: true, click: () => setLayer(mode),
    });
    return [
        layerItem('normal', t('Normal window (default)')),
        layerItem('top', t('Always on top')),
        layerItem('bottom', t('Stay in background')),
        { type: 'separator' },
        { label: t('Full screen'), type: 'checkbox', checked: w.fullScreen, accelerator: 'F11', registerAccelerator: false, click: () => w.toggleFullScreen() },
        { label: t('Reload'), accelerator: 'F5', registerAccelerator: false, click: () => w.reload() },
        { label: t('Ask mode (click a control to explain it)'), type: 'checkbox', checked: !!w.ask, accelerator: 'Shift+F1', registerAccelerator: false, click: () => w.setAsk(!w.ask) },
        { label: t('Show the tutorial'), click: () => { const wc = w.active?.view?.webContents; if (wc && !wc.isDestroyed()) pagekit.openTutorial(wc, { restart: false }); } },
        { type: 'separator' },
        { label: t('SillyTavern+'), type: 'checkbox', checked: !!settings.plus, click: () => setPlus(!settings.plus) },
        { label: t('SillyTavern+ settings'), enabled: !!settings.plus, click: () => { const wc = w.active?.view?.webContents; if (wc && !wc.isDestroyed()) pagekit.openPlusPage(wc); } },
        { type: 'separator' },
        { label: t('New SillyTavern'), submenu: newSillyTavernMenu(w) },
        ...(settings.profiles.length > 1 ? [{ label: t('Switch profile'), submenu: profileMenu() }] : []),
        ...(ext.menuItems().length ? [{ label: t('Extensions'), submenu: ext.menuItems() }] : []),
        { label: t('Open new pages as tabs'), type: 'checkbox', checked: settings.tabs, click: () => setTabs(!settings.tabs) },
        { label: `${t('Language')} (Language)`, submenu: languageMenu() },
        { type: 'separator' },
        { label: t('Console'), type: 'checkbox', checked: stconsole.isOpen(w), accelerator: 'Ctrl+`', registerAccelerator: false, click: () => stconsole.toggle(w) },
        { label: t('Show launcher'), accelerator: 'Ctrl+Shift+`', registerAccelerator: false, click: () => showLauncher() },
    ];
}

function setTabs(on) {
    settings.tabs = !!on;
    saveSettings(settings);
    stWins.forEach(w => w.push());
    broadcast('settings', publicSettings());
}

// SillyTavern+ (Batches 14, 15, 17): page parts switch at once, no reload;
// the SillyTavern window menu and the launcher's Home switch follow.
async function setPlus(on) {
    settings.plus = !!on;
    saveSettings(settings);
    await pagekit.update(settings);
    stWins.forEach(w => w.push());
    broadcast('settings', publicSettings());
    logLine(settings.plus ? 'SillyTavern+ turned on.' : 'SillyTavern+ turned off.');
    return settings.plus;
}
async function setPlusParts(patch) {
    settings.plusParts = pagekit.cleanPlusParts({ ...settings.plusParts, ...patch });
    saveSettings(settings);
    await pagekit.update(settings);
    stWins.forEach(w => w.push());
    broadcast('settings', publicSettings());
    logLine(`SillyTavern+: ${Object.keys(patch).map(k => `${k} ${settings.plusParts[k] ? 'on' : 'off'}`).join(', ')}.`);
    return settings.plusParts;
}

function setLayer(mode) {
    if (!LAYERS.includes(mode)) return;
    settings.windowLayer = mode;
    saveSettings(settings);
    stWins.forEach(w => w.setLayer(mode));
    broadcast('settings', publicSettings());
}

let pendingNavigate = null;
function showLauncher(page) {
    if (typeof page === 'string' && page) pendingNavigate = page; // (as a click's handler it gets the event)
    if (!launcherWin) { createLauncherWindow(); launcherTaskbar(); return; }
    launcherTucked = false;
    if (launcherWin.isMinimized()) launcherWin.restore();
    launcherWin.show();
    launcherWin.focus();
    launcherTaskbar(); // (showing it gives it its button back)
    if (pendingNavigate && !launcherWin.webContents.isLoading()) {
        const p = pendingNavigate;
        pendingNavigate = null;
        launcherWin.webContents.send('navigate', p);
    }
}

// ---------- one window (Batch 59) ----------
// While a SillyTavern window is open the launcher hides, so the taskbar has one button and one click leads back to
// SillyTavern. Brought back by hand it still has no button of its own, and minimizing hides it again (without a button it
// would shrink to a stub above the taskbar). It returns when the last SillyTavern window closes. Settings → SillyTavern window.
let launcherTucked = false; // hidden by us, not by the tray
const oneWindowNow = () => settings.oneWindow !== false && visibleStWindow();
function launcherTaskbar() { if (launcherWin && !launcherWin.isDestroyed()) launcherWin.setSkipTaskbar(oneWindowNow()); }
function tuckLauncher() {
    if (!launcherWin || launcherWin.isDestroyed() || !launcherWin.isVisible() || !oneWindowNow()) return;
    launcherTucked = true;
    launcherWin.hide();
}
function syncOneWindow() {
    if (isQuitting || !launcherWin || launcherWin.isDestroyed()) return;
    if (!oneWindowNow() && launcherTucked) {
        launcherTucked = false;
        if (launcherWin.isMinimized()) launcherWin.restore();
        if (visibleStWindow()) launcherWin.showInactive(); else launcherWin.show();
    }
    launcherTaskbar();
}

// Pages of add-ons in the launcher: what its sidebar needs.
const extPages = () => ext.launcherPages().map(({ id, name, icon, file }) => ({ id, name, icon, url: `st-addon://${id.toLowerCase()}/${file}` }));
const toLauncher = (channel, ...args) => { if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send(channel, ...args); };
function notifyAddonsChanged() {
    toLauncher('ext-pages', extPages());
    for (const w of stWins) {
        if (w.isDestroyed()) continue;
        w.push();
        for (const tab of w.tabs) {
            const wc = tab.view?.webContents;
            if (!wc || wc.isDestroyed() || tab.instance?.anyWeb) continue;
            wc.executeJavaScript(`try { window.dispatchEvent(new CustomEvent('stdesk:addons-changed')); } catch {}`, false).catch(() => {});
        }
    }
}

// ---------- IPC ----------
// Fixed lists: the renderer names a place or link, never passes a raw path or URL.
const PLACES = {
    st: () => stRoot(),
    data: () => path.join(stRoot(), 'data'),
    characters: () => path.join(stRoot(), 'data', 'default-user', 'characters'),
    chats: () => path.join(stRoot(), 'data', 'default-user', 'chats'),
    extensions: () => path.join(stRoot(), 'data', 'default-user', 'extensions'),
    backups: () => mx.backupsDir(stRoot()),
    userscripts: () => userscriptsDir,
    desktopExtensions: () => ext.extensionsDir(),
    config: () => path.join(stRoot(), 'config.yaml'),
    logs: () => USER_DATA,
};
const LINKS = {
    docs: 'https://docs.sillytavern.app/',
    discord: 'https://discord.gg/sillytavern',
    reddit: 'https://www.reddit.com/r/SillyTavernAI/',
    github: 'https://github.com/SillyTavern/SillyTavern',
    releases: 'https://github.com/SillyTavern/SillyTavern/releases',
    node: 'https://nodejs.org/en/download',
    git: 'https://git-scm.com/downloads',
    desktop: 'https://github.com/Lab-Fox/sillytavern-desktop',
    // The release on offer (a preview isn't on GitHub's "latest" page), else the latest.
    desktopReleases: () => appUpdate.releasePage(),
    extensionDocs: 'https://github.com/Lab-Fox/sillytavern-desktop/blob/main/EXTENSIONS.md',
    themeGuide: 'https://github.com/Lab-Fox/sillytavern-desktop/blob/main/docs/THEMES.md',
    addonRepo: 'https://github.com/Lab-Fox/sillytavern-desktop-extensions',
    translate: 'https://github.com/Lab-Fox/sillytavern-desktop/blob/main/locales/README.md',
    issues: 'https://github.com/Lab-Fox/sillytavern-desktop/issues',
    stIssues: 'https://github.com/SillyTavern/SillyTavern/issues',
    remoteDocs: 'https://docs.sillytavern.app/usage/remoteconnections/',
    tailscale: 'https://tailscale.com/download/windows',
};

ipcMain.handle('get-state', () => ({
    running: serverState.running,
    attached: serverState.attached,
    startedAt: serverState.startedAt,
    busy: busyTask,
    url: mainUrl(),
    settings: publicSettings(),
    logs: serverState.logs,
    appVersion: app.getVersion(),
    windows: stWindowState(),
}));
ipcMain.handle('start-server', () => startAndOpen());
ipcMain.handle('stop-server', () => {
    keptReadyBlocked = true;
    const had = !!(keptReadyWin || keptReadyServer);
    teardownKeptReady(had ? 'Kept ready stopped: the server was stopped.' : null);
    stopServer();
});
ipcMain.handle('open-st', () => {
    if (serverState.running) { openSillyTavernWindow(); return; }
    return startAndOpen();
});
ipcMain.handle('minimize-st', () => minimizeStWindows());

// ---------- fallbacks: SillyTavern without this app's window ----------
// For when a new SillyTavern version doesn't work inside the app yet.
ipcMain.handle('open-in-browser', async () => {
    if (!serverState.running) await startServer();
    for (let i = 0; i < 120 && serverState.running; i++) {
        if (await checkPortOpen()) {
            logLine(`Opening ${mainInstance().url} in your browser.`);
            openExternalSafe(mainInstance().url);
            return true;
        }
        await new Promise(r => setTimeout(r, 1000));
    }
    return false;
});

// SillyTavern's own Start.bat in a console window of its own, with nothing
// of this app in between. This app's servers on that folder stop first:
// they hold the port and the files.
ipcMain.handle('start-classic', async () => {
    const root = stRoot();
    if (!setup.isStRoot(root)) return false;
    if (busyTask) { logLine(`Busy with "${busyTask}" — wait for it to finish.`); return false; }
    const bat = fs.existsSync(path.join(root, 'Start.bat'));
    if (!(await confirm(t('Start SillyTavern the classic way?'),
        `${t('{what} runs in a command window of its own, without this app.', { what: bat ? 'Start.bat' : 'node server.js' })}${serverState.running ? ` ${t('This app\'s server stops first.')}` : ''}\n\n${t('Open SillyTavern in your browser once it says it is listening (or use "Open in browser" here). Close the command window to stop it.')}`,
        t('Start')))) return false;
    keptReadyBlocked = true;
    if (keptReadyWin || keptReadyServer) teardownKeptReady('Kept ready stopped: starting SillyTavern the classic way.');
    else clearKeptReadyTimer();
    await instances.stopAll(root);
    if (serverState.running && !(await stopServerAndWait())) return false;
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^(ELECTRON_|PORTABLE_EXECUTABLE)/.test(k)) delete env[k];
    const run = bat ? '"Start.bat"' : 'cmd /k node server.js';
    const child = spawn('cmd.exe', ['/d', '/s', '/c', `"start "SillyTavern" /D "${root}" ${run}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true, env });
    child.on('error', e => logLine(`ERROR: could not start SillyTavern: ${e.message}`));
    child.unref();
    logLine(`Started SillyTavern the classic way (${bat ? 'Start.bat' : 'node server.js'}) in its own window. Close that window to stop it.`);
    return true;
});
ipcMain.handle('st-info', () => mx.getInfo(stRoot()));
ipcMain.handle('check-updates', () => mx.checkForUpdates(stRoot()));

// ---------- change history ("What's new") ----------
// Runs a task that changes SillyTavern's files and records what came in.
async function tracked(kind, fn) {
    const dir = stRoot();
    const before = await mx.getInfo(dir);
    const ok = await fn();
    const after = await mx.getInfo(dir);
    if (after.commit && after.commit !== before.commit) {
        const e = await hist.record(kind, dir, before, after);
        if (e) logLine(`What's new: ${describeChange(e)}. Home shows the details.`);
        broadcast('history');
    }
    return ok;
}
function describeChange(e) {
    const v = x => x.version + (x.branch ? ` (${x.branch})` : '');
    const n = e.commitCount ? `${e.commitCount} change${e.commitCount === 1 ? '' : 's'}` : '';
    if (e.kind === 'download') return `downloaded SillyTavern ${v(e.to)}`;
    if (v(e.from) !== v(e.to)) return `SillyTavern ${v(e.from)} → ${v(e.to)}${n ? `, ${n}` : ''}`;
    return `SillyTavern ${v(e.to)}: ${n || 'changed'}`;
}
// Updated outside the app (git pull by hand, SillyTavern's own updater)?
async function checkOutsideChanges(dir = stRoot()) {
    if (!setup.isStRoot(dir)) return;
    const e = await hist.checkOutside(dir, await mx.getInfo(dir));
    if (e) { logLine(`SillyTavern changed since this app last saw it: ${describeChange(e)}.`); broadcast('history'); }
}
ipcMain.handle('history', (_e, id) => {
    const p = id ? settings.profiles.find(x => x.id === id) : prof.active(settings);
    return p ? { profile: { id: p.id, name: p.name, path: p.path }, entries: hist.forPath(p.path) } : { entries: [] };
});
ipcMain.handle('history-unseen', () => (setup.isStRoot(stRoot()) ? hist.unseen(stRoot()) : null));
ipcMain.handle('history-seen', (_e, id) => { hist.markSeen(String(id)); });
// Before updating: what an update would bring (after Check for updates).
ipcMain.handle('st-incoming', async () => {
    const dir = stRoot();
    const log = await mx.git(dir, ['log', '--no-merges', '--max-count=300', '--format=%h%x09%cs%x09%s', 'HEAD..@{u}'], { quiet: true });
    const commits = log.code !== 0 ? [] : hist.parseLog(log.out);
    let version = '';
    const pkg = await mx.git(dir, ['show', '@{u}:package.json'], { quiet: true });
    try { version = JSON.parse(pkg.out).version || ''; } catch { /* no upstream */ }
    return { from: instances.describe(dir).version, to: version, commits };
});
ipcMain.handle('update', () => runTask(t('Updating SillyTavern'), () => tracked('update', () => mx.update(stRoot(), { backupFirst: settings.backupBeforeUpdate, keep: keep() }))));
ipcMain.handle('repair', async (_e, kind) => {
    const labels = { deps: t('Installing dependencies'), 'clean-deps': t('Reinstalling dependencies'), 'reset-lock': t('Resetting package-lock.json') };
    if (!labels[kind]) return false;
    if (kind === 'clean-deps' && !(await confirm(t('Reinstall all dependencies?'), t('Deletes SillyTavern\'s node_modules folder and downloads everything again. Your chats and characters are not touched. Takes a few minutes.'), t('Reinstall')))) return false;
    return runTask(labels[kind], () => mx.repair(stRoot(), kind));
});
ipcMain.handle('switch-branch', async (_e, branch) => {
    const about = branch === 'staging'
        ? t('Staging gets new features first but can be unstable.')
        : t('Release is the stable version most people use.');
    const backup = settings.backupBeforeUpdate
        ? t('Your data is backed up before switching.')
        : t('No backup is made first ("Back up before updating" is off in Settings).');
    if (!(await confirm(t('Switch SillyTavern to {branch}?', { branch }), `${about} ${backup}`, t('Switch')))) return false;
    return runTask(t('Switching to {branch}', { branch }), () => tracked('branch', () => mx.switchBranch(stRoot(), branch, { backupFirst: settings.backupBeforeUpdate, keep: keep() })));
});
ipcMain.handle('backup', () => runTask(t('Backing up'), async () => !!(await mx.createBackup(stRoot(), 'manual', keep())), { needsStopped: false }));
// Backups live in backups/desktop, and scheduled ones maybe in the folder chosen for them.
const activeProfile = () => prof.list(settings).find(p => p.active) || { name: path.basename(stRoot() || 'SillyTavern'), path: stRoot() };
function backupDirs() {
    const dirs = { local: mx.backupsDir(stRoot()) };
    if (settings.backupScheduleDir) {
        const ext = bs.destFor(activeProfile());
        if (path.resolve(ext).toLowerCase() !== path.resolve(dirs.local).toLowerCase()) dirs.elsewhere = ext;
    }
    return dirs;
}
ipcMain.handle('list-backups', () => {
    const dirs = backupDirs();
    return Object.entries(dirs).flatMap(([where, dir]) => mx.listBackups(stRoot(), dir).map(b => ({ ...b, where, dir })))
        .sort((a, b) => b.mtime - a.mtime);
});
// `where` names one of backupDirs(): the launcher never passes a folder.
ipcMain.handle('restore-backup', async (_e, name, where = 'local') => {
    const dir = backupDirs()[where];
    if (!dir) return false;
    if (!(await confirm(t('Restore this backup?'), `${name}\n\n${t('Your current data folder is moved to backups/desktop first, so nothing is lost. The server restarts afterwards.')}`, t('Restore')))) return false;
    return runTask(t('Restoring backup'), () => mx.restoreBackup(stRoot(), name, dir));
});
ipcMain.handle('delete-backup', async (_e, name, where = 'local') => {
    const dir = backupDirs()[where];
    if (!dir) return false;
    if (!(await confirm(t('Delete this backup permanently?'), name, t('Delete')))) return false;
    const ok = mx.deleteBackup(stRoot(), name, dir);
    broadcast('refresh');
    return ok;
});
// ---------- scheduled backups ----------
const scheduleTargets = () => prof.list(settings).filter(p => p.ok && (settings.backupScheduleScope === 'all' || p.active));
ipcMain.handle('backup-schedule', () => bs.status());
ipcMain.handle('backup-schedule-save', (_e, o = {}) => {
    if (bs.MODES.includes(o.mode)) settings.backupSchedule = o.mode;
    if (['active', 'all'].includes(o.scope)) settings.backupScheduleScope = o.scope;
    if (o.keep !== undefined) settings.backupScheduleKeep = Math.min(100, Math.max(1, parseInt(o.keep, 10) || 7));
    if (o.clearDir) settings.backupScheduleDir = '';
    saveSettings(settings);
    broadcast('settings', publicSettings());
    return bs.status();
});
ipcMain.handle('backup-schedule-pick', async () => {
    const dir = await pickFolder('Where should scheduled backups go? (a folder per profile is made inside)', settings.backupScheduleDir || os.homedir());
    if (!dir) return bs.status();
    // Inside a SillyTavern folder they'd be zipped into each other (data/) or moved along with it.
    if (prof.list(settings).some(p => p.ok && (path.resolve(dir).toLowerCase() + path.sep).startsWith(path.resolve(p.path).toLowerCase() + path.sep))) {
        return { ...bs.status(), error: t('Pick a folder outside your SillyTavern folders, for example on another drive.') };
    }
    settings.backupScheduleDir = dir;
    saveSettings(settings);
    return bs.status();
});
ipcMain.handle('backup-schedule-run', () => bs.runDue({ now: true }));
ipcMain.handle('backup-schedule-dismiss', (_e, dir) => { bs.dismiss(String(dir || '')); return bs.status(); });
ipcMain.handle('open-backup-dest', () => {
    const d = settings.backupScheduleDir;
    if (d && fs.existsSync(d)) shell.openPath(d);
});
// ---------- SillyTavern extensions: ratings, update review, undo, Kits, installing ----------
// Installed extensions with their safety rating (when the catalog is loaded)
// and what can be undone.
ipcMain.handle('list-extensions', async (_e, fetch) => {
    const exts = await mx.listExtensions(stRoot(), { fetch: !!fetch });
    for (const x of exts) x.rating = x.remote ? sx.rate(x) : null;
    return { exts, undo: await sx.undoInfo(stRoot(), exts), catalog: sx.catalogInfo() };
});
ipcMain.handle('ext-catalog', async (_e, fresh) => {
    const r = await sx.loadCatalog({ fresh: !!fresh });
    if (!r.ok) logLine(`Could not load the extension catalog: ${r.error}`);
    return { ok: r.ok, error: r.error || '', stale: r.stale || '', info: sx.catalogInfo() };
});
// paths: the extensions the user kept ticked in the review.
ipcMain.handle('update-extensions', (_e, paths) => runTask(t('Updating extensions'), async () => {
    let snap = null;
    const n = await mx.updateExtensions(stRoot(), { only: Array.isArray(paths) ? paths.map(String) : null, before: async exts => { snap = await sx.snapshotBefore(stRoot(), exts); } });
    if (snap && await sx.snapshotAfter(snap)) logLine('The versions from before this update were remembered: Extensions → Undo last update puts them back.');
    return n;
}, { needsStopped: false }));
ipcMain.handle('ext-undo', (_e, onlyPath) => runTask(t('Undoing extension updates'), () => sx.undo(stRoot(), onlyPath ? String(onlyPath) : null), { needsStopped: false }));
// After installing, updating or going back: open SillyTavern pages load the new code.
ipcMain.handle('reload-st', () => { stWins.forEach(w => w.reloadAll(onThisPc)); return stWins.size; });
// Project pages and scan reports from the catalog: web links only.
ipcMain.handle('open-url', (_e, url) => { if (/^https:\/\//i.test(String(url))) openExternalSafe(String(url)); });
// Ask mode (Batch 16): the page's guide asks the co-pilot add-on or ends.
ipcMain.on('guide:off', e => { windowOf(e.sender)?.setAsk(false); });
ipcMain.handle('guide:copilot', e => {
    if (!pageInstances.get(e.sender)) return false;
    return ext.sidepanels().some(p => p.id === 'copilot');
});
ipcMain.handle('guide:ask', (e, text) => {
    const w = windowOf(e.sender);
    if (!w || w.isDestroyed() || !pageInstances.get(e.sender)) return false;
    if (!ext.sidepanels().some(p => p.id === 'copilot')) return false;
    if (side.isOpen(w) !== 'copilot') side.toggle(w, 'copilot');
    side.send('copilot', { type: 'ask', text: String(text ?? '').slice(0, 2000) });
    return true;
});
// Interactive Tutorial (Batch 18): progress, live Try SillyTavern+ switch, Ask mode, and Settings reopen.
ipcMain.handle('tutorial:load', e => {
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return null;
    const readOnly = !!inst.readOnly;
    const remote = inst.kind === 'remote';
    return {
        state: cleanTutorialState(settings.tutorial),
        eligible: !readOnly && !remote,
        readOnly,
        remote,
        plusOn: !!settings.plus,
        news: !!settings.plus && settings.plusNews === true,
    };
});
ipcMain.handle('tutorial:save', (e, raw) => {
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return null;
    settings.tutorial = cleanTutorialState(raw);
    saveSettings(settings);
    broadcast('settings', publicSettings());
    return settings.tutorial;
});
ipcMain.handle('tutorial:news-seen', e => {
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return false;
    settings.plusNews = false;
    saveSettings(settings);
    return true;
});
ipcMain.handle('tutorial:set-plus', async (e, patch) => {
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return false;
    const p = patch && typeof patch === 'object' ? patch : {};
    if (typeof p.plus === 'boolean') await setPlus(p.plus);
    return true;
});
ipcMain.handle('tutorial:ask', e => {
    const w = windowOf(e.sender);
    if (!w || w.isDestroyed() || !pageInstances.get(e.sender)) return false;
    w.setAsk(true);
    return true;
});
// "SillyTavern+ settings" on Home: the page is in SillyTavern itself.
ipcMain.handle('open-plus-page', async () => {
    const w = [...stWins].find(x => !x.isDestroyed() && !x.hidden), wc = w?.active?.view?.webContents;
    if (!w || !wc || wc.isDestroyed() || !settings.plus) return { ok: false };
    w.focus();
    return { ok: await pagekit.openPlusPage(wc) === true };
});
ipcMain.handle('show-tutorial', async () => {
    // If a SillyTavern window is already open, trigger the tutorial right on its active tab;
    // otherwise reset tutorial state so it opens as soon as SillyTavern starts.
    const w = [...stWins].find(x => !x.isDestroyed() && !x.hidden);
    const wc = w?.active?.view?.webContents;
    if (w && wc && !wc.isDestroyed()) {
        w.focus();
        const ok = await pagekit.openTutorial(wc, { restart: true });
        if (ok) return { ok: true, opened: true };
    }
    settings.tutorial = { ...DEFAULT_TUTORIAL_STATE };
    saveSettings(settings);
    broadcast('settings', publicSettings());
    return { ok: true, opened: false };
});

// The first install from the app says what extensions are (once, unless asked again).
async function installNotice() {
    if (settings.extInstallNoticeSeen) return true;
    const { response, checkboxChecked } = await dialog.showMessageBox(launcherWin, {
        type: 'warning', buttons: [t('I understand, continue'), t('Cancel')], defaultId: 0, cancelId: 1,
        message: t('Extensions run code inside SillyTavern'),
        detail: t('An extension can read your chats, characters and settings, and talk to other websites. A safety rating is information about one version, not a guarantee. Install only extensions you trust, and read their page first.'),
        checkboxLabel: t("Don't show this again"),
    });
    if (response !== 0) return false;
    if (checkboxChecked) { settings.extInstallNoticeSeen = true; saveSettings(settings); }
    return true;
}
const installedSet = () => new Set(mx.installedRemotes(stRoot()).map(i => sx.normUrl(i.remote)).filter(Boolean));
// Several at once (a Kit) or one (from the catalog). items: [{ url, scope, commit, name, branch }]
async function installMany(label, items) {
    if (busyTask) return { error: t('Busy with "{task}" — wait for it to finish.', { task: busyTask }) };
    if (!setup.isStRoot(stRoot())) return { error: t('Choose your SillyTavern first.') };
    if (!(await installNotice())) return { canceled: true };
    const results = [];
    await runTask(label, async () => {
        for (const it of items) {
            const scope = it.scope === 'all users' ? 'all users' : 'default-user';
            results.push({ name: it.name, ...(await sx.install(stRoot(), { ...it, scope })) });
        }
        const ok = results.filter(r => r.ok).length;
        for (const r of results.filter(x => x.error)) logLine(`ERROR: ${r.error}`);
        logLine(`Installed ${ok} of ${items.length} extension${items.length === 1 ? '' : 's'}.${ok ? ' Reload SillyTavern to use them.' : ''}`);
        return ok > 0;
    }, { needsStopped: false });
    return { results, installed: results.filter(r => r.ok).length };
}
ipcMain.handle('ext-search', (_e, q) => {
    const have = installedSet();
    return sx.search(String(q || '')).map(e => ({ ...e, installed: have.has(sx.normUrl(e.url)) }));
});
ipcMain.handle('ext-install', (_e, id) => {
    const e = sx.catalogEntry(String(id));
    if (!e) return { error: t('That extension is not in the catalog anymore.') };
    if (installedSet().has(sx.normUrl(e.url))) return { error: t('{name} is already installed.', { name: e.name }) };
    return installMany(`Installing ${e.name}`, [{ url: e.repo.replace(/\.git$/, ''), branch: e.branch, name: e.name }]);
});

// Kits: saved sets of extensions, usable in every profile.
ipcMain.handle('kits', () => {
    const have = installedSet();
    return sx.kits().map(k => ({ ...k, extensions: k.extensions.map(x => ({ ...x, installed: have.has(sx.normUrl(x.url)), rating: sx.rate({ remote: x.url, head: x.commit }) })) }));
});
ipcMain.handle('kit-save', async (_e, name, description) => {
    const exts = (await mx.listExtensions(stRoot())).filter(x => x.isGit && x.remote);
    if (!exts.length) return { error: t('No extensions installed with Git, so there is nothing to save.') };
    try {
        const kit = sx.saveKit({ name, description, created: Date.now(), extensions: exts.map(x => ({ name: x.name, url: x.remote, scope: x.scope === 'all users' ? 'all users' : 'user', commit: x.head })) });
        logLine(`Saved the Kit "${kit.name}" (${kit.extensions.length} extensions).`);
        return { ok: true, kit };
    } catch (e) { return { error: e.message }; }
});
ipcMain.handle('kit-import', async () => {
    const r = await dialog.showOpenDialog(launcherWin, { title: t('Import a Kit'), filters: [{ name: 'Kit', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled) return { canceled: true };
    try {
        if (fs.statSync(r.filePaths[0]).size > 1024 * 1024) throw new Error('That file is too large to be a Kit.');
        const kit = sx.saveKit(sx.readKitFile(r.filePaths[0]));
        logLine(`Imported the Kit "${kit.name}" (${kit.extensions.length} extensions).`);
        return { ok: true, kit };
    } catch (e) { return { error: e instanceof SyntaxError ? 'That file is not a Kit (invalid JSON).' : e.message }; }
});
ipcMain.handle('kit-export', async (_e, id) => {
    const json = sx.kitJson(String(id));
    if (!json) return false;
    const r = await dialog.showSaveDialog(launcherWin, { title: t('Export Kit'), defaultPath: `${String(id)}.kit.json`, filters: [{ name: 'Kit', extensions: ['json'] }] });
    if (r.canceled) return false;
    fs.writeFileSync(r.filePath, json);
    logLine(`Exported the Kit to ${r.filePath}.`);
    return true;
});
ipcMain.handle('kit-delete', async (_e, id) => {
    const kit = sx.kits().find(k => k.id === id);
    if (!kit || !(await confirm(t('Delete the Kit "{name}"?', { name: kit.name }), t('Only the saved list is deleted. Installed extensions stay.'), t('Delete')))) return false;
    return sx.deleteKit(String(id));
});
// urls: the missing extensions the user kept ticked; exact: the Kit's versions instead of the newest.
ipcMain.handle('kit-install', (_e, id, urls, exact) => {
    const kit = sx.kits().find(k => k.id === id);
    if (!kit) return { error: t('That Kit no longer exists.') };
    const have = installedSet();
    const want = new Set((Array.isArray(urls) ? urls : []).map(u => sx.normUrl(u)));
    const items = kit.extensions.filter(x => !have.has(sx.normUrl(x.url)) && want.has(sx.normUrl(x.url))).map(x => ({ ...x, commit: exact ? x.commit : '' }));
    if (!items.length) return { error: t('Nothing to install: those extensions are already there.') };
    return installMany(`Installing from the Kit "${kit.name}"`, items);
});

ipcMain.handle('health-check', async () => {
    const [checks, used, tr] = await Promise.all([mx.healthCheck(stRoot(), { running: serverState.running }), serverState.running ? null : pc.portUser(settings.port), mx.gitTrouble(stRoot())]);
    if (used) checks.push({ label: t('Port {port}', { port: String(settings.port) }), status: 'bad', detail: t('Used by {name} (PID {pid})', { name: used.name || '?', pid: String(used.pid) }), fix: t('SillyTavern can\'t start on it. Close that program, or pick another port under Troubleshooting.') });
    if (tr.stuck) checks.push({ label: t('Update stopped halfway'), status: 'bad', detail: tr.conflicts.length ? t('{n} file with conflicts|{n} files with conflicts', { n: tr.conflicts.length }) : t('A git merge or rebase is not finished'), fix: t('Troubleshooting → Repair SillyTavern\'s files.') });
    const root = stRoot();
    if (root && folders.protectedFolder(root)) checks.push({ label: t('SillyTavern\'s location'), status: 'bad', detail: root, fix: t('Windows controls this folder. Move SillyTavern somewhere of your own (Settings → Server → Folder → Move…), for example to another drive.') });
    else if (root && folders.onSystemDrive(root)) checks.push({ label: t('SillyTavern\'s location'), status: 'warn', detail: root, fix: t('It is on the Windows drive. On another drive your chats stay if Windows is ever reinstalled.') });
    if (folders.isElevated()) checks.push({ label: t('Administrator'), status: 'bad', detail: t('This app runs as administrator'), fix: t('Start it normally. As administrator, files SillyTavern makes belong to the admin account and other programs can\'t change them.') });
    const vpn = pc.vpns();
    if (vpn.length) checks.push({ label: 'VPN', status: 'warn', detail: t('On: {list}', { list: vpn.join(', ') }), fix: t('A VPN can block phone access, the remote link or some AI services. If something can\'t connect, try with the VPN off.') });
    return checks;
});
ipcMain.handle('open-place', (_e, key) => {
    const p = PLACES[key]?.();
    if (!p) return;
    if (key !== 'config') fs.mkdirSync(p, { recursive: true });
    return shell.openPath(p);
});
ipcMain.handle('open-link', (_e, key) => {
    const link = Object.hasOwn(LINKS, key) ? LINKS[key] : null;
    if (link) shell.openExternal(typeof link === 'function' ? link() : link);
});
ipcMain.handle('copy-logs', (_e, text) => { clipboard.writeText(String(text ?? '')); });
ipcMain.handle('show-st', () => { const w = [...stWins].find(x => !x.isDestroyed() && !x.hidden); if (!w) return false; w.focus(); tuckLauncher(); return true; });
ipcMain.handle('set-layer', (_e, mode) => setLayer(mode));

// ---------- phone & tablet access ----------
function lanInfo() {
    const ours = serverState.running && !serverState.attached;
    return {
        on: settings.lanAccess,
        user: settings.lanUser,
        hasPassword: !!settings.lanPassword,
        running: serverState.running,
        attached: serverState.attached,
        // Started with different settings than the current ones.
        needsRestart: ours && needsRestart(),
        whitelistTxt: lan.hasWhitelistTxt(stRoot()),
        older: dl.olderStatus(instances.describe(stRoot()).version),
        https: settings.https,
        addresses: [
            ...lan.phoneAddresses(settings.port, scheme()),
            ...(tailscaleInfo?.running ? tailscaleInfo.ips.map(ip => ({ name: 'Tailscale', url: `${scheme()}://${ip}:${settings.port}/`, tailscale: true }))
                .concat(tailscaleInfo.dns ? [{ name: 'Tailscale', url: `${scheme()}://${tailscaleInfo.dns}:${settings.port}/`, tailscale: true }] : []) : []),
        ].map(a => ({ ...a, qr: lan.qrSvg(a.url) })),
        tailscale: tailscaleInfo,
    };
}
let tailscaleInfo = null;
ipcMain.handle('lan-info', async () => {
    if (settings.lanAccess) { tailscaleInfo = await tunnel.tailscale(); tailscaleOn = !!tailscaleInfo.running; }
    return lanInfo();
});
// `restart: false` (Settings) only saves: the launcher offers one "Restart server" for every waiting change.
ipcMain.handle('lan-save', async (_e, { on, user, password, restart = true }) => {
    settings.lanAccess = !!on;
    settings.lanUser = String(user || 'user').trim().slice(0, 64) || 'user';
    // Empty field = keep the saved password; `null` clears it.
    if (password === null) settings.lanPassword = '';
    else if (password) settings.lanPassword = String(password).slice(0, 128);
    saveSettings(settings);
    broadcast('settings', publicSettings());
    const info = lanInfo();
    // Restarting closes extra servers on this folder and reloads the tabs.
    if (restart && info.needsRestart) await runTask(t('Restarting the server for phone access'), async () => true);
    return lanInfo();
});

// SillyTavern's login (phone access with a password) shouldn't ask in the app's own window.
// A wrong answer makes Chromium ask again, so two tries per 10 s, then it's left to fail
// (e.g. the server still runs with the old password until it restarts).
const loginTries = new Map();
app.on('login', (e, _wc, details, authInfo, callback) => {
    if (authInfo.isProxy) return;
    // A remote SillyTavern with basic auth: its saved login, at most twice in 10 s
    // (a wrong password would otherwise loop). Without one, SillyTavern's
    // "unauthorized" page shows, and the entry needs its login filled in.
    // (Any address but this app's own main server, whose login is the phone-access one.)
    const mainServer = isLocal(details.url) && Number(authInfo.port) === settings.port;
    const r = !mainServer && remote.loginFor(settings, details.url);
    if (r) {
        const key = `remote-${r.id}`;
        const recent = (loginTries.get(key) || []).filter(t => Date.now() - t < 10000);
        if (recent.length >= 2) return;
        loginTries.set(key, [...recent, Date.now()]);
        e.preventDefault();
        callback(r.user, r.password);
        return;
    }
    // The main server's login: what it was started with (phone access or the remote link).
    const login = serverLogin() || (settings.lanAccess && settings.lanPassword ? { user: settings.lanUser || 'user', password: settings.lanPassword } : null);
    if (authInfo.isProxy || !login || !isLocal(details.url) || Number(authInfo.port) !== settings.port) return;
    const now = Date.now();
    const recent = (loginTries.get(authInfo.port) || []).filter(t => now - t < 10000);
    if (recent.length >= 2) return;
    loginTries.set(authInfo.port, [...recent, now]);
    e.preventDefault();
    callback(login.user, login.password);
});

// The main server's own certificate (HTTPS on): trusted for this PC's addresses only.
app.on('certificate-error', (e, _wc, url, _error, cert, callback) => {
    let u;
    try { u = new URL(url); } catch { return; }
    if (settings.https && httpsCert && cert.fingerprint === httpsCert.fingerprint && Number(u.port) === settings.port) {
        e.preventDefault();
        callback(true);
    }
});

// ---------- server options, HTTPS, remote link (Launcher.bat's tools) ----------
// A settings change that needs the server started with other variables:
// restart it (if it runs) like any task, keeping the remote link up.
async function applyServerSettings(label) {
    if (!needsRestart()) return true;
    restartingForSettings = true;
    try { return await runTask(label, async () => true); } finally { restartingForSettings = false; }
}
function serverOptionsInfo() {
    if (settings.https && !httpsCert) mainServerEnv(); // makes (or reads) the certificate
    return {
        options: so.describe(stRoot(), settings.serverOverrides),
        https: settings.https,
        cert: settings.https && httpsCert ? { validTo: httpsCert.validTo, names: httpsCert.names } : null,
        needsRestart: needsRestart(),
        running: serverState.running,
    };
}
ipcMain.handle('server-options', () => serverOptionsInfo());
ipcMain.handle('server-options-save', (_e, { overrides, https: on } = {}) => {
    if (overrides) settings.serverOverrides = so.clean(overrides);
    if (typeof on === 'boolean') settings.https = on;
    saveSettings(settings);
    mainInstance(); // its address changes with https
    if (settings.https) mainServerEnv(); // makes the certificate now, so the launcher can show it
    broadcast('settings', publicSettings());
    return serverOptionsInfo();
});
ipcMain.handle('server-restart', async () => { await applyServerSettings(t('Restarting the server')); lanInfo(); return serverOptionsInfo(); });

const tunnelView = s => ({ ...s, qr: s.url ? lan.qrSvg(s.url) : '', hasPassword: !!settings.lanPassword, user: settings.lanUser });
ipcMain.handle('tunnel-status', () => tunnelView(tunnel.status()));
ipcMain.handle('tunnel-start', async () => {
    if (!settings.lanPassword) return { error: t('Set a password first (Settings → Phone & tablet). Anyone with the link reaches the login.') };
    if (serverState.attached) return { error: t('SillyTavern was started outside this app. Stop it there and start it from here.') };
    if (busyTask) return { error: t('Busy with "{task}" — wait for it to finish.', { task: busyTask }) };
    tunnelWanted = true;
    if (!serverState.running) await startServer();
    else await applyServerSettings(t('Turning on the remote link'));
    if (!(await serverUp())) { tunnelWanted = false; return { error: t('SillyTavern did not start (see the Console).') }; }
    return tunnel.start(`${scheme()}://127.0.0.1:${settings.port}`);
});
ipcMain.handle('tunnel-stop', async () => {
    tunnel.stop();
    tunnelWanted = false;
    if (serverState.running) await applyServerSettings(t('Turning off the remote link'));
    return tunnel.status();
});
ipcMain.handle('tailscale-info', async () => { tailscaleInfo = await tunnel.tailscale(); return tailscaleInfo; });
ipcMain.handle('tailscale-install', async () => {
    if (!(await confirm(t('Install Tailscale?'), t('Installs Tailscale from Windows\' package manager (winget). Windows may ask for permission. Afterwards, sign in to Tailscale with the same account on this PC and your phone.'), t('Install')))) return false;
    return runTask(t('Installing Tailscale'), async () => {
        const r = await mx.run('winget', ['install', '--id', 'Tailscale.Tailscale', '-e', '--accept-package-agreements', '--accept-source-agreements'], process.cwd());
        logLine(r.code === 0 ? 'Tailscale is installed. Open it from the Start menu and sign in.' : 'ERROR: winget could not install Tailscale.');
        return r.code === 0;
    }, { needsStopped: false });
});

// ---------- start with SillyTavern ----------
const companionView = () => settings.companions.map(c => ({ ...c, missing: !fs.existsSync(c.path), running: companionKids.has(c.id) }));
ipcMain.handle('companions', () => companionView());
ipcMain.handle('companion-add', async () => {
    const r = await dialog.showOpenDialog(launcherWin, {
        title: t('Choose a program or script to start with SillyTavern'), properties: ['openFile'],
        filters: [{ name: t('Programs and scripts'), extensions: ['exe', 'bat', 'cmd', 'ps1', 'lnk', 'url'] }],
    });
    if (r.canceled || !r.filePaths[0]) return companionView();
    const file = r.filePaths[0];
    settings.companions = [...settings.companions, { id: Date.now().toString(36), name: path.basename(file).replace(/\.[^.]+$/, ''), path: file, args: '', stop: true }].slice(0, 20);
    saveSettings(settings);
    return companionView();
});
ipcMain.handle('companion-save', (_e, id, patch = {}) => {
    const c = settings.companions.find(x => x.id === id);
    if (c) {
        if (typeof patch.stop === 'boolean') c.stop = patch.stop;
        if (typeof patch.args === 'string') c.args = patch.args.slice(0, 500);
        if (typeof patch.name === 'string' && patch.name.trim()) c.name = patch.name.trim().slice(0, 60);
        saveSettings(settings);
    }
    return companionView();
});
ipcMain.handle('companion-remove', (_e, id) => {
    settings.companions = settings.companions.filter(x => x.id !== id);
    saveSettings(settings);
    return companionView();
});
ipcMain.handle('companion-start', (_e, id) => { const c = settings.companions.find(x => x.id === id); if (c) startCompanion(c); return companionView(); });

// ---------- what can this PC run, troubleshooting ----------
ipcMain.handle('pc-check', async (_e, fresh) => {
    const cards = await pc.gpus({ fresh: !!fresh });
    const ramGB = Math.round(os.totalmem() / 1024 ** 3);
    const main = [...cards].sort((a, b) => (a.integrated - b.integrated) || b.vramGB - a.vramGB)[0];
    const vram = main && !main.integrated ? main.vramGB : 0;
    return { cards, ramGB, main: main || null, ...pc.advice(vram, ramGB) };
});
ipcMain.handle('port-user', async () => {
    const user = await pc.portUser(settings.port);
    // This app's own server holds it: that's fine.
    const ours = user && serverState.child && user.pid === serverState.child.pid;
    return { port: settings.port, user, ours: !!ours || (user && serverState.running && !serverState.attached && /node/i.test(user.name)), free: await instances.freePort(settings.port + 1, [settings.port]) };
});
ipcMain.handle('use-port', (_e, port) => {
    port = Number(port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return false;
    settings.port = port;
    saveSettings(settings);
    mainInstance();
    broadcast('settings', publicSettings());
    logLine(`SillyTavern now uses port ${port} (starts there next time).`);
    return true;
});
ipcMain.handle('system-report', async () => {
    const info = await mx.getInfo(stRoot()).catch(() => ({}));
    const health = await mx.healthCheck(stRoot()).catch(() => []);
    const cards = await pc.gpus();
    const ts = await tunnel.tailscale();
    const text = pc.report([
        ['SillyTavern Desktop', [['Version', app.getVersion()], ['Installed', app.isPackaged ? (process.env.PORTABLE_EXECUTABLE_DIR ? 'portable' : 'installer') : 'source'], ['Language', i18n.current().id]]],
        ['SillyTavern', [['Folder', stRoot()], ['Version', info.version], ['Branch', info.branch || info.pinned || ''], ['Commit', info.commit], ['Server', serverState.running ? (serverState.attached ? 'running (started elsewhere)' : 'running') : 'stopped'], ['Port', settings.port]]],
        ['Settings', [['Phone access', settings.lanAccess ? `on${settings.lanPassword ? ', with password' : ', no password'}` : 'off'], ['HTTPS', settings.https ? 'on' : 'off'], ['Remote link', tunnel.running() ? 'on' : 'off'], ['Own Node.js/Git', settings.ownRuntime ? 'on' : 'off'], ['Options set by the app', Object.keys(so.clean(settings.serverOverrides)).join(', ') || 'none'], ['Profiles', settings.profiles.length], ['Desktop extensions on', Object.values(settings.desktopExtensions || {}).filter(Boolean).length]]],
        ['PC', [['Windows', `${os.release()} (${os.arch()})`], ['Memory', `${Math.round(os.totalmem() / 1024 ** 3)} GB`], ['Graphics', cards.map(c => `${c.name}${c.vramGB ? ` ${c.vramGB} GB` : ''}`).join('; ')], ['VPN adapters', pc.vpns().join(', ') || 'none'], ['Tailscale', ts.installed ? (ts.running ? 'running' : 'installed') : 'no']]],
        ['Health check', health.map(h => [h.label, `${h.status}: ${h.detail}`])],
    ]);
    clipboard.writeText(text);
    logLine('Copied the system report (no passwords, your user folder shown as %USERPROFILE%).');
    return text;
});
ipcMain.handle('npm-cache', () => runTask(t('Clearing npm\'s cache'), () => mx.clearNpmCache(stRoot()), { needsStopped: false }));
ipcMain.handle('git-trouble', () => mx.gitTrouble(stRoot()));
ipcMain.handle('git-fix', async () => {
    const tr = await mx.gitTrouble(stRoot());
    const what = [tr.stuck && t('an update that stopped halfway'), tr.changed?.length && t('{n} changed program file|{n} changed program files', { n: tr.changed.length }), tr.ahead && t('{n} commit of its own|{n} commits of its own', { n: tr.ahead })].filter(Boolean).join(', ');
    if (!(await confirm(t('Put SillyTavern\'s program files back to the official version?'),
        `${what ? `${t('Found: {what}.', { what })}\n\n` : ''}${t('Everything changed is kept on a backup branch first, and your data folder (characters, chats, settings) is not touched. Then updating works again.')}`, t('Repair')))) return false;
    return runTask(t('Repairing SillyTavern\'s files'), () => mx.fixGit(stRoot()));
});
ipcMain.handle('onboarding', () => mx.users(stRoot()).map(u => ({ user: u, on: mx.onboarding(stRoot(), u) })));
ipcMain.handle('onboarding-set', (_e, user, on) => {
    if (!mx.users(stRoot()).includes(user)) return false;
    return runTask(t('Changing SillyTavern\'s welcome tour'), async () => mx.setOnboarding(stRoot(), user, !!on));
});
// The whole SillyTavern of a profile to the Recycle Bin (never the one in use).
ipcMain.handle('profile-trash', async (_e, id) => {
    const p = settings.profiles.find(x => x.id === id);
    if (!p) return false;
    if (prof.sameDir(p.path, stRoot())) return { error: t('This profile is in use. Switch to another profile first.') };
    if (!setup.isStRoot(p.path) || path.parse(p.path).root === path.resolve(p.path) || exeBases().some(b => prof.sameDir(b, p.path))) return { error: t('This folder can\'t be removed from here.') };
    if (instances.find(p.path)) return { error: t('It is running next to this one. Close its tabs first.') };
    const owner = launcherWin && !launcherWin.isDestroyed() ? [launcherWin] : [];
    const { response } = await dialog.showMessageBox(...owner, {
        type: 'warning', buttons: [t('Back up its data first…'), t('Move to Recycle Bin'), t('Cancel')], defaultId: 0, cancelId: 2, noLink: true,
        message: t('Remove SillyTavern "{name}" from this PC?', { name: p.name }),
        detail: `${p.path}\n\n${t('The whole folder goes to the Recycle Bin: the program, and its characters, chats and settings. Back up its data first if you may want them again.')}`,
    });
    if (response === 2) return false;
    if (response === 0) {
        const r = await dialog.showOpenDialog(launcherWin, { title: t('Choose a folder for the backup of its data'), defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
        if (r.canceled || !r.filePaths[0]) return false;
        if (r.filePaths[0].toLowerCase().startsWith(path.resolve(p.path).toLowerCase())) return { error: t('Pick a folder outside the SillyTavern you are removing.') };
        const zip = await runTask(t('Backing up'), async () => mx.createBackup(p.path, 'before-removal', 0, { dir: r.filePaths[0] }), { needsStopped: false });
        if (!zip) return { error: t('The backup failed, so nothing was removed (see the Console).') };
        if (!(await confirm(t('Move "{name}" to the Recycle Bin now?', { name: p.name }), t('The backup is saved. Move the folder to the Recycle Bin?'), t('Move to Recycle Bin')))) return false;
    }
    try {
        await shell.trashItem(path.resolve(p.path)); // backslashes: Windows refuses "C:/…"
    } catch (e) {
        return { error: t('Windows could not move it to the Recycle Bin ({reason}). Delete the folder yourself if you want it gone.', { reason: e.message }) };
    }
    prof.remove(settings, id);
    profilesChanged();
    logLine(`Moved SillyTavern "${p.name}" (${p.path}) to the Recycle Bin.`);
    return true;
});

// ---------- AI apps (aiapps.js) ----------
const aiOverview = async () => ({
    apps: ai.list(), appsDir: ai.appsDir(), modelsDir: ai.modelsDir(), models: ai.models(), free: ai.freeSpace(),
    gpu: await ai.gpuKind(), downloading: ai.downloading(),
    imageDir: ai.imageModelsDir(), imageModels: ai.imageModels(), civitaiKey: !!settings.civitaiKey,
});
const appById = id => ai.APPS.find(a => a.id === id);
// The Civitai API key is kept encrypted (like remote logins) and never sent to the launcher.
const civitaiKey = () => {
    const k = settings.civitaiKey;
    if (!k) return '';
    if (k.plain) return k.plain;
    try { return safeStorage.decryptString(Buffer.from(k.enc, 'base64')); } catch { return ''; }
};
ipcMain.handle('ai-apps', () => aiOverview());
ipcMain.handle('ai-install', async (_e, id) => {
    const app = appById(id);
    if (!app) return null;
    const free = ai.freeSpace();
    if (free != null && free < 6e9 && !(await confirm(t('Only {free} free where the apps go. Install anyway?', { free: `${(free / 1e9).toFixed(1)} GB` }), ai.appsDir(), t('Install')))) return ai.view(app);
    return ai.install(id);
});
ipcMain.handle('ai-update', (_e, id) => ai.install(id, { update: true }));
ipcMain.handle('ai-latest', (_e, id) => ai.latestVersion(id));
ipcMain.handle('ai-start', async (_e, id) => {
    const app = appById(id);
    if (!app) return null;
    // A model under its own license (XTTS v2): asked once, before its first download.
    if (app.license && !settings.appOptions?.[id]?.licenseOk) {
        const { response } = await dialog.showMessageBox(...(launcherWin && !launcherWin.isDestroyed() ? [launcherWin] : []), {
            type: 'question', buttons: [t('I agree'), t('Read the license'), t('Cancel')], defaultId: 0, cancelId: 2,
            message: t('{name} downloads a model with its own license', { name: app.name }), detail: `${t(app.license.text)}\n\n${app.license.name}: ${app.license.url}`,
        });
        if (response === 1) openExternalSafe(app.license.url);
        if (response !== 0) return ai.view(app);
        ai.acceptLicense(id);
    }
    return ai.start(id);
});
ipcMain.handle('ai-stop', (_e, id) => ai.stop(id));
ipcMain.handle('ai-log', (_e, id) => ai.logOf(id));
ipcMain.handle('ai-log-sources', () => ai.logSources());
ipcMain.handle('ai-options', (_e, id, values) => ai.saveOptions(id, values || {}));
ipcMain.handle('ai-autostart', (_e, id, on) => ai.setAutostart(id, on));
ipcMain.handle('ai-open', (_e, id) => { const v = ai.view(appById(id)); openWebTab(v.url); return true; });
ipcMain.handle('ai-folder', (_e, id, sub) => {
    if (id === 'image-models') { ai.comfyYaml(); shell.openPath(ai.imageModelsDir()); return; }
    const app = appById(id);
    if (!app) { fs.mkdirSync(ai.modelsDir(), { recursive: true }); shell.openPath(ai.modelsDir()); return; }
    // A named folder inside the app (e.g. XTTS's speakers).
    const dir = sub && app.extraFolder?.sub === sub ? path.join(ai.dirOf(app), sub) : ai.dirOf(app);
    fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir);
});
// ----- picture models (shared by the image apps) -----
const imageFileOf = async src => (Number.isInteger(src?.suggested) && ai.SUGGESTED_IMAGE[src.suggested] ? ai.suggestedImageFile(ai.SUGGESTED_IMAGE[src.suggested]) : ai.resolveImageLink(String(src?.link || ''), civitaiKey()));
ipcMain.handle('ai-image-suggested', async () => {
    const usable = await usableVram();
    return { usable: Math.round(usable * 10) / 10, models: ai.SUGGESTED_IMAGE.map((m, i) => ({ i, repo: m.repo, file: m.file, base: m.base, note: t(m.note), fit: usable + 0.8 >= m.vram ? 'fits' : usable + 0.8 >= m.vram - 2 ? 'slow' : 'too large' })) };
});
ipcMain.handle('ai-image-link', async (_e, link) => {
    try { const f = await ai.resolveImageLink(String(link || ''), civitaiKey()); return { name: f.name, size: f.size || f.approx, kind: f.kind, source: f.source }; } catch (e) { return { error: e.message }; }
});
ipcMain.handle('ai-image-download', async (_e, src, kind) => {
    try {
        const f = await imageFileOf(src);
        const size = f.size || f.approx || 0;
        const free = ai.freeSpace();
        if (free != null && free < size + 1e9) return { error: t('Not enough free space for it ({size} needed, {free} free).', { size: `${(size / 1e9).toFixed(1)} GB`, free: `${(free / 1e9).toFixed(1)} GB` }) };
        logLine(`Downloading the picture model ${f.source} / ${f.name}${size ? ` (${(size / 1e9).toFixed(1)} GB)` : ''} …`);
        const r = await ai.downloadImageModel(f, String(kind || ''));
        logLine(r.ok ? `Picture model ready: ${r.path}` : r.cancelled ? 'Model download stopped (start it again to continue).' : `ERROR: picture model download failed: ${r.error}`);
        broadcast('ai-image-models', ai.imageModels());
        return r;
    } catch (e) { return { error: e.message }; }
});
ipcMain.handle('ai-image-remove', async (_e, file) => {
    if (!(await confirm(t('Move this model to the Recycle Bin?'), String(file), t('Move to Recycle Bin')))) return ai.imageModels();
    try { await ai.removeImageModel(String(file)); } catch (e) { logLine(`ERROR: ${e.message}`); }
    return ai.imageModels();
});
ipcMain.handle('ai-civitai-key', (_e, key) => {
    key = String(key || '').trim().slice(0, 200);
    settings.civitaiKey = !key ? null : safeStorage.isEncryptionAvailable() ? { enc: safeStorage.encryptString(key).toString('base64') } : { plain: key };
    saveSettings(settings);
    return !!settings.civitaiKey;
});
// ----- helper tools (winget) -----
const toolsView = () => TOOLS.map(x => ({ id: x.id, name: x.name, why: t(x.why), found: !!x.found(), nvidia: !!x.nvidia, winget: x.winget }));
ipcMain.handle('ai-tools', () => toolsView());
ipcMain.handle('ai-tool-install', async (_e, id) => {
    const tool = TOOLS.find(x => x.id === id);
    if (!tool) return toolsView();
    if (!(await confirm(t('Install {name}?', { name: tool.name }), t('Installs it from Windows\' package manager (winget) and accepts its license. Windows may ask for permission.'), t('Install')))) return toolsView();
    await runTask(t('Installing {name}', { name: tool.name }), async () => {
        const r = await mx.run('winget', ['install', '--id', tool.winget, '-e', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements', ...(tool.override ? ['--override', tool.override] : [])], process.cwd());
        logLine(r.code === 0 ? `${tool.name} is installed.` : `ERROR: winget could not install ${tool.name}.`);
        await setup.refreshPath();
        return r.code === 0;
    }, { needsStopped: false });
    return toolsView();
});
ipcMain.handle('ai-uninstall', async (_e, id) => {
    const app = appById(id);
    if (!app) return null;
    const v = ai.view(app);
    if (!(await confirm(t('Remove {name}?', { name: app.name }), `${v.dir}\n\n${t('Its folder goes to the Recycle Bin. Your models (in the models folder) stay.')}`, t('Move to Recycle Bin')))) return v;
    try { return await ai.uninstall(id); } catch (e) { return { ...v, error: e.message }; }
});
ipcMain.handle('ai-apps-dir', async () => {
    if (ai.running().length) return { error: t('Stop the running AI apps first.') };
    const r = await dialog.showOpenDialog(launcherWin, { title: t('Choose a folder for AI apps and models (they need a lot of space)'), defaultPath: ai.appsDir(), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return aiOverview();
    settings.appsDir = r.filePaths[0];
    saveSettings(settings);
    logLine(`AI apps and models now go to ${settings.appsDir} (apps already installed elsewhere stay there).`);
    return aiOverview();
});
ipcMain.handle('ai-apps-dir-reset', () => { settings.appsDir = ''; saveSettings(settings); return aiOverview(); });
// Models: suggestions picked for this PC, search, files, downloads.
async function usableVram() {
    const cards = await pc.gpus();
    const main = [...cards].sort((a, b) => (a.integrated - b.integrated) || b.vramGB - a.vramGB)[0];
    return main && !main.integrated ? Math.max(0, main.vramGB - 0.8) : 0;
}
// The best file of a repo for this PC: the largest of the usual quants that fits, else the smallest.
function bestFile(files, usable) {
    const fit = files.filter(f => f.size / 1e9 + 1.5 <= usable && /Q[4-8]_|Q4_K|Q5_K|Q6_K|Q8_0|IQ4/.test(f.quant));
    return fit.at(-1) || files.find(f => f.quant === 'Q4_K_M') || files[0] || null;
}
ipcMain.handle('ai-models-suggested', async () => {
    const usable = await usableVram();
    const fits = pc.advice(usable + 0.8, Math.round(os.totalmem() / 1024 ** 3)).fits;
    return { usable: Math.round(usable * 10) / 10, models: ai.SUGGESTED.map(m => {
        const f = fits.find(x => x.size >= m.size) || fits.at(-1);
        return { ...m, note: t(m.note), fit: f.quant ? 'fits' : f.slowQuant ? 'slow' : 'too large' };
    }) };
});
ipcMain.handle('ai-model-search', async (_e, q) => { try { return { results: await ai.searchModels(String(q || '').slice(0, 100)) }; } catch (e) { return { error: e.message }; } });
ipcMain.handle('ai-model-files', async (_e, repo) => {
    try {
        const files = await ai.repoFiles(String(repo));
        const usable = await usableVram();
        const best = bestFile(files, usable);
        return { files: files.map(f => ({ name: f.name, size: f.size, quant: f.quant, fits: f.size / 1e9 + 1.5 <= usable, best: f === best })), usable };
    } catch (e) { return { error: e.message }; }
});
// The launcher names the repo and file; parts and hashes come from Hugging Face again here.
ipcMain.handle('ai-model-download', async (_e, repo, name) => {
    try {
        const files = await ai.repoFiles(String(repo));
        const usable = await usableVram();
        const f = name ? files.find(x => x.name === name) : bestFile(files, usable);
        if (!f) return { error: t('That file is not in {repo}.', { repo }) };
        const free = ai.freeSpace();
        if (free != null && free < f.size + 1e9) return { error: t('Not enough free space for it ({size} needed, {free} free).', { size: `${(f.size / 1e9).toFixed(1)} GB`, free: `${(free / 1e9).toFixed(1)} GB` }) };
        logLine(`Downloading the model ${repo} / ${f.name} (${(f.size / 1e9).toFixed(1)} GB) into ${ai.modelsDir()} …`);
        const r = await ai.downloadModel({ repo, parts: f.parts });
        logLine(r.ok ? `Model ready: ${r.path}` : r.cancelled ? 'Model download stopped (start it again to continue).' : `ERROR: model download failed: ${r.error}`);
        broadcast('ai-models', ai.models());
        return r;
    } catch (e) { return { error: e.message }; }
});
// TabbyAPI's models are whole repositories (EXL3/EXL2 folders).
ipcMain.handle('ai-model-download-repo', async (_e, appId, repo, ref) => {
    const app = appById(appId);
    if (!app?.modelFolder) return { error: 'no model folder' };
    try {
        // A size per branch (4.0bpw, 6.0bpw…): the launcher asks which one first.
        if (!ref) {
            const branches = await ai.repoBranches(String(repo));
            if (branches.length) return { branches };
        }
        ref = ref || 'main';
        const parts = await ai.repoAll(String(repo), ref);
        if (!parts.some(p => /\.safetensors$/i.test(p.path))) return { error: t('No model files in it (pick one of its sizes, or another model).') };
        const total = parts.reduce((n, p) => n + p.size, 0);
        const free = ai.freeSpace();
        if (free != null && free < total + 1e9) return { error: t('Not enough free space for it ({size} needed, {free} free).', { size: `${(total / 1e9).toFixed(1)} GB`, free: `${(free / 1e9).toFixed(1)} GB` }) };
        const folder = path.join(app.modelFolder(ai.dirOf(app)), `${String(repo).split('/')[1]}${ref === 'main' ? '' : `-${ref}`}`);
        logLine(`Downloading ${repo} (${ref}, ${(total / 1e9).toFixed(1)} GB) into ${folder} …`);
        const r = await ai.downloadModel({ repo, parts, folder, ref });
        // The first model becomes the one it starts with.
        if (r.ok && !ai.optionsOf(app).tabbyModel) ai.saveOptions(appId, { tabbyModel: path.basename(folder) });
        return r.ok ? { ok: true, folder: path.basename(folder) } : r;
    } catch (e) { return { error: e.message }; }
});
ipcMain.handle('ai-model-cancel', () => { ai.cancelDownload(); return true; });
ipcMain.handle('ai-model-remove', async (_e, file) => {
    if (!(await confirm(t('Move this model to the Recycle Bin?'), String(file), t('Move to Recycle Bin')))) return ai.models();
    try { await ai.removeModel(String(file)); } catch (e) { logLine(`ERROR: ${e.message}`); }
    return ai.models();
});

// ---------- app updates ----------
ipcMain.handle('app-update-state', () => appUpdate.getState());
ipcMain.handle('app-update-check', () => appUpdate.check({ fresh: true }));
// Switching the channel asks GitHub again right away.
// Settings → About → Reset: look, start-up, updates and window options go back to the
// defaults. Folders, profiles, phone access, server options, programs and add-ons stay.
const RESETTABLE = ['theme', 'themeAnimations', 'themeOptions', 'uiFont', 'uiZoom', 'consoleFont', 'consoleFontSize', 'consoleColors', 'oneWindow', 'autoStart', 'confirmBeforeQuit', 'closeToTray',
    'backupBeforeUpdate', 'backupKeep', 'checkUpdatesOnLaunch', 'updateOnLaunch', 'checkAppUpdates', 'appPreview', 'windowLayer', 'tabs', 'searchEngine', 'inspectMenu', 'syncStLanguage', 'performance', 'plus', 'plusParts'];
ipcMain.handle('settings-reset', async () => {
    if (!(await confirm(t('Reset this app\'s settings?'),
        t('Look, start-up, updates and SillyTavern window options go back to their defaults. Your SillyTavern folders, profiles, phone access, server options and programs stay as they are.'),
        t('Reset')))) return false;
    const hadPreview = settings.appPreview;
    for (const k of RESETTABLE) if (k in DEFAULT_SETTINGS) {
        const v = DEFAULT_SETTINGS[k];
        settings[k] = v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
    }
    saveSettings(settings);
    await pagekit.update(settings);
    if (!keptReadyDesired()) {
        if (keptReadyWin || keptReadyServer) teardownKeptReady('Kept ready stopped: settings were reset.');
        else clearKeptReadyTimer();
    } else if (!keptReadyBlocked) scheduleKeptReady();
    setTheme(settings.theme);
    stWins.forEach(w => w.setLayer(settings.windowLayer));
    fitLauncherToZoom();
    syncTray();
    syncOneWindow();
    stconsole.look();
    stWins.forEach(w => w.push());
    broadcast('settings', publicSettings());
    logLine('Settings reset to the defaults.');
    if (hadPreview !== settings.appPreview) appUpdate.check({ fresh: true });
    return true;
});
ipcMain.handle('set-app-preview', (_e, on) => {
    settings.appPreview = !!on;
    saveSettings(settings);
    logLine(on ? 'This app now also gets preview versions (pre-releases). They are tested less.' : 'This app now only gets regular releases.');
    return appUpdate.check({ fresh: true });
});
ipcMain.handle('app-update-download', () => appUpdate.download());
ipcMain.handle('app-update-install', () => {
    // A restore or SillyTavern update must not be cut off halfway.
    if (busyTask) { logLine(`Busy with "${busyTask}" — update the app when it has finished.`); return false; }
    return appUpdate.install(() => { isQuitting = true; app.quit(); });
});

// ---------- desktop extensions ----------
const EXAMPLE_EXTENSION = path.join(__dirname, 'examples', 'break-reminder');
ipcMain.handle('ext:list', () => ext.list());
ipcMain.handle('ext:set-enabled', async (_e, id, on) => {
    if (!ext.isValidId(id)) return false;
    if (on) {
        const e = ext.list().find(x => x.id === id);
        if (!(await confirm(t('Turn on "{name}"?', { name: e.name }), `${e.description ? `${e.description}\n\n` : ''}${t('Desktop extensions run with full access to your PC, like any program you install. Only turn on extensions you trust.')}`, t('Turn on')))) return false;
    }
    settings.desktopExtensions = { ...settings.desktopExtensions, [id]: !!on };
    if (!on) delete settings.desktopExtensions[id];
    saveSettings(settings);
    await (on ? ext.activate(id) : ext.deactivate(id));
    return true;
});
ipcMain.handle('ext:reload', () => ext.reloadAll());
// "Get add-ons": the catalog with what's installed (addons.js).
ipcMain.handle('addons', async (_e, fresh) => {
    const cat = await addons.catalog({ fresh: !!fresh });
    const installed = new Map(ext.list().map(e => [e.id, e]));
    return {
        error: cat.error || '', uses: Object.fromEntries(Object.entries(addons.USES).map(([k, v]) => [k, t(v)])),
        addons: cat.addons.map(a => {
            const have = installed.get(a.id);
            const tooOld = !!a.minAppVersion && addons.isNewer(a.minAppVersion, app.getVersion());
            return { ...a, installed: have?.version || (have ? '?' : ''), enabled: !!have?.enabled, update: !!have && addons.isNewer(a.version, have.version), tooOld };
        }),
    };
});
const addonBusy = new Set();
ipcMain.handle('addon-install', async (_e, id) => {
    const entry = (await addons.catalog()).addons.find(a => a.id === id);
    if (!entry) return { error: t('This add-on is not in the list (any more).') };
    if (addonBusy.has(id)) return { error: t('Already installing.') };
    addonBusy.add(id);
    const wasOn = !!settings.desktopExtensions[id];
    try {
        if (wasOn) await ext.deactivate(id);
        await addons.install(entry, app.getVersion());
        return { id, wasOn };
    } catch (e) {
        logLine(`ERROR: could not install the add-on "${entry.name}": ${e.message}`);
        return { error: t('Could not install it: {reason}', { reason: e.message }) };
    } finally {
        if (wasOn) await ext.activate(id);
        addonBusy.delete(id);
    }
});
ipcMain.handle('ext:remove', async (_e, id) => {
    if (!ext.isValidId(id)) return false;
    const e = ext.list().find(x => x.id === id);
    // What an add-on says would be lost for good (user/before-removal.txt, a line or two)
    let loses = '';
    try { loses = `${fs.readFileSync(path.join(ext.extensionsDir(), id, 'user', 'before-removal.txt'), 'utf8').trim().slice(0, 400)}\n\n`; } catch { /* nothing */ }
    if (!(await confirm(t('Remove "{name}"?', { name: e.name }), loses + t('Its folder is deleted, including the settings and files it saved. You can install it again later.'), t('Remove')))) return false;
    await ext.deactivate(id);
    delete settings.desktopExtensions[id];
    saveSettings(settings);
    try { addons.remove(id); } catch (err) { logLine(`ERROR: could not remove "${e.name}": ${err.message}`); return false; }
    return true;
});
// Chrome extensions (chromeext.js)
ipcMain.handle('chrome-ext-list', () => crx.list());
ipcMain.handle('chrome-ext-set-enabled', (_e, id, on) => crx.setEnabled(String(id), !!on));
ipcMain.handle('chrome-ext-remove', async (_e, id) => {
    const e = (await crx.list()).find(x => x.id === id);
    if (!e || !(await confirm(t('Remove "{name}"?', { name: e.name }), t('The Chrome extension is removed from this app. You can add it again from the Chrome Web Store.'), t('Remove')))) return false;
    return crx.remove(e.id);
});
ipcMain.handle('chrome-ext-store', () => openChromeStore());
// Its options page or its Web Store page, as a tab of the SillyTavern window.
ipcMain.handle('chrome-ext-open', async (_e, id, what) => {
    const e = (await crx.list()).find(x => x.id === id);
    if (!e) return;
    openWebTab(what === 'options' && e.options ? e.options : e.store);
});
ipcMain.handle('chrome-ext-update', async () => {
    try { await crx.checkUpdates(); } catch (err) { logLine(`ERROR: Chrome extension update check failed: ${err.message}`); }
    return crx.list();
});
ipcMain.handle('ext:page-invoke', (e, id, channel, args) => ext.pageInvoke(e.sender, id, channel, Array.isArray(args) ? args : []));
ipcMain.handle('ext:pages', () => extPages());
ipcMain.handle('ext:page-call', async (_e, id, channel, args) => {
    try { return { value: await ext.launcherInvoke(id, channel, Array.isArray(args) ? args : []) }; } catch (err) { return { error: err?.message || String(err) }; } // (only the message crosses)
});
ipcMain.handle('ext:panel', (_e, id) => (ext.isValidId(id) && settings.desktopExtensions[id] ? ext.panelCode(id) : null));
ipcMain.handle('ext:invoke', (_e, id, channel, args) => ext.invoke(id, channel, Array.isArray(args) ? args : []));
ipcMain.handle('ext:add-example', () => ext.addExample(EXAMPLE_EXTENSION));
ipcMain.handle('set-tabs', (_e, on) => setTabs(on));
ipcMain.handle('save-settings', async (_e, s) => {
    const prevPlusParts = settings.plusParts;
    settings = { ...settings, ...s };
    if ('performance' in s) settings.performance = perfmode.cleanChoice(settings.performance);
    if ('plus' in s) {
        if (s.plus && typeof s.plus === 'object') {
            settings.plusParts = pagekit.cleanPlusParts({ ...prevPlusParts, ...s.plus });
            settings.plus = s.plus.on === true;
        } else {
            settings.plus = s.plus === true;
        }
    }
    if ('plusParts' in s) settings.plusParts = pagekit.cleanPlusParts({ ...prevPlusParts, ...(s.plusParts || {}) });
    if ('consoleColors' in s) settings.consoleColors = globalThis.StConsoleLog.cleanColours(s.consoleColors);
    saveSettings(settings);
    if (['consoleColors', 'consoleFont', 'consoleFontSize', 'uiFont'].some(k => k in s)) stconsole.look();
    if ('oneWindow' in s) syncOneWindow();
    if ('port' in s || 'https' in s || 'host' in s) {
        mainInstance();
        if (readOnlyInst) readOnlyInstance();
    }
    syncTray();
    if ('themeAnimations' in s || 'plus' in s || 'plusParts' in s) stWins.forEach(w => w.push());
    // Page parts (pagekit.js) switch at once, without a reload.
    if ('performance' in s || 'plus' in s || 'plusParts' in s) await pagekit.update(settings);
    // A mode (or Auto's "start the server with the app") may now want -
    // or no longer want - SillyTavern kept ready (Batch 13.3).
    if ('performance' in s || 'autoStart' in s) {
        if (!keptReadyDesired()) {
            if (keptReadyWin || keptReadyServer) teardownKeptReady('Kept ready stopped: the performance mode no longer keeps SillyTavern ready.');
            else clearKeptReadyTimer();
        } else if (!keptReadyBlocked) scheduleKeptReady();
    }
});
// Performance modes: the menu's info, and saving a mode or Custom choice.
ipcMain.handle('perf-info', () => perfInfo());

// SillyTavern+ preset library (pluspresets.js, Batch 14): page code reaches
// this through st-preload.js; the folder comes from the page, never the request.
const PLUS_OPS = new Set(['load', 'sync', 'meta', 'used', 'rename', 'deleted', 'addFolder', 'updateFolder', 'deleteFolder', 'move', 'applySort', 'undoSort', 'suggestSort', 'setIcon', 'clearIcon', 'getIcons', 'getIcon']);
ipcMain.handle('plus:store', (e, op, args) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (settings.plusParts && settings.plusParts.picker === false) return { error: 'Preset library is off' };
    if (typeof op !== 'string' || !PLUS_OPS.has(op)) return { error: 'unknown operation' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    const folder = inst.kind === 'main' || inst.kind === 'readonly' ? stRoot()
        : inst.kind === 'remote' ? inst.url : inst.dir || '';
    if (!folder) return { error: 'no folder for this page' };
    const list = Array.isArray(args) ? args : [];
    try {
        // "Sort for me" looks only at names; no preset kind or folder involved.
        if (op === 'suggestSort') return pluspresets.suggestSort(list[0]);
        return pluspresets[op](folder, ...list);
    } catch (err) {
        logLine(`ERROR: preset library: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
});
// How each preset came (presetorigins.js, U1): the preset editor, the AI's small panel and the preset window use it.
const CAME_OPS = new Set(['all', 'keep', 'body', 'rename', 'copy', 'gone', 'sync', 'before', 'settle', 'beforeOf', 'hold', 'back']);
ipcMain.handle('plus:came', async (e, op, args) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (typeof op !== 'string' || !CAME_OPS.has(op)) return { error: 'unknown operation' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    const folder = inst.kind === 'main' || inst.kind === 'readonly' ? stRoot() : inst.kind === 'remote' ? inst.url : inst.dir || '';
    if (!folder) return { error: 'no folder for this page' };
    try { return await presetorigins[op](folder, ...(Array.isArray(args) ? args : [])); } catch (err) {
        logLine(`ERROR: presets as they came: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
});
// The page "SillyTavern+" (page/pluspage.js, Batch 26): its switches are the app's.
ipcMain.handle('plus:parts', async (e, op, args) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    if (op === 'reset') return setPlusParts({ ...pagekit.DEFAULT_PLUS_PARTS });
    const patch = Object.fromEntries(Object.entries((Array.isArray(args) && args[0]) || {}).filter(([k, v]) => Object.hasOwn(pagekit.DEFAULT_PLUS_PARTS, k) && typeof v === 'boolean'));
    return op === 'set' && Object.keys(patch).length ? setPlusParts(patch) : { error: 'unknown operation' };
});
// A page opens the prompt list, the editor or the graph for the first time (page/later.js): only then they go into it.
ipcMain.handle('plus:need', async (e, what) => {
    if (!settings.plus) return 'not possible: SillyTavern+ is off';
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return 'not possible: not a SillyTavern page';
    return pagekit.need(e.sender, what);
});
// The recorder of the Developer app (recorder.js, Batch D1). It works without SillyTavern+ too; in other versions every call says so.
ipcMain.handle('plus:recorder', async (e, op, what) => {
    if (!recorder.available()) return { there: false };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    if (op === 'state') return { there: true, on: recorder.isOn() };
    if (op === 'note') { recorder.note(what); return null; }
    if (op === 'mark') return recorder.mark(what, e.sender);
    if (op === 'capture') {
        const w = windowOf(e.sender);
        if (w && !w.isDestroyed()) capture.start({ win: w.win, stWin: w, from: 'st' });
        return { ok: true };
    }
    if (op === 'folder') { fs.mkdirSync(recorder.folder(), { recursive: true }); shell.openPath(recorder.folder()); return { ok: true }; }
    if (op !== 'set' || typeof what !== 'boolean') return { error: 'unknown operation' };
    settings.recorder = what; saveSettings(settings); if (what) recorder.setOn(true);
    pagekit.setRecorder(what); await pagekit.update(settings);
    if (!what) { await new Promise(r => setTimeout(r, 300)); recorder.setOn(settings.recorder); } // (the pages say their last sums first)
    return { there: true, on: recorder.isOn() };
});
// SillyTavern+ Radial Pie Wheel (pluswheel.js, Batch 17C): config store & the Ask action.
const WHEEL_OPS = new Set(['load', 'save', 'reset', 'toggleAsk']);
ipcMain.handle('plus:wheel', async (e, op, args) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (settings.plusParts && settings.plusParts.wheel === false) return { error: 'Radial pie wheel is off' };
    if (typeof op !== 'string' || !WHEEL_OPS.has(op)) return { error: 'unknown operation' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    const list = Array.isArray(args) ? args : [];
    try {
        if (op === 'toggleAsk') {
            const win = windowOf(e.sender);
            if (win && typeof win.setAsk === 'function') {
                win.setAsk(!win.ask);
                return { ask: !!win.ask };
            }
            return { ask: false };
        }
        return pluswheel[op](...list);
    } catch (err) {
        logLine(`ERROR: radial wheel: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
});
// Chats deleted in the list of SillyTavern+ (deletedchats.js, Batch 27): kept 30 days. The folder comes from the page, never from the request.
const DELETED_OPS = new Set(['keep', 'done', 'list', 'back', 'renamed']);
ipcMain.handle('plus:deleted', async (e, op, what) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (typeof op !== 'string' || !DELETED_OPS.has(op)) return { error: 'unknown operation' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    if (inst.readOnly) return { error: 'read-only' };
    const folder = inst.kind === 'main' ? stRoot() : inst.kind === 'remote' ? '' : inst.dir || '';
    if (!folder) return { error: 'no folder for this page' };
    return deletedchats[op]({ ...(what && typeof what === 'object' ? what : {}), folder });
});
// SillyTavern+ Chat Search & Replace (pluschatfind.js, Batch 17D): slop watchlist & pre-write chat backups.
const CHATFIND_OPS = new Set(['loadSlop', 'saveSlop', 'resetSlop', 'backupBegin', 'backupFinish']);
ipcMain.handle('plus:chatfind', async (e, op, args) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (settings.plusParts && settings.plusParts.chatSearch === false) return { error: 'Chat search is off' };
    if (typeof op !== 'string' || !CHATFIND_OPS.has(op)) return { error: 'unknown operation' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    const list = Array.isArray(args) ? args : [];
    try {
        if (op === 'backupBegin') {
            if (inst.readOnly) return { error: 'Read-only tab: replace is disabled.', readOnly: true };
            const folder = inst.kind === 'main' ? stRoot()
                : inst.kind === 'remote' ? '' : (inst.dir || '');
            const payload = list[0] && typeof list[0] === 'object' ? list[0] : {};
            return await pluschatfind.backupBegin({
                folder,
                chatRel: payload.chatRel,
                userHandle: payload.userHandle,
                meta: payload.meta,
            });
        }
        if (op === 'backupFinish') return await pluschatfind.backupFinish(list[0]);
        return pluschatfind[op](...list);
    } catch (err) {
        logLine(`ERROR: chat search: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
});
// SillyTavern+: the prompt list (pluspromptmgr.js, Batch 17E): virtual sections & migration backups.
const PROMPTMGR_OPS = new Set(['loadGroups', 'saveGroups', 'renameGroups', 'backupPreset', 'finishPresetBackup', 'restorePresetBackup']);
ipcMain.handle('plus:promptmgr', async (e, op, args) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (settings.plusParts && settings.plusParts.promptPro === false) return { error: 'The prompt list of SillyTavern+ is off' };
    if (typeof op !== 'string' || !PROMPTMGR_OPS.has(op)) return { error: 'unknown operation' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    const list = Array.isArray(args) ? args : [];
    try {
        if (op === 'backupPreset') {
            if (inst.readOnly) return { error: 'Read-only tab: preset migration is disabled.', readOnly: true };
            const folder = inst.kind === 'main' ? stRoot()
                : inst.kind === 'remote' ? '' : (inst.dir || '');
            const payload = list[0] && typeof list[0] === 'object' ? list[0] : {};
            return await pluspromptmgr.backupPreset({
                folder,
                presetName: payload.presetName,
                userHandle: payload.userHandle,
                meta: payload.meta,
            });
        }
        if (op === 'finishPresetBackup') return await pluspromptmgr.finishPresetBackup(list[0]);
        if (op === 'restorePresetBackup') {
            if (inst.readOnly) return { error: 'Read-only tab: undo is disabled.', readOnly: true };
            return await pluspromptmgr.restorePresetBackup(list[0], list[1]);
        }
        return pluspromptmgr[op](...list);
    } catch (err) {
        logLine(`ERROR: prompt manager pro: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
});
// SillyTavern+ Universal Prompt IDE (Batch 17F): lazy-loads CodeMirror 6 bundle on first open.
ipcMain.handle('plus:ide', async (e, op) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (settings.plusParts && settings.plusParts.promptPro === false) return { error: 'Prompt IDE is off' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    if (op === 'ensureCm6') {
        const code = pagekit.readCm6Bundle();
        if (!code) return { error: 'CodeMirror bundle missing' };
        try {
            const loaded = await e.sender.executeJavaScript('Boolean(window.__stDesktopCM6)', true);
            if (!loaded) await e.sender.executeJavaScript(code, true);
            return { ok: true };
        } catch (err) {
            logLine(`ERROR: prompt IDE load: ${err && err.message || err}`);
            return { error: String(err && err.message || err).slice(0, 200) };
        }
    }
    return { error: 'unknown operation' };
});
// SillyTavern+ Advanced Prompt Studio (plusstudio.js, Batch 17G): visual node layout persistence.
const STUDIO_OPS = new Set(['loadStudio', 'saveStudio', 'renameStudio', 'resetStudio']);
ipcMain.handle('plus:studio', async (e, op, args) => {
    if (!settings.plus) return { error: 'SillyTavern+ is off' };
    if (settings.plusParts && settings.plusParts.promptPro === false) return { error: 'Advanced Prompt Studio is off' };
    if (typeof op !== 'string' || !STUDIO_OPS.has(op)) return { error: 'unknown operation' };
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb) return { error: 'not a SillyTavern page' };
    const list = Array.isArray(args) ? args : [];
    try {
        return plusstudio[op](...list);
    } catch (err) {
        logLine(`ERROR: prompt studio: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
});
ipcMain.handle('plus:addons', async (e, op, arg) => {
    const inst = pageInstances.get(e.sender);
    if (!inst || inst.anyWeb || !e.sender || e.sender.isDestroyed()) return { ok: false, error: 'not a SillyTavern page' };
    const stWin = windowOf(e.sender);
    const kind = String(op || '');
    if (kind === 'list') {
        const cur = stWin ? side.isOpen(stWin) : null;
        return { ok: true, panels: side.available().map(p => ({ ...p, open: cur === p.id })) };
    }
    if (kind === 'toggle') {
        if (!stWin || stWin.isDestroyed()) return { ok: false, error: 'no window' };
        side.toggle(stWin, arg?.id ? String(arg.id) : '');
        return { ok: true };
    }
    if (kind === 'manage') {
        showLauncher('extensions:desktop');
        return { ok: true };
    }
    // (add-ons look a card up in the SillyTavern in use: a card of another one can have the same file name)
    if ((kind === 'charButtons' || kind === 'charClick') && !(['main', 'readonly'].includes(inst.kind) && inst.url === mainInstance().url)) return kind === 'charButtons' ? { ok: true, buttons: [] } : { ok: false, error: 'not the SillyTavern in use' };
    if (kind === 'charButtons') {
        return { ok: true, buttons: ext.characterButtons(String(arg?.avatar || '')) };
    }
    if (kind === 'charClick') {
        return await ext.clickCharacterButton(String(arg?.extId || ''), String(arg?.btnId || ''), String(arg?.avatar || ''), e.sender);
    }
    return { ok: false, error: 'unknown operation' };
});
ipcMain.handle('perf-set', async (_e, choice) => {
    settings.performance = perfmode.cleanChoice(choice);
    saveSettings(settings);
    await pagekit.update(settings);
    broadcast('settings', publicSettings());
    keptReadyBlocked = false;
    if (!keptReadyDesired()) {
        if (keptReadyWin || keptReadyServer) teardownKeptReady('Kept ready stopped: the performance mode no longer keeps SillyTavern ready.');
        else clearKeptReadyTimer();
    } else scheduleKeptReady();
    return perfInfo();
});
ipcMain.handle('app-relaunch', () => relaunchApp());

// ---------- setup, requirements, install location ----------
// Every folder the app runs gets a profile, so the list stays complete.
function useInstall(dir) {
    settings.sillytavernPath = dir;
    const p = prof.ensureFor(settings, dir);
    saveSettings(settings);
    logLine(`Using profile "${p.name}": SillyTavern ${instances.describe(dir).version} at ${dir}.`);
    pcCache = null; // the library size may differ on the new folder
    mainInstance(); // tab tips and the bar's info name the new profile
    applyThemeIcons();
    stWins.forEach(w => w.push());
    refreshInstalls();
    broadcast('refresh');
}

// The task body of every switch. A server already running from the new
// folder ("Open next to it") stops: the main server takes over that folder.
async function switchTo(dir) {
    await instances.stopAll(dir);
    useInstall(dir);
    ext.emit('profile-switched', { folder: dir });
    await checkOutsideChanges(dir);
    return true;
}

// Switch to a profile. A running server stops and starts again on the new
// folder, and open SillyTavern tabs reload.
async function useProfile(id, { ask = true } = {}) {
    const p = settings.profiles.find(x => x.id === id);
    if (!p) return false;
    if (prof.sameDir(p.path, stRoot())) return true;
    if (!setup.isStRoot(p.path)) { logLine(`ERROR: the profile "${p.name}" points to ${p.path}, where there is no SillyTavern anymore. Edit the profile.`); return false; }
    if (busyTask) { logLine(`Busy with "${busyTask}" — switch profiles when it has finished.`); return false; }
    if (ask && serverState.running && !serverState.attached && stWindowState().open
        && !(await confirm(t('Switch to "{name}"?', { name: p.name }), t('The server restarts with the SillyTavern in {path}, and open SillyTavern tabs reload. Text you haven\'t sent yet is lost.', { path: p.path }), t('Switch')))) return false;
    return runTask(t('Switching to profile "{name}"', { name: p.name }), () => switchTo(p.path));
}

async function pickFolder(title, defaultPath) {
    const r = await dialog.showOpenDialog(launcherWin, { title, defaultPath, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
}

// The cheap part: is there a SillyTavern to run? (asked on every refresh)
// ---------- where the app keeps its data (datadir.js) ----------
// A restart has to go through the portable exe: the unpacked copy this
// process runs from is deleted by its wrapper as soon as we exit. Switches
// (--safe-theme, …) come along; file paths ("Open with") would import again.
function relaunchApp() {
    const portable = process.env.PORTABLE_EXECUTABLE_FILE;
    const args = process.argv.slice(1).filter(a => a.startsWith('--') && a !== '--updated');
    // From source, the app folder can sit anywhere among the switches (`electron --inspect=9229 . …`).
    app.relaunch(portable ? { execPath: portable, args } : { args: app.isPackaged ? args : [app.getAppPath(), ...args] });
    isQuitting = true;
    app.quit();
}
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
function dataInfo() {
    const beside = DATA_DIR.beside;
    const kind = DATA_DIR.kind === 'flag' ? 'flag' : USER_DATA === beside ? 'beside' : 'appdata';
    const besideOnC = !!beside && folders.onSystemDrive(beside);
    let movedFrom = readJson(path.join(USER_DATA, datadir.MOVED_FROM))?.from || null;
    if (movedFrom && (!fs.existsSync(movedFrom) || movedFrom === USER_DATA)) movedFrom = null;
    return {
        dir: USER_DATA, kind, beside, besideOnC,
        onC: folders.onSystemDrive(USER_DATA),
        canMove: kind === 'appdata' && !!beside && !besideOnC,
        movedFrom, oldBytes: movedFrom ? datadir.folderBytes(movedFrom) : 0,
        moveFailed: kind === 'appdata' ? readJson(path.join(OLD_DATA, datadir.MOVE_FAILED))?.error || null : null,
    };
}
ipcMain.handle('data-dir', () => dataInfo());
ipcMain.handle('data-move', async () => {
    const d = dataInfo();
    if (!d.canMove) return { error: t('The data can\'t move beside the app here.') };
    if (busyTask) return { error: t('Busy with "{task}" — wait for it to finish.', { task: busyTask }) };
    let free = Infinity;
    try { const s = fs.statfsSync(path.parse(d.beside).root); free = s.bavail * s.bsize; } catch { /* unknown */ }
    if (datadir.folderBytes(USER_DATA) > free) return { error: t('Not enough free space on that drive.') };
    if (!await confirm(t('Move the app\'s data next to the app?'),
        t('It goes to {dir}. The app restarts and copies it there (caches are left out, so it is quick). SillyTavern stops for a moment. The old folder stays until you remove it.', { dir: d.beside }),
        t('Move and restart'))) return { cancelled: true };
    fs.writeFileSync(path.join(USER_DATA, datadir.MOVE_FILE), JSON.stringify({ to: d.beside, at: new Date().toISOString() }));
    logLine(`Moving the app's data to ${d.beside} at the next start.`);
    relaunchApp();
    return { ok: true };
});
ipcMain.handle('data-old-remove', async () => {
    const d = dataInfo();
    if (!d.movedFrom) return { error: t('Nothing to remove.') };
    if (!await confirm(t('Move the old app data to the Recycle Bin?'),
        t('{dir} ({size}). This app uses {now} now. Empty the Recycle Bin afterwards to free the space.', { dir: d.movedFrom, size: `${(d.oldBytes / 1024 ** 2).toFixed(0)} MB`, now: USER_DATA }),
        t('Move to Recycle Bin'))) return { cancelled: true };
    try { await shell.trashItem(path.resolve(d.movedFrom)); } catch (e) { return { error: e.message }; }
    fs.rmSync(path.join(USER_DATA, datadir.MOVED_FROM), { force: true });
    logLine(`Moved the old app data (${d.movedFrom}) to the Recycle Bin.`);
    return { ok: true };
});

ipcMain.handle('setup-ready', () => ({ ready: setup.isStRoot(stRoot()), current: stRoot(), elevated: folders.isElevated() }));
// Everything the welcome screen shows (scans the drives, starts node/git/winget).
ipcMain.handle('setup-state', async () => ({
    ready: setup.isStRoot(stRoot()),
    current: stRoot(),
    installs: setup.detectInstalls(exeBases()),
    profiles: prof.list(settings),
    requirements: await setup.checkRequirements(),
    runtime: { ...rt.info(), on: settings.ownRuntime },
}));
// Switching installs restarts the server (if running) on the new one.
ipcMain.handle('use-install', (_e, dir) => {
    if (!setup.isStRoot(dir)) return false;
    return runTask(t('Switching SillyTavern install'), () => switchTo(dir));
});
// Accept the SillyTavern folder itself or a folder that contains it.
ipcMain.handle('browse-install', async () => {
    const dir = await pickFolder('Select your SillyTavern folder', os.homedir());
    if (!dir) return { canceled: true };
    for (const cand of [dir, path.join(dir, 'SillyTavern')]) {
        if (setup.isStRoot(cand)) {
            await runTask(t('Switching SillyTavern install'), () => switchTo(cand));
            return { ok: true, path: cand };
        }
    }
    return { error: t('No SillyTavern found in {dir}. Pick the folder that contains server.js.', { dir }) };
});
ipcMain.handle('install-requirements', () => runTask(t('Installing Node.js and Git'), () => setup.installRequirements(), { needsStopped: false }));
// ---------- the app's own Node.js and Git ----------
// Download (or update) both and use them. Replacing a copy in use needs the
// servers stopped, so look first: nothing newer means nothing is stopped.
ipcMain.handle('runtime-install', async () => {
    const have = rt.info();
    broadcast('runtime-progress', 'Looking for the latest versions …');
    const want = await rt.latest();
    broadcast('runtime-progress', '');
    const which = ['node', 'git'].filter(w => !have[w] || !want[w] || have[w].version !== want[w]);
    const turnOn = () => {
        if (!(rt.info().node || rt.info().git)) return;
        const was = settings.ownRuntime && rt.info().active;
        settings.ownRuntime = true;
        saveSettings(settings);
        rt.apply(true);
        if (!was) logLine('This app now uses its own Node.js and Git. Your PC\'s own installs (if any) are not touched.');
    };
    if (!which.length) {
        logLine(`This app's Node.js ${have.node.version} and Git ${have.git.version} are the latest.`);
        turnOn();
        broadcast('refresh');
        return true;
    }
    const replacing = have.active && which.some(w => have[w]);
    return runTask(t('Getting Node.js and Git'), async () => {
        // Servers of other profiles ("Open next to it") run on the same node.exe.
        if (replacing) await instances.stopAll();
        const ok = await rt.install(which, text => broadcast('runtime-progress', text));
        broadcast('runtime-progress', '');
        turnOn();
        return ok;
    }, { needsStopped: replacing });
});
ipcMain.handle('runtime-use', (_e, on) => {
    settings.ownRuntime = !!on;
    saveSettings(settings);
    const active = rt.apply(settings.ownRuntime);
    logLine(active ? 'Using this app\'s own Node.js and Git from now on.' : 'Using the Node.js and Git installed on this PC from now on.');
    if (serverState.running && !serverState.attached) logLine('The running server keeps its current Node.js until it restarts.');
    broadcast('settings', publicSettings());
    return true;
});
ipcMain.handle('runtime-remove', async () => {
    if (!(await confirm(t('Remove this app\'s own Node.js and Git?'), t('The app goes back to the Node.js and Git installed on this PC. If they aren\'t installed, SillyTavern can\'t start until you install them or download the app\'s own copy again.'), t('Remove')))) return false;
    return runTask(t('Removing Node.js and Git'), async () => {
        if (rt.info().active) await instances.stopAll(); // other profiles' servers use it too
        rt.apply(false);
        settings.ownRuntime = false;
        saveSettings(settings);
        return rt.remove();
    }, { needsStopped: rt.info().active });
});

// ---------- importing cards, lorebooks and presets ----------
// Files from "Open with" (argv) and from drag & drop on the launcher.
function importArgs(argv) {
    return argv.slice(1).filter(a => !a.startsWith('-') && [...imp.EXTENSIONS, themepkg.EXTENSION].includes(path.extname(a).toLowerCase()) && fs.existsSync(a));
}
let pendingImport = [];
function offerImport(files) {
    if (launcherWin && !launcherWin.isDestroyed() && !launcherWin.webContents.isLoading()) launcherWin.webContents.send('import-files', files);
    else pendingImport.push(...files);
}
ipcMain.handle('import-pending', () => pendingImport.splice(0));
ipcMain.handle('import-classify', (_e, paths) => ({
    items: (Array.isArray(paths) ? paths : []).slice(0, 200).map(p => imp.classify(String(p))),
    profiles: prof.list(settings).filter(p => p.ok).map(p => ({ id: p.id, name: p.name, active: p.active, version: p.version })),
}));
// Waits for the main server to answer (it may just have been started).
async function serverUp(ms = 120000) {
    const t = Date.now();
    while (Date.now() - t < ms) {
        if (await checkPortOpen()) return true;
        if (!serverState.running) return false;
        await new Promise(r => setTimeout(r, 800));
    }
    return false;
}
ipcMain.handle('import-run', (_e, { paths, profileId } = {}) => {
    const target = prof.list(settings).find(p => p.id === profileId && p.ok);
    if (!target) return { error: t('That profile is not available.') };
    // Sorted again here: the launcher only says which files.
    const items = (Array.isArray(paths) ? paths : []).slice(0, 200).map(p => imp.classify(String(p))).filter(i => i.kind);
    if (!items.length) return { error: t('None of these files can be imported.') };
    let res = null;
    return runTask(t('Importing'), async () => {
        let base, srv = null, auth;
        if (target.active) {
            if (!serverState.running) { logLine('Starting the server to import …'); await startServer(); }
            if (!(await serverUp())) { res = { error: t('SillyTavern did not start (see the Console).') }; return false; }
            base = mainInstance().url;
            auth = serverLogin() || undefined;
        } else {
            // Another profile: its server just for the import, unless one already runs.
            srv = instances.find(target.path);
            if (!srv) {
                srv = instances.startServer(target.path, await instances.freePort(settings.port + 1, [settings.port]), `import into ${target.name}`);
                srv.temporary = true;
            }
            if (!(await srv.ready)) { res = { error: t('SillyTavern in "{name}" did not start (see the Console).', { name: target.name }) }; return false; }
            base = `http://${settings.host}:${srv.port}/`;
        }
        try {
            const results = await imp.importAll(base, target.path, items, { auth });
            results.forEach(r => logLine(r.ok ? `Imported ${r.file} as ${r.as} into "${target.name}".` : `Could not import ${r.file}: ${r.error}`));
            res = { results, profile: target.name, reloadable: target.active && stWins.size > 0 };
        } catch (e) {
            res = { error: e.message };
        } finally {
            if (srv?.temporary) await instances.stopServer(srv);
        }
        return true;
    }, { needsStopped: false }).then(() => res || { error: t('Busy with another task. Try again when it has finished.') });
});
// ---------- profiles ----------
const profilesChanged = () => { saveSettings(settings); broadcast('profiles'); };
// "older": how far behind the newest release a profile's version is (from the remembered version list).
ipcMain.handle('profiles', () => prof.list(settings).map(p => ({ ...p, older: p.ok ? dl.olderStatus(p.version) : null })));
ipcMain.handle('profile-use', (_e, id) => useProfile(id));
// Add (no id) or edit. Changing the folder of the profile in use switches to it.
ipcMain.handle('profile-save', async (_e, data) => {
    const before = settings.profiles.find(p => p.id === data?.id);
    const oldPath = before?.path;
    const wasActive = !!before && prof.sameDir(oldPath, stRoot());
    if (wasActive && busyTask && !prof.sameDir(oldPath, data?.path)) return { error: t('Busy with "{task}" — wait for it to finish.', { task: busyTask }) };
    const r = prof.save(settings, { id: data?.id, name: data?.name, path: String(data?.path || '') });
    if (r.error) return r;
    if (wasActive && !prof.sameDir(oldPath, r.profile.path)) {
        const ok = await runTask(t('Switching to profile "{name}"', { name: r.profile.name }), () => switchTo(r.profile.path));
        if (!ok) { r.profile.path = oldPath; profilesChanged(); return { error: t('The folder could not be changed now (see the Console).') }; }
    }
    profilesChanged();
    mainInstance();
    stWins.forEach(w => w.push());
    logLine(before ? `Saved profile "${r.profile.name}".` : `Added profile "${r.profile.name}" (${r.profile.path}).`);
    return { ok: true, profile: r.profile };
});
ipcMain.handle('profile-delete', async (_e, id) => {
    const p = settings.profiles.find(x => x.id === id);
    if (!p) return false;
    if (prof.sameDir(p.path, stRoot())) return { error: t('This profile is in use. Switch to another profile first.') };
    if (!(await confirm(t('Remove the profile "{name}"?', { name: p.name }), `${t('Only the profile is removed. The SillyTavern folder stays where it is:')}\n${p.path}`, t('Remove')))) return false;
    prof.remove(settings, id);
    profilesChanged();
    logLine(`Removed profile "${p.name}" (the folder ${p.path} was not touched).`);
    return true;
});
// A folder for a profile: the SillyTavern folder itself or one that contains it.
ipcMain.handle('profile-browse', async (_e, from) => {
    const dir = await pickFolder('Select a SillyTavern folder', from && fs.existsSync(from) ? from : os.homedir());
    if (!dir) return { canceled: true };
    const found = [dir, path.join(dir, 'SillyTavern')].find(setup.isStRoot);
    if (!found) return { error: t('No SillyTavern found in {dir}. Pick the folder that contains server.js.', { dir }) };
    return { path: found, name: prof.suggestName(settings, found), version: instances.describe(found).version };
});
ipcMain.handle('profiles-add-found', () => {
    const before = settings.profiles.length;
    for (const i of setup.detectInstalls(exeBases())) prof.ensureFor(settings, i.path);
    const added = settings.profiles.length - before;
    if (added) profilesChanged();
    logLine(added ? `Added ${added} profile${added === 1 ? '' : 's'} for SillyTavern installs found on this PC.` : 'Every SillyTavern found on this PC already has a profile.');
    return added;
});
ipcMain.handle('profile-open-folder', (_e, id) => {
    const p = settings.profiles.find(x => x.id === id);
    if (p && fs.existsSync(p.path)) shell.openPath(p.path);
});
// Run another profile next to the one in use, on its own port, as a tab.
ipcMain.handle('profile-open-alongside', (_e, id) => {
    const p = settings.profiles.find(x => x.id === id);
    if (!p || prof.sameDir(p.path, stRoot()) || !setup.isStRoot(p.path)) return false;
    openExtra(p.path, 'other', null);
    return true;
});

// ---------- SillyTavern on other computers ----------
const remotesChanged = () => { saveSettings(settings); broadcast('profiles'); syncTray(); };
ipcMain.handle('remotes', () => remote.list(settings));
ipcMain.handle('remote-save', (_e, data = {}) => {
    const before = remote.get(settings, data.id);
    const loginBefore = before && JSON.stringify([before.url, before.user, before.password]);
    const r = remote.save(settings, { id: data.id, name: data.name, url: data.url, user: data.user, password: data.password });
    if (r.error) return r;
    remotesChanged();
    // Chromium remembers a login per address: a changed one must be asked for again.
    if (before && loginBefore !== JSON.stringify([r.remote.url, r.remote.user, r.remote.password])) {
        session.fromPartition(`persist:remote-${r.remote.id}`).clearAuthCache().catch(() => { /* nothing cached */ });
        loginTries.delete(`remote-${r.remote.id}`);
    }
    // Tabs already open keep their page; the next one uses the new address.
    if (remoteInsts.has(r.remote.id)) remoteInstance(r.remote);
    logLine(before ? `Saved "${r.remote.name}".` : `Added "${r.remote.name}" (${new URL(r.remote.url).host}).`);
    return { ok: true, id: r.remote.id, insecure: remote.insecure(r.remote.url) };
});
ipcMain.handle('remote-delete', async (_e, id) => {
    const r = remote.get(settings, id);
    if (!r) return false;
    if (!(await confirm(t('Remove "{name}"?', { name: r.name }), `${t('Only this entry and its saved login are removed. Nothing changes on the other computer.')}\n${r.url}`, t('Remove')))) return false;
    remote.remove(settings, id);
    remoteInsts.delete(id);
    remotesChanged();
    // Its own browser session (cookies, stored logins) goes too.
    session.fromPartition(`persist:remote-${id}`).clearStorageData().catch(() => { /* gone already */ });
    logLine(`Removed "${r.name}".`);
    return true;
});
ipcMain.handle('remote-probe', (_e, url) => remote.probe(url));
ipcMain.handle('remote-check-url', (_e, url) => {
    const u = remote.normalizeUrl(url);
    return u.error ? u : { url: u.url, insecure: remote.insecure(u.url) };
});
ipcMain.handle('remote-open', (_e, id) => openRemote(id, null));

// ---------- downloading SillyTavern ----------
ipcMain.handle('st-versions', (_e, fresh) => dl.listVersions({ fresh: !!fresh }).catch(e => ({ error: e.message })));
ipcMain.handle('download-target', (_e, parent, folder) => dl.targetInfo(String(parent || ''), String(folder || '')));
// Where new installs go by default: next to the one in use, else the roomiest
// drive that isn't Windows' own (folders.js).
ipcMain.handle('download-defaults', () => ({
    parent: setup.isStRoot(stRoot()) && !folders.protectedFolder(path.dirname(stRoot())) ? path.dirname(stRoot()) : folders.bestDrive(),
}));
ipcMain.handle('pick-parent', (_e, from) => pickFolder('Where should the new SillyTavern go? (its folder is created inside)', from && fs.existsSync(from) ? from : folders.bestDrive()));
ipcMain.handle('st-download', async (_e, o = {}) => {
    if (busyTask) return { error: t('Busy with "{task}" — wait for it to finish.', { task: busyTask }) };
    const req = await setup.checkRequirements();
    if (!req.node.ok || !req.git.ok) return { error: t('Node.js and Git are needed first (Tools → Node.js and Git, or the welcome screen installs them).') };
    const name = String(o.name || '').trim();
    if (name && settings.profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) return { error: t('There is already a profile called "{name}".', { name }) };
    const target = dl.targetInfo(String(o.parent || ''), String(o.folder || ''));
    if (!target.ok) return { error: target.problem };
    const ref = String(o.ref || '');
    let res = null;
    const progress = p => { if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('st-download', p); };
    await runTask(t('Downloading SillyTavern {version}', { version: ref }), async () => {
        res = await dl.download({ ref, parent: o.parent, folder: o.folder }, progress);
        return !!res.path;
    }, { needsStopped: false });
    if (!res) return { error: t('The download could not start (see the Console).') };
    if (!res.path) return res;
    const dir = res.path;
    const r = prof.save(settings, { name: name || prof.suggestName(settings, dir), path: dir });
    const profile = r.profile || prof.ensureFor(settings, dir);
    profilesChanged();
    logLine(`Added profile "${profile.name}" for ${dir}.`);
    await hist.record('download', dir, null, await mx.getInfo(dir));
    broadcast('history');
    const used = o.useNow ? !!(await useProfile(profile.id, { ask: false })) : false;
    return { ok: true, path: dir, profile, used, depsFailed: !!res.depsFailed };
});
ipcMain.handle('st-download-cancel', () => dl.cancel());
// ---------- migrating data between SillyTavern folders ----------
// Folders the launcher may name: a profile's folder or one picked in a dialog.
const migFolders = new Set();
const migOk = dir => typeof dir === 'string' && setup.isStRoot(dir) && (settings.profiles.some(p => prof.sameDir(p.path, dir)) || [...migFolders].some(f => prof.sameDir(f, dir)));
const migUser = u => (/^[\w.-]{1,64}$/.test(String(u || '')) ? String(u) : 'default-user');
ipcMain.handle('mig-folders', () => prof.list(settings).filter(p => p.ok).map(p => ({ id: p.id, name: p.name, path: p.path, version: p.version, active: p.active, users: mig.users(p.path) })));
ipcMain.handle('mig-browse', async () => {
    const dir = await pickFolder('Select a SillyTavern folder to copy data from', os.homedir());
    if (!dir) return { canceled: true };
    const found = [dir, path.join(dir, 'SillyTavern')].find(setup.isStRoot);
    if (!found) return { error: t('No SillyTavern found in {dir}. Pick the folder that contains server.js.', { dir }) };
    migFolders.add(found);
    return { path: found, name: found, version: instances.describe(found).version, users: mig.users(found) };
});
ipcMain.handle('mig-scan', async (_e, o = {}) => {
    if (!migOk(o.src) || !migOk(o.dst)) return { error: t('Pick two SillyTavern folders.') };
    const srcUser = migUser(o.srcUser), dstUser = migUser(o.dstUser);
    if (prof.sameDir(o.src, o.dst) && srcUser === dstUser) return { error: t('The source and the target are the same. Pick another folder or another user.') };
    if (!fs.existsSync(path.join(o.src, 'data', srcUser))) return { error: t('There is no data for the user "{user}" in {dir} (it may never have been started).', { user: srcUser, dir: o.src }) };
    try {
        const r = await mig.scan({ src: o.src, srcUser, dst: o.dst, dstUser });
        return { ...r, srcVersion: instances.describe(o.src).version, dstVersion: instances.describe(o.dst).version };
    } catch (e) { return { error: t('Could not read the folders: {reason}', { reason: e.message }) }; }
});
ipcMain.handle('mig-preview', (_e, id, keys, policy) => mig.preview(String(id), Array.isArray(keys) ? keys.map(String) : [], String(policy)));
ipcMain.handle('mig-run', async (_e, o = {}) => {
    if (busyTask) return { error: t('Busy with "{task}" — wait for it to finish.', { task: busyTask }) };
    if (!migOk(o.dst)) return { error: t('Pick the target folder again.') };
    const keys = Array.isArray(o.keys) ? o.keys.map(String) : [];
    const policy = ['skip', 'newer', 'replace'].includes(o.policy) ? o.policy : 'skip';
    const toActive = prof.sameDir(o.dst, stRoot());
    let res = null;
    const progress = p => { if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('mig-progress', p); };
    // The target must not be running: its server would overwrite what's copied.
    await runTask(t('Migrating data'), async () => {
        await instances.stopAll(o.dst);
        if (o.backupFirst) {
            const b = await mx.createBackup(o.dst, 'auto-before-migration', keep());
            if (!b) { res = { error: t('The backup failed, so nothing was copied (see the Console).') }; return false; }
        }
        res = await mig.run(String(o.id), keys, policy, progress);
        return !res.error;
    }, { needsStopped: toActive });
    return res || { error: t('The migration could not start (see the Console).') };
});
ipcMain.handle('mig-cancel', () => mig.cancel());
ipcMain.handle('mig-journals', (_e, dir) => (migOk(dir) ? mig.journals(dir) : []));
ipcMain.handle('mig-undo', async (_e, dir, id) => {
    if (!migOk(dir)) return false;
    const j = mig.journals(dir).find(x => x.id === id);
    if (!j) return false;
    if (!(await confirm(t('Undo this migration?'), `${t('From {from}, {when}.', { from: j.from, when: new Date(j.at).toLocaleString(i18n.current().id) })}\n\n${t('Removes the {added} files it added and puts back the {replaced} files it replaced. Changes you made to those files since then are lost.', { added: j.added, replaced: j.replaced })}`, t('Undo')))) return false;
    return runTask(t('Undoing a migration'), async () => { await instances.stopAll(dir); return mig.undo(dir, String(id)); }, { needsStopped: prof.sameDir(dir, stRoot()) });
});

ipcMain.handle('open-st-release', (_e, v) => {
    if (/^\d+\.\d+\.\d+$/.test(String(v))) shell.openExternal(`https://github.com/SillyTavern/SillyTavern/releases/tag/${v}`);
});
ipcMain.handle('update-backend', async () => {
    if (!(await confirm(t('Update Node.js and Git?'), t('Installs the latest Node.js (LTS) and Git with winget, then reinstalls SillyTavern\'s dependencies to match. Windows may ask for permission. The server restarts afterwards.'), t('Update')))) return false;
    return runTask(t('Updating Node.js and Git'), () => setup.updateBackend(stRoot()));
});
ipcMain.handle('move-st', async () => {
    const from = stRoot();
    if (!setup.isStRoot(from)) return false;
    const parent = await pickFolder(`Move SillyTavern — choose the new parent folder (a "${path.basename(from)}" folder is created inside)`, path.dirname(from));
    if (!parent) return false;
    return runTask(t('Moving SillyTavern'), async () => {
        const r = await setup.moveInstall(from, parent);
        if (!r) return false;
        prof.moved(settings, from, r.to);
        hist.moved(from, r.to);
        try { deletedchats.moved(from, r.to); } catch (e) { logLine(`WARN: deleted chats after the move: ${e?.message || e}`); }
        useInstall(r.to);
        // Add-ons keep things per SillyTavern folder: they hear it now, or (one that
        // is turned off) find it in the list when they start.
        const move = { from, to: r.to, at: Date.now() };
        settings.stMoves = [...(settings.stMoves || []), move].slice(-20);
        saveSettings(settings);
        ext.emit('install-moved', move);
        if (r.copied && await confirm(t('Delete the old copy?'), `${t('SillyTavern now runs from:')}\n${r.to}\n\n${t('The old copy is still at:')}\n${from}`, t('Delete old copy'))) {
            setup.removeOldInstall(from);
        }
        return true;
    });
});

// ---------- themes ----------
// Safe start (Shift held, or --safe-theme): the default theme for this run,
// the saved choice stays as it is. Picking a theme ends it.
let safeTheme = false;
const activeThemeId = () => (safeTheme ? themes.BUILTIN[0].id : settings.theme);
function currentThemeIcon() {
    const theme = themes.get(activeThemeId());
    const resolved = themeicon.resolveThemeIconData(theme, {
        appDir: __dirname,
        stDir: stRoot(),
        packagesDir: themes.packagesDir(),
    });
    const img = themeicon.toNativeImage(nativeImage, resolved, path.join(__dirname, 'icon.ico'));
    return { resolved, img, dataUrl: resolved.dataUrl || '' };
}
function applyThemeIcons() {
    const { img, dataUrl } = currentThemeIcon();
    if (img) {
        if (launcherWin && !launcherWin.isDestroyed()) { try { launcherWin.setIcon(img); } catch { /* ignore */ } }
        if (tray && !tray.isDestroyed?.()) { try { tray.setImage(img); } catch { /* ignore */ } }
    }
    stWins.forEach(w => { if (!w.isDestroyed()) w.setIcon(img, dataUrl); });
}
function setTheme(id) {
    safeTheme = false;
    settings.theme = themes.get(id).id;
    saveSettings(settings);
    stWins.forEach(w => w.setColors(themes.get(settings.theme).colors));
    applyThemeIcons();
    stconsole.look();
    watchActiveTheme();
    return refreshThemeCss().then(() => broadcast('theme'));
}
// For theme authors: every save in the theme's folder shows at once.
let themeWatcher = null;
let themeWatchTimer = null;
function stopWatchingTheme() {
    clearTimeout(themeWatchTimer);
    themeWatcher?.close();
    themeWatcher = null;
}
function watchActiveTheme() {
    stopWatchingTheme();
    const id = activeThemeId();
    if (!settings.themeWatch || !id.startsWith(themepkg.PREFIX)) return;
    try {
        themeWatcher = fs.watch(themepkg.folderOf(id), { recursive: true }, () => {
            clearTimeout(themeWatchTimer);
            themeWatchTimer = setTimeout(() => { applyThemeIcons(); refreshThemeCss().then(() => broadcast('theme')); }, 250);
        });
        // The folder itself going away, when the theme is deleted or saved over.
        themeWatcher.on('error', stopWatchingTheme);
    } catch (e) { logLine(`Can't watch the theme's folder: ${e.message}`); }
}
// The active theme's checked CSS. A theme whose CSS no longer passes keeps its
// colors and loses the CSS.
const themeCss = { launcher: '', bar: '', errors: [] };
let cssRound = 0;
async function refreshThemeCss() {
    const round = ++cssRound;
    const id = activeThemeId();
    const [launcher, bar] = await Promise.all([themepkg.css(id, 'theme.css'), themepkg.css(id, 'bar.css')]);
    if (round !== cssRound) return;
    for (const e of [...launcher.errors, ...bar.errors]) logLine(`Theme CSS left out: ${e}`);
    themeCss.launcher = launcher.css;
    themeCss.bar = bar.css;
    themeCss.errors = [...launcher.errors, ...bar.errors];
    stWins.forEach(w => w.push());
}
const sceneAllowed = theme => !!theme.hasScene && settings.themeScenes.includes(themepkg.sceneKey(theme.id));
function allowScene(id, on) {
    const key = themepkg.sceneKey(id);
    settings.themeScenes = [...settings.themeScenes.filter(k => !k.startsWith(`${id}:`)), ...(on ? [key] : [])].slice(-50);
    saveSettings(settings);
}
function activeOptions() {
    const theme = themes.get(activeThemeId());
    const stored = settings.themeOptions[theme.id];
    return { theme, values: themepkg.cleanOptions(theme.options, stored), state: themepkg.optionState(theme.options, stored) };
}
// A theme with CSS could leave the app hard to use, and a broken page can't show
// its own way back: a native box, and doing nothing goes back.
const KEEP_SECONDS = 15;
let keepPrompt = null;
let keepBefore = null;
async function tryTheme(id) {
    const theme = themes.get(id);
    if (theme.hasScene && !settings.themeScenesAsked.includes(themepkg.sceneKey(id))) {
        settings.themeScenesAsked = [...settings.themeScenesAsked, themepkg.sceneKey(id)].slice(-50);
        allowScene(id, await confirm(t('Run this theme\'s live scene?'), t('It\'s a small program that draws behind the app. It runs sealed off: it can\'t reach your files, your chats, the app or the internet, but it can use your processor and battery. You can change this in Theme options.'), t('Run it')));
    }
    const key = theme.hasCss ? themepkg.fingerprint(id) : null;
    if (!key || settings.themesKept.includes(key)) {
        keepPrompt?.abort();
        keepPrompt = null;
        keepBefore = null;
        return setTheme(id);
    }
    if (!keepPrompt) keepBefore = activeThemeId();
    keepPrompt?.abort();
    const before = keepBefore || activeThemeId();
    await setTheme(id);
    const prompt = keepPrompt = new AbortController();
    const timer = setTimeout(() => prompt.abort(), KEEP_SECONDS * 1000);
    const { response } = await dialog.showMessageBox({
        type: 'question', buttons: [t('Keep this theme'), t('Go back')], defaultId: 1, cancelId: 1, signal: prompt.signal,
        message: t('Keep this theme?'),
        detail: t('The app goes back to your last theme in {n} seconds if you do nothing.', { n: KEEP_SECONDS }),
    }).catch(() => ({ response: 1 }));
    clearTimeout(timer);
    if (keepPrompt === prompt) { keepPrompt = null; keepBefore = null; }
    if (response === 0 && !prompt.signal.aborted) {
        settings.themesKept = [...settings.themesKept.filter(k => !k.startsWith(`${id}:`)), key].slice(-50);
        saveSettings(settings);
    } else if (settings.theme === id) {
        logLine(`Went back from the theme "${theme.name}".`);
        await setTheme(before);
    }
}
async function installTheme(file) {
    const info = await themepkg.inspect(file);
    const lines = [
        [info.author && t('By {name}', { name: info.author }), info.version].filter(Boolean).join(' · '),
        info.description,
        info.hasCss ? t('This theme changes how the app looks with its own CSS. It can\'t reach your files or the internet, but it can change what you see: install themes from people you trust.') : '',
        info.hasScene ? t('It has a live scene: a small program that draws behind the app. You can allow it next.') : '',
        info.replaces ? t('This replaces the version you have installed.') : '',
    ].filter(Boolean);
    if (!(await confirm(t('Install the theme "{name}"?', { name: info.name }), lines.join('\n\n'), t('Install')))) return { canceled: true };
    const id = await themepkg.install(file, { replace: info.replaces });
    logLine(`Installed the theme "${info.name}".`);
    broadcast('theme');
    await tryTheme(id);
    return { ok: true, id };
}
// The app's font and size: the launcher applies them itself, the top bars get the font.
ipcMain.handle('ui-fonts', () => ({ fonts: themes.UI_FONTS.map(([id, label]) => ({ id, label: t(label) })), zooms: themes.ZOOMS }));
ipcMain.handle('set-ui-font', (_e, { font, zoom } = {}) => {
    if (typeof font === 'string' && font.length <= 80) settings.uiFont = font;
    if (themes.ZOOMS.includes(zoom)) settings.uiZoom = zoom;
    saveSettings(settings);
    fitLauncherToZoom();
    stWins.forEach(w => w.push());
    broadcast('settings', publicSettings());
    return publicSettings();
});
ipcMain.handle('list-themes', () => {
    const { theme, values, state } = activeOptions();
    return { active: theme.id, safe: safeTheme, themes: themes.list(), optionValues: values, optionState: state, cssErrors: themeCss.errors, sceneAllowed: sceneAllowed(theme) };
});
// Theme Studio and the tools for theme authors
ipcMain.handle('studio-open', (_e, id) => studio.open(themes.get(id)?.id === id ? id : null));
ipcMain.handle('studio-close', () => studio.close());
ipcMain.handle('studio-preview', async (_e, theme) => {
    try { return await studio.preview(theme); } catch (e) { return { error: e.message }; }
});
ipcMain.handle('studio-pick', async (_e, kind) => {
    const filters = { picture: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'apng', 'svg', 'webm', 'mp4'], font: ['woff2', 'woff', 'ttf', 'otf'] };
    const r = await dialog.showOpenDialog(launcherWin, { title: t('Choose a file for the theme'), filters: [{ name: t('Theme files'), extensions: filters[kind] || filters.picture }], properties: ['openFile'] });
    if (r.canceled) return { canceled: true };
    try { return studio.addFile(r.filePaths[0]); } catch (e) { return { error: e.message }; }
});
ipcMain.handle('studio-save', async (_e, theme, id) => {
    try {
        stopWatchingTheme();
        const saved = await studio.save(theme, id);
        if (id?.startsWith('custom:')) themes.remove(id);
        // Made here, by this user: no need to ask if they want to keep it.
        settings.themesKept = [...settings.themesKept.filter(k => !k.startsWith(`${saved}:`)), themepkg.fingerprint(saved)].slice(-50);
        await setTheme(saved);
        return { ok: true, id: saved };
    } catch (e) { return { error: e.message }; }
});
ipcMain.handle('theme-scene-allow', (_e, on) => {
    const theme = themes.get(activeThemeId());
    if (theme.hasScene) allowScene(theme.id, !!on);
    broadcast('theme');
});
ipcMain.handle('theme-folder', (_e, id) => { if (themes.get(id).package) shell.openPath(themepkg.folderOf(id)); });
ipcMain.handle('theme-check', (_e, id) => checkTheme(themes.get(id)));
ipcMain.handle('theme-contract', () => ({ tokens: themes.TOKENS, parts: themes.PARTS, classes: themes.CLASSES, states: themes.STATES }));
ipcMain.handle('theme-copy', (_e, text) => clipboard.writeText(String(text).slice(0, 500)));
ipcMain.handle('theme-watch', (_e, on) => {
    settings.themeWatch = !!on;
    saveSettings(settings);
    watchActiveTheme();
});
ipcMain.handle('theme-examples', () => {
    const ids = themepkg.addExamples(path.join(__dirname, 'examples', 'themes'));
    // They come with the app: no need to ask if the user wants to keep them.
    settings.themesKept = [...settings.themesKept, ...ids.map(id => themepkg.fingerprint(id))].slice(-50);
    saveSettings(settings);
    broadcast('theme');
    return ids;
});
ipcMain.handle('theme-starter', async () => {
    const id = themepkg.addStarter(path.join(__dirname, 'examples', 'starter-theme'));
    settings.themesKept = [...settings.themesKept, themepkg.fingerprint(id)].slice(-50);
    await setTheme(id);
    shell.openPath(themepkg.folderOf(id));
    return { id };
});
// values = null: back to the theme's defaults.
ipcMain.handle('theme-options-set', (_e, values, id) => {
    const theme = themes.get(id);
    if (theme.id === id && theme.options?.length) {
        const { [id]: _old, ...others } = settings.themeOptions;
        settings.themeOptions = values ? { ...others, [id]: themepkg.cleanOptions(theme.options, values) } : others;
        saveSettings(settings);
        stWins.forEach(w => w.push());
    }
    const { values: now, state } = activeOptions();
    return { values: now, state };
});
ipcMain.handle('set-theme', (_e, id) => tryTheme(id));
ipcMain.handle('theme-css', () => themeCss.launcher);
ipcMain.handle('theme-install', async (_e, file) => {
    try { return await installTheme(file); } catch (e) { logLine(`Theme not installed: ${e.message}`); return { error: e.message }; }
});
ipcMain.handle('delete-theme', async (_e, id) => {
    const theme = themes.get(id);
    if (theme.builtin || !(await confirm(t('Delete the theme "{name}"?', { name: theme.name }), t('This removes it from this app. Export it first if you want to keep a copy.'), t('Delete')))) return false;
    stopWatchingTheme();
    themes.remove(id);
    watchActiveTheme();
    const { [id]: _gone, ...otherOptions } = settings.themeOptions;
    settings.themeOptions = otherOptions;
    if (settings.theme === id) setTheme('sillytavern');
    else broadcast('theme');
    return true;
});
ipcMain.handle('import-theme', async () => {
    const r = await dialog.showOpenDialog(launcherWin, { title: t('Import a theme'), filters: [{ name: 'SillyTavern Desktop theme', extensions: ['sttheme', 'json'] }], properties: ['openFile'] });
    if (r.canceled) return { canceled: true };
    try {
        const file = r.filePaths[0];
        if (path.extname(file).toLowerCase() === themepkg.EXTENSION) return await installTheme(file);
        if (fs.statSync(file).size > 1024 * 1024) throw new Error(t('That file is too large to be a theme.'));
        let raw;
        try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error(t('That file is not valid theme JSON.')); }
        const id = themes.save(raw);
        setTheme(id);
        logLine(`Imported theme "${themes.get(id).name}".`);
        return { ok: true, id };
    } catch (e) { return { error: e.message }; }
});
ipcMain.handle('export-theme', async (_e, id) => {
    const theme = themes.get(id);
    if (theme.package) {
        const p = await dialog.showSaveDialog(launcherWin, { title: t('Export theme'), defaultPath: `${theme.name.replace(/[^\w -]/g, '')}${themepkg.EXTENSION}`, filters: [{ name: 'Theme', extensions: ['sttheme'] }] });
        if (p.canceled) return false;
        await themepkg.exportTo(id, p.filePath);
        logLine(`Exported theme "${theme.name}" to ${p.filePath}.`);
        return true;
    }
    const r = await dialog.showSaveDialog(launcherWin, { title: t('Export theme'), defaultPath: `${theme.name.replace(/[^\w -]/g, '')}.json`, filters: [{ name: 'Theme', extensions: ['json'] }] });
    if (r.canceled) return false;
    fs.writeFileSync(r.filePath, themes.exportJson(id));
    logLine(`Exported theme "${theme.name}" to ${r.filePath}.`);
    return true;
});
// SillyTavern's own icon, read from the user's install (not bundled).
ipcMain.handle('st-logo', () => {
    for (const rel of ['public/img/apple-icon-144x144.png', 'public/img/logo.png']) {
        try { return `data:image/png;base64,${fs.readFileSync(path.join(stRoot(), rel)).toString('base64')}`; } catch { /* try next */ }
    }
    return null;
});
let builtinLogosCache = null;
ipcMain.handle('builtin-logos', () => {
    if (!builtinLogosCache) {
        builtinLogosCache = {
            fox: themeicon.resolveThemeIconData({ id: 'fox', logo: 'fox' }, { appDir: __dirname }).dataUrl || '',
            stFallback: themeicon.resolveThemeIconData({ id: 'sillytavern', logo: 'st' }, { appDir: __dirname, stDir: '' }).dataUrl || '',
        };
    }
    return builtinLogosCache;
});

// Called once on launch: keep a valid saved folder, adopt a single install
// found on this PC, otherwise leave it to the welcome screen.
function ensureInstall() {
    if (setup.isStRoot(stRoot())) return true;
    if (stRoot()) logLine(`SillyTavern is no longer at ${stRoot()}.`);
    const found = setup.detectInstalls(exeBases());
    if (found.length === 1) {
        logLine(`Found SillyTavern ${found[0].version} at ${found[0].path}.`);
        useInstall(found[0].path);
        return true;
    }
    logLine(found.length ? `Found ${found.length} SillyTavern installs — choose one to use.` : 'No SillyTavern install found yet.');
    return false;
}

// ---------- app lifecycle ----------
// Everything below lives INSIDE the lock: when a second instance starts,
// gotLock is false and this process must do nothing but quit. Previously
// startup raced the quit and spawned a server into a dying app.
if (gotLock) {
    app.whenReady().then(() => {
        // Plain Chrome UA: Electron/app tokens make Cloudflare-gated sites
        // (used by community extensions) challenge harder or refuse outright.
        app.userAgentFallback = app.userAgentFallback
            .replace(/ Electron\/\S+/, '')
            .replace(/ sillytavern-?desktop\/\S+/i, '');
        userscriptsDir = setupUserscripts({ userData: USER_DATA, logLine }).scriptsDir;
        mx.initMaintenance({ logLine });
        // Before anything starts node or git.
        rt.initRuntime({ logLine, userData: USER_DATA });
        tunnel.initTunnel({ userData: USER_DATA, logLine, changed: s => broadcast('tunnel', tunnelView(s)) });
        ai.initAiApps({
            userData: USER_DATA, settings: () => settings, save: () => saveSettings(settings), stRoot,
            changed: (_id, v) => { broadcast('ai-app', v); if (v.group === 'text') ext.emit('ai-apps-changed'); }, logged: (id, line) => broadcast('ai-log', { id, line }),
            modelProgress: p => broadcast('model-progress', p),
        });
        if (settings.ownRuntime && !rt.apply(true)) logLine('WARNING: "use this app\'s own Node.js and Git" is on, but they are missing. Download them again under Tools → Node.js and Git.');
        setup.initSetup({ logLine, onPathRefresh: () => rt.reapply() });
        dl.initDownloader({ logLine, userData: USER_DATA });
        hist.initHistory(USER_DATA);
        mig.initMigrate({ logLine });
        sx.initStExtensions({ logLine, userData: USER_DATA });
        instances.initInstances({ logLine, host: settings.host });
        bench = createBench({
            userData: USER_DATA, stRoot, freePort: instances.freePort, startServer: instances.startServer, stopServer: instances.stopServer, startAi: startBenchAi,
            log: logLine, BrowserWindow, session, title: t('Test SillyTavern'), quitting: () => isQuitting, changed: () => ext.emit('bench-changed'),
        });
        web = createWeb({ BrowserWindow, session, log: logLine, local: process.env.ST_DESKTOP_WEB_URL || '' }); // (the address: tests only)
        ext.initExtensions({
            userData: USER_DATA,
            bench, web, talking: () => ai.talking(), language: () => i18n.current().id, sandbox: createSandbox({ BrowserWindow, session, ipcMain, preload: path.join(__dirname, 'sandbox-preload.cjs'), log: logLine }),
            // (an add-on's file or folder, where the user wants it)
            saveFile: async ({ name, text }) => {
                const r = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow() || launcherWin || undefined, { defaultPath: path.join(app.getPath('documents'), path.basename(name)) });
                if (r.canceled || !r.filePath) return null; await fs.promises.writeFile(r.filePath, text); return r.filePath;
            },
            saveFolder: async ({ name, files }) => {
                const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || launcherWin || undefined, { title: t('Choose where the folder goes'), defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
                if (r.canceled || !r.filePaths[0]) return null;
                const base = path.join(r.filePaths[0], path.basename(name)); let dir = base; for (let i = 2; fs.existsSync(dir); i++) dir = `${base} ${i}`;
                for (const [f, text] of Object.entries(files)) { const to = path.resolve(dir, f); if (!to.startsWith(path.resolve(dir) + path.sep)) throw new Error('A name that can\'t be used.'); await fs.promises.mkdir(path.dirname(to), { recursive: true }); await fs.promises.writeFile(to, String(text)); }
                return dir;
            },
            appVersion: app.getVersion(),
            logLine,
            isEnabled: id => !!settings.desktopExtensions[id],
            appInfo: () => ({ plus: !!settings.plus, parts: { ...settings.plusParts } }),
            guide: () => pagekit.guideEntries(),
            relaunch: () => relaunchApp(), // a portable restarts through its own exe
            changed: () => {
                pagekit.setCharAddons(ext.hasCharacterButtons());
                side.refresh(stWins); // add-ons on/off: side panel buttons
                stWins.forEach(w => { if (!w.isDestroyed()) w.push(); });
                notifyAddonsChanged();
            },
            webview: {
                create: (extId, opts) => media.createMediaView(extId, opts),
                destroyForExtension: extId => media.destroyForExtension(extId),
            },
            chromeExtensions: {
                list: () => crx.list(),
                openStore: () => { openChromeStore(); return true; },
            },
            sidepanelSend: (id, message) => side.send(id, message),
            launcherPageSend: (id, message) => toLauncher('ext-page-message', id, JSON.parse(JSON.stringify(message ?? null))),
            sidepanelOpen: id => {
                const w = [...stWins].filter(x => !x.isDestroyed() && !x.hidden).sort((a, b) => b.win.isFocused() - a.win.isFocused())[0];
                if (!w || !ext.sidepanels().some(p => p.id === id)) return false;
                if (side.isOpen(w) !== id) side.toggle(w, id);
                return true;
            },
            sillytavern: {
                folder: () => stRoot(),
                url: () => mainInstance().url,
                info: () => ({ ...instances.describe(stRoot()), port: settings.port, running: serverState.running }),
                moves: () => settings.stMoves || [],
                // Only paths on the main server: an extension can't point a tab elsewhere.
                openTab: p => openInstance({ ...mainInstance(), url: new URL(p.replace(/^\/*/, '/'), mainInstance().url).href }),
                request: async (method, p, body) => {
                    // A server that is still starting is waited for (up to a minute).
                    if (!serverState.running || !(await serverUp(60000))) throw new Error(t('SillyTavern isn\'t running. Start it first.'));
                    return addonSt.request(method, p, body);
                },
                page: (name, args, opts) => {
                    const wc = mainStPage();
                    if (!wc) throw new Error(t('Open SillyTavern first.'));
                    return stpage.run(wc, name, args, opts);
                },
                // Its page anew, though it hangs (a script that never ends keeps an ordinary reload waiting)
                restartPage: () => { const wc = mainStPage(); if (!wc) throw new Error(t('Open SillyTavern first.')); wc.forcefullyCrashRenderer(); wc.reload(); return true; },
            },
        });
        addons.initAddons({ logLine, userData: USER_DATA, extensionsDir: ext.extensionsDir() });
        side.initSidePanels({
            panels: () => ext.sidepanels(),
            width: () => settings.sidePanelWidth,
            saveWidth: n => { settings.sidePanelWidth = n; saveSettings(settings); },
            openExternal: openExternalSafe,
            log: logLine,
            tabInfo: stWin => panelTabInfo(stWin),
            invoke: (id, channel, args) => ext.panelInvoke(id, channel, args),
            opened: id => ext.panelOpened(id),
            openAddons: () => showLauncher('extensions:desktop'),
            panelChanged: () => notifyAddonsChanged(),
            capture: (stWin, from, panelId) => capture.start({ win: stWin.win, stWin, from: from || 'sidepanel', panelId: panelId || '' }),
        });
        media.initMediaViews({
            getWindows: () => [...stWins],
            attachChrome: (ses, partition) => crx.attachSession(ses, partition),
            registerChromeTab: (wc, win) => crx.tabAdded(wc, win),
            openExternal: openExternalSafe,
            log: logLine,
        });
        stconsole.init({
            lines: () => { flushLog(); return serverState.logs.filter(l => l.at > clearedAt); }, // (what waits is in it, and must not come a second time)
            clear: () => { clearedAt = Date.now(); },
            look: () => {
                const c = themes.get(activeThemeId()).colors, theme = Object.fromEntries(Object.entries(c).map(([k, v]) => [k.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`), v]));
                return { theme, font: settings.consoleFont, size: settings.consoleFontSize || 18, uiFont: themes.uiFontCss(settings.uiFont), colours: settings.consoleColors };
            },
            height: () => settings.stConsoleHeight, saveHeight: n => { settings.stConsoleHeight = n; saveSettings(settings); },
            copy: text => clipboard.writeText(text), launcher: page => showLauncher(page),
            changed: w => { consoleError = false; stWins.forEach(x => { if (!x.isDestroyed()) x.push(); }); if (!w.isDestroyed()) w.push(); },
        });
        // Before any SillyTavern window: tabs register with it as they open.
        initChrome();
        themes.initThemes(USER_DATA);
        initThemeRoute(themes.packagesDir());
        initAddonPages({ page: id => ext.launcherPages().find(p => p.id.toLowerCase() === id), appDir: __dirname });
        guardFileRequests(session.defaultSession, __dirname, url => logLine(`Blocked a page from loading ${url}`));
        attachNoZip(session.defaultSession, nozipCheck);
        // Performance info (cores, memory, graphics card) in the background:
        // the menu and the first server start then don't wait for it.
        pcFacts().catch(() => {});
        // Electron says yes to every permission unless told otherwise. A scene gets none,
        // like notifications it could fake a message with. Everything else stays as it was.
        const inScene = (wc, details) => details?.isMainFrame === false && wc === launcherWin?.webContents;
        session.defaultSession.setPermissionRequestHandler((wc, _permission, done, details) => done(!inScene(wc, details)));
        session.defaultSession.setPermissionCheckHandler((wc, _permission, _origin, details) => !inScene(wc, details));
        safeTheme = process.argv.includes('--safe-theme') || shiftDown();
        if (safeTheme) logLine('Safe start: using the default theme for this run.');
        studio.close();
        themepkg.cleanLeftovers();
        watchActiveTheme();
        refreshThemeCss().then(() => { if (themeCss.launcher) broadcast('theme'); });
        appUpdate.initAppUpdate({ userData: USER_DATA, logLine, preview: () => settings.appPreview, send: s => { if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('app-update', s); } });
        bs.initBackupSchedule({
            logLine, userData: USER_DATA, getSettings: () => settings, targets: scheduleTargets,
            runTask: (label, fn) => runTask(label, fn, { needsStopped: false }),
            changed: () => broadcast('backup-schedule'),
        });
        // Files the app was opened with ("Open with SillyTavern Desktop"); the launcher asks for them once loaded.
        pendingImport.push(...importArgs(process.argv));
        createLauncherWindow();
        syncTray();
        ext.activateEnabled();
        bs.start();
        // A few seconds in, so it doesn't compete with startup.
        if (settings.checkAppUpdates) setTimeout(() => appUpdate.startChecking(), 4000);
        // SillyTavern's release list (kept an hour): marks profiles that are behind
        // or miss security fixes, and gives "What's new" its release notes.
        if (settings.checkUpdatesOnLaunch) setTimeout(() => dl.listVersions().then(() => broadcast('profiles'), () => { /* offline */ }), 6000);
        if (!ensureInstall()) return; // the welcome screen takes it from here
        refreshInstalls();
        checkOutsideChanges();
        if (settings.updateOnLaunch) {
            // Update first, then start: never under a running server.
            launchUpdate().then(() => { if (settings.autoStart) startAndOpen(); else scheduleKeptReady(); });
            return;
        }
        if (settings.checkUpdatesOnLaunch) {
            mx.checkForUpdates(stRoot()).then(info => {
                if (info.behind > 0) logLine(`A SillyTavern update is available (${info.behind} new commit${info.behind === 1 ? '' : 's'} on ${info.branch}).`);
                broadcast('refresh');
            });
        }
        if (settings.autoStart) startAndOpen();
        scheduleKeptReady();
    });

    // "Update on launch". A failed update leaves the old version, which still starts.
    async function launchUpdate() {
        const info = await mx.checkForUpdates(stRoot());
        broadcast('refresh');
        if (!info.isGit || !(info.behind > 0)) return;
        if (await checkPortOpen()) {
            logLine('A SillyTavern update is available, but a server is already running on this port, so it was not updated now.');
            return;
        }
        logLine(`Updating SillyTavern before starting (${info.behind} new commit${info.behind === 1 ? '' : 's'} on ${info.branch}) ...`);
        await runTask('Updating SillyTavern', () => tracked('update', () => mx.update(stRoot(), { backupFirst: settings.backupBeforeUpdate, keep: keep() })));
    }

    // Add-ons' 'quit' handlers run once, before any server stops (2 s for all).
    let addonsQuit = false;
    const quitAddons = async () => {
        if (addonsQuit) return;
        addonsQuit = true;
        await ext.emitAndWait('quit', 2000);
    };
    function confirmQuitDialog(parent) {
        const opts = {
            type: 'question',
            buttons: [t('Quit'), t('Cancel')],
            defaultId: 0,
            cancelId: 1,
            message: t('The SillyTavern server is still running.'),
            detail: t('Quitting stops the server. Unsaved chats in other tabs will be lost.'),
        };
        return parent && !parent.isDestroyed() ? dialog.showMessageBoxSync(parent, opts) : dialog.showMessageBoxSync(opts);
    }

    app.on('window-all-closed', () => {
        // User already closed every window — treat that as intent to quit;
        // don't hit them with the confirmation dialog a second time.
        isQuitting = true;
        clearKeptReadyTimer();
        stopKeptReadyWatch();
        quitAddons().finally(() => {
            stopServer();
            instances.stopAll();
            app.quit();
        });
    });
    // No server outlives the app, however it quits (also Windows shutting
    // down, or quitting without the confirmation).
    app.on('will-quit', e => {
        // Quit from elsewhere (tray, --quit, the app updating): add-ons first.
        if (!addonsQuit && ext.hasListeners('quit')) {
            e.preventDefault();
            // Electron drops an app.quit() called while this event is still
            // being handled: let it finish first, also when add-ons' handlers
            // resolve at once (the co-pilot's does when nothing is being written).
            quitAddons().finally(() => setTimeout(() => app.quit(), 0));
            return;
        }
        addonsQuit = true;
        media.destroyAll();
        tunnel.stop({ wait: true });
        stopCompanions({ wait: true });
        ai.stopAll({ wait: true });
        if (serverState.child) stopServer();
        instances.stopAll();
        flushLog({ sync: true });
    });

    app.on('before-quit', (e) => {
        if (isQuitting) return;
        if (serverState.running && settings.confirmBeforeQuit) {
            e.preventDefault();
            const choice = confirmQuitDialog();
            if (choice === 0) {
                isQuitting = true;
                quitAddons().finally(() => {
                    stopServer();
                    setTimeout(() => app.quit(), 800);
                });
            }
            return;
        }
        isQuitting = true;
    });
}
