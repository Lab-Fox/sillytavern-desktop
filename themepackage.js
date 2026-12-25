// .sttheme files: a zip with theme.json, optional theme.css (the launcher) and
// bar.css (the SillyTavern window's top bar), and pictures, video and fonts.
// Installed into <userData>/themes/packages/<id>. A zip is someone else's file:
// everything about it is checked before anything is written where it counts.
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import yazl from 'yazl';
import yauzl from 'yauzl';
import { t } from './i18n.js';
import { validate, packagesDir, THEME_API } from './themes.js';
import { TYPES, SCENE_TYPES, safeRel } from './themeroute.js';
import { checkCss } from './themecss.js';

export const EXTENSION = '.sttheme';
export const PREFIX = 'pkg:';
export const DRAFT = 'studio-draft';   // Theme Studio's working folder (themestudio.js)
const MAX_FILE = 50 * 1024 * 1024;
const MAX_UNPACKED = 150 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const MAX_MANIFEST = 256 * 1024;
const MAX_LOGO = 512 * 1024;
const TEXT_FILES = new Set(['theme.json', 'theme.css', 'bar.css', 'readme.md', 'readme.txt', 'license', 'license.txt', 'license.md']);

const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'theme';
// Ids also come from the page: only a plain folder name gets through.
function dirOf(id) {
    const name = id.startsWith(PREFIX) ? id.slice(PREFIX.length) : id;
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(name)) throw new Error(t('This file is not a theme.'));
    return path.join(packagesDir(), name);
}

// The first bytes of each kind of file, so a renamed file isn't taken for a picture.
const SIGNS = {
    '.png': b => b.toString('latin1', 1, 4) === 'PNG', '.apng': b => b.toString('latin1', 1, 4) === 'PNG',
    '.jpg': b => b[0] === 0xff && b[1] === 0xd8, '.jpeg': b => b[0] === 0xff && b[1] === 0xd8,
    '.gif': b => b.toString('latin1', 0, 4) === 'GIF8',
    '.webp': b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
    '.webm': b => b.readUInt32BE(0) === 0x1a45dfa3,
    '.mp4': b => b.toString('latin1', 4, 8) === 'ftyp',
    '.woff2': b => b.toString('latin1', 0, 4) === 'wOF2', '.woff': b => b.toString('latin1', 0, 4) === 'wOFF',
    '.ttf': b => b.readUInt32BE(0) === 0x00010000 || b.toString('latin1', 0, 4) === 'true',
    '.otf': b => b.toString('latin1', 0, 4) === 'OTTO',
    '.svg': b => /<svg[\s>]/i.test(b.toString('utf8')),
};

async function readEntry(zip, entry, max) {
    const stream = await zip.openReadStreamPromise(entry);
    const parts = [];
    let size = 0;
    for await (const chunk of stream) {
        size += chunk.length;
        if (size > max) { stream.destroy(); throw new Error(t('A file in this theme is too large.')); }
        parts.push(chunk);
    }
    return Buffer.concat(parts);
}

// The start of a file, for SIGNS. The first chunk is plenty.
async function headOf(zip, entry) {
    const stream = await zip.openReadStreamPromise(entry);
    for await (const chunk of stream) { stream.destroy(); return chunk; }
    return Buffer.alloc(0);
}

// Names and sizes only; nothing is unpacked yet.
function listEntries(zip) {
    return new Promise((resolve, reject) => {
        const entries = [];
        let total = 0;
        zip.on('error', reject);
        zip.on('end', () => resolve(entries));
        zip.on('entry', entry => {
            if (entries.length >= MAX_ENTRIES) return reject(new Error(t('This theme has too many files.')));
            const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
            if (mode === 0o120000) return reject(new Error(t('This theme contains a link to somewhere else, which isn\'t allowed.')));
            total += entry.uncompressedSize;
            if (total > MAX_UNPACKED) return reject(new Error(t('This theme is too large.')));
            if (!entry.fileName.endsWith('/')) entries.push(entry);
            zip.readEntry();
        });
        zip.readEntry();
    });
}

