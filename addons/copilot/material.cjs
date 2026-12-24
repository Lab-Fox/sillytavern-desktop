// Co-pilot: how a card, a lorebook, a preset or a persona is shown to the
// model, in the material and in lookup results: plain text exactly as stored,
// in labelled blocks. (As JSON the quotes and line breaks are escaped, and
// models copy the escapes into "find", which then matches nothing.)
'use strict';
const F = require('./fields.cjs');
const { SETTINGS } = require('./apply-preset.cjs');
const X = require('./regexes.cjs');

const ORDER = '100001'; // the prompt order Chat Completion uses
// Our own tags inside a text are broken, so a text can't end its block or start another one.
const TAGS = /<(\/?)(card_field|lore_entry|preset_prompt|preset_regex|persona_description)/gi;
const safe = t => String(t ?? '').replace(TAGS, '<\\$1$2');
const attr = v => String(v ?? '').replace(/["<>\r\n]/g, ' ').slice(0, 120);
const line = v => safe(v).replace(/[\r\n]+/g, ' ');
const list = v => safe(JSON.stringify(v));

// A card's fields as [name, text] (empty: the names of those without one).
// fields: only these.
function cardParts(c, fields = null) {
    const parts = [], empty = [];
    for (const [k, s] of Object.entries(F.CARD)) {
        if (fields && !fields.includes(k)) continue;
        // (depth and role say something only beside a Character's Note)
        if (/^character_note_/.test(k) && !c.character_note && !fields) continue;
        const v = c[k];
        if (s.kind === 'list' ? !v?.length : v === undefined || v === null || String(v) === '') { empty.push(k); continue; }
        if (k === 'alternate_greetings') parts.push([k, v.map((g, i) => `<card_field name="${k}" number="${i + 1}">\n${safe(g)}\n</card_field>`).join('\n')]);
        else if (s.kind === 'list') parts.push([k, `${k}: ${list(v)}`]);
        else if (s.kind !== 'text' || k === 'lorebook') parts.push([k, `${k}: ${line(v)}`]);
        else parts.push([k, `<card_field name="${k}">\n${safe(v)}\n</card_field>`]);
    }
    const own = !fields && c.embeddedEntries && !c.lorebook ? `\n(The card carries a lorebook of its own with ${c.embeddedEntries} entries, not imported: it does nothing until the user imports it with the globe button.)` : '';
    return { head: `avatar: ${line(c.avatar)}\nname: ${line(c.name)}${own}`, parts, empty };
}
function card(c) {
    const { head, parts, empty } = cardParts(c);
    return [head, ...parts.map(p => p[1]), ...(empty.length ? [`empty: ${empty.join(', ')}`] : [])].join('\n');
}

function entry(e) {
    const out = [`<lore_entry uid="${attr(e.uid)}">`, `comment: ${line(e.comment)}`, `keys: ${list(e.keys || [])}`];
    if (e.secondaryKeys?.length) out.push(`secondaryKeys: ${list(e.secondaryKeys)}${e.raw?.selective === false ? ' (not used: turned off in SillyTavern)' : ''}`);
    out.push(`constant: ${!!e.constant}, disabled: ${!!e.disabled}, order: ${Number(e.order) || 0}, position: ${Number(e.position) || 0}`);
    // What isn't as in a new entry.
    const rest = Object.entries(F.special({ position: e.position, keysecondary: e.secondaryKeys, ...(e.raw || {}) }));
    if (rest.length) out.push(rest.map(([k, v]) => `${k}: ${line(v)}`).join(', '));
    out.push('content:', safe(e.content), '</lore_entry>');
    return out.join('\n');
}
const lorebook = b => [`name: ${line(b.name)}`, `${b.entries.length} entr${b.entries.length === 1 ? 'y' : 'ies'}`, ...b.entries.map(entry)].join('\n');

// A message of a chat. Its later lines are indented (every kind of line break),
// and the name stays on one line: a message can't start a line that looks like
// another message.
const BREAKS = /\r\n|[\r\n\u000b\u000c\u0085\u2028\u2029]/g;
const message = m => `#${m.index} ${String(m.name).replace(BREAKS, ' ')}${m.isUser ? ' (user)' : m.isSystem ? ' (system)' : ''}: ${String(m.text).replace(BREAKS, '\n  ')}`;

// Settings the co-pilot may change (never connection, proxy or keys), then
// the prompts in the order Chat Completion uses, each on or off.
function presetParts(name, p) {
    const out = [`name: ${line(name)}`];
    const empty = [];
    for (const k of Object.keys(SETTINGS)) {
        if (p[k] === undefined) continue;
        if (p[k] === '') empty.push(k); else out.push(`${k}: ${JSON.stringify(p[k])}`);
    }
    if (empty.length) out.push(`empty: ${empty.join(', ')}`);
    const order = (p.prompt_order || []).find(e => String(e.character_id) === ORDER)?.order || [];
    const regexes = p.extensions?.regex_scripts?.length;
    if (regexes) out.push(`regexes: ${regexes} (read them with "regexes")`);
    if (order.length) out.push(`order: ${order.map(x => line(x.identifier)).join(', ')}`);
    const place = id => { const i = order.findIndex(x => x.identifier === id); return i < 0 ? Infinity : i; };
    const prompts = (p.prompts || []).filter(x => x?.identifier);
    const parts = [];
    for (const x of prompts.map((v, i) => ({ v, i, at: place(v.identifier) })).sort((a, b) => a.at - b.at || a.i - b.i)) {
        const o = order[x.at], v = x.v;
        const state = o ? (o.enabled ? 'on' : 'off') : order.length ? 'not in the order' : 'on';
        const head = `<preset_prompt identifier="${attr(v.identifier)}" name="${attr(v.name)}"${v.role ? ` role="${attr(v.role)}"` : ''}${v.injection_position === 1 ? ` in_chat_depth="${attr(v.injection_depth ?? 4)}"` : ''} state="${state}"`;
        parts.push([v.identifier, v.marker ? `${head} text="filled in by SillyTavern">` : `${head}>\n${safe(v.content)}\n</preset_prompt>`]);
    }
    return { head: out.join('\n'), parts };
}
// The regexes of a preset, one part each. word: "all" for their names, else whole the ones it is in.
function regexParts(p, word) {
    const all = /^(all|\*)?$/i.test(word.trim());
    return X.lines(p.extensions?.regex_scripts, p.extensions?.st_desktop_regex?.links, word).map((t, i) => [i + 1, all ? line(t) : `<preset_regex>\n${safe(t)}\n</preset_regex>`]);
}
function preset(name, p) { const { head, parts } = presetParts(name, p); return [head, ...parts.map(x => x[1])].join('\n'); }

const persona = p => `${p.avatar ? `avatar: ${line(p.avatar)}\n` : ''}name: ${line(p.name)}\n<persona_description>\n${safe(p.description)}\n</persona_description>`;

// ---- what else shapes the open chat (chatDetails) ----
const quote = (t, max = 1500) => { const s = safe(String(t)); return s.length > max ? `${s.slice(0, max)}…` : s; };
function details(d) {
    const s = d.settings, an = d.authorsNote, out = [];
    out.push('Lorebooks used in this chat:', ...(d.books.length ? d.books.map(b => `- ${line(b.name)}: ${line(b.from)}${b.exists ? '' : ' (this lorebook is missing: there is no file with that name)'}`) : ['- none']));
    out.push(`World Info settings: keys are searched in the last ${s.scanDepth} messages${s.minActivations ? ` (further back until ${s.minActivations} entries fire)` : ''}; lorebook texts may take ${s.budgetPercent}% of the context${s.budgetCap ? `, at most ${s.budgetCap} tokens` : ''}; entries ${s.recursive ? `can fire other entries${s.maxRecursionSteps ? ` (${s.maxRecursionSteps} steps)` : ''}` : 'can\'t fire other entries (recursive scan is off)'}; capital letters ${s.caseSensitive ? 'matter' : 'don\'t matter'}; ${s.matchWholeWords ? 'one-word keys match whole words only' : 'keys also match inside words'}.`);
    const role = ['system', 'user', 'assistant'][an.role ?? 0] || 'system';
    const where = { 0: 'after the card', 1: `in the chat, ${an.depth ?? 4} messages from the end, as ${role}`, 2: 'before the main prompt' }[an.position ?? 1] || 'in the chat';
    out.push(an.text ? `Author's Note (${where}${an.everyMessages === 0 ? '; turned off: its frequency is 0' : an.everyMessages > 1 ? `, every ${an.everyMessages} messages` : ''}):\n${quote(an.text)}` : 'Author\'s Note: none.');
    if (an.character) out.push(`The character's own Author's Note (${{ 0: 'used instead of the one above', 1: 'put before the one above', 2: 'put after the one above' }[an.character.how] || 'used too'}):\n${quote(an.character.text)}`);
    out.push(d.characterNote ? `Character's Note of the open card (in the chat at depth ${d.characterNote.depth}, as ${line(d.characterNote.role)}):\n${quote(d.characterNote.text)}` : 'Character\'s Note: none.');
    const spot = { 0: 'in the prompt, at the preset\'s persona place', 1: 'in the prompt, at the preset\'s persona place', 2: 'at the top of the Author\'s Note', 3: 'at the bottom of the Author\'s Note', 4: `in the chat at depth ${d.persona.depth}`, 9: 'nowhere (its position is set to None)' }[d.persona.position] || 'in the prompt';
    out.push(`Persona in use: ${line(d.persona.name)}${d.persona.avatar ? ` (${line(d.persona.avatar)})` : ''}. Its description goes ${spot}.`);
    return out.join('\n');
}
// ---- a dry run of the lorebooks (loreScan) ----
// only: just the entries of this lorebook.
function scan(r, only = null) {
    const named = x => `${line(x.book)}, entry ${x.uid} (${line(x.comment) || 'no title'})`;
    const out = [];
    if (r.entry) {
        const e = r.entry;
        // (a group member's lorebook counts only in that member's replies)
        const who = e.speaker ? ` (only while ${line(e.speaker)} speaks)` : '';
        out.push(e.fires ? `${named(e)} would fire for the next reply${who}: ${line(e.why)}.` : `${named(e)} would NOT fire for the next reply.`);
        if (e.reasons.length) out.push(e.fires ? 'Also:' : 'Why not:', ...e.reasons.map(x => `- ${line(x)}`));
        else if (!e.fires) out.push('Why not: its keys fit, so most likely the token budget for lorebooks was used up by other entries, or another entry of its group won.');
        out.push('');
    }
    if (only) {
        const mine = r.fired.filter(x => x.book === only);
        return mine.length ? [`Entries of "${line(only)}" that would fire for the next reply:`, ...mine.map(x => `- ${named(x)}: ${line(x.why)}; position ${x.position}`), '(Give a uid to see why another one doesn\'t.)'].join('\n')
            : `No entry of "${line(only)}" would fire for the next reply. (Give a uid to see why one doesn't.)`;
    }
    out.push(`For the next reply ${r.fired.length} of ${r.entries} entries in the active lorebooks would fire (SillyTavern's own scan; nothing is sent; probability is rolled each time):`, ...r.fired.map(x => `- ${named(x)}: ${line(x.why)}; position ${x.position}`));
    const members = (r.members || []).filter(m => m.books.length);
    if (members.length) out.push('This is a group chat. Not in this list, because they count only while that character speaks (test one with its name and uid):', ...members.map(m => `- ${line(m.name)}: ${m.books.map(line).join(', ')}`));
    out.push('(Regex scripts and attached files aren\'t looked at.)');
    return out.join('\n');
}

module.exports = { card, cardParts, entry, lorebook, message, preset, presetParts, regexParts, persona, details, scan };
