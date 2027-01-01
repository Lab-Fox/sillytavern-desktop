// Co-pilot: applying a proposal, and taking it back. Every change follows
// the same steps: save the user's pending typing, read the item fresh,
// check the change still fits it (and still matches what the card showed),
// copy the file into the change journal (api.changes), write through
// SillyTavern (never around it), show the page the result, and read it back.
// Once the journal has the copy, every outcome keeps the change, so it can
// always be undone.
//
// Undo saves pending typing first, then puts the whole file back when
// nothing else changed it since (byte for byte); otherwise it puts back just
// this item when the item is still as the change left it; otherwise it shows
// both versions and lets the user pick.
'use strict';
const fs = require('fs');
const path = require('path');

// Card and lorebook entry fields, our names and SillyTavern's: fields.cjs.
const F = require('./fields.cjs');
const { CARD, ENTRY, cardValue, cardPatch, toRaw, fromRaw } = F;
const { UNSET, RESERVED, BAD_NAME, CHANGED, fail, same, hashNow, fold, edited, handleOf, written } = require('./apply-util.cjs');
const chat = require('./apply-chat.cjs');
const story = require('./apply-story.cjs');
const persona = require('./apply-persona.cjs');
const preset = require('./apply-preset.cjs');
const looks = require('./looks.cjs');
const build = require('./build.cjs');
const repair = require('./repair.cjs');
const settings = require('./settings.cjs');
const switches = require('./switches.cjs');
const MAX_NAME = 100;

const cardRel = (h, avatar) => `data/${h}/characters/${avatar}`;
const bookRel = (h, name) => `data/${h}/worlds/${name}.json`;
// A file name for a new card: unique in the folder whatever the case
// (Windows ignores it), and not the name of a chats folder an older
// character left behind (SillyTavern would put the new card's chats there).
function cardFileName(userDir, name) {
    let base = String(name).replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]/gu, '').replace(/[. ]+$/, '').trim().slice(0, MAX_NAME);
    if (!base || RESERVED.test(base)) base = 'character';
    const names = dir => { try { return fs.readdirSync(dir).map(f => f.toLowerCase()); } catch { return []; } };
    const cards = new Set(names(path.join(userDir, 'characters')));
    const chats = new Set(names(path.join(userDir, 'chats')));
    for (let i = 0; i < 10000; i++) {
        const c = `${base}${i || ''}`;
        if (!cards.has(`${c}.png`.toLowerCase()) && !chats.has(c.toLowerCase())) return c;
    }
    throw new Error('No free file name for that card.');
}

// What's wrong with a new lorebook's name (null: nothing).
function bookNameProblem(name, existing) {
    if (typeof name !== 'string' || !name.trim()) return 'A lorebook needs a name.';
    if (name !== name.trim() || /[. ]$/.test(name)) return 'A lorebook name can\'t start or end with a space or end with a dot.';
    if (BAD_NAME.test(name) || RESERVED.test(name)) return 'That name can\'t be a file name on Windows, or has characters you can\'t see.';
    if (Buffer.byteLength(name) > 200) return 'That name is too long.';
    const twin = existing.find(n => fold(n) === fold(name));
    if (twin) return `There is a lorebook called "${twin}" already.`;
    return null;
}

const entryOf = (data, uid) => {
    const ks = Object.keys(data?.entries || {}).filter(k => data.entries[k]?.uid === uid);
    return ks.length === 1 ? data.entries[ks[0]] : null;
};
// The same entry, also when SillyTavern 1.20 has put its filter in the new form meanwhile.
const sameField = (k, a, b) => same(a, b) || (k === 'characterFilter' && same(F.asRules({ characterFilter: a }), F.asRules({ characterFilter: b })));
const sameEntry = (a, b) => !!a && !!b && [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => sameField(k, a[k], b[k]));
const entryShown = e => (e ? { comment: e.comment ?? '', content: e.content ?? '' } : null);

