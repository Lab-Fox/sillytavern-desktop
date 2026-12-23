// Making settings in a preset without writing macros (shared/presetsettings.js, used by page/ide.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSettings, guessSetting, makeSetting, onlyWhen, checkSettings, applyEdits, conditions, variableNames } from '../../shared/presetsettings.js';
import { analyzePromptText, scrapeVariables, safeDryRunPreview, computeFoldRange } from '../../shared/ide-lang.js';
import { analyzePromptMacros } from '../../shared/promptgraph.js';

// "a [300] b": the selection stands in the brackets; "|" is only the cursor.
const sel = t => { const a = t.indexOf('['), b = t.indexOf(']'); if (a >= 0) return [t.slice(0, a) + t.slice(a + 1, b) + t.slice(b + 1), a, b - 1]; const c = t.indexOf('|'); return [t.replace('|', ''), c, c]; };
const guess = t => { const [text, a, b] = sel(t), g = guessSetting(text, a, b); return g.error ? g : { ...g, value: text.slice(...g.value), block: text.slice(...g.block) }; };
const make = (t, spec, more) => { const [text, a, b] = sel(t), r = makeSetting(text, a, b, spec, more); return r.error ? r : { ...r, content: applyEdits(text, r.edits) }; };
const when = (t, spec) => { const [text, a, b] = sel(t), r = onlyWhen(text, a, b, spec); return r.error ? r : applyEdits(text, r.edits); };
const on = (...ids) => ids.map(identifier => ({ identifier, enabled: true }));
const read = content => readSettings([{ identifier: 'a', content }], on('a'));

test('what is selected says the name, the kind and the unit', () => {
    const g = guess('Response Length: [300] words, no more.');
    assert.deepEqual([g.label, g.kind, g.unit, g.value], ['Response Length', 'number', 'words', '300']);
    assert.deepEqual(['Write [300 words].', '- **Length:** [300] words', '2. Length: [300] words', 'Keep it at [80%]', '[Response length: 300 words]'].map(guess).map(x => [x.label, x.value, x.unit]), [['', '300', 'words'], ['Length', '300', 'words'], ['Length', '300', 'words'], ['', '80', '%'], ['Response length', '300', 'words']]);
    const t = guess('Theme: [Dark]\nMore');
    assert.deepEqual([t.label, t.kind, t.unit, t.kinds], ['Theme', 'text', '', { number: false, choice: true, text: true, switch: true }]);
    assert.equal(guess('[ Show thoughts in italics. ]').kind, 'switch');
    assert.equal(guess('[one\ntwo]').kind, 'switch');
    assert.equal(guess('A: [a, b]').kinds.choice, false);
});

test('without a selection: the number or the value in the line of the cursor', () => {
    assert.deepEqual(['Response length: 300 wo|rds', '|Theme: Dark\nx', 'Between 200 and 3|00 words', 'Tone: a {{char}} thing|'].map(guess).map(x => x.value), ['300', 'Dark', '300', 'a {{char}} thing']);
    for (const t of ['Between 200 and 300 wor|ds', 'Nothing here|', '|', 'x\n|\ny', 'Say {{roll::2}} |now']) assert.match(guess(t).error, /^Select/, t);
});

test('half a macro, or what is a setting already, is not taken', () => {
    for (const t of ['a {{ge[tvar::x}} b]', '{{getvar::[x]}}', 'a [{{if .x}}b] c{{/if}}', '[b{{/if}}]', '{{if .x}}a [{{else}} b]{{/if}}']) assert.match(guess(t).error, /whole/, t);
    for (const t of ['{{// @setting L | number}}{{setvar::l::[3]}}', '{{// @setting [L] | number}}{{setvar::l::3}}', '{{setvar::w}}some [text]{{/setvar}}', '[a {{// @setting L}}{{setvar::l::3}} b]']) assert.ok(guess(t).error, t);
    assert.ok(!guess('[{{if .x}}b{{else}}c{{/if}} d]').error);
    assert.ok(!guess('{{if .x}}a [b] c{{/if}}').error);
});

