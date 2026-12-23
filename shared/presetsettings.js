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

// ---- making settings (page/ide.js): from what is selected in the text of a prompt ----
// Every change comes back as edits [{ from, to, insert }] of the old text, so that one Undo takes it back.
export function applyEdits(text, edits) {
    let out = '', at = 0;
    for (const e of edits) { out += text.slice(at, e.from) + e.insert; at = e.to; }
    return out + text.slice(at);
}

// (no two \s* next to each other in these: a long run of spaces would take minutes)
const FLAGS = String.raw`\{\{\s*(?:[#!?~>]\s*)*`, IF = String.raw`if\s*(?:(?:::|!)\s*)*`;
const SHORT_NAME = /^[A-Za-z](?:[\w-]*\w)?$/;
const ENGINE_OFF = 'This needs SillyTavern\'s "Experimental Macro Engine", which is off (User Settings).';
// SillyTavern's getvar makes a number of every text that is one: 1.50 becomes 1.5, 007 becomes 7.
const asWritten = v => (!v.trim() || Number.isNaN(Number(v)) ? v : String(Number(v)));
const PICK = 'Select what should be changeable first, for example the 300 in "Response length: 300 words".';

// The outermost {{...}} of a text. open: its }} is missing.
function macros(text) {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < text.length - 1; i++) {
        if (text[i] === '{' && text[i + 1] === '{') { if (!depth++) from = i; i++; }
        else if (depth && text[i] === '}' && text[i + 1] === '}') { i++; if (!--depth) out.push({ from, to: i + 1 }); }
    }
    if (depth) out.push({ from, to: text.length, open: true });
    return out;
}
// Can text[from..to] be taken out or put between {{if}} and {{/if}}? What is wrong, or ''.
function notWhole(text, from, to) {
    const all = macros(text), HALF = 'Select whole words, not a part of something in {{ }}.', MINE = 'This belongs to a setting already.';
    for (const s of find(text)) if (from < s.whole[1] && to >= s.whole[0]) return MINE;
    for (const m of all) if (from < m.to && to >= m.from && /^\{\{\s*\/\/\s*@setting\b/.test(text.slice(m.from, m.from + 40)) && (from > m.from || to > m.from)) return MINE;
    if (/^(?:\s*\{\{trim\}\})+\s*$/i.test(text.slice(from, to))) return HALF;
    // Pairs like {{trim}}...{{/trim}} or {{//}}...{{///}}: both of them or none.
    const opened = new Map();
    for (const m of all) {
        const inner = text.slice(m.from + 2, m.to - 2).trim(), close = /^\/(?!\/(?!\/?$))\s*(\/\/|[\w-]+)$/.exec(inner)?.[1]?.toLowerCase(), name = close || (inner === '//' ? '//' : /^(?:[#!?~>]\s*)*([\w-]+)/.exec(inner)?.[1]?.toLowerCase());
        if (!name || /^(?:if|else|setvar)$/.test(name)) continue;
        if (!close) { if (!opened.has(name)) opened.set(name, []); opened.get(name).push(m); continue; }
        const o = opened.get(name)?.pop(), has = x => x.from >= from && x.to <= to;
        if (o && has(o) !== has(m)) return HALF;
    }
    const open = [];
    let outside = 0, low = 0;
    for (const m of all) {
        if (m.from >= to && to > from) break;
        if ((m.open && to > m.from) || (m.from < from && from < m.to) || (m.from < to && to < m.to)) return HALF;
        const inner = text.slice(m.from + 2, m.to - 2), tag = /^\s*(?:[#!?~>]\s*)*(\/?)\s*(if|else|setvar)\b/i.exec(inner);
        if (!tag) continue;
        const name = tag[2].toLowerCase();
        // {{if::a::b}} and {{setvar::a::b}} have everything in one: no {{/if}} follows ({{if a::b}} is only a condition)
        if (!tag[1] && name !== 'else') { let flat = '', d = 0; for (let i = tag[0].length; i < inner.length; i++) { if (inner[i] === '{') d++; else if (inner[i] === '}') d--; else if (!d) flat += inner[i]; } if (/^\s*::/.test(flat) && flat.replace(/^\s*::/, '').includes('::')) continue; }
        if (m.from < from) { if (name === 'setvar') outside += tag[1] ? -1 : 1; continue; }
        if (name === 'else') { if (!open.length) low = -1; } else if (!tag[1]) open.push(name); else if (open.pop() !== name) low = -1;
    }
    if (outside > 0) return MINE;
    return low < 0 || open.length ? HALF : '';
}

const cleanLabel = t => t.replace(/[{}|]+/g, ' ').replace(/\s+/g, ' ').trim();
const LABELLED = /^([^:：{}|\n]{1,60})[:：][ \t*_]+(\S.*)$/;

// What a setting made from this selection would be. value, block: [from, to] of what becomes changeable, and of all that was selected.
export function guessSetting(text, from, to) {
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    const start = text.lastIndexOf('\n', from - 1) + 1, nl = text.indexOf('\n', from), end = nl < 0 ? text.length : nl;
    let block = null;
    if (from === to) {
        const line = text.slice(start, end), inMacro = macros(line), cursor = from - start;
        if (line.length > 2000) return { error: PICK };
        const numbers = [...line.matchAll(/(?<![\w.,])\d+(?:\.\d+)?(?![\w]|[.,]\d)/g)].map(m => [m.index, m.index + m[0].length]).filter(([a, b]) => !inMacro.some(m => a < m.to && b > m.from));
        const one = numbers.find(([a, b]) => cursor >= a && cursor <= b) || (numbers.length === 1 ? numbers[0] : null);
        const said = one ? null : LABELLED.exec(line.trimEnd());
        if (!one && !said) return { error: PICK };
        [from, to] = one ? [start + one[0], start + one[1]] : [start + said[0].length - said[2].length, start + said[0].length];
        block = [from, to];
    }
    block ||= [from, to];
    const wrong = notWhole(text, ...block);
    if (wrong) return { error: wrong };
    let label = '', unit = '';
    const before = /([^:：{}|\n]{1,60})[:：][\s*_"'“]*$/.exec(text.slice(Math.max(start, from - 80), from));
    if (before) label = before[1];
    let value = text.slice(from, to);
    if (!value.includes('\n')) {
        const said = LABELLED.exec(value);
        if (said) { label = said[1]; from = to - said[2].length; value = said[2]; }
        const counted = /^(\d+(?:\.\d+)?)(?:\s*(%)|\s+(\p{L}+))$/u.exec(value);
        if (counted) { to = from + counted[1].length; value = counted[1]; }
    }
    if (/^\d+\.$/.test(value)) { value = value.slice(0, -1); to--; } // ("about 300.": the full stop stays)
    const number = isNumber(value);
    if (number) { const u = /^(?:[ \t]*(%)|[ \t]+(\p{L}{1,20})(?![\p{L}\d]))/u.exec(text.slice(to, to + 40)); unit = u ? u[1] || u[2] : ''; }
    label = cleanLabel(label.replace(/[*_#>`]+/g, ' ').replace(/^\s*(?:[-•]|\d+[.)])\s+/, '')); // ("- **Length**", "2. Length")
    const line = !/[\n]/.test(value) && value.length <= 60;
    return {
        value: [from, to], block, unit, label: label && label[0].toUpperCase() + label.slice(1),
        kind: number ? 'number' : !line || /[.!?…]["'”*]*$/.test(value) ? 'switch' : 'text',
        kinds: { number, choice: line && !/[,{}|]/.test(value), text: !/setvar/i.test(value), switch: true },
    };
}

// Every variable that is set or read in these texts.
const VARIABLES = new RegExp(`var(?:key)?(?:\\s*::?|\\s)([^:{}|]+)|(?:${FLAGS}|\\b${IF})\\.([A-Za-z](?:[\\w-]*\\w)?)`, 'gi');
export function variableNames(texts) {
    const out = new Set();
    for (const t of texts) for (const m of String(t ?? '').matchAll(VARIABLES)) out.add((m[1] || m[2]).trim());
    return out;
}
function nameFor(label, taken) {
    let base = label.toLowerCase().replace(/ß/g, 'ss').normalize('NFKD').replace(/[^a-z0-9]+/g, (_, i, all) => (/^\p{M}+$/u.test(_) ? '' : '_')).replace(/^_+|_+$/g, '').slice(0, 40).replace(/_+$/, '');
    if (!/^[a-z]/.test(base)) base = base ? `setting_${base}` : 'setting';
    let name = base;
    for (let n = 2; taken?.has(name); n++) name = `${base}_${n}`;
    return name;
}
// ("#" keeps every space and line break in it as it is; a {{trim}} at the edge works on the text around it, so it stays outside)
function wrap(text, [from, to], condition) {
    const at = text.slice(from, to), before = /^(?:\s*\{\{trim\}\})+\s*/i.exec(at)?.[0].length || 0;
    let end = at.length;
    for (;;) { const t = at.slice(before, end).trimEnd(); if (!/\{\{trim\}\}$/i.test(t)) break; end = before + t.length - 8; while (end > before && /\s/.test(at[end - 1])) end--; }
    if (end > before) { to = from + end; from += before; }
    return { from, to, insert: `{{#if ${condition}}}${text.slice(from, to)}{{/if}}` };
}

// spec: { label, kind, min, max, unit, choices: 'a, b' }. taken: names of variables there are; labels: of settings, in lower case.
// { name, edits }, or { error }.
export function makeSetting(text, from, to, spec, { taken = null, labels = null, engineOff = false } = {}) {
    const g = guessSetting(text, from, to);
    if (g.error) return g;
    const label = cleanLabel(String(spec.label ?? '')).slice(0, 60).trim(), value = text.slice(...g.value), kind = spec.kind;
    if (!label) return { error: 'Give it a name.' };
    if (labels?.has(label.toLowerCase())) return { error: 'There is a setting with this name already.' };
    const parts = [label];
    let start = value;
    if (kind === 'number') {
        if (!isNumber(value)) return { error: 'Select only a number for this.' };
        const [min, max] = [spec.min, spec.max].map(x => String(x ?? '').trim());
        if (min || max) {
            if (!min || !max) return { error: 'Fill in both "from" and "to", or none of them.' };
            if (!RANGE.test(`number ${min}-${max}`)) return { error: '"From" and "to" need a number.' };
            const [a, b] = [Number(min), Number(max)].sort((x, y) => x - y);
            if (Number(value) < a || Number(value) > b) return { error: `${value} is not between ${a} and ${b}.` };
            parts.push(`number ${a}-${b}`);
        } else parts.push('number');
        const unit = String(spec.unit ?? '').replace(/[{}|]/g, '').trim().slice(0, 20);
        if (unit && !/^default\b/i.test(unit)) parts.push(unit);
    } else if (kind === 'choice') {
        const list = [...new Set([value, ...String(spec.choices ?? '').split(/[,\n]/).map(s => s.trim()).filter(Boolean)])];
        if (!g.kinds.choice) return { error: 'Select one short word or name for a list, without a comma.' };
        if (list.some(c => /[{}|]/.test(c))) return { error: 'A choice can\'t have {, } or | in it.' };
        if (list.length < 2) return { error: 'A list needs at least two choices.' };
        parts.push(`choice ${list.join(', ')}`);
    } else if (kind === 'switch') { parts.push('switch'); start = 'on'; }
    else if (kind === 'text') { const c = clean({ kind }, value); if (c.error) return c; parts.push('text'); start = c.value; }
    else return { error: 'Choose what it is.' };
    if (kind !== 'switch') for (const v of kind === 'choice' ? parts[1].slice(7).split(', ') : [start]) if (asWritten(v) !== v) return { error: `SillyTavern writes "${v}" as ${asWritten(v)}. Change it to that first.` };
    if (start.length <= 80 && !/[{}|\n]/.test(start)) parts.push(`default ${start}`);
    const name = nameFor(label, taken), long = /::|\{\{|\}/.test(start);
    if (engineOff && (long || kind === 'switch')) return { error: ENGINE_OFF };
    const lines = `{{// @setting ${parts.join(' | ')} }}\n{{setvar::${name}${long ? `}}${start}${END}` : `::${start}}}`}`;
    if (find(lines)[0]?.value !== start) return { error: 'This can\'t be made a setting.' };
    // Settings that are at the top already get one more; else a new block, with {{trim}} so that no empty line is sent.
    let at = 0;
    for (const s of find(text)) { if (text.slice(at, text.lastIndexOf('{{', s.note[1])).trim()) break; at = s.whole[1]; }
    const joins = at && /^\s*\{\{\s*trim\s*\}\}/i.test(text.slice(at));
    // A text that reads or changes a value which is set below that place would come out empty there.
    if (kind === 'text') {
        const uses = variableNames([start]);
        if (uses.size) for (const m of text.matchAll(SETS)) if (m.index >= at && uses.has((m[1] || m[2]).trim())) return { error: `This text uses the value "${(m[1] || m[2]).trim()}", which is set in this prompt. Select the words without it.` };
    }
    const head = !joins && /^[ \t]*\r?\n/.test(text) ? { from: 0, to: 0, insert: lines.replace('\n', '') } : joins ? { from: at, to: at, insert: `\n${lines}` } : { from: 0, to: 0, insert: `${lines}\n{{trim}}\n` };
    const body = kind === 'switch' ? wrap(text, g.block, `.${name}`) : { from: g.value[0], to: g.value[1], insert: `{{getvar::${name}}}` };
    return { name, edits: head.to === body.from ? [{ from: head.from, to: body.to, insert: head.insert + body.insert }] : [head, body] };
}

// The questions a kind of setting can be asked: [is, words, with a value]
export function conditions(kind) {
    if (kind === 'choice') return [['==', 'is', true], ['!=', 'is not', true]];
    if (kind === 'number') return [['>', 'is more than', true], ['<', 'is less than', true], ['==', 'is exactly', true]];
    return kind === 'switch' ? [['on', 'is on', false], ['off', 'is off', false]] : [['on', 'is filled in', false], ['off', 'is empty', false]];
}
// spec: { name, kind, is, value }. The selected text is only sent when that is so: { edits }, or { error }.
export function onlyWhen(text, from, to, { name, kind = '', is, value = '', engineOff = false }) {
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    if (from === to) return { error: 'Select the text first that is only sent sometimes.' };
    const wrong = notWhole(text, from, to), v = String(value).trim();
    if (wrong) return { error: wrong };
    if (engineOff) return { error: ENGINE_OFF };
    if (!SHORT_NAME.test(name)) return { error: `The name "${name}" doesn't work in {{if}}.` };
    if (is === 'on' || is === 'off') return { edits: [wrap(text, [from, to], `${is === 'off' ? '!' : ''}.${name}`)] };
    if (!/^(?:[=!]=|[<>])$/.test(is)) return { error: 'Choose when.' };
    if (kind === 'number' && !isNumber(v)) return { error: 'This needs a number.' };
    if (!v || /[{}|]/.test(v)) return { error: 'Choose a value.' };
    return { edits: [wrap(text, [from, to], `{{.${name} ${is} ${asWritten(v)}}}`)] };
}

const SETS = new RegExp(`${FLAGS}(?:(?:set|add|inc|dec)var\\s*::([^:{}]+)|\\.([\\w-]+)\\s*(?:=(?!=)|[+-]=|\\?\\?=|\\|\\|=|\\+\\+|--))`, 'gi');
const USES = new RegExp(`${FLAGS}(?:(?:getvar|hasvar)\\s*::([^:{}|]+)|(?:${IF})?\\.([A-Za-z](?:[\\w-]*\\w)?)\\s*(?:(==|!=)([^{}]*)|(=(?!=)|[+-]=|\\?\\?=|\\|\\|=|\\+\\+|--))?)`, 'gi');

// What can't work in the text of one prompt: [{ from, to, kind, message }].
// id: of this prompt; prompts, order: as SillyTavern keeps them (the text there may be older than this one).
export function checkSettings(text, { id, prompts = [], order = [], engineOff = false } = {}) {
    const out = [], say = (from, to, kind, message) => out.push({ from, to, kind, message });
    const mine = find(text), rank = new Map((Array.isArray(order) ? order : []).map((e, i) => [e?.identifier, { i, on: !!e?.enabled }]));
    const usual = p => !Array.isArray(p?.injection_trigger) || !p.injection_trigger.length || p.injection_trigger.includes('normal');
    const me = rank.get(id), all = Array.isArray(prompts) ? prompts : [], others = all.filter(p => p && p.identifier !== id && typeof p.content === 'string');
    const meUsual = usual(all.find(p => p?.identifier === id));
    const defs = new Map(), add = (s, more) => { if (!defs.has(s.name)) defs.set(s.name, []); defs.get(s.name).push({ ...s, ...more }); };
    for (const p of others) for (const s of find(p.content)) add(s, { title: p.name || p.identifier, i: rank.get(p.identifier)?.i, on: !!rank.get(p.identifier)?.on, usual: usual(p) });
    for (const s of mine) add(s, { own: true, on: true });
    const title = s => `"${s.label}"`;

    // Twice
    const seen = new Set();
    for (const s of mine) {
        const other = defs.get(s.name).find(d => !d.own && d.on && d.usual && meUsual && me?.on !== false);
        if (seen.has(s.name)) say(...s.whole, 'twice', `${title(s)} is set twice in this text. Only the later one counts.`);
        else if (other) say(...s.whole, 'twice', `${title(s)} is set twice, also in "${other.title}". Only the later one counts.`);
        seen.add(s.name);
        if (s.kind === 'choice' && !s.choices.includes(s.value)) say(...s.whole, 'choice', `"${s.value}" is not in the list of ${title(s)}.`);
    }
    // Lines that make no setting
    if (mine.length < MOST) {
        const good = new Set(mine.map(s => s.whole[0]));
        for (const m of text.matchAll(/\{\{\s*\/\/\s*@setting\b[^{}]*(\}\})?\s*/g)) {
            const at = m.index + m[0].length;
            if (good.has(at)) continue;
            SET.lastIndex = at;
            const why = !m[1] ? 'it needs its }} and can\'t have other { or } in it' : !SET.test(text) ? '{{setvar::name::value}} has to follow right behind it' : 'is it a number, choice, switch or text, and does the value fit?';
            say(m.index, m.index + m[0].trimEnd().length, 'unknown', `The panel doesn't show this setting: ${why}`);
        }
    }
    // Used where it isn't set yet
    const setIn = (t, name, before = Infinity) => { for (const m of t.matchAll(SETS)) { if (m.index >= before) return false; if ((m[1] || m[2]).trim() === name) return true; } return false; };
    const elsewhere = new Map();
    const firstSet = new Map();
    for (const m of text.matchAll(SETS)) { const n = (m[1] || m[2]).trim(); if (!firstSet.has(n)) firstSet.set(n, m.index); }
    for (const m of text.matchAll(USES)) {
        const name = (m[1] || m[2]).trim(), from = m.index, end = from + m[0].length, to = text.startsWith('}}', end) ? end + 2 : end, value = m[4]?.trim(), all = defs.get(name);
        if (!all || m[5]) continue;
        const last = all.at(-1);
        if (m[3] && last.kind === 'choice' && !all.some(d => d.choices?.some(c => asWritten(c) === value))) say(from, to, 'choice', `"${value}" is not one of the choices of ${title(last)}.`);
        if (firstSet.get(name) < from) continue;
        if (!elsewhere.has(name)) elsewhere.set(name, me ? others.some(p => { const r = rank.get(p.identifier); return r?.on && r.i < me.i && setIn(p.content, name); }) : all.some(d => !d.own));
        if (elsewhere.get(name)) continue;
        const later = all.find(d => !d.own && d.on), off = all.find(d => !d.own && !d.on);
        if (all.some(d => d.own)) say(from, to, 'order', `${title(last)} is set further down in this text. Move its two lines above this place.`);
        else if (later) say(from, to, 'order', `${title(later)} is set in "${later.title}", which comes later. Move "${later.title}" above this prompt.`);
        else if (off) say(from, to, 'off', `${title(off)} is set in "${off.title}", which is switched off.`);
    }
    if (engineOff) { const m = new RegExp(`${FLAGS}(?:if\\b|\\.[A-Za-z])|\\{\\{/setvar`, 'i').exec(text); if (m) say(m.index, m.index + m[0].length, 'engine', 'This does nothing while SillyTavern\'s "Experimental Macro Engine" is off (User Settings).'); }
    return out;
}
