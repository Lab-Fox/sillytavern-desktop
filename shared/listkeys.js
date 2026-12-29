// The keys Windows users know, the same in each of our lists: prompts and regexes (page/prompteditor.js, page/promptregex.js),
// presets (page/presets.js), chats (page/people.js), lorebooks (page/lore.js). What a key means, where it goes, its words in the menus and on the page of
// Ctrl+/ (page/plus.js). Copy, cut and paste come as events of the clipboard (shared/promptclip.js).
// Without a page, so the unit tests can ask it. Put into SillyTavern's page by pagekit.js as window.__stDesktopListKeys.

import { Tx } from './say.js';
export const KEYS = [
    { id: 'rename', keys: 'F2', says: Tx('Rename') },
    { id: 'delete', keys: 'Delete', short: Tx('Del'), says: Tx('Delete, with Undo') },
    { id: 'copy', keys: 'Ctrl + C / X / V', short: 'Ctrl+C', says: Tx('Copy, cut and paste prompts or lorebook entries, also into another preset or lorebook') },
    { id: 'duplicate', keys: 'Ctrl + D', short: 'Ctrl+D', says: Tx('Duplicate (prompts, regexes, presets, lorebook entries)') },
    { id: 'all', keys: 'Ctrl + A', short: 'Ctrl+A', says: Tx('Choose all (prompts, presets, lorebook entries)') },
    { id: 'toggle', keys: 'Space', says: Tx('Switch on or off (prompts, regexes, lorebook entries)') },
    { id: 'open', keys: 'Enter', says: Tx('Go into the text of a prompt or an entry, Esc comes back') },
    { id: 'jump', keys: Tx('Home / End / letters'), says: Tx('Go to the first, the last, or a name') },
    { id: 'range', keys: Tx('Shift + arrows, Home, End'), says: Tx('Choose several prompts or lorebook entries') },
    { id: 'menu', keys: 'Shift + F10', says: Tx('The right-click menu (prompts, presets)') },
    { id: 'drag', keys: 'Ctrl + Drag', says: Tx('Drag a copy of a prompt') },
];
// In grey behind a line of a menu
export const keyHint = id => { const k = KEYS.find(x => x.id === id); return k ? k.short || k.keys : ''; };

const PLAIN = { F2: 'rename', Delete: 'delete', ' ': 'toggle', Enter: 'open', Home: 'first', End: 'last', PageUp: 'pageup', PageDown: 'pagedown', ArrowUp: 'up', ArrowDown: 'down' };
const ONCE = new Set(['rename', 'delete', 'toggle', 'open', 'duplicate', 'all']), MOVES = new Set(['first', 'last', 'pageup', 'pagedown', 'up', 'down']);
// (with a Cyrillic or Greek keyboard Ctrl+D says "в": the code follows the Latin letters then)
export const latin = e => { const k = String(e.key ?? ''), c = Number(e.keyCode) || 0; return (/^[^\x00-\x7f]$/u.test(k) && c >= 65 && c <= 90 ? String.fromCharCode(c) : k).toLowerCase(); };
// What it means in a list, '' when it is nothing of ours; 'held': one of ours that must not come again while the key is down.
export function listKey(e) {
    if (e.altKey || e.metaKey || e.isComposing) return '';
    let what = '';
    if (e.ctrlKey) { if (!e.shiftKey) what = { a: 'all', d: 'duplicate' }[latin(e)] || ''; } else if (Object.hasOwn(PLAIN, e.key)) { what = PLAIN[e.key]; if (e.shiftKey && !MOVES.has(what)) what = ''; } else if ([...String(e.key)].length === 1 && /[\p{L}\p{N}]/u.test(e.key)) what = 'letter';
    return e.repeat && ONCE.has(what) ? 'held' : what;
}
// The browser says "mouse" for the menu it opens because of a key: the key pressed before tells it. (any other key or a click: no)
export const menuKey = e => e.key === 'ContextMenu' || (e.key === 'F10' && !!e.shiftKey && !e.ctrlKey && !e.altKey);
export const moves = what => MOVES.has(what);

// The new place in a list of n. page: how many are in sight
export function jump(what, i, n, page = 10) {
    const by = { up: -1, down: 1, pageup: -Math.max(1, page), pagedown: Math.max(1, page) }[what];
    if (!n) return -1;
    return what === 'first' ? 0 : what === 'last' ? n - 1 : by ? Math.max(0, Math.min(n - 1, i + by)) : i;
}

// Typing a name goes to it, as in Explorer. (emojis and signs before a name, accents and capitals don't count)
const plain = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function makeTyper(pause = 900) {
    let word = '', last = -Infinity;
    return {
        busy: now => !!word && now - last <= pause,
        type(c, names, at, now) {
            word = now - last > pause ? plain(c) : word + plain(c); last = now;
            const one = [...word].every(x => x === word[0]) ? word[0] : word, all = names.map(x => plain(x).replace(/^[^\p{L}\p{N}]+/u, '')), n = all.length, from = one.length === 1 ? at + 1 : at;
            const look = yes => { for (let i = 0; i < n; i++) { const k = (Math.max(0, from) + i) % n; if (yes(all[k])) return k; } return -1; }, found = look(x => x.startsWith(one));
            return found >= 0 ? found : look(x => x.split(/[^\p{L}\p{N}]+/u).some((w, i) => i && w.startsWith(one)));
        },
    };
}
