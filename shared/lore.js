// A lorebook as a list one can read (Batch 32): what stands in a row, finding, and why an entry comes up or doesn't.
// Without a page, for the unit tests. The page: page/lore.js. Entries are SillyTavern's own (scripts/world-info.js).
import { Tx } from './say.js';
const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v.map(x => String(x ?? '').trim()).filter(Boolean) : []);
const flat = s => str(s).replace(/\s+/g, ' ').trim();

export const kindOf = e => (e?.constant ? 'always' : e?.vectorized ? 'meaning' : 'keys');
export const KINDS = { always: Tx('Always there'), keys: Tx('By keyword'), meaning: Tx('By meaning') };
// { text, own }: own false when it has no title: its keywords stand there, or how its text begins
export function nameOf(e) {
    const title = flat(e?.comment); if (title) return { text: title, own: true };
    return { text: list(e?.key).join(', ') || flat(e?.content).slice(0, 90) || Tx('Empty entry'), own: false };
}
export function underOf(e) {
    const keys = list(e?.key).join(', '), kind = kindOf(e);
    if (kind === 'always') return KINDS.always;
    if (!flat(e?.comment)) return keys ? Tx('No title, so its keywords stand here') : Tx('No title and no keywords');
    return keys || (kind === 'meaning' ? KINDS.meaning : Tx('No keywords'));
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
export const FILTERS = [['on', Tx('On')], ['used', Tx('In the last reply')], ['untitled', Tx('Without a title')]];
// used: Set of uids that went out with the last reply
export const passes = (e, filter, used) => (filter === 'on' ? !e.disable : filter === 'used' ? !!used?.has(Number(e.uid)) : filter === 'untitled' ? !flat(e.comment) : true);

// Moved in the user's own order: the uids anew. uid: one or several (they stay together); to: the uid they stand before, null: at the end
export function moved(uids, uid, to) {
    const go = new Set([uid].flat()), mine = uids.filter(u => go.has(u)); let next = to;
    while (next !== null && go.has(next)) { const i = uids.indexOf(next) + 1; next = i > 0 && i < uids.length ? uids[i] : null; } // (dropped on one that goes along)
    if (!mine.length || (mine.length === 1 && uid === to)) return uids;
    const rest = uids.filter(u => !go.has(u)), at = next === null ? rest.length : rest.indexOf(next);
    if (at < 0) return uids;
    rest.splice(at, 0, ...mine);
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
    const keys = list(e.key), other = e.selective !== false ? list(e.keysecondary) : [], has = k => hits(text, fill(k), e, settings), hit = keys.find(has), chance = came && e.useProbability && Number(e.probability) < 100 ? Tx(', {probability} of 100 times', { probability: Number(e.probability) }) : '';
    if (came) return `${e.constant ? KINDS.always : hit ? Tx('“{hit}” is in it', { hit }) : Tx('Another entry brings it along')}${chance}`;
    if (e.disable) return Tx('Switched off');
    if (Array.isArray(e.triggers) && e.triggers.length && !e.triggers.includes('normal')) return Tx('Not for normal replies');
    if (!pass) return Tx('Not for this character');
    if (Number(e.delay) > 1) return Tx('Waits until the chat has {delay} messages', { delay: Number(e.delay) });
    if (!hit && !e.constant) return kindOf(e) === 'meaning' ? Tx("By meaning: can't be tried here") : keys.length ? Tx('None of its keywords') : Tx('It has no keywords');
    if (e.delayUntilRecursion) return Tx('Only when another entry brings it along');
    if (other.length && !e.constant) {
        const there = other.filter(has), logic = Number(e.selectiveLogic) || 0;
        if (logic === 0 && !there.length) return Tx('Also needs one of: {some}', { some: some(other) });
        if (logic === 3 && there.length < other.length) return Tx('Also needs: {some}', { some: some(other.filter(k => !there.includes(k))) });
        if (logic === 2 && there.length) return Tx('Not together with: {some}', { some: some(there) });
        if (logic === 1 && there.length === other.length) return Tx('Not when all of these are there: {some}', { some: some(other) });
    }
    if (str(e.group).trim()) return Tx('Another entry of its group came');
    return Tx('No room left for it');
}

// ---- Where a lorebook is used ----
// uses: { all, card, person, chat, you }
export function usedWords(u, { person = '' } = {}) {
    const l = [u.all && 'everywhere', (u.card || u.person) && Tx('with {person}', { person: person || Tx('this character') }), u.chat && Tx('in this chat'), u.you && Tx('with you')].filter(Boolean);
    return l.length ? Tx('Used {l}', { l: l.join(', ') }) : Tx('Not in use');
}

// ---- The entry beside the list (Batch 33) ----
// Where it stands in the prompt: SillyTavern's position, in the chat with its role
export const PLACES = [['0', Tx('Before the character')], ['1', Tx('After the character')], ['5', Tx('Before the example messages')], ['6', Tx('After the example messages')], ['2', Tx("Above the author's note")], ['3', Tx("Below the author's note")], ['4:0', Tx('In the chat, as system')], ['4:1', Tx('In the chat, as you')], ['4:2', Tx('In the chat, as the AI')], ['7', Tx('Where a macro asks for it')]];
export const placeOf = e => (Number(e?.position) === 4 ? `4:${Number(e.role) || 0}` : String(Number(e?.position) || 0));
export function placed(id) { const [position, role] = String(id).split(':').map(Number); return { position, role: position === 4 ? role || 0 : null }; }
export const chanceOf = e => (e?.useProbability === false || e?.probability === null || e?.probability === undefined ? 100 : Number(e.probability));

// What is set beyond the few fields of our form, in words
export function extras(e) {
    const out = [], n = k => Number(e?.[k]) || 0, other = e?.selective !== false ? list(e?.keysecondary) : [];
    if (other.length) out.push(`${[Tx('needs one of'), Tx('not when all are there:'), Tx('not together with'), Tx('needs all of')][Number(e.selectiveLogic) || 0]} ${some(other)}`);
    if (Array.isArray(e?.characterFilter) ? e.characterFilter.length : e?.characterFilter?.names?.length || e?.characterFilter?.tags?.length) out.push(Tx('only for some characters'));
    if (e?.triggers?.length) out.push(Tx('only for some kinds of replies'));
    if (n('sticky')) out.push(Tx('stays for {count} messages', { count: n('sticky') })); if (n('cooldown')) out.push(Tx('rests for {count} messages', { count: n('cooldown') })); if (n('delay')) out.push(Tx('waits for {count} messages', { count: n('delay') }));
    if (flat(e?.group)) out.push(Tx('group “{name}”', { name: flat(e.group) }));
    if (e?.delayUntilRecursion) out.push(Tx('only when another entry brings it along')); else if (e?.excludeRecursion) out.push(Tx('no other entry brings it along')); if (e?.preventRecursion) out.push(Tx('brings no others along'));
    if (typeof e?.scanDepth === 'number') out.push(Tx('looks at {count} messages', { count: e.scanDepth })); if (typeof e?.caseSensitive === 'boolean' || typeof e?.matchWholeWords === 'boolean') out.push(Tx('its own way to read keywords'));
    if (['matchPersonaDescription', 'matchCharacterDescription', 'matchCharacterPersonality', 'matchCharacterDepthPrompt', 'matchScenario', 'matchCreatorNotes'].some(k => e?.[k])) out.push(Tx('keywords count outside the chat too'));
    if (e?.ignoreBudget) out.push(Tx('always finds room')); if (Number(e?.position) === 7) out.push(flat(e.outletName) ? Tx('outlet “{name}”', { name: flat(e.outletName) }) : Tx('its outlet has no name yet')); if (flat(e?.automationId)) out.push(Tx('starts a quick reply'));
    return out;
}
// What all of them have, undefined: not the same
export const common = (entries, get) => { const l = entries.map(get); return l.length && l.every(x => x === l[0]) ? l[0] : undefined; };

// ---- Titles for those without ----
const isRegex = k => /^\/[\w\W]+\/[gimsuy]*$/.test(k), capital = s => s.replace(/^\p{Ll}/u, c => c.toUpperCase());
function begins(text) {
    const line = str(text).split(/\r?\n/).map(l => l.replace(/^[^\p{L}\p{N}{]+/u, '').trim()).find(Boolean) || '', head = /^([^:\]=>.!?]{3,48})[:\]=>.!?]/.exec(line)?.[1] || line;
    return flat(head.length <= 48 ? head : head.slice(0, 48).replace(/\s+\S*$/, ''));
}
// Its first keyword (a pattern or a macro says nothing), else how its text begins. Two that would be called the same get more of it.
export function titlesFor(entries, only = entries) {
    const taken = new Set(entries.map(e => low(flat(e?.comment))).filter(Boolean)), out = [];
    for (const e of only) {
        if (flat(e?.comment)) continue;
        const keys = list(e?.key).filter(k => !isRegex(k) && !k.includes('{{')), first = keys[0] || begins(e?.content); if (!first) continue;
        let t = capital(first), i = 2; if (taken.has(low(t)) && keys[1]) t = capital(`${keys[0]}, ${keys[1]}`);
        for (const base = t; taken.has(low(t)); i++) t = `${base} ${i}`;
        taken.add(low(t)); out.push({ uid: e.uid, title: t });
    }
    return out;
}

// ---- The clipboard: into another lorebook, or as text elsewhere ----
export const CLIP = 'application/x-stdesk-entries';
export function toClip(entries, mark) {
    return { n: entries.length, text: entries.map(e => [flat(e.comment), list(e.key).join(', '), str(e.content).trim()].filter(Boolean).join('\n')).join('\n\n\n'), data: JSON.stringify({ v: 1, mark, entries }) };
}
export function readClip(data, mark) {
    let d = null; try { d = JSON.parse(data); } catch { return null; }
    if (!mark || d?.v !== 1 || d.mark !== mark || !Array.isArray(d.entries)) return null;
    const l = d.entries.filter(e => e && typeof e === 'object' && !Array.isArray(e) && typeof e.content === 'string' && Array.isArray(e.key)); return l.length ? l : null;
}