// Does this SillyTavern keep an entry's character filter as a list of rules (from 1.20 on)?
async function filterIsList(api) {
    const v = await api.sillytavern.page('version').catch(() => null);
    // (the page knows it; an app from before says only the version)
    if (typeof v?.filterList === 'boolean') return v.filterList;
    const [a, b] = String(v?.version || '').split('.').map(Number);
    return a > 1 || (a === 1 && b >= 20);
}
// Our field values → SillyTavern's, checked. For a new entry. list: see filterIsList.
function entryValues(given, list = false) {
    if (!given || typeof given !== 'object' || Array.isArray(given)) return { error: 'The entry must be an object.' };
    // (an empty list is no filter, and both are kept in one place: the second would wipe the first)
    given = Object.fromEntries(Object.entries(given).filter(([k, v]) => !((k === 'onlyFor' || k === 'notFor') && Array.isArray(v) && !v.length)));
    const out = {};
    for (const [k, v] of Object.entries(given)) {
        if (!Object.hasOwn(ENTRY, k)) return { error: `"${k}" isn't a lorebook entry field the co-pilot can set (${Object.keys(ENTRY).join(', ')}).` };
        const bad = F.problem(ENTRY[k], v);
        if (bad) return { error: `"${k}" ${bad}.` };
        Object.assign(out, toRaw(k, v, null, list));
    }
    if (given.onlyFor?.length && given.notFor?.length) return { error: 'An entry can have "onlyFor" or "notFor", not both.' };
    if (out.position === 7 && !String(out.outletName ?? '').trim()) return { error: 'Position 7 (an outlet) needs an "outletName".' };
    return { values: out };
}
// The value a change leads to: "find" and "replace" for texts, else "set".
function newValue(spec, current, p) {
    if ('set' in p) { const bad = F.problem(spec, p.set); return bad ? { error: `The new value ${bad}.` } : { value: p.set }; }
    return edited(current, p, spec.kind);
}

const lists = api => api.sillytavern.page('lists');
// Entries of a lorebook the card carries itself and that exists nowhere else
// (never imported): SillyTavern replaces it by the linked one when it saves the card.
function ownEntries(card, books) {
    const n = card?.data?.character_book?.entries?.length || 0, linked = cardValue(card, 'lorebook');
    return n && !(linked && (books || []).includes(linked)) ? n : 0;
}
const OWN_BOOK = n => `This card carries a lorebook of its own (${n} entr${n === 1 ? 'y' : 'ies'}) that isn't imported yet, and linking another one would replace it. Import it in SillyTavern first (the globe button in the character panel), or put the new entries into it after that.`;
// (find and replace depend only on their own passage, which is looked for when
// they are written: several of them for one text can all be applied)
const changedSince = (p, now) => !('find' in p) && p.shown && Object.hasOwn(p.shown, 'current') && !same(p.shown.current, now);

// What a card shows before Apply: the value it replaces, or the entry it deletes.
// absent: it was looked for and isn't there (null: it couldn't be read).
async function currentOf(api, p, turn = {}) {
    try {
        if (story.OPS.has(p.op)) return await story.currentOf(api, p, turn);
        if (chat.OPS.has(p.op)) return await chat.currentOf(api, p, turn);
        if (looks.OPS.has(p.op)) return await looks.currentOf(api, p);
        if (persona.OPS.has(p.op)) return await persona.currentOf(api, p, turn);
        if (repair.OPS.has(p.op)) return await repair.currentOf(api, p);
        if (settings.OPS.has(p.op)) return await settings.currentOf(api, p);
        if (switches.OPS.has(p.op)) return await switches.currentOf(api, p);
        if (preset.OPS.has(p.op)) return await preset.currentOf(api, p);
        if (p.op === 'edit_card' && Object.hasOwn(CARD, p.field)) {
            const c = await api.sillytavern.request('POST', '/api/characters/get', { avatar_url: p.avatar });
            return { current: cardValue(c, p.field), ...(p.field === 'lorebook' ? { embedded: ownEntries(c, (await lists(api)).lorebooks) } : {}) };
        }
        if (p.op === 'edit_lorebook_entry' && Object.hasOwn(ENTRY, p.field)) {
            const e = entryOf(await api.sillytavern.request('POST', '/api/worldinfo/get', { name: p.book }), p.uid);
            return e ? { current: fromRaw(p.field, e), ...(p.field === 'position' ? { outlet: String(e.outletName ?? '') } : {}), ...('filter' in ENTRY[p.field] ? F.otherFilter(p.field, e, await filterIsList(api), p.set) : {}) } : { absent: true };
        }
        if (p.op === 'delete_lorebook_entry') {
            const e = entryOf(await api.sillytavern.request('POST', '/api/worldinfo/get', { name: p.book }), p.uid);
            return e ? { current: entryShown(e) } : { absent: true };
        }
    } catch { /* nothing to show */ }
    return null;
}

