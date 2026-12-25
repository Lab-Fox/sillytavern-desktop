// presetorigins.js - each preset as it came (U1), so that a new version of it can be put in without losing one's own changes.
//
// Kept in the app's data folder, never in SillyTavern's or in the presets:
//   <userData>/plus/origins.json            { libraries: { SillyTavern folder: { preset name: record } } }
//   <userData>/plus/origins/<hash>.json.gz  the preset itself, packed; the same content is there once
// record: { how: 'import' | 'seen', at, file, rx, rxSeen, seen, base, own, missingSince }
//   how: imported while the app looked on, or already there when it was first used
//   rx, rxSeen, seen: short marks of its regexes and texts (page/presetcame.js); base: of the texts it came with; own: of the user's
//   before: how it was before its last update, for the way back (one, not a history):
//     { name, at, file, was: its record then, extra: what the app had beside it, other: { name, file, was }: a preset that went into it }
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
const fileOf = f => (typeof f === 'string' && SAFE_FILE.test(f) ? f : null);
const MAX_EXTRA = 2 * 1024 * 1024;
const extraOf = x => (isObject(x) && JSON.stringify(x).length <= MAX_EXTRA ? x : null);
function cleanBefore(raw) {
    if (!isObject(raw) || !nameOf(raw.name) || !fileOf(raw.file)) return null;
    const o = isObject(raw.other) && nameOf(raw.other.name) && fileOf(raw.other.file) ? raw.other : null, was = r => (isObject(r) ? { ...clean(r), before: null, prior: null, held: null } : null);
    return { name: raw.name, at: time(raw.at), file: raw.file, was: was(raw.was), extra: extraOf(raw.extra), other: o && { name: o.name, file: o.file, was: was(o.was), extra: extraOf(o.extra) } };
}
const filesOf = r => [r?.file, ...[r?.before, r?.prior, r?.held].flatMap(b => [b?.file, b?.was?.file, b?.other?.file, b?.other?.was?.file])].filter(Boolean);
function clean(raw) {
    const r = isObject(raw) ? raw : {};
    return { how: r.how === 'import' ? 'import' : 'seen', at: time(r.at), file: fileOf(r.file), rx: marks(r.rx), rxSeen: marks(r.rxSeen), seen: marks(r.seen), base: marks(r.base), own: marks(r.own), missingSince: time(r.missingSince), before: cleanBefore(r.before), prior: cleanBefore(r.prior), held: cleanBefore(r.held) };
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
const shown = ({ file: f, before, prior, held, ...r }) => ({ ...r, body: !!f, before: before ? { name: before.name, at: before.at } : null, ...(held ? { held: true } : {}) });
function dropFile(name) {
    if (!name || broken || !SAFE_FILE.test(name) || Object.values(store.libraries).some(l => Object.values(l).some(r => filesOf(r).includes(name)))) return;
    try { fs.unlinkSync(path.join(dir(), name)); } catch { /* gone already */ }
}
const done = ok => (ok ? { ok: true } : { error: 'could not save' });
// Packs a preset into a file of its own: { file } or { error }
async function pack(text) {
    if (typeof text !== 'string' || text.length > MAX_TEXT) return { error: 'this preset is too large to keep' };
    try { if (!isObject(JSON.parse(text))) return { error: 'not a preset' }; } catch { return { error: 'not a preset' }; }
    if (!dir()) return { error: 'no folder' };
    const name = `${crypto.createHash('sha256').update(text).digest('hex').slice(0, 32)}.json.gz`, at = path.join(dir(), name);
    try {
        fs.mkdirSync(dir(), { recursive: true });
        if (!fs.existsSync(at)) { const tmp = `${at}.${crypto.randomBytes(4).toString('hex')}.tmp`; fs.writeFileSync(tmp, await gzip(text)); fs.renameSync(tmp, at); }
    } catch (e) { logLine(`ERROR: could not keep a preset: ${e?.message || e}`); return { error: 'could not save' }; }
    return { file: name };
}
const unpack = async f => (await gunzip(fs.readFileSync(path.join(dir(), f)), { maxOutputLength: MAX_TEXT * 4 })).toString('utf8');

// Everything but the presets themselves: { name: record }
export function all(folder) { return { presets: Object.fromEntries(Object.entries(libOf(folder)).map(([n, r]) => [n, shown(r)])) }; }

// what: { text: the preset as JSON, how, at, rx, rxSeen, seen }; only what is given is changed.
export async function keep(folder, name, what = {}) {
    if (!nameOf(name)) return { error: 'name missing' };
    if (!isObject(what)) return { error: 'nothing to keep' };
    let made = null;
    if (typeof what.text === 'string') { const p = await pack(what.text); if (p.error) return p; made = p.file; }
    // (read again: something else can have happened while it was packed)
    const lib = libOf(folder), old = recordOf(lib, name), was = old?.file;
    if (!old && Object.keys(lib).length >= MAX_PRESETS) return { error: 'too many presets' };
    const next = clean({ ...(old || { at: clock() }), missingSince: 0, ...(made ? { file: made, at: clock() } : {}), ...Object.fromEntries(['how', 'rx', 'rxSeen', 'seen', 'base', 'own'].filter(k => k in what).map(k => [k, what[k]])) });
    lib[name] = next;
    const ok = write();
    // (not saved: the list on the disk still names the file there was)
    if (!ok) { if (old) lib[name] = old; else delete lib[name]; if (made) dropFile(made); return { ...done(ok), record: old ? shown(old) : null }; }
    if (was && was !== next.file) dropFile(was);
    return { ...done(ok), record: shown(next) };
}

export async function body(folder, name) {
    const r = recordOf(libOf(folder), name);
    if (!r?.file) return { text: null };
    try { return { text: await unpack(r.file), how: r.how, at: r.at }; } catch (e) {
        logLine(`WARN: a preset as it came could not be read: ${e?.message || e}`);
        // (damaged: it goes, so that it can be kept anew. Only busy: it stays)
        if (e?.code && e.code !== 'ENOENT' && !/^(Z_|ERR_)/.test(e.code)) return { text: null };
        const bad = r.file;
        for (const l of Object.values(store.libraries)) for (const x of Object.values(l)) { if (x.file === bad) x.file = null; for (const k of ['before', 'prior', 'held']) if (x[k]?.file === bad) x[k] = null; }
        write(); dropFile(bad);
        return { text: null, broken: true };
    }
}
export function rename(folder, from, to) {
    const lib = libOf(folder), r = recordOf(lib, from);
    if (!r || !nameOf(to) || from === to) return { ok: true };
    const was = recordOf(lib, to);
    delete lib[from]; lib[to] = { ...r, missingSince: 0 };
    const ok = write(); if (ok) filesOf(was).forEach(dropFile); else { lib[from] = r; if (was) lib[to] = was; else delete lib[to]; }
    return done(ok);
}
export function copy(folder, from, to) {
    const lib = libOf(folder), r = recordOf(lib, from);
    if (!r || !nameOf(to) || from === to) return { ok: true };
    const was = recordOf(lib, to);
    lib[to] = { ...clean(r), missingSince: 0, before: null, prior: null, held: null };
    const ok = write(); if (ok) filesOf(was).forEach(dropFile); else if (was) lib[to] = was; else delete lib[to];
    return { ...done(ok), record: lib[to] ? shown(lib[to]) : null };
}
export function gone(folder, name) {
    const lib = libOf(folder), r = recordOf(lib, name);
    if (!r) return { ok: true };
    delete lib[name];
    const ok = write(); if (ok) filesOf(r).forEach(dropFile); else lib[name] = r;
    return done(ok);
}

// ---- The way back ----
// A record changes only when the list is written, and only then files go that nobody needs any more.
function put(lib, name, next, more = {}) {
    const names = [name, ...Object.keys(more)], was = names.map(n => [n, recordOf(lib, n)]);
    for (const [n, r] of [[name, next], ...Object.entries(more)]) lib[n] = clean(r);
    if (write()) { was.flatMap(([, r]) => filesOf(r)).forEach(dropFile); return true; }
    for (const [n, r] of was) if (r) lib[n] = r; else delete lib[n];
    return false;
}
// Before an update is written. what: { text: the preset as it is now, extra, other: { name, text, extra } }. The way back there was
// stays as "prior" until settle() says that the new version is saved; undo: it was not saved.
export async function before(folder, name, what = {}) {
    if (!nameOf(name) || !isObject(what)) return { error: 'name missing' };
    const p = await pack(what.text), o = isObject(what.other) && nameOf(what.other.name) ? { name: what.other.name, extra: what.other.extra, ...await pack(what.other.text) } : null;
    if (p.error || o?.error) return { error: p.error || o.error };
    const lib = libOf(folder), r = recordOf(lib, name), { before: prior, prior: older, ...was } = clean(r || { at: clock() });
    return done(put(lib, name, { ...was, prior: older || prior, before: { name, at: clock(), file: p.file, was: r ? was : null, extra: what.extra, other: o && { ...o, was: recordOf(lib, o.name) } } }));
}
export function settle(folder, name, undo = false) {
    const lib = libOf(folder), r = recordOf(lib, name);
    if (!r) return { ok: true };
    return done(put(lib, name, { ...r, before: undo ? r.prior : r.before, prior: null }));
}

// What stands there: { name, at, text, extra, other: { name, text } }, or null
export async function beforeOf(folder, name) {
    const b = recordOf(libOf(folder), name)?.before;
    if (!b) return { before: null };
    try { return { before: { name: b.name, at: b.at, text: await unpack(b.file), extra: b.extra, other: b.other ? { name: b.other.name, text: await unpack(b.other.file), extra: b.other.extra } : null } }; } catch (e) { logLine(`WARN: a preset as it was before its update could not be read: ${e?.message || e}`); return { before: null, broken: true }; }
}
// It goes back. First hold(): what is there now is kept; then, when the old one is saved again, back(): the two change places.
// what: { text, extra }
export async function hold(folder, name, what = {}) {
    const p = await pack(what?.text);
    if (p.error) return p;
    const lib = libOf(folder), r = recordOf(lib, name);
    if (!r?.before) return { error: 'nothing to go back to' };
    return done(put(lib, name, { ...r, held: { name, at: clock(), file: p.file, was: { ...r, before: null, prior: null, held: null }, extra: what.extra, other: null } }));
}
// drop: the old one was not saved
export function back(folder, name, drop = false) {
    const lib = libOf(folder), r = recordOf(lib, name), b = r?.before;
    if (!b || !r.held) return { error: 'nothing to go back to' };
    if (drop) return done(put(lib, name, { ...r, held: null }));
    const o = b.other && b.other.name !== name && !recordOf(lib, b.other.name) && b.other.was ? { [b.other.name]: b.other.was } : {};
    return done(put(lib, name, { ...(b.was || { how: 'seen', at: b.at, file: b.file }), before: r.held }, o));
}
// names: the presets SillyTavern has. (an empty list is a SillyTavern that isn't ready)
export function sync(folder, names) {
    const lib = libOf(folder), there = new Set(Array.isArray(names) ? names : []), files = [];
    if (!there.size) return { ok: true };
    let changed = false;
    for (const [name, r] of Object.entries(lib)) {
        if (there.has(name)) { if (r.missingSince) { r.missingSince = 0; changed = true; } } else if (!r.missingSince) { r.missingSince = clock(); changed = true; } else if (clock() - r.missingSince > VANISHED_MS) { delete lib[name]; files.push(...filesOf(r)); changed = true; }
    }
    if (changed) write();
    files.forEach(dropFile);
    return { ok: true };
}
