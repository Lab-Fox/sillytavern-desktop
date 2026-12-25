// A lorebook as a list one can read (Batch 32): what stands in a row, finding, and why an entry comes up or doesn't.
// Without a page, for the unit tests. The page: page/lore.js. Entries are SillyTavern's own (scripts/world-info.js).
const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v.map(x => String(x ?? '').trim()).filter(Boolean) : []);
const flat = s => str(s).replace(/\s+/g, ' ').trim();

export const kindOf = e => (e?.constant ? 'always' : e?.vectorized ? 'meaning' : 'keys');
export const KINDS = { always: 'Always there', keys: 'By keyword', meaning: 'By meaning' };
// { text, own }: own false when it has no title: its keywords stand there, or how its text begins
export function nameOf(e) {
    const title = flat(e?.comment); if (title) return { text: title, own: true };
    return { text: list(e?.key).join(', ') || flat(e?.content).slice(0, 90) || 'Empty entry', own: false };
}
export function underOf(e) {
    const keys = list(e?.key).join(', '), kind = kindOf(e);
    if (kind === 'always') return KINDS.always;
    if (!flat(e?.comment)) return keys ? 'No title, so its keywords stand here' : 'No title and no keywords';
    return keys || (kind === 'meaning' ? KINDS.meaning : 'No keywords');
}
// SillyTavern's own guess for tokens
export const sizeOf = e => Math.ceil(str(e?.content).length / 3.35);

// ---- Finding ----
const low = s => str(s).toLowerCase();
// Every word somewhere in title, keywords or text. Gives Map(entry → '' or the place in the text, when it is only there)
export function find(entries, query) {
    const words = low(query).split(/\s+/).filter(Boolean), out = new Map();
    for (const e of entries) {
        const head = low([e.comment, ...list(e.key), ...list(e.keysecondary)].join('\n')), text = low(e.content);
        if (!words.every(w => head.includes(w) || text.includes(w))) continue;
        const only = words.find(w => !head.includes(w)); let bit = '';
        if (only) { const all = str(e.content), at = text.indexOf(only), from = Math.max(0, at - 30); bit = `${from ? '…' : ''}${flat(all.slice(from, at + only.length + 60))}${at + only.length + 60 < all.length ? '…' : ''}`; }
        out.set(e, bit);
    }
    return out;
}
export const FILTERS = [['on', 'On'], ['used', 'In the last reply'], ['untitled', 'Without a title']];
// used: Set of uids that went out with the last reply
export const passes = (e, filter, used) => (filter === 'on' ? !e.disable : filter === 'used' ? !!used?.has(Number(e.uid)) : filter === 'untitled' ? !flat(e.comment) : true);

// Moved in the user's own order: the uids anew. to: the uid it stands before, null: at the end
export function moved(uids, uid, to) {
    if (uid === to || !uids.includes(uid)) return uids;
    const rest = uids.filter(u => u !== uid), at = to === null ? rest.length : rest.indexOf(to);
    if (at < 0) return uids;
    rest.splice(at, 0, uid);
    return rest;
}

// ---- Would it come up? SillyTavern itself says which (its scan, as a trial); here is only the reason ----
function regexOf(key) {
    const m = /^\/([\w\W]+?)\/([gimsuy]*)$/.exec(key);
    if (!m || /(^|[^\\])\//.test(m[1])) return null;
    try { return new RegExp(m[1].replace('\\/', '/'), m[2].replace(/[gy]/g, '')); } catch { return null; }
}
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// settings: { caseSensitive, wholeWords } SillyTavern's own, for an entry that has none
export function hits(text, key, e = {}, settings = {}) {
    const k = String(key ?? '').trim(), re = regexOf(k); if (!k) return false;
    if (re) return re.test(`\x01${text}`);
    const same = e.caseSensitive ?? settings.caseSensitive, a = same ? str(text) : low(text), b = same ? k : k.toLowerCase();
    if (!(e.matchWholeWords ?? settings.wholeWords) || /\s/.test(b)) return a.includes(b);
    return new RegExp(`(?:^|\\W)${escape(b)}(?:$|\\W)`).test(a);
}
const some = l => (l.length > 4 ? `${l.slice(0, 4).join(', ')} …` : l.join(', '));
// came: SillyTavern took it. pass: its filter lets this character in. fill: SillyTavern's macros in keywords
export function why(e, { came, text, settings = {}, pass = true, fill = s => s }) {
    const keys = list(e.key), other = e.selective !== false ? list(e.keysecondary) : [], has = k => hits(text, fill(k), e, settings), hit = keys.find(has), chance = came && e.useProbability && Number(e.probability) < 100 ? `, ${Number(e.probability)} of 100 times` : '';
    if (came) return `${e.constant ? KINDS.always : hit ? `“${hit}” is in it` : 'Another entry brings it along'}${chance}`;
    if (e.disable) return 'Switched off';
    if (Array.isArray(e.triggers) && e.triggers.length && !e.triggers.includes('normal')) return 'Not for normal replies';
    if (!pass) return 'Not for this character';
    if (Number(e.delay) > 1) return `Waits until the chat has ${Number(e.delay)} messages`;
    if (!hit && !e.constant) return kindOf(e) === 'meaning' ? "By meaning: can't be tried here" : keys.length ? 'None of its keywords' : 'It has no keywords';
    if (e.delayUntilRecursion) return 'Only when another entry brings it along';
    if (other.length && !e.constant) {
        const there = other.filter(has), logic = Number(e.selectiveLogic) || 0;
        if (logic === 0 && !there.length) return `Also needs one of: ${some(other)}`;
        if (logic === 3 && there.length < other.length) return `Also needs: ${some(other.filter(k => !there.includes(k)))}`;
        if (logic === 2 && there.length) return `Not together with: ${some(there)}`;
        if (logic === 1 && there.length === other.length) return `Not when all of these are there: ${some(other)}`;
    }
    if (str(e.group).trim()) return 'Another entry of its group came';
    return 'No room left for it';
}

// ---- Where a lorebook is used ----
// uses: { all, card, person, chat, you }
export function usedWords(u, { person = '' } = {}) {
    const l = [u.all && 'everywhere', (u.card || u.person) && `with ${person || 'this character'}`, u.chat && 'in this chat', u.you && 'with you'].filter(Boolean);
    return l.length ? `Used ${l.join(', ')}` : 'Not in use';
}
