// Batch 42: renaming a card with an absurd name, also when SillyTavern's own renaming fails halfway; a server that ends by itself;
// the log without the texts of the chats; sections in the graph whose prompts are gone.
//   node tests/app/faults42.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up content.
import fs from 'fs';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
import { launch, check, finish, sleep, CLONE, RUNS, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone, addPeople } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const J = JSON.stringify, at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const USER = path.join(CLONE, 'data', 'default-user'), CHARS = path.join(USER, 'characters'), CHATS = path.join(USER, 'chats'), PORT = 8123;
skipWelcome(CLONE); const keep = keepClone(CLONE), before = new Set([...fs.readdirSync(CHARS), ...fs.readdirSync(CHATS)]); let a, P; const locks = [];
const C = 'SillyTavern.getContext()', K = 'window.__stDesktopPageKit', TOASTS = `[...document.querySelectorAll('.toast-message')].map(t => t.textContent).join(' | ')`;
const until = async (e, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await P.ev(e).catch(() => 0)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more });
// Another program has the file open: share 'None' (can't be read) or 'Read' (can't be moved)
const lock = (file, share) => new Promise(resolve => { const p = spawn('powershell', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${file}', 'Open', 'Read', '${share}'); 'held'; Start-Sleep 120`], { windowsHide: true }); locks.push(p); p.stdout.on('data', () => resolve(p)); });
const free = async p => { p.kill(); await new Promise(r => (p.exitCode !== null || p.signalCode ? r() : p.on('exit', r))); await sleep(200); };
const names = () => fs.readdirSync(CHARS).filter(f => /\.png$/.test(f) && !before.has(f)).sort();
const cardName = avatar => P.ev(`await (async () => (await (await fetch('/api/characters/get', { method: 'POST', headers: ${C}.getRequestHeaders(), body: ${J(J({ avatar_url: avatar }))} })).json()).data.name)()`);

try {
    a = await launch({ name: 'faults42', settings: { ...TEST_SETTINGS, plus: true } }); await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page(`localhost:${PORT}/`, 240);
    const ready = () => until(`!!${K}?.parts?.prompteditor && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000);
    await ready(); await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }); await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    const say = ['Hello.', 'Hi.', 'It rains.', 'It does.'], ABSURD = '🔥💋 F42 Mira [NSFW] ~ your cold roommate 💋🔥';
    const made = await addPeople(P, CLONE, [{ name: ABSURD, avatar: 'hsl(200 45% 40%)', chats: [{ file: 'one', ago: 5, say }, { file: 'two', ago: 9, say }] }, { name: 'F42 Held', avatar: 'hsl(20 45% 40%)', chats: [{ file: 'one', ago: 5, say }, { file: 'two', ago: 9, say }] }]);
    await P.ev(`await ${C}.getCharacters(); 'ok'`);
    const open = async avatar => { await P.ev(`await ${C}.selectCharacterById(${C}.characters.findIndex(c => c.avatar === ${J(avatar)})); 'ok'`); await until(`${C}.characters[${C}.characterId]?.avatar === ${J(avatar)} && document.querySelectorAll('#chat .mes').length > 1`); await sleep(400); };
    const DLG = `[...document.querySelectorAll('dialog[open]')].at(-1)`, HINT = `${DLG}?.querySelector('[data-stdesk-part="rename"]')?.shadowRoot`;
    const ask = async () => { await P.ev(`(s => { s.value = [...s.options].find(o => o.id === 'renameCharButton').value; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#char-management-dropdown')); 1`); await until(`${DLG}?.querySelector('.popup-input')?.getClientRects().length`); await sleep(500); };
    const type = t => P.ev(`(i => { i.value = ${J(t)}; i.dispatchEvent(new Event('input', { bubbles: true })); })(${DLG}.querySelector('.popup-input')); 1`), ok = () => P.ev(`${DLG}.querySelector('.popup-button-ok').click(); 1`);
    const stay = () => P.ev(`window.__same = 1; toastr.clear(); 1`), same = () => P.ev('window.__same === 1').catch(() => false);

    // ---- The question ----
    await open(made[0]); await stay(); await ask();
    check('a tidy name is offered', await P.ev(`${HINT}?.querySelector('button')?.textContent || ''`) === 'Use "F42 Mira"', await P.ev(`${HINT}?.querySelector('button')?.textContent || ''`)); await shot('1-rename');
    await type('x'.repeat(260)); await sleep(100); await ok(); await sleep(700);
    check('a name that is too long is said, and not tried', await P.ev(`!!${DLG}?.querySelector('.popup-input') && /too long/.test(${HINT}?.textContent || '')`) && await same()); await shot('2-too-long');
    if (!await same()) { await ready(); await open(made[0]); await stay(); }
    if (!await P.ev(`!!${DLG}?.querySelector('.popup-input')`)) await ask();
    await P.ev(`${HINT}?.querySelector('button:not([hidden])')?.click(); 1`); await type('F42 Mira'); await ok(); await until(`${DLG}?.querySelector('.popup-button-cancel')`, 6000); await sleep(300); await P.ev(`${DLG}?.querySelector('.popup-button-cancel')?.click(); 1`); await sleep(800);
    check('renamed as SillyTavern does it', names().includes('F42 Mira.png') && !names().includes(made[0]) && fs.readdirSync(path.join(CHATS, 'F42 Mira')).length === 2, J(names().length));

    // ---- SillyTavern's renaming fails halfway: a chat nobody can read, then one nobody can move ----
    const stem = made[1].replace(/\.png$/, ''), chat = path.join(CHATS, stem, 'two.jsonl');
    await open(made[1]); await stay(); let held = await lock(chat, 'None'); await ask(); await type('F42 New name'); await ok(); await until(`/It is called/.test(${TOASTS})`, 20000); await sleep(500);
    check('an unreadable chat: the page is not loaded anew', await same()); check('SillyTavern\'s menu is ready for another try', await P.ev(`document.querySelector('#char-management-dropdown').selectedIndex`) === 0); check('the card has its new name', await same() && await cardName(made[1]) === 'F42 New name' && await P.ev(`${C}.name2`) === 'F42 New name', await P.ev(`${C}.name2`).catch(() => '')); await shot('3-renamed');
    check('the second card is gone, with its half copy of the chats', !names().includes('F42 New name.png') && !fs.existsSync(path.join(CHATS, 'F42 New name')), J([names().length, await P.ev(TOASTS).catch(() => '')])); await free(held);
    check('all chats are there', fs.readdirSync(path.join(CHATS, stem)).join() === 'one.jsonl,two.jsonl');
    for (const p of [path.join(CHARS, 'F42 New name.png'), path.join(CHATS, 'F42 New name')]) fs.rmSync(p, { recursive: true, force: true });
    if (!await same()) await ready(); await P.ev(`await ${C}.getCharacters(); 1`); await open(made[1]); await stay();
    held = await lock(chat, 'Read'); await ask(); await type('F42 Third'); await ok(); await until(`/new name/.test(${TOASTS})`, 20000); await until(`${DLG}?.querySelector('.popup-button-cancel')`, 6000); await sleep(300); const said = await P.ev(TOASTS).catch(() => ''); await P.ev(`${DLG}?.querySelector('.popup-button-cancel')?.click(); 1`); await sleep(800);
    check('a chat that can\'t be moved: the new card has them all, and the old one is left alone and named', await same() && names().includes('F42 Third.png') && names().includes(made[1]) && /you can delete it/.test(said) && fs.existsSync(chat) && fs.readdirSync(path.join(CHATS, 'F42 Third')).length === 2 && await P.ev(`${C}.characters[${C}.characterId]?.avatar`) === 'F42 Third.png', J([names(), said])); await free(held);
    if (!await same()) await ready();

    // ---- The server ends by itself ----
    const BOX = `document.querySelector('#send_textarea')`, pidOf = () => execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').map(l => l.trim().split(/\s+/)).find(x => x[3] === 'LISTENING' && x[1].endsWith(`:${PORT}`))?.[4];
    await P.ev(`${BOX}.value = 'half a sentence'; ${BOX}.dispatchEvent(new Event('input', { bubbles: true })); window.__same = 1; toastr.clear(); 1`);
    const kill = () => { const pid = pidOf(); if (pid) execFileSync('taskkill', ['/PID', pid, '/F'], { stdio: 'ignore' }); return pid; }, first = kill(), up = async ms => { for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) { const pid = pidOf(); if (pid && pid !== '0') { try { if ((await fetch(`http://127.0.0.1:${PORT}/version`)).ok) return pid; } catch { /* not yet */ } } } return ''; };
    await sleep(700); await shot('4-server'); const second = await up(30000);
    check('the server is started again', !!second && second !== first); check('it is said when it is back', await until(`/running again/.test(${TOASTS})`, 15000), await P.ev(TOASTS));
    check('the page stays, with what is typed', await same() && await P.ev(`${BOX}.value`) === 'half a sentence');
    check('and it works as before', await P.ev(`await (async () => (await fetch('/api/settings/get', { method: 'POST', headers: ${C}.getRequestHeaders(), body: '{}' })).status)().catch(() => 0)`) === 200);

    // ---- The log ----
    await P.ev(`await fetch('/api/backends/text-completions/llamacpp/slots', { method: 'POST', headers: ${C}.getRequestHeaders(), body: JSON.stringify({ action: 'info', server_url: 'http://127.0.0.1:9', prompt: 'Zebra walks\\nto the pier. '.repeat(20), messages: [{ role: 'user', content: 'quagga' }] }) }).catch(() => 0); 1`); await sleep(800);
    const seen = JSON.stringify(await a.launcher.ev('(await D.getState()).logs')), file = fs.readFileSync(path.join(RUNS, 'faults42', 'desktop-debug.log'), 'utf8');
    check('the launcher shows the request', /Zebra/.test(seen) && /quagga/.test(seen)); check('the log file only says how long its texts are', !/Zebra|quagga/.test(file) && /‹6 characters›/.test(file) && /is listening on/.test(file));

    // ---- A section whose prompt is gone ----
    const PRESET = await P.ev(`await (async () => (await import('/scripts/openai.js')).oai_settings.preset_settings_openai)()`);
    const order = J([{ id: 'sec-lost', name: 'New section', color: '#2a84c2', promptIds: ['f42-gone'] }]);
    await P.ev(`await window.__stDesktopPlus.promptmgr('saveGroups', ${J(PRESET)}, { compact: false, showCheckboxes: false, sections: ${order} }).catch(() => 0); 1`).catch(() => 0);
    const S = `document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot`, LOST = `[...${S}.querySelectorAll('.frame-box')].find(b => /New section/.test(b.textContent))`;
    const graph = async () => { await P.ev(`await ${K}.parts.prompteditor.open(); await ${K}.parts.prompteditor.setView('graph'); 'ok'`); await until(`!!${LOST}`, 8000); await sleep(900); };
    await graph(); await P.ev(`[...${S}.querySelectorAll('button')].find(b => b.textContent === 'Fit').click(); 1`); await sleep(400); const box = () => P.ev(`(b => b && [parseInt(b.style.left), parseInt(b.style.top)])(${LOST})`), was = await box();
    check('it is there and says why it is empty', !!was && await P.ev(`/isn't in this preset/.test(${LOST}.textContent)`), J(was));
    const h = await P.ev(`(r => [r.left + r.width * .6, r.top + r.height / 2, document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot.elementFromPoint(r.left + r.width * .6, r.top + r.height / 2)?.className])(${LOST}.querySelector('.frame-hdr').getBoundingClientRect())`);
    await mouse('mouseMoved', h[0], h[1]); await mouse('mousePressed', h[0], h[1], { button: 'left', buttons: 1, clickCount: 1 }); for (const d of [10, 60, 120]) await mouse('mouseMoved', h[0] + d, h[1] + d / 2, { button: 'left', buttons: 1 }); await mouse('mouseReleased', h[0] + 120, h[1] + 60, { button: 'left', clickCount: 1 }); await sleep(700); const now = await box(); await shot('5-graph');
    check('it can be moved', !!now && now[0] > was[0] + 50 && now[1] > was[1] + 20, J([was, now, h]));
    await P.ev(`${K}.parts.prompteditor.close(); 'ok'`); await sleep(500); await graph(); check('and is still there afterwards', J(await box()) === J(now), J([now, await box()]));
    await P.ev(`${LOST}.querySelector('.frame-tidy')?.click(); 1`); await sleep(700); check('it can be tidied away', await P.ev(`!${LOST}`));

    // ---- The port was changed in the settings while it ran: it comes back there, and nobody's words are lost ----
    await P.ev(`${K}.parts.prompteditor.close(); ${BOX}.value = 'the other half'; ${BOX}.dispatchEvent(new Event('input', { bubbles: true })); window.__same = 1; toastr.clear(); 1`);
    await a.launcher.ev(`await D.saveSettings({ ...(await D.getState()).settings, port: ${PORT + 3} }); 1`); kill();
    check('another port: the page says where it went', await until(`/new address/.test(${TOASTS})`, 40000), await P.ev(TOASTS).catch(() => '')); await sleep(1500);
    check('and keeps what was typed', await same() && await P.ev(`${BOX}.value`) === 'the other half');
} catch (e) { check('no error', false, String(e.stack || e).slice(0, 900)); } finally {
    for (const p of locks) p.kill();
    await a?.quit().catch(() => {}); await sleep(500); keep();
    for (const d of [CHARS, CHATS]) for (const f of fs.readdirSync(d)) if (!before.has(f)) fs.rmSync(path.join(d, f), { recursive: true, force: true });
}
finish();
