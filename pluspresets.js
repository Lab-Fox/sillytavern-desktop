// pluspresets.js - SillyTavern+ preset library (Batch 14, "SillyTavern+").
//
// Kept in the app's data folder, never in SillyTavern's or in the presets:
//   <userData>/plus/presets.json
//
// Per SillyTavern folder (profile) and preset kind:
//   folders  [{ id, name, color, parent }]   parent is null or a top-level folder (one level)
//   presets  { name: { folder, star, note, lastUsed, count, missingSince } }
//   order    custom order picked with "Sort for me" (null = SillyTavern's own order)
//   orderUndo the order before the last "Sort for me", so it can be undone
//
// A preset deleted in SillyTavern keeps its place (folder, star, note, order,
// lastUsed/count) for 30 days; if it comes back in that time its place is
// still there. After 30 days it is pruned.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { t } from './i18n.js';

export const KINDS = ['openai', 'textgenerationwebui', 'kobold', 'novel', 'context', 'instruct', 'sysprompt', 'reasoning'];
export const VANISHED_MS = 30 * 24 * 60 * 60 * 1000;
export const COLORS = ['#e06c75', '#e5c07b', '#98c379', '#56b6c2', '#61afef', '#c678dd', '#d19a66', '#abb2bf'];
const MAX_NAME = 1000;
const MAX_NOTE = 2000;
const MAX_FOLDER_NAME = 60;
const MAX_ITEMS = 5000;
const MAX_ICON_BYTES = 512 * 1024;
const SAFE_ICON_FILE = /^[a-f0-9]{16}\.(png|webp|jpg)$/;

let file = null;
let store = { version: 1, libraries: {} };
let logLine = () => {};
let clock = () => Date.now();

const errText = e => String((e && e.message) || e || 'unknown error').slice(0, 200);
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const freshKind = () => ({ folders: [], presets: {}, order: null, orderUndo: null });
const freshLib = () => ({ kinds: {} });

export function normalizeKind(apiId) {
    const id = String(apiId || '').trim();
    return id === 'koboldhorde' ? 'kobold' : id;
}

// A SillyTavern folder as a key: normalise slashes and case on Windows paths.
export function folderKey(dir) {
    const raw = String(dir || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, '').toLowerCase();
    let p = raw.replace(/\//g, '\\').replace(/\\+$/, '');
    if (/^[a-z]:\\/i.test(p) || p.startsWith('\\\\')) p = p.toLowerCase();
    return p;
}

export function init(opts = {}) {
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
    if (typeof opts.now === 'function') clock = opts.now;
    file = opts.file || (opts.userData ? path.join(opts.userData, 'plus', 'presets.json') : null);
    store = { version: 1, libraries: {} };
    if (!file) return;
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.libraries && typeof parsed.libraries === 'object') {
            for (const [key, raw] of Object.entries(parsed.libraries)) store.libraries[key] = sanitizeLib(raw);
        }
    } catch (e) {
        if (e && e.code !== 'ENOENT') logLine(`WARN: preset library could not be read (${errText(e)}), starting empty.`);
    }
}

export function filePath() {
    return file;
}

function writeStore() {
    if (!file) return false;
    try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(store, null, 4));
        fs.renameSync(tmp, file);
        return true;
    } catch (e) {
        logLine(`ERROR: could not save the preset library: ${errText(e)}`);
        return false;
    }
}

function safeKey(k) {
    return typeof k === 'string' && k.length > 0 && k.length <= MAX_NAME && k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
}

