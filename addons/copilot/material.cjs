// Co-pilot: how a card, a lorebook, a preset or a persona is shown to the
// model, in the material and in lookup results: plain text exactly as stored,
// in labelled blocks. (As JSON the quotes and line breaks are escaped, and
// models copy the escapes into "find", which then matches nothing.)
'use strict';
const { CARD_FIELDS } = require('./protocol.cjs');
const { SETTINGS } = require('./apply-preset.cjs');

const ORDER = '100001'; // the prompt order Chat Completion uses
// Our own tags inside a text are broken, so a text can't end its block or start another one.
const TAGS = /<(\/?)(card_field|lore_entry|preset_prompt|persona_description)/gi;
const safe = t => String(t ?? '').replace(TAGS, '<\\$1$2');
const attr = v => String(v ?? '').replace(/["<>\r\n]/g, ' ').slice(0, 120);
const line = v => safe(v).replace(/[\r\n]+/g, ' ');
const list = v => safe(JSON.stringify(v));

function card(c) {
    const out = [`avatar: ${line(c.avatar)}`, `name: ${line(c.name)}`];
    const empty = [];
    for (const [k, kind] of Object.entries(CARD_FIELDS)) {
        const v = c[k];
        if (kind === 'list' ? !v?.length : !String(v ?? '')) { empty.push(k); continue; }
        if (k === 'alternate_greetings') v.forEach((g, i) => out.push(`<card_field name="${k}" number="${i + 1}">\n${safe(g)}\n</card_field>`));
        else if (kind === 'list') out.push(`${k}: ${list(v)}`);
        else out.push(`<card_field name="${k}">\n${safe(v)}\n</card_field>`);
    }
    if (empty.length) out.push(`empty: ${empty.join(', ')}`);
    return out.join('\n');
}

function entry(e) {
    const out = [`<lore_entry uid="${attr(e.uid)}">`, `comment: ${line(e.comment)}`, `keys: ${list(e.keys || [])}`];
    if (e.secondaryKeys?.length) out.push(`secondaryKeys: ${list(e.secondaryKeys)}`);
    out.push(`constant: ${!!e.constant}, disabled: ${!!e.disabled}, order: ${Number(e.order) || 0}, position: ${Number(e.position) || 0}`, 'content:', safe(e.content), '</lore_entry>');
    return out.join('\n');
}
const lorebook = b => [`name: ${line(b.name)}`, `${b.entries.length} entr${b.entries.length === 1 ? 'y' : 'ies'}`, ...b.entries.map(entry)].join('\n');

// Settings the co-pilot may change (never connection, proxy or keys), then
// the prompts in the order Chat Completion uses, each on or off.
function preset(name, p) {
    const out = [`name: ${line(name)}`];
    const empty = [];
    for (const k of Object.keys(SETTINGS)) {
        if (p[k] === undefined) continue;
        if (p[k] === '') empty.push(k); else out.push(`${k}: ${JSON.stringify(p[k])}`);
    }
    if (empty.length) out.push(`empty: ${empty.join(', ')}`);
    const order = (p.prompt_order || []).find(e => String(e.character_id) === ORDER)?.order || [];
    if (order.length) out.push(`order: ${order.map(x => line(x.identifier)).join(', ')}`);
    const place = id => { const i = order.findIndex(x => x.identifier === id); return i < 0 ? Infinity : i; };
    const prompts = (p.prompts || []).filter(x => x?.identifier);
    for (const x of prompts.map((v, i) => ({ v, i, at: place(v.identifier) })).sort((a, b) => a.at - b.at || a.i - b.i)) {
        const o = order[x.at], v = x.v;
        const state = o ? (o.enabled ? 'on' : 'off') : order.length ? 'not in the order' : 'on';
        const head = `<preset_prompt identifier="${attr(v.identifier)}" name="${attr(v.name)}"${v.role ? ` role="${attr(v.role)}"` : ''}${v.injection_position === 1 ? ` in_chat_depth="${attr(v.injection_depth ?? 4)}"` : ''} state="${state}"`;
        out.push(v.marker ? `${head} text="filled in by SillyTavern">` : `${head}>\n${safe(v.content)}\n</preset_prompt>`);
    }
    return out.join('\n');
}

const persona = p => `${p.avatar ? `avatar: ${line(p.avatar)}\n` : ''}name: ${line(p.name)}\n<persona_description>\n${safe(p.description)}\n</persona_description>`;

module.exports = { card, entry, lorebook, preset, persona };