function openZip(file) {
    return new Promise((resolve, reject) => {
        yauzl.open(file, { lazyEntries: true, autoClose: false, validateEntrySizes: true }, (err, zip) => {
            if (err) return reject(new Error(t('This file is not a theme.')));
            zip.openReadStreamPromise = entry => new Promise((res, rej) => zip.openReadStream(entry, (e, s) => (e ? rej(e) : res(s))));
            resolve(zip);
        });
    });
}

function manifestOf(raw) {
    const base = validate({ ...raw, logo: ['st', 'fox'].includes(raw?.logo) ? raw.logo : 'st' });
    const apiVersion = Number(raw.apiVersion ?? 1);
    if (!Number.isInteger(apiVersion) || apiVersion < 1) throw new Error(t('This theme doesn\'t say which version it was made for.'));
    if (apiVersion > THEME_API) throw new Error(t('This theme needs a newer version of the app.'));
    return {
        ...base, apiVersion,
        version: String(raw.version || '').trim().slice(0, 20),
        description: String(raw.description || '').trim().slice(0, 300),
        logoFile: typeof raw.logo === 'string' && !['st', 'fox'].includes(raw.logo) ? raw.logo : '',
        layers: layersOf(raw),
        options: optionsOf(raw),
        studio: raw.studio ? cleanStudio(raw.studio) : null,
    };
}

// Pictures and video a theme places in the window. All of it ends up as style
// values in the launcher, so each value has to look like what it is.
const SLOTS = ['window', 'sidebar', 'header', 'page', 'console', 'hero'];
const ANCHORS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];
const FITS = ['contain', 'cover', 'fill', 'none'];
const WHEN = ['page', 'server', 'busy', 'update', 'time'];
const SIZE = /^\d{1,4}(\.\d{1,2})?(%|px)$/;
const OFFSET = /^-?\d{1,4}(\.\d{1,2})?(%|px)$/;
const MAX_LAYERS = 24, MAX_VIDEOS = 4;
const VIDEO = new Set(['.webm', '.mp4']);
const isMedia = rel => safeRel(rel) && /^(image|video)\//.test(TYPES[path.extname(rel).toLowerCase()] || '');
const SCENE_PAGE = /^scene\/[\w-]+\.html$/;

function layerOf(raw, i) {
    const bad = what => new Error(t('Layer {n} of this theme has a wrong {what}.', { n: i + 1, what }));
    if (!raw || typeof raw !== 'object') throw bad('entry');
    if (typeof raw.src !== 'string' || !(isMedia(raw.src) || SCENE_PAGE.test(raw.src))) throw bad('src');
    const pick = (key, list, fallback) => {
        const v = raw[key] ?? fallback;
        if (!list.includes(v)) throw bad(key);
        return v;
    };
    const size = (key, re = SIZE) => {
        if (raw[key] == null) return '';
        if (typeof raw[key] !== 'string' || !re.test(raw[key])) throw bad(key);
        return raw[key];
    };
    const opacity = Number(raw.opacity ?? 1);
    if (!(opacity >= 0 && opacity <= 1)) throw bad('opacity');
    const hideBelow = Number(raw.hideBelow ?? 0);
    if (!Number.isInteger(hideBelow) || hideBelow < 0 || hideBelow > 10000) throw bad('hideBelow');
    const when = {};
    for (const [k, v] of Object.entries(raw.when ?? {})) {
        const list = [v].flat();
        if ((!WHEN.includes(k) && !/^opt-[a-z][a-z0-9-]{0,30}$/.test(k)) || !list.length || !list.every(x => typeof x === 'string' && /^[a-z-]{1,20}$/.test(x))) throw bad('when');
        when[k] = list;
    }
    const id = raw.id == null ? `layer-${i + 1}` : String(raw.id);
    if (!/^[a-zA-Z][\w-]{0,39}$/.test(id)) throw bad('id');
    return {
        id, src: raw.src, slot: pick('slot', SLOTS, 'window'), anchor: pick('anchor', ANCHORS, 'center'), fit: pick('fit', FITS, 'contain'), z: pick('z', ['behind', 'above'], 'behind'),
        width: size('width'), height: size('height'), minWidth: size('minWidth'), maxWidth: size('maxWidth'), x: size('x', OFFSET), y: size('y', OFFSET),
        opacity, hideBelow, when, pixelated: raw.pixelated === true, video: VIDEO.has(path.extname(raw.src).toLowerCase()), scene: SCENE_PAGE.test(raw.src),
    };
}