function sanitizeMeta(raw) {
    const m = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
        folder: typeof m.folder === 'string' && m.folder ? m.folder : null,
        star: m.star === true,
        note: typeof m.note === 'string' ? m.note.slice(0, MAX_NOTE) : '',
        icon: typeof m.icon === 'string' && SAFE_ICON_FILE.test(m.icon) ? m.icon : null,
        lastUsed: Number.isFinite(Number(m.lastUsed)) && Number(m.lastUsed) >= 0 ? Math.floor(Number(m.lastUsed)) : 0,
        count: Number.isFinite(Number(m.count)) && Number(m.count) >= 0 ? Math.floor(Number(m.count)) : 0,
        missingSince: Number.isFinite(Number(m.missingSince)) && Number(m.missingSince) > 0 ? Math.floor(Number(m.missingSince)) : 0,
    };
}

function sanitizeOrder(raw) {
    if (!Array.isArray(raw)) return null;
    const out = [];
    const seen = new Set();
    for (const v of raw) {
        if (typeof v !== 'string' || !v || v.length > MAX_NAME || seen.has(v)) continue;
        seen.add(v);
        out.push(v);
        if (out.length >= MAX_ITEMS) break;
    }
    return out;
}

function sanitizeLib(raw) {
    const lib = freshLib();
    const kinds = raw && raw.kinds && typeof raw.kinds === 'object' ? raw.kinds : {};
    for (const apiId of KINDS) {
        const rk = kinds[apiId];
        if (!rk || typeof rk !== 'object') continue;
        const kind = freshKind();
        // Folders: ids are short strings; one level of nesting only.
        const rawFolders = Array.isArray(rk.folders) ? rk.folders : [];
        const ids = new Set();
        for (const rf of rawFolders) {
            if (!rf || typeof rf !== 'object') continue;
            const id = typeof rf.id === 'string' ? rf.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) : '';
            if (!id || ids.has(id) || kind.folders.length >= 200) continue;
            const name = typeof rf.name === 'string' ? rf.name.trim().slice(0, MAX_FOLDER_NAME) : '';
            if (!name) continue;
            const color = typeof rf.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rf.color) ? rf.color : COLORS[kind.folders.length % COLORS.length];
            ids.add(id);
            kind.folders.push({ id, name, color, parent: null });
        }
        // Parents, after every folder is known; a child cannot be a parent.
        const byId = new Map(kind.folders.map(f => [f.id, f]));
        rawFolders.forEach((rf, i) => {
            const f = kind.folders.find(x => x.id === rf?.id);
            if (!f || f.parent) return;
            const parent = typeof rf.parent === 'string' ? byId.get(rf.parent) : null;
            if (parent && parent.id !== f.id && parent.parent === null && !kind.folders.some(x => x.parent === f.id)) f.parent = parent.id;
        });
        for (const f of kind.folders) if (f.parent && !byId.has(f.parent)) f.parent = null;

        const rawPresets = rk.presets && typeof rk.presets === 'object' && !Array.isArray(rk.presets) ? rk.presets : {};
        let n = 0;
        for (const [name, meta] of Object.entries(rawPresets)) {
            if (!safeKey(name) || n >= MAX_ITEMS) continue;
            const m = sanitizeMeta(meta);
            if (m.folder && !byId.has(m.folder)) m.folder = null;
            // No folder: only keep entries that carry something worth keeping.
            if (!m.folder && !m.star && !m.note && !m.icon && !m.lastUsed && !m.count && !m.missingSince) continue;
            kind.presets[name] = m;
            n++;
        }
        kind.order = sanitizeOrder(rk.order);
        if (rk.orderUndo && typeof rk.orderUndo === 'object') kind.orderUndo = { order: sanitizeOrder(rk.orderUndo.order) };
        if (kind.folders.length || Object.keys(kind.presets).length || kind.order || kind.orderUndo) lib.kinds[apiId] = kind;
    }
    return lib;
}

function libOf(key, create = false) {
    let lib = store.libraries[key];
    if (!lib && create) {
        lib = freshLib();
        store.libraries[key] = lib;
    }
    return lib;
}

function kindOf(lib, apiId, create = false) {
    const id = normalizeKind(apiId);
    if (!KINDS.includes(id)) return null;
    let kind = lib.kinds[id];
    if (!kind && create) {
        kind = freshKind();
        lib.kinds[id] = kind;
    }
    return kind || null;
}

