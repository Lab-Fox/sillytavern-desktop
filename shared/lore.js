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

// ---- The entry beside the list (Batch 33) ----
// Where it stands in the prompt: SillyTavern's position, in the chat with its role
export const PLACES = [['0', 'Before the character'], ['1', 'After the character'], ['5', 'Before the example messages'], ['6', 'After the example messages'], ['2', "Above the author's note"], ['3', "Below the author's note"], ['4:0', 'In the chat, as system'], ['4:1', 'In the chat, as you'], ['4:2', 'In the chat, as the AI'], ['7', 'Where a macro asks for it']];
export const placeOf = e => (Number(e?.position) === 4 ? `4:${Number(e.role) || 0}` : String(Number(e?.position) || 0));
export function placed(id) { const [position, role] = String(id).split(':').map(Number); return { position, role: position === 4 ? role || 0 : null }; }
export const chanceOf = e => (e?.useProbability === false || e?.probability === null || e?.probability === undefined ? 100 : Number(e.probability));

// What is set beyond the few fields of our form, in words
export function extras(e) {
    const out = [], n = k => Number(e?.[k]) || 0, other = e?.selective !== false ? list(e?.keysecondary) : [];
    if (other.length) out.push(`${['needs one of', 'not when all are there:', 'not together with', 'needs all of'][Number(e.selectiveLogic) || 0]} ${some(other)}`);
    if (Array.isArray(e?.characterFilter) ? e.characterFilter.length : e?.characterFilter?.names?.length || e?.characterFilter?.tags?.length) out.push('only for some characters');
    if (e?.triggers?.length) out.push('only for some kinds of replies');
    if (n('sticky')) out.push(`stays for ${n('sticky')} messages`); if (n('cooldown')) out.push(`rests for ${n('cooldown')} messages`); if (n('delay')) out.push(`waits for ${n('delay')} messages`);
    if (flat(e?.group)) out.push(`group “${flat(e.group)}”`);
    if (e?.delayUntilRecursion) out.push('only when another entry brings it along'); else if (e?.excludeRecursion) out.push('no other entry brings it along'); if (e?.preventRecursion) out.push('brings no others along');
    if (typeof e?.scanDepth === 'number') out.push(`looks at ${e.scanDepth} messages`); if (typeof e?.caseSensitive === 'boolean' || typeof e?.matchWholeWords === 'boolean') out.push('its own way to read keywords');
    if (['matchPersonaDescription', 'matchCharacterDescription', 'matchCharacterPersonality', 'matchCharacterDepthPrompt', 'matchScenario', 'matchCreatorNotes'].some(k => e?.[k])) out.push('keywords count outside the chat too');
    if (e?.ignoreBudget) out.push('always finds room'); if (Number(e?.position) === 7) out.push(flat(e.outletName) ? `outlet “${flat(e.outletName)}”` : 'its outlet has no name yet'); if (flat(e?.automationId)) out.push('starts a quick reply');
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
