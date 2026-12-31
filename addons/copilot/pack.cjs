// Co-pilot: creations (Batch 71). A look and extensions the co-pilot made, together: tried together in the test SillyTavern, saved as
// one file for others with this app, or as a folder anybody can use (a SillyTavern theme and ordinary extensions), and opened again.
// One from somebody else is code of a stranger: it is checked, shown with what it can do, and installed only by a click. All of it
// goes in and comes out as one.
'use strict';
const fs = require('fs');
const path = require('path');
const build = require('./build.cjs');
const looks = require('./looks.cjs');
const { fail, handleOf } = require('./apply-util.cjs');

const FORMAT = 'sillytavern-desktop-creation', VERSION = 1, MAX_EXT = 12, MAX_FILE = 2000000, ENDING = '.creation.json';
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const fileName = n => line(n, 60).replace(/[\\/:*?"<>|]/g, '').replace(/^\.+|[. ]+$/g, '') || 'Creation';
const THEME_KEYS = [...Object.values(looks.COLORS), ...Object.values(looks.SIZES).map(s => s[0])];

// ---- what the co-pilot made that is there ----
async function themesDir(api) { return path.join(api.sillytavern.folder(), 'data', await handleOf(api), 'themes'); }
function themesOf(dir) { const out = []; let names = []; try { names = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch { /* none */ } for (const f of names) try { const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); if (isObject(t) && t.name) out.push(t); } catch { /* not a theme */ } return out; }
// known: names of the looks that were kept (a look without CSS has no other mark)
async function made(api, known = []) {
    const out = { looks: [], extensions: [] };
    for (const t of themesOf(await themesDir(api))) { const css = looks.ownCss(t.custom_css); if (css || known.includes(t.name)) out.looks.push({ name: String(t.name), values: Object.fromEntries(THEME_KEYS.filter(k => t[k] !== undefined).map(k => [k, t[k]])), css }); }
    out.extensions = (await build.installed(api)).map(x => ({ name: x.name, folder: x.folder, files: x.files }));
    return out;
}

// ---- the file ----
function make({ name, about = '', by = '', look = null, extensions = [], st = '', app = '' }) {
    if (!line(name, 60)) throw new Error('Give it a name.');
    if (!look && !extensions.length) throw new Error('Tick what should go into it.');
    return { format: FORMAT, version: VERSION, name: line(name, 60), about: line(about, 400), by: line(by, 60), sillytavern: line(st, 20), app: line(app, 40), ...(look ? { look: { name: look.name, values: look.values, css: look.css || '' } } : {}), extensions: extensions.map(x => ({ name: x.name, files: x.files })) };
}
// What somebody gives → { pack, problem }. Everything in it is checked as if a model had just written it.
async function read(api, text) {
    if (typeof text !== 'string' || text.length > MAX_FILE) return { problem: 'This file is too big for a creation.' };
    let o; try { o = JSON.parse(text.replace(/^\ufeff/, '')); } catch { return { problem: 'This file can\'t be read: it isn\'t a creation, or it was cut off.' }; }
    if (!isObject(o) || o.format !== FORMAT) return { problem: 'This isn\'t a creation of the co-pilot.' };
    if (!(Number(o.version) <= VERSION)) return { problem: 'This creation needs a newer version of the co-pilot.' };
    const pack = { name: line(o.name, 60) || 'Without a name', about: line(o.about, 400), by: line(o.by, 60), sillytavern: line(o.sillytavern, 20), look: null, extensions: [] };
    if (o.look !== undefined) {
        if (!isObject(o.look)) return { problem: 'Its look can\'t be read.' };
        const r = looks.read(isObject(o.look.values) ? o.look.values : {}); if (r.problem) return { problem: `Its look can't be used: ${r.problem}` };
        let css = ''; if (o.look.css) { if (typeof o.look.css !== 'string' || o.look.css.length > 30000) return { problem: 'The CSS of its look is too long.' }; const c = await api.css.check(o.look.css); if (c.errors.length) return { problem: `The CSS of its look can't be used: ${c.errors[0].message}` }; css = c.css; }
        pack.look = { name: line(o.look.name, 50) || pack.name, values: r.values, css };
    }
    const list = o.extensions ?? []; if (!Array.isArray(list) || list.length > MAX_EXT) return { problem: `A creation can have at most ${MAX_EXT} extensions.` };
    for (const x of list) {
        const m = build.merge(null, { name: x?.name, files: isObject(x?.files) ? x.files : undefined }); if (m.problem) return { problem: `Its extension "${line(x?.name, 40)}" can't be used: ${m.problem}` };
        if (pack.extensions.some(y => y.folder === m.draft.folder)) return { problem: `Two of its extensions are called "${m.draft.name}".` };
        pack.extensions.push(m.draft);
    }
    return pack.look || pack.extensions.length ? { pack } : { problem: 'There is nothing in it.' };
}
// The folder for everybody: { path: text }
async function folderOf(api, pack) {
    const files = {}, n = fileName(pack.name), steps = [];
    if (pack.look) {
        const t = themesOf(await themesDir(api)).find(x => x.name === pack.look.name) || {}; // (its other settings are SillyTavern's own; the user's own CSS stays here)
        const css = looks.withCss('', looks.cssOf(pack.look)); files[`${fileName(pack.look.name)}.json`] = `${JSON.stringify({ ...t, name: pack.look.name, ...pack.look.values, custom_css: css }, null, 4)}\n`;
        steps.push(`**The look:** in SillyTavern, open User Settings, click **Import a theme file** beside the list of themes, and choose \`${fileName(pack.look.name)}.json\`.`);
    }
    for (const x of pack.extensions) for (const [f, text] of Object.entries(build.whole({ ...x, version: 1 }))) files[`extensions/${x.folder}/${f}`] = text;
    if (pack.extensions.length) steps.push('**The extensions:** copy the folders in `extensions` to `data/default-user/extensions` in your SillyTavern folder, then reload its page.');
    files[`${n}${ENDING}`] = `${JSON.stringify(pack.plain, null, 2)}\n`;
    const md = s => s.replace(/([\\`*_{}[\]<>#|])/g, '\\$1');
    files['README.md'] = [`# ${md(pack.name)}`, '', ...(pack.about ? [md(pack.about), ''] : []), ...(pack.by ? [`By ${md(pack.by)}.`, ''] : []), '## What is in it', '', ...(pack.look ? [`- A look: ${md(pack.look.name)}`] : []), ...pack.extensions.map(x => `- An extension: ${md(x.name)}`), '', '## Install it', '', `**With SillyTavern Desktop:** open the co-pilot, then **⋯ → My creations → Open a file…** and choose \`${n}${ENDING}\`.`, '', 'Without it:', '', ...steps.map((s, i) => `${i + 1}. ${s}`), '', `Made with the co-pilot of [SillyTavern Desktop](https://github.com/Lab-Fox/sillytavern-desktop)${pack.sillytavern ? `, for SillyTavern ${md(pack.sillytavern)}` : ''}. The code was written by an AI: look at it before you use it.`, ''].join('\n');
    return files;
}

// ---- trying it together ----
const lookFor = l => (l ? { ...l.values, custom_css: looks.withCss('', looks.cssOf(l)) } : null);
async function tryAll(api, { look = null, extensions = [] }, test = '') {
    if (!api.bench?.trial) throw new Error('This needs a newer SillyTavern Desktop.');
    const [first, ...also] = extensions.map(x => ({ folder: x.folder, name: x.name, files: x.files['manifest.json'] ? x.files : build.whole(x) }));
    const r = await build.trial(api, first || null, test, { also, look: lookFor(look) });
    let picture = null; try { picture = await api.bench.picture({ width: 900 }); } catch { /* none */ }
    return { ...r, picture };
}
// The parts of a session as they are now: what waits on a card or was applied, the newest of each
function partsOf(messages) {
    const all = (messages || []).flatMap(m => m.proposals || []).filter(p => ['pending', 'failed', 'applied', undefined].includes(p.state)), ext = new Map(); let look = null;
    for (const p of all) { if (p.op === 'install_extension' && p.shown?.files) ext.set(p.shown.folder, { name: p.shown.name, folder: p.shown.folder, files: p.shown.files }); if (p.op === 'change_look' && p.shown?.values) look = { name: p.name || 'Look', values: p.shown.values, css: p.shown.css || '' }; }
    return { look, extensions: [...ext.values()] };
}
async function together(api, messages, test) {
    const parts = partsOf(messages), n = parts.extensions.length + (parts.look ? 1 : 0);
    if (n < 2) throw new Error(`there ${n ? 'is only one part' : 'are no parts'} in this session yet: a look (change_look) and extensions (install_extension) count once they are on a card`);
    const r = await tryAll(api, parts, test); return { text: [`Tried together: ${[parts.look && `the look "${parts.look.name}"`, ...parts.extensions.map(x => `"${x.name}"`)].filter(Boolean).join(', ')}.`, r.text].join('\n'), picture: r.picture };
}

// ---- one from somebody else ----
async function review(api, pack) {
    const have = await build.installed(api), h = await handleOf(api), dir = path.join(api.sillytavern.folder(), 'data', h, 'extensions'), ext = [];
    for (const x of pack.extensions) {
        const old = have.find(y => y.folder === x.folder), taken = !old && fs.existsSync(path.join(dir, x.folder));
        ext.push({ name: x.name, folder: x.folder, files: x.files, before: old?.files || null, powers: build.powers(x.files), state: taken ? 'taken' : !old ? 'new' : build.sameFiles(old.files, x.files) ? 'same' : 'replaces' });
    }
    return { name: pack.name, about: pack.about, by: pack.by, sillytavern: pack.sillytavern, look: pack.look, extensions: ext };
}
// All of it, or nothing. → { ok, error, entry: { name, by, at, parts, changes } }
async function install(api, pack) {
    const v = await review(api, pack), taken = v.extensions.find(x => x.state === 'taken'), changes = [];
    if (taken) return fail(`You have another extension in the folder "${taken.folder}", so nothing was installed.`);
    const back = async () => { for (const c of [...changes].reverse()) await undoOne(api, c, 'mine').catch(() => {}); };
    try {
        for (const x of pack.extensions) {
            const s = v.extensions.find(y => y.folder === x.folder); if (s.state === 'same') continue;
            const now = await build.nowThere(api, x.folder), r = await build.apply(api, { op: 'install_extension', shown: { name: x.name, folder: x.folder, before: now, files: build.whole({ ...x, version: build.nextVersion(now) }) } });
            if (!r.ok) throw new Error(r.error); changes.push(r.change);
        }
        if (pack.look) { const shown = await looks.shownFor(api, pack.look), r = await looks.applyLook(api, { op: 'change_look', name: pack.look.name, shown }); if (r.change) changes.push(r.change); if (!r.ok) throw new Error(r.error); }
    } catch (e) { await back(); return fail(`Nothing was installed: ${e.message || e}`); }
    return { ok: true, reload: pack.extensions.length > 0, entry: { name: pack.name, by: pack.by, at: Date.now(), parts: [...(pack.look ? [`the look "${pack.look.name}"`] : []), ...pack.extensions.map(x => `"${x.name}"`)], changes } };
}
const undoOne = (api, c, choice) => { const e = api.changes.get(c.journal); if (!e) return Promise.resolve(fail('Its backup is gone (they are removed after a while).', { gone: true })); return (c.op === 'change_look' ? looks.undoLook : build.undo)(api, c, e, { choice }); };
// Out again, as one. Something in it was changed since: said first, and only a second click takes it out all the same.
async function takeOut(api, entry, { sure = false } = {}) {
    const left = [], changed = []; let reload = false;
    if (!sure) { for (const c of entry.changes) { const e = api.changes.get(c.journal); if (e && c.op !== 'change_look' && !build.sameFiles(await build.nowThere(api, c.target.folder), e.after)) changed.push(`"${c.target.name}"`); } if (changed.length) return { ok: false, changed: changed.join(', ') }; }
    for (const c of [...entry.changes].reverse()) {
        let r; try { r = await undoOne(api, c, 'mine'); } catch (e) { r = fail(e.message || String(e)); }
        if (!r.ok) left.push({ change: c, error: r.error || 'It was changed since.' }); else if (r.reload) reload = true;
    }
    return { ok: !left.length, reload, left: left.map(x => x.change), error: left.map(x => `${x.change.target?.name || 'A part'}: ${x.error}`).join(' ') };
}

module.exports = { ENDING, made, make, read, folderOf, tryAll, partsOf, together, review, install, takeOut, fileName };
