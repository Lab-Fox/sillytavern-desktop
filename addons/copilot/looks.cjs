// Co-pilot: looks for SillyTavern (Batch 67). A look is SillyTavern's own theme colors and sizes, and CSS. It is tried on the open
// page first (a style element, nothing saved: gone with a reload), and "Keep" sets it through SillyTavern's own controls and saves
// it as a theme of its own. The CSS stands between two lines in Custom CSS, so what the user wrote there stays.
// The page's side is look, lookTry and lookSet in the app's stpage.js; the app checks the CSS (api.css.check: nothing from outside).
'use strict';
const fs = require('fs');
const path = require('path');
const { fail, same, handleOf, written, CHANGED } = require('./apply-util.cjs');

const OPS = new Set(['change_look']);
const MAX_CSS = 30000;
// The names the model uses → SillyTavern's own
const COLORS = { text: 'main_text_color', italics: 'italics_text_color', underline: 'underline_text_color', quote: 'quote_text_color', panel: 'blur_tint_color', chat: 'chat_tint_color', user_message: 'user_mes_blur_tint_color', ai_message: 'bot_mes_blur_tint_color', shadow: 'shadow_color', border: 'border_color' };
const SIZES = { blur: ['blur_strength', 0, 30], shadow_width: ['shadow_width', 0, 5], font_scale: ['font_scale', 0.5, 1.5], chat_width: ['chat_width', 25, 100] };
const KEYS = [...Object.keys(COLORS), ...Object.keys(SIZES)];
const themeKey = k => COLORS[k] || SIZES[k][0];
const START = '/* Look by Co-pilot */', END = '/* End of the look */';
const OWN = /\/\* Look by Co-pilot \*\/[\s\S]*?\/\* End of the look \*\/\n?/;
// SillyTavern paints fields and headings in half-black, made for dark themes: on a light panel they are gray boxes. With a light look
// these shades go along, in front of the model's CSS (which never sees them).
const LIGHT = '/* Shades for a light look */\n:root { --black30a: rgba(0, 0, 0, 0.05); --black50a: rgba(0, 0, 0, 0.1); --black70a: rgba(0, 0, 0, 0.13); --black90a: rgba(0, 0, 0, 0.3); --grey30a: rgba(50, 50, 50, 0.05); --white30a: rgba(255, 255, 255, 0.5); }\n';
const bare = css => String(css || '').replace(LIGHT, '').trim();
const ownCss = css => { const m = OWN.exec(String(css || '')); return m ? bare(m[0].slice(START.length, m[0].lastIndexOf(END))) : ''; };
const withCss = (all, css) => { const rest = String(all || '').replace(OWN, '').trimEnd(); return css ? `${rest ? `${rest}\n\n` : ''}${START}\n${css}\n${END}\n` : rest; };

// #rgb, #rrggbb(aa), rgb() and rgba() → [r, g, b, a], or null
function colorOf(v) {
    const s = String(v ?? '').trim();
    let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
    if (m) { const h = m[1].length < 5 ? [...m[1]].map(c => c + c).join('') : m[1], n = i => parseInt(h.slice(i, i + 2), 16); return [n(0), n(2), n(4), h.length === 8 ? Math.round(n(6) / 2.55) / 100 : 1]; }
    m = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d*\.?\d+)(%?))?\s*\)$/i.exec(s);
    if (!m) return null;
    const c = [m[1], m[2], m[3]].map(Number), a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
    return c.some(x => x > 255) || a > 1 ? null : [...c.map(Math.round), a];
}
const rgba = ([r, g, b, a]) => `rgba(${r}, ${g}, ${b}, ${a})`;
const lum = c => { const [r, g, b] = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a.slice(0, 3)), lum(b.slice(0, 3))].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const over = (top, under) => under.map((u, i) => top[i] * top[3] + u * (1 - top[3]));

