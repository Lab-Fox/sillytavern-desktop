// Co-pilot: tool calls that a model wrote into its text instead of making them. Each family has a form of its own
// (GLM, Qwen, Hermes, Kimi, DeepSeek, MiniMax, Mistral, ...), and a provider that doesn't know a model's form passes it on
// as plain text. What is meant is clear all the same, so it is read here, and nothing that was paid for is lost.
// Only names the co-pilot has count, and nothing inside a code block: such a text may be what the answer is about.
'use strict';

const WRAP = 'use_tool|tool_use|tool_call|function_call|tool_calls|function_calls|tool|call|invoke|function';
// Where a call begins, for the words in front of it (also while they are still coming in)
const BEGIN = new RegExp(`<(?:${WRAP})(?:\\s+name\\s*=|\\s*=|\\s*>)|<\\|?tool_call|<\\|tool_calls_section|\\[TOOL_CALLS\\]`, 'i');
// ("antml:", "minimax:", "|DSML|" in front of a tag's name say whose form it is, no more; DeepSeek's own signs are full-width)
const plain = t => String(t).replace(/｜/g, '|').replace(/▁/g, '_').replace(/<(\/?)\|?(?:DSML|dsml)\|?/g, '<$1').replace(/<(\/?)(?:[a-z]+:)(?=(?:tool_calls?|function_calls?|invoke|parameter)\b)/gi, '<$1');