const metaOf = (kind, name, create = false) => {
    if (!safeKey(name)) return null;
    let m = kind.presets[name];
    if (!m && create) {
        m = sanitizeMeta({});
        kind.presets[name] = m;
    }
    return m || null;
};

// Drops entries that vanished more than 30 days ago.
function pruneLib(lib, now) {
    let changed = false;
    const droppedIcons = [];
    for (const kind of Object.values(lib.kinds)) {
        const gone = new Set();
        for (const [name, m] of Object.entries(kind.presets)) {
            if (m.missingSince && now - m.missingSince > VANISHED_MS) {
                if (m.icon) droppedIcons.push(m.icon);
                delete kind.presets[name];
                gone.add(name);
                changed = true;
            }
        }
        if (gone.size) {
            if (kind.order) { kind.order = kind.order.filter(n => !gone.has(n)); }
            if (kind.orderUndo?.order) kind.orderUndo.order = kind.orderUndo.order.filter(n => !gone.has(n));
        }
    }
    for (const ic of droppedIcons) removeIconIfOrphaned(ic);
    return changed;
}

function cleanInputName(name) {
    return typeof name === 'string' ? name.trim().slice(0, MAX_NAME) : '';
}

// Reads the library for one SillyTavern folder; prunes expired entries.
export function load(folder, now = clock()) {
    const key = folderKey(folder);
    const lib = libOf(key);
    if (!lib) return { kinds: {} };
    if (pruneLib(lib, now)) writeStore();
    return clone(lib);
}

// Brings "vanished" marks in line with SillyTavern's live list for one kind:
// present presets lose missingSince (their place is still there), missing
// tracked presets get missingSince when they vanish.
export function sync(folder, apiId, names, now = clock()) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    pruneLib(lib, now);
    const live = new Set((Array.isArray(names) ? names : []).filter(n => typeof n === 'string'));
    let changed = false;
    for (const [name, m] of Object.entries(kind.presets)) {
        if (live.has(name)) {
            if (m.missingSince) { m.missingSince = 0; changed = true; }
        } else if (!m.missingSince && (m.folder || m.star || m.note || m.icon || m.lastUsed || m.count)) {
            m.missingSince = now;
            changed = true;
        }
    }
    if (changed) writeStore();
    return clone(lib);
}

// star / note / folder for one preset.
export function meta(folder, apiId, name, patch = {}) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const key = cleanInputName(name);
    if (!key) return { error: 'name missing' };
    if ('folder' in patch) {
        const id = typeof patch.folder === 'string' && patch.folder ? patch.folder : null;
        if (id && !kind.folders.some(f => f.id === id)) return { error: 'folder not found' };
    }
    const m = metaOf(kind, key, true);
    if (!m) return { error: 'name not allowed' };
    if ('star' in patch) m.star = patch.star === true;
    if ('note' in patch) m.note = typeof patch.note === 'string' ? patch.note.slice(0, MAX_NOTE) : '';
    if ('folder' in patch) {
        const id = typeof patch.folder === 'string' && patch.folder ? patch.folder : null;
        m.folder = id;
    }
    if (!m.folder && !m.star && !m.note && !m.icon && !m.lastUsed && !m.count && !m.missingSince) delete kind.presets[key];
    writeStore();
    return { lib: clone(lib) };
}

// Records a use: lastUsed (ms) and how often.
export function used(folder, apiId, name, at = clock()) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const key = cleanInputName(name);
    if (!key) return { error: 'name missing' };
    const m = metaOf(kind, key, true);
    if (!m) return { error: 'name not allowed' };
    m.lastUsed = Math.max(0, Math.floor(Number(at) || 0));
    m.count = Math.min(1e9, m.count + 1);
    m.missingSince = 0;
    writeStore();
    return { lib: clone(lib) };
}

