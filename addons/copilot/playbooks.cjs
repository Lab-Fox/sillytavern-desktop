// Co-pilot: playbooks, short guides for common jobs (make a card, fix a
// lorebook entry that never fires…). The built-in ones are Markdown files in
// playbooks/, the user's own in user/playbooks/ (one with a built-in's name
// replaces it). Unlike cards and chats a playbook is an instruction: it tells
// the model how to do a job. So one the model proposes is only saved with the
// user's click on its card, where the whole text can be read.
'use strict';
const fs = require('fs');
const path = require('path');
const guard = require('./guard.cjs');
const { RESERVED, CHANGED, fail, same } = require('./apply-util.cjs');

const MAX_BUILTIN = 9000; // (ours may be longer, and the user's own version of one: make-extension)
const MAX_TEXT = 6000, MIN_TEXT = 40, MAX_ABOUT = 160;
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
// The blocks of a request: a playbook can't open or close one.
// (naming <now> or <setup> is fine: the built-in ones do)
const OURS = /<\/?(playbook|my_playbooks|data|reminder|lookup_results|earlier_lookups|house_rules|memory|memory_changes|card_notes)\b[^>]*>?|<\/(now|setup)\b[^>]*>?/i;

const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const titleOf = name => { const s = name.replace(/-/g, ' '); return s[0].toUpperCase() + s.slice(1); };

// ---- files ----
function parse(source) {
    const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(String(source).replace(/^﻿/, '').replace(/\r\n?/g, '\n'));
    if (!m) return null;
    const head = {};
    for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i > 0) head[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
    const name = String(head.name || '').toLowerCase();
    if (!NAME.test(name)) return null;
    return { name, title: one(head.title) || titleOf(name), description: one(head.description), triggers: String(head.triggers || '').split(/[,、，]/).map(one).filter(Boolean), text: m[2].trim() };
}
const write = p => ['---', `name: ${p.name}`, `title: ${one(p.title) || titleOf(p.name)}`, `description: ${one(p.description)}`, `triggers: ${(p.triggers || []).map(t => one(t).replace(/[,、，]/g, ' ')).filter(Boolean).join(', ')}`, '---', '', String(p.text).trim(), ''].join('\n');

// What's wrong with a playbook (null: nothing).
function problem(p, most = builtIns().some(b => b.name === p?.name) ? MAX_BUILTIN : MAX_TEXT) {
    if (!NAME.test(String(p?.name ?? '')) || RESERVED.test(p.name)) return 'A playbook\'s name may use small letters, digits and - (at most 40), like "my-card-style".';
    if (!one(p.description)) return 'Say when to use it ("Use when…").';
    if (one(p.description).length > MAX_ABOUT) return `"When to use it" is too long (at most ${MAX_ABOUT} characters).`;
    const text = String(p.text ?? '').trim();
    if (text.length < MIN_TEXT) return 'The playbook needs some text: how to do the job.';
    if (text.length > most) return `The text is too long (${text.length.toLocaleString('en-US')} characters; at most ${most.toLocaleString('en-US')}).`;
    const tag = [text, p.description, p.title].map(x => OURS.exec(String(x ?? ''))?.[0]).find(Boolean);
    return tag ? `The text can't contain ${tag.slice(0, 40)}: the co-pilot uses that itself.` : null;
}

