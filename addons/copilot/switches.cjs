// Co-pilot: another preset, persona or Connection Profile chosen, the Connection Profile saved with what is set now, and the
// Author's Note of the open chat (Batch 79). Through the app's page function "switches" (stsettings.js), as by hand.
'use strict';
const { fail, same, handleOf, written, CHANGED } = require('./apply-util.cjs');

const OPS = new Set(['switch_to', 'save_connection_profile', 'edit_authors_note']);
const WHAT = { preset: 'preset', persona: 'persona', connection_profile: 'Connection Profile' };
const KINDS = { presets: 'preset', personas: 'persona', profile: 'connection_profile', connection: 'connection_profile', 'connection profile': 'connection_profile', connectionprofile: 'connection_profile' };
const NOTE = { text: 'text', position: ['after', 'chat', 'before'], depth: 9999, every: 9999, role: ['system', 'user', 'assistant'] };
const PLACE = { after: 'after the scenario', chat: 'in the chat, at its depth', before: 'before the scenario' };
const fold = s => String(s ?? '').normalize('NFKC').trim().toLowerCase();

async function call(api, args) {
    let r;
    try { r = await api.sillytavern.page('switches', args); } catch (e) { throw new Error(/No page function/.test(e.message) ? 'this app is too old for that: tell the user that they need a newer SillyTavern Desktop' : e.message); }
    if (r?.refused || r?.none) throw new Error(r.refused || r.none);
    return r;
}
const kindOf = what => { const k = fold(what); return Object.hasOwn(WHAT, k) ? k : KINDS[k] || null; };
const nameOf = (at, v) => (v === null ? '(none)' : at.names.find(x => x.v === v)?.t || String(v));
// A note in words, for the card
const noteText = n => `${n.text || '(empty)'}\n\n${PLACE[n.position] || n.position}${n.position === 'chat' ? ` (depth ${n.depth}, as ${n.role})` : ''}, ${n.every === 0 ? 'switched off' : n.every === 1 ? 'with every message' : `with every ${n.every} messages of yours`}`;

async function currentOf(api, p) {
    try {
        if (p.op === 'switch_to') {
            const what = kindOf(p.what); if (!what) return { problem: `"what" must be one of ${Object.keys(WHAT).join(', ')}` };
            const at = await call(api, { op: 'get', what }), hit = at.names.filter(x => x.v === p.name), named = hit.length ? hit : at.names.filter(x => fold(x.t) === fold(p.name));
            if (!named.length) return { problem: `there is no ${WHAT[what]} "${String(p.name).slice(0, 80)}". There are: ${at.names.slice(0, 40).map(x => x.t).join('; ')}` };
            if (named.length > 1) return { problem: `${named.length} ${WHAT[what]}s are called that: ask the user which one (${named.slice(0, 5).map(x => x.v).join(', ')})` };
            if (named[0].v === at.now) return { problem: `"${named[0].t}" is in use already` };
            return { what, raw: at.now, to: named[0].v, current: nameOf(at, at.now), will: named[0].t, ...(named[0].about ? { about: named[0].about } : {}), ...(at.unsaved ? { unsaved: true } : {}), alone: what === 'connection_profile' || !!at.unsaved };
        }
        if (p.op === 'save_connection_profile') {
            const r = await call(api, { op: 'profile' });
            return r.missing ? { problem: 'no Connection Profile is in use, so there is none to save' } : { name: r.profile.name, raw: r.profile, alone: true };
        }
        const given = Object.fromEntries(Object.keys(NOTE).filter(k => p[k] !== undefined && p[k] !== null).map(k => [k, p[k]]));
        if (!Object.keys(given).length) return { problem: 'it changes nothing: give text, position, depth, every or role' };
        for (const [k, v] of Object.entries(given)) { const s = NOTE[k]; if (Array.isArray(s) && !s.includes(v)) return { problem: `"${k}" must be one of ${s.join(', ')}` }; if (typeof s === 'number' && !(Number.isInteger(v) && v >= 0 && v <= s)) return { problem: `"${k}" must be a whole number, 0 or more` }; }
        const r = await call(api, { op: 'note' }), to = { ...r.note, ...given };
        return same(to, r.note) ? { problem: 'the Author\'s Note is like that already' } : { chatId: r.chatId, raw: r.note, to, current: noteText(r.note), will: noteText(to) };
    } catch (e) { return { problem: e.message }; }
}

