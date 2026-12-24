// The list of characters and chats in SillyTavern+: its rules, without a page. Used by
// page/people.js (put into the page by pagekit.js, after shared/chatscreen.js) and by the unit tests.
import { chatTitle, dayLabel } from './chatscreen.js';

export const HEIGHTS = { person: 58, chat: 32, more: 32, new: 32, gone: 32, back: 32 };
const FIRST = 5; // chats of the open character shown at first

const isFav = v => v === true || v === 'true';
export const personKey = (kind, id) => `${kind}:${id}`;

// SillyTavern's characters and groups as one list: with a pinned chat, by last use, never used.
// touched: key → when it was used since SillyTavern read its lists.
export function peopleOf(characters, groups, { touched = new Map(), pins = {}, tagMap = {} } = {}) {
    const pinned = new Set(Object.values(pins || {}).map(p => (p?.group ? personKey('group', p.group) : personKey('char', p?.avatar))));
    const make = (kind, id, x, more) => {
        const key = personKey(kind, id);
        return { key, kind, id: String(id), name: String(x.name || ''), fav: isFav(x.fav), ts: Math.max(Number(x.date_last_chat) || 0, touched.get(key) || 0), added: Number(x.date_added) || 0, pinned: pinned.has(key), tags: tagMap?.[id] || [], ...more };
    };
    const out = [];
    for (const c of characters || []) if (c?.avatar) out.push(make('char', c.avatar, c, { avatar: c.avatar, chat: String(c.chat || ''), by: String(c.data?.creator || '') }));
    for (const g of groups || []) if (g?.id != null) out.push(make('group', g.id, g, { avatar: String(g.avatar_url || ''), chat: String(g.chat_id || ''), by: '', members: Array.isArray(g.members) ? g.members : [] }));
    return out.sort((a, b) => (b.pinned - a.pinned) || (b.ts - a.ts) || (b.added - a.added) || a.name.localeCompare(b.name));
}

