// What is typed and not sent, one text for each chat (page/drafts.js, Batch 27). A store is { key: { t: text, at: time } }.
// key: "char:<avatar>|<chat file>" or "group:<id>|<chat>" (the people's key of shared/people.js). Without a page, for the unit tests.
export const MAX = 60;
const LONGEST = 100000, DAYS = 90;
export const keyOf = (person, file) => (person && file ? `${person}|${file}` : '');

export function clean(raw, now = Date.now()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const good = Object.entries(raw).filter(([k, d]) => k && typeof d?.t === 'string' && d.t.trim() && Number(d.at) > now - DAYS * 864e5);
    return Object.fromEntries(good.sort((a, b) => b[1].at - a[1].at).slice(0, MAX).map(([k, d]) => [k, { t: d.t.slice(0, LONGEST), at: Number(d.at) }]));
}
export const read = (store, key) => (key && Object.hasOwn(store || {}, key) ? store[key].t : '');
export function put(store, key, text, now = Date.now()) {
    if (!key) return store;
    const { [key]: _, ...rest } = store, t = String(text ?? '');
    return clean(t.trim() ? { ...rest, [key]: { t, at: now } } : rest, now);
}
export function move(store, from, to) {
    if (!from || !to || from === to || !Object.hasOwn(store, from)) return store;
    const { [from]: d, ...rest } = store;
    return { ...rest, [to]: d };
}
// A character got another file name
export const moveOwner = (store, from, to) => Object.fromEntries(Object.entries(store).map(([k, d]) => [k.startsWith(`${from}|`) ? `${to}|${k.slice(from.length + 1)}` : k, d]));
// Another tab wrote too: theirs, with what was changed here (keys)
export function merge(theirs, mine, keys, now = Date.now()) {
    const out = { ...clean(theirs, now) };
    for (const k of keys) { if (Object.hasOwn(mine, k)) out[k] = mine[k]; else delete out[k]; }
    return clean(out, now);
}
// How SillyTavern's server writes a name down (it says the new name of a chat as it was typed)
export const fileName = s => String(s ?? '').replace(/\.jsonl$/i, '').replace(/[/?<>\\:*|"\u0000-\u001f\u0080-\u009f]/g, '').replace(/[. ]+$/, '');

// What belongs in the box now that chat `to` is open. from: the one before ('' none), box: what stands there, first: the page
// has just begun. Gives { text, travels }: travels: typed with no chat open, it goes along until somebody writes on.
export function arrive(store, { from, to, box = '', first = false }) {
    const own = read(store, to);
    if (from || !to || !box.trim() || box === own) return { text: own, travels: false };
    // (after a restart SillyTavern itself puts the last text there, whosever it is)
    if (Object.entries(store).some(([k, d]) => k !== to && d.t === box)) return { text: own, travels: false };
    if (!own || box.startsWith(own) || first) return { text: box, travels: !first };
    return { text: `${own}\n${box}`, travels: false };
}