test('making a number', () => {
    const r = make('Response Length: [300] words', { label: 'Response length', kind: 'number', min: '50', max: '2000', unit: 'words' });
    assert.equal(r.content, '{{// @setting Response length | number 50-2000 | words | default 300 }}\n{{setvar::response_length::300}}\n{{trim}}\nResponse Length: {{getvar::response_length}} words');
    assert.equal(r.name, 'response_length');
    const [s] = read(r.content);
    assert.deepEqual([s.label, s.kind, s.value, s.min, s.max, s.unit, s.initial], ['Response length', 'number', '300', 50, 2000, 'words', '300']);
    assert.equal(make('[3] a', { label: 'N', kind: 'number' }).content, '{{// @setting N | number | default 3 }}\n{{setvar::n::3}}\n{{trim}}\n{{getvar::n}} a');
    assert.match(make('[3]', { label: 'N', kind: 'number', min: '1' }).error, /both/i);
    assert.match(make('[3]', { label: 'N', kind: 'number', min: '10', max: '20' }).error, /3 is not between/);
    assert.match(make('[3]', { label: 'N', kind: 'number', min: 'x', max: '20' }).error, /number/);
    assert.match(make('[abc]', { label: 'N', kind: 'number' }).error, /number/);
});

test('making a list, a text, a switch', () => {
    const c = make('Theme: [Dark]', { label: 'Theme', kind: 'choice', choices: 'Cozy, Slow burn,, Cozy' }).content;
    assert.match(c, /^\{\{\/\/ @setting Theme \| choice Dark, Cozy, Slow burn \| default Dark \}\}\n\{\{setvar::theme::Dark\}\}\n/);
    assert.match(make('Theme: [Dark]', { label: 'Theme', kind: 'choice', choices: 'Dark' }).error, /two/);
    assert.match(make('[Dark]', { label: 'Theme', kind: 'choice', choices: 'a {{b}}, c' }).error, /\{/);
    const t = make('By [a poet::like {{char}}].', { label: 'Writer', kind: 'text' }).content;
    assert.match(t, /\| text \}\}\n\{\{setvar::writer\}\}a poet::like \{\{char\}\}\{\{\/setvar\}\}\n\{\{trim\}\}\nBy \{\{getvar::writer\}\}\.$/);
    assert.equal(read(t)[0].value, 'a poet::like {{char}}');
    assert.equal(make('One. [Two.] Three.', { label: 'Second', kind: 'switch' }).content, '{{// @setting Second | switch | default on }}\n{{setvar::second::on}}\n{{trim}}\nOne. {{#if .second}}Two.{{/if}} Three.');
    // (the line break stays outside: every line stands for itself)
    assert.match(make('One\n[Two\nThree]\nFour', { label: 'X', kind: 'switch' }).content, /One\n\{\{#if \.x\}\}Two\nThree\{\{\/if\}\}\nFour$/);
});

test('a second one joins the first, above its {{trim}}', () => {
    const a = make('L: [300] words, T: Dark', { label: 'L', kind: 'number' }).content, i = a.indexOf('Dark');
    const b = makeSetting(a, i, i + 4, { label: 'T', kind: 'text' });
    assert.equal(applyEdits(a, b.edits), '{{// @setting L | number | default 300 }}\n{{setvar::l::300}}\n{{// @setting T | text | default Dark }}\n{{setvar::t::Dark}}\n{{trim}}\nL: {{getvar::l}} words, T: {{getvar::t}}');
});

test('names: made from the label, each once, also in other alphabets', () => {
    const name = (label, taken) => make('[3]', { label, kind: 'number' }, { taken: new Set(taken) }).name;
    assert.deepEqual([name('Größe & Länge!'), name('2 worlds'), name('長さ'), name('Length', ['length', 'length_2']), name('__a-b__')], ['grosse_lange', 'setting_2_worlds', 'setting', 'length_3', 'a_b']);
    assert.equal(make('[3]', { label: ' a | {b} ', kind: 'number' }).content.split('\n')[0], '{{// @setting a b | number | default 3 }}');
    assert.match(make('[3]', { label: ' {} ', kind: 'number' }).error, /name/);
    assert.match(make('[3]', { label: 'Length', kind: 'number' }, { labels: new Set(['length']) }).error, /already/);
});

test('the variables a preset uses', () => {
    assert.deepEqual([...variableNames(['{{setvar::a::1}} {{#setvar:: b c }}x{{/setvar}} {{getvar::d}}', '{{if .e}}{{/if}}{{#if !.f}}{{/if}}{{.g = 1}}{{if {{.h == 2}}}}{{/if}} 1.5 a.b', null])].sort(), ['a', 'b c', 'd', 'e', 'f', 'g', 'h']);
});

test('only when', () => {
    assert.equal(when('A. [B.] C.', { name: 'x', is: 'on' }), 'A. {{#if .x}}B.{{/if}} C.');
    assert.equal(when('A. [B.] C.', { name: 'x', is: 'off' }), 'A. {{#if !.x}}B.{{/if}} C.');
    assert.equal(when('[B]', { name: 'theme', is: '==', value: 'Slow burn' }), '{{#if {{.theme == Slow burn}}}}B{{/if}}');
    assert.equal(when('a\n[B]\nc', { name: 'n', is: '>', value: '500' }), 'a\n{{#if {{.n > 500}}}}B{{/if}}\nc');
    assert.match(when('[B]', { name: 'n', is: '>', value: 'x', kind: 'number' }).error, /number/);
    assert.match(when('[B]', { name: 'a b', is: 'on' }).error, /name/);
    assert.ok(when('a {{ch[ar}} b]', { name: 'x', is: 'on' }).error);
    assert.deepEqual(['switch', 'choice', 'number', 'text'].map(kind => conditions(kind).map(c => c[0]).join(' ')), ['on off', '== !=', '> < ==', 'on off']);
});

const L = '{{// @setting Length | number }}{{setvar::length::300}}', T = '{{// @setting Theme | choice Cozy, Dark }}{{setvar::theme::Dark}}', P = (identifier, content, name = identifier) => ({ identifier, content, name });
const checks = (text, prompts = [], order = [], more = {}) => checkSettings(text, { id: 'me', prompts, order, ...more });

test('used above its settings, or its prompt is off', () => {
    const use = 'x {{getvar::length}} {{#if .length}}y{{/if}}', set = P('set', L, 'Settings'), me = P('me', '');
    assert.deepEqual(checks(use, [set, me], on('set', 'me')), []);
    const late = checks(use, [set, me], on('me', 'set'));
    assert.deepEqual(late.map(d => d.kind), ['order', 'order']);
    assert.match(late[0].message, /"Length".*"Settings".*above/);
    assert.equal(use.slice(late[0].from, late[0].to), '{{getvar::length}}');
    assert.match(checks(use, [set, me], [{ identifier: 'set', enabled: false }, ...on('me')])[0].message, /off/);
    assert.deepEqual(checks(`${use}\n${L}`).map(d => d.kind), ['order', 'order']);
    assert.deepEqual(checks(`${L}\n${use}`), []);
    // set by another prompt in the usual way, or this prompt isn't in the list: nothing to say
    assert.deepEqual(checks(use, [P('b', '{{#setvar::length}}1{{/setvar}}'), set, me], on('b', 'me', 'set')), []);
    assert.deepEqual(checks(use, [set], on('set')), []);
    assert.deepEqual(checks('{{getvar::other}}', [set, me], on('me', 'set')), []);
});

test('twice, a choice nobody can pick, a line that is not understood, the engine is off', () => {
    const me = P('me', '');
    assert.match(checks(L, [me, P('b', L, 'Other')], on('me', 'b'))[0].message, /twice.*"Other"/);
    assert.deepEqual(checks(L, [me, P('b', L)], [...on('me'), { identifier: 'b', enabled: false }]), []);
    const c = checks(`${T} {{#if {{.theme == Drak}}}}a{{/if}}{{if {{.theme != Cozy}}}}b{{/if}}`);
    assert.deepEqual(c.map(d => d.kind), ['choice']);
    assert.match(c[0].message, /"Drak".*"Theme"/);
    assert.match(checks('{{// @setting A | choice x, y }}{{setvar::a::z}}')[0].message, /"z".*list/);
    assert.deepEqual(['{{// @setting A | nmber }}{{setvar::a::1}}', '{{// @setting A }} text {{setvar::a::1}}', '{{// @setting A | number }}{{setvar::a::x}}', '{{// @setting {{char}} }}{{setvar::a::1}}'].map(t => checks(t).map(d => d.kind).join()), ['unknown', 'unknown', 'unknown', 'unknown']);
    assert.deepEqual(checks(`${L}{{getvar::length}}`, [], [], { engineOff: true }), []);
    assert.deepEqual(checks(`${L}{{if .length}}a{{/if}}{{if .length}}b{{/if}}`, [], [], { engineOff: true }).map(d => d.kind), ['engine']);
});

test('numbers that SillyTavern writes in another way are not taken', () => {
    // (its getvar makes a number of everything that is one: 1.50 -> 1.5)
    assert.equal(guess('Write about [300.] Then stop.').value, '300');
    for (const v of ['1.50', '007', '1e3', '+5', '12345678901234567890']) for (const kind of ['number', 'text']) assert.match(make('Temp: [' + v + ']', { label: 'T', kind }).error || '', /SillyTavern writes/, v + kind);
    assert.match(make('v [1.0]', { label: 'T', kind: 'choice', choices: '2' }).error, /SillyTavern writes/);
    assert.match(make('v [1.5]', { label: 'T', kind: 'choice', choices: '2.0, 3' }).error, /"2\.0" as 2/);
    assert.ok(make('v [1.5]', { label: 'T', kind: 'number' }).content);
    assert.equal(when('[B]', { name: 'n', kind: 'number', is: '==', value: '500.0' }), '{{#if {{.n == 500}}}}B{{/if}}');
    assert.equal(when('[B]', { name: 'n', kind: 'choice', is: '==', value: '1.0' }), '{{#if {{.n == 1}}}}B{{/if}}');
    const said = checks('{{// @setting V | choice 1.0, 2 }}\n{{setvar::v::2}}\n{{#if {{.v == 1}}}}x{{/if}}{{#if {{.v == 3}}}}y{{/if}}'); assert.deepEqual(said.map(d => d.kind), ['choice']); assert.match(said[0].message, /"3"/);
});

test('a text that uses a value set further down than the settings', () => {
    assert.match(make('{{setvar::hero::Zed}}\nTone: [like {{getvar::hero}}] ok', { label: 'T', kind: 'text' }).error, /hero/);
    assert.match(make('{{.n = 3}} a [is {{.n}}] b', { label: 'T', kind: 'text' }).error, /"n"/);
    assert.match(make('a [is {{.n = 3}}] b', { label: 'T', kind: 'text' }).error, /"n"/);
    assert.ok(make('{{setvar::hero::Zed}}\nTone: [like {{getvar::hero}}] ok', { label: 'T', kind: 'switch' }).content);
    assert.ok(make('Tone: [like {{getvar::hero}}] ok', { label: 'T', kind: 'text' }).content);
});

test('one half of any pair of macros is not taken', () => {
    for (const t of ['[{{//}}a b] c{{///}} d', '[{{trim}}a] b{{/trim}}', '{{reverse}}a [b{{/reverse}} c]', 'x [{{if user::k}}a] b{{/if}}']) assert.match(make(t, { label: 'X', kind: 'switch' }).error || '', /whole/, t);
    assert.ok(make('{{trim}}[{{reverse}}a{{/reverse}} b] {{trim}}', { label: 'X', kind: 'switch' }).content);
    assert.ok(make('[{{if::user::k}} b] c', { label: 'X', kind: 'switch' }).content);
});

test('{{trim}} and empty lines at the edge stay as they are', () => {
    assert.match(make('a\n[{{trim}}\nabc] d', { label: 'X', kind: 'switch' }).content, /a\n\{\{trim\}\}\n\{\{#if \.x\}\}abc\{\{\/if\}\} d$/);
    assert.equal(when('a [abc\n{{trim}}]\nd', { name: 'x', is: 'on' }), 'a {{#if .x}}abc{{/if}}\n{{trim}}\nd');
    assert.equal(make('\n\nLength: [300]', { label: 'Length', kind: 'number' }).content, '{{// @setting Length | number | default 300 }}{{setvar::length::300}}\n\nLength: {{getvar::length}}');
});

test('only a {{trim}}, or a macro without its }}, is not taken', () => {
    for (const t of ['[{{trim}}]\nb c', 'Name: -[ {{trim}}\n]', 'a[|{{user] b', 'a [b {{user b]']) {
        assert.ok(make(t, { label: 'X', kind: 'switch' }).error, t);
        assert.ok(when(t, { name: 'x', is: 'on' }).error, t);
    }
    assert.ok(make('[a b] {{user', { label: 'X', kind: 'switch' }).content);
});

test('without the macro engine there is no {{if}}', () => {
    const more = { engineOff: true };
    assert.match(make('[abc]', { label: 'X', kind: 'switch' }, more).error, /Macro Engine/);
    assert.match(make('[a::b]', { label: 'X', kind: 'text' }, more).error, /Macro Engine/);
    assert.ok(make('[abc]', { label: 'X', kind: 'text' }, more).content);
    assert.match(when('[abc]', { name: 'x', is: 'on', engineOff: true }).error, /Macro Engine/);
});

test('a note over two lines is a setting too', () => {
    assert.deepEqual(checks('{{// @setting A\n | number }}\n{{setvar::a::3}}'), []);
});

test('long runs of spaces are no problem', () => {
    const gap = ' '.repeat(5000);
    for (const t of ['{{getvar::', '{{.a == ', '{{if', '{{', '{{#', '{{/', '{{setvar::', '{{.a', '{{setvar::x::1}}{{getvar::x', 'if', '{{// @setting A |', '{{if {{.a']) for (const end of ['', 'x', '}}', '\n'.repeat(5000)]) {
        const text = '{{// @setting A | number }}\n{{setvar::a::1}}\n' + t + gap + end, t0 = performance.now();
        checks(text); variableNames([text]); guessSetting(text, 60, 70); guessSetting(text, 0, text.length); makeSetting(text, 50, text.length, { label: 'x', kind: 'switch' });
        assert.ok(performance.now() - t0 < 300, t + '|' + end.length + ' ' + (performance.now() - t0));
    }
});

test('hostile texts are checked fast', () => {
    for (const t of ['{{// @setting A ', '{{if {{.a == ', '[{{getvar::a}}', '{{#if .a}}', '{{setvar::a}}', '1 2: ', '{{']) {
        const text = t.repeat(6000), t0 = performance.now();
        checks(text); guessSetting(text, 5, 9); guessSetting(text, text.length, text.length); makeSetting(text, 0, text.length, { label: 'x', kind: 'switch' });
        assert.ok(performance.now() - t0 < 400, `${t} ${performance.now() - t0}`);
    }
});

test('the editor\'s other checks know these forms', () => {
    const lint = t => analyzePromptText(t, { checkVars: true, localVars: scrapeVariables([t]).local }).map(d => d.message);
    assert.deepEqual(lint(`${T}\n{{#setvar::w}}a{{/setvar}}{{getvar::w}}{{#if .theme}}a{{else}}b{{/if}}{{#if !.theme}}c{{/if}}{{if {{.theme == Dark}}}}d{{/if}}`), []);
    assert.equal(lint('{{#if .a}}x').length, 1);
    assert.deepEqual(lint('{{.a = 1}}{{.a == b}}{{.a > 2}}{{.a != c}}'), []);
    assert.equal(scrapeVariables(['{{.a == b}} {{.c = d}}']).local.has('a'), false);
    assert.equal(scrapeVariables(['{{.a == b}} {{.c = d}}']).local.has('c'), true);
    assert.deepEqual(safeDryRunPreview('{{.a == b}}{{.c = d}}', {}).skippedWrites, ['{{.c = d}}']);
    assert.deepEqual(computeFoldRange('{{#if .a}}', 1, n => ['', '{{#if .a}}', 'x', '{{/if}}'][n], 3), { endLine: 3 });
    const g = analyzePromptMacros('{{#setvar::w}}a{{/setvar}}{{#if {{.theme == Dark}}}}b{{/if}}{{#if !.x}}c{{/if}}');
    assert.deepEqual([g.outputs.map(o => o.name), g.inputs.map(o => o.name)], [['w'], ['theme', 'x']]);
});