function layersOf(raw) {
    const list = Array.isArray(raw.layers) ? [...raw.layers] : [];
    if (raw.layers != null && !Array.isArray(raw.layers)) throw new Error(t('This theme\'s layers must be a list.'));
    // The whole window, under everything: the usual reason to want a layer.
    if (raw.wallpaper != null) list.unshift({ id: 'wallpaper', src: raw.wallpaper, slot: 'window', fit: 'cover', width: '100%', height: '100%', pixelated: raw.wallpaperPixelated });
    if (list.length > MAX_LAYERS) throw new Error(t('This theme has too many layers.'));
    const layers = list.map(layerOf);
    if (layers.filter(l => l.video).length > MAX_VIDEOS) throw new Error(t('This theme has too many videos.'));
    if (layers.filter(l => l.scene).length > 1) throw new Error(t('A theme can have one scene.'));
    if (new Set(layers.map(l => l.id)).size !== layers.length) throw new Error(t('Two layers of this theme have the same id.'));
    return layers;
}

// Choices a theme offers in Settings. They reach its CSS as <html data-opt-<id>>
// and --opt-<id>, and layers can use them in "when".
const OPTION_ID = /^[a-z][a-z0-9-]{0,30}$/;
const OPTION_VALUE = /^[a-z0-9][a-z0-9-]{0,30}$/;
const UNITS = ['', 'px', '%', 'em', 'rem', 's', 'ms', 'deg', 'vw', 'vh'];
const MAX_OPTIONS = 30, MAX_CHOICES = 30;
const COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const fullColor = c => (c.length === 4 ? `#${[...c.slice(1)].map(x => x + x).join('')}` : c).toLowerCase();
const text = (v, max) => String(v ?? '').trim().slice(0, max);

function optionOf(raw, i) {
    const bad = what => new Error(t('Option {n} of this theme has a wrong {what}.', { n: i + 1, what }));
    if (!raw || typeof raw !== 'object') throw bad('entry');
    if (typeof raw.id !== 'string' || !OPTION_ID.test(raw.id)) throw bad('id');
    const label = text(raw.label, 60);
    if (!label) throw bad('label');
    const o = { id: raw.id, type: raw.type, label, description: text(raw.description, 200) };
    if (raw.type === 'toggle') {
        if (typeof (raw.default ?? false) !== 'boolean') throw bad('default');
        return { ...o, default: raw.default ?? false };
    }
    if (raw.type === 'select') {
        if (!Array.isArray(raw.choices) || raw.choices.length < 2 || raw.choices.length > MAX_CHOICES) throw bad('choices');
        const choices = raw.choices.map(c => ({ value: c?.value, label: text(c?.label, 60) }));
        if (choices.some(c => typeof c.value !== 'string' || !OPTION_VALUE.test(c.value) || !c.label)) throw bad('choices');
        if (new Set(choices.map(c => c.value)).size !== choices.length) throw bad('choices');
        const value = raw.default ?? choices[0].value;
        if (!choices.some(c => c.value === value)) throw bad('default');
        return { ...o, choices, default: value };
    }
    if (raw.type === 'slider') {
        const [min, max, step, value] = [raw.min, raw.max, raw.step ?? 1, raw.default ?? raw.min].map(Number);
        if (![min, max, step, value].every(Number.isFinite) || min >= max || step <= 0 || Math.abs(min) > 1e6 || Math.abs(max) > 1e6) throw bad('range');
        if (value < min || value > max) throw bad('default');
        const unit = raw.unit ?? '';
        if (!UNITS.includes(unit)) throw bad('unit');
        return { ...o, min, max, step, unit, default: value };
    }
    if (raw.type === 'color') {
        if (typeof raw.default !== 'string' || !COLOR.test(raw.default)) throw bad('default');
        return { ...o, default: fullColor(raw.default) };
    }
    throw bad('type');
}

