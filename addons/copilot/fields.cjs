// Co-pilot: the lorebook entry and card fields it can read and change, in one
// place: our names, SillyTavern's, what a value may be, and what has to be
// set with it. (Facts from SillyTavern's newWorldInfoEntryDefinition, 1.19.)
'use strict';

const ROLES = ['system', 'user', 'assistant'];
const LOGIC = ['and_any', 'not_all', 'not_any', 'and_all']; // by SillyTavern's numbers
const MAX_TEXT = 100000;
const UNSET = '__@@UNSET@@__'; // SillyTavern's merge route deletes a field given this value

// kind: text, list, bool, int, word; none: null is allowed ("as World Info's
// settings say"); also(value): what must be set along for it to count.
const ENTRY = {
    content: { raw: 'content', kind: 'text' }, comment: { raw: 'comment', kind: 'text' },
    keys: { raw: 'key', kind: 'list' }, secondaryKeys: { raw: 'keysecondary', kind: 'list', also: v => (v.length ? { selective: true } : {}) },
    constant: { raw: 'constant', kind: 'bool' }, disabled: { raw: 'disable', kind: 'bool' },
    order: { raw: 'order', kind: 'int', usual: 100 }, position: { raw: 'position', kind: 'int', max: 7 },
    depth: { raw: 'depth', kind: 'int', usual: 4, max: 10000 }, role: { raw: 'role', kind: 'word', words: ROLES },
    outletName: { raw: 'outletName', kind: 'text', max: 100 },
    selectiveLogic: { raw: 'selectiveLogic', kind: 'word', words: LOGIC },
    probability: { raw: 'probability', kind: 'int', usual: 100, max: 100, also: () => ({ useProbability: true }) },
    scanDepth: { raw: 'scanDepth', kind: 'int', none: true, max: 1000 },
    caseSensitive: { raw: 'caseSensitive', kind: 'bool', none: true }, matchWholeWords: { raw: 'matchWholeWords', kind: 'bool', none: true },
    group: { raw: 'group', kind: 'text', max: 200 }, groupWeight: { raw: 'groupWeight', kind: 'int', usual: 100, min: 1, max: 10000 },
    sticky: { raw: 'sticky', kind: 'int', none: true, max: 100000 }, cooldown: { raw: 'cooldown', kind: 'int', none: true, max: 100000 }, delay: { raw: 'delay', kind: 'int', none: true, max: 100000 },
    // Which characters' replies get it (SillyTavern's character filter): avatar
    // files; SillyTavern keeps them without ".png", next to tags (and from 1.20 on
    // personas) we leave alone. 1.19: { isExclude, names, tags }; 1.20: a list of
    // rules { type, name, state }, see rulesOf.
    onlyFor: { raw: 'characterFilter', kind: 'list', filter: false }, notFor: { raw: 'characterFilter', kind: 'list', filter: true },
    excludeRecursion: { raw: 'excludeRecursion', kind: 'bool' }, preventRecursion: { raw: 'preventRecursion', kind: 'bool' },
};

// Cards: [path at the top of the card (null: none), path in "data"].
const CARD = {
    description: { top: 'description', data: ['description'], kind: 'text' }, personality: { top: 'personality', data: ['personality'], kind: 'text' },
    scenario: { top: 'scenario', data: ['scenario'], kind: 'text' }, first_mes: { top: 'first_mes', data: ['first_mes'], kind: 'text' },
    mes_example: { top: 'mes_example', data: ['mes_example'], kind: 'text' }, creator_notes: { top: 'creatorcomment', data: ['creator_notes'], kind: 'text' },
    system_prompt: { data: ['system_prompt'], kind: 'text' }, post_history_instructions: { data: ['post_history_instructions'], kind: 'text' },
    alternate_greetings: { data: ['alternate_greetings'], kind: 'list' }, tags: { top: 'tags', data: ['tags'], kind: 'list' },
    character_note: { data: ['extensions', 'depth_prompt', 'prompt'], kind: 'text', create: 'depth_prompt_prompt' },
    character_note_depth: { data: ['extensions', 'depth_prompt', 'depth'], kind: 'int', usual: 4, max: 10000, create: 'depth_prompt_depth' },
    character_note_role: { data: ['extensions', 'depth_prompt', 'role'], kind: 'word', words: ROLES, asWord: true, create: 'depth_prompt_role' },
    lorebook: { data: ['extensions', 'world'], kind: 'text', max: 200, create: 'world' },
};