// What a look says → { values, problem }, with SillyTavern's own names and colors as it writes them
function read(given) {
    const values = {};
    for (const [k0, v] of Object.entries(given || {})) {
        const k = KEYS.find(x => x === k0 || themeKey(x) === k0);
        if (!k) return { problem: `a look has no "${k0.slice(0, 40)}": it takes ${KEYS.join(', ')}, and css` };
        if (COLORS[k]) { const c = colorOf(v); if (!c) return { problem: `"${k}" must be a color like #1f2430 or rgba(31, 36, 48, 0.9)` }; values[COLORS[k]] = rgba(c); continue; }
        const [name, min, max] = SIZES[k], n = Number(v);
        if (!Number.isFinite(n) || n < min || n > max) return { problem: `"${k}" must be a number from ${min} to ${max}` };
        values[name] = n;
    }
    return { values };
}
// Can one read with these colors? all: every value, the ones that stay too. Behind a pane that lets much through is a picture nobody knows here.
function unreadable(all) {
    const c = k => colorOf(all[COLORS[k]]), panel = c('panel');
    if (!panel || panel[3] < 0.5) return null;
    const dark = c('text') && lum(c('text')) > 0.35, back = over(panel, dark ? [24, 24, 24] : [240, 240, 240]), chat = c('chat') ? over(c('chat'), back) : back;
    const places = [['panel', back], ['ai_message', c('ai_message') ? over(c('ai_message'), chat) : chat], ['user_message', c('user_message') ? over(c('user_message'), chat) : chat]];
    for (const [where, behind] of places) for (const [k, want] of [['text', 4.5], ['italics', 3], ['quote', 3]]) {
        const front = c(k); if (!front) continue;
        const x = contrast(over(front, behind), behind);
        if (x < want) return `"${k}" can hardly be read on "${where}" (contrast ${x.toFixed(1)}, it needs ${want}): make one of them lighter or darker`;
    }
    return null;
}

const isLight = all => { const c = colorOf(all[COLORS.panel]); return !!c && c[3] >= 0.5 && lum(over(c, [255, 255, 255])) > 0.45; };
const fullCss = shown => (shown.light ? LIGHT : '') + shown.css;
const look = api => api.sillytavern.page('look');
const pickOld = (st, values) => Object.fromEntries(Object.keys(values).map(k => [k, st.values[k]]));

// What the card shows, and what "Keep" will write. A look that is being tried is gone on from: "darker" means that one.
async function currentOf(api, p) {
    if (!api.css) return { problem: 'this app is too old for looks: tell the user that they need a newer SillyTavern Desktop' };
    const st = await look(api), from = st.trying?.values ? st.trying : null, r = read(p.values);
    if (r.problem) return { problem: r.problem };
    const values = { ...(from?.values || {}), ...r.values };
    let css = p.css === undefined ? (from ? bare(from.css) : ownCss(st.css)) : String(p.css).trim();
    if (p.css !== undefined && css) {
        if (css.length > MAX_CSS) return { problem: `its css is too long (${css.length} characters, at most ${MAX_CSS})` };
        const got = await api.css.check(css.replaceAll(START, '').replaceAll(END, ''));
        if (got.errors.length) return { problem: `its css can't be used: ${got.errors.slice(0, 3).map(e => `line ${e.line}: ${e.message}`).join(' ')}` };
        css = got.css;
    }
    if (!Object.keys(values).length && css === ownCss(st.css)) return { problem: 'it changes nothing: give colors, sizes or css' };
    const bad = unreadable({ ...st.values, ...values });
    if (bad) return { problem: bad };
    return { values, css, light: isLight({ ...st.values, ...values }), before: pickOld(st, values), theme: st.theme };
}

// The same for a look that comes from a file (pack.cjs), checked already
async function shownFor(api, l) { const st = await look(api); return { values: l.values, css: l.css, light: isLight({ ...st.values, ...l.values }) }; }
// (its CSS as it is written, with the shades a light one needs)
const cssOf = l => fullCss({ css: l.css || '', light: isLight(l.values || {}) });
const tryLook = (api, p) => api.sillytavern.page('lookTry', { id: p.id, values: p.shown.values, css: fullCss(p.shown) });
const dropTry = api => api.sillytavern.page('lookTry', {});