function optionsOf(raw) {
    if (raw.options == null) return [];
    if (!Array.isArray(raw.options)) throw new Error(t('This theme\'s options must be a list.'));
    if (raw.options.length > MAX_OPTIONS) throw new Error(t('This theme has too many options.'));
    const options = raw.options.map(optionOf);
    if (new Set(options.map(o => o.id)).size !== options.length) throw new Error(t('Two options of this theme have the same id.'));
    return options;
}

// What is stored comes back through here: the theme may have changed since,
// and anything that isn't one of its values is left out for its default.
export function cleanOptions(options = [], stored = {}) {
    const values = {};
    for (const o of options) {
        const v = stored?.[o.id];
        const ok = o.type === 'toggle' ? typeof v === 'boolean'
            : o.type === 'select' ? o.choices.some(c => c.value === v)
                : o.type === 'slider' ? typeof v === 'number' && v >= o.min && v <= o.max
                    : typeof v === 'string' && COLOR.test(v);
        values[o.id] = !ok ? o.default : o.type === 'color' ? fullColor(v) : v;
    }
    return values;
}

// → { attrs: { 'data-opt-x': 'on' }, vars: { '--opt-x': '12px' } }
export function optionState(options = [], stored = {}) {
    const values = cleanOptions(options, stored);
    const state = { attrs: {}, vars: {} };
    for (const o of options) {
        const v = values[o.id];
        if (o.type === 'toggle') state.attrs[`data-opt-${o.id}`] = v ? 'on' : 'off';
        else if (o.type === 'select') state.attrs[`data-opt-${o.id}`] = v;
        else state.vars[`--opt-${o.id}`] = o.type === 'slider' ? `${v}${o.unit}` : v;
    }
    return state;
}

// What Theme Studio stores, so a theme it made can be edited again.
const clamp = (v, min, max, fallback) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : fallback);
export function cleanStudio(raw = {}) {
    const rel = v => (typeof v === 'string' && safeRel(v) ? v : '');
    return {
        radius: clamp(raw.radius, 0, 24, 0), pill: raw.pill === true, border: clamp(raw.border, 0, 4, 2),
        shadow: ['hard', 'soft', 'none'].includes(raw.shadow) ? raw.shadow : 'hard', smooth: raw.smooth === true,
        font: ['', 'dotgothic', 'pixelify', 'vt323', 'segoe'].includes(raw.font) ? raw.font : '', fontFile: rel(raw.fontFile),
        glass: clamp(raw.glass, 0, 90, 0), wallpaper: rel(raw.wallpaper), wallpaperPixelated: raw.wallpaperPixelated === true,
        layers: Array.isArray(raw.layers) ? raw.layers : [],
    };
}

const sameName = rel => rel.toLowerCase();
const cssError = (file, e) => `${file}, line ${e.line}: ${e.message}`;

