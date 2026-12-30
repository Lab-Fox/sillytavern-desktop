// What the guide "Macros" says (shared/macroguide.js), and that the editor's own checker has nothing against it (shared/ide-lang.js).
// That the examples do what they say is checked with SillyTavern's engine: tests/app/macroguide61.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pages, signature, example, groups, placeOf } from '../../shared/macroguide.js';
import { analyzePromptText, scrapeVariables, safeDryRunPreview } from '../../shared/ide-lang.js';
import { readSettings, checkSettings, placeExample, applyEdits } from '../../shared/presetsettings.js';

const items = pages().flatMap(p => (p.items || []).map(x => ({ ...x, page: p.id })));

test('every example has a name, and says what comes of it in exactly one way', () => {
    assert.ok(items.length >= 20);
    assert.equal(new Set(items.map(x => `${x.page} ${x.id}`)).size, items.length);
    for (const x of items) assert.equal([x.gets, x.about, x.live].filter(Boolean).length, 1, `${x.page} ${x.id}`);
});

test('an example that is filled in while one looks changes nothing', () => {
    for (const x of items.filter(x => x.live)) assert.ok(!/var|\{\{\s*[.$]/i.test(x.code), x.code);
});

test('what needs the new macro engine says so', () => {
    for (const x of items) assert.equal(!!x.engine, /\{\{#?if\b|\{\{\s*[.$]/.test(x.code), x.code);
});

test('the checker of the editor has nothing against the examples', () => {
    const knownMacros = new Set(['char', 'user', 'weekday', 'time', 'lastUserMessage', 'trim', 'random', 'pick', 'roll', 'setvar', 'getvar', 'scenario']);
    for (const x of items) assert.deepEqual(analyzePromptText(x.code, { knownMacros, checkVars: true }).map(d => d.message), [], x.code);
});

test('our own ones make a setting, without a warning', () => {
    const own = items.filter(x => x.page === 'settings');
    assert.deepEqual(own.map(x => x.id), ['number', 'choice', 'switch', 'text', 'prompts']);
    for (const x of own) {
        const prompts = [{ identifier: 'a', content: x.code }, { identifier: 'b', name: 'Past', content: '{{setvar::tense::past}}' }], order = prompts.map(p => ({ identifier: p.identifier, enabled: true }));
        assert.deepEqual(readSettings(prompts, order).map(s => s.kind), [x.id], x.code);
        assert.deepEqual(checkSettings(x.code, { id: 'a', prompts, order }), [], x.code);
    }
});

test('the checker knows every way to set and read a variable', () => {
    const says = t => analyzePromptText(t, { checkVars: true }).map(d => d.message);
    for (const t of ['{{.n = 1}}{{.n++}}{{.n--}}{{.n}}', '{{.n++}}{{.n}}', '{{.a ||= x}}{{.a}}', '{{.a ??= x}}{{.a}}', '{{$g++}}{{$g}}', '{{.none ?? calm}}', '{{.none || calm}}', '{{$none ?? calm}}']) assert.deepEqual(says(t), [], t);
    assert.equal(says('{{.none}}').length, 1); // (what is really missing is still said)
    assert.equal(says('{{.none == 1}}').length, 1);
    const v = scrapeVariables(['{{.a++}}{{.b--}}{{$c ||= 1}}{{.my-var += 2}}{{.read ?? 1}}{{.x == 1}}']);
    assert.deepEqual([[...v.local].sort(), [...v.global]], [['a', 'b', 'my-var'], ['c']]);
    assert.match(safeDryRunPreview('{{.n++}}', { localVars: { n: 1 } }).text, /skipped/);
});

test('the list of all macros: as SillyTavern has them, without second names', () => {
    const all = [
        { name: 'roll', category: 'random', unnamedArgDefs: [{ name: 'formula', sampleValue: '1d20' }], exampleUsage: ['{{roll::1d20}}'], description: 'Rolls dice.' },
        { name: 'time', category: 'time', unnamedArgDefs: [{ name: 'offset', optional: true }], description: 'Now.' },
        { name: 'pick', category: 'random', list: { min: 0, max: null }, unnamedArgDefs: [], description: 'Picks one.' },
        { name: 'personality', aliasOf: 'charPersonality', category: 'character', description: 'x' },
        { name: 'charPersonality', aliases: [{ alias: 'personality' }], category: 'character', unnamedArgDefs: [], description: 'x' },
        { name: 'other', category: 'from an extension', unnamedArgDefs: [], description: 'Time of day.' }, null, {},
    ];
    assert.deepEqual(all.slice(0, 3).map(signature), ['{{roll::1d20}}', '{{time}}', '{{pick::a::b}}']);
    assert.deepEqual([example(all[0]), example(all[5])], ['{{roll::1d20}}', '{{other}}']);
    const names = q => groups(all, q).flatMap(g => g.macros.map(m => m.name));
    assert.deepEqual(names('').sort(), ['charPersonality', 'other', 'pick', 'roll', 'time']);
    assert.deepEqual(names('{{personality}}'), ['charPersonality']);
    assert.deepEqual(names('time').sort(), ['other', 'time']);
    assert.deepEqual(names('nothing like it'), []);
    assert.deepEqual(groups(undefined), []);
});

test('the cursor in a macro: the page that explains it', () => {
    const at = t => { const p = placeOf(t); return p && (p.name ? `${p.page} ${p.name}` : p.page); };
    assert.deepEqual(['// @setting A | text ', '// a note', 'setvar::a::b', '.a = 1', '$a', 'getglobalvar::x', '#if .a', 'if scenario', '/if', 'else', 'roll::1d20', 'char', ''].map(at),
        ['settings', 'basics', 'remember', 'remember', 'remember', 'remember', 'when', 'when', 'when', 'when', 'all roll', 'all char', null]);
});

test('one of our settings put into a prompt: its lines at the top, its use at the cursor, nothing of the text is lost', () => {
    const own = id => items.find(x => x.page === 'settings' && x.id === id).own, put = (t, at, id, more) => applyEdits(t, placeExample(t, at, own(id), more));
    const top = '{{// @setting Theme | choice Cozy, Dark, Slow burn }}\n{{setvar::theme::Dark}}';
    assert.equal(put('', 0, 'choice'), `${top}\n{{trim}}\nTheme: {{getvar::theme}}`);
    assert.equal(put('One.\nTwo.', 4, 'choice'), `${top}\n{{trim}}\nOne.\nTheme: {{getvar::theme}}\nTwo.`);
    assert.equal(put('One two.', 3, 'choice'), `${top}\n{{trim}}\nOne\nTheme: {{getvar::theme}}\n two.`);
    assert.equal(put('One.', 0, 'choice'), `${top}\n{{trim}}\nTheme: {{getvar::theme}}\nOne.`);
    // a second one joins the first, also with the cursor in those lines
    for (const at of [0, 5, 60]) { const t = put('', 0, 'choice'), both = put(t, at, 'number'); assert.equal((both.match(/\{\{trim\}\}/g) || []).length, 1, both); assert.deepEqual(readSettings([{ identifier: 'a', content: both }], [{ identifier: 'a', enabled: true }]).map(s => s.name), ['theme', 'length']); assert.ok(both.indexOf('{{trim}}') < both.indexOf('Write about'), both); }
    // the names are taken
    for (const id of ['choice', 'switch', 'text', 'number', 'prompts']) {
        const { name, label } = own(id), t = put('', 0, id, { taken: new Set([name]), labels: new Set([label.toLowerCase()]) }), s = readSettings([{ identifier: 'a', content: t }, { identifier: 'b', content: `{{setvar::${name}_2::x}}` }], [{ identifier: 'a', enabled: true }, { identifier: 'b', enabled: true }])[0];
        assert.deepEqual([s.name, s.label], [`${name}_2`, `${label} 2`]); assert.ok(!new RegExp(`(?:var::|\\.)${name}\\b(?!_)`).test(t), t);
    }
});