// Follows SillyTavern's PRESET_RENAMED: the preset keeps its place under the new name.
export function rename(folder, apiId, oldName, newName) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const from = cleanInputName(oldName);
    const to = cleanInputName(newName);
    if (!from || !to) return { error: 'name missing' };
    if (from === to) return { lib: clone(lib) };
    if (!safeKey(to)) return { error: 'name not allowed' };
    const old = kind.presets[from];
    const swap = arr => (Array.isArray(arr) ? arr.map(n => (n === from ? to : n)) : arr);
    kind.order = swap(kind.order);
    if (kind.orderUndo) kind.orderUndo.order = swap(kind.orderUndo.order);
    if (!old) {
        // Nothing known about the old name; nothing to move.
        writeStore();
        return { lib: clone(lib) };
    }
    const prevToIcon = kind.presets[to]?.icon || null;
    delete kind.presets[from];
    const m = sanitizeMeta({ ...old, missingSince: 0 });
    if (old.folder && !kind.folders.some(f => f.id === old.folder)) m.folder = null;
    kind.presets[to] = m;
    if (writeStore() && prevToIcon && prevToIcon !== m.icon) removeIconIfOrphaned(prevToIcon);
    return { lib: clone(lib) };
}

// Follows SillyTavern's PRESET_DELETED: keeps its place for 30 days.
export function deleted(folder, apiId, name, at = clock()) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const key = cleanInputName(name);
    if (!key) return { error: 'name missing' };
    const m = metaOf(kind, key, true);
    if (!m) return { error: 'name not allowed' };
    if (!m.missingSince) m.missingSince = Math.max(1, Math.floor(Number(at) || Date.now()));
    writeStore();
    return { lib: clone(lib) };
}

// ---- folders ----

export function addFolder(folder, apiId, input = {}) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, MAX_FOLDER_NAME) : '';
    if (!name) return { error: 'name missing' };
    if (kind.folders.length >= 200) return { error: 'too many folders' };
    const parent = input.parent ? String(input.parent) : null;
    if (parent) {
        const p = kind.folders.find(f => f.id === parent);
        if (!p) return { error: 'folder not found' };
        if (p.parent) return { error: 'folders can be one level inside another' };
    }
    if (kind.folders.some(f => f.name.toLowerCase() === name.toLowerCase() && (f.parent || null) === parent)) return { error: 'a folder with that name exists' };
    const color = typeof input.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(input.color) ? input.color : COLORS[kind.folders.length % COLORS.length];
    let id;
    do { id = `f${Math.random().toString(36).slice(2, 8)}`; } while (kind.folders.some(f => f.id === id));
    kind.folders.push({ id, name, color, parent });
    writeStore();
    return { lib: clone(lib), id };
}

export function updateFolder(folder, apiId, id, patch = {}) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const f = kind.folders.find(x => x.id === id);
    if (!f) return { error: 'folder not found' };
    if ('name' in patch) {
        const name = typeof patch.name === 'string' ? patch.name.trim().slice(0, MAX_FOLDER_NAME) : '';
        if (!name) return { error: 'name missing' };
        if (kind.folders.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase() && (x.parent || null) === (f.parent || null))) return { error: 'a folder with that name exists' };
        f.name = name;
    }
    if ('color' in patch && typeof patch.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.color)) f.color = patch.color;
    if ('parent' in patch) {
        const parent = patch.parent ? String(patch.parent) : null;
        if (parent === id) return { error: 'a folder cannot be inside itself' };
        if (parent) {
            const p = kind.folders.find(x => x.id === parent);
            if (!p) return { error: 'folder not found' };
            if (p.parent) return { error: 'folders can be one level inside another' };
            if (kind.folders.some(x => x.parent === id)) return { error: 'folders can be one level inside another' };
        }
        f.parent = parent;
    }
    writeStore();
    return { lib: clone(lib) };
}

