'use strict';

// What a rule changed stays only as long as a rule wants it: in the next chat
// without one, the value from before comes back. "carried" remembers it:
//   { theme: { before, set, css }, preset: { before, set }, persona: { before, set, id }, lorebooks: { on: [], off: [] } }
// It is kept until the value is back, also when going back was cut short.
// A value that is no longer the one the rule set was changed by hand: it stays.

const { SCALAR_SLOTS, dedupeStrings } = require('./schema.cjs');

const low = s => String(s ?? '').trim().toLowerCase();
const without = (list, gone) => { const g = new Set(gone.map(low)); return list.filter(x => !g.has(low(x))); };
const text = v => String(v ?? '').trim();

// The lorebooks that would be on without any rule.
function booksWithoutRules(current, carried) {
    const now = dedupeStrings(current?.lorebooks);
    const c = carried?.lorebooks;
    return c ? dedupeStrings([...without(now, c.on || []), ...(c.off || [])]) : now;
}

// The loadout to reach: what the rules say, and what was there before for the rest.
//   back: slots that go back. again: the profile is loaded once more, for its own preset.
function wantedLoadout(current, ruled, carried) {
    const loadout = { profile: null, preset: null, persona: null, theme: null, lorebooks: { mode: 'keep', names: [] } };
    const back = [];
    let again = false;
    const ours = slot => Boolean(carried?.[slot]) && Boolean(text(carried[slot].before)) && text(current?.[slot]) === text(carried[slot].set);
    for (const slot of SCALAR_SLOTS) {
        if (text(ruled?.[slot])) { loadout[slot] = text(ruled[slot]); continue; }
        if (!ours(slot)) continue;
        // SillyTavern has a persona of its own for this chat (locked to it, or to the character).
        if (slot === 'persona' && current?.personaLocked) continue;
        // A preset belongs to its profile: the one from before comes back with that profile only.
        if (slot === 'preset' && carried.profile && loadout.profile !== text(carried.profile.before)) {
            again = !carried.preset.byProfile && Boolean(loadout.profile) && loadout.profile === text(current?.profile);
            continue;
        }
        loadout[slot] = text(carried[slot].before);
        back.push(slot);
        if (carried[slot].id) loadout.personaId = carried[slot].id;
        if (carried[slot].css !== undefined) loadout.css = carried[slot].css;
    }
    const base = booksWithoutRules(current, carried);
    const mode = ruled?.lorebooks?.mode || 'keep';
    const names = dedupeStrings(ruled?.lorebooks?.names);
    if (mode === 'replace') loadout.lorebooks = { mode: 'replace', names };
    else if (mode === 'add') loadout.lorebooks = { mode: 'replace', names: dedupeStrings([...base, ...names]) };
    else if (carried?.lorebooks) {
        loadout.lorebooks = { mode: 'replace', names: base };
        back.push('lorebooks');
    }
    return { loadout, back, again };
}

// What to remember after a loadout was applied (also when nothing had to change).
//   gone: slots whose value from before isn't in SillyTavern any more.
//   css: the Custom CSS that was in use with the theme before.
function settle(carried, previous, now, ruled, { gone = [], css } = {}) {
    const next = {};
    for (const slot of SCALAR_SLOTS) {
        const old = carried?.[slot], was = text(previous?.[slot]), is = text(now?.[slot]), wanted = text(ruled?.[slot]);
        const kept = Boolean(old) && text(old.set) === was;
        const before = kept ? text(old.before) : was;
        const more = {};
        if (slot === 'persona') more.id = kept ? old.id : text(previous?.personaId);
        if (slot === 'theme') more.css = kept ? old.css : css;
        for (const k of Object.keys(more)) if (more[k] === undefined || more[k] === '' && k === 'id') delete more[k];

        const byRule = Boolean(wanted) && is === wanted;
        // A connection profile brings its own preset, also when it goes back: so the
        // one from before is remembered even when it is the one in use.
        const withProfile = slot === 'preset' && Boolean(next.profile);
        if (byRule || (withProfile && !wanted)) {
            if (before !== is || withProfile) next[slot] = { before, set: is, ...(byRule ? {} : { byProfile: true }), ...more };
        } else if (old && !gone.includes(slot) && is === text(old.set) && is !== text(old.before)) {
            // Not back yet (cut short, or the rule's own name is gone). A persona that
            // SillyTavern itself has for this chat is no longer the rule's.
            if (!(slot === 'persona' && !wanted && now?.personaLocked)) next[slot] = old;
        }
    }
    const base = booksWithoutRules(previous, carried), books = dedupeStrings(now?.lorebooks);
    const byRule = ['add', 'replace'].includes(ruled?.lorebooks?.mode);
    if (byRule || carried?.lorebooks) {
        let on = without(books, base), off = without(base, books);
        if (!byRule) { // what isn't back yet
            on = on.filter(b => (carried.lorebooks.on || []).map(low).includes(low(b)));
            off = gone.includes('lorebooks') ? [] : off.filter(b => (carried.lorebooks.off || []).map(low).includes(low(b)));
        }
        if (on.length || off.length) next.lorebooks = { on, off };
    }
    return next;
}

module.exports = { booksWithoutRules, wantedLoadout, settle };
