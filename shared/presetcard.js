// shared/presetcard.js — Pure, zero-dependency Preset Picture Icon & Portable Preset Card codec (Batch 18E).
//
// Formats supported:
//   1) Standard SillyTavern .json preset (100% compatible with regular SillyTavern even when optional
//      SillyTavern+ extras are stored under `extensions.st_desktop_preset`).
//   2) Visual .png Preset Card: a standard PNG image with a `tEXt` chunk (`stpreset\0<base64-utf8-json>`)
//      inserted before IEND — the exact same proven mechanism SillyTavern uses for Character Cards (`chara`).
//
// Works identically in Node.js (unit tests) and in the SillyTavern page (injected by pagekit.js).

import { Tx } from './say.js';
import { onlyShown, pruned } from './versionregex.js';

export const PNG_KEYWORD = 'stpreset';
export const EXT_KEY = 'st_desktop_preset';
export const SCHEMA_VERSION = 1;
export const OPENAI_PROMPT_KEYS = ['prompts', 'prompt_order'];
export const SENSITIVE_FIELDS = ['reverse_proxy', 'proxy_password', 'custom_url', 'custom_include_body', 'custom_exclude_body'];

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

// Precompute IEEE 802.3 CRC32 table once.
const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        t[i] = c >>> 0;
    }
    return t;
})();

export function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

export function isPngBytes(bytes) {
    if (!bytes || bytes.length < 24) return false;
    for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIG[i]) return false;
    return true;
}

export function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(String(str ?? ''));
    if (typeof Buffer !== 'undefined' && typeof btoa !== 'function') {
        return Buffer.from(bytes).toString('base64');
    }
    let bin = '';
    const CHUNK = 8192;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        const slice = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
        bin += String.fromCharCode.apply(null, slice);
    }
    return btoa(bin);
}

export function base64ToUtf8(b64) {
    const clean = String(b64 ?? '').replace(/\s+/g, '');
    if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
        return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.from(clean, 'base64'));
    }
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export function dataUrlToBytes(dataUrl) {
    const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || '').trim());
    if (!m) return null;
    const mime = m[1].toLowerCase();
    const b64 = m[2].replace(/\s+/g, '');
    let bytes;
    if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
        bytes = new Uint8Array(Buffer.from(b64, 'base64'));
    } else {
        const bin = atob(b64);
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    }
    return { mime, bytes };
}

export function bytesToDataUrl(bytes, mime = 'image/png') {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    let b64;
    if (typeof Buffer !== 'undefined' && typeof btoa !== 'function') {
        b64 = Buffer.from(u8).toString('base64');
    } else {
        let bin = '';
        const CHUNK = 8192;
        for (let i = 0; i < u8.length; i += CHUNK) {
            const slice = u8.subarray(i, Math.min(u8.length, i + CHUNK));
            bin += String.fromCharCode.apply(null, slice);
        }
        b64 = btoa(bin);
    }
    return `data:${mime};base64,${b64}`;
}