// ---- applying ----
async function applyProposal(api, p) {
    const folder = api.sillytavern.folder();
    try {
        if (story.OPS.has(p.op)) return await story.applyStory(api, p);
        if (chat.OPS.has(p.op)) return await chat.applyChat(api, p);
        if (looks.OPS.has(p.op)) return await looks.applyLook(api, p);
        if (build.OPS.has(p.op)) return await build.apply(api, p);
        if (repair.OPS.has(p.op)) return await repair.apply(api, p);
        if (settings.OPS.has(p.op)) return await settings.apply(api, p);
        if (switches.OPS.has(p.op)) return await switches.apply(api, p);
        if (persona.OPS.has(p.op)) return await persona.applyPersona(api, p);
        if (preset.OPS.has(p.op)) return await preset.applyPreset(api, p);
        switch (p.op) {
            case 'edit_card': return await editCard(api, folder, p);
            case 'create_card': return await createCard(api, folder, p);
            case 'create_lorebook': return await createBook(api, folder, p);
            case 'edit_lorebook_entry': return await editEntry(api, folder, p);
            case 'add_lorebook_entry': return await addEntry(api, folder, p);
            case 'delete_lorebook_entry': return await deleteEntry(api, folder, p);
            default: return fail('Applying this kind of change comes in the next version of the co-pilot.');
        }
    } catch (e) {
        return fail(e.message || String(e));
    }
}

async function editCard(api, folder, p) {
    if (!Object.hasOwn(CARD, p.field)) return fail(`"${p.field}" isn't a card field the co-pilot can change.`);
    if (!(await lists(api)).characters.some(c => c.avatar === p.avatar)) return fail(`There is no character ${p.avatar}.`);
    const h = await handleOf(api);
    const rel = cardRel(h, p.avatar);
    if (!fs.existsSync(path.join(folder, rel))) return fail(`The card ${p.avatar} isn't in this SillyTavern's data folder, so no copy could be kept: nothing was written.`);
    await api.sillytavern.page('characterFlush', { avatar: p.avatar }); // the user's typing in the open form goes first
    const card = await api.sillytavern.request('POST', '/api/characters/get', { avatar_url: p.avatar });
    const current = cardValue(card, p.field);
    if (changedSince(p, current)) return fail(CHANGED);
    const r = newValue(CARD[p.field], current, p);
    if (r.error) return fail(r.error);
    if (same(r.value, current)) return fail('It is already like that: nothing to change.');
    if (p.field === 'lorebook' && r.value && !((await lists(api)).lorebooks || []).includes(r.value)) return fail(`There is no lorebook called ${r.value}.`);
    const own = p.field === 'lorebook' && r.value ? ownEntries(card, (await lists(api)).lorebooks) : 0;
    if (own) return fail(OWN_BOOK(own));
    // (SillyTavern writes the linked lorebook into the card when it saves it: Undo puts the old one back)
    const before = { value: current, ...(p.field === 'lorebook' ? { book: card?.data?.character_book ?? null } : {}) };
    const journal = await api.changes.record({ folder, kind: 'card-field', target: { avatar: p.avatar, field: p.field }, before, after: { value: r.value }, files: [rel] });
    const change = { journal, op: p.op, target: { avatar: p.avatar, field: p.field, name: card.name }, file: rel };
    return written(api, journal, change, async () => {
        await api.sillytavern.request('POST', '/api/characters/merge-attributes', cardPatch(p.avatar, p.field, r.value));
        // The form shows the new value (and saves the user's typing with it).
        await api.sillytavern.page('characterRefresh', { avatar: p.avatar, field: p.field });
    }, async () => {
        const check = await api.sillytavern.request('POST', '/api/characters/get', { avatar_url: p.avatar });
        return same(cardValue(check, p.field), r.value) ? null : 'SillyTavern saved something else than proposed. Undo puts the card back.';
    });
}

