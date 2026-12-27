// The name of a card as a file name, and a tidier one for names full of signs (page/rename.js, Batch 42). SillyTavern makes the
// card's file and its chat folder from the name (npm sanitize-filename) and stops halfway when Windows refuses it.

// A chat's file name is the card's name and about 36 more characters. Windows takes 255 characters, SillyTavern cuts at 255 bytes: a
// Japanese or Chinese letter has three.
export const TOO_LONG = 200, TOO_MANY_BYTES = 219;
const bytesOf = s => new TextEncoder().encode(s).length;
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

export function fileName(name) {
    let s = String(name ?? '').replace(/[/?<>\\:*|"]/g, '').replace(/[\x00-\x1f\x80-\x9f]/g, '').replace(/^\.+$/, '').replace(RESERVED, '').replace(/[. ]+$/, '');
    const bytes = new TextEncoder().encode(s);
    if (bytes.length > 255) { let n = 255; while (n > 0 && (bytes[n] & 0xc0) === 0x80) n--; s = new TextDecoder().decode(bytes.slice(0, n)); }
    return s;
}

// '' (fine), 'empty' (nothing is left of it), 'long'
export function problem(name) {
    const s = fileName(name);
    return !s.trim() ? 'empty' : String(name).trim().length > TOO_LONG || bytesOf(String(name).trim()) > TOO_MANY_BYTES ? 'long' : '';
}

const letters = s => (s.match(/[\p{L}\p{N}]/gu) || []).length;
// Letters that only look like ornaments: 𝓛𝓾𝓷𝓪, Ｌｕｎａ, Ⓛⓤⓝⓐ
const plain = s => s.replace(/[\u{1d400}-\u{1d7ff}\uff01-\uff5e\u2460-\u24ff\u{1f110}-\u{1f189}\u2100-\u214f]/gu, c => c.normalize('NFKC'));

// A tidier name, or the same one when there is nothing to tidy.
export function tidy(name) {
    const was = String(name ?? '').trim();
    let s = plain(was).normalize('NFC')
        .replace(/[\u0300-\u036f]{2,}/g, '')                                  // letters with a heap of marks on them
        .replace(/[\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\u20e3]/gu, m => (/[\d#*]/.test(m) ? m : ' '))
        .replace(/[\p{So}\p{Sk}\p{Sm}\p{Co}\p{Cn}\p{Cc}彡]/gu, c => ('|~+\n'.includes(c) ? c : ' '));
    const keep = next => { if (letters(next) >= 2) s = next; };
    keep(s.replace(/\[[^\]]*\]|\{[^}]*\}|【[^】]*】|\([^)]*\)|（[^）]*）|「[^」]*」|『[^』]*』/g, ' '));
    keep(s.split(/\s*(?:\||\/\/|•|·|⋆|~|_{2,}|-{2,}|—|\*+|"|\n)\s*/).find(p => letters(p) >= 2) ?? s);
    s = s.replace(/[/?<>\\:*|"_]+/g, ' ').replace(/\s+/g, ' ');
    if (s.trim().length > 40) keep(s.split(/ [-–] |[,;:!?.] /)[0]);
    s = s.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}\p{M}.!)'’]+$/u, '').replace(/[. ]+$/, '').trim();
    if (s.endsWith(')') && !s.includes('(')) s = s.slice(0, -1).trim();
    if (s.length > 60) { const cut = s.slice(0, 61); s = (cut.lastIndexOf(' ') > 20 ? cut.slice(0, cut.lastIndexOf(' ')) : cut.replace(/[\ud800-\udbff]$/, '').slice(0, 60)).trim(); }
    return letters(s) && !problem(s) ? s : problem(was) ? '' : was;
}

// The second card a rename that failed halfway leaves: it wasn't there before, has the new name, and the old card's date or (a card without
// one: SillyTavern shows its file's) one after `since`.
export function leftover(before, list, avatar, name, since) {
    const had = new Set(before), old = list.find(c => c.avatar === avatar), wanted = fileName(name);
    return list.find(c => c.avatar !== avatar && !had.has(c.avatar) && (c.data?.name || c.name) === wanted && (c.create_date === old?.create_date || Date.parse(c.create_date) >= since - 2000)) || null;
}

// Do both cards use the same chat folder? ("Foo .png" and "Foo.png" do: SillyTavern leaves out dots and spaces at the end.)
export const sameFolder = (a, b) => fileName(a.replace('.png', '')).toLowerCase() === fileName(b.replace('.png', '')).toLowerCase();