function readU32BE(bytes, off) {
    return (((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0);
}

function writeU32BE(bytes, off, val) {
    bytes[off] = (val >>> 24) & 0xff;
    bytes[off + 1] = (val >>> 16) & 0xff;
    bytes[off + 2] = (val >>> 8) & 0xff;
    bytes[off + 3] = val & 0xff;
}

function asciiBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0x7f;
    return out;
}

function makeTextChunk(keyword, text) {
    const kw = asciiBytes(keyword);
    const val = asciiBytes(text);
    const dataLen = kw.length + 1 + val.length;
    const chunk = new Uint8Array(12 + dataLen);
    writeU32BE(chunk, 0, dataLen);
    chunk[4] = 0x74; // t
    chunk[5] = 0x45; // E
    chunk[6] = 0x58; // X
    chunk[7] = 0x74; // t
    chunk.set(kw, 8);
    chunk[8 + kw.length] = 0;
    chunk.set(val, 8 + kw.length + 1);
    const crc = crc32(chunk.subarray(4, 8 + dataLen));
    writeU32BE(chunk, 8 + dataLen, crc);
    return chunk;
}

function readChunkType(bytes, off) {
    return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
}

function parsePngChunks(bytes) {
    if (!isPngBytes(bytes)) return null;
    const chunks = [];
    let pos = 8;
    while (pos + 12 <= bytes.length) {
        const len = readU32BE(bytes, pos);
        const type = readChunkType(bytes, pos + 4);
        const end = pos + 12 + len;
        if (len > 0x7fffffff || end > bytes.length) return null;
        chunks.push({ type, start: pos, dataStart: pos + 8, length: len, end });
        pos = end;
        if (type === 'IEND') break;
    }
    if (!chunks.length || chunks[chunks.length - 1].type !== 'IEND') return null;
    return chunks;
}

function textChunkKeyword(bytes, chunk) {
    if (chunk.type !== 'tEXt') return null;
    const max = Math.min(chunk.dataStart + chunk.length, chunk.dataStart + 80);
    for (let i = chunk.dataStart; i < max; i++) {
        if (bytes[i] === 0) {
            let kw = '';
            for (let j = chunk.dataStart; j < i; j++) kw += String.fromCharCode(bytes[j]);
            return { keyword: kw, valueStart: i + 1, valueEnd: chunk.dataStart + chunk.length };
        }
    }
    return null;
}

export function encodePresetPng(pngBytes, payloadObj) {
    const src = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes || 0);
    const chunks = parsePngChunks(src);
    if (!chunks) throw new Error(Tx('Invalid PNG image.'));
    const json = JSON.stringify(payloadObj ?? {});
    const b64 = utf8ToBase64(json);
    const newChunk = makeTextChunk(PNG_KEYWORD, b64);

    // Keep all chunks except any existing stpreset tEXt chunk; insert newChunk right before IEND.
    const kept = [];
    let total = 8;
    for (const c of chunks) {
        if (c.type === 'tEXt') {
            const info = textChunkKeyword(src, c);
            if (info && info.keyword === PNG_KEYWORD) continue;
        }
        if (c.type === 'IEND') {
            kept.push(newChunk);
            total += newChunk.length;
        }
        const slice = src.subarray(c.start, c.end);
        kept.push(slice);
        total += slice.length;
    }
    const out = new Uint8Array(total);
    out.set(PNG_SIG, 0);
    let off = 8;
    for (const part of kept) {
        out.set(part, off);
        off += part.length;
    }
    return out;
}

export function decodePresetPng(pngBytes) {
    const src = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes || 0);
    const chunks = parsePngChunks(src);
    if (!chunks) return { ok: false, hasChunk: false, error: Tx('Not a valid PNG image.') };
    for (const c of chunks) {
        if (c.type !== 'tEXt') continue;
        const info = textChunkKeyword(src, c);
        if (!info || info.keyword !== PNG_KEYWORD) continue;
        let b64 = '';
        const slice = src.subarray(info.valueStart, info.valueEnd);
        const CHUNK = 8192;
        for (let i = 0; i < slice.length; i += CHUNK) {
            b64 += String.fromCharCode.apply(null, slice.subarray(i, Math.min(slice.length, i + CHUNK)));
        }
        try {
            const text = base64ToUtf8(b64);
            const data = JSON.parse(text);
            if (!data || typeof data !== 'object' || Array.isArray(data)) {
                return { ok: false, hasChunk: true, error: Tx('Preset card payload is not a JSON object.') };
            }
            return { ok: true, hasChunk: true, data };
        } catch {
            return { ok: false, hasChunk: true, error: Tx('Preset card JSON could not be decoded.') };
        }
    }
    return { ok: false, hasChunk: false, error: Tx('This PNG does not contain embedded preset card data.') };
}

function deepClone(v) {
    if (v === null || v === undefined || typeof v !== 'object') return v;
    return JSON.parse(JSON.stringify(v));
}

export function stripDesktopExtras(presetObj) {
    if (!presetObj || typeof presetObj !== 'object' || Array.isArray(presetObj)) return {};
    const out = deepClone(presetObj);
    if (out.extensions && typeof out.extensions === 'object' && !Array.isArray(out.extensions)) {
        if (EXT_KEY in out.extensions) {
            delete out.extensions[EXT_KEY];
            if (Object.keys(out.extensions).length === 0) delete out.extensions;
        }
    }
    return out;
}

