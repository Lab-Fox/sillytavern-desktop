// Co-pilot: playbooks, short guides for common jobs (make a card, fix a
// lorebook entry that never fires…). The built-in ones are Markdown files in
// playbooks/, the user's own in user/playbooks/ (one with a built-in's name
// replaces it). Unlike cards and chats a playbook is an instruction: it tells
// the model how to do a job. So one the model proposes is only saved with the
// user's click on its card, where the whole text can be read.
// The user sees them as "skills": the format is the open one (agentskills.io). One with files of
// its own is a folder, user/playbooks/<name>/SKILL.md, and its files are read when needed.
'use strict';
const fs = require('fs');
const path = require('path');
const guard = require('./guard.cjs');
const { RESERVED, CHANGED, fail, same } = require('./apply-util.cjs');
const { safe, TEXT, MAX_FILE, MAX_FILES } = require('./skills.cjs');

const MAX_BUILTIN = 60000; // (ours may be longer, and the user's own version of one: make-extension)
const MAX_TEXT = 60000, MIN_TEXT = 20, MAX_ABOUT = 1024;
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
// The blocks of a request: a playbook can't open or close one.
// (naming <now> or <setup> is fine: the built-in ones do)
const OURS = /<\/?(playbook|my_playbooks|data|reminder|lookup_results|earlier_lookups|house_rules|memory|memory_changes|card_notes)\b[^>]*>?|<\/(now|setup)\b[^>]*>?/i;

const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const titleOf = name => { const s = name.replace(/-/g, ' '); return s[0].toUpperCase() + s.slice(1); };

