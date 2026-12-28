// recorder.js — the recorder of the Developer app (Batch D1): while the user plays, slow clicks, errors and things that go out of
// sight are noted in <userData>/recorder/<day>.jsonl, for whoever works on the app. Nothing is sent anywhere. Every note is put
// together anew by shared/recorder.js: no text of chats, cards or prompts, no names, no keys. Only a version with "-dev" has it.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { clean, place, vocabulary, wordOf } from './shared/recorder.js';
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

const titles = new Map();
function vocab() {
    if (voc) return voc;
    let map = null; try { map = JSON.parse(fs.readFileSync(path.join(HERE, 'guide', 'map.json'), 'utf8')); } catch { /* only SillyTavern's own names then */ }
    for (const e of [...(map?.page || []), ...(map?.bar || [])]) if (e.name) titles.set(e.id, e.name);
    voc = { ...vocabulary(map, ST_DEFAULTS), notices: new Set(Object.keys(KNOWN)) };
    return voc;
}

// → what was written, or null
export function note(raw, t = clock()) {
    if (!on) return null;
    let n = null;
    try { n = clean(raw?.k === 'start' ? { ...raw, app: version } : raw, vocab()); } catch { /* nothing is better than something unknown */ }
    if (!n) return null;
    waiting.push(JSON.stringify({ t, ...n }));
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
        if (sync === true) fs.appendFileSync(file, text); else { const job = new Promise(done => fs.appendFile(file, text, e => { if (e) logLine(`Recorder: ${e.code || 'not written'}`); jobs.delete(job); done(); })); jobs.add(job); }
    } catch (e) { logLine(`Recorder: ${e.code || 'not written'}`); }
}
const jobs = new Set(); // lines on their way into the file

// ---- The user's own notes (F8), to look at them again (Batch 50) ----
export const placeOf = tokens => { try { return place(tokens, vocab()); } catch { return ''; } };
// (what the guide calls it, for the user: "Prompts" instead of an id)
export const wordsOf = id => { vocab(); return titles.get(id) || ''; };
const DAY_FILE = /^\d{4}-\d\d-\d\d\.jsonl$/, linesOf = file => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch { return []; } }, read = l => { try { return JSON.parse(l); } catch { return null; } };
const isMark = l => l.includes('"k":"mark"');
export function marks() {
    flush(true); let days = []; try { days = fs.readdirSync(dir).filter(f => DAY_FILE.test(f)).sort(); } catch { return []; }
    return days.flatMap(f => linesOf(path.join(dir, f)).filter(isMark).map(read)).filter(n => n?.k === 'mark').sort((a, b) => b.t - a.t);
}
export const pictureFile = name => (/^\d{4}-\d\d-\d\d-[\d-]{1,30}\.png$/.test(String(name)) ? path.join(dir, 'pictures', name) : '');
// word: a new text, null: the note and its pictures go. Only this one line of the file changes.
export async function changeMark(t, word) {
    if (!on || !Number.isFinite(t)) return { error: 'off' };
    flush(true); while (jobs.size) await Promise.all([...jobs]);
    let days = []; try { days = fs.readdirSync(dir).filter(f => DAY_FILE.test(f)); } catch { /* none */ }
    for (const f of days) {
        const file = path.join(dir, f), all = linesOf(file), i = all.findIndex(l => isMark(l) && read(l)?.t === t); if (i < 0) continue;
        const n = read(all[i]); if (word === null) all.splice(i, 1); else all[i] = JSON.stringify({ ...n, word: wordOf(word) });
        try { fs.writeFileSync(`${file}.new`, all.length ? `${all.join('\n')}\n` : ''); fs.renameSync(`${file}.new`, file); } catch (e) { logLine(`Recorder: ${e.code || 'not written'}`); return { error: 'not written' }; }
        if (word === null) for (const p of new Set([n.picture, ...(n.areas || []).map(a => a.picture)])) { const x = p && pictureFile(p); if (x) try { fs.rmSync(x, { force: true }); } catch { /* goes after two weeks */ } }
        return { ok: true };
    }
    return { error: 'gone' };
}
// Notes and pictures of more than two weeks ago go.
function prune() {
    const old = dayOf(clock() - DAYS * 864e5);
    for (const [d, re] of [[dir, /^(\d{4}-\d\d-\d\d)\.jsonl$/], [path.join(dir, 'pictures'), /^(\d{4}-\d\d-\d\d)-[\d-]+\.png$/]]) {
        let list = []; try { list = fs.readdirSync(d); } catch { continue; }
        for (const f of list) { const m = re.exec(f); if (m && m[1] < old) { try { fs.rmSync(path.join(d, f)); } catch { /* the next time */ } } }
    }
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isPng = buf => Buffer.isBuffer(buf) && buf.length > 8 && buf.length <= 40 * 1024 * 1024 && buf.subarray(0, 8).equals(PNG_SIG);

// "Something's wrong here" (F8): supports multi-area PNG buffers from capture.js, plus legacy wc capture fallback.
export async function mark(raw, wc) {
    if (!on) return { error: 'off' };
    let picture;
    let areas;
    const at = new Date(clock());
    const picsDir = path.join(dir, 'pictures');
    let stamp = `${dayOf(at)}-${at.toTimeString().slice(0, 8).replace(/:/g, '')}`;
    // (two notes in one second: each keeps its own picture)
    try { const there = fs.readdirSync(picsDir), same = s => there.some(f => f.startsWith(`${s}.`) || f.startsWith(`${s}-`)); if (same(stamp)) { let n = 2; while (there.some(f => f.startsWith(`${stamp}-0${n}`))) n++; stamp = `${stamp}-0${n}`; } } catch { /* no folder yet */ }
    if (Array.isArray(raw?.pictures) && raw.pictures.length > 0) {
        const list = raw.pictures.slice(0, 8);
        const savedAreas = [];
        try {
            fs.mkdirSync(picsDir, { recursive: true });
            const valid = list.filter(p => isPng(p?.png));
            for (let i = 0; i < valid.length; i++) {
                const name = valid.length === 1 ? `${stamp}.png` : `${stamp}-${i + 1}.png`;
                fs.writeFileSync(path.join(picsDir, name), valid[i].png);
                savedAreas.push({ picture: name, tokens: valid[i].tokens, marks: valid[i].marks, ...(Array.isArray(valid[i].rect) && valid[i].rect.length === 4 ? { rect: valid[i].rect } : {}) });
            }
            if (savedAreas.length) {
                areas = savedAreas;
                picture = savedAreas[0].picture;
            }
        } catch { /* keep the words without pictures */ }
    } else if (raw?.shot === true && wc && !wc.isDestroyed?.()) {
        try {
            const img = await wc.capturePage(), name = `${stamp}.png`;
            fs.mkdirSync(picsDir, { recursive: true }); fs.writeFileSync(path.join(picsDir, name), img.toPNG()); picture = name;
        } catch { /* the words are kept without it */ }
    }
    const n = note({ ...raw, k: 'mark', picture, areas }, +at); flush(true);
    return n ? { ok: true, picture: !!picture, areas: areas?.length || 0, t: +at } : { error: 'not written' };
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
