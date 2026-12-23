// Settings inside a preset: a preset maker marks a value in the text of a prompt, and the small AI
// panel shows it as a number, a list, a switch or a text. Everything is SillyTavern's own macros, so
// the preset works the same without this app:
//
//   {{// @setting Response length | number 50-2000 | words }}
//   {{setvar::length::300}}
//
// Used by page/aipanel.js (put into the page by pagekit.js) and by the unit tests. For preset makers:
// docs/PRESET-SETTINGS.md. What isn't understood is left out, never guessed.

const MOST = 100;
const NOTE = /\{\{\s*\/\/\s*@setting\b([^{}]*)\}\}\s*/g;
const SET = /\{\{#?\s*setvar\s*::\s*([^:{}\s](?:[^:{}]*[^:{}\s])?)\s*(::|\}\})/y;
const END = '{{/setvar}}';
const RANGE = /^number(?:\s+(-?\d+(?:\.\d+)?)\s*(?:-|–|to|\.\.)\s*(-?\d+(?:\.\d+)?))?$/i;
const isNumber = t => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t) && Number.isFinite(Number(t));
const isSwitchWord = t => /^(?:on|off|true|false)$/i.test(t);
// What {{if}} calls no: nothing, "off", "false", "0".
export const isOn = value => !['', 'off', 'false', '0'].includes(String(value ?? '').trim().toLowerCase());

function describe(text, value) {
    const [label, kind = '', ...rest] = text.split('|').map(s => s.trim());
    if (!label) return null;
    const out = { label, named: !!kind };
    for (const r of rest) {
        const d = /^default(?:\s+([\s\S]*))?$/i.exec(r);
        if (d) out.initial = (d[1] || '').trim(); else if (r && !out.unit) out.unit = r;
    }
    const range = RANGE.exec(kind), list = /^choice\s*:?\s+([\s\S]+)$/i.exec(kind);
    if (range || (!kind && isNumber(value))) {
        if (!isNumber(value)) return null;
        out.kind = 'number';
        if (range?.[1] !== undefined) [out.min, out.max] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b);
    } else if (list) {
        out.kind = 'choice';
        out.choices = [...new Set(list[1].split(',').map(s => s.trim()).filter(Boolean))];
        if (!out.choices.length) return null;
    } else if (/^switch$/i.test(kind) || (!kind && isSwitchWord(value))) out.kind = 'switch';
    else if (/^text$/i.test(kind) || !kind) out.kind = 'text';
    else return null;
    return out;
}

// The value of {{setvar::name::value}} from here on: where it ends. -1: not before "limit", or a second "::" SillyTavern doesn't take.
function shortEnd(text, from, limit) {
    let depth = 0;
    for (let i = from; i < limit; i++) {
        const two = text.slice(i, i + 2);
        if (two === '{{') { depth++; i++; } else if (two === '}}') { if (!depth) return i; depth--; i++; } else if (two === '::' && !depth) return -1;
    }
    return -1;
}