const settingsOf = (api, rel) => JSON.parse(fs.readFileSync(path.join(api.sillytavern.folder(), rel), 'utf8')).power_user || {};
const saved = (pu, values, css) => Object.entries(values).every(([k, v]) => same(pu[k], v)) && String(pu.custom_css || '') === css;

async function applyLook(api, p) {
    if (!p.shown?.values) return fail('This look wasn\'t checked when it was made: ask the co-pilot again.');
    const h = await handleOf(api), rel = `data/${h}/settings.json`;
    if (!fs.existsSync(path.join(api.sillytavern.folder(), rel))) return fail('This SillyTavern\'s settings aren\'t in its data folder, so no copy could be kept: nothing was written.');
    const st = await look(api);
    if (!st.ready) return fail('SillyTavern is still starting. Try again in a moment.');
    const { values } = p.shown, css = fullCss(p.shown), all = withCss(st.css, css);
    if (css && !st.cssOn) return fail('Custom CSS is switched off in SillyTavern (User Settings). Switch it on, then keep the look.');
    const name = nameFor(p.name, st.themes), before = { values: pickOld(st, values), css: st.css, theme: st.theme }, target = { name };
    const journal = await api.changes.record({ folder: api.sillytavern.folder(), kind: 'look', target, before, after: { values, css: all, theme: name }, files: [rel] });
    const change = { journal, op: p.op, target, file: rel };
    let res = null;
    const r = await written(api, journal, change, async () => {
        res = await api.sillytavern.page('lookSet', { values, css: all, saveAs: name });
        if (res?.refused) throw new Error(res.refused);
    }, () => (saved(settingsOf(api, rel), values, all) ? null : 'SillyTavern didn\'t save the look. Undo puts the old one back.'));
    return !r.ok && res?.refused ? fail(r.error) : r;
}
// A theme's name is a file's name; one that is taken gets a number.
function nameFor(wish, themes = []) {
    const base = String(wish || '').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 50) || 'Look by Co-pilot', taken = new Set(themes.map(t => t.toLowerCase()));
    for (let i = 1; ; i++) { const n = i === 1 ? base : `${base} ${i}`; if (!taken.has(n.toLowerCase())) return n; }
}

async function undoLook(api, change, e, { choice } = {}) {
    const st = await look(api);
    if (!st.ready) return fail('SillyTavern is still starting. Try again in a moment.');
    const { before, after } = e, now = { values: pickOld(st, after.values), css: st.css };
    if (choice !== 'mine' && !(same(now.values, after.values) && now.css === after.css)) return { conflict: { current: 'The look was changed after it was kept.', before: `The look before (${before.theme})`, after: `The co-pilot's look (${after.theme})` } };
    const res = await api.sillytavern.page('lookSet', { values: before.values, css: before.css, theme: before.theme });
    if (res?.refused) return fail(res.refused);
    return saved(settingsOf(api, change.file), before.values, before.css) ? { ok: true, how: 'item' } : fail('SillyTavern didn\'t save the look.');
}

// For the model: what is there now, with the names it uses
async function shownLook(api) {
    const st = await look(api), all = { ...st.values, ...(st.trying?.values || {}) }, css = st.trying ? bare(st.trying.css) : ownCss(st.css), other = String(st.css || '').replace(OWN, '').trim();
    return [`Theme: ${st.theme || '(none)'}${st.trying ? ' (a look of yours is being tried on top of it; the values below are with it)' : ''}`, ...KEYS.map(k => `${k}: ${all[themeKey(k)]}`), css ? `Your css:\n${css}` : 'Your css: none', ...(other ? [`(The user has ${other.length} characters of Custom CSS of their own: it stays, and you don't see it.)`] : [])].join('\n');
}

module.exports = { cssOf, shownFor, OPS, KEYS, COLORS, SIZES, currentOf, applyLook, undoLook, tryLook, dropTry, shownLook, read, unreadable, colorOf, ownCss, withCss, nameFor };
