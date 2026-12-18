// perfmode.js - Performance modes (Batch 13): Off / Auto / High / Custom.
//
// resolve(choice, pc, opts) is pure: it turns this PC's facts (cores, memory,
// graphics card, library size) and the user's choice into what SillyTavern
// gets. detect() gathers those facts (cores, memory, graphics card through
// pccheck.js, and the size of the card/preset library when the folder is
// known). serverArgs(), serverEnv() and appSwitches() turn a resolved profile
// into the few switches, variables and app flags the app applies.
//
// Off means off: no page parts, no zip change, no server flag, no priority.
// The values follow the table in the 2026-12-17 plan (Batch 13).
import os from 'os';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import * as pccheck from './pccheck.js';

const require = createRequire(import.meta.url);
const GI = 1024 ** 3;

export const MODES = ['off', 'auto', 'high', 'custom'];
export const PRIORITIES = ['normal', 'above normal', 'high'];
export const FREE_MEMORY_FLOOR_GB = 4;
export const MEMORY_CACHE_MIN_MB = 100;
export const MEMORY_CACHE_MAX_MB = 2048;
export const AUTO_CACHE_MAX_MB = 500;
export const HIGH_CACHE_MB = 1024;
export const OFF_CACHE_MB = 100;
export const HEAP_MIN_MB = 1024;
export const HIGH_HEAP_MAX_MB = 8192;
export const CUSTOM_CACHE_DEFAULT_MB = 200;
export const CUSTOM_HEAP_DEFAULT_MB = 2048;

const P = os.constants?.priority || {};
const PRIORITY_VALUE = {
    normal: Number.isFinite(P.PRIORITY_NORMAL) ? P.PRIORITY_NORMAL : 0,
    'above normal': Number.isFinite(P.PRIORITY_ABOVE_NORMAL) ? P.PRIORITY_ABOVE_NORMAL : -7,
    high: Number.isFinite(P.PRIORITY_HIGH) ? P.PRIORITY_HIGH : -14,
};

export function priorityValue(name) {
    const key = String(name || '').toLowerCase();
    return PRIORITY_VALUE[key] ?? PRIORITY_VALUE.normal;
}

