// plusstudio.js — SillyTavern+ Advanced Prompt Studio layout store (Batch 17G).
// Persists node positions, viewport pan/zoom, collapsed states, frames, reroutes,
// and layer visibility atomically in <userData>/plus/prompt-studio.json.
// NEVER writes visual metadata into SillyTavern preset .json files.
import fs from 'fs';
import path from 'path';

const MAX_PRESETS = 250;
const MAX_NODES = 600;
const MAX_FRAMES = 80;
const MAX_REROUTES = 200;
const COLOR_RE = /^#[0-9a-f]{3,8}$/i;

let dataDir = '';
let logLine = () => {};

export function init(opts = {}) {
    if (opts.userData) dataDir = path.join(opts.userData, 'plus');
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
}

function studioFile() {
    return dataDir ? path.join(dataDir, 'prompt-studio.json') : '';
}

function clamp(n, min, max, fb) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fb;
    return Math.max(min, Math.min(max, v));
}

export function cleanStudioState(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};

    const vp = src.viewport && typeof src.viewport === 'object' ? src.viewport : {};
    const viewport = {
        x: Math.round(clamp(vp.x, -50000, 50000, 40)),
        y: Math.round(clamp(vp.y, -50000, 50000, 40)),
        zoom: Math.round(clamp(vp.zoom, 0.25, 2.0, 0.9) * 1000) / 1000,
    };

    const positions = {};
    if (src.positions && typeof src.positions === 'object') {
        let count = 0;
        for (const [id, pos] of Object.entries(src.positions)) {
            if (count >= MAX_NODES) break;
            const key = String(id || '').trim().slice(0, 140);
            if (!key || !pos || typeof pos !== 'object') continue;
            const x = clamp(pos.x, -50000, 50000, null);
            const y = clamp(pos.y, -50000, 50000, null);
            if (x === null || y === null) continue;
            positions[key] = { x: Math.round(x), y: Math.round(y) };
            count++;
        }
    }

    const collapsed = {};
    if (src.collapsed && typeof src.collapsed === 'object') {
        let count = 0;
        for (const [id, v] of Object.entries(src.collapsed)) {
            if (count >= MAX_NODES) break;
            const key = String(id || '').trim().slice(0, 140);
            if (key && v === true) { collapsed[key] = true; count++; }
        }
    }

    const frames = [];
    const seenF = new Set();
    if (Array.isArray(src.frames)) {
        for (let i = 0; i < src.frames.length && frames.length < MAX_FRAMES; i++) {
            const f = src.frames[i];
            if (!f || typeof f !== 'object') continue;
            const name = String(f.name || '').trim().slice(0, 60);
            if (!name) continue;
            const id = typeof f.id === 'string' && /^[\w:-]{1,64}$/.test(f.id)
                ? f.id : `frm-${Date.now().toString(36)}-${i}`;
            if (seenF.has(id)) continue;
            seenF.add(id);
            const color = typeof f.color === 'string' && COLOR_RE.test(f.color.trim()) ? f.color.trim() : '#2a84c2';
            const nodeIds = Array.isArray(f.nodeIds)
                ? [...new Set(f.nodeIds.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 300)
                : [];
            const frame = { id, name, color, collapsed: f.collapsed === true, nodeIds };
            // Its own place, for a section none of whose prompts is in the graph.
            const x = clamp(f.x, -50000, 50000, null), y = clamp(f.y, -50000, 50000, null);
            if (x !== null && y !== null) Object.assign(frame, { x: Math.round(x), y: Math.round(y) });
            frames.push(frame);
        }
    }

    const reroutes = [];
    const seenR = new Set();
    if (Array.isArray(src.reroutes)) {
        for (let i = 0; i < src.reroutes.length && reroutes.length < MAX_REROUTES; i++) {
            const r = src.reroutes[i];
            if (!r || typeof r !== 'object') continue;
            const edgeId = String(r.edgeId || '').trim().slice(0, 220);
            if (!edgeId) continue;
            const id = typeof r.id === 'string' && /^[\w:-]{1,64}$/.test(r.id)
                ? r.id : `rr-${Date.now().toString(36)}-${i}`;
            if (seenR.has(id)) continue;
            seenR.add(id);
            const x = clamp(r.x, -50000, 50000, null);
            const y = clamp(r.y, -50000, 50000, null);
            if (x === null || y === null) continue;
            reroutes.push({ id, edgeId, x: Math.round(x), y: Math.round(y) });
        }
    }

    const lay = src.layers && typeof src.layers === 'object' ? src.layers : {};
    const layers = {
        flow: lay.flow !== false,
        vars: lay.vars !== false,
        context: lay.context !== false,
    };

    return {
        viewport,
        positions,
        collapsed,
        frames,
        reroutes,
        layers,
        hideUnusedSockets: src.hideUnusedSockets === true,
    };
}

function readAll() {
    const file = studioFile();
    if (!file || !fs.existsSync(file)) return { version: 1, byPreset: {} };
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        const byPreset = parsed && typeof parsed.byPreset === 'object' && parsed.byPreset ? parsed.byPreset : {};
        return { version: 1, byPreset };
    } catch (err) {
        logLine(`promptstudio read fallback: ${err && err.message || err}`);
        return { version: 1, byPreset: {} };
    }
}

function writeAtomic(file, payload) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, file);
}

export function loadStudio(presetName) {
    const key = String(presetName || '').trim().slice(0, 160);
    if (!key) return { state: cleanStudioState(null) };
    const all = readAll();
    return { state: cleanStudioState(all.byPreset[key]) };
}

export function saveStudio(presetName, rawState) {
    const key = String(presetName || '').trim().slice(0, 160);
    const state = cleanStudioState(rawState);
    if (!key) return { state };
    const file = studioFile();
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
            logLine(`ERROR: promptstudio save: ${err && err.message || err}`);
            return { error: String(err && err.message || err).slice(0, 180), state };
        }
    }
    return { state };
}

// The preset has another name now: what belongs to it goes along.
export function renameStudio(oldName, newName) {
    const [from, to] = [oldName, newName].map(n => String(n || '').trim().slice(0, 160)), file = studioFile();
    if (!from || !to || from === to || !file) return { ok: true };
    const all = readAll();
    if (!Object.hasOwn(all.byPreset, from)) return { ok: true };
    all.byPreset[to] = all.byPreset[from]; delete all.byPreset[from];
    try { writeAtomic(file, all); return { ok: true }; } catch (err) { logLine(`ERROR: renameStudio: ${err && err.message || err}`); return { error: String(err && err.message || err).slice(0, 180) }; }
}

export function resetStudio(presetName) {
    const key = String(presetName || '').trim().slice(0, 160);
    const state = cleanStudioState(null);
    const file = studioFile();
    if (key && file && fs.existsSync(file)) {
        try {
            const all = readAll();
            delete all.byPreset[key];
            writeAtomic(file, all);
        } catch (err) {
            logLine(`ERROR: promptstudio reset: ${err && err.message || err}`);
            return { error: String(err && err.message || err).slice(0, 180), state };
        }
    }
    return { state };
}
