// Co-pilot: a model's own tool calls. Models that can call tools get the look-ups
// and the changes as tools instead of writing one JSON object; what they send is
// turned into that same reply (protocol.cjs), so everything after it stays as it is.
'use strict';
const protocol = require('./protocol.cjs');
const { OPS, TOOLS } = protocol;
const F = require('./fields.cjs');
const textCalls = require('./calls.cjs');
const { KEYS: LOOKS } = require('./looks.cjs');
const { SETTINGS } = require('./apply-preset.cjs');

// ---- the tools ----
const TYPE = {
    string: { type: 'string' }, 'string|null': { type: 'string' }, any: { type: 'string' }, int: { type: 'integer' }, number: { type: 'number' }, bool: { type: 'boolean' },
    'string[]': { type: 'array', items: { type: 'string' } }, 'int[]': { type: 'array', items: { type: 'integer' } }, object: { type: 'object' }, 'object[]': { type: 'array', items: { type: 'object' } },
};
const KIND = { text: 'string', list: 'string[]', bool: 'bool', int: 'int', word: 'string' };
const say = (schema, description) => ({ ...schema, description });
const ofSpec = s => (s.words ? { type: 'string', enum: s.words } : { ...TYPE[KIND[s.kind]] });
// Values that a key of an op may have, and words on keys that need them.
const ENUM = { 'edit_card.field': Object.keys(F.CARD), 'edit_lorebook_entry.field': Object.keys(F.ENTRY), 'edit_preset_setting.key': Object.keys(SETTINGS), 'set_preset_prompt_option.key': ['enabled', 'role', 'injection_position', 'injection_depth'] };
const WORD = {
    invented: 'what you made up yourself, each in a few words', value: 'numbers and true/false as they are written', from: null,
    'read_persona.avatar': 'left out: the one in use', 'edit_persona.avatar': 'left out: the one in use',
};
// (what they mean stands once in the instructions, under Changes)
const EDIT = { find: TYPE.string, replace: TYPE.string, set: say(TYPE.string, 'the whole new value; a list as JSON text, like ["a", "b"]'), every: TYPE.bool };
function schema(name, args, more = {}) {
    const properties = {}, required = [];
    for (const [k, t0] of Object.entries(args)) {
        const opt = t0.endsWith('?'), t = opt ? t0.slice(0, -1) : t0, word = WORD[`${name}.${k}`] ?? WORD[k], list = ENUM[`${name}.${k}`];
        properties[k] = { ...TYPE[t], ...(list ? { enum: list } : {}), ...(word ? { description: word } : {}) };
        if (!opt && t !== 'string|null') required.push(k);
    }
    Object.assign(properties, more);
    return { type: 'object', properties, ...(required.length ? { required } : {}) };
}
const fn = (name, description, parameters) => ({ type: 'function', function: { name, description, parameters } });
const specs = table => Object.fromEntries(Object.entries(table).map(([k, s]) => [k, ofSpec(s)]));
// What is one object inside a change stands flat beside its other keys (protocol.cjs puts it back).
const FLAT = {
    change_look: () => Object.fromEntries(LOOKS.map(k => [k, TYPE.string])), create_card: () => specs(F.CARD), add_lorebook_entry: () => specs(F.ENTRY),
    add_preset_prompt: () => ({ prompt_name: TYPE.string, content: TYPE.string, role: { type: 'string', enum: F.ROLES }, identifier: TYPE.string, enabled: TYPE.bool, injection_position: TYPE.int, injection_depth: TYPE.int }),
};
const SOME = 'indexes: a list of numbers; or a range, from and to (both included)';
const OWN = { delete_messages: `Deletes messages of the open chat. ${SOME}.`, hide_messages: `Hides messages: they stay in the chat, but SillyTavern sends them no longer. ${SOME}.`, unhide_messages: `Sends hidden messages again. ${SOME}.`, edit_message: 'Changes the text of one message of the open chat.', delete_lorebook_entry: 'Deletes an entry of a lorebook.', edit_lorebook_entry: 'Changes one field of an entry.',
    change_look: 'A look for SillyTavern: colors, sizes and css, as the playbook make-look says.', install_extension: 'Offers the user what you tried last with try_extension.', install_plugin: 'Offers the user what you tried last with try_plugin.' };