const n = v => v.toLocaleString('en-US');
// What is wrong with a value (null: nothing).
function problem(spec, v) {
    if (v === null && spec.none) return null;
    switch (spec.kind) {
        case 'text': return typeof v === 'string' && v !== UNSET && v.length <= (spec.max ?? MAX_TEXT) ? null : `must be text (at most ${n(spec.max ?? MAX_TEXT)} characters)`;
        case 'list': return Array.isArray(v) && v.length <= 200 && v.every(x => typeof x === 'string' && x !== UNSET && x.length <= 20000) ? null : 'must be a list of texts (at most 200)';
        case 'bool': return typeof v === 'boolean' ? null : spec.none ? 'must be true, false or null (null: as World Info\'s settings say)' : 'must be true or false';
        case 'word': return spec.words.includes(v) ? null : `must be one of ${spec.words.join(', ')}`;
        case 'int': {
            const min = spec.min ?? 0, max = spec.max ?? 100000;
            return Number.isInteger(v) && v >= min && v <= max ? null : `must be a whole number from ${min} to ${max}${spec.none ? ', or null' : ''}`;
        }
        default: return 'has an unknown kind';
    }
}

// Other ways models write a value: "AND ANY", 1 for "user", "50%", "null".
function coerce(spec, v) {
    if (spec.none && typeof v === 'string' && /^\s*(null|none|default)\s*$/i.test(v)) return null;
    if (spec.kind === 'word') {
        if (Number.isInteger(v) && v >= 0 && v < spec.words.length) return spec.words[v];
        if (typeof v === 'string') { const w = v.trim().toLowerCase().replace(/[\s-]+/g, '_'); if (spec.words.includes(w)) return w; if (/^\d$/.test(w) && spec.words[Number(w)]) return spec.words[Number(w)]; }
        return v;
    }
    if (typeof v !== 'string') return v;
    if (spec.kind === 'bool') return { true: true, false: false }[v.trim().toLowerCase()] ?? v;
    if (spec.kind === 'int' && /^\s*-?\d+\s*%?\s*$/.test(v)) return parseInt(v, 10);
    return v;
}

const usualOf = spec => (spec.none ? null : { text: '', list: [], bool: false, int: spec.usual ?? 0, word: spec.words?.[0] }[spec.kind]);
// The rules of a 1.20 filter (null: not that form). state: oneOf, required, excluded.
const rulesOf = e => (Array.isArray(e?.characterFilter) ? e.characterFilter.filter(x => x && typeof x === 'object').map(x => (x.state ? x : { type: x.type, name: x.name, state: x.exclude ? 'excluded' : 'oneOf' })) : null);
// Either form as rules, the way SillyTavern 1.20 takes over an old filter: with names and
// tags in it both had to fit.
function asRules(e) {
    const f = e?.characterFilter, own = rulesOf(e);
    if (own) return own;
    const names = f?.names || [], tags = f?.tags || [], make = (type, list, state) => list.map(name => ({ type, name, state }));
    return [...make('character', names, f?.isExclude ? 'excluded' : 'oneOf'), ...make('tag', tags, f?.isExclude ? 'excluded' : names.length ? 'required' : 'oneOf')];
}
const SAY = { oneOf: 'one of', required: 'required', excluded: 'excluded' };
// Tags and personas in it, in words (the co-pilot can't set them).
function others(rules) {
    const tags = {};
    for (const x of rules) if (x.type === 'tag') tags[x.state] = (tags[x.state] || 0) + 1;
    return [...Object.entries(tags).map(([k, n]) => `${n} tag${n === 1 ? '' : 's'} (${SAY[k] || k})`), ...rules.filter(x => x.type === 'persona').map(x => `persona ${x.name} (${SAY[x.state] || x.state})`)].join(', ');
}
const noExt = a => a.replace(/\.[a-z0-9]+$/i, '');
// An entry field as SillyTavern keeps it, with what it needs.
// e: the entry as it is (its filter's tags stay). list: the filter in the form of 1.20.
function toRaw(field, v, e = null, list = false) {
    const s = ENTRY[field];
    if ('filter' in s && (list || rulesOf(e))) {
        // Only the characters of this kind change, the rules beside them stay as they are.
        const names = v.map(noExt), rules = asRules(e), mine = x => x.type === 'character' && (x.state === 'excluded') === s.filter;
        // (two that are both a must would mean nobody: then one of them is enough)
        const kept = rules.filter(x => (mine(x) ? names.includes(x.name) : x.type !== 'character' || !names.includes(x.name))).map(x => (mine(x) && x.state === 'required' && names.length > 1 ? { ...x, state: 'oneOf' } : x));
        return { characterFilter: [...kept, ...names.filter(n => !kept.some(x => mine(x) && x.name === n)).map(name => ({ type: 'character', name, state: s.filter ? 'excluded' : 'oneOf' }))] };
    }
    if ('filter' in s) return { characterFilter: { isExclude: s.filter, names: v.map(a => a.replace(/\.[a-z0-9]+$/i, '')), tags: !!e?.characterFilter?.isExclude === s.filter ? e?.characterFilter?.tags || [] : [] } };
    return { [s.raw]: s.kind === 'word' ? s.words.indexOf(v) : v, ...(s.also ? s.also(v) : {}) };
}
// An entry field out of SillyTavern's entry. (Older books miss some.)
function fromRaw(field, e) {
    const s = ENTRY[field], v = e?.[s.raw];
    if ('filter' in s && rulesOf(e)) return rulesOf(e).filter(x => x.type === 'character' && (x.state === 'excluded') === s.filter).map(x => `${x.name}.png`);
    if ('filter' in s) return !!v?.isExclude === s.filter ? (v?.names || []).map(n => `${n}.png`) : [];
    if (field === 'probability' && e?.useProbability === false) return 100;
    if (v === undefined || v === null) return usualOf(s);
    return s.kind === 'word' ? s.words[Number(v)] ?? s.words[0] : v;
}
// The fields of an entry that a reader wouldn't expect: not as in a new one.
// (content, keys and the switches are always shown, see material.cjs)
const ALWAYS = ['content', 'comment', 'keys', 'secondaryKeys', 'constant', 'disabled', 'order', 'position'];
function special(e) {
    const out = {};
    for (const [k, s] of Object.entries(ENTRY)) {
        if (ALWAYS.includes(k)) continue;
        const v = fromRaw(k, e), same = JSON.stringify(v) === JSON.stringify(usualOf(s));
        if (k === 'depth' || k === 'role') { if (Number(e?.position) === 4) out[k] = v; continue; }
        if (k === 'selectiveLogic' && !e?.keysecondary?.length) continue;
        if (!same) out[k] = v;
    }
    const also = others(asRules(e));
    if (also) out.alsoFiltered = also;
    return out;
}

