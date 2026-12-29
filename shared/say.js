// shared/say.js — the app's own languages in SillyTavern's pages: SillyTavern+ (page/, shared/) and Ask mode. English text is the key, as in the
// launcher: Tx('Text with {name}', { name }) looks it up and falls back to English; "one|many" picks a plural form by {n}. pagekit.js puts this
// into the page with the translations of locales/page/<id>.json, so every file of page/ has Tx and Nx. Without a page (the main process, the
// unit tests) it is English. i18n.js uses the same rules for the launcher.
//   Tx('…')  the text in the app's language. Keys are plain strings, so that tools/i18n-check.mjs finds them.
//   Nx('…')  only marks a text that is kept in English (in a file, say) and translated where it is shown, with Tx(value).

// Plural forms in a translation follow CLDR's order (one|few|many|other for
// Russian, a single form for Chinese); missing forms fall back to the last.
const ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];
export function pickForm(text, n, rules) {
    if (!text.includes('|') || typeof n !== 'number') return text;
    const forms = text.split('|');
    const cats = ORDER.filter(c => rules.resolvedOptions().pluralCategories.includes(c));
    return forms[cats.indexOf(rules.select(n))] ?? forms[forms.length - 1];
}

// number: how a number is written (the launcher: all of them by the language; in the page only the count {n}, as others are depths and sizes)
export function fill(text, vars, number = String) {
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (m, k) => {
        const v = Object.hasOwn(vars, k) ? vars[k] : undefined;
        if (v === undefined || v === null) return m;
        return typeof v === 'number' ? number(v, k) : String(v);
    });
}

export function sayer({ lang = 'en', dict = {} } = {}) {
    const own = new Intl.PluralRules(lang), en = new Intl.PluralRules('en'), number = (v, k) => (k === 'n' ? v.toLocaleString(lang) : String(v));
    const say = (key, vars) => {
        const mine = Object.hasOwn(dict, key) ? dict[key] : '';
        return fill(pickForm(mine || String(key ?? ''), vars?.n, mine ? own : en), vars, number);
    };
    say.lang = lang;
    say.locale = lang === 'en' ? undefined : lang; // (for dates and numbers. English: as this PC writes them)
    return say;
}

export const Tx = sayer();
export const Nx = s => s;