// (flat, they can't be marked in the table of changes)
const NEEDS = { add_lorebook_entry: ['content'], add_preset_prompt: ['prompt_name', 'content'] };
function opTool(name, note) {
    const { args, edit } = OPS[name], own = Object.fromEntries(Object.entries(args).filter(([k, t]) => !(FLAT[name] && t === 'object')));
    // (which fields there are, the schema says already)
    const about = (OWN[name] || note || '').replace(/^Also: [^.]*\.\s*/, '').replace(/^(field|key) is one of: [^.]*\.\s*/, '') || name.replace(/_/g, ' ');
    const s = schema(name, own, { ...(FLAT[name]?.() || {}), ...(edit ? EDIT : {}), why: TYPE.string, step: TYPE.int }); if (NEEDS[name]) s.required = [...(s.required || []), ...NEEDS[name]];
    return fn(name, name === 'edit_card' ? `Changes one field of a card. ${about}` : about, s);
}
const EXTRA = [
    fn('ask_user', 'Asks the user one short question they must answer before you can go on. Their answer is their next message.', { type: 'object', properties: { question: TYPE.string, choices: say(TYPE['string[]'], `2 to 4 full answers of at most ${protocol.MAX_CHOICE} characters, the best one first`) }, required: ['question'] }),
    fn('remember', 'Keeps one line in your memory (see Memory).', { type: 'object', properties: { about: { type: 'string', enum: ['user', 'setup', 'card', 'preset'] }, text: say(TYPE.string, 'one line, at most 300 characters'), details: say(TYPE.string, 'anything longer that belongs to it, like a list of links'), avatar: say(TYPE.string, 'about a card that isn\'t the open one'), name: say(TYPE.string, 'about a preset that isn\'t the selected one'), until: say(TYPE.string, 'the last day it counts, like 2027-01-31; only when it ends'), id: say(TYPE.string, 'a line you have, to change or forget it'), forget: TYPE.bool } }),
    fn('plan', 'For a big job only: the whole list of its steps, each time one changes.', { type: 'object', properties: { steps: { type: 'array', items: { type: 'object', properties: { text: TYPE.string, state: { type: 'string', enum: ['todo', 'doing', 'done', 'dropped'] } }, required: ['text'] } } }, required: ['steps'] }),
];
// Quiet ones only when the request tells of them (a playbook, <internet>, a long text). notes: what the instructions say about each change.
function tools(text, notes = {}, { askOnly = false } = {}) {
    const told = k => new RegExp(`\\b${k}\\b`).test(text);
    return [
        ...Object.entries(TOOLS).filter(([k, t]) => !t.quiet || told(k)).map(([k, t]) => fn(k, t.about, schema(k, t.args))),
        ...(askOnly ? [] : Object.keys(OPS).filter(k => !OPS[k].quiet || told(k)).map(k => opTool(k, notes[k]))),
        ...EXTRA,
    ];
}