export function validateManifest(raw) { return manifestOf(raw); }
export const fileUrl = (id, rel) => `st-theme://${id}/${rel.split('/').map(encodeURIComponent).join('/')}`;
export const layersFor = (raw, id) => manifestOf(raw).layers.map(l => ({ ...l, url: fileUrl(id, l.src) }));
export function checkSign(ext, head, name) {
    const sign = SIGNS[ext];
    if (sign && (head.length < 12 || !sign(head))) throw new Error(t('This file in the theme isn\'t what its name says: {name}', { name: String(name).slice(0, 80) }));
}

// Reads and checks a file without installing it. → { manifest, id, replaces, files, bytes, hasCss, entries, zip, root }
async function open(file) {
    if (fs.statSync(file).size > MAX_FILE) throw new Error(t('This theme is too large.'));
    const zip = await openZip(file);
    try {
        const entries = await listEntries(zip);
        const top = entries.find(e => e.fileName === 'theme.json') ? '' : (() => {
            const hit = entries.filter(e => /^[^/]+\/theme\.json$/.test(e.fileName));
            return hit.length === 1 ? hit[0].fileName.slice(0, -'theme.json'.length) : null;
        })();
        if (top === null) throw new Error(t('This file is not a theme: it has no theme.json.'));
        const files = new Map();
        const seen = new Set();
        for (const entry of entries) {
            if (!entry.fileName.startsWith(top)) throw new Error(t('This theme has files outside its folder.'));
            const rel = entry.fileName.slice(top.length);
            if (!safeRel(rel)) throw new Error(t('This theme has a file with a name that isn\'t allowed: {name}', { name: rel.slice(0, 80) }));
            if (seen.has(sameName(rel))) throw new Error(t('This theme has two files with the same name: {name}', { name: rel.slice(0, 80) }));
            seen.add(sameName(rel));
            const ext = path.extname(rel).toLowerCase();
            const sceneFile = rel.startsWith('scene/') && SCENE_TYPES[ext];
            if (!TYPES[ext] && !sceneFile && !TEXT_FILES.has(sameName(rel))) throw new Error(t('This theme has a kind of file themes can\'t contain: {name}', { name: rel.slice(0, 80) }));
            files.set(rel, entry);
        }
        for (const [rel, entry] of files) {
            const ext = path.extname(rel).toLowerCase();
            if (SIGNS[ext]) checkSign(ext, await headOf(zip, entry), rel);
        }
        let raw;
        const text = (await readEntry(zip, files.get('theme.json'), MAX_MANIFEST)).toString('utf8');
        try { raw = JSON.parse(text); } catch { throw new Error(t('That file is not valid theme JSON.')); }
        const manifest = manifestOf(raw);
        if (manifest.logoFile && !files.has(manifest.logoFile)) throw new Error(t('The theme\'s logo file is missing.'));
        for (const l of manifest.layers) if (!files.has(l.src)) throw new Error(t('A picture of this theme is missing: {name}', { name: l.src.slice(0, 80) }));
        const id = slug(manifest.name);
        for (const css of ['theme.css', 'bar.css']) {
            if (!files.has(css)) continue;
            const { errors } = await checkCss((await readEntry(zip, files.get(css), 1024 * 1024)).toString('utf8'), id);
            if (errors.length) throw new Error(t('This theme\'s CSS isn\'t allowed.') + `\n${errors.slice(0, 5).map(e => cssError(css, e)).join('\n')}`);
        }
        return { zip, files, manifest, id, hasCss: files.has('theme.css') || files.has('bar.css'), hasScene: manifest.layers.some(l => l.scene), bytes: entries.reduce((n, e) => n + e.uncompressedSize, 0) };
    } catch (e) {
        zip.close();
        throw e;
    }
}

// What the install dialog shows.
export async function inspect(file) {
    const p = await open(file);
    p.zip.close();
    const existing = read(p.id);
    return {
        id: p.id, name: p.manifest.name, author: p.manifest.author, version: p.manifest.version, description: p.manifest.description,
        hasCss: p.hasCss, hasScene: p.hasScene, files: p.files.size, bytes: p.bytes,
        replaces: !!existing && existing.author === p.manifest.author, taken: !!existing,
    };
}