const changed = (a, b) => Object.fromEntries(Object.entries(b).filter(([k, v]) => !same(a[k], v)));
async function apply(api, p) {
    const s = p.shown; if (!s || s.problem || !('raw' in s)) return fail('This change wasn\'t checked when it was made: ask the co-pilot again.');
    const rel = `data/${await handleOf(api)}/settings.json`, folder = api.sillytavern.folder();
    const go = async (kind, target, before, after, write, check) => {
        const journal = await api.changes.record({ folder, kind, target, before, after, files: [rel] }); let r = null;
        const done = await written(api, journal, { journal, op: p.op, target }, async () => { r = await write(); if (r.changed) throw new Error(CHANGED); if (r.missing) throw new Error('It isn\'t there any more.'); }, () => check(r));
        return !done.ok && (r?.changed || r?.missing) ? fail(done.error) : done;
    };
    if (p.op === 'switch_to') {
        const at = await call(api, { op: 'get', what: s.what }); if (!same(at.now, s.raw)) return fail(CHANGED);
        if (at.unsaved && !s.unsaved) return fail('The preset in use has changes now that aren\'t saved, and switching would lose them. Save it first.');
        return go('switch', { what: s.what, name: s.will }, { value: s.raw, name: s.current }, { value: s.to, name: s.will }, () => call(api, { op: 'set', what: s.what, value: s.to, expect: s.raw }), r => (r.ok ? null : 'SillyTavern didn\'t switch.'));
    }
    if (p.op === 'save_connection_profile') {
        const now = await call(api, { op: 'profile' }); if (now.missing || !same(now.profile, s.raw)) return fail(CHANGED);
        const target = { name: s.name, id: s.raw.id }, journal = await api.changes.record({ folder, kind: 'profile-save', target, before: { profile: s.raw }, after: null, files: [rel] }), change = { journal, op: p.op, target };
        return written(api, journal, change, async () => { const r = await call(api, { op: 'profileSave' }); change.after = r.after; if (!r.ok) throw new Error('SillyTavern didn\'t say that it was saved.'); }, () => null);
    }
    return go('authors-note', { chatId: s.chatId }, { note: s.raw }, { note: s.to }, () => call(api, { op: 'noteSet', chatId: s.chatId, value: changed(s.raw, s.to), expect: s.raw }), r => (same(r.note, s.to) ? null : 'SillyTavern made something else of it.'));
}
async function undo(api, change, e, { choice } = {}) {
    if (choice === 'file') return fail('Put back just this change: settings.json holds everything else too.');
    const t = e.target || change.target, mine = choice === 'mine';
    if (change.op === 'switch_to') {
        const at = await call(api, { op: 'get', what: t.what });
        if (same(at.now, e.before.value)) return { ok: true, how: 'gone already' };
        if (!same(at.now, e.after.value) && !mine) return { conflict: { current: nameOf(at, at.now), before: e.before.name, after: e.after.name } };
        if (at.unsaved) return fail('The preset in use has changes that aren\'t saved, and switching back would lose them. Save it first.');
        const r = await call(api, { op: 'set', what: t.what, value: e.before.value, expect: at.now });
        return r.ok ? { ok: true, how: 'item' } : fail('SillyTavern didn\'t switch back.');
    }
    if (change.op === 'save_connection_profile') {
        if (!change.after) return fail('It isn\'t known what was saved, so it can\'t be put back.');
        const r = await call(api, { op: 'profilePut', value: e.before.profile, expect: change.after });
        return r.ok ? { ok: true, how: 'item' } : r.missing ? fail('That Connection Profile isn\'t there any more.') : { conflict: { current: 'The profile was changed again since.', before: 'The profile before', after: 'The profile as the co-pilot saved it' }, noMine: true };
    }
    const r = await call(api, { op: 'note' });
    if (r.chatId !== t.chatId) return fail('That note belongs to another chat: open that one first.');
    if (same(r.note, e.before.note)) return { ok: true, how: 'gone already' };
    if (!same(r.note, e.after.note) && !mine) return { conflict: { current: noteText(r.note), before: noteText(e.before.note), after: noteText(e.after.note) } };
    const x = await call(api, { op: 'noteSet', chatId: t.chatId, value: changed(r.note, e.before.note), expect: r.note });
    return same(x.note, e.before.note) ? { ok: true, how: 'item' } : fail('SillyTavern didn\'t take the old note.');
}

module.exports = { OPS, WHAT, currentOf, apply, undo, noteText };
