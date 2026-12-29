// The chat screen's own rules, without a page: used by page/chatscreen.js and
// page/layout.js (put into the page by pagekit.js) and by the unit tests.

import { Tx } from './say.js';
export const WRITE_FOR_ME = Tx('Write for me');

// The + menu. The entries are SillyTavern's own, by id; the rare ones, and what isn't
// named here (tools, what an extension added), are folded away under "More".
const GROUPS = [
    [Tx('Write'), ['option_regenerate', 'option_continue', 'option_impersonate']],
    [Tx('Add'), ['attachFile', 'option_toggle_AN']],
    [Tx('Chat'), ['option_start_new_chat', 'option_select_chat', 'option_back_to_main']],
    [Tx('More'), ['option_new_bookmark', 'option_convert_to_group', 'option_delete_mes', 'option_close_chat']],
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
    const more = out.at(-1), chat = out.find(g => g.name === Tx('Chat'));
    if (header) more.rows.unshift(...chat.rows.splice(0));
    more.fold = true;
    more.rows.push(...rest);
    return out.filter(g => g.rows.length);
}

// What stands in the chat until the answer comes. Work in the background (quiet, dry runs)
// says nothing; a swipe is written in its own message.
export function writingText(type, name, dry = false) {
    if (dry || type === 'quiet' || type === 'swipe') return '';
    if (type === 'impersonate') return Tx('Writing for you…');
    return name ? Tx('{name} is writing…', { name }) : Tx('Writing…');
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

// ---- The picture beside the chat (page/picture.js) ----
// The full picture behind a small one of SillyTavern: { url, kind, file }. What is no thumbnail is shown as it is.
export function fullPicture(src) {
    const s = String(src || '');
    if (!s || /^(data|blob):/i.test(s)) return { url: s, kind: '', file: '' };
    let u; try { u = new URL(s, 'http://x/'); } catch { return { url: s, kind: '', file: '' }; }
    const file = u.searchParams.get('file') || '', kind = u.searchParams.get('type') || '', at = { avatar: '/characters/', persona: '/User Avatars/', bg: '/backgrounds/' }[kind], t = u.searchParams.get('t');
    if (u.pathname !== '/thumbnail' || !file || !at) return { url: s, kind: '', file: '' };
    return { url: encodeURI(at) + encodeURIComponent(file) + (t ? `?t=${encodeURIComponent(t)}` : ''), kind, file };
}
// room: the chat's place { w, h }; text: how wide the text is; ratio: width by height; kept: { size, x, y } as it was left.
// Beside the text where there is room for it, else over the chat's upper left. x and y are parts of the free room (0 to 1),
// size is the longer side, so another window or another picture finds its place too.
export function placePicture({ room, text, ratio, kept = null, gap = 16, least = 140 }) {
    const r = Number.isFinite(ratio) && ratio > 0 ? Math.min(5, Math.max(0.2, ratio)) : 2 / 3, most = { w: Math.max(60, room.w - 2 * gap), h: Math.max(60, room.h - 2 * gap) };
    const fit = (w, h) => { const by = Math.min(1, most.w / w, most.h / h); return { w: Math.round(w * by), h: Math.round(h * by) }; };
    const side = (room.w - text) / 2 - 2 * gap, beside = side >= 200;
    let s;
    if (kept?.size > 0) { const long = Math.max(least, kept.size); s = r >= 1 ? fit(long, long / r) : fit(long * r, long); }
    else { const w = beside ? Math.min(side, 480) : Math.min(280, most.w * 0.42); s = fit(w, w / r); }
    const free = { w: Math.max(0, most.w - s.w), h: Math.max(0, most.h - s.h) }, part = v => Math.min(1, Math.max(0, v));
    if (Number.isFinite(kept?.x) && Number.isFinite(kept?.y)) return { ...s, x: Math.round(gap + free.w * part(kept.x)), y: Math.round(gap + free.h * part(kept.y)), beside };
    return { ...s, x: Math.round(beside ? gap + (side - s.w) / 2 : gap), y: Math.round(beside ? gap + free.h : gap), beside };
}
// Where it was left, for the next time
export function keptPlace({ room, box, gap = 16 }) {
    const part = (v, all) => (all > 0 ? Math.round(Math.min(1, Math.max(0, v / all)) * 1000) / 1000 : 0);
    return { size: Math.round(Math.max(box.w, box.h)), x: part(box.x - gap, room.w - 2 * gap - box.w), y: part(box.y - gap, room.h - 2 * gap - box.h) };
}
// Zoom at a point: the spot under the mouse stays under it. view: { s, x, y }, p: from the middle of the frame, box: { w, h }
export function zoomAt(view, by, p, box, most = 8) {
    const s = Math.min(most, Math.max(1, view.s * by)), k = s / view.s, edge = (v, all) => Math.min(all * (s - 1) / 2, Math.max(-all * (s - 1) / 2, v)) || 0;
    return { s, x: edge(p.x - (p.x - view.x) * k, box.w), y: edge(p.y - (p.y - view.y) * k, box.h) };
}

// ---- The background behind the chat (page/backdrop.js) ----
export const MOST_CLEAR = 85;       // (less would leave the text on the bare picture)
// How solid a colour is, 0 to 1
export function solidOf(colour) {
    const s = String(colour || '').trim().toLowerCase(), hex = /^#([0-9a-f]{3,8})$/.exec(s), last = /^(?:rgb|hsl)a?\((?:[^,)]+,){3}\s*([\d.]+)(%?)\s*\)$/.exec(s) || /\/\s*([\d.]+)(%?)\s*\)$/.exec(s);
    if (!s || s === 'transparent') return 0;
    if (hex) return hex[1].length === 4 ? parseInt(hex[1][3], 16) / 15 : hex[1].length === 8 ? parseInt(hex[1].slice(6), 16) / 255 : 1;
    return last ? Math.min(1, Math.max(0, Number(last[1]) / (last[2] ? 100 : 1))) : 1;
}
// SillyTavern's "no background" is a transparent picture.
export const isPicture = url => !!url && url !== 'none' && !/__transparent\.png/.test(url) && !/^url\((["']?)\1\)$/.test(url);
// What to do: null leaves the chat as the theme made it. sides: the picture shows left and right of the text;
// solid: how solid the chat's colour is behind the text (null: as the theme says).
// choice: { sides: 'on' | 'off' | '', clear: 0 to 85 or null }
export function backdropOf({ picture, sprite = false, solid = 1, choice = {} }) {
    if (!picture && !sprite) return null;
    const clear = picture && Number.isFinite(choice.clear) ? Math.min(MOST_CLEAR, Math.max(0, choice.clear)) : null;
    // (by itself only where the theme would hide the picture)
    const sides = choice.sides ? choice.sides === 'on' : solid >= 0.9;
    return !sides && clear === null ? null : { sides, solid: clear === null ? null : Math.round(100 - clear) / 100 };
}

// A "<" that begins no tag, as in ">_<", "<3" or "a < b", written so that SillyTavern doesn't take it for one (page/shown.js).
// What stands in <style> and <script> stays.
export function loneAngles(text) {
    const s = String(text ?? '');
    return s.includes('<') ? s.replace(/<(style|script)\b[\s\S]*?<\/\1\s*>|<(?![a-z/!?])/gi, m => (m === '<' ? '&lt;' : m)) : s;
}
