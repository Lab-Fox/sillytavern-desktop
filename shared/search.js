// The one search box of SillyTavern+ (page/plus.js): what fits, in what order, and what is
// shown of it. Without a page: put into the page by pagekit.js, used directly by the unit tests.

// ---- Words ----
const STEM_EXACT = {
    replies: 'reply',
    shorter: 'short',
    shortest: 'short',
    longer: 'long',
    longest: 'long',
    bigger: 'big',
    biggest: 'big',
    larger: 'large',
    smaller: 'small',
    smallest: 'small',
    faster: 'fast',
    slower: 'slow',
    repeating: 'repeat',
    repetitive: 'repeat',
    repeats: 'repeat',
    colours: 'color',
    colour: 'color',
    colors: 'color',
    favourites: 'favorite',
    favourite: 'favorite',
    favorites: 'favorite',
    entries: 'entry',
    histories: 'history',
    memories: 'memory',
    personalities: 'personality',
};

export function stemWord(w) {
    const s = String(w || '').toLowerCase().trim();
    if (!s) return '';
    if (STEM_EXACT[s]) return STEM_EXACT[s];
    if (s.length > 4 && s.endsWith('ies')) return s.slice(0, -3) + 'y';
    if (s.length > 5 && s.endsWith('ing')) return s.slice(0, -3);
    if (s.length > 4 && s.endsWith('es') && /(ch|sh|x|z|s)es$/.test(s)) return s.slice(0, -2);
    if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) return s.slice(0, -1);
    return s;
}

// Without accents and capitals. (Put together again after: が and 한 stay one sign.)
const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[’‘]/g, "'").toLowerCase();

export function tokenize(text) {
    const trimmed = plain(text).trim();
    if (!trimmed) return { raw: '', tokens: [], stems: [] };
    const clean = trimmed.replace(/[^\p{L}\p{N}/._-]+/gu, ' ').trim();
    const tokens = clean ? clean.split(/\s+/).filter(Boolean) : [];
    return { raw: clean || trimmed, tokens, stems: tokens.map(stemWord) };
}

export function stripHtml(text) {
    return String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

// A word or two is a name, a question ("shorter replies") is found by the words of the map.
export const wordsFor = (query, min = 2) => {
    const q = String(query || '').trim();
    return [...q].length >= min || (min > 2 ? /\p{Extended_Pictographic}/u : /[^\p{L}\p{N}\p{M}\s]/u).test(q) || /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}]/u.test(q);
};

// ---- Fitting ----
// (made when first needed: opening the box costs nothing)
function fieldsOf(item) {
    if (item._q) return item._q;
    const title = plain(item.title), sub = plain(item.sub), words = plain(item.words), text = plain(item.text);
    return item._q = { titleLow: title, subLow: sub, wordsLow: words, textLow: text, titleTok: tokenize(title), wordsTok: tokenize(words), subTok: tokenize(sub), textTok: tokenize(text) };
}

const WEAK = 35; // a word that only stands in the explanation

function fit(item, q) {
    if (item.fixed) return { score: item.fixed, weak: false };
    const { titleLow, subLow, wordsLow, textLow, titleTok, wordsTok, subTok, textTok } = fieldsOf(item);
    let score = 0, weak = true;
    if (titleLow === q.raw) score += 1000;
    else if (titleLow.startsWith(q.raw)) score += 500;
    else if (titleLow.includes(q.raw)) score += 300;
    else if (wordsLow.includes(q.raw)) score += 220;
    else if (subLow.includes(q.raw)) score += 120;
    else if (textLow.includes(q.raw)) score += 80;
    // (only signs or an emoji: as they stand)
    if (!q.tokens.length) return score ? { score: score + (item.boost || 0), weak: score <= 80 } : null;
    for (let i = 0; i < q.tokens.length; i++) {
        const tok = q.tokens[i];
        const stem = q.stems[i];
        let best = 0;
        if (titleTok.tokens.some(t => t === tok)) best = Math.max(best, 140);
        else if (titleTok.tokens.some(t => t.startsWith(tok))) best = Math.max(best, 110);
        else if (titleLow.includes(tok)) best = Math.max(best, 90);
        else if (titleTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 85);

        if (wordsTok.tokens.some(t => t === tok)) best = Math.max(best, 95);
        else if (wordsTok.tokens.some(t => t.startsWith(tok))) best = Math.max(best, 75);
        else if (wordsLow.includes(tok)) best = Math.max(best, 70);
        else if (wordsTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 65);

        if (subTok.tokens.some(t => t.startsWith(tok)) || subLow.includes(tok)) best = Math.max(best, 55);
        else if (subTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 45);

        if (textTok.tokens.some(t => t === tok)) best = Math.max(best, 35);
        else if (textLow.includes(tok) || textTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 25);
        if (best === 0) return null; // every word must fit
        if (best > WEAK) weak = false;
        score += best;
    }
    return { score: score + (item.boost || 0), weak };
}