export function splitOpenAiPreset(presetObj) {
    const clean = stripDesktopExtras(presetObj);
    const samplerData = {};
    const promptData = {};
    for (const [k, v] of Object.entries(clean)) {
        if (OPENAI_PROMPT_KEYS.includes(k)) promptData[k] = v;
        else samplerData[k] = v;
    }
    return { samplerData, promptData };
}

export function detectPresetKind(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const ext = obj.extensions && typeof obj.extensions === 'object' ? obj.extensions[EXT_KEY] : null;
    if (ext && typeof ext.kind === 'string' && ext.kind) return ext.kind;
    if (Array.isArray(obj.prompts) || Array.isArray(obj.prompt_order) || 'openai_max_context' in obj || 'openai_max_tokens' in obj || 'chat_completion_source' in obj) {
        return 'openai';
    }
    if (typeof obj.story_string === 'string') return 'context';
    if (typeof obj.input_sequence === 'string' || typeof obj.output_sequence === 'string') return 'instruct';
    if (typeof obj.prefix === 'string' && typeof obj.suffix === 'string' && 'separator' in obj) return 'reasoning';
    if (typeof obj.content === 'string' && !('temp' in obj) && !('temperature' in obj)) return 'sysprompt';
    if ('temp' in obj || 'rep_pen' in obj || 'top_k' in obj || 'min_p' in obj) return 'textgenerationwebui';
    return null;
}

function cleanExportMeta(meta) {
    if (!meta || typeof meta !== 'object') return null;
    const out = {};
    if (typeof meta.note === 'string' && meta.note.trim()) out.note = meta.note.slice(0, 2000);
    if (meta.star === true) out.star = true;
    if (typeof meta.folderName === 'string' && meta.folderName.trim()) {
        out.folderName = meta.folderName.trim().slice(0, 60);
        if (typeof meta.folderColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(meta.folderColor)) {
            out.folderColor = meta.folderColor;
        }
    }
    return Object.keys(out).length ? out : null;
}

function cleanExportSections(sections) {
    if (!Array.isArray(sections) || !sections.length) return null;
    const out = [];
    for (const s of sections) {
        if (!s || typeof s !== 'object') continue;
        const name = typeof s.name === 'string' ? s.name.trim().slice(0, 80) : '';
        if (!name) continue;
        out.push({
            id: typeof s.id === 'string' ? s.id.slice(0, 48) : '',
            name,
            color: typeof s.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.color) ? s.color : '#2a84c2',
            collapsed: !!s.collapsed,
            promptIds: Array.isArray(s.promptIds) ? s.promptIds.filter(x => typeof x === 'string').slice(0, 500) : [],
        });
    }
    return out.length ? out : null;
}

function cleanExportStudio(studio) {
    if (!studio || typeof studio !== 'object') return null;
    const positions = studio.positions && typeof studio.positions === 'object' ? studio.positions : {};
    const frames = Array.isArray(studio.frames) ? studio.frames : [];
    const reroutes = Array.isArray(studio.reroutes) ? studio.reroutes : [];
    if (!Object.keys(positions).length && !frames.length && !reroutes.length) return null;
    return deepClone({
        positions,
        frames,
        reroutes,
        collapsed: studio.collapsed && typeof studio.collapsed === 'object' ? studio.collapsed : {},
        layers: studio.layers && typeof studio.layers === 'object' ? studio.layers : { flow: true, vars: true, context: true },
        hideUnusedSockets: !!studio.hideUnusedSockets,
        viewport: studio.viewport && typeof studio.viewport === 'object' ? studio.viewport : { x: 40, y: 40, zoom: 0.9 },
    });
}

