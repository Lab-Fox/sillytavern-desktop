// The chat screen's own rules, without a page: used by page/chatscreen.js and
// page/layout.js (put into the page by pagekit.js) and by the unit tests.

export const WRITE_FOR_ME = 'Write for me';

// The + menu. The entries are SillyTavern's own, by id; the rare ones, and what isn't
// named here (tools, what an extension added), are folded away under "More".
const GROUPS = [
    ['Write', ['option_regenerate', 'option_continue', 'option_impersonate']],
    ['Add', ['attachFile', 'option_toggle_AN']],
    ['Chat', ['option_start_new_chat', 'option_select_chat', 'option_back_to_main']],
    ['More', ['option_new_bookmark', 'option_convert_to_group', 'option_delete_mes', 'option_close_chat']],
];

// header: the chats stand in the header (page/chatbar.js), so here they are among the rare ones.
export function groupOptions(rows, { header = false } = {}) {
    const byId = new Map(), rest = [];
    const known = new Set(GROUPS.flatMap(g => g[1]));
    for (const r of rows || []) {
        if (known.has(r.id)) { if (!byId.has(r.id)) byId.set(r.id, r); } else rest.push(r);
    }
    const out = GROUPS.map(([name, ids]) => ({ name, rows: ids.map(id => byId.get(id)).filter(Boolean) }));
    for (const g of out) g.rows = g.rows.map(r => (r.id === 'option_impersonate' ? { ...r, label: WRITE_FOR_ME } : r));
    const more = out.at(-1), chat = out.find(g => g.name === 'Chat');
    if (header) more.rows.unshift(...chat.rows.splice(0));
    more.fold = true;
    more.rows.push(...rest);
    return out.filter(g => g.rows.length);
}

// What stands in the chat until the answer comes. Work in the background (quiet, dry runs)
// says nothing; a swipe is written in its own message.
export function writingText(type, name, dry = false) {
    if (dry || type === 'quiet' || type === 'swipe') return '';
    if (type === 'impersonate') return 'Writing for you…';
    return name ? `${name} is writing…` : 'Writing…';
}

// A selector for one kind of message button: the same on every message.
export function signatureOf({ className = '', actionId = '' } = {}) {
    if (actionId) return `[data-action-id="${String(actionId).replace(/["\\]/g, '\\$&')}"]`;
    const own = String(className).split(/\s+/).find(c => c && c !== 'mes_button' && c !== 'interactable' && !/^(fa-|fa$|stdesk-|displayNone$)/.test(c));
    return own ? '.' + own.replace(/[^\w-]/g, '\\$&') : '';
}

export const dayKey = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

export function dayLabel(date, now = new Date(), locale) {
    if (!(date instanceof Date) || Number.isNaN(+date)) return '';
    let loc = locale;
    try { Intl.getCanonicalLocales(loc); } catch { loc = 'en-US'; }
    // (noon to noon: a day of 23 or 25 hours doesn't count twice)
    const noon = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
    const days = Math.round((noon(now) - noon(date)) / 864e5);
    if (days === 0 || days === 1) {
        const t = new Intl.RelativeTimeFormat(loc, { numeric: 'auto' }).format(-days, 'day');
        return t.charAt(0).toLocaleUpperCase(loc) + t.slice(1);
    }
    if (days > 1 && days < 7) return date.toLocaleDateString(loc, { weekday: 'long' });
    return date.toLocaleDateString(loc, { day: 'numeric', month: 'long', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}

// One entry for each message: the day's name where a new day starts, else ''.
export function dayMarks(dates, now = new Date(), locale) {
    let last = 0;
    return (dates || []).map(d => {
        if (!d || Number.isNaN(+d)) return '';
        const k = dayKey(d);
        if (k === last) return '';
        last = k;
        return dayLabel(d, now, locale);
    });
}

export function contextLevel(pct) {
    return pct >= 95 ? 'high' : pct >= 85 ? 'warn' : '';
}

// SillyTavern names chats "Ilse - 2026-5-12 @21h 32m 29s 224ms". That is no name.
export function chatTitle(chatId, charName) {
    let t = String(chatId || '').trim();
    const pre = `${charName || ''} - `;
    if (charName && t.startsWith(pre)) t = t.slice(pre.length);
    return t.replace(/^\d{4}-\d{1,2}-\d{1,2}\s*@\s*\d{1,2}h\s*\d{1,2}m\s*\d{1,2}s(\s*\d{1,3}ms)?(\s+-\s+|$)/, '').trim();
}

// Where a deleted message goes back to: behind the one that stood before it, or before the
// one that followed. The chat may have been read anew since (other objects, the same words).
// -1: neither is there any more.
export function undoPlace(chat, before, after) {
    const same = (a, b) => a === b || (a?.mes === b?.mes && a?.name === b?.name && String(a?.send_date) === String(b?.send_date));
    if (!before) return 0;
    const i = chat.findLastIndex(m => same(m, before));
    if (i >= 0) return i + 1;
    return after ? chat.findIndex(m => same(m, after)) : -1;
}