// What else is in the filter. 1.19 has one filter: setting the other kind replaces it, tags
// too. From 1.20 on (list) the rest stays; set: who moves from the other kind to this one.
function otherFilter(field, e, list = false, set = []) {
    const s = ENTRY[field], cf = e?.characterFilter;
    if (s && 'filter' in s && (list || Array.isArray(cf))) {
        const rules = asRules(e), other = rules.filter(x => x.type === 'character' && (x.state === 'excluded') !== s.filter).map(x => `${x.name}.png`), moves = other.filter(x => (set || []).includes(x)), stay = other.filter(x => !moves.includes(x));
        const keeps = [stay.length ? `${s.filter ? 'only for' : 'not for'} ${stay.join(', ')}` : '', others(rules)].filter(Boolean).join(', ');
        return { ...(keeps ? { keeps } : {}), ...(moves.length ? { moves: moves.join(', ') } : {}) };
    }
    if (!s || !('filter' in s) || !cf || !!cf.isExclude === s.filter || !(cf.names?.length || cf.tags?.length)) return {};
    return { replaces: `${cf.isExclude ? 'not for' : 'only for'} ${[...(cf.names || []).map(n => `${n}.png`)].join(', ')}${cf.tags?.length ? `${cf.names?.length ? ', and ' : ''}characters with certain tags` : ''}` };
}

// The characters a model names for a filter: avatar files, or names that only
// one character has. → { value } or { problem }.
function who(list, characters) {
    const value = [];
    for (const x of list) {
        const name = String(x).trim(), same = characters.filter(c => c.avatar === name), named = same.length ? same : characters.filter(c => c.name.toLowerCase() === name.toLowerCase());
        if (named.length > 1) return { problem: `${named.length} characters are named "${name}": give the file name (${named.slice(0, 5).map(c => c.avatar).join(', ')})` };
        if (!named.length) return { problem: `there is no character "${name.slice(0, 60)}": look it up with list_characters` };
        value.push(named[0].avatar);
    }
    return { value: [...new Set(value)] };
}

// ---- cards ----
const at = (o, keys) => keys.reduce((x, k) => (x == null ? undefined : x[k]), o);
function cardValue(card, field) {
    const s = CARD[field];
    const v = at(card?.data, s.data) ?? (s.top ? card?.[s.top] : undefined);
    return v ?? usualOf(s);
}
// The body for SillyTavern's merge route.
function cardPatch(avatar, field, value) {
    const s = CARD[field];
    const data = s.data.slice().reverse().reduce((v, k) => ({ [k]: v }), value);
    return { avatar, data, ...(s.top ? { [s.top]: value } : {}) };
}

// The kinds as the prompt and the reply check name them.
const kinds = table => Object.fromEntries(Object.entries(table).map(([k, s]) => [k, s.kind]));

module.exports = { who, asRules, otherFilter, ENTRY, CARD, ROLES, LOGIC, problem, coerce, toRaw, fromRaw, special, cardValue, cardPatch, usualOf, kinds };
