// pluswheel.js — SillyTavern+ Batch 17C: Hold-RMB Customizable Radial Pie Wheel store.
// Stored under <userData>/plus/wheel.json; never writes inside SillyTavern.
import fs from 'fs';
import path from 'path';

export const ACTION_CATALOG = Object.freeze([
    { id: 'find', label: 'Search', icon: 'fa-magnifying-glass', group: 'Quick Actions' },
    { id: 'chatSearch', label: 'Words in chat', icon: 'fa-search', group: 'Quick Actions' },
    { id: 'presetPicker', label: 'Presets', icon: 'fa-sliders', group: 'Quick Actions' },
    { id: 'promptStudio', label: 'Prompts', icon: 'fa-diagram-project', group: 'Quick Actions' },
    { id: 'scrollOrZen', label: 'End / Focus', icon: 'fa-arrows-up-down', group: 'Quick Actions' },
    { id: 'zen', label: 'Focus', icon: 'fa-expand', group: 'Quick Actions' },
    { id: 'contextInspector', label: 'Context', icon: 'fa-gauge-high', group: 'Quick Actions' },
    { id: 'askMode', label: 'Ask Mode', icon: 'fa-circle-question', group: 'Quick Actions' },
    { id: 'newChat', label: 'New Chat', icon: 'fa-plus', group: 'Quick Actions' },
    { id: 'wheelCustom', label: 'Edit Wheel', icon: 'fa-gear', group: 'Quick Actions' },
    { id: 'characters', label: 'Characters', icon: 'fa-address-book', group: 'Drawers' },
    { id: 'persona', label: 'Persona', icon: 'fa-face-smile', group: 'Drawers' },
    { id: 'connection', label: 'Connection', icon: 'fa-plug-circle-exclamation', group: 'Drawers' },
    { id: 'presets', label: 'AI Config', icon: 'fa-sliders', group: 'Drawers' },
    { id: 'formatting', label: 'Formatting', icon: 'fa-font', group: 'Drawers' },
    { id: 'lorebooks', label: 'Lorebooks', icon: 'fa-book-atlas', group: 'Drawers' },
    { id: 'extensions', label: 'Extensions', icon: 'fa-cubes', group: 'Drawers' },
    { id: 'background', label: 'Background', icon: 'fa-panorama', group: 'Drawers' },
    { id: 'settings', label: 'Settings', icon: 'fa-user-gear', group: 'Drawers' },
    { id: 'switchPreset', label: 'Use Preset', icon: 'fa-star', group: 'Switch / Insert', needsArg: true },
    { id: 'switchPersona', label: 'Use Persona', icon: 'fa-user', group: 'Switch / Insert', needsArg: true },
    { id: 'switchProfile', label: 'Use Profile', icon: 'fa-plug', group: 'Switch / Insert', needsArg: true },
    { id: 'toggleLorebook', label: 'Toggle Lore', icon: 'fa-book', group: 'Switch / Insert', needsArg: true },
    { id: 'insertCommand', label: 'Insert /cmd', icon: 'fa-terminal', group: 'Switch / Insert', needsArg: true },
    { id: 'empty', label: 'Empty', icon: 'fa-ban', group: 'Other' },
]);

const ACTION_MAP = new Map(ACTION_CATALOG.map(a => [a.id, a]));
const ICON_RE = /^fa-[a-z0-9-]+$/;

export const DEFAULT_SLICES = Object.freeze([
    Object.freeze({ action: 'find', label: 'Search', icon: 'fa-magnifying-glass', arg: '' }),
    Object.freeze({ action: 'chatSearch', label: 'Words in chat', icon: 'fa-search', arg: '' }),
    Object.freeze({ action: 'presetPicker', label: 'Presets', icon: 'fa-sliders', arg: '' }),
    Object.freeze({ action: 'promptStudio', label: 'Prompts', icon: 'fa-diagram-project', arg: '' }),
    Object.freeze({ action: 'scrollOrZen', label: 'End / Focus', icon: 'fa-arrows-up-down', arg: '' }),
    Object.freeze({ action: 'lorebooks', label: 'Lorebooks', icon: 'fa-book-atlas', arg: '' }),
    Object.freeze({ action: 'askMode', label: 'Ask Mode', icon: 'fa-circle-question', arg: '' }),
    Object.freeze({ action: 'characters', label: 'Characters', icon: 'fa-address-book', arg: '' }),
]);