// ---- files ----
function parse(source) {
    const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(String(source).replace(/^﻿/, '').replace(/\r\n?/g, '\n'));
    if (!m) return null;
    // (as much YAML as these heads use: "quoted", > and | with indented lines, a list in [ ]; what isn't ours is kept as it stands)
    const head = {}, extra = [], lines = m[1].split('\n');
    const bare = v => { const q = /^(["'])([\s\S]*)\1$/.exec(v); return q ? (q[1] === '"' ? q[2].replace(/\\(["\\])/g, '$1') : q[2].replace(/''/g, "'")) : v; };
    for (let i = 0; i < lines.length; i++) {
        const k = /^([\w-]+):\s*(.*)$/.exec(lines[i]); if (!k) continue;
        const key = k[1].toLowerCase(), from = i, more = []; while (/^\s+\S/.test(lines[i + 1] ?? '')) more.push(lines[++i].trim());
        head[key] = bare(/^[>|][+-]?$/.test(k[2].trim()) ? more.join(' ') : [k[2].trim(), ...(key === 'description' ? more : [])].join(' ').trim());
        if (!['name', 'title', 'description', 'triggers'].includes(key)) extra.push(...lines.slice(from, i + 1));
    }
    const name = String(head.name || '').toLowerCase();
    if (!NAME.test(name)) return null;
    return { name, title: one(head.title) || titleOf(name), description: one(head.description), triggers: String(head.triggers || '').split(/[,、，]/).map(one).filter(Boolean), text: m[2].trim(), ...(extra.length ? { extra: extra.join('\n') } : {}) };
}
const write = p => ['---', `name: ${p.name}`, `title: ${one(p.title) || titleOf(p.name)}`, `description: ${one(p.description)}`, `triggers: ${(p.triggers || []).map(t => one(t).replace(/[,、，]/g, ' ')).filter(Boolean).join(', ')}`, ...(p.extra ? [p.extra] : []), '---', '', String(p.text).trim(), ''].join('\n');

// What's wrong with a playbook (null: nothing).
function problem(p, most = builtIns().some(b => b.name === p?.name) ? MAX_BUILTIN : MAX_TEXT) {
    if (!NAME.test(String(p?.name ?? '')) || RESERVED.test(p.name)) return 'A skill\'s name may use small letters, digits and - (at most 64), like "my-card-style".';
    if (!one(p.description)) return 'Say when to use it ("Use when…").';
    if (one(p.description).length > MAX_ABOUT) return `"When to use it" is too long (at most ${MAX_ABOUT} characters).`;
    const text = String(p.text ?? '').trim();
    if (text.length < MIN_TEXT) return 'The skill needs some text: how to do the job.';
    if (text.length > most) return `The text is too long (${text.length.toLocaleString('en-US')} characters; at most ${most.toLocaleString('en-US')}).`;
    const tag = [text, p.description, p.title].map(x => OURS.exec(String(x ?? ''))?.[0]).find(Boolean);
    return tag ? `The text can't contain ${tag.slice(0, 40)}: the co-pilot uses that itself.` : null;
}

// The same for files that go with it.
function problemFiles(files) {
    if (files == null || Array.isArray(files)) return null;
    if (typeof files !== 'object') return '"files" must be an object: {"links.md": "..."}.';
    const l = Object.entries(files); if (l.length > MAX_FILES) return `A playbook can have at most ${MAX_FILES} files.`;
    for (const [p, t] of l) { if (safe(p) !== p || !TEXT.test(p) || p === 'SKILL.md') return `"${p.slice(0, 60)}" can't be a file here: text files with names like links.md or examples/one.txt.`; if (t !== null && (typeof t !== 'string' || t.length > MAX_FILE)) return `"${p.slice(0, 60)}" must be text of at most ${MAX_FILE.toLocaleString('en-US')} characters.`; }
    return null;
}

// ---- which one fits ----
const words = t => guard.fold(t).split(/[^\p{L}\p{N}']+/u).filter(Boolean);
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;
// (the set, and the words in their order)
const wordsIn = t => { const list = words(t); return Object.assign(new Set(list), { list }); };
const PART = /\b(card|character|bot) (greeting|tag|description|personality|scenario|example|name|picture|avatar|first|message)/;
const NEAR = 3; // so many words of the message for each word of a trigger
const LOOK_AT = 3000; // characters of a message that are looked at
// How well a trigger fits: the number of its words, all of which must be in
// the message, close together (in any order, a plural counts; Japanese, Korean and Chinese
// ones inside words). "make:card": the message asks to make one.
function fits(trigger, text, has) {
    const make = /^make:(\w+)$/.exec(trigger);
    // ("make character greeting longer", "add character tags" are about a part of a card)
    if (make) return guard.makesA(text, make[1]) && !(make[1] === 'card' && PART.test(text)) ? 3 : 0;
    const parts = trigger.split(' ').map(w => guard.fold(w).trim()).filter(Boolean);
    const inside = w => (CJK.test(w.normalize('NFC')) ? text.includes(w) : has.has(w) || has.has(`${w}s`) || has.has(`${w}es`));
    if (!parts.length || !parts.every(inside)) return 0;
    // ("what did you change? Check if everything is right" doesn't ask to change everything)
    const all = [...has.list || []], is = (w, x) => x === w || x === `${w}s` || x === `${w}es`, mine = parts.filter(w => !CJK.test(w.normalize('NFC')));
    if (mine.length < 2 || !all.length) return parts.length;
    // (of two that fit, not the one whose words stand far apart)
    for (let room = mine.length; room <= mine.length * NEAR; room++) if (all.some((_, i) => { const near = all.slice(i, i + room); return mine.every(w => near.some(x => is(w, x))); })) return parts.length - (room > mine.length * 2 ? 0.1 : 0);
    return 0;
}

const fileList = p => (p.files?.length ? `\n(Files of this playbook, read when you need one with the lookup read_playbook_file(name, file, from? (number), search?): ${p.files.map(f => `${f.path} (${f.chars.toLocaleString('en-US')})`).join(', ')})` : '');
const block = p => `<playbook name="${p.name}">\n${p.text}${fileList(p)}\n</playbook>`;

// ---- the built-in ones, read once ----
let builtin = null;
const builtIns = () => (builtin ??= (() => {
    const dir = path.join(__dirname, 'playbooks');
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort(); } catch { /* none */ }
    return files.map(f => { try { return parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } }).filter(Boolean).map(p => ({ ...p, own: false })).filter(p => !problem(p, MAX_BUILTIN));
})());

// dir: the folder of the user's own ones (made when the first is saved).
// more(): playbooks that came with a plugin, as [{ …parse(), plugin, files?, read(path) }]. The user's own come before them.
function open(dir, { more = () => [] } = {}) {
    const file = name => path.join(dir, `${name}.md`);
    // Every file that holds one: <name>.md, or SKILL.md in a folder.
    const mains = () => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter(f => !f.name.startsWith('.')).map(f => (f.isDirectory() ? path.join(dir, f.name, 'SKILL.md') : f.name.endsWith('.md') ? path.join(dir, f.name) : null)).filter(f => f && fs.existsSync(f)).sort(); } catch { return []; } };
    const inFolder = f => path.basename(f) === 'SKILL.md';
    const filesOf = main => {
        if (!inFolder(main)) return [];
        const root = path.dirname(main); let l = [];
        try { l = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(root, path.join(f.parentPath, f.name)).replace(/\\/g, '/')).filter(f => f !== 'SKILL.md' && safe(f) && TEXT.test(f)).sort().slice(0, MAX_FILES); } catch { /* none */ }
        return l.map(f => ({ path: f, chars: fs.statSync(path.join(root, f)).size }));
    };
    const readOne = f => { try { const p = parse(fs.readFileSync(f, 'utf8')); return p && { ...p, file: f }; } catch { return null; } };
    const own = () => {
        const seen = new Set();
        return mains().map(readOne)
            // A damaged one, one that can't be used, and a second one of the same name are skipped.
            .filter(p => p && !problem(p) && !seen.has(p.name) && seen.add(p.name))
            .map(({ file: f, ...p }) => { const files = filesOf(f); return { ...p, ...(files.length ? { files } : {}), own: true, replaces: builtIns().some(b => b.name === p.name) }; });
    };
    // Files there that can't be used, and why.
    const broken = () => mains().map(f => { const p = readOne(f); return { file: path.relative(dir, f), problem: p ? problem(p) : 'It needs the lines between --- at the top, with a name.' }; }).filter(x => x.problem);
    const list = () => { const mine = own(), extra = more().filter(p => !problem(p) && !mine.some(m => m.name === p.name) && !builtIns().some(b => b.name === p.name)).map(({ read, ...p }) => ({ ...p, own: true })); return [...builtIns().filter(b => !mine.some(m => m.name === b.name)), ...mine, ...extra]; };
    const get = name => list().find(p => p.name === String(name ?? '').toLowerCase()) || null;
    // The file an own playbook is in (the user may have named it otherwise).
    const fileOf = name => mains().find(f => readOne(f)?.name === name) || file(name);
    // files: { path: text, or null to delete it }. The first one makes the playbook a folder.
    function saveFiles(name, files) {
        const list = Object.entries(files || {}); if (!list.length) return {};
        let main = fileOf(name);
        if (!inFolder(main)) { if (!list.some(([, t]) => t !== null)) return {}; const to = path.join(dir, name); fs.mkdirSync(to, { recursive: true }); fs.renameSync(main, path.join(to, 'SKILL.md')); main = path.join(to, 'SKILL.md'); }
        const was = {};
        for (const [p, t] of list) { const f = path.join(path.dirname(main), p); was[p] = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; if (t === null) fs.rmSync(f, { force: true }); else { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); } }
        return was;
    }
    function save(p) {
        const item = { name: String(p.name ?? ''), title: p.title, description: p.description, triggers: p.triggers || [], text: p.text, extra: p.extra ?? get(p.name)?.extra };
        if (get(item.name)?.plugin) throw new Error(`A plugin has a skill "${item.name}" already: take another name.`);
        const bad = problem(item) || problemFiles(p.files);
        if (bad) throw new Error(bad);
        fs.mkdirSync(dir, { recursive: true });
        const f = fileOf(item.name);
        fs.writeFileSync(`${f}.tmp`, write(item));
        fs.renameSync(`${f}.tmp`, f);
        if (p.files && !Array.isArray(p.files)) saveFiles(item.name, p.files);
        return get(item.name);
    }
    function remove(name) {
        const p = get(name);
        if (!p) throw new Error(`There is no skill "${name}".`);
        if (p.plugin) throw new Error(`That skill belongs to the plugin ${p.plugin}.`);
        if (!p.own) throw new Error('That skill is built in: it can\'t be deleted.');
        const f = fileOf(p.name);
        if (inFolder(f)) fs.rmSync(path.dirname(f), { recursive: true, force: true }); else fs.rmSync(f, { force: true });
        return true;
    }
    return {
        dir, list, get, save, remove, broken, saveFiles,
        // The text of one of its files. null: there is none.
        readFile(name, p) { const x = get(name); if (!x?.files?.some(f => f.path === p)) return null; if (x.plugin) return more().find(m => m.name === x.name)?.read(p) ?? null; return fs.readFileSync(path.join(path.dirname(fileOf(x.name)), p), 'utf8'); },
        // The playbook for a message: "/name" at its start, else the one whose
        // trigger fits best. null: none.
        pick(text, { auto = true } = {}) {
            const t = String(text ?? '').trim();
            const named = /^\/([\p{L}\p{N}][\p{L}\p{N}-]*)(?=\s|$)/u.exec(t);
            if (named) {
                const p = get(named[1]);
                if (p) return { name: p.name, title: p.title, by: 'user' };
                // (with more text after it, it is a question about a SillyTavern command)
                if (t === named[0]) throw new Error(`There is no skill "${named[1]}". Type / to see them.`);
            }
            if (!auto) return null;
            const part = t.slice(0, LOOK_AT), folded = guard.fold(part), has = wordsIn(part);
            let best = null, top = 0;
            for (const p of list()) for (const trigger of p.triggers) { const n = fits(trigger, folded, has); if (n > top) { top = n; best = p; } }
            return best ? { name: best.name, title: best.title, by: 'auto' } : null;
        },
        // Does a certain one fit too, whichever was picked?
        matches(text, name) {
            const part = String(text ?? '').slice(0, LOOK_AT), folded = guard.fold(part), has = wordsIn(part);
            return !!get(name)?.triggers.some(t => fits(t, folded, has) > 0);
        },
        // ---- one the model proposed (save_playbook) ----
        // What is there now (builtin: the new one would be used instead of ours).
        shown: p => { const now = get(p.name); return now ? { current: now.text, description: now.description, triggers: now.triggers, ...(now.own ? {} : { builtin: true }) } : {}; },
        apply(p) {
            const now = get(p.name);
            const was = p.shown, differs = (k, v) => Object.hasOwn(was, k) && !same(was[k], v);
            if (was && (!same(was.current, now?.text) || (now && (differs('description', now.description) || differs('triggers', now.triggers))))) return fail(CHANGED);
            const before = now?.own ? now : null;
            const item = { name: p.name, title: now?.title, description: p.description, triggers: p.triggers?.length ? p.triggers : now?.triggers || [], text: p.text };
            try {
                const after = save(item), wasFiles = saveFiles(p.name, p.files);
                return { ok: true, change: { journal: `${Date.now().toString(36)}-playbook`, op: p.op, target: { name: p.name }, before, after, ...(Object.keys(wasFiles).length ? { wasFiles } : {}) } };
            } catch (e) { return fail(e.message || String(e)); }
        },
        undo(change, { choice } = {}) {
            if (choice === 'keep') return { ok: true, how: 'kept' };
            const now = get(change.target.name);
            if (!now?.own && !change.before) return { ok: true, how: 'gone already' };
            const core = x => (x ? [x.title, x.description, x.triggers, x.text] : null);
            if (!same(core(now?.own ? now : null), core(change.after)) && choice !== 'mine') return { conflict: { current: now?.own ? now.text : '(deleted)', before: change.before?.text ?? '(no playbook)', after: change.after.text } };
            try { if (change.before) { save({ ...change.before, files: undefined }); saveFiles(change.target.name, change.wasFiles); } else remove(change.target.name); } catch (e) { return fail(e.message || String(e)); }
            return { ok: true, how: 'item' };
        },
    };
}

module.exports = { parse, problem, problemFiles, block, open, builtIns, MAX_TEXT };