// Values of <parameter name="k">v</parameter>, <parameter=k>v</parameter>, <arg_key>k</arg_key><arg_value>v</arg_value>, or <k>v</k>
function fromTags(body) {
    const out = {}, edge = v => v.replace(/^\r?\n|\r?\n$/g, '');
    for (const re of [/<parameter\s+name\s*=\s*["']?([\w.-]+)["']?[^>]*>([\s\S]*?)<\/parameter>/gi, /<parameter\s*=\s*["']?([\w.-]+)["']?\s*>([\s\S]*?)<\/parameter>/gi, /<arg_key>\s*([\w.-]+)\s*<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/gi]) for (const m of body.matchAll(re)) out[m[1]] = edge(m[2]);
    if (Object.keys(out).length) return out;
    const rest = body.trim();
    if (!/^<([a-z]\w*)>/i.test(rest)) return null;
    for (const m of rest.matchAll(/<([a-z]\w*)>([\s\S]*?)<\/\1>/gi)) out[m[1]] = edge(m[2]);
    return Object.keys(out).length ? out : null;
}
// (json: how the co-pilot reads JSON that isn't quite right)
const asObject = (t, json) => { const s = t.trim().replace(/^```\w*\s*|\s*```$/g, ''); if (!s) return {}; if (!/^[{[]/.test(s)) return null; const o = json(s); return o && typeof o === 'object' ? o : null; };
const argsIn = o => o.arguments ?? o.parameters ?? o.args ?? o.input ?? Object.fromEntries(Object.entries(o).filter(([k]) => !['name', 'id', 'type', 'function'].includes(k)));
function named(o) {
    if (Array.isArray(o)) return o.flatMap(named);
    const f = o?.function && typeof o.function === 'object' ? o.function : o;
    return typeof f?.name === 'string' ? [{ name: f.name, args: argsIn(f) }] : [];
}
// What stands between the tags: a name and its values, in one of the ways there are
function inside(name, body, json) {
    if (name) { const a = asObject(body, json) ?? fromTags(body); return [a ? { name, args: a } : { name, bad: true }]; }
    const o = asObject(body, json); if (o && Object.keys(o).length) return named(o);
    const m = /^\s*(?:functions?\.)?([\w.-]+)(?::\d+)?\s*(?=[\s{<]|$)([\s\S]*)$/.exec(body);
    if (!m) return [];
    const a = asObject(m[2], json) ?? fromTags(m[2]); return a ? [{ name: m[1], args: a }] : [];
}

// text: the reply without its thinking. known(name): is it one of ours. json(text): an object or null.
// → null (no calls in it), or { calls: [{ name, args }], words: the text without them, cut: the last one never ends, broken: names of calls that can't be read }
function read(text, known, json) {
    const raw = plain(text), fences = [], kept = raw.replace(/```[\s\S]*?```/g, (m, at) => {
        // (a code block inside a call is the call's own)
        const before = raw.slice(0, at), open = Math.max(...[...before.matchAll(new RegExp(BEGIN.source, 'gi'))].map(x => x.index), -1);
        const closed = Math.max(before.lastIndexOf('</'), before.lastIndexOf('_end|>'));
        if (open > closed) return m;
        fences.push(m); return `\u0000${fences.length - 1}\u0000`;
    });
    const back = t => t.replace(/\u0000(\d+)\u0000/g, (_, i) => fences[i]);
    const found = []; // { at, calls }
    let t = kept;
    const take = (re, fn) => { t = t.replace(re, (...a) => { const at = a.at(typeof a.at(-1) === 'object' ? -3 : -2), m = a.slice(0, typeof a.at(-1) === 'object' ? -3 : -2), l = fn(...m).filter(c => known(clear(c.name))); if (!l.length) return m[0]; found.push({ at, calls: l }); return ' '.repeat(m[0].length); }); };
    const clear = n => String(n || '').replace(/^functions?[.:]/, '').replace(/:\d+$/, '');
    // Kimi, DeepSeek
    take(/<\|tool_call_begin\|>([\s\S]*?)<\|tool_call_end\|>/g, (_, b) => { const [n, a] = b.replace(/^\s*function\s*<\|tool_sep\|>/, '').split(/<\|tool_call_argument_begin\|>|<\|tool_sep\|>|\r?\n/, 2); return inside(n.trim(), b.slice(b.indexOf(n) + n.length).replace(/^\s*<\|[a-z_]+\|>/, '') || a || '', json); });
    // <use_tool name="x">, <invoke name="x">, <function=x>
    take(new RegExp(`<(${WRAP})\\s+name\\s*=\\s*["']?([\\w.:-]+)["']?[^>]*>([\\s\\S]*?)</\\1\\s*>`, 'gi'), (_, tag, n, b) => inside(n, b, json));
    take(/<function\s*=\s*["']?([\w.:-]+)["']?\s*>([\s\S]*?)<\/function\s*>/gi, (_, n, b) => inside(n, b, json));
    // <tool_call>…</tool_call>
    take(new RegExp(`<(${WRAP})\\s*>([\\s\\S]*?)</\\1\\s*>`, 'gi'), (_, tag, b) => inside('', b, json));
    // <edit_card>…</edit_card>
    take(/<([a-z]+(?:_[a-z]+)+)\s*>([\s\S]*?)<\/\1\s*>/g, (_, n, b) => (known(n) ? inside(n, b, json) : []));
    // Mistral
    take(/\[TOOL_CALLS\]\s*(\[[\s\S]*\]|[\w.-]+\s*(?:\[ARGS\])?\s*\{[\s\S]*?\}(?=\s*(?:\[TOOL_CALLS\]|$)))/g, (_, b) => inside('', b.replace('[ARGS]', ' '), json));
    // The last one never ends: a bracket short it is whole, else it is lost
    for (let n = 0; n < 2; n++) t = t.replace(new RegExp(`<(${WRAP})\\s*>\\s*</\\1\\s*>|<\\|tool_calls(?:_section)?_(?:begin|end)\\|>`, 'gi'), ''); // (what was around them)
    let cut = false, words = t; const m = BEGIN.exec(t);
    if (m) {
        const end = t.slice(m.index), open = new RegExp(`^<(?:${WRAP})(?:\\s+name\\s*=\\s*["']?([\\w.:-]+)["']?[^>]*|\\s*=\\s*["']?([\\w.:-]+)["']?\\s*|\\s*)>([\\s\\S]*)$`, 'i').exec(end);
        const list = open ? inside(open[1] || open[2] || '', open[3], s => { try { return JSON.parse(s); } catch { return null; } }).filter(c => known(clear(c.name))) : [], name = open && (open[1] || open[2]);
        if (list.some(c => !c.bad)) { found.push({ at: m.index, calls: list }); words = t.slice(0, m.index); } else if ((name && known(clear(name))) || (found.length && !/^<\/?[a-z_]+>\s*$/i.test(end.trim()))) { cut = true; words = t.slice(0, m.index); }
    }
    if (!found.length && !cut) {
        // The whole reply is the call, as bare JSON
        const o = /^\s*[{[]/.test(kept) ? json(kept.trim()) : null, l = o ? named(o).filter(c => known(clear(c.name))) : [];
        return l.length ? { calls: l.map(c => ({ name: clear(c.name), args: c.args })), words: '', cut: false, broken: [] } : null;
    }
    const all = found.sort((a, b) => a.at - b.at).flatMap(f => f.calls).map(c => ({ ...c, name: clear(c.name) }));
    words = back(words).replace(new RegExp(`</?(?:${WRAP})\\s*>|<\\|tool_calls?(?:_section)?_(?:begin|end)\\|>|\\[TOOL_CALLS\\]`, 'gi'), '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { calls: all.filter(c => !c.bad).map(({ name, args }) => ({ name, args })), words, cut, broken: all.filter(c => c.bad).map(c => c.name) };
}
// The words in front of the first call (while a reply comes in)
const before = t => { const s = String(t), m = BEGIN.exec(plain(s)); return m ? s.slice(0, m.index).trimEnd() : s; };

module.exports = { read, before };