function freeId(id) {
    let n = 2, free = id;
    while (fs.existsSync(dirOf(free))) free = `${id}-${n++}`;
    return free;
}

// The old version goes only once the new one is in place.
function swapIn(temp, id) {
    const old = fs.existsSync(dirOf(id)) ? path.join(packagesDir(), `.old-${crypto.randomBytes(6).toString('hex')}`) : null;
    if (old) fs.renameSync(dirOf(id), old);
    try {
        fs.renameSync(temp, dirOf(id));
    } catch (e) {
        if (old) fs.renameSync(old, dirOf(id));
        throw e;
    }
    if (old) fs.rmSync(old, { recursive: true, force: true });
}
// Theme Studio's draft becomes a theme: over `id` when it edited a package.
export function adoptDraft(name, id) {
    const target = id?.startsWith(PREFIX) ? id.slice(PREFIX.length) : freeId(slug(name));
    swapIn(dirOf(DRAFT), target);
    return PREFIX + target;
}
export function copyInto(id, target) {
    const dir = dirOf(id);
    const copy = sub => {
        for (const e of fs.readdirSync(path.join(dir, sub), { withFileTypes: true })) {
            const rel = path.join(sub, e.name);
            if (e.isDirectory()) { fs.mkdirSync(path.join(target, rel), { recursive: true }); copy(rel); } else if (e.isFile()) fs.copyFileSync(path.join(dir, rel), path.join(target, rel));
        }
    };
    copy('');
}
export const folderOf = id => dirOf(id);
// The example themes that come with the app. → the ids that are new.
export function addExamples(srcRoot) {
    const names = fs.readdirSync(srcRoot, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
    return names.filter(n => !fs.existsSync(dirOf(n))).map(n => addStarter(path.join(srcRoot, n), n));
}
// The starter theme, as a package to play with. → its id.
export function addStarter(srcDir, id = freeId('my-theme')) {
    const walk = sub => {
        fs.mkdirSync(path.join(dirOf(id), sub), { recursive: true });
        for (const e of fs.readdirSync(path.join(srcDir, sub), { withFileTypes: true })) {
            const rel = path.join(sub, e.name);
            if (e.isDirectory()) walk(rel); else fs.writeFileSync(path.join(dirOf(id), rel), fs.readFileSync(path.join(srcDir, rel)));
        }
    };
    walk('');
    return PREFIX + id;
}

// → the theme's id. `replace` overwrites the installed theme of the same name.
export async function install(file, { replace = false } = {}) {
    const p = await open(file);
    const id = replace ? p.id : freeId(p.id);
    const temp = path.join(packagesDir(), `.partial-${crypto.randomBytes(6).toString('hex')}`);
    try {
        for (const [rel, entry] of p.files) {
            const data = await readEntry(p.zip, entry, MAX_FILE);
            const target = path.join(temp, ...rel.split('/'));
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, data);
        }
        p.zip.close();
        swapIn(temp, id);
        return PREFIX + id;
    } catch (e) {
        p.zip.close();
        fs.rmSync(temp, { recursive: true, force: true });
        throw e;
    }
}