export function deleteFolder(folder, apiId, id) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    if (!kind.folders.some(f => f.id === id)) return { error: 'folder not found' };
    kind.folders = kind.folders.filter(f => f.id !== id);
    for (const f of kind.folders) if (f.parent === id) f.parent = null;
    for (const m of Object.values(kind.presets)) if (m.folder === id) m.folder = null;
    writeStore();
    return { lib: clone(lib) };
}

// Moves several presets at once into a folder (or out of one with null).
export function move(folder, apiId, names, folderId) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const id = typeof folderId === 'string' && folderId ? folderId : null;
    if (id && !kind.folders.some(f => f.id === id)) return { error: 'folder not found' };
    for (const raw of Array.isArray(names) ? names : []) {
        const key = cleanInputName(raw);
        if (!key) continue;
        const m = metaOf(kind, key, true);
        if (m) m.folder = id;
    }
    writeStore();
    return { lib: clone(lib) };
}

// ---- "Sort for me" ----

function normalizeText(s) {
    return String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Splits a name into a family key and a version/date, e.g.
//   "Writer v1.10" + "Writer v1.2"  -> family "writer", versions [1,10] and [1,2]
//   "DeepSeek 2024-06-01"           -> family "deepseek", date [2024,6,1]
//   "Maker - Style"                 -> family "maker" (maker before " - ")
export function parsePresetName(raw) {
    const name = String(raw || '').trim();
    const DATE_RE = /(^|[^\d])((?:19|20)\d{2})[-_.\/](\d{1,2})(?:[-_.\/](\d{1,2}))?(?=$|[^\d])/;
    const VER_RE = /(^|[\s._\-(\[|:])(?:v(?:er(?:sion)?)?\.?\s*)?(\d+(?:[._]\d+){0,3})(?=$|[\s._\-\])|:])/i;
    let token = null; // { start, end, version }
    const dm = DATE_RE.exec(name);
    if (dm) {
        const start = dm.index + dm[1].length;
        token = { start, end: dm.index + dm[0].length, version: [Number(dm[2]), Number(dm[3]), Number(dm[4] || 0)] };
    }
    const vm = VER_RE.exec(name);
    if (vm) {
        const start = vm.index + vm[1].length;
        const parts = vm[2].split(/[._]/).map(Number).filter(Number.isFinite);
        if (!token || start < token.start) token = { start, end: vm.index + vm[0].length, version: parts };
    }
    let family = '';
    let rest = name;
    if (token) {
        const before = name.slice(0, token.start).replace(/[\s._\-(\[|:]+$/g, '').trim();
        rest = (name.slice(0, token.start) + ' ' + name.slice(token.end)).replace(/\s+/g, ' ').trim();
        if (before && /\p{L}/u.test(before)) family = normalizeText(before);
        else family = normalizeText(rest);
    }
    if (!family) {
        const mm = /^(.{1,40}?)\s*(?:-|—|–|\|)\s*\S/.exec(name);
        family = normalizeText(mm ? mm[1] : name);
    }
    return { family: family || normalizeText(name) || name.toLowerCase(), version: token?.version || null };
}

function naturalCompare(a, b) {
    const ax = String(a).toLowerCase().match(/\d+|\D+/g) || [];
    const bx = String(b).toLowerCase().match(/\d+|\D+/g) || [];
    const n = Math.min(ax.length, bx.length);
    for (let i = 0; i < n; i++) {
        const x = ax[i], y = bx[i];
        if (/^\d+$/.test(x) && /^\d+$/.test(y)) {
            const d = Number(x) - Number(y);
            if (d) return d < 0 ? -1 : 1;
        } else if (x !== y) return x < y ? -1 : 1;
    }
    if (ax.length !== bx.length) return ax.length - bx.length;
    return a < b ? -1 : a > b ? 1 : 0;
}

function versionCompareDesc(a, b) {
    if (a && !b) return -1;
    if (!a && b) return 1;
    if (!a && !b) return 0;
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
        const d = (b[i] || 0) - (a[i] || 0);
        if (d) return d < 0 ? -1 : 1;
    }
    return 0;
}

// "Sort for me": groups by the names (same maker or family), versions and
// dates together with the newest first, families in plain alphabetical order.
// No AI, nothing sent: only the names of the presets are looked at.
export function suggestSort(names) {
    const list = (Array.isArray(names) ? names : []).filter(n => typeof n === 'string');
    const items = list.map((name, index) => ({ name, index, ...parsePresetName(name) }));
    items.sort((a, b) => {
        const g = naturalCompare(a.family, b.family);
        if (g) return g;
        const v = versionCompareDesc(a.version, b.version);
        if (v) return v;
        const n = naturalCompare(a.name, b.name);
        if (n) return n;
        return a.index - b.index;
    });
    return items.map(x => x.name);
}

export function applySort(folder, apiId, order) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const next = sanitizeOrder(order);
    if (!next) return { error: 'order missing' };
    kind.orderUndo = { order: kind.order ? kind.order.slice() : null };
    kind.order = next;
    writeStore();
    return { lib: clone(lib) };
}

export function undoSort(folder, apiId) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    if (kind.orderUndo) {
        kind.order = kind.orderUndo.order ? kind.orderUndo.order.slice() : null;
        kind.orderUndo = null;
        writeStore();
    }
    return { lib: clone(lib) };
}