export function buildExportPackage({
    name = '',
    kind = 'openai',
    presetData = {},
    iconDataUrl = null,
    meta = null,
    sections = null,
    studio = null,
    include = {},
    format = 'json',
} = {}) {
    const inc = {
        settings: include.settings !== false,
        prompts: include.prompts !== false,
        versions: include.versions !== false,
        icon: include.icon !== false,
        meta: include.meta !== false,
        sections: include.sections !== false,
        studio: include.studio !== false,
        sensitive: include.sensitive === true,
    };

    const clean = stripDesktopExtras(presetData);
    if (!inc.sensitive) {
        for (const sf of SENSITIVE_FIELDS) delete clean[sf];
    }
    let out = {};
    if (kind === 'openai') {
        // (nobody shares old texts without knowing it: versions of deleted prompts stay here, the others can)
        if (clean.extensions && Array.isArray(clean.prompts)) clean.extensions = pruned(inc.versions ? clean.extensions : onlyShown(clean.extensions, clean.prompts), clean.prompts);
        const { samplerData, promptData } = splitOpenAiPreset(clean);
        if (inc.settings) Object.assign(out, samplerData);
        if (inc.prompts) Object.assign(out, promptData);
        withPromptParts(inc.prompts ? clean : null, out);
    } else if (inc.settings) {
        out = deepClone(clean);
    }

    const extras = { v: SCHEMA_VERSION, kind: String(kind || 'openai'), name: String(name || '') };
    let hasExtrasPayload = false;

    if (inc.icon) {
        if (format === 'png') {
            extras.iconFromImage = true;
            hasExtrasPayload = true;
        } else if (typeof iconDataUrl === 'string' && /^data:image\/(png|webp|jpeg);base64,/i.test(iconDataUrl)) {
            extras.icon = iconDataUrl;
            hasExtrasPayload = true;
        }
    } else if (format === 'png') {
        extras.iconFromImage = false;
    }
    if (inc.meta) {
        const m = cleanExportMeta(meta);
        if (m) { extras.meta = m; hasExtrasPayload = true; }
    }
    if (kind === 'openai' && inc.sections) {
        const secs = cleanExportSections(sections);
        if (secs) { extras.sections = secs; hasExtrasPayload = true; }
    }
    if (kind === 'openai' && inc.studio) {
        const st = cleanExportStudio(studio);
        if (st) { extras.studio = st; hasExtrasPayload = true; }
    }

    if (hasExtrasPayload || format === 'png') {
        const prevExt = out.extensions && typeof out.extensions === 'object' && !Array.isArray(out.extensions)
            ? deepClone(out.extensions)
            : {};
        prevExt[EXT_KEY] = extras;
        out.extensions = prevExt;
    }

    const isVanillaCompatible = inc.settings || (kind === 'openai' && inc.prompts);
    return { data: out, hasExtras: hasExtrasPayload, isVanillaCompatible };
}

