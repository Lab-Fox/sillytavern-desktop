// The rules of translating marked words (Batch 39), without a page: used by page/translate.js (put into the page by
// pagekit.js) and by the unit tests. The work is done by the service chosen in SillyTavern's translation extension,
// through SillyTavern's own server (/api/translate/…), so no key and no address is ever seen here.

// SillyTavern's codes (its services know these), named by the browser
import { Tx } from './say.js';
export const CODES = 'af sq am ar hy az eu be bn bs bg ca ceb zh-CN zh-TW co hr cs da nl en eo et fi fr fy gl ka de el gu ht ha haw iw hi hmn hu is ig id ga it ja jw kn kk km ko ku ky lo la lv lt lb mk mg ms ml mt mi mr mn my ne no ny ps fa pl pt-PT pt-BR pa ro ru sm gd sr st sn sd si sk sl so es su sw sv tl tg ta te th tr uk ur uz vi cy xh yi yo zu'.split(' ');
const NEW = { iw: 'he', jw: 'jv', tl: 'fil' };      // (older codes the services still use)
export function langName(code, locale = Tx.locale || 'en') {
    try { return new Intl.DisplayNames([locale], { type: 'language' }).of(NEW[code] || code) || code; } catch { return code; }
}
// The code of ours for one of the browser ("id-ID", "zh-Hant-TW", "he"), '' when there is none
export function codeOf(tag) {
    const s = String(tag || ''), low = s.toLowerCase();
    if (!s) return '';
    if (/^zh\b/.test(low)) return /hant|tw|hk|mo/.test(low) ? 'zh-TW' : 'zh-CN';
    if (/^pt\b/.test(low)) return /pt-pt/.test(low) ? 'pt-PT' : 'pt-BR';
    const base = low.split('-')[0], old = Object.entries(NEW).find(([, v]) => v === base)?.[0] || (base === 'nb' || base === 'nn' ? 'no' : base);
    return CODES.includes(old) ? old : '';
}
// What to offer the first time. Reading: one's own language, that is the first one that isn't English; writing: English.
export function guess(kind, { tags = [], target = '', internal = '' } = {}) {
    if (kind === 'write') return codeOf(internal) || 'en';
    const own = [target, ...tags].map(codeOf).filter(Boolean);
    return own.find(c => c !== 'en') || own[0] || 'en';
}

// ---- What is kept: { read, write, recent: [], button } ----
export function cleanPrefs(raw) {
    const p = raw && typeof raw === 'object' ? raw : {}, ok = c => (CODES.includes(c) ? c : '');
    return { read: ok(p.read), write: ok(p.write), recent: (Array.isArray(p.recent) ? p.recent : []).filter(c => CODES.includes(c)).slice(0, 4), button: p.button !== false };
}
export function chose(prefs, kind, code) {
    return CODES.includes(code) ? { ...prefs, [kind]: code, recent: [code, ...prefs.recent.filter(c => c !== code)].slice(0, 4) } : prefs;
}

// ---- The text ----
export const MOST = 15000;      // letters at once: more is a chat, not marked words
// The text itself without the room around it (a double click takes the space behind the word along)
export function trimmed(text) {
    const s = String(text ?? ''), body = s.trim(), at = s.indexOf(body);
    return { before: body ? s.slice(0, at) : s, body, after: body ? s.slice(at + body.length) : '' };
}
// A word or two: then its sentence is translated, too
export function isShort(text) {
    const s = String(text || '').trim();
    if (!s || s.length > 40 || /[.!?。！？\n]/.test(s)) return false;
    return /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(s) && !/\s/.test(s) ? s.length <= 8 : s.split(/\s+/).length <= 3;
}
// The sentence that the letters from..to stand in; '' when it is no more than they are, or too long to help
export function sentenceAt(text, from, to, locale) {
    const s = String(text ?? '');
    if (!(from >= 0) || !(to > from) || to > s.length) return '';
    const start = s.lastIndexOf('\n', from - 1) + 1, stop = s.indexOf('\n', to), line = s.slice(start, stop < 0 ? s.length : stop);
    let a = 0, b = line.length;
    try { for (const g of new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(line)) { const end = g.index + g.segment.length; if (g.index <= from - start) a = g.index; if (end >= to - start) { b = end; break; } } } catch { /* the whole line */ }
    const out = line.slice(a, b).trim();
    return out.length > to - from + 3 && out.length <= 500 && out !== s.slice(from, to).trim() ? out : '';
}
// Pieces no longer than a service takes, cut where a text can be cut. joined, they are the text again.
export function pieces(text, most) {
    const out = [];
    let rest = String(text ?? '');
    while (rest.length > most) {
        const part = rest.slice(0, most), at = Math.max(part.lastIndexOf('\n') + 1, 0) || Math.max(...['. ', '! ', '? ', '。', '！', '？'].map(e => { const i = part.lastIndexOf(e); return i < 0 ? 0 : i + e.length; })) || part.lastIndexOf(' ') + 1 || most;
        out.push(rest.slice(0, at)); rest = rest.slice(at);
    }
    if (rest) out.push(rest);
    return out;
}

// ---- The service ----
const SERVICES = { google: ['Google', 5000], bing: ['Bing', 1000], lingva: ['Lingva', 5000], libre: ['LibreTranslate', 5000], deepl: ['DeepL', 20000], deeplx: ['DeepLX', 1500], oneringtranslator: ['OneRingTranslator', 5000], yandex: ['Yandex', 5000] };
export const serviceOf = settings => (Object.hasOwn(SERVICES, String(settings?.provider)) ? settings.provider : 'google');
export const serviceName = id => SERVICES[id]?.[0] || 'Google';
export const longest = id => SERVICES[id]?.[1] || 5000;
// What is asked of SillyTavern's server for one piece: the same as its own extension asks
export function requestFor(id, text, lang, settings = {}) {
    if (id === 'yandex') return { path: '/api/translate/yandex', body: { chunks: [text], lang } };
    if (id === 'deepl') return { path: '/api/translate/deepl', body: { text, lang, endpoint: settings.deepl_endpoint || 'free' } };
    if (id === 'oneringtranslator') return { path: '/api/translate/onering', body: { text, from_lang: lang === settings.internal_language ? settings.target_language : settings.internal_language, to_lang: lang } };
    return { path: `/api/translate/${id}`, body: { text, lang } };
}
// Why it didn't work, in words. status 0: no answer at all
export function whyNot(id, status) {
    const name = serviceName(id);
    if (status === 'time') return Tx('{name} takes too long. Try it again.', { name });
    if (!status) return Tx("SillyTavern doesn't answer. Is it still running?");
    if (status === 400) return Tx("{name} isn't set up yet: SillyTavern's extensions, Chat Translation.", { name });
    if (status === 403) return Tx('SillyTavern refused it. Load the page anew.');
    return Tx("{name} didn't answer. Is the internet there? Too many requests at once can be the reason, too.", { name });
}

// ---- Where the button and the box stand ----
// at: the marked words { left, right, top, bottom }, size of what is placed, view: the window. Below them, else above; always inside.
export function placeAt(at, size, view, gap = 7) {
    const x = Math.min(view.w - size.w - 8, Math.max(8, at.left)), below = at.bottom + gap, above = at.top - gap - size.h;
    const y = below + size.h <= view.h - 8 ? below : above >= 8 ? above : Math.max(8, view.h - size.h - 8);
    return { x: Math.round(Math.max(8, x)), y: Math.round(Math.max(8, Math.min(y, view.h - size.h - 8))) };
}