// The order presets are shown in: the saved order first, new names after it.
export function orderedNames(order, names) {
    const list = (Array.isArray(names) ? names : []).filter(n => typeof n === 'string');
    if (!Array.isArray(order) || !order.length) return list.slice();
    const rank = new Map(order.map((n, i) => [n, i]));
    return list.map((n, i) => ({ n, i, r: rank.has(n) ? rank.get(n) : Number.MAX_SAFE_INTEGER }))
        .sort((a, b) => (a.r - b.r) || (a.i - b.i)).map(x => x.n);
}

// ---- Preset picture icons (Batch 18E: stored under <userData>/plus/preset-icons/) ----

export function iconsDir() {
    return file ? path.join(path.dirname(file), 'preset-icons') : null;
}

function extMime(filename) {
    if (filename.endsWith('.webp')) return 'image/webp';
    if (filename.endsWith('.jpg')) return 'image/jpeg';
    return 'image/png';
}

function isIconReferenced(filename) {
    if (!filename) return false;
    for (const lib of Object.values(store.libraries)) {
        for (const k of Object.values(lib.kinds || {})) {
            for (const m of Object.values(k.presets || {})) {
                if (m && m.icon === filename) return true;
            }
        }
    }
    return false;
}

function removeIconIfOrphaned(filename) {
    if (!filename || !SAFE_ICON_FILE.test(filename) || isIconReferenced(filename)) return;
    const dir = iconsDir();
    if (!dir) return;
    try { fs.unlinkSync(path.join(dir, filename)); } catch { /* already gone */ }
}

function decodeIconDataUrl(dataUrl) {
    const m = /^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || '').trim());
    if (!m) return { error: t('icon must be a PNG, WebP or JPEG data URL') };
    const fmt = m[1].toLowerCase();
    const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    if (!buf.length) return { error: t('icon image is empty') };
    if (buf.length > MAX_ICON_BYTES) return { error: t('icon image is too large (max 512 KB)') };
    // Verify image magic header so arbitrary non-image payloads cannot be written.
    const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isWebp = buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if ((fmt === 'png' && !isPng) || (fmt === 'webp' && !isWebp) || (fmt === 'jpeg' && !isJpg)) {
        return { error: t('icon bytes do not match image format') };
    }
    const ext = fmt === 'jpeg' ? 'jpg' : fmt;
    const mime = `image/${fmt}`;
    return { buf, ext, mime, dataUrl: `data:${mime};base64,${buf.toString('base64')}` };
}