export function inspectImportPackage(rawObj, { filename = '', sourceFormat = 'json', imageDataUrl = null } = {}) {
    if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
        return { ok: false, error: Tx('File does not contain a valid preset JSON object.') };
    }
    const rawExt = rawObj.extensions && typeof rawObj.extensions === 'object' && !Array.isArray(rawObj.extensions)
        ? rawObj.extensions[EXT_KEY]
        : null;
    const extras = rawExt && typeof rawExt === 'object' && !Array.isArray(rawExt) ? deepClone(rawExt) : null;
    const cleanPreset = stripDesktopExtras(rawObj);
    const detectedKind = detectPresetKind(rawObj);

    const stem = String(filename || '').replace(/\.(png|json|settings)$/i, '').trim();
    const inferredName = (typeof extras?.name === 'string' && extras.name.trim())
        || (typeof cleanPreset.name === 'string' && cleanPreset.name.trim())
        || stem
        || 'Imported Preset';

    const cleanKeys = Object.keys(cleanPreset).filter(k => k !== 'extensions');
    const promptKeysPresent = OPENAI_PROMPT_KEYS.some(k => Array.isArray(cleanPreset[k]));
    const samplerKeys = cleanKeys.filter(k => !OPENAI_PROMPT_KEYS.includes(k));
    const hasPrompts = Array.isArray(cleanPreset.prompts) || Array.isArray(cleanPreset.prompt_order);
    const promptCount = Array.isArray(cleanPreset.prompts)
        ? cleanPreset.prompts.filter(p => p && typeof p === 'object' && !p.marker).length
        : 0;
    const hasSettings = detectedKind === 'openai'
        ? samplerKeys.length > 0
        : (cleanKeys.length > 0 && !(cleanKeys.length === 1 && cleanKeys[0] === 'name'));

    let iconUrl = null;
    if (typeof extras?.icon === 'string' && /^data:image\/(png|webp|jpeg);base64,/i.test(extras.icon)) {
        iconUrl = extras.icon;
    } else if (sourceFormat === 'png' && extras?.iconFromImage !== false && typeof imageDataUrl === 'string' && /^data:image\/(png|webp|jpeg);base64,/i.test(imageDataUrl)) {
        iconUrl = imageDataUrl;
    }

    const meta = cleanExportMeta(extras?.meta);
    const sections = cleanExportSections(extras?.sections);
    const studio = cleanExportStudio(extras?.studio);

    const isExtrasOnly = !hasSettings && !hasPrompts && Boolean(iconUrl || meta || sections || studio);
    const hasAnyContent = hasSettings || hasPrompts || Boolean(iconUrl || meta || sections || studio);
    if (!hasAnyContent) {
        return { ok: false, error: Tx('No preset settings, prompts, or SillyTavern+ extras found in this file.') };
    }

    return {
        ok: true,
        sourceFormat,
        name: inferredName,
        detectedKind,
        hasSettings,
        samplerKeyCount: samplerKeys.length,
        hasPrompts: promptKeysPresent && hasPrompts,
        promptCount,
        hasIcon: Boolean(iconUrl),
        iconDataUrl: iconUrl,
        hasMeta: Boolean(meta),
        meta,
        hasSections: Boolean(sections),
        sectionCount: sections ? sections.length : 0,
        sections,
        hasStudio: Boolean(studio),
        studioNodeCount: studio ? Object.keys(studio.positions || {}).length : 0,
        studioFrameCount: studio ? (studio.frames || []).length : 0,
        studio,
        isExtrasOnly,
        cleanPreset,
        extras,
    };
}

// The regexes of a preset belong to its prompts (the formats they draw are written there), and so do the versions of those:
// they come from where the prompts do.
function withPromptParts(from, preset) {
    const ext = { ...(preset.extensions && typeof preset.extensions === 'object' ? preset.extensions : {}) };
    for (const k of ['regex_scripts', 'st_desktop_regex', 'st_desktop_versions', 'st_desktop_apart']) if (from?.extensions?.[k] === undefined) delete ext[k]; else ext[k] = deepClone(from.extensions[k]);
    if (Object.keys(ext).length) preset.extensions = ext; else delete preset.extensions;
    return preset;
}

export function mergePresetForImport({ existingPreset = null, incomingClean = {}, kind = 'openai', include = {} } = {}) {
    const incSettings = include.settings !== false;
    const incPrompts = include.prompts !== false;
    const clean = stripDesktopExtras(incomingClean);
    const base = existingPreset && typeof existingPreset === 'object' ? stripDesktopExtras(existingPreset) : null;

    if (kind === 'openai') {
        if (!incSettings && !incPrompts) return null;
        const { samplerData, promptData } = splitOpenAiPreset(clean);
        if (incSettings && incPrompts) return deepClone(clean);
        if (incSettings && !incPrompts) {
            if (base) {
                const { promptData: basePrompts } = splitOpenAiPreset(base);
                return withPromptParts(base, { ...deepClone(samplerData), ...deepClone(basePrompts) });
            }
            return withPromptParts(null, deepClone(samplerData));
        }
        // !incSettings && incPrompts
        if (base) {
            const { samplerData: baseSampler } = splitOpenAiPreset(base);
            return withPromptParts(clean, { ...deepClone(baseSampler), ...deepClone(promptData) });
        }
        return withPromptParts(clean, deepClone(promptData));
    }

    if (!incSettings) return null;
    return deepClone(clean);
}