export const DEFAULT_CONFIG = Object.freeze({
    sliceCount: 8,
    holdMs: 220,
    deadzonePx: 28,
    allowInInputs: false,
    slices: DEFAULT_SLICES,
});

let filePath = '';
let logLine = () => {};
let cache = null;

function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanSliceCount(val, fallback) {
    const n = Number(val);
    if (n === 4 || n === 6 || n === 8) return n;
    return fallback;
}

// What is gone (Batch 26) and what took its place; and the names from before, unless somebody wrote their own.
const NOW = { toggleBasic: 'lorebooks', intuitiveCustom: 'zen' }, OLD_NAMES = new Set(['End / Zen', 'Zen Mode']);
function renew(r) {
    const act = typeof r.action === 'string' ? r.action.trim() : '', def = ACTION_MAP.get(NOW[act] || act);
    return def && (NOW[act] || OLD_NAMES.has(r.label)) ? { ...r, action: def.id, label: def.label, icon: NOW[act] ? def.icon : r.icon } : r;
}
function cleanSlice(raw, fallback) {
    const fb = fallback || DEFAULT_SLICES[0];
    const r = renew(raw && typeof raw === 'object' ? raw : {});
    const actId = typeof r.action === 'string' && ACTION_MAP.has(r.action.trim()) ? r.action.trim() : fb.action;
    const def = ACTION_MAP.get(actId) || ACTION_MAP.get('empty');
    const rawLbl = typeof r.label === 'string' ? r.label.trim().slice(0, 28) : '';
    const label = rawLbl || (actId === fb.action ? fb.label : def.label);
    const rawIcon = typeof r.icon === 'string' ? r.icon.trim() : '';
    const icon = ICON_RE.test(rawIcon) ? rawIcon : (actId === fb.action ? fb.icon : def.icon);
    const arg = typeof r.arg === 'string' ? r.arg.trim().slice(0, 160) : (actId === fb.action ? String(fb.arg || '') : '');
    return { action: actId, label, icon, arg };
}

export function cleanConfig(raw, base = DEFAULT_CONFIG) {
    const b = base && typeof base === 'object' ? base : DEFAULT_CONFIG;
    const r = raw && typeof raw === 'object' ? raw : {};
    const baseSlices = Array.isArray(b.slices) && b.slices.length ? b.slices : DEFAULT_SLICES;
    const rawSlices = Array.isArray(r.slices) ? r.slices : null;
    const slices = [];
    for (let i = 0; i < 8; i++) {
        const fb = baseSlices[i] || DEFAULT_SLICES[i];
        slices.push(cleanSlice(rawSlices ? rawSlices[i] : fb, fb));
    }
    return {
        sliceCount: cleanSliceCount('sliceCount' in r ? r.sliceCount : b.sliceCount, DEFAULT_CONFIG.sliceCount),
        holdMs: clampInt('holdMs' in r ? r.holdMs : b.holdMs, 140, 450, DEFAULT_CONFIG.holdMs),
        deadzonePx: clampInt('deadzonePx' in r ? r.deadzonePx : b.deadzonePx, 16, 56, DEFAULT_CONFIG.deadzonePx),
        allowInInputs: 'allowInInputs' in r ? Boolean(r.allowInInputs) : Boolean(b.allowInInputs ?? DEFAULT_CONFIG.allowInInputs),
        slices,
    };
}

function cloneCfg(c) {
    return {
        ...c,
        slices: c.slices.map(s => ({ ...s })),
    };
}

export function init(opts = {}) {
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
    filePath = opts.userData ? path.join(opts.userData, 'plus', 'wheel.json') : '';
    cache = null;
}

function readDisk() {
    if (!filePath) return cleanConfig(null);
    try {
        if (!fs.existsSync(filePath)) return cleanConfig(null);
        return cleanConfig(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } catch (e) {
        logLine(`Radial wheel config could not be read, using defaults: ${e && e.message || e}`);
        return cleanConfig(null);
    }
}

function writeDisk(cfg) {
    if (!filePath) return;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, ...cfg }, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
}

export function load() {
    if (!cache) cache = readDisk();
    return { config: cloneCfg(cache) };
}

export function save(patch) {
    const cur = cache || readDisk();
    const next = cleanConfig(patch, cur);
    cache = next;
    writeDisk(next);
    return { config: cloneCfg(next) };
}

export function reset() {
    const next = cleanConfig(null);
    cache = next;
    writeDisk(next);
    return { config: cloneCfg(next) };
}