function readIconDataUrl(filename) {
    const dir = iconsDir();
    if (!dir || !SAFE_ICON_FILE.test(filename)) return null;
    try {
        const buf = fs.readFileSync(path.join(dir, filename));
        if (!buf.length || buf.length > MAX_ICON_BYTES) return null;
        return `data:${extMime(filename)};base64,${buf.toString('base64')}`;
    } catch {
        return null;
    }
}

export function setIcon(folder, apiId, name, dataUrl) {
    const dir = iconsDir();
    if (!dir) return { error: 'icon store not initialised' };
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const key = cleanInputName(name);
    if (!key) return { error: 'name missing' };
    const parsed = decodeIconDataUrl(dataUrl);
    if (parsed.error) return { error: parsed.error };
    const m = metaOf(kind, key, true);
    if (!m) return { error: 'name not allowed' };
    const hash = crypto.createHash('sha256').update(parsed.buf).digest('hex').slice(0, 16);
    const filename = `${hash}.${parsed.ext}`;
    const prev = m.icon;
    try {
        fs.mkdirSync(dir, { recursive: true });
        const dest = path.join(dir, filename);
        if (!fs.existsSync(dest)) {
            const tmp = `${dest}.tmp`;
            fs.writeFileSync(tmp, parsed.buf);
            fs.renameSync(tmp, dest);
        }
    } catch (e) {
        logLine(`ERROR: could not save preset icon: ${errText(e)}`);
        return { error: t('could not save icon') };
    }
    m.icon = filename;
    m.missingSince = 0;
    writeStore();
    if (prev && prev !== filename) removeIconIfOrphaned(prev);
    return { lib: clone(lib), icon: filename, dataUrl: parsed.dataUrl };
}

export function clearIcon(folder, apiId, name) {
    const lib = libOf(folderKey(folder), true);
    const kind = kindOf(lib, apiId, true);
    if (!kind) return { error: 'unknown preset kind' };
    const key = cleanInputName(name);
    if (!key) return { error: 'name missing' };
    const m = kind.presets[key];
    if (!m || !m.icon) return { lib: clone(lib) };
    const prev = m.icon;
    m.icon = null;
    if (!m.folder && !m.star && !m.note && !m.icon && !m.lastUsed && !m.count && !m.missingSince) delete kind.presets[key];
    if (writeStore()) removeIconIfOrphaned(prev);
    return { lib: clone(lib) };
}

export function getIcons(folder, apiId) {
    const lib = libOf(folderKey(folder));
    if (!lib) return apiId ? { icons: {} } : { iconsByKind: {} };
    if (apiId) {
        const kind = kindOf(lib, apiId);
        const icons = {};
        if (kind) {
            const cache = new Map();
            for (const [name, m] of Object.entries(kind.presets)) {
                if (!m?.icon) continue;
                let url = cache.get(m.icon);
                if (url === undefined) { url = readIconDataUrl(m.icon); cache.set(m.icon, url); }
                if (url) icons[name] = url;
            }
        }
        return { icons };
    }
    const iconsByKind = {};
    const cache = new Map();
    for (const [k, kind] of Object.entries(lib.kinds)) {
        const icons = {};
        for (const [name, m] of Object.entries(kind.presets || {})) {
            if (!m?.icon) continue;
            let url = cache.get(m.icon);
            if (url === undefined) { url = readIconDataUrl(m.icon); cache.set(m.icon, url); }
            if (url) icons[name] = url;
        }
        if (Object.keys(icons).length) iconsByKind[k] = icons;
    }
    return { iconsByKind };
}

export function getIcon(folder, apiId, name) {
    const lib = libOf(folderKey(folder));
    if (!lib) return { dataUrl: null };
    const kind = kindOf(lib, apiId);
    const key = cleanInputName(name);
    const m = kind && key ? kind.presets[key] : null;
    if (!m?.icon) return { dataUrl: null };
    return { dataUrl: readIconDataUrl(m.icon) };
}
