// The texts of SillyTavern+ and Ask mode for tools/i18n-check.mjs, and the check of one translation. Plain Node, so the unit tests use it too.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = String.raw`('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|` + '`(?:[^`\\\\$]|\\\\.)*`)';

// Calls of `names` with a plain text → Map key → file
export function callKeys(files, names) {
    const call = new RegExp(String.raw`(?<![\w.$])(?:${names.join('|')})\(\s*${TEXT}\s*[,)]`, 'g'), keys = new Map();
    for (const f of files) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(call)) {
        const key = Function(`return ${m[1]}`)();
        if (!keys.has(key)) keys.set(key, f);
    }
    return keys;
}

// locales/page/<id>.json: Tx('…') and Nx('…') in page/ and shared/
export const plusKeys = () => callKeys(['page', 'shared'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.js') && f !== 'say.js').map(f => `${d}/${f}`)), ['Tx', 'Nx']);

// locales/guide/<id>.json: the names and texts of guide/map.json. may: names of SillyTavern's own controls. SillyTavern shows those in its own
// language, so they may stay English and are not counted as missing.
const isOurs = e => { const sel = [].concat(e.sel || []); return !sel.length || sel.every(s => /data-guide|stdesk/.test(s)); };
export function guideKeys() {
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide', 'map.json'), 'utf8')), keys = new Map(), may = new Set();
    for (const e of [...map.bar, ...map.page.filter(isOurs)]) for (const k of [e.name, e.text]) if (k) keys.set(k, 'guide/map.json');
    for (const e of map.page) if (e.text) keys.set(e.text, 'guide/map.json');
    for (const e of map.page) if (e.name && !keys.has(e.name)) may.add(e.name);
    return { keys, may };
}

// ----- checking one translation -----
const vars = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
const tags = s => [...s.matchAll(/<\/?\d+\/?>|<\/?[a-z]+\b[^>]*>/g)].map(m => m[0]).sort().join('');
export function problems(key, value, lang, { plain = false } = {}) {
    // (Ask mode's texts are plain: a "|" or a "{" in them means itself)
    if (plain) return [];
    const out = [];
    const forms = value.split('|');
    const cats = new Intl.PluralRules(lang).resolvedOptions().pluralCategories.length;
    if (key.includes('|') && forms.length > cats) out.push(`${forms.length} plural forms, ${lang} has ${cats}`);
    if (!key.includes('|') && forms.length > 1) out.push('has "|" but the key has no plural forms');
    const kv = vars(key.split('|').pop()), kt = tags(key.split('|').pop());
    for (const f of forms) {
        if (vars(f) !== kv) out.push(`placeholders {${vars(f)}} ≠ {${kv}}`);
        if (tags(f) !== kt) out.push(`markup "${tags(f)}" ≠ "${kt}"`);
    }
    return [...new Set(out)];
}
