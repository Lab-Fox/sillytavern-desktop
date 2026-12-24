// pluspromptmgr.js — SillyTavern+ Prompt Manager Pro store (Batch 17E).
// Persists virtual collapsible sections & UI prefs per preset atomically in
// <userData>/plus/prompt-groups.json (NEVER modifies preset JSON files), and
// backs up target OpenAI preset JSONs via changes.js before cross-preset migration.
import fs from 'fs';
import path from 'path';
import { openJournal } from './changes.js';

const MAX_SECTIONS_PER_PRESET = 60;
const MAX_PRESETS = 300;
const COLOR_RE = /^#[0-9a-f]{3,8}$/i;

let dataDir = '';
let journal = null;
let logLine = () => {};

export function init(opts = {}) {
    if (opts.userData) {
        dataDir = path.join(opts.userData, 'plus');
        journal = openJournal(path.join(dataDir, 'promptmgr-journal'));
    }
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
}

function groupsFile() {
    return dataDir ? path.join(dataDir, 'prompt-groups.json') : '';
}

function cleanSection(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name ?? '').trim().slice(0, 60);
    if (!name) return null;
    const id = typeof raw.id === 'string' && /^[\w:-]{1,64}$/.test(raw.id)
        ? raw.id : `sec-${Date.now().toString(36)}-${idx}`;
    const color = typeof raw.color === 'string' && COLOR_RE.test(raw.color.trim())
        ? raw.color.trim() : '#e18a24';
    const promptIds = Array.isArray(raw.promptIds)
        ? [...new Set(raw.promptIds.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 300)
        : [];
    return { id, name, color, collapsed: raw.collapsed === true, promptIds };
}

export function cleanPresetState(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const sections = [];
    const seen = new Set();
    if (Array.isArray(src.sections)) {
        for (let i = 0; i < src.sections.length && sections.length < MAX_SECTIONS_PER_PRESET; i++) {
            const s = cleanSection(src.sections[i], i);
            if (!s || seen.has(s.id)) continue;
            seen.add(s.id);
            sections.push(s);
        }
    }
    return {
        compact: src.compact === true,
        showCheckboxes: src.showCheckboxes === true,
        sections,
    };
}

function readAll() {
    const file = groupsFile();
    if (!file || !fs.existsSync(file)) return { version: 1, byPreset: {} };
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        const byPreset = parsed && typeof parsed.byPreset === 'object' && parsed.byPreset ? parsed.byPreset : {};
        return { version: 1, byPreset };
    } catch (err) {
        logLine(`promptmgr groups read fallback: ${err && err.message || err}`);
        return { version: 1, byPreset: {} };
    }
}

function writeAtomic(file, payload) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, file);
}

export function loadGroups(presetName) {
    const key = String(presetName || '').trim().slice(0, 160);
    if (!key) return { state: cleanPresetState(null) };
    const all = readAll();
    return { state: cleanPresetState(all.byPreset[key]) };
}

export function saveGroups(presetName, rawState) {
    const key = String(presetName || '').trim().slice(0, 160);
    const state = cleanPresetState(rawState);
    if (!key) return { state };
    const file = groupsFile();
    if (file) {
        try {
            const all = readAll();
            all.byPreset[key] = state;
            const keys = Object.keys(all.byPreset);
            if (keys.length > MAX_PRESETS) {
                for (const k of keys.slice(0, keys.length - MAX_PRESETS)) delete all.byPreset[k];
            }
            writeAtomic(file, all);
        } catch (err) {
            logLine(`ERROR: promptmgr saveGroups: ${err && err.message || err}`);
            return { error: String(err && err.message || err).slice(0, 180), state };
        }
    }
    return { state };
}

// The preset has another name now: what belongs to it goes along.
export function renameGroups(oldName, newName) {
    const [from, to] = [oldName, newName].map(n => String(n || '').trim().slice(0, 160)), file = groupsFile();
    if (!from || !to || from === to || !file) return { ok: true };
    const all = readAll();
    if (!Object.hasOwn(all.byPreset, from)) return { ok: true };
    all.byPreset[to] = all.byPreset[from]; delete all.byPreset[from];
    try { writeAtomic(file, all); return { ok: true }; } catch (err) { logLine(`ERROR: renameGroups: ${err && err.message || err}`); return { error: String(err && err.message || err).slice(0, 180) }; }
}

// Resolves OpenAI Settings/<presetName>.json inside <stFolder>/data/<user>/.
export function resolvePresetFile(stFolder, presetName, userHandle = 'default-user') {
    if (!stFolder || typeof presetName !== 'string') return null;
    const clean = presetName.trim();
    if (!clean || clean.includes('/') || clean.includes('\\') || clean.includes('..')) return null;
    const tryHandle = h => {
        if (!/^[\w.-]{1,64}$/.test(String(h || ''))) return null;
        const rel = `data/${h}/OpenAI Settings/${clean}.json`;
        const abs = path.resolve(stFolder, rel);
        if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return rel;
        return null;
    };
    const direct = tryHandle(userHandle);
    if (direct) return direct;
    if (userHandle !== 'default-user') {
        const def = tryHandle('default-user');
        if (def) return def;
    }
    try {
        const dataRoot = path.join(stFolder, 'data');
        for (const ent of fs.readdirSync(dataRoot, { withFileTypes: true })) {
            if (!ent.isDirectory()) continue;
            const hit = tryHandle(ent.name);
            if (hit) return hit;
        }
    } catch { /* ignore */ }
    return null;
}

export async function backupPreset({ folder, presetName, userHandle, meta = {} } = {}) {
    if (!journal) return { id: null, skipped: 'no-journal' };
    if (!folder) return { id: null, skipped: 'remote' };
    const rel = resolvePresetFile(folder, presetName, userHandle);
    if (!rel) return { id: null, skipped: 'file-not-found' };
    try {
        const id = await journal.record({
            folder,
            kind: 'plus-prompt-migrate',
            target: {
                presetName: String(presetName || '').slice(0, 160),
                count: Number(meta.count) || 0,
            },
            before: null,
            after: null,
            files: [rel],
        });
        try { journal.prune({ days: 14, keep: 60 }); } catch { /* ignore */ }
        return { id, rel };
    } catch (err) {
        logLine(`ERROR: promptmgr backupPreset: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
}

export async function finishPresetBackup(id) {
    if (!journal || !id) return { ok: false };
    try {
        await journal.finish(String(id));
        return { ok: true };
    } catch (err) {
        logLine(`ERROR: promptmgr finishPresetBackup: ${err && err.message || err}`);
        return { ok: false, error: String(err && err.message || err).slice(0, 200) };
    }
}

export async function restorePresetBackup(id, rel) {
    if (!journal || !id || !rel) return { ok: false, error: 'Missing backup id' };
    try {
        await journal.restoreFile(String(id), String(rel));
        return { ok: true };
    } catch (err) {
        logLine(`ERROR: promptmgr restorePresetBackup: ${err && err.message || err}`);
        return { ok: false, error: String(err && err.message || err).slice(0, 200) };
    }
}