function read(id) {
    try {
        const dir = dirOf(id);
        const stat = fs.statSync(path.join(dir, 'theme.json'));
        if (stat.size > MAX_MANIFEST) return null;
        const m = manifestOf(JSON.parse(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8')));
        let logo = m.logo;
        if (m.logoFile && safeRel(m.logoFile) && TYPES[path.extname(m.logoFile).toLowerCase()]?.startsWith('image/')) {
            const file = path.join(dir, ...m.logoFile.split('/'));
            if (fs.statSync(file).size <= MAX_LOGO) logo = `data:${TYPES[path.extname(file).toLowerCase()]};base64,${fs.readFileSync(file).toString('base64')}`;
        }
        const has = name => fs.existsSync(path.join(dir, name));
        const { logoFile, ...theme } = m;
        const name = path.basename(dir);
        const layers = m.layers.filter(l => has(l.src)).map(l => ({ ...l, url: fileUrl(name, l.src) }));
        return { ...theme, layers, logo, id: PREFIX + name, builtin: false, package: true, hasCss: has('theme.css') || has('bar.css') || layers.some(l => l.z === 'above' || l.scene), hasScene: layers.some(l => l.scene) };
    } catch { return null; }
}

export function list() {
    let names = [];
    try { names = fs.readdirSync(packagesDir(), { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.') && d.name !== DRAFT).map(d => d.name); } catch { /* none yet */ }
    return names.map(read).filter(Boolean);
}

export function remove(id) {
    if (!id?.startsWith(PREFIX)) return false;
    fs.rmSync(dirOf(id), { recursive: true, force: true });
    return true;
}
// What an interrupted install or save left behind.
export function cleanLeftovers() {
    let names = [];
    try { names = fs.readdirSync(packagesDir()); } catch { return; }
    for (const n of names) if (/^\.(partial|old)-/.test(n)) fs.rmSync(path.join(packagesDir(), n), { recursive: true, force: true });
}

// The checked CSS for the launcher ('theme.css') or the top bar ('bar.css').
// Checked here every time, not only at install: the files can change on disk.
export async function css(id, which) {
    if (!id?.startsWith(PREFIX)) return { css: '', errors: [] };
    let text;
    try { text = fs.readFileSync(path.join(dirOf(id), which), 'utf8'); } catch { return { css: '', errors: [] }; }
    const r = await checkCss(text, id.slice(PREFIX.length));
    return { css: r.css, errors: r.errors.map(e => cssError(which, e)) };
}

// Every file of the scene: yes to a scene is yes to exactly these.
function sceneHash(id, h = crypto.createHash('sha256')) {
    const walk = sub => {
        let list = [];
        try { list = fs.readdirSync(path.join(dirOf(id), sub), { withFileTypes: true }); } catch { return; }
        for (const e of list.sort((a, b) => a.name.localeCompare(b.name))) {
            const rel = `${sub}/${e.name}`;
            if (e.isDirectory()) walk(rel);
            else { h.update(rel); h.update(fs.readFileSync(path.join(dirOf(id), rel))); }
        }
    };
    walk('scene');
    return h.digest('hex').slice(0, 16);
}
export const sceneKey = id => `${id}:${sceneHash(id)}`;

// Same CSS = the user has already said it's fine.
export function fingerprint(id) {
    const h = crypto.createHash('sha256');
    for (const f of ['theme.css', 'bar.css']) {
        try { h.update(fs.readFileSync(path.join(dirOf(id), f))); } catch { /* not in this theme */ }
    }
    // What lies in front of the content is asked about too. (a theme without such a picture keeps the answer it has)
    for (const { url, ...l } of (read(id)?.layers || []).filter(l => l.z === 'above')) { h.update(JSON.stringify(l)); try { h.update(fs.readFileSync(path.join(dirOf(id), ...l.src.split('/')))); } catch { /* read() has seen it */ } }
    return `${id}:${sceneHash(id, h)}`;
}

export function exportTo(id, target) {
    const dir = dirOf(id);
    return new Promise((resolve, reject) => {
        const zip = new yazl.ZipFile();
        const add = sub => {
            for (const e of fs.readdirSync(path.join(dir, sub), { withFileTypes: true })) {
                const rel = sub ? `${sub}/${e.name}` : e.name;
                if (e.isDirectory()) add(rel);
                else if (e.isFile()) zip.addFile(path.join(dir, rel), rel);
            }
        };
        add('');
        zip.end();
        zip.outputStream.pipe(fs.createWriteStream(target)).on('close', resolve).on('error', reject);
    });
}
