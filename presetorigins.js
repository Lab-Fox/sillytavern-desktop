// presetorigins.js - each preset as it came (U1), so that a new version of it can be put in without losing one's own changes.
//
// Kept in the app's data folder, never in SillyTavern's or in the presets:
//   <userData>/plus/origins.json            { libraries: { SillyTavern folder: { preset name: record } } }
//   <userData>/plus/origins/<hash>.json.gz  the preset itself, packed; the same content is there once
// record: { how: 'import' | 'seen', at, file, rx, rxSeen, seen, base, own, missingSince }
//   how: imported while the app looked on, or already there when it was first used
//   rx, rxSeen, seen: short marks of its regexes and texts (page/presetcame.js); base: of the texts it came with; own: of the user's
// They go when the preset is deleted; one that is only missing (SillyTavern's folder was moved) after 30 days.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { promisify } from 'util';
import { folderKey, VANISHED_MS } from './pluspresets.js';

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const MAX_TEXT = 64 * 1024 * 1024, MAX_NAME = 1000, MAX_PRESETS = 5000, MAX_MARKS = 20000;
const SAFE_FILE = /^[a-f0-9]{32}\.json\.gz$/;
let file = null, store = { version: 1, libraries: {} }, logLine = () => {}, clock = () => Date.now(), broken = false;

const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
const nameOf = n => (typeof n === 'string' && n.trim() && n.length <= MAX_NAME && n !== '__proto__' ? n : '');
function marks(raw) {
    if (!isObject(raw)) return null;
    return Object.fromEntries(Object.entries(raw).filter(([k, v]) => k !== '__proto__' && k.length <= 200 && typeof v === 'string' && v.length <= 80).slice(0, MAX_MARKS));
}
const time = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
function clean(raw) {
    const r = isObject(raw) ? raw : {};
    return { how: r.how === 'import' ? 'import' : 'seen', at: time(r.at), file: typeof r.file === 'string' && SAFE_FILE.test(r.file) ? r.file : null, rx: marks(r.rx), rxSeen: marks(r.rxSeen), seen: marks(r.seen), base: marks(r.base), own: marks(r.own), missingSince: time(r.missingSince) };
}

export function init(opts = {}) {
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
    if (typeof opts.now === 'function') clock = opts.now;
    file = opts.userData ? path.join(opts.userData, 'plus', 'origins.json') : null;
    store = { version: 1, libraries: {} }; broken = false;
    if (!file) return;
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        for (const [key, lib] of Object.entries(isObject(parsed?.libraries) ? parsed.libraries : {})) if (key !== '__proto__') store.libraries[key] = Object.fromEntries(Object.entries(isObject(lib) ? lib : {}).filter(([n]) => nameOf(n)).slice(0, MAX_PRESETS).map(([n, r]) => [n, clean(r)]));
    } catch (e) {
        if (e?.code === 'ENOENT') return;
        broken = true; // (its files stay: somebody may repair the list)
        logLine(`WARN: the list of presets as they came could not be read (${e?.message || e}), starting anew.`);
        try { fs.copyFileSync(file, `${file}.broken`); } catch { /* it stays where it is */ }
    }
}
export const dir = () => (file ? path.join(path.dirname(file), 'origins') : null);

function write() {
    if (!file) return false;
    try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(store));
        fs.renameSync(`${file}.tmp`, file);
        return true;
    } catch (e) { logLine(`ERROR: could not save how the presets came: ${e?.message || e}`); return false; }
}
const libOf = folder => { const key = folderKey(folder); return Object.hasOwn(store.libraries, key) ? store.libraries[key] : (store.libraries[key] = {}); };
const recordOf = (lib, name) => (Object.hasOwn(lib, name) ? lib[name] : null);
const shown = ({ file: f, ...r }) => ({ ...r, body: !!f });
function dropFile(name) {
    if (!name || broken || !SAFE_FILE.test(name) || Object.values(store.libraries).some(l => Object.values(l).some(r => r.file === name))) return;
    try { fs.unlinkSync(path.join(dir(), name)); } catch { /* gone already */ }
}
const done = ok => (ok ? { ok: true } : { error: 'could not save' });

// Everything but the presets themselves: { name: record }
export function all(folder) { return { presets: Object.fromEntries(Object.entries(libOf(folder)).map(([n, r]) => [n, shown(r)])) }; }

