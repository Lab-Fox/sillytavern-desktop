// plusintuitive.js — SillyTavern+ Batch 17B: Intuitive UI edge-reveal config store.
// Stored under <userData>/plus/intuitive.json; never writes inside SillyTavern.
import fs from 'fs';
import path from 'path';

export const VALID_TARGETS = Object.freeze([
    'off',
    'presets',
    'characters',
    'quickhud',
    'chats',
    'strip',
    'persona',
    'connection',
    'formatting',
    'lorebooks',
    'extensions',
    'background',
    'settings',
]);

const TARGET_SET = new Set(VALID_TARGETS);

export const DEFAULT_CONFIG = Object.freeze({
    edges: Object.freeze({
        left: 'presets',
        right: 'characters',
        top: 'quickhud',
    }),
    dwellMs: 120,
    graceMs: 280,
    thicknessPx: 8,
    cornerDeadzonePx: 64,
    showHints: true,
    keepOpenWhileTyping: true,
    autoHideChrome: false,
});

let filePath = '';
let logLine = () => {};
let cache = null;

function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanTarget(val, fallback) {
    const s = typeof val === 'string' ? val.trim() : '';
    return TARGET_SET.has(s) ? s : fallback;
}

export function cleanConfig(raw, base = DEFAULT_CONFIG) {
    const b = base && typeof base === 'object' ? base : DEFAULT_CONFIG;
    const bEdges = b.edges && typeof b.edges === 'object' ? b.edges : DEFAULT_CONFIG.edges;
    const r = raw && typeof raw === 'object' ? raw : {};
    const rEdges = r.edges && typeof r.edges === 'object' ? r.edges : {};
    return {
        edges: {
            left: cleanTarget(rEdges.left, cleanTarget(bEdges.left, DEFAULT_CONFIG.edges.left)),
            right: cleanTarget(rEdges.right, cleanTarget(bEdges.right, DEFAULT_CONFIG.edges.right)),
            top: cleanTarget(rEdges.top, cleanTarget(bEdges.top, DEFAULT_CONFIG.edges.top)),
        },
        dwellMs: clampInt('dwellMs' in r ? r.dwellMs : b.dwellMs, 0, 400, DEFAULT_CONFIG.dwellMs),
        graceMs: clampInt('graceMs' in r ? r.graceMs : b.graceMs, 150, 600, DEFAULT_CONFIG.graceMs),
        thicknessPx: clampInt('thicknessPx' in r ? r.thicknessPx : b.thicknessPx, 4, 16, DEFAULT_CONFIG.thicknessPx),
        cornerDeadzonePx: clampInt('cornerDeadzonePx' in r ? r.cornerDeadzonePx : b.cornerDeadzonePx, 24, 140, DEFAULT_CONFIG.cornerDeadzonePx),
        showHints: 'showHints' in r ? Boolean(r.showHints) : Boolean(b.showHints ?? DEFAULT_CONFIG.showHints),
        keepOpenWhileTyping: 'keepOpenWhileTyping' in r ? Boolean(r.keepOpenWhileTyping) : Boolean(b.keepOpenWhileTyping ?? DEFAULT_CONFIG.keepOpenWhileTyping),
        autoHideChrome: 'autoHideChrome' in r ? Boolean(r.autoHideChrome) : Boolean(b.autoHideChrome ?? DEFAULT_CONFIG.autoHideChrome),
    };
}

function cloneCfg(c) {
    return {
        ...c,
        edges: { ...c.edges },
    };
}

export function init(opts = {}) {
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
    filePath = opts.userData ? path.join(opts.userData, 'plus', 'intuitive.json') : '';
    cache = null;
}

function readDisk() {
    if (!filePath) return cleanConfig(null);
    try {
        if (!fs.existsSync(filePath)) return cleanConfig(null);
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return cleanConfig(parsed);
    } catch (e) {
        logLine(`Intuitive UI config could not be read, using defaults: ${e && e.message || e}`);
        return cleanConfig(null);
    }
}

function writeDisk(cfg) {
    if (!filePath) return;
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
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