async function createCard(api, folder, p) {
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (!name || name.length > MAX_NAME) return fail('A new character needs a name (at most 100 characters).');
    const body = { ch_name: name };
    for (const [k, v] of Object.entries(p.fields || {})) {
        if (!Object.hasOwn(CARD, k)) return fail(`"${k}" isn't a card field the co-pilot can set.`);
        const bad = F.problem(CARD[k], v);
        if (bad) return fail(`"${k}" ${bad}.`);
        body[CARD[k].create || k] = v;
    }
    if (body.world && !((await lists(api)).lorebooks || []).includes(body.world)) return fail(`There is no lorebook called ${body.world}.`);
    const h = await handleOf(api);
    const userDir = path.join(folder, 'data', h);
    if (!fs.existsSync(path.join(userDir, 'characters'))) return fail('This SillyTavern\'s characters aren\'t in its data folder, so no copy could be kept: nothing was made.');
    const base = cardFileName(userDir, name);
    const avatar = `${base}.png`;
    const rel = cardRel(h, avatar);
    const journal = await api.changes.record({ folder, kind: 'card-create', target: { avatar }, before: null, after: { name, fields: p.fields || {} }, files: [rel] });
    const change = { journal, op: p.op, target: { avatar, name, chats: base }, file: rel };
    let made = '';
    return written(api, journal, change, async () => {
        made = String(await api.sillytavern.request('POST', '/api/characters/create', { ...body, file_name: base })).trim();
        await api.sillytavern.page('characterListRefresh');
    }, async () => (made === avatar && fs.existsSync(path.join(folder, rel)) ? null : `SillyTavern made the card as ${made || 'nothing'} instead of ${avatar}.`));
}

async function createBook(api, folder, p) {
    const problem = bookNameProblem(p.name, (await lists(api)).lorebooks || []);
    if (problem) return fail(problem);
    const h = await handleOf(api);
    const rel = bookRel(h, p.name);
    if (!fs.existsSync(path.dirname(path.join(folder, rel)))) return fail('This SillyTavern\'s lorebooks aren\'t in its data folder, so no copy could be kept: nothing was made.');
    if (fs.existsSync(path.join(folder, rel))) return fail(`There is a lorebook file called ${p.name} already.`);
    const journal = await api.changes.record({ folder, kind: 'lorebook-create', target: { book: p.name }, before: null, after: { entries: {} }, files: [rel] });
    const change = { journal, op: p.op, target: { book: p.name }, file: rel };
    return written(api, journal, change,
        () => api.sillytavern.page('lorebookSave', { name: p.name, data: { entries: {} } }),
        async () => (fs.existsSync(path.join(folder, rel)) ? null : 'SillyTavern didn\'t save the new lorebook.'));
}

// The book, read fresh after the editor's pending save went out.
async function readBook(api, folder, name) {
    if (!((await lists(api)).lorebooks || []).includes(name)) throw new Error(`There is no lorebook called ${name}.`);
    const h = await handleOf(api);
    const rel = bookRel(h, name);
    if (!fs.existsSync(path.join(folder, rel))) throw new Error(`The lorebook ${name} isn't in this SillyTavern's data folder, so no copy could be kept: nothing was written.`);
    await api.sillytavern.page('lorebookFlush');
    return { data: await api.sillytavern.request('POST', '/api/worldinfo/get', { name }), rel };
}
const bookNow = (api, name) => api.sillytavern.request('POST', '/api/worldinfo/get', { name });