// what: { text: the preset as JSON, how, at, rx, rxSeen, seen }; only what is given is changed.
export async function keep(folder, name, what = {}) {
    if (!nameOf(name)) return { error: 'name missing' };
    if (!isObject(what)) return { error: 'nothing to keep' };
    let made = null;
    if (typeof what.text === 'string') {
        if (what.text.length > MAX_TEXT) return { error: 'this preset is too large to keep' };
        try { if (!isObject(JSON.parse(what.text))) return { error: 'not a preset' }; } catch { return { error: 'not a preset' }; }
        made = `${crypto.createHash('sha256').update(what.text).digest('hex').slice(0, 32)}.json.gz`;
        const at = path.join(dir() || '', made);
        if (!dir()) return { error: 'no folder' };
        try {
            fs.mkdirSync(dir(), { recursive: true });
            if (!fs.existsSync(at)) { const tmp = `${at}.${crypto.randomBytes(4).toString('hex')}.tmp`; fs.writeFileSync(tmp, await gzip(what.text)); fs.renameSync(tmp, at); }
        } catch (e) { logLine(`ERROR: could not keep a preset as it came: ${e?.message || e}`); return { error: 'could not save' }; }
    }
    // (read again: something else can have happened while it was packed)
    const lib = libOf(folder), old = recordOf(lib, name), was = old?.file;
    if (!old && Object.keys(lib).length >= MAX_PRESETS) return { error: 'too many presets' };
    const next = clean({ ...(old || { at: clock() }), missingSince: 0, ...(made ? { file: made, at: clock() } : {}), ...Object.fromEntries(['how', 'rx', 'rxSeen', 'seen', 'base', 'own'].filter(k => k in what).map(k => [k, what[k]])) });
    lib[name] = next;
    const ok = write();
    if (was && was !== next.file) dropFile(was);
    return { ...done(ok), record: shown(next) };
}

export async function body(folder, name) {
    const r = recordOf(libOf(folder), name);
    if (!r?.file) return { text: null };
    try { return { text: (await gunzip(fs.readFileSync(path.join(dir(), r.file)), { maxOutputLength: MAX_TEXT * 4 })).toString('utf8'), how: r.how, at: r.at }; } catch (e) {
        logLine(`WARN: a preset as it came could not be read: ${e?.message || e}`);
        // (damaged: it goes, so that it can be kept anew. Only busy: it stays)
        if (e?.code && e.code !== 'ENOENT' && !/^(Z_|ERR_)/.test(e.code)) return { text: null };
        const bad = r.file;
        for (const l of Object.values(store.libraries)) for (const x of Object.values(l)) if (x.file === bad) x.file = null;
        write(); dropFile(bad);
        return { text: null, broken: true };
    }
}
export function rename(folder, from, to) {
    const lib = libOf(folder), r = recordOf(lib, from);
    if (!r || !nameOf(to) || from === to) return { ok: true };
    const was = recordOf(lib, to)?.file;
    delete lib[from]; lib[to] = { ...r, missingSince: 0 };
    const ok = write(); dropFile(was);
    return done(ok);
}
export function copy(folder, from, to) {
    const lib = libOf(folder), r = recordOf(lib, from);
    if (!r || !nameOf(to) || from === to) return { ok: true };
    const was = recordOf(lib, to)?.file;
    lib[to] = { ...clean(r), missingSince: 0 };
    const ok = write(); if (was !== r.file) dropFile(was);
    return { ...done(ok), record: shown(lib[to]) };
}
export function gone(folder, name) {
    const lib = libOf(folder), r = recordOf(lib, name);
    if (!r) return { ok: true };
    delete lib[name];
    const ok = write(); dropFile(r.file);
    return done(ok);
}
// names: the presets SillyTavern has. (an empty list is a SillyTavern that isn't ready)
export function sync(folder, names) {
    const lib = libOf(folder), there = new Set(Array.isArray(names) ? names : []), files = [];
    if (!there.size) return { ok: true };
    let changed = false;
    for (const [name, r] of Object.entries(lib)) {
        if (there.has(name)) { if (r.missingSince) { r.missingSince = 0; changed = true; } } else if (!r.missingSince) { r.missingSince = clock(); changed = true; } else if (clock() - r.missingSince > VANISHED_MS) { delete lib[name]; files.push(r.file); changed = true; }
    }
    if (changed) write();
    files.forEach(dropFile);
    return { ok: true };
}