// A guide is written for the co-pilot's own format. For a model with tool calls its examples become calls:
// {"tool": "x", "args": {...}} → x({...}), {"op": "x", "a": ...} → x({"a": ...})
function asCalls(text) {
    let out = '', at = 0;
    for (const m of String(text).matchAll(/\{"(tool|op)": ?"([a-z_]+)"(, ?)?/g)) {
        if (m.index < at || !(Object.hasOwn(TOOLS, m[2]) || Object.hasOwn(OPS, m[2]))) continue;
        let depth = 0, str = false, end = -1;
        for (let i = m.index; i < text.length && end < 0; i++) { const c = text[i]; if (str) { if (c === '\\') i++; else if (c === '"') str = false; } else if (c === '"') str = true; else if (c === '{') depth++; else if (c === '}' && !--depth) end = i; }
        if (end < 0) continue;
        const rest = text.slice(m.index + m[0].length, end).trim(), args = m[1] === 'op' ? (rest ? `{${rest}}` : '') : /^"args": ?/.test(rest) ? rest.replace(/^"args": ?/, '') : '';
        out += `${text.slice(at, m.index)}${m[2]}(${args === '{}' ? '' : asCalls(args)})`; at = end + 1;
    }
    return `${out}${String(text).slice(at)}`.replace(/Look-ups for this \(not in your list\)/g, 'Tools for this').replace(/Look-up for this \(not in your list\)/g, 'Tool for this');
}

// ---- what came back ----
// → { text: the reply as protocol.cjs reads it, fault: what was wrong with a call }
const CUT = '{"say": "';
function toReply({ text = '', toolCalls = [], finish = '', reasoningTemplate } = {}) {
    const words = protocol.clean(String(text), reasoningTemplate).trim();
    if (!toolCalls.length) { const w = fromText({ text: words, finish }); if (w) return w; }
    if (finish === 'length') {
        // (what is whole is used, and the rest is asked for)
        const whole = toolCalls.filter(c => { try { return typeof c.args !== 'string' || !!JSON.parse(c.args); } catch { return false; } });
        return whole.length ? { ...collect(words, whole), more: true } : { text: words || toolCalls.length ? CUT : '' };
    }
    if (!toolCalls.length) return { text: !words || /^\{\s*"(think|say|lookups|proposals|ask)"/.test(words) || protocol.parse(words).ok ? words : JSON.stringify({ say: words }) }; // (some write the JSON of the other way; broken, it is no answer to show)
    return collect(words, toolCalls);
}
// Calls as the reply they stand for. o: what it has already
function collect(words, list, o = { say: words }) {
    for (const c of list) {
        const name = String(c.name || '').replace(/^functions?[.:]/, '');
        let a;
        try { a = typeof c.args === 'string' ? (c.args.trim() ? JSON.parse(c.args) : {}) : c.args || {}; } catch { return { text: '', fault: `The arguments of your call of ${name.slice(0, 40)} weren't valid JSON.` }; }
        if (!a || typeof a !== 'object' || Array.isArray(a)) a = {};
        if (Object.hasOwn(OPS, name)) (o.proposals ??= []).push({ ...nulls(OPS[name].args, a), op: name });
        else if (name === 'ask_user') o.ask ??= a;
        else if (name === 'remember') (o.remember ??= []).push(a);
        else if (name === 'plan') o.steps = a.steps;
        else (o.lookups ??= []).push({ tool: name, args: Object.hasOwn(TOOLS, name) ? nulls(TOOLS[name].args, a) : a });
    }
    return { text: JSON.stringify(o) };
}
// Calls that a model wrote into its text (calls.cjs): the same reply as if it had made them. null: there are none.
// (in the co-pilot's own format they may also stand inside "say")
const MINE = new Set([...Object.keys(OPS), ...Object.keys(TOOLS), 'ask_user', 'remember', 'plan']);
function fromText({ text = '', finish = '', reasoningTemplate } = {}) {
    const t = protocol.clean(String(text), reasoningTemplate).trim(), known = n => MINE.has(n);
    if (!t || textCalls.before(t) === t && !/^[{[]|<[a-z]+_[a-z_]+\s*>/.test(t)) return null;
    const whole = protocol.object(t), own = whole && typeof whole.say === 'string' ? whole : null;
    if (own ? textCalls.before(own.say) === own.say : protocol.parse(t).ok) return null;
    const r = textCalls.read(own ? own.say : t, known, protocol.object); if (!r) return null;
    if (!r.calls.length) return r.cut || finish === 'length' ? { text: CUT, written: true } : { text: '', fault: `The arguments of your call of ${String(r.broken[0]).slice(0, 40)} weren't valid JSON.`, written: true };
    // (written as text, a value is text: lists and objects are read)
    const typed = c => { const types = (Object.hasOwn(OPS, c.name) ? OPS : TOOLS)[c.name]?.args || {}; return { ...c, args: Object.fromEntries(Object.entries(c.args || {}).map(([k, v]) => { if (typeof v !== 'string' || !/^\s*[{[]/.test(v) || /^string/.test(types[k] || 'string') && !['choices', 'steps'].includes(k)) return [k, v]; try { return [k, JSON.parse(v)]; } catch { return [k, v]; } })) }; };
    const lost = r.cut || finish === 'length' || r.broken.length > 0;
    return { ...collect(r.words, r.calls.map(typed), own ? { ...own, say: r.words } : undefined), written: true, ...(lost ? { more: true } : {}) };
}
// (what may be null and was left out: null)
const nulls = (args, a) => ({ ...Object.fromEntries(Object.entries(args).filter(([k, t]) => t === 'string|null' && !(k in a)).map(([k]) => [k, null])), ...a });

// ---- the conversation, with calls and their results ----
const LONG = 200;
const short = v => (typeof v === 'string' && v.length > LONG ? `${v.slice(0, 120)}… (shortened)` : Array.isArray(v) ? v.slice(0, 20).map(short) : v);
const GONE = '(Read then, no longer shown: look again if you need it.)', AGO = '(Read for an earlier message of the user: look again if it may have changed since.)';
const pack = t => `<lookup_results>\n${t}\n</lookup_results>`;
// The results of one look-up message, one for each call.
function pieces(l, n) {
    const body = String(l.content).replace(/^<lookup_results>\n/, '').replace(/\n<\/lookup_results>$/, ''), out = [];
    if (l.sizes?.length === n && l.sizes.reduce((a, x) => a + x + 2, -2) === body.length) { let at = 0; for (const size of l.sizes) { out.push(body.slice(at, at + size)); at += size + 2; } return out; }
    return Array.from({ length: n }, (_, i) => (i ? '(See the result of the first call.)' : body));
}
// thoughts: the thinking of this turn's replies, by their time: models go on better with it.
function history(messages, { thoughts = null, code = false, ...span } = {}) {
    const { turn, stay } = protocol.span(messages, span), out = [];
    messages.forEach((m, i) => {
        if (m.role === 'user') { out.push({ role: 'user', content: m.content }); return; }
        // (behind a result it goes along with it: some services take no message of the user there)
        if (m.role === 'note') { const t = protocol.noteText(m, i > turn), last = out.at(-1); if (last?.role === 'tool') last.content += `\n\n${t}`; else out.push({ role: 'user', content: t }); return; }
        if (m.role !== 'assistant' || m.error || m.invalid) return;
        const calls = [], notes = [...(m.notes || []), ...(m.dropped || []).filter(d => !d.was).map(d => `(Not shown: ${d.error})`)].join('\n');
        const add = (name, args, result) => { const id = `call_${(m.at || i).toString(36)}_${calls.length}`; calls.push({ call: { id, type: 'function', function: { name, arguments: JSON.stringify(args) } }, result }); };
        if (m.lookups?.length) {
            const l = messages[i + 1]?.role === 'lookup' ? messages[i + 1] : null, whole = l && (i + 1 > turn || stay.has(i + 1)), got = whole ? pieces(l, m.lookups.length) : [];
            m.lookups.map(x => (code || i > turn ? x : protocol.noCode(x))).forEach((x, k) => add(x.tool, x.args || {}, !l ? 'Not run.' : !whole ? GONE : `${pack(got[k])}${i + 1 > turn ? '' : `\n${AGO}`}${(k === got.length - 1 && l.stale) || ''}`));
        }
        for (const p of m.proposals || []) {
            const { op, ...args } = protocol.flat(Object.fromEntries(Object.entries(p).filter(([k]) => !protocol.INTERNAL.has(k)))), open = !p.state || p.state === 'pending';
            add(op, open ? args : Object.fromEntries(Object.entries(args).map(([k, v]) => [k, short(v)])), open ? `Shown to the user as a card: not decided yet${p.edited ? ' (the user changed its text)' : ''}.${protocol.foundText(p)}` : `${protocol.targetText(p)}: ${protocol.outcomeOf(p)}.`);
        }
        for (const d of (m.dropped || []).filter(x => x.was)) { const { op, ...args } = protocol.flat(d.was); add(op, args, `Refused, the user never saw it: ${d.error}`); }
        if (m.ask) add('ask_user', m.ask, 'Shown to the user: their answer is their next message.');
        for (const r of m.remembered || []) add('remember', { ...(r.id ? { id: r.id } : { about: r.about }), ...(r.text && !r.forget && (r.state === 'held' || (i > turn && r.state === 'saved')) ? { text: r.text } : {}) }, `${protocol.SAVED(r)}.`);
        if (!calls.length) { if (m.content) out.push({ role: 'assistant', content: m.content }); if (notes) out.push({ role: 'user', content: notes }); return; }
        const thought = i > turn ? thoughts?.get(m.at) : '';
        out.push({ role: 'assistant', content: m.content || '', tool_calls: calls.map(c => c.call), ...(thought ? { reasoning_content: thought } : {}) });
        calls.forEach((c, k) => out.push({ role: 'tool', tool_call_id: c.call.id, content: notes && k === calls.length - 1 ? `${c.result}\n${notes}` : c.result }));
    });
    return out;
}

// "I propose ...", "Let me read ...", and no call with it: some models stop there.
const ANNOUNCES = /^\W*(I(['’]d| would)? (propose|suggest|recommend)|I(['’]ll| will)( now)? (read|look|check|propose|change|make|write|rewrite|add|set)|I(['’]m| am) (reading|proposing|looking)|let me |reading |saya (usulkan|sarankan|akan))/i;
// "I'll answer your question once that is saved."
const later = say => /\bI(['’]ll| will| am going to|['’]m going to)( then| now)? (answer|get to|check|look|tell you|come back|read|go on|continue)\b|\b(once|after|when) (the|that|this|those|it)\b[^.]{0,40}\b(saved?|back|done|stored|kept)\b/i.test(say);
// → what to tell the model, null: nothing is missing
const missing = ({ lookups, proposals, ask, say, steps }, tools) => (!lookups.length && !ask && !steps && !proposals.length && ANNOUNCES.test(say)
    ? `you announced something, but ${tools ? 'called no tool' : 'sent no lookups or proposals'} for it.` : null);
// A new lorebook and nothing for it: some models make it first and wait for the result. They get it, and go on.
const EMPTY = '(The new lorebook is shown to the user, still without entries. Now send all its entries, in one reply. If it is meant to stay empty, only say so.)';
const onlyBook = proposals => proposals.length > 0 && proposals.every(p => p.op === 'create_lorebook');

module.exports = { asCalls, tools, toReply, fromText, history, later, missing, onlyBook, EMPTY };