async function editEntry(api, folder, p) {
    if (!Object.hasOwn(ENTRY, p.field)) return fail(`"${p.field}" isn't a lorebook entry field the co-pilot can change.`);
    const { data, rel } = await readBook(api, folder, p.book);
    const entry = entryOf(data, p.uid);
    if (!entry) return fail(`The lorebook ${p.book} has no entry ${p.uid} (or more than one).`);
    const current = fromRaw(p.field, entry);
    if (changedSince(p, current)) return fail(CHANGED);
    const r = newValue(ENTRY[p.field], current, p);
    if (r.error) return fail(r.error);
    const values = toRaw(p.field, r.value, entry, 'filter' in ENTRY[p.field] && await filterIsList(api));
    // (already so, also in what it needs: a probability that is turned off isn't)
    if (same(r.value, current) && Object.entries(values).every(([k, v]) => k === ENTRY[p.field].raw || same(entry[k], v))) return fail('It is already like that: nothing to change.');
    if (p.field === 'content' && !r.value.trim()) return fail('The content can\'t be empty (an entry without content does nothing): turn the entry off, or delete it.');
    if (p.field === 'position' && r.value === 7 && !String(entry.outletName ?? '').trim()) return fail('Position 7 (an outlet) needs an outlet name: set "outletName" first.');
    if (p.field === 'outletName' && !r.value.trim() && entry.position === 7) return fail('This entry goes to an outlet, so it needs its name: change its position first.');
    const afterEntry = { ...entry, ...values };
    const journal = await api.changes.record({ folder, kind: 'lorebook-entry', target: { book: p.book, uid: p.uid, field: p.field }, before: { entry }, after: { entry: afterEntry }, files: [rel] });
    const change = { journal, op: p.op, target: { book: p.book, uid: p.uid, field: p.field }, file: rel };
    return written(api, journal, change,
        () => api.sillytavern.page('lorebookEntry', { name: p.book, op: 'set', uid: p.uid, values, expect: entry }),
        async () => { const now = entryOf(await bookNow(api, p.book), p.uid); return now && Object.entries(values).every(([k, v]) => same(now[k], v)) ? null : 'SillyTavern saved something else than proposed. Undo puts the entry back.'; });
}

async function addEntry(api, folder, p) {
    const v = entryValues(p.entry, !!(p.entry?.onlyFor || p.entry?.notFor) && await filterIsList(api));
    if (v.error) return fail(v.error);
    if (!v.values.content && !(v.values.key || []).length) return fail('A new entry needs some content or keys.');
    const { rel } = await readBook(api, folder, p.book);
    const journal = await api.changes.record({ folder, kind: 'lorebook-entry-add', target: { book: p.book }, before: null, after: { values: v.values }, files: [rel] });
    const change = { journal, op: p.op, target: { book: p.book, uid: null }, file: rel };
    return written(api, journal, change, async () => {
        const r = await api.sillytavern.page('lorebookEntry', { name: p.book, op: 'add', values: v.values });
        change.target.uid = r?.uid ?? null;
    }, async () => {
        const added = entryOf(await bookNow(api, p.book), change.target.uid);
        change.added = added;
        return added && Object.entries(v.values).every(([k, x]) => same(added[k], x)) ? null : 'SillyTavern saved something else than proposed. Undo takes the entry out.';
    });
}

async function deleteEntry(api, folder, p) {
    const { data, rel } = await readBook(api, folder, p.book);
    const entry = entryOf(data, p.uid);
    if (!entry) return fail(`The lorebook ${p.book} has no entry ${p.uid} (or more than one).`);
    if (changedSince(p, entryShown(entry))) return fail(CHANGED);
    const journal = await api.changes.record({ folder, kind: 'lorebook-entry-delete', target: { book: p.book, uid: p.uid }, before: { entry }, after: null, files: [rel] });
    const change = { journal, op: p.op, target: { book: p.book, uid: p.uid, comment: entry.comment }, file: rel };
    return written(api, journal, change,
        async () => { const r = await api.sillytavern.page('lorebookEntry', { name: p.book, op: 'delete', uid: p.uid, expect: entry }); if (r?.original) change.original = r.original; },
        async () => (entryOf(await bookNow(api, p.book), p.uid) ? 'The entry is still there.' : null));
}

