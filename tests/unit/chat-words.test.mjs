// The add-on Chat in every language of the launcher: each text is there, with its {names}, and none is left over.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const DIR = fileURLToPath(new URL('../../addons/chat/', import.meta.url)), read = f => fs.readFileSync(path.join(DIR, f), 'utf8'), names = s => (s.match(/\{\w+\}/g) || []).sort().join();

export function keys() {
    const out = new Set(['Another address (OpenAI-compatible)']);
    for (const f of [...fs.readdirSync(DIR).filter(f => f.endsWith('.cjs')), 'page/page.js', 'page/files.js']) for (const m of read(f).matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) out.add(m[1].replace(/\\(.)/g, '$1'));
    const html = read('page/index.html').replace(/<svg hidden>[^]*?<\/svg>\n<div/, '<div').replace(/<title>.*<\/title>/, '');
    for (const m of html.matchAll(/>([^<>]*[A-Za-z]{2}[^<>]*)</g)) if (m[1].trim()) out.add(m[1].trim());
    for (const m of html.matchAll(/\b(?:placeholder|title|aria-label)="([^"]+)"/g)) if (!/^http/.test(m[1])) out.add(m[1]);
    return [...out];
}
test('every text of the chat in every language', () => {
    const all = keys(), langs = fs.readdirSync(new URL('../../locales/', import.meta.url)).filter(f => f.endsWith('.json')); assert.ok(all.length > 120 && langs.length >= 5);
    for (const l of langs) {
        const d = JSON.parse(read(`lang/${l}`));
        assert.deepEqual(all.filter(k => !d[k]), [], `${l}: missing`); assert.deepEqual(Object.keys(d).filter(k => !all.includes(k)), [], `${l}: not used any more`);
        for (const k of all) assert.equal(names(d[k]), names(k), `${l}: ${k}`);
    }
    const m = JSON.parse(read('manifest.json')); for (const l of langs) assert.ok(m.translations[l.slice(0, -5)]?.name && m.translations[l.slice(0, -5)].description, l);
});
