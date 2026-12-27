// Batch 35: regexes in plain words, versions with a star, all to their original and back; the co-pilot's change as a version
// is in copilot-apply-preset.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { readable, inWords } from '../../shared/promptregex.js';
import { KEY, FIRST, addVersion, switchTo, toMine, toOriginal, versionChange, versionsIn, withStar, withVersion } from '../../shared/promptversions.js';
import { clean, vocabulary } from '../../shared/recorder.js';

const root = new URL('../../', import.meta.url), file = f => fs.readFileSync(new URL(f, root), 'utf8');

test('a pattern as a person would write it', () => {
    for (const [find, says] of [
        ['/<status>([\\s\\S]*?)<\\/status>/gi', '<status> … </status>'], ['/\\s*<(think|thinking)[^>]*>[\\s\\S]*?<\\/\\1>/g', '<think/thinking> … </think/thinking>'],
        ['/\\[Weather:\\s*([^\\]]+)\\]/g', '[Weather: …]'], ['/<[Ss]tatus\\s*>(?:(?!<status)[\\s\\S])*?<\\/status>/', '<Status> … </status>'], ['/(?<=a)b\\b|\\{\\{user\\}\\}/', 'b or {{user}}'],
        ['/(\\n|^)\\*{3}/', '***'], ['—', '—'], ['/^[\\s\\S]*$/', ''], ['', ''], [undefined, ''], ['/a|b|c|d/', 'a or others'], ['/thinking(?: hard)?/', 'thinking'], ['/a\\u2014b\\x41\\p{L}+/u', 'a … b …'.replace(/ …$/, '')],
    ]) assert.equal(readable(find), says, String(find));
});
test('a broken or endless pattern is no trouble', () => {
    for (const s of ['(', ')', '[', '\\', '/(((/', '/a)b/', '{', '*', '/[^/', '(?<', '\\p{', '|||', '('.repeat(4000), '(a|'.repeat(900)]) assert.equal(typeof readable(s), 'string', s.slice(0, 20));
    const t = performance.now(); readable(`/${'(?:<a>[^<]*|b)*'.repeat(2000)}/`); assert.ok(performance.now() - t < 200);
    assert.ok(readable(`/${'word '.repeat(60)}/`).length <= 64);
});
test('and what becomes of it', () => {
    const does = (put, more) => inWords({ findRegex: '/<s>x<\\/s>/', replaceString: put, ...more }).does;
    assert.deepEqual([does('', { markdownOnly: true }), does('', { promptOnly: true }), does(' ', { markdownOnly: true, promptOnly: true }), does('')], ['hidden', 'not sent', 'hidden, not sent', 'deleted']);
    assert.equal(does('<details><summary>S</summary>$1</details>'), 'folded'); assert.equal(does('```html\n<html>'), 'a page of its own'); assert.equal(does('<div class="a">$1</div>'), 'in its own look');
    assert.equal(does('$1'), 'only what is inside'); assert.equal(does('{{match}}'), 'only what is inside'); assert.equal(does('**$1**'), '“**…**”'); assert.equal(does('a < b'), '“a < b”'); assert.ok(does('x'.repeat(900)).length < 44); assert.equal(inWords(null).find, '');
});

const P = { identifier: 'style', name: 'Style', role: 'system', content: 'Mine.' }, two = () => addVersion({ ...P, content: 'Theirs.' }, null, { id: 'b' });
const kept = (rec, was = {}) => versionsIn(withVersion(was, 'style', rec), [P]).style;
test('the star stays with the preset, through switching and new versions', () => {
    const s = kept(withStar(two(), true)); assert.equal(s.star, true);
    const ext = withVersion({}, 'style', s), after = switchTo(P, s, FIRST).record; assert.equal(kept(after, ext).star, true); assert.equal(kept(addVersion(P, s, { id: 'c' }), ext).star, true);
    const off = withVersion(ext, 'style', withStar(s, false)); assert.ok(!('star' in off[KEY].style)); assert.equal(versionsIn(off, [P]).style.star, undefined);
    assert.equal(versionChange(two(), s), 'in the Quick settings'); assert.equal(versionChange(s, two()), 'not in the Quick settings');
    assert.equal(versionsIn({ [KEY]: { style: { ...two(), star: 'yes', back: 'nobody' } } }, [P]).style.star, undefined);
});
test('to the original and back; what one chooses meanwhile is not taken back', () => {
    const rec = two(), r = toOriginal(P, rec); assert.equal(r.prompt.content, 'Theirs.'); assert.equal(r.record.back, 'b'); assert.equal(toOriginal(r.prompt, r.record), null); assert.equal(toOriginal(P, null), null);
    const ext = withVersion({}, 'style', r.record), read = versionsIn(ext, [P]).style; assert.equal(read.back, 'b');
    const m = toMine(r.prompt, read); assert.equal(m.prompt.content, 'Mine.'); const saved = withVersion(ext, 'style', m.record); assert.ok(!('back' in saved[KEY].style)); assert.equal(toMine(m.prompt, versionsIn(saved, [P]).style), null);
    const c = addVersion(r.prompt, read, { id: 'c' }); assert.ok(!('back' in withVersion(ext, 'style', c)[KEY].style));
    assert.equal(kept({ ...rec, back: 'gone' }).back, undefined); assert.equal(kept({ ...rec, back: 'b' }).back, undefined);
});

test('the page gets every rule it uses', () => {
    const kit = file('pagekit.js'), given = name => { const at = kit.indexOf(`window.${name} = (() => {`), m = at >= 0 && /return \{ ([\w, ]+) \};/.exec(kit.slice(at)); assert.ok(m, name); return new Set(m[1].split(', ')); };
    for (const [part, letter, name] of [['page/promptregex.js', 'X', '__stDesktopPromptRegex'], ['page/promptversions.js', 'V', '__stDesktopPromptVersions'], ['page/aipanel.js', 'PV', '__stDesktopPromptVersions'], ['page/thinkformat.js', 'F', '__stDesktopThinkFormat']]) {
        const there = given(name), used = new Set([...file(part).matchAll(new RegExp(`(?<![\\w.$])${letter}\\??\\.(\\w+)`, 'g'))].map(m => m[1]));
        assert.ok(used.size > 0, part); assert.deepEqual([...used].filter(u => !there.has(u)), [], part);
    }
});
test('the recorder may write that an area is squeezed', () => {
    const voc = vocabulary(JSON.parse(file('guide/map.json')), {}), n = clean({ k: 'cut', tokens: ['g:ui-plus-pe-regexes'], size: [1500, 900], what: [{ tokens: ['g:ui-plus-pe-regexes'], how: 'squeezed', px: 11 }] }, voc);
    assert.equal(n.what[0].how, 'squeezed'); assert.equal(n.what[0].px, 11);
});