// ---- taking it back ----
const GONE = 'It isn\'t there under that name any more (renamed or deleted).';
// choice: undefined (decide), 'mine' (put mine back over a later change),
// 'file' (put the whole file back as it was), 'keep' (leave it as it is now).
async function undoChange(api, change, { choice } = {}) {
    const e = api.changes.get(change.journal);
    if (!e) return fail('Its backup is gone (old backups are removed after a while: see the page Changes), so it can\'t be undone.', { gone: true });
    if (choice === 'keep') return { ok: true, how: 'kept' };
    // Page-held kinds: per item only (the page saves those files whole).
    if (story.OPS.has(change.op)) { try { return await story.undoStory(api, change, e, { choice }); } catch (err) { return fail(err.message || String(err)); } }
    if (chat.OPS.has(change.op)) {
        if (choice === 'file') return fail('Put back just the messages: the whole chat file can\'t be put back while SillyTavern holds it.');
        return chat.undoChat(api, change, e, { choice });
    }
    if (repair.OPS.has(change.op)) { try { return await repair.undo(api, change, e, { choice }); } catch (err) { return fail(err.message || String(err)); } }
    if (switches.OPS.has(change.op)) { try { return await switches.undo(api, change, e, { choice }); } catch (err) { return fail(err.message || String(err)); } }
    if (settings.OPS.has(change.op)) { try { return await settings.undo(api, change, e, { choice }); } catch (err) { return fail(err.message || String(err)); } }
    if (build.OPS.has(change.op)) { try { return await build.undo(api, change, e, { choice }); } catch (err) { return fail(err.message || String(err)); } }
    if (looks.OPS.has(change.op)) return choice === 'file' ? fail('Put back just the look: settings.json holds every other setting too.') : looks.undoLook(api, change, e, { choice });
    if (persona.OPS.has(change.op)) {
        if (choice === 'file') return fail('Put back just the persona: settings.json holds every other setting too.');
        return persona.undoPersona(api, change, e, { choice });
    }
    if (preset.OPS.has(change.op)) {
        if (choice === 'file') return fail('Put back just the preset change: Undo puts the whole preset file back by itself when nothing else changed it.');
        return preset.undoPreset(api, change, e, { choice });
    }
    const f = e.files[0];
    // Op and target come from the journal, not from anything stored with the proposal.
    const op = change.op;
    const t = e.target || change.target;
    const isCard = op === 'edit_card' || op === 'create_card';
    try {
        // The user's pending typing goes first, so nothing of it is lost or saved over the undo.
        if (op === 'edit_card') await api.sillytavern.page('characterFlush', { avatar: t.avatar });
        else if (!isCard) await api.sillytavern.page('lorebookFlush');
        // Renamed (or deleted) since: nothing under the old name is made anew.
        if (f.existed && !fs.existsSync(f.path)) return fail('It isn\'t there under that name any more (renamed or deleted?), so nothing was changed.');
        const unchanged = e.finished && f.existed !== undefined && hashNow(f.path) === f.afterSha256 && (f.afterSha256 !== null || !f.existed);
        const refresh = async () => {
            if (op === 'edit_card') await api.sillytavern.page('characterRefresh', { avatar: t.avatar, field: t.field });
            else if (op === 'create_card') await api.sillytavern.page('characterListRefresh');
            else await api.sillytavern.page('lorebookReload', { name: t.book });
        };
        const wholeFile = async () => { await api.changes.restoreFile(change.journal, f.path, { force: true }); await refresh(); return { ok: true, how: 'file' }; };
        if (choice === 'file') {
            if (op === 'create_card' || op === 'create_lorebook') return fail('Use "Delete" for something the co-pilot made.');
            return await wholeFile();
        }
        switch (op) {
            case 'edit_card': {
                if (!f.existed) return fail('No copy of this card was kept, so it can\'t be put back.');
                if (unchanged && !choice) return await wholeFile();
                const card = await api.sillytavern.request('POST', '/api/characters/get', { avatar_url: t.avatar });
                const current = cardValue(card, t.field);
                if (!same(current, e.after.value) && choice !== 'mine') return { conflict: { current, before: e.before.value, after: e.after.value } };
                const patch = cardPatch(t.avatar, t.field, e.before.value);
                // (the merge route joins objects, so the book in the card goes first)
                if (t.field === 'lorebook' && 'book' in e.before && !same(card?.data?.character_book, e.before.book)) {
                    await api.sillytavern.request('POST', '/api/characters/merge-attributes', { avatar: t.avatar, data: { character_book: UNSET } });
                    if (e.before.book) patch.data.character_book = e.before.book;
                }
                await api.sillytavern.request('POST', '/api/characters/merge-attributes', patch);
                await refresh();
                return { ok: true, how: 'item' };
            }
            case 'edit_lorebook_entry': {
                if (unchanged && !choice) return await wholeFile();
                const was = e.before.entry, left = e.after.entry;
                // Everything this change touched (a probability also turns its switch on).
                const touched = Object.keys(left).filter(k => !same(left[k], was[k]));
                const say = x => fromRaw(t.field, x);
                const now = entryOf(await bookNow(api, t.book), t.uid);
                if (!now) return { conflict: { current: '(the entry was deleted)', before: say(was), after: say(left) }, noMine: true };
                // (one that is back already is fine: SillyTavern's editor empties "role" by itself)
                if (!touched.every(k => sameField(k, now[k], left[k]) || sameField(k, now[k], was[k])) && choice !== 'mine') return { conflict: { current: say(now), before: say(was), after: say(left) } };
                // (undefined: the entry didn't have it; SillyTavern's own value for that)
                const back = touched.filter(k => !sameField(k, now[k], was[k]));
                if (back.length) await api.sillytavern.page('lorebookEntry', { name: t.book, op: 'set', uid: t.uid, values: Object.fromEntries(back.filter(k => was[k] !== undefined).map(k => [k, was[k]])), drop: back.filter(k => was[k] === undefined), expect: now });
                return { ok: true, how: 'item' };
            }
            case 'add_lorebook_entry': {
                if (unchanged && !choice) return await wholeFile();
                const uid = change.target?.uid;
                // (the app closed while it was written: which entry it became isn't known)
                if (uid == null) return hashNow(f.path) === f.sha256 ? { ok: true, how: 'nothing to undo', note: 'It was never written.' } : { conflict: { current: '(the app closed while the entry was added: look in the lorebook)', before: '(no entry)', after: e.after?.values?.content ?? '' }, noMine: true };
                const now = entryOf(await bookNow(api, t.book), uid);
                if (!now) return { ok: true, how: 'gone already' };
                if (!sameEntry(now, change.added) && choice !== 'mine') return { conflict: { current: now.content, before: '(no entry)', after: change.added?.content ?? '' } };
                await api.sillytavern.page('lorebookEntry', { name: t.book, op: 'delete', uid, expect: now });
                return { ok: true, how: 'item' };
            }
            case 'delete_lorebook_entry': {
                if (unchanged && !choice) return await wholeFile();
                const now = entryOf(await bookNow(api, t.book), t.uid);
                if (now) return { conflict: { current: now.content, before: e.before.entry.content, after: '(deleted)' }, noMine: true };
                await api.sillytavern.page('lorebookEntry', { name: t.book, op: 'put', uid: t.uid, entry: e.before.entry, ...(change.original ? { original: change.original } : {}) });
                return { ok: true, how: 'item' };
            }
            case 'create_card': {
                if (!fs.existsSync(f.path)) return { ok: true, how: 'gone already', note: GONE };
                if (!unchanged && choice !== 'mine') return { conflict: { current: 'The card was changed after it was made (perhaps by chatting with it).', before: '(no card)', after: change.target?.name ?? t.avatar } };
                // Chats made with it stay: only the card goes.
                const chatsDir = path.join(path.dirname(path.dirname(f.path)), 'chats', change.target?.chats ?? t.avatar.replace(/\.png$/i, ''));
                let keepChats = false;
                try { keepChats = fs.readdirSync(chatsDir).length > 0; } catch { /* no chats folder */ }
                await api.sillytavern.page('characterDelete', { avatar: t.avatar, keepChats });
                return { ok: true, how: 'item', note: keepChats ? 'The card is deleted; its chats were kept.' : '' };
            }
            case 'create_lorebook': {
                if (!fs.existsSync(f.path)) return { ok: true, how: 'gone already', note: GONE };
                if (!unchanged && choice !== 'mine') return { conflict: { current: 'The lorebook was changed after it was made.', before: '(no lorebook)', after: t.book } };
                await api.sillytavern.page('lorebookDelete', { name: t.book });
                return { ok: true, how: 'item' };
            }
            default: return fail('This change can\'t be undone here.');
        }
    } catch (err) {
        return fail(err.message || String(err));
    }
}

module.exports = { applyProposal, undoChange, currentOf, CARD, ENTRY, cardFileName, bookNameProblem, edited, entryValues };