// note: the text of the comment and where it stands. at: where the value stands in the text, without the spaces around it. whole: the macro.
function find(text) {
    const found = [];
    if (typeof text !== 'string' || !text.includes('@setting')) return found;
    const notes = [...text.matchAll(NOTE)];
    for (const [i, note] of notes.entries()) {
        if (found.length >= MOST) break;
        const limit = notes[i + 1]?.index ?? text.length; // (a value never goes past the next setting)
        SET.lastIndex = note.index + note[0].length;
        const set = SET.exec(text);
        if (!set) continue;
        const long = set[2] === '}}', from = SET.lastIndex;
        let to = -1;
        if (!long) to = shortEnd(text, from, limit); else { const k = text.slice(from, limit).indexOf(END); to = k < 0 ? -1 : from + k; }
        if (to < 0) continue;
        const raw = text.slice(from, to);
        if (/\{\{\s*[#/]?\s*setvar/i.test(raw)) continue;
        const value = raw.trim(), start = value ? from + raw.indexOf(value) : from;
        const about = describe(note[1], value);
        if (about) found.push({ name: set[1], ...about, value, note: [note[1], text.indexOf(note[1], note.index + 2 + note[0].slice(2).indexOf('@setting'))], at: [start, value ? start + value.length : to], whole: [set.index, long ? to + END.length : to + 2], long });
    }
    return found;
}

// prompts, order: as SillyTavern keeps them. The settings of the prompts that are on, in the order they are sent.
export function readSettings(prompts, order) {
    const byName = new Map();
    if (!Array.isArray(prompts) || !Array.isArray(order)) return [];
    for (const entry of order) {
        if (!entry?.enabled) continue;
        const prompt = prompts.find(p => p && p.identifier === entry.identifier);
        // (a name twice: the later one is what counts in SillyTavern, too; but not one that is only sent now and then)
        const when = prompt?.injection_trigger, usual = !Array.isArray(when) || !when.length || when.includes('normal');
        for (const s of find(prompt?.content)) {
            const first = byName.get(s.name);
            if (first ? usual || !first.usual : byName.size < MOST) byName.set(s.name, { ...s, usual, prompt: entry.identifier });
        }
    }
    return [...byName.values()];
}

function clean(setting, value) {
    if (setting.kind === 'switch') {
        const was = setting.value.toLowerCase(), [no, yes] = /^(?:true|false)$/.test(was) ? ['false', 'true'] : /^[01]$/.test(was) ? ['0', '1'] : ['off', 'on'];
        return { value: value === true || (typeof value === 'string' && isOn(value)) ? yes : no };
    }
    const text = String(value ?? '').trim();
    if (setting.kind === 'number') {
        if (!isNumber(text)) return { error: setting.min === undefined ? 'This needs a number.' : `A number from ${setting.min} to ${setting.max}.` };
        return { value: String(Math.min(setting.max ?? Infinity, Math.max(setting.min ?? -Infinity, Number(text)))) };
    }
    if (setting.kind === 'choice') return setting.choices.includes(text) ? { value: text } : { error: 'This is not one of the choices.' };
    if (/\{\{\s*[#/]?\s*setvar/i.test(text)) return { error: 'A value can\'t hold {{setvar}}.' };
    let depth = 0;
    for (const m of text.matchAll(/\{\{|\}\}/g)) { depth += m[0] === '{{' ? 1 : -1; if (depth < 0) break; }
    return depth ? { error: 'A {{ or }} has no partner.' } : { value: text };
}

// The text of the prompt with another value for this setting: { content }, or { error } and nothing is changed.
// longForm: SillyTavern's newer macro engine is on, which knows {{setvar::name}}...{{/setvar}}.
export function writeSetting(text, name, value, { longForm = true } = {}) {
    const setting = find(text).filter(s => s.name === name).pop();
    if (!setting) return { error: 'This setting is not in the preset any more.' };
    const next = clean(setting, value);
    if (next.error) return next;
    const [from, to] = setting.at;
    let content;
    // (the short form ends at "::" and at the first "}")
    if (!setting.long && /::|\{\{|\}/.test(next.value)) {
        if (!longForm) return { error: 'SillyTavern needs its "Experimental Macro Engine" for {{ }} or :: in here.' };
        content = `${text.slice(0, setting.whole[0])}{{setvar::${name}}}${next.value}${END}${text.slice(setting.whole[1])}`;
    } else content = text.slice(0, from) + next.value + text.slice(to);
    // A kind nobody named follows the value: named now, before a text "7" turns into a number for good.
    if (!setting.named && describe(setting.note[0], next.value)?.kind !== setting.kind) {
        const [said, start] = setting.note, parts = said.split('|');
        if (parts.length > 1) parts[1] = ` ${setting.kind} `; else parts.splice(0, 1, `${said.trimEnd()} `, ` ${setting.kind} `);
        content = content.slice(0, start) + parts.join('|') + content.slice(start + said.length);
    }
    return { content, value: next.value };
}
