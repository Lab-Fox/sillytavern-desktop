'use strict';

// A card with two versions: the creator's original and the user's own ("Yours").
// While the original is in use, the user's text is only in the record here. So:
// the record is on the disk BEFORE the card is changed, it is never thrown away
// (put aside at most), and what the user writes into the original comes along.

const fs = require('fs');
const path = require('path');
const versions = require('./versions.cjs');
const diff = require('./diff.cjs');
const png = require('./png.cjs');

const { CONTENT_KEYS, cloneFields, cloneValue, hasLorebookEntries } = versions;
const clone = v => JSON.parse(JSON.stringify(v));
class Refused extends Error {}

// ctx: { folder(), filePath(avatar), cards() (of the last scan), readCard(avatar) (fresh), worldOf(card), merge(payload, card),
//        jobs, snapshotStore, stateNow, store, log, noteFile }
function createTwoVersions(ctx) {
    const cache = new Map(); // avatar -> record
    let here = null;

    // ---------- the records ----------
    const fits = (card, rec) => !rec.sourcePath || rec.sourcePath === (card.source?.fullPath || '');
    const recordFor = card => { const rec = card && cache.get(card.avatar); return rec && fits(card, rec) ? rec : null; };

    // How many cards are on the original: said when somebody removes the add-on (main.js reads the file).
    function noteForRemoval() {
        const n = [...cache.values()].filter(r => r.active === 'original' || r.switching).length;
        try {
            if (n) { fs.mkdirSync(path.dirname(ctx.noteFile), { recursive: true }); fs.writeFileSync(ctx.noteFile, `${n} card${n === 1 ? ' is' : 's are'} on "Creator's original" now. Your own versions of ${n === 1 ? 'it' : 'them'} are only kept here and would be gone. Switch ${n === 1 ? 'it' : 'them'} to "Yours" first.`); } else fs.rmSync(ctx.noteFile, { force: true });
        } catch { /* only a note */ }
    }
    // Throws when it can't be written: the caller must not go on then.
    function put(avatar, rec) {
        const was = cache.get(avatar);
        if (was && was.sourcePath && rec.sourcePath && was.sourcePath !== rec.sourcePath) ctx.store.setAside(here, avatar);
        ctx.store.save(here, avatar, rec);
        cache.set(avatar, rec);
        if ((was?.active === 'original') !== (rec.active === 'original') || rec.switching) noteForRemoval();
    }
    // A record that only repeats what Chub and the card say: written when there is time.
    function putSoon(avatar, rec) {
        const was = cache.get(avatar);
        if (was && was.sourcePath && was.sourcePath !== rec.sourcePath) { put(avatar, rec); return; }
        cache.set(avatar, rec);
        ctx.store.saveSoon(here, avatar, rec, err => ctx.log(`Couldn't save the original of ${avatar}: ${err.message}`));
    }

    async function load(folder, avatars) {
        here = folder;
        cache.clear();
        const found = await ctx.store.load(folder, avatars);
        if (here !== folder) return;
        for (const [avatar, rec] of found) if (!cache.has(avatar)) cache.set(avatar, rec);
        await takeIn(await ctx.store.orphans(folder, avatars));
        // A switch that was cut off is decided now, before the user writes on.
        for (const card of ctx.cards()) { const rec = card.fields && recordFor(card); if (rec?.switching) try { put(card.avatar, settle(rec, card.fields)); } catch (err) { ctx.log(err.message); } }
        noteForRemoval();
    }
    // A renamed card has a new file name: its record is found by where it comes from.
    async function takeIn(orphans) {
        for (const rec of orphans) {
            const same = ctx.cards().filter(c => c.fields && c.source?.fullPath && c.source.fullPath === rec.sourcePath && !cache.has(c.avatar)
                && (rec.active !== 'original' || !rec.original?.fields || CONTENT_KEYS.filter(k => k !== 'name' && k !== 'character_book').filter(k => diff.sameValue(k, c.fields[k], rec.original.fields[k])).length >= 7));
            if (same.length === 1) {
                const next = { ...rec, avatar: same[0].avatar };
                try { ctx.store.save(here, same[0].avatar, next); cache.set(same[0].avatar, next); ctx.store.drop(here, rec.avatar); } catch (err) { ctx.log(`Couldn't take over the versions of a renamed card: ${err.message}`); }
            } else ctx.store.setAside(here, rec.avatar);
        }
    }
    // Cards renamed or deleted while the app runs
    async function follow(avatars) {
        const there = new Set(avatars), gone = [...cache.values()].filter(r => !there.has(r.avatar));
        if (!gone.length) return;
        for (const r of gone) cache.delete(r.avatar);
        await takeIn(gone);
        noteForRemoval();
    }

    // ---------- one thing at a time per card ----------
    const queue = new Map();
    function alone(avatar, fn) {
        const next = (queue.get(avatar) || Promise.resolve()).catch(() => {}).then(fn);
        queue.set(avatar, next);
        return next.finally(() => { if (queue.get(avatar) === next) queue.delete(avatar); });
    }

    // ---------- the World Info ----------
    async function readWorld(name) {
        const r = await ctx.jobs.run({ kind: 'read-world', name });
        if (!r.ok) throw new Refused(`The lorebook "${name}" couldn't be read, so nothing was changed. ${r.error || ''}`.trim());
        return r.data || null;
    }
    const entriesOf = data => Object.values(data?.entries || {});
    const signOf = ({ uid, displayIndex, ...e }) => diff.stableStringify(e);
    // The user's lorebook, and what was written into the creator's while that one was in use.
    function carryWorld(yours, original, live) {
        const known = new Set([...entriesOf(yours), ...entriesOf(original)].map(signOf)), added = original ? entriesOf(live).filter(e => !known.has(signOf(e))) : [];
        const data = clone(yours);
        let uid = Math.max(-1, ...entriesOf(data).map(e => Number(e.uid) || 0));
        for (const e of added) { uid++; data.entries[uid] = { ...clone(e), uid }; }
        return { data, added: added.length };
    }

    // ---------- the card's texts ----------
    // 'done', 'not' (as before) or 'unsure'
    async function write(avatar, fields, keys, live) {
        const parsed = png.readCardFromPngFile(ctx.filePath(avatar));
        if (!parsed.ok) throw new Refused(parsed.error);
        const res = await ctx.merge(diff.buildMergePayload(avatar, fields, keys, live), parsed.card);
        const now = png.readCardFromPngFile(ctx.filePath(avatar)), got = now.ok ? png.extractCardFields(now.card) : null;
        const all = want => got && keys.every(k => diff.sameValue(k, got[k], want[k]));
        return { state: all(fields) ? 'done' : all(live) && !res.timedOut ? 'not' : 'unsure', error: res.error || '' };
    }

    // What was written into the original while it was in use. A part the user has no own version of moves into
    // Yours; where there is one, Yours stays and the other text is kept in History.
    function carryTexts(rec, live, skip = []) {
        const fields = cloneFields(rec.yours.fields), carried = [], left = [];
        for (const k of CONTENT_KEYS) {
            if (skip.includes(k) || diff.sameValue(k, live[k], rec.original.fields[k]) || diff.sameValue(k, live[k], fields[k])) continue;
            if (diff.sameValue(k, rec.yours.fields[k], rec.original.fields[k])) { fields[k] = cloneValue(live[k]); carried.push(k); } else left.push(k);
        }
        return { fields, carried, left };
    }

    // A switch that was cut off: what the card holds now decides.
    function settle(rec, live) {
        if (!rec.switching) return rec;
        const is = f => f && CONTENT_KEYS.every(k => k === 'character_book' || diff.sameValue(k, live[k], f[k]));
        const { switching, ...next } = rec;
        next.active = is(rec.yours?.fields) && !is(rec.original.fields) ? 'yours' : 'original'; // (a mixture counts as the original: then Yours is kept)
        if (next.active === 'original' && !is(rec.original.fields)) next.mixed = true; // some parts are still the user's: "Creator's original" finishes it
        if (next.active === 'yours' && next.yours.world) next.worldPending = true;
        return next;
    }
    const signs = data => new Set(entriesOf(data).map(signOf));
    // The user's lorebook goes back into the World Info. What was there goes to History when it holds something of the user's.
    async function lorePlan(rec) {
        const kept = rec.yours.world, live = await readWorld(kept.name), plan = carryWorld(kept.data, rec.originalWorld, live), now = signs(live);
        return { name: kept.name, live, data: plan.data, added: plan.added, touched: Boolean(live && (plan.added || !rec.originalWorld || entriesOf(rec.originalWorld).some(e => !now.has(signOf(e))))) };
    }
    const keepInHistory = (card, rec, lore) => ctx.snapshotStore.saveSnapshot({
        avatar: card.avatar, cardName: card.fields.name || card.avatar, sourcePath: rec.sourcePath, folder: here || '',
        appliedFields: [...CONTENT_KEYS], localFields: cloneFields(card.fields), world: lore?.live ? { name: lore.name, data: lore.live } : null, prevVersion: rec, why: 'switch',
    });
    const doneWith = rec => { const { switching, originalWorld, worldPending, mixed, ...next } = rec; next.yours = { ...next.yours, world: null }; return next; };
    async function finishLore(card, rec) {
        const lore = await lorePlan(rec), snap = lore.touched ? keepInHistory(card, rec, lore) : null;
        const saved = await ctx.jobs.run({ kind: 'save-world', name: lore.name, data: lore.data }, 30000);
        if (!saved.ok) { if (snap) ctx.snapshotStore.deleteSnapshot(snap.id); throw new Refused(`Your lorebook "${lore.name}" couldn't be put back yet. It is kept safely; try again. ${saved.error}`.trim()); }
        const next = { ...doneWith(rec), active: 'yours' };
        put(card.avatar, next);
        if (snap) ctx.snapshotStore.updateSnapshot(snap.id, { activeAfter: 'yours', after: ctx.stateNow(card.avatar, CONTENT_KEYS, lore.data) });
        return next;
    }

    // ---------- the switch ----------
    async function toOriginal(card, rec) {
        const live = card.fields, avatar = card.avatar, tied = ctx.worldOf(card), book = rec.original.fields.character_book;
        const shared = tied?.sharedWith || 0, swap = Boolean(tied && hasLorebookEntries(book) && !shared);
        const before = swap ? await readWorld(tied.name) : null;
        if (swap && !before) throw new Refused(`The lorebook "${tied.name}" couldn't be read, so nothing was changed.`);
        const next = clone(rec);
        if (!rec.mixed) next.yours = { fields: cloneFields(live), world: swap ? { name: tied.name, data: before } : null, savedAt: Date.now() }; // (mixed: Yours is saved already)
        delete next.mixed;
        next.switching = 'original';
        delete next.originalWorld;
        put(avatar, next);

        const keys = CONTENT_KEYS.filter(k => k !== 'character_book' || !tied || swap);
        const w = await write(avatar, next.original.fields, keys, live);
        if (w.state === 'not') { put(avatar, rec); throw new Refused(`SillyTavern didn't take the change. ${w.error}`.trim()); }
        if (w.state === 'unsure') return { ok: false, active: 'original', error: `SillyTavern didn't finish the switch. Your version is kept safely; click "Yours" to put it back. ${w.error}`.trim() };

        let warn = tied && shared && hasLorebookEntries(book) ? `The lorebook "${tied.name}" stays as it is: ${shared} other card${shared === 1 ? ' uses' : 's use'} it too.` : '';
        if (swap) {
            const saved = await ctx.jobs.run({ kind: 'save-world', name: tied.name, book }, 30000);
            const now = await readWorld(tied.name).catch(() => undefined);
            if (!saved.ok) warn = `The lorebook "${tied.name}" may still be yours: ${saved.error}`;
            if (now && !rec.mixed && diff.stableStringify(now.entries) === diff.stableStringify(before.entries)) next.yours.world = null; // it is still the user's
            else next.originalWorld = now ? { entries: now.entries } : null;
        }
        next.active = 'original';
        delete next.switching;
        put(avatar, next);
        return { ok: true, active: 'original', warn };
    }

    async function toYours(card, rec) {
        if (!rec.yours?.fields) throw new Refused('There is no version of yours for this card.');
        const live = card.fields, avatar = card.avatar, tied = ctx.worldOf(card), kept = rec.yours.world;
        const { fields, carried, left } = carryTexts(rec, live, tied || kept ? ['character_book'] : []);
        const lore = kept ? await lorePlan(rec) : null;
        // Nothing the user wrote is only in a place that is about to be overwritten.
        const snap = left.length || carried.length || lore?.touched ? keepInHistory(card, rec, lore) : null;
        const next = clone(rec);
        next.yours.fields = fields;
        if (lore) next.yours.world = { name: lore.name, data: lore.data };
        next.switching = 'yours';
        put(avatar, next);

        const keys = CONTENT_KEYS.filter(k => k !== 'character_book' || !tied || kept);
        const w = await write(avatar, fields, keys, live);
        if (w.state === 'not') { put(avatar, rec); if (snap) ctx.snapshotStore.deleteSnapshot(snap.id); throw new Refused(`SillyTavern didn't take the change. ${w.error}`.trim()); }
        if (w.state === 'unsure') return { ok: false, active: 'original', error: `SillyTavern didn't finish the switch. Your version is kept safely; click "Yours" again. ${w.error}`.trim() };
        if (lore) {
            const saved = await ctx.jobs.run({ kind: 'save-world', name: lore.name, data: lore.data }, 30000);
            if (!saved.ok) {
                const { switching, ...half } = next;
                put(avatar, { ...half, active: 'yours', worldPending: true });
                return { ok: false, active: 'yours', error: `Your texts are back, but not yet your lorebook "${lore.name}". It is kept safely; click "Yours" again. ${saved.error}`.trim() };
            }
        }
        put(avatar, { ...doneWith(next), active: 'yours' });
        if (snap) ctx.snapshotStore.updateSnapshot(snap.id, { activeAfter: 'yours', after: ctx.stateNow(avatar, CONTENT_KEYS, lore?.data || null) });
        return { ok: true, active: 'yours', carried: carried.map(diff.labelOf), left: left.map(diff.labelOf), loreAdded: lore?.added || 0 };
    }

    async function switchTo(avatar, target) {
        const card = ctx.readCard(avatar);
        if (!card || card.parseError || !card.fields) throw new Refused(card?.parseError || 'Card not found.');
        let rec = recordFor(card);
        if (!rec?.original?.fields) throw new Refused('No creator original is saved for this card yet.');
        if (rec.switching) { rec = settle(rec, card.fields); put(avatar, rec); }
        if (rec.worldPending) rec = await finishLore(card, rec);
        if ((rec.active === 'original' ? 'original' : 'yours') === target && !(rec.mixed && target === 'original')) return { ok: true, active: target };
        return target === 'original' ? toOriginal(card, rec) : toYours(card, rec);
    }

    return { cache, recordFor, put, putSoon, load, readWorld, follow, alone, switchTo, carryTexts, settle, Refused, flush: () => ctx.store.flush() };
}

module.exports = { createTwoVersions, Refused };
