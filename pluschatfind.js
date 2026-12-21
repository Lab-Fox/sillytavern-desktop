// pluschatfind.js — SillyTavern+ Chat Search & Replace store (Batch 17D).
// Stores the user's editable AI slop watchlist atomically in
// <userData>/plus/slop.json and records pre-write chat .jsonl snapshots via
// changes.js so every Replace / Replace All has a durable safety backup.
import fs from 'fs';
import path from 'path';
import { openJournal } from './changes.js';

export const DEFAULT_SLOP = Object.freeze([
    { id: 'slop-1', label: 'shiver down spine', find: 'shiver down (my|his|her|their) spine', replace: '', regex: true, wholeWord: false, matchCase: false },
    { id: 'slop-2', label: 'a testament to', find: 'a testament to', replace: '', regex: false, wholeWord: false, matchCase: false },
    { id: 'slop-3', label: 'ozone', find: 'ozone', replace: '', regex: false, wholeWord: true, matchCase: false },
    { id: 'slop-4', label: 'ministrations', find: 'ministrations?', replace: '', regex: true, wholeWord: true, matchCase: false },
    { id: 'slop-5', label: 'camaraderie', find: 'camaraderie', replace: '', regex: false, wholeWord: true, matchCase: false },
    { id: 'slop-6', label: 'unbeknownst', find: 'unbeknownst', replace: '', regex: false, wholeWord: true, matchCase: false },
    { id: 'slop-7', label: 'piercing gaze', find: 'piercing gaze', replace: '', regex: false, wholeWord: false, matchCase: false },
    { id: 'slop-8', label: 'breath hitched', find: 'breath hitched', replace: '', regex: false, wholeWord: false, matchCase: false },
    { id: 'slop-9', label: 'maybe, just maybe', find: 'maybe,? just maybe', replace: '', regex: true, wholeWord: false, matchCase: false },
    { id: 'slop-10', label: 'predatory', find: 'predatory', replace: '', regex: false, wholeWord: true, matchCase: false },
]);

const MAX_SLOP_ITEMS = 120;
const MAX_FIELD_LEN = 300;

let dataDir = '';
let journal = null;
let logLine = () => {};

export function init(opts = {}) {
    if (opts.userData) {
        dataDir = path.join(opts.userData, 'plus');
        journal = openJournal(path.join(dataDir, 'chatfind-journal'));
    }
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
}

function slopFile() {
    if (!dataDir) return '';
    return path.join(dataDir, 'slop.json');
}

function cleanItem(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    const find = String(raw.find ?? '').slice(0, MAX_FIELD_LEN);
    if (!find.trim()) return null;
    const replace = String(raw.replace ?? '').slice(0, MAX_FIELD_LEN);
    const label = String(raw.label ?? find).trim().slice(0, 64) || find.slice(0, 64);
    const id = typeof raw.id === 'string' && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : `slop-${Date.now().toString(36)}-${idx}`;
    return {
        id,
        label,
        find,
        replace,
        regex: raw.regex === true,
        wholeWord: raw.wholeWord === true,
        matchCase: raw.matchCase === true,
    };
}

export function cleanSlopList(raw) {
    if (!Array.isArray(raw)) return DEFAULT_SLOP.map(x => ({ ...x }));
    const out = [];
    const seen = new Set();
    for (let i = 0; i < raw.length && out.length < MAX_SLOP_ITEMS; i++) {
        const item = cleanItem(raw[i], i);
        if (!item) continue;
        const key = `${item.find}\0${item.regex ? 1 : 0}\0${item.wholeWord ? 1 : 0}\0${item.matchCase ? 1 : 0}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(item);
    }
    return out;
}

export function loadSlop() {
    const file = slopFile();
    if (!file || !fs.existsSync(file)) return { items: DEFAULT_SLOP.map(x => ({ ...x })) };
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        const list = Array.isArray(parsed) ? parsed : parsed?.items;
        return { items: cleanSlopList(list) };
    } catch (err) {
        logLine(`chatfind slop read fallback: ${err && err.message || err}`);
        return { items: DEFAULT_SLOP.map(x => ({ ...x })) };
    }
}

function writeAtomic(file, payload) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, file);
}

export function saveSlop(rawItems) {
    const items = cleanSlopList(rawItems);
    const file = slopFile();
    if (file) {
        try {
            writeAtomic(file, { version: 1, items });
        } catch (err) {
            logLine(`ERROR: chatfind slop save: ${err && err.message || err}`);
            return { error: String(err && err.message || err).slice(0, 180), items };
        }
    }
    return { items };
}

export function resetSlop() {
    const items = DEFAULT_SLOP.map(x => ({ ...x }));
    const file = slopFile();
    if (file) {
        try {
            writeAtomic(file, { version: 1, items });
        } catch (err) {
            logLine(`ERROR: chatfind slop reset: ${err && err.message || err}`);
        }
    }
    return { items };
}

// Resolves a relative chat file inside <stFolder>/data/<user>/<chatRel>.
// Checks default-user first, then scans direct user folders under data/.
export function resolveChatFile(stFolder, chatRel, userHandle = 'default-user') {
    if (!stFolder || typeof chatRel !== 'string' || !chatRel.trim()) return null;
    const cleanRel = chatRel.replace(/\\/g, '/').replace(/^\/+/, '');
    if (cleanRel.includes('..') || !cleanRel.endsWith('.jsonl')) return null;
    if (!cleanRel.startsWith('chats/') && !cleanRel.startsWith('group chats/')) return null;

    const tryHandle = h => {
        if (!/^[\w.-]{1,64}$/.test(String(h || ''))) return null;
        const rel = `data/${h}/${cleanRel}`;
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
    } catch { /* no data dir */ }
    return null;
}

export async function backupBegin({ folder, chatRel, userHandle, meta = {} } = {}) {
    if (!journal) return { id: null, skipped: 'no-journal' };
    if (!folder) return { id: null, skipped: 'remote' };
    const rel = resolveChatFile(folder, chatRel, userHandle);
    if (!rel) return { id: null, skipped: 'file-not-found' };
    try {
        const id = await journal.record({
            folder,
            kind: 'plus-chat-replace',
            target: {
                chatId: String(meta.chatId || '').slice(0, 200),
                find: String(meta.find || '').slice(0, 200),
                replace: String(meta.replace || '').slice(0, 200),
                count: Number(meta.count) || 0,
            },
            before: null,
            after: null,
            files: [rel],
        });
        try { journal.prune({ days: 14, keep: 60 }); } catch { /* ignore prune errors */ }
        return { id, rel };
    } catch (err) {
        logLine(`ERROR: chatfind backupBegin: ${err && err.message || err}`);
        return { error: String(err && err.message || err).slice(0, 200) };
    }
}

export async function backupFinish(id) {
    if (!journal || !id) return { ok: false };
    try {
        await journal.finish(String(id));
        return { ok: true };
    } catch (err) {
        logLine(`ERROR: chatfind backupFinish: ${err && err.message || err}`);
        return { ok: false, error: String(err && err.message || err).slice(0, 200) };
    }
}