// Processes may run on logical processors 0 .. cores-1.
export function affinityMask(cores) {
    const n = Math.max(1, Math.min(64, Math.floor(Number(cores) || 1)));
    return (1n << BigInt(n)) - 1n;
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const int = (v, d) => (Number.isFinite(Number(v)) ? Math.floor(Number(v)) : d);

function normalizeMode(choice) {
    const c = typeof choice === 'string' ? { mode: choice } : (choice && typeof choice === 'object' ? choice : {});
    const mode = String(c.mode || 'auto').toLowerCase();
    return { mode: MODES.includes(mode) ? mode : 'auto', custom: c.custom && typeof c.custom === 'object' ? c.custom : {} };
}

function normalizePc(pc = {}) {
    const threads = Math.max(1, int(pc.threads ?? pc.cores, 1));
    const cores = Math.max(1, int(pc.cores, threads));
    const ramGB = Math.max(0.5, Number(pc.ramGB) || 8);
    const freeGB = Number.isFinite(Number(pc.freeGB)) ? Math.max(0, Number(pc.freeGB)) : ramGB;
    const libraryMB = Math.max(0, Number(pc.libraryMB) || 0);
    return { ...pc, cores, threads, ramGB, freeGB, libraryMB };
}

// What gets saved: a valid shape with only known custom keys and right types.
export function cleanChoice(choice) {
    const { mode, custom } = normalizeMode(choice);
    const out = {};
    for (const k of ['smooth', 'nozip', 'keepReady', 'gpu']) {
        if (typeof custom[k] === 'boolean') out[k] = custom[k];
    }
    for (const k of ['memoryCacheMB', 'cores', 'maxOldSpaceMB']) {
        if (Number.isFinite(Number(custom[k]))) out[k] = int(custom[k], 0);
    }
    const prio = String(custom.priority || '').toLowerCase();
    if (PRIORITIES.includes(prio)) out.priority = prio;
    return { mode, custom: out };
}

// The lowest allowed heap and the highest custom heap (three quarters of RAM,
// never below 1 GB).
export function limits(pc = {}) {
    const p = normalizePc(pc);
    const heapMaxMB = Math.max(HEAP_MIN_MB, Math.floor(p.ramGB * 1024 * 0.75));
    return {
        coresMin: 1,
        coresMax: p.threads,
        threads: p.threads,
        cores: p.cores,
        ramGB: p.ramGB,
        freeGB: p.freeGB,
        cacheMinMB: MEMORY_CACHE_MIN_MB,
        cacheMaxMB: MEMORY_CACHE_MAX_MB,
        heapMinMB: HEAP_MIN_MB,
        heapMaxMB,
        priorities: [...PRIORITIES],
    };
}

function autoCacheMB(libraryMB, freeGB) {
    // More cards -> a bigger cache, in 100 MB steps from 100 to 500 MB; and
    // never more than a tenth of what is free (100 MB floor).
    const want = Math.min(AUTO_CACHE_MAX_MB, 100 + Math.floor(libraryMB / 250) * 100);
    const room = Math.max(MEMORY_CACHE_MIN_MB, Math.floor(freeGB * 100));
    const v = Math.min(want, room, AUTO_CACHE_MAX_MB);
    return Math.max(MEMORY_CACHE_MIN_MB, Math.floor(v / 50) * 50);
}

function autoHeapMB(libraryMB, ramGB) {
    // Node's own default, unless the library is very big (1 GB+).
    if (libraryMB < 1000) return null;
    return Math.min(4096, Math.max(2048, Math.floor(ramGB * 512)));
}

function highHeapMB(ramGB) {
    // 8 GB or half the memory, whichever is less.
    return Math.max(HEAP_MIN_MB, Math.min(HIGH_HEAP_MAX_MB, Math.floor(ramGB * 512)));
}

export function resolve(choice, pc = {}, opts = {}) {
    const p = normalizePc(pc);
    const { mode, custom } = normalizeMode(choice);
    const allCores = p.threads;
    const lim = limits(p);

    if (mode === 'off') {
        return profile('off', p, {
            smooth: false, nozip: false, keepReady: false,
            memoryCacheMB: OFF_CACHE_MB, priority: 'normal', cores: allCores, maxOldSpaceMB: null, gpu: true,
        });
    }
    if (mode === 'auto') {
        return profile('auto', p, {
            smooth: true, nozip: true, keepReady: opts.autoStart === true,
            memoryCacheMB: autoCacheMB(p.libraryMB, p.freeGB), priority: 'normal', cores: allCores,
            maxOldSpaceMB: autoHeapMB(p.libraryMB, p.ramGB), gpu: true,
        });
    }
    if (mode === 'high') {
        return profile('high', p, {
            smooth: true, nozip: true, keepReady: true,
            memoryCacheMB: HIGH_CACHE_MB, priority: 'above normal', cores: allCores,
            maxOldSpaceMB: highHeapMB(p.ramGB), gpu: true,
        });
    }
    // Custom: every switch is the user's, within what this PC can do.
    const prio = PRIORITIES.includes(String(custom.priority || '').toLowerCase())
        ? String(custom.priority).toLowerCase() : 'normal';
    return profile('custom', p, {
        smooth: custom.smooth !== false,
        nozip: custom.nozip !== false,
        keepReady: custom.keepReady === true,
        memoryCacheMB: clamp(int(custom.memoryCacheMB, CUSTOM_CACHE_DEFAULT_MB), lim.cacheMinMB, lim.cacheMaxMB),
        priority: prio,
        cores: clamp(int(custom.cores, lim.coresMax), lim.coresMin, lim.coresMax),
        maxOldSpaceMB: clamp(int(custom.maxOldSpaceMB, CUSTOM_HEAP_DEFAULT_MB), lim.heapMinMB, lim.heapMaxMB),
        gpu: custom.gpu !== false,
    });
}

function profile(mode, pc, v) {
    return {
        mode,
        smooth: !!v.smooth,
        nozip: !!v.nozip,
        keepReady: !!v.keepReady,
        memoryCacheMB: v.memoryCacheMB,
        priority: v.priority,
        priorityValue: priorityValue(v.priority),
        cores: v.cores,
        threads: pc.threads,
        maxOldSpaceMB: v.maxOldSpaceMB,
        gpu: !!v.gpu,
    };
}

// All four modes for the menu; opts.autoStart decides Auto's kept-ready row.
export function profiles(choice, pc, opts = {}) {
    const c = typeof choice === 'string' ? { mode: choice } : (choice || {});
    const norm = normalizeMode(c);
    const res = {};
    for (const mode of MODES) res[mode] = resolve({ mode, custom: norm.custom }, pc, opts);
    return res;
}

// Server settings. The env format is SillyTavern's own (e.g. "100mb").
export function serverEnv(profile) {
    return { SILLYTAVERN_PERFORMANCE_MEMORYCACHECAPACITY: `${profile.memoryCacheMB}mb` };
}

export function serverArgs(profile) {
    return profile?.maxOldSpaceMB ? [`--max-old-space-size=${profile.maxOldSpaceMB}`] : [];
}

export function appSwitches(profile) {
    return profile?.gpu === false ? ['--disable-gpu'] : [];
}

// One line for the log: what the server was started with.
export function describe(profile, applied = {}) {
    if (!profile) return '';
    const limit = profile.maxOldSpaceMB ? `${profile.maxOldSpaceMB} MB` : "Node's own";
    const parts = [
        `cache ${profile.memoryCacheMB} MB`,
        `memory limit ${limit}`,
        `priority ${profile.priority}`,
        `${profile.cores} core${profile.cores === 1 ? '' : 's'}`,
    ];
    if (profile.keepReady) parts.push('kept ready');
    if (profile.gpu === false) parts.push('graphics card off');
    return `Performance: ${profile.mode} - ${parts.join(', ')}`;
}

// True when the app should ask for unzipped answers from its own server.
export function nozipOn(choice) {
    const { mode, custom } = normalizeMode(choice);
    if (mode === 'off') return false;
    if (mode === 'custom') return custom.nozip !== false;
    return true;
}

// ---------- applying priority and processor cores to a server process ----------
function win32SetAffinity(pid, mask) {
    const koffi = require('koffi');
    const kernel32 = koffi.load('kernel32.dll');
    const OpenProcess = kernel32.func('void* __stdcall OpenProcess(uint access, int inherit, uint pid)');
    const SetProcessAffinityMask = kernel32.func('int __stdcall SetProcessAffinityMask(void* h, uintptr mask)');
    const CloseHandle = kernel32.func('int __stdcall CloseHandle(void* h)');
    // PROCESS_SET_INFORMATION | PROCESS_QUERY_INFORMATION
    const h = OpenProcess(0x0200 | 0x1000, 0, pid);
    if (!h) throw new Error('OpenProcess failed');
    try {
        if (!SetProcessAffinityMask(h, BigInt(mask))) throw new Error('SetProcessAffinityMask failed');
    } finally {
        try { CloseHandle(h); } catch { /* already gone */ }
    }
}

// Sets the server process's priority and (for Custom with fewer cores) its
// affinity mask. System calls that fail are reported, never thrown.
export function applyProcess(pid, profile, deps = {}) {
    if (!pid || !profile) return { priority: false, affinity: false };
    const setPriority = deps.setPriority || ((p, v) => os.setPriority(p, v));
    const setAffinity = deps.setAffinity || win32SetAffinity;
    let priority = false, affinity = false;
    if (profile.priorityValue !== PRIORITY_VALUE.normal) {
        try { setPriority(pid, profile.priorityValue); priority = true; } catch { priority = false; }
    }
    const threads = profile.threads || profile.cores;
    if (profile.cores > 0 && profile.cores < threads) {
        try { setAffinity(pid, affinityMask(profile.cores)); affinity = true; } catch { affinity = false; }
    }
    return { priority, affinity };
}

// ---------- this PC ----------
export function shortGpuName(name) {
    return String(name || '')
        .replace(/\s*\((R|TM|C)\)\s*/gi, ' ')
        .replace(/^(NVIDIA\s+)?(GeForce\s+)?/i, m => (/nvidia|geforce/i.test(m) ? '' : m))
        .replace(/^AMD\s+(Radeon\s+)?/i, '')
        .replace(/^Intel\s+(Corporation\s+)?/i, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function primaryGpu(gpus) {
    const list = (Array.isArray(gpus) ? gpus : []).filter(Boolean);
    const card = list.find(g => !g.integrated && Number(g.vramGB) > 0)
        || list.find(g => !g.integrated) || list[0];
    return card ? { ...card, short: shortGpuName(card.name) } : null;
}

export function pcLine(pc = {}) {
    const p = normalizePc(pc);
    const cores = `${p.cores} core${p.cores === 1 ? '' : 's'}`;
    const ram = `${Math.round(p.ramGB)} GB`;
    const gpu = p.gpu?.short || (p.gpu?.name ? shortGpuName(p.gpu.name) : '');
    return `${cores}, ${ram}, ${gpu || 'no graphics card'}`;
}

let physicalCache = null;
function physicalCores(threads) {
    if (physicalCache != null) return Promise.resolve(physicalCache);
    return new Promise(resolve => {
        const done = n => resolve(physicalCache = Math.max(1, Math.min(threads, int(n, 0) || Math.max(1, Math.ceil(threads / 2)))));
        if (process.platform !== 'win32') return done(0);
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
            '(Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfCores -Sum).Sum'],
        { windowsHide: true, timeout: 5000 }, (err, stdout) => done(err ? 0 : stdout.trim()));
    });
}

// What SillyTavern keeps in the folders people call "the library": cards,
// presets and lorebooks (not chats or backups).
const LIBRARY_DIRS = /^(characters|worlds|context|themes|.* Settings)$/i;
function dirBytes(dir) {
    let sum = 0;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
    for (const e of entries) {
        const full = path.join(dir, e.name);
        try {
            if (e.isDirectory()) sum += dirBytes(full);
            else if (e.isFile()) sum += fs.statSync(full).size;
        } catch { /* vanished or unreadable */ }
    }
    return sum;
}

export function libraryBytes(stRoot) {
    if (!stRoot) return 0;
    const data = path.join(stRoot, 'data');
    let sum = 0;
    let users = [];
    try { users = fs.readdirSync(data, { withFileTypes: true }).filter(e => e.isDirectory()); } catch { return 0; }
    for (const u of users) {
        let dirs = [];
        try { dirs = fs.readdirSync(path.join(data, u.name), { withFileTypes: true }).filter(e => e.isDirectory()); } catch { continue; }
        for (const d of dirs) {
            if (LIBRARY_DIRS.test(d.name)) sum += dirBytes(path.join(data, u.name, d.name));
        }
    }
    return sum;
}

export async function detect(opts = {}) {
    const threads = Math.max(1, int(opts.threads ?? os.cpus().length, 1));
    const cores = opts.cores != null ? Math.max(1, int(opts.cores, threads)) : await physicalCores(threads);
    const ramGB = opts.ramGB != null ? Number(opts.ramGB) : Math.round((os.totalmem() / GI) * 10) / 10;
    const freeGB = opts.freeGB != null ? Number(opts.freeGB) : Math.round((os.freemem() / GI) * 10) / 10;
    const gpus = opts.gpus ?? await pccheck.gpus({ fresh: !!opts.fresh });
    const libraryMB = opts.libraryMB != null
        ? Math.max(0, Number(opts.libraryMB))
        : (opts.stRoot ? Math.round(libraryBytes(opts.stRoot) / 1024 ** 2) : 0);
    return {
        cores, threads, ramGB, freeGB, gpus: Array.isArray(gpus) ? gpus : [],
        gpu: primaryGpu(gpus), libraryMB,
    };
}

export default { detect, resolve, profiles, limits, serverArgs, serverEnv, appSwitches, applyProcess, nozipOn, pcLine, cleanChoice, describe };
