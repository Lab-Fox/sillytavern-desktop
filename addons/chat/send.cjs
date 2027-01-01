// What goes to the service: instructions, the messages that fit, files and pictures. And how a continued answer is joined.
'use strict';
const { tr } = require('./words.cjs');

const PICTURE = 1600; // tokens, about what services count for one of the size kept here
// (no service tells it beforehand; rather too many than too few. Letters outside ASCII take more.)
function tokens(text) { const s = String(text || ''); let other = 0; for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 126) other++; return Math.ceil((s.length - other) / 3.5 + other * 0.8); }
const weight = m => tokens(m.text) + 6 + (m.files || []).reduce((n, f) => n + (f.kind === 'picture' ? PICTURE : (f.tokens || 0) + 12), 0);
const k = n => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.max(0, n)));
const attr = s => String(s).replace(/["<>\r\n]/g, '_');

// Which messages fit: the index of the first one. was: where it began last time; it stays there as long as it can, so that a
// service can reuse what it has read. Then a quarter is made free at once.
function begin(list, room, was) {
    const sums = new Array(list.length + 1).fill(0); for (let i = list.length - 1; i >= 0; i--) sums[i] = sums[i + 1] + weight(list[i]);
    if (!list.length || sums[0] <= room) return 0;
    const users = list.map((m, i) => (m.role === 'user' ? i : -1)).filter(i => i > 0), at = list.findIndex(m => m.id === was);
    if (at > 0 && list[at].role === 'user' && sums[at] <= room) return at;
    const found = users.find(i => sums[i] <= room * 0.75) ?? users.find(i => sums[i] <= room);
    if (found !== undefined) return found;
    const need = sums[users.at(-1) ?? 0];
    throw new Error(tr('This is too long for the model: about {need} tokens, and there is room for {room}. Shorten it, take a file out, or pick a model with more room.', { need: k(need), room: k(Math.floor(room)) }));
}

// list: the messages up to the one to answer. read(file) → its text, or a picture's data address. more: an answer to go on with.
function compose({ list, instructions = [], context, most, pictures, read, was, more, reserve = 0 }) {
    const sys = instructions.map(t => String(t || '').trim()).filter(Boolean).join('\n\n');
    const last = list.filter(m => m.role === 'user').at(-1);
    if (pictures === false && last?.files?.some(f => f.kind === 'picture')) throw new Error(tr('This model takes no pictures. Pick another model, or take the picture out.'));
    const use = list.filter(m => m.text || m.files?.length), extra = more ? [{ role: 'user', content: goOn(more.text) }] : [];
    const room = context ? context - Math.min(most || 16000, Math.floor(context / 4)) - tokens(sys) - reserve - extra.reduce((n, m) => n + tokens(m.content), 0) : Infinity;
    const at = begin(use, room, was);
    // (what a web search found before: only names and addresses, the numbers in the answer mean these)
    const found = m => { const s = use[use.indexOf(m) + 1]?.sources; return m.role === 'user' && s?.length ? `\n\n<found_on_the_web>\n${s.map((x, i) => `${i + 1}. ${x.title} ${x.url}`).join('\n')}\n</found_on_the_web>` : ''; };
    const content = m => {
        if (!m.files?.length) return m.text + found(m);
        const texts = m.files.filter(f => f.kind !== 'picture').map(f => `<file name="${attr(f.name)}">\n${read(f)}\n</file>`), pics = m.files.filter(f => f.kind === 'picture');
        if (pictures === false) texts.push(...pics.map(f => `[A picture, "${attr(f.name)}", that you can't see]`));
        const text = [...texts, m.text + found(m)].filter(Boolean).join('\n\n');
        return pics.length && pictures !== false ? [...(text ? [{ type: 'text', text }] : []), ...pics.map(f => ({ type: 'image_url', image_url: { url: read(f) } }))] : text;
    };
    return { messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...use.slice(at).map(m => ({ role: m.role, content: content(m) })), ...extra], from: at ? use[at].id : null };
}

// ---- going on with an answer that was cut off ----
// Few services take a half answer and write on. So the model is asked to begin with its last words: then the place where the
// two parts meet is known, also in the middle of a word.
// (with its line breaks: models write on in the form they are shown)
function lastWords(text) {
    const lines = String(text).trimEnd().split('\n'); let out = lines.pop();
    while (lines.length && out.trim().length < 30) out = `${lines.pop()}\n${out}`;
    if (out.length > 90 && !out.includes('\n')) { out = out.slice(-70); out = out.slice(Math.max(0, out.search(/\s/))); }
    return out.trim();
}
const goOn = text => `Your last answer was cut off in the middle. Its last words were:\n\n<last_words>\n${lastWords(text)}\n</last_words>\n\nWrite the rest of the answer. First repeat these last words exactly, without the tags, then go straight on from there, also if they end in the middle of a word. Keep the line breaks and the formatting of the answer. Don't start again from the beginning, and don't say anything about the interruption.`;
// join(fresh, done): what is added to the old text, or null while that isn't clear yet.
function joiner(old) {
    const words = lastWords(old), HOLD = 300, head = old.slice(0, 40), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const at = words ? new RegExp(words.split(/\s+/).map(esc).join('\\s+')) : null;
    const tidy = s => (/\n\s*$/.test(old) ? s.replace(/^\s*\n/, '') : /\s$/.test(old) ? s.replace(/^[ \t]+/, '') : s);
    let skip = -1, glue = '';
    return (fresh, done = false) => {
        if (skip < 0) {
            const again = old.length > HOLD && fresh.startsWith(head), m = at?.exec(again ? fresh : fresh.slice(0, HOLD + words.length));
            if (m) skip = m.index + m[0].length;
            else if (!done && (fresh.length < HOLD || again)) return null;
            else {
                skip = 0; for (let n = Math.min(200, fresh.length, old.length); n >= 8; n--) if (old.endsWith(fresh.slice(0, n))) { skip = n; break; }
                if (!skip && /[\p{L}\p{N},.;:!?]$/u.test(old) && /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u.test(fresh)) glue = ' ';
            }
        }
        return glue + tidy(fresh.slice(skip));
    };
}
module.exports = { tokens, begin, compose, joiner, lastWords };
