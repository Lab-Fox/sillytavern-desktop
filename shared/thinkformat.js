// The thinking format of a preset (Batch 30): the marks around the AI's thoughts, <cot> … </cot> for example. It is kept in the
// preset itself: extensions.st_desktop_thinking = { prefix, suffix }. SillyTavern without the app ignores it, a copy or an
// export takes it along. Without a page, for the unit tests. The page: page/thinkformat.js.
export const KEY = 'st_desktop_thinking';
const LONGEST = 60;
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const trim = s => String(s ?? '').trim();

// What stands in a preset, or null
export function clean(raw) {
    const prefix = trim(raw?.prefix), suffix = trim(raw?.suffix);
    return prefix && suffix && prefix.length <= LONGEST && suffix.length <= LONGEST ? { prefix, suffix } : null;
}
export const same = (a, b) => !!a && !!b && trim(a.prefix).toLowerCase() === trim(b.prefix).toLowerCase() && trim(a.suffix).toLowerCase() === trim(b.suffix).toLowerCase();
export const words = f => (f ? `${trim(f.prefix)} … ${trim(f.suffix)}` : '');

// ---- Which marks a preset names ----
// Names of tags that hold thoughts. (<thinking_rules> holds rules about them, <scene_analysis> a text to read.)
const THINKS = /^(?:think|thinking|thought|thoughts|cot|c_o_t|reason|reasoning|scratchpad|chain_?of_?thoughts?|inner_?monologue|[a-z0-9]+[_-](?:think|thinking|thought|thoughts|cot|reasoning))$/i;
const TAG = /<(\/?)([a-z][\w-]{1,40})>/gi;
export const isThinkTag = name => THINKS.test(name);

// prompts: those that are sent, in their order: [{ name, content, role }]; regexes: the preset's own, their search patterns.
// Gives [{ prefix, suffix, in: name of the prompt }], the likeliest first.
export function foundIn(prompts, regexes = []) {
    const found = new Map();
    for (const [i, p] of (prompts || []).entries()) {
        for (const [, shut, name] of String(p?.content ?? '').matchAll(TAG)) {
            if (!isThinkTag(name)) continue;
            const key = name.toLowerCase(), f = found.get(key) || { name, open: 0, shut: 0, start: false, at: i, in: trim(p.name) };
            if (shut) f.shut++; else f.open++;
            found.set(key, f);
        }
        // (a prompt in the AI's name that ends with the open tag: the reply goes on from there)
        const last = p?.role === 'assistant' && /<([a-z][\w-]{1,40})>[^<]*$/i.exec(String(p.content ?? ''))?.[1]?.toLowerCase();
        if (last && found.has(last)) found.get(last).start = true;
    }
    const patterns = (regexes || []).map(r => String(r ?? '').toLowerCase());
    const score = f => (f.start ? 4 : 0) + (patterns.some(r => r.includes(f.name.toLowerCase())) ? 2 : 0) + (f.open && f.shut ? 2 : 0);
    return [...found.values()].filter(f => (f.open && f.shut) || f.start).sort((a, b) => score(b) - score(a) || a.at - b.at)
        .map(f => ({ prefix: `<${f.name}>`, suffix: `</${f.name}>`, in: f.in }));
}

// ---- One reply ----
// SillyTavern takes the thoughts apart only when the reply begins with the first mark. state: 'apart' (it does),
// 'unopened' (only the second mark: the preset began the reply itself), 'late' (something stands before it), 'open' (no end), 'none'
export function split(text, format) {
    const f = clean(format), all = String(text ?? '');
    if (!f || !all.trim()) return { state: 'none', reasoning: '', content: all };
    const low = all.toLowerCase(), from = low.indexOf(f.prefix.toLowerCase()), m = new RegExp(`^\\s*${escape(f.prefix)}([\\s\\S]*?)${escape(f.suffix)}`, 'i').exec(all);
    if (m) return { state: 'apart', reasoning: m[1].trim(), content: all.slice(m[0].length).trim() };
    const to = low.indexOf(f.suffix.toLowerCase());
    if (from < 0 && to > 0) return { state: 'unopened', reasoning: all.slice(0, to).trim(), content: all.slice(to + f.suffix.length).trim() };
    return { state: from < 0 ? 'none' : to > from ? 'late' : 'open', reasoning: '', content: all };
}
// The marks a reply begins with itself, when they are marks for thoughts
export function begins(text) {
    const name = /^\s*<([a-z][\w-]{1,40})>/i.exec(String(text ?? ''))?.[1];
    if (!name || !isThinkTag(name)) return null;
    const f = { prefix: `<${name}>`, suffix: `</${name}>` };
    return split(text, f).state === 'apart' ? f : null;
}