export function scoreItem(item, query) {
    const q = typeof query === 'string' ? tokenize(query) : query;
    if (!q.raw) return 1;
    return fit(item, q)?.score || 0;
}

// Letters wrong, left out, too many or swapped: how many, up to max.
function mistakes(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let before = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        let least = i;
        for (let j = 1; j <= b.length; j++) {
            let n = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, before[j - 2] + 1);
            row.push(n);
            if (n < least) least = n;
        }
        if (least > max) return max + 1;
        before = last; last = row;
    }
    return last[b.length];
}

// The same with typing mistakes: names and everyday words only.
function guess(item, q) {
    if (item.fixed) return null;
    const { titleTok, wordsTok } = fieldsOf(item);
    let score = 0;
    for (const tok of q.tokens) {
        const max = tok.length >= 8 ? 2 : tok.length >= 5 ? 1 : 0;
        let best = 0;
        for (const [list, worth] of [[titleTok.tokens, 60], [wordsTok.tokens, 40]]) {
            for (const t of list) {
                if (t.includes(tok)) { best = Math.max(best, worth); continue; }
                // (the word may not be typed to its end yet)
                if (max && tok.length < 40) for (const end of [tok.length, tok.length + 1, tok.length - 1]) { const n = mistakes(tok, t.slice(0, end), max); if (n <= max) best = Math.max(best, worth - n * 10 - (t.length > end ? 5 : 0)); }
            }
        }
        if (!best) return null;
        score += best;
    }
    return score ? { score, weak: false } : null;
}

// Everything that fits: first the best few, dealt out over the kinds (the kind with the best
// hit first, before it the kind given as lead), then the rest by score. best: how many are the first.
export function rank(items, query, { lead = '', show = 8, max = 60 } = {}) {
    const q = tokenize(String(query || '').slice(0, 200));
    if (!q.raw) return { rows: [], best: 0 };
    const look = how => {
        const out = [];
        for (const item of items) { const f = how(item, q); if (f) out.push({ item, ...f }); }
        return out;
    };
    let hits = look(fit);
    if (!hits.some(h => !h.item.fixed) && q.tokens.length) hits = [...hits, ...look(guess)];
    hits.sort((a, b) => b.score - a.score || String(a.item.title).localeCompare(String(b.item.title)));
    const kinds = new Map();
    for (const h of hits) if (!h.weak) { if (!kinds.has(h.item.kind)) kinds.set(h.item.kind, []); kinds.get(h.item.kind).push(h); }
    const order = [...kinds.keys()].sort((a, b) => (b === lead) - (a === lead));
    const taken = new Map(order.map(k => [k, 0]));
    for (let left = show, more = true; left && more;) {
        more = false;
        for (const k of order) if (left && taken.get(k) < kinds.get(k).length) { taken.set(k, taken.get(k) + 1); left--; more = true; }
    }
    const first = order.flatMap(k => kinds.get(k).slice(0, taken.get(k))), there = new Set(first);
    return { rows: [...first, ...hits.filter(h => !there.has(h))].slice(0, max).map(h => h.item), best: first.length || Math.min(show, hits.length) };
}