// ---- which one fits ----
const words = t => guard.fold(t).split(/[^\p{L}\p{N}']+/u).filter(Boolean);
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;
const PART = /\b(card|character|bot) (greeting|tag|description|personality|scenario|example|name|picture|avatar|first|message)/;
const LOOK_AT = 3000; // characters of a message that are looked at
// How well a trigger fits: the number of its words, all of which must be in
// the message (in any order, a plural counts; Japanese, Korean and Chinese
// ones inside words). "make:card": the message asks to make one.
function fits(trigger, text, has) {
    const make = /^make:(\w+)$/.exec(trigger);
    // ("make character greeting longer", "add character tags" are about a part of a card)
    if (make) return guard.makesA(text, make[1]) && !(make[1] === 'card' && PART.test(text)) ? 3 : 0;
    const parts = trigger.split(' ').map(w => guard.fold(w).trim()).filter(Boolean);
    const inside = w => (CJK.test(w.normalize('NFC')) ? text.includes(w) : has.has(w) || has.has(`${w}s`) || has.has(`${w}es`));
    return parts.length && parts.every(inside) ? parts.length : 0;
}

const block = p => `<playbook name="${p.name}">\n${p.text}\n</playbook>`;

// ---- the built-in ones, read once ----
let builtin = null;
const builtIns = () => (builtin ??= (() => {
    const dir = path.join(__dirname, 'playbooks');
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort(); } catch { /* none */ }
    return files.map(f => { try { return parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } }).filter(Boolean).map(p => ({ ...p, own: false })).filter(p => !problem(p, MAX_BUILTIN));
})());

// dir: the folder of the user's own ones (made when the first is saved).
function open(dir) {
    const file = name => path.join(dir, `${name}.md`);
    const own = () => {
        let files = [];
        try { files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort(); } catch { return []; }
        const seen = new Set();
        return files.map(f => { try { return parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } })
            // A damaged one, one that can't be used, and a second one of the same name are skipped.
            .filter(p => p && !problem(p) && !seen.has(p.name) && seen.add(p.name))
            .map(p => ({ ...p, own: true, replaces: builtIns().some(b => b.name === p.name) }));
    };
    // Files there that can't be used, and why.
    const broken = () => {
        let files = [];
        try { files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort(); } catch { return []; }
        return files.map(f => { let p = null; try { p = parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { /* said below */ } return { file: f, problem: p ? problem(p) : 'It needs the lines between --- at the top, with a name.' }; }).filter(x => x.problem);
    };
    const list = () => { const mine = own(); return [...builtIns().filter(b => !mine.some(m => m.name === b.name)), ...mine]; };
    const get = name => list().find(p => p.name === String(name ?? '').toLowerCase()) || null;
    // The file an own playbook is in (the user may have named it otherwise).
    const fileOf = name => { try { return fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => path.join(dir, f)).find(f => parse(fs.readFileSync(f, 'utf8'))?.name === name) || file(name); } catch { return file(name); } };
    function save(p) {
        const item = { name: String(p.name ?? ''), title: p.title, description: p.description, triggers: p.triggers || [], text: p.text };
        const bad = problem(item);
        if (bad) throw new Error(bad);
        fs.mkdirSync(dir, { recursive: true });
        const f = fileOf(item.name);
        fs.writeFileSync(`${f}.tmp`, write(item));
        fs.renameSync(`${f}.tmp`, f);
        return get(item.name);
    }
    function remove(name) {
        const p = get(name);
        if (!p) throw new Error(`There is no playbook "${name}".`);
        if (!p.own) throw new Error('That playbook is built in: it can\'t be deleted.');
        fs.rmSync(fileOf(p.name), { force: true });
        return true;
    }
    return {
        dir, list, get, save, remove, broken,
        // The playbook for a message: "/name" at its start, else the one whose
        // trigger fits best. null: none.
        pick(text, { auto = true } = {}) {
            const t = String(text ?? '').trim();
            const named = /^\/([\p{L}\p{N}][\p{L}\p{N}-]*)(?=\s|$)/u.exec(t);
            if (named) {
                const p = get(named[1]);
                if (p) return { name: p.name, title: p.title, by: 'user' };
                // (with more text after it, it is a question about a SillyTavern command)
                if (t === named[0]) throw new Error(`There is no playbook "${named[1]}". Type / to see them.`);
            }
            if (!auto) return null;
            const part = t.slice(0, LOOK_AT), folded = guard.fold(part), has = new Set(words(part));
            let best = null, top = 0;
            for (const p of list()) for (const trigger of p.triggers) { const n = fits(trigger, folded, has); if (n > top) { top = n; best = p; } }
            return best ? { name: best.name, title: best.title, by: 'auto' } : null;
        },
        // Does a certain one fit too, whichever was picked?
        matches(text, name) {
            const part = String(text ?? '').slice(0, LOOK_AT), folded = guard.fold(part), has = new Set(words(part));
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
                const after = save(item);
                return { ok: true, change: { journal: `${Date.now().toString(36)}-playbook`, op: p.op, target: { name: p.name }, before, after } };
            } catch (e) { return fail(e.message || String(e)); }
        },
        undo(change, { choice } = {}) {
            if (choice === 'keep') return { ok: true, how: 'kept' };
            const now = get(change.target.name);
            if (!now?.own && !change.before) return { ok: true, how: 'gone already' };
            const core = x => (x ? [x.title, x.description, x.triggers, x.text] : null);
            if (!same(core(now?.own ? now : null), core(change.after)) && choice !== 'mine') return { conflict: { current: now?.own ? now.text : '(deleted)', before: change.before?.text ?? '(no playbook)', after: change.after.text } };
            try { if (change.before) save(change.before); else remove(change.target.name); } catch (e) { return fail(e.message || String(e)); }
            return { ok: true, how: 'item' };
        },
    };
}

module.exports = { parse, problem, block, open, builtIns, MAX_TEXT };
