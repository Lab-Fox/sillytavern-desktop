// recorder.js — the recorder of the Developer app (Batch D1): while the user plays, slow clicks, errors and things that go out of
// sight are noted in <userData>/recorder/<day>.jsonl, for whoever works on the app. Nothing is sent anywhere. Every note is put
// together anew by shared/recorder.js: no text of chats, cards or prompts, no names, no keys. Only a version with "-dev" has it.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { clean, vocabulary } from './shared/recorder.js';
import { ST_DEFAULTS } from './shared/stdefaults.js';
import { KNOWN } from './shared/notices.js';

const DAYS = 14, MAX_DAY = 5 * 1024 * 1024, FLUSH_MS = 2000, HERE = path.dirname(fileURLToPath(import.meta.url));
let dir = '', version = '', there = false, on = false, voc = null, logLine = () => {}, clock = () => Date.now();
let waiting = [], timer = null, written = { day: '', bytes: 0, full: false };

const dayOf = t => { const d = new Date(t), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

export function init(opts = {}) {
    dir = opts.userData ? path.join(opts.userData, 'recorder') : ''; version = String(opts.version || '');
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
    if (typeof opts.clock === 'function') clock = opts.clock;
    there = !!dir && (/-dev\b/.test(version) || opts.env?.ST_DESKTOP_RECORDER === '1');
    on = there && opts.on !== false; waiting = []; written = { day: '', bytes: 0, full: false };
    if (on) prune();
    return there;
}
export const available = () => there;
export const isOn = () => on;
export const folder = () => dir;
export function setOn(yes) { on = there && !!yes; if (on) prune(); else flush(true); return on; }

function vocab() {
    if (voc) return voc;
    let map = null; try { map = JSON.parse(fs.readFileSync(path.join(HERE, 'guide', 'map.json'), 'utf8')); } catch { /* only SillyTavern's own names then */ }
    voc = { ...vocabulary(map, ST_DEFAULTS), notices: new Set(Object.keys(KNOWN)) };
    return voc;
}

// → what was written, or null
export function note(raw) {
    if (!on) return null;
    let n = null;
    try { n = clean(raw?.k === 'start' ? { ...raw, app: version } : raw, vocab()); } catch { /* nothing is better than something unknown */ }
    if (!n) return null;
    waiting.push(JSON.stringify({ t: clock(), ...n }));
    if (waiting.length > 400) flush(); else timer ||= setTimeout(flush, FLUSH_MS);
    timer?.unref?.();
    return n;
}
export function flush(sync = false) {
    clearTimeout(timer); timer = null;
    if (!waiting.length || !dir) return;
    const day = dayOf(clock()), file = path.join(dir, `${day}.jsonl`), text = `${waiting.join('\n')}\n`; waiting = [];
    try {
        if (written.day !== day) { fs.mkdirSync(dir, { recursive: true }); let bytes = 0; try { bytes = fs.statSync(file).size; } catch { /* the first of the day */ } written = { day, bytes, full: false }; }
        if (written.bytes + text.length > MAX_DAY) { if (!written.full) { written.full = true; logLine('Recorder: enough notes for today.'); } return; }
        written.bytes += Buffer.byteLength(text);
        if (sync === true) fs.appendFileSync(file, text); else fs.appendFile(file, text, e => { if (e) logLine(`Recorder: ${e.code || 'not written'}`); });
    } catch (e) { logLine(`Recorder: ${e.code || 'not written'}`); }
}
// Notes and pictures of more than two weeks ago go.
function prune() {
    const old = dayOf(clock() - DAYS * 864e5);
    for (const [d, re] of [[dir, /^(\d{4}-\d\d-\d\d)\.jsonl$/], [path.join(dir, 'pictures'), /^(\d{4}-\d\d-\d\d)-\d+\.png$/]]) {
        let list = []; try { list = fs.readdirSync(d); } catch { continue; }
        for (const f of list) { const m = re.exec(f); if (m && m[1] < old) { try { fs.rmSync(path.join(d, f)); } catch { /* the next time */ } } }
    }
}

// "Something's wrong here": with a picture only when it was asked for this once (it shows the chat).
export async function mark(raw, wc) {
    if (!on) return { error: 'off' };
    let picture;
    if (raw?.shot === true && wc && !wc.isDestroyed?.()) {
        try {
            const img = await wc.capturePage(), at = new Date(clock()), name = `${dayOf(at)}-${at.toTimeString().slice(0, 8).replace(/:/g, '')}.png`;
            fs.mkdirSync(path.join(dir, 'pictures'), { recursive: true }); fs.writeFileSync(path.join(dir, 'pictures', name), img.toPNG()); picture = name;
        } catch { /* the words are kept without it */ }
    }
    const n = note({ ...raw, k: 'mark', picture }); flush(true);
    return n ? { ok: true, picture: !!picture } : { error: 'not written' };
}

// ---- What the page can't see itself ----
const often = new Map(); // one line for the same thing: the first at once, then the 10th, the 100th …
function counted(key, n) { const c = (often.get(key) || 0) + 1; often.set(key, c); if (often.size > 500) often.clear(); if (/^10*$/.test(String(c))) note(c === 1 ? n : { ...n, times: c }); }
export function watchApp(proc = process) { if (there) proc.on('uncaughtExceptionMonitor', e => { note({ k: 'error', from: 'app', name: e?.name, message: e?.message, stack: e?.stack }); flush(true); }); }
export function watchPage(wc) {
    if (!there || !wc || wc.isDestroyed?.()) return;
    wc.on('console-message', e => { if (on && e?.level === 'error') counted(`c ${e.sourceId}:${e.lineNumber}`, { k: 'console', file: e.sourceId, line: e.lineNumber }); });
    wc.on('render-process-gone', (_e, d) => { note({ k: 'crash', why: d?.reason }); flush(true); });
    wc.on('unresponsive', () => { note({ k: 'crash', why: 'hang' }); flush(true); });
}