// ---- What is shown ----
// Where the searched words stand in a title: [[from, to], …], in order, none over another.
export function marks(title, query, first = false) {
    const s = String(title || ''), asked = plain(String(query || '').slice(0, 200)).trim(), q = tokenize(asked);
    if (!asked || !s) return [];
    // (without accents a title can get shorter or longer: every sign keeps its place)
    let low = '';
    const at = [];
    let i = 0;
    for (const c of s) { const p = plain(c); for (let k = 0; k < p.length; k++) at.push([i, i + c.length]); low += p; i += c.length; }
    const found = [], add = w => { for (let k = low.indexOf(w); w && k >= 0; k = low.indexOf(w, k + w.length)) found.push([at[k][0], at[k + w.length - 1][1]]); };
    add(asked);
    if (!found.length) add(q.raw);
    // (never the single letters of "don't")
    const words = q.tokens.filter(t => t.length > 1).sort((a, b) => b.length - a.length);
    if (!found.length) for (const w of words.length ? words : asked.length < 2 ? q.tokens : q.tokens.filter(t => /[^\x00-\x7f]/.test(t))) { add(w); if (first && found.length) break; }
    found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const out = [];
    for (const f of found) { const l = out.at(-1); if (l && f[0] <= l[1]) l[1] = Math.max(l[1], f[1]); else out.push(f); }
    return out;
}

// Where to jump to in a longer text: the phrase, else the first of its longest word.
export const firstMark = (text, query) => marks(text, query, true)[0] || null;

const tidy = s => s.replace(/<\/?[a-z!][^<>]*>/gi, '').replace(/[*~`]+/g, '').replace(/\s+/g, ' ');
const whole = s => s.replace(/^[\udc00-\udfff]/, '').replace(/[\ud800-\udbff]$/, ''); // (no half emoji at the ends)

// A line of a message around a hit, as plain text: { text, mark: [from, to] }.
export function excerpt(text, start, end, { before = 44, after = 90 } = {}) {
    const s = String(text || ''), from = Math.max(0, start - 400), to = Math.min(s.length, end + 400);
    // (cut in the middle of a tag: the rest of it goes)
    const head = tidy(whole(s.slice(from, start)).replace(/^[^<>]*["'=/][^<>]*>/, '')).trimStart(), hit = tidy(s.slice(start, end)).trim(), tail = tidy(whole(s.slice(end, to)).replace(/<[^<>]*$/, '')).trimEnd();
    let a = head, b = tail;
    if (a.length > before) { const cut = whole(a.slice(-before)), sp = cut.indexOf(' '); a = '…' + (sp >= 0 && sp < before - 8 ? cut.slice(sp + 1) : cut); } else if (a && from > 0) a = '…' + a;
    if (b.length > after) { const cut = whole(b.slice(0, after)), sp = cut.lastIndexOf(' '); b = (sp > 8 ? cut.slice(0, sp) : cut) + '…'; } else if (b && to < s.length) b += '…';
    return { text: a + hit + b, mark: [a.length, a.length + hit.length] };
}

// ---- What was used last ----
const good = used => (Array.isArray(used) ? used : []).filter(e => Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1]));

export const remember = (used, id, now, max = 30) => [[id, now], ...good(used).filter(e => e[0] !== id)].slice(0, max);

// used: [[id, time]] from remember. last: [[item, time]] known from elsewhere (characters by last
// chat). not: who is open now (another chat with them is still another place). A character whose chat is there already is the same place.
export function lastUsed(used, items, last = [], { max = 8, not = '' } = {}) {
    const by = new Map(items.map(x => [x.id, x]));
    const all = [...good(used).map(([id, ts]) => [by.get(id), ts, 1]).filter(e => e[0]), ...last.map(([item, ts]) => [item, ts, 0])].sort((a, b) => b[2] - a[2] || b[1] - a[1]);
    const seen = new Set(), out = [];
    for (const [item, ts, chosen] of all) {
        if ((item.who && item.who === not && !(chosen && item.kind === 'chat')) || seen.has(item.id) || (!chosen && item.who && seen.has(item.who))) continue;
        seen.add(item.id); if (item.who) seen.add(item.who);
        out.push([item, ts]);
    }
    return out.sort((a, b) => b[1] - a[1]).slice(0, max).map(e => e[0]);
}
