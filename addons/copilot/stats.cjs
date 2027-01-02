// Co-pilot: what the whole chat looks like in numbers (the look-up chat_stats): how long the replies are, how they begin and end, and which
// phrases come again and again. Counted here, so that the model doesn't guess it from a few messages (and doesn't have to read them all).
'use strict';
const words = t => String(t).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];
const plain = t => String(t).replace(/<[^>]*>/g, ' ');
const middle = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const share = (n, of) => `${n} of ${of}${of ? ` (${Math.round(n / of * 100)}%)` : ''}`;
// The same words in several messages: the longest phrases first, each part of a longer one left out.
function phrases(texts, { from = 4, to = 9, most = 20 } = {}) {
    const need = Math.max(3, Math.ceil(texts.length * 0.04)), lists = texts.map(t => plain(t).split(/[.!?…\n"“”*]+/).map(s => words(s.toLowerCase())).filter(w => w.length >= from)), out = [];
    for (let n = to; n >= from; n--) {
        const seen = new Map();
        for (const sentences of lists) { const mine = new Set(); for (const w of sentences) for (let i = 0; i + n <= w.length; i++) mine.add(w.slice(i, i + n).join(' ')); for (const p of mine) seen.set(p, (seen.get(p) || 0) + 1); }
        for (const [p, k] of [...seen].filter(x => x[1] >= need).sort((a, b) => b[1] - a[1]).slice(0, 300)) {
            // (a part of one that is there, and no more often: nothing new)
            if (!out.some(x => x.k >= k * 0.8 && ` ${x.p} `.includes(` ${p} `))) { for (let i = out.length - 1; i >= 0; i--) if (` ${out[i].p} `.includes(` ${p} `)) out.splice(i, 1); out.push({ p, k }); } // (more often than the longer one it is a part of: it stands for that one)
        }
        if (out.length > 400) break;
    }
    // (pieces of one long sentence, each a word further: put together again)
    for (let again = true; again;) {
        again = false;
        for (const a of out) for (const b of out) {
            if (a === b || again || Math.min(a.k, b.k) < Math.max(a.k, b.k) * 0.8) continue;
            const x = a.p.split(' '), y = b.p.split(' '); let j = Math.min(x.length, y.length) - 1; while (j >= 3 && x.slice(-j).join(' ') !== y.slice(0, j).join(' ')) j--;
            if (j < 3) continue;
            a.p = [...x, ...y.slice(j)].join(' '); a.k = Math.min(a.k, b.k); out.splice(out.indexOf(b), 1); again = true;
        }
    }
    // (one that is mostly a part of a phrase that comes more often says nothing new)
    const kept = [], like = (a, b) => { const w = a.split(' '), n = Math.max(3, Math.ceil(w.length * 0.6)); return w.some((_, i) => i + n <= w.length && ` ${b} `.includes(` ${w.slice(i, i + n).join(' ')} `)); };
    for (const x of out.sort((a, b) => b.k - a.k || b.p.length - a.p.length)) if (!kept.some(y => like(x.p, y.p))) { kept.push(x); if (kept.length === most) break; }
    return kept;
}
function side(title, list) {
    if (!list.length) return [`${title}: none.`];
    const texts = list.map(m => plain(m.text).trim()), sizes = texts.map(t => words(t).length), ends = texts.map(t => t.replace(/[\s"'”’*_~)\]]+$/u, '').at(-1) || ''), starts = new Map();
    for (const t of texts) { const k = words(t.toLowerCase()).slice(0, 3).join(' '); if (k) starts.set(k, (starts.get(k) || 0) + 1); }
    const same = [...starts].filter(x => x[1] > 2).sort((a, b) => b[1] - a[1]).slice(0, 8), third = Math.floor(sizes.length / 3), mean = l => Math.round(l.reduce((a, b) => a + b, 0) / Math.max(1, l.length));
    return [`${title}: ${list.length}, ${middle(sizes)} words in the middle (the shortest ${Math.min(...sizes)}, the longest ${Math.max(...sizes)})${third >= 5 ? `; on average ${mean(sizes.slice(0, third))} in the first third, ${mean(sizes.slice(-third))} in the last` : ''}.`,
        `- end with a question: ${share(ends.filter(c => /[?？]/.test(c)).length, list.length)}`, ...(same.length ? [`- begin with the same words: ${same.map(([k, n]) => `"${k}" ${n} times`).join(', ')}`] : ['- no beginning comes more than twice'])];
}
function text(messages, { from = null, to = null } = {}) {
    const list = messages.filter(m => !m.isSystem && (from == null || m.index >= from) && (to == null || m.index <= to));
    if (!list.length) return 'There are no messages there.';
    const ai = list.filter(m => !m.isUser), again = ai.length >= 5 ? phrases(ai.map(m => m.text)) : [];
    return [`Counted over messages ${list[0].index} to ${list.at(-1).index}, hidden ones left out.`, ...side('Messages of the AI', ai), ...side('Messages of the user', list.filter(m => m.isUser)),
        ai.length < 5 ? '(Too few replies to look for phrases that come again.)' : again.length ? `Phrases that stand in several replies of the AI:\n${again.map(x => `- "${x.p}": in ${x.k} replies`).join('\n')}` : 'No phrase of four words or more stands in several replies.'].join('\n');
}
module.exports = { text, phrases };