const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// only: '', 'fav', 'groups' or a tag's id. folders: SillyTavern shows tags as folders, and who
// is in a closed one stays out of sight until it is chosen. open: key of the open one, which is always there.
export function findPeople(list, { query = '', only = '', tags = [], folders = false, open = '' } = {}) {
    const closed = new Set(folders ? tags.filter(t => t?.folder_type === 'CLOSED' && t.id !== only).map(t => t.id) : []);
    const openedClosed = folders && tags.some(t => t?.id === only && t.folder_type === 'CLOSED');
    const names = new Map(tags.map(t => [t?.id, plain(t?.name)]));
    const words = plain(query).split(/\s+/).filter(Boolean).map(w => [w, new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u')]);
    const hits = [];
    for (const p of list || []) {
        if (only === 'fav' ? !p.fav : only === 'groups' ? p.kind !== 'group' : only && !p.tags.includes(only)) continue;
        if (!openedClosed && closed.size && p.key !== open && p.tags.some(t => closed.has(t))) continue;
        if (!words.length) { hits.push([0, p]); continue; }
        const name = plain(p.name), rest = [plain(p.by), plain(p.chat), ...p.tags.map(t => names.get(t) || '')].join('\n');
        let score = 0, all = true;
        for (const [w, start] of words) {
            const s = name.startsWith(w) ? 4 : start.test(name) ? 3 : name.includes(w) ? 2 : rest.includes(w) ? 1 : 0;
            if (!s) { all = false; break; }
            score += s;
        }
        if (all) hits.push([score, p]);
    }
    // (sort keeps the order of equals: by last use)
    return (words.length ? hits.sort((a, b) => b[0] - a[0]) : hits).map(h => h[1]);
}

// What the filter offers: folders, then the tags most characters have.
export function tagChoices(list, { tags = [], folders = false, max = 12 } = {}) {
    const count = new Map();
    for (const p of list || []) for (const t of p.tags) count.set(t, (count.get(t) || 0) + 1);
    const all = tags.filter(t => count.get(t?.id)).map(t => ({ id: t.id, name: String(t.name || ''), count: count.get(t.id), folder: !!folders && !!t.folder_type && t.folder_type !== 'NONE' }));
    const by = (a, b) => b.count - a.count || a.name.localeCompare(b.name);
    return [...all.filter(t => t.folder).sort((a, b) => a.name.localeCompare(b.name)), ...all.filter(t => !t.folder).sort(by).slice(0, max)];
}

// The rows of the list, each with its place. open: key of the open character, now: file of the open chat.
// gone: chats deleted lately, which can be put back; they stand there with showGone.
export function rowsOf(people, { open = '', chats = [], now = '', all = false, folded = false, gone = [], showGone = false } = {}) {
    const rows = [];
    let top = 0;
    const add = (kind, more) => { rows.push({ kind, top, height: HEIGHTS[kind], ...more }); top += HEIGHTS[kind]; };
    for (const p of people || []) {
        add('person', { key: p.key, person: p });
        if (p.key !== open || folded) continue;
        let some = chats;
        if (!all && chats.length > FIRST + 1) {
            some = chats.slice(0, FIRST);
            const cur = chats.find(c => c.file === now);
            if (cur && !some.includes(cur)) some = [...some.slice(0, -1), cur];
        }
        for (const c of some) add('chat', { key: `chat:${c.file}`, chat: c });
        if (some.length < chats.length) add('more', { key: 'more', count: chats.length - some.length });
        add('new', { key: 'new' });
        if (gone.length) add('gone', { key: 'gone', count: gone.length, on: showGone });
        if (showGone) for (const g of gone) add('back', { key: `back:${g.id}`, item: g });
    }
    return rows;
}

// Which rows to draw: those in view and a few around them.
export function windowOf(rows, scroll, height, around = 6) {
    if (!rows.length) return { from: 0, to: 0 };
    const at = y => { // the last row that starts at or above y
        let lo = 0, hi = rows.length - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (rows[mid].top <= y) lo = mid; else hi = mid - 1; }
        return lo;
    };
    const s = Math.max(0, scroll);
    return { from: Math.max(0, at(s) - around), to: Math.min(rows.length, at(s + Math.max(0, height)) + 1 + around) };
}

const goodLocale = loc => { try { Intl.getCanonicalLocales(loc); return loc; } catch { return 'en-US'; } };

export function agoLabel(ts, now = new Date(), locale) {
    if (!ts) return '';
    const loc = goodLocale(locale), d = new Date(ts), min = (+now - ts) / 60000;
    if (min < 1) return new Intl.RelativeTimeFormat(loc, { numeric: 'auto' }).format(0, 'second');
    const unit = (n, u) => new Intl.NumberFormat(loc, { style: 'unit', unit: u, unitDisplay: 'short' }).format(Math.floor(n));
    if (min < 60) return unit(min, 'minute');
    const noon = x => +new Date(x.getFullYear(), x.getMonth(), x.getDate(), 12), days = Math.round((noon(now) - noon(d)) / 864e5);
    if (days < 1) return unit(min / 60, 'hour');
    if (days === 1) return dayLabel(d, now, loc);
    if (days < 7) return d.toLocaleDateString(loc, { weekday: 'short' });
    return d.toLocaleDateString(loc, d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' });
}

const nameDate = s => {
    const m = /(\d{4})-(\d{1,2})-(\d{1,2})\s*@\s*(\d{1,2})h\s*(\d{1,2})m/.exec(s);
    return m ? +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : 0;
};

// What the chats are called in the list, in the same order. The files keep their names.
export function chatLabels(list, charName, now = new Date(), locale) {
    const loc = goodLocale(locale);
    const made = (list || []).map(c => {
        const own = chatTitle(c.file, charName);
        if (own) return { own };
        const ts = c.ts || nameDate(c.file);
        if (!ts) return { own: String(c.file || '') };
        return { ts, day: dayLabel(new Date(ts), now, loc), count: c.count > 0 ? `${c.count} ${c.count === 1 ? 'message' : 'messages'}` : '' };
    });
    const text = (m, time) => [time ? `${m.day} ${new Date(m.ts).toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ')}` : m.day, m.count].filter(Boolean).join(', ');
    const seen = new Map();
    for (const m of made) if (!m.own) seen.set(text(m), (seen.get(text(m)) || 0) + 1);
    return made.map(m => m.own || text(m, seen.get(text(m)) > 1));
}

// The start of the last message as one plain line.
export function lastWords(mes, { user = '', char = '' } = {}) {
    return String(mes || '').slice(0, 20000)
        .replace(/<think(ing)?>[\s\S]*?(<\/think(ing)?>|$)/gi, '')
        .replace(/```[\s\S]*?(```|$)/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/<\/?[a-z!][^>]*>/gi, '')
        .replace(/\{\{user\}\}/gi, () => user).replace(/\{\{char\}\}/gi, () => char)
        .replace(/[*~`]+|(^|\s)_+(?=\S)|(?<=\S)_+(?=\s|$)|^\s*[#>]+\s*/gm, '$1')
        .replace(/\s+/g, ' ').trim().slice(0, 160);
}
