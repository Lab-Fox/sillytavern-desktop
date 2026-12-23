// Settings inside a preset (shared/presetsettings.js): read from the text of its prompts, one value written back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSettings, writeSetting, isOn } from '../../shared/presetsettings.js';

const one = (content, more = {}) => ({ identifier: 'a', name: 'A', content, ...more });
const read = content => readSettings([one(content)], [{ identifier: 'a', enabled: true }]);
const write = (content, name, value) => writeSetting(content, name, value);

test('the four kinds, with what the maker said about them', () => {
    const s = read(`{{// @setting Response length | number 50-2000 | words }}
{{setvar::length::300}}
{{// @setting Theme | choice Cozy, Dark, Slow burn }}
{{setvar::theme::Dark}}
{{// @setting Show thoughts | switch }}
{{setvar::thoughts::on}}
{{// @setting Writer | text | default A poet }}
{{setvar::writer}}A dry, witty novelist: {{char}}'s friend{{/setvar}}
{{trim}}`);
    assert.deepEqual(s.map(x => [x.name, x.label, x.kind, x.value]), [
        ['length', 'Response length', 'number', '300'], ['theme', 'Theme', 'choice', 'Dark'],
        ['thoughts', 'Show thoughts', 'switch', 'on'], ['writer', 'Writer', 'text', "A dry, witty novelist: {{char}}'s friend"]]);
    assert.deepEqual([s[0].min, s[0].max, s[0].unit], [50, 2000, 'words']);
    assert.deepEqual(s[1].choices, ['Cozy', 'Dark', 'Slow burn']);
    assert.equal(s[3].initial, 'A poet');
    assert.equal(s[0].initial, undefined);
    assert.ok(s.every(x => x.prompt === 'a'));
});

test('without a kind it follows the value', () => {
    const kind = v => read(`{{// @setting X}}{{setvar::x::${v}}}`)[0]?.kind;
    assert.deepEqual(['300', '-1.5', 'on', 'FALSE', 'a poet', ''].map(kind), ['number', 'number', 'switch', 'switch', 'text', 'text']);
});

test('ways to write a range, spaces, SillyTavern\'s # sign', () => {
    const r = t => { const s = read(`{{//@setting N | ${t}}}\n\n  {{setvar :: n :: 5 }}`)[0]; return s && [s.kind, s.min, s.max, s.value]; };
    assert.deepEqual(r('number'), ['number', undefined, undefined, '5']);
    assert.deepEqual(r('number 1 to 10'), ['number', 1, 10, '5']);
    assert.deepEqual(r('Number 0.5–2.5'), ['number', 0.5, 2.5, '5']);
    assert.deepEqual(r('number -5 - 5'), ['number', -5, 5, '5']);
    assert.deepEqual(r('number 10-1'), ['number', 1, 10, '5']);
    assert.equal(read('{{// @setting W}}{{#setvar::w}}a{{/setvar}}')[0].value, 'a');
});

test('what it does not understand is left out, never guessed', () => {
    for (const t of [
        '{{// @setting Length | slider 1-5 }}{{setvar::a::1}}',        // no such kind
        '{{// @setting }}{{setvar::a::1}}',                            // no name to show
        '{{// @setting A | number }}{{setvar::a::many}}',              // not a number
        '{{// @setting A | number }} text {{setvar::a::1}}',           // something in between
        '{{// @setting A | text }}{{setvar::a::x::y}}',                // SillyTavern doesn't take it either
        '{{// @setting A | text }}{{setvar::a::x',                     // never closed
        '{{// @setting A | text }}{{setvar::a}}x',
        '{{// @setting A | text }}{{setvar::a}}x{{setvar::b}}y{{/setvar}}{{/setvar}}',
        '{{// @setting A | choice }}{{setvar::a::1}}',                 // nothing to choose
        '{{// @setting A | text }}{{getvar::a}}',
        '{{// @settings A }}{{setvar::a::1}}', '{{// a comment }}{{setvar::a::1}}', '', '{{// @setting',
    ]) assert.deepEqual(read(t), [], t);
    for (const p of [null, undefined, [null], [{}], [one(undefined)], [one(5)]]) assert.deepEqual(readSettings(p, [{ identifier: 'a', enabled: true }]), []);
    assert.deepEqual(readSettings([one('{{// @setting A}}{{setvar::a::1}}')], null), []);
});

test('only prompts that are on, in the order they are sent; a name twice: the last one counts', () => {
    const p = (identifier, label, v) => ({ identifier, content: `{{// @setting ${label}}}{{setvar::${label}::${v}}}` });
    const prompts = [p('1', 'x', 1), p('2', 'y', 2), p('3', 'z', 3), p('4', 'x', 4)];
    const on = (...ids) => ids.map(identifier => ({ identifier, enabled: true }));
    assert.deepEqual(readSettings(prompts, on('3', '1')).map(s => s.name), ['z', 'x']);
    assert.deepEqual(readSettings(prompts, [...on('1'), { identifier: '2', enabled: false }]).map(s => s.name), ['x']);
    const twice = readSettings(prompts, on('1', '2', '4'));
    assert.deepEqual(twice.map(s => [s.name, s.value, s.prompt]), [['x', '4', '4'], ['y', '2', '2']]);
});

test('a choice that is not in the list stays what it is', () => {
    const s = read('{{// @setting T | choice A, B, A }}{{setvar::t::C}}')[0];
    assert.deepEqual([s.value, s.choices], ['C', ['A', 'B']]);
});

test('writing: only the value changes, byte for byte', () => {
    const t = 'Before {{x}}\r\n{{// @setting Length | number 50-2000 | words }}\r\n{{setvar::length:: 300 }}\r\nAfter 300 {{getvar::length}}\r\n';
    assert.equal(write(t, 'length', '450').content, t.replace(':: 300 }}', ':: 450 }}'));
    assert.equal(write(write(t, 'length', '450').content, 'length', '300').content, t);
    const l = '{{// @setting W | text }}{{setvar::w}}\nOld text\n{{/setvar}} rest';
    assert.equal(write(l, 'w', 'New $& $1 text').content, '{{// @setting W | text }}{{setvar::w}}\nNew $& $1 text\n{{/setvar}} rest');
});

test('writing: a number stays in its range, a wrong one is refused', () => {
    const t = '{{// @setting L | number 50-2000 }}{{setvar::l::300}}', v = x => { const r = write(t, 'l', x); return r.content ? /::l::(.*)}}$/.exec(r.content)[1] : r.error; };
    assert.deepEqual(['1', '9999', ' 70 ', '1e3', '0070', '70.5'].map(v), ['50', '2000', '70', '1000', '70', '70.5']);
    for (const x of ['', 'many', 'NaN', 'Infinity', null, undefined]) assert.equal(typeof write(t, 'l', x).error, 'string', String(x));
});

test('writing: a switch keeps the maker\'s words', () => {
    const v = (was, to) => /::s::(.*)}}$/.exec(write(`{{// @setting S | switch }}{{setvar::s::${was}}}`, 's', to).content)[1];
    assert.deepEqual([v('on', false), v('off', true), v('true', false), v('False', true), v('1', false), v('0', true), v('', true), v('yes', false)], ['off', 'on', 'false', 'true', '0', '1', 'on', 'off']);
    assert.deepEqual(['on', '1', 'yes', 'off', 'FALSE', '0', ''].map(isOn), [true, true, true, false, false, false, false]);
});

test('writing: a choice only from the list', () => {
    const t = '{{// @setting T | choice Cozy, Slow burn }}{{setvar::t::Cozy}}';
    assert.equal(write(t, 't', 'Slow burn').content, t.replace('::Cozy}}', '::Slow burn}}'));
    assert.ok(write(t, 't', 'Dark').error);
});

test('writing: text that the short form cannot hold gets the long one', () => {
    const t = '{{// @setting W | text }}{{setvar::w::short}} rest', w = x => write(t, 'w', x);
    assert.equal(w('still short').content, t.replace('short}}', 'still short}}'));
    for (const x of ['two\nlines', 'a | b', 'a { b']) assert.equal(w(x).content, t.replace('short}}', `${x}}}`), x); // (the old macro engine knows only the short form)
    for (const x of ['a::b', 'like {{char}}', 'a } b']) {
        assert.match(writeSetting(t, 'w', x, { longForm: false }).error, /Macro Engine/);
        assert.equal(w(x).content, `{{// @setting W | text }}{{setvar::w}}${x}{{/setvar}} rest`, x);
        assert.equal(read(w(x).content)[0].value, x);
    }
    for (const x of ['open {{char', 'close }} it', 'a {{/setvar}} b', '{{setvar::x::1}}', '{{setvar::x}}1']) assert.ok(w(x).error, x);
    assert.equal(w('  spaces  ').content, t.replace('short}}', 'spaces}}'));
    assert.equal(w('').content, t.replace('short}}', '}}'));
});

test('writing: a name that is not there, or a text that changed meanwhile, changes nothing', () => {
    assert.ok(write('nothing here', 'w', 'x').error);
    assert.ok(write('{{// @setting W}}{{setvar::w::a}}', 'constructor', 'x').error);
});

test('a setting without a kind keeps the one it has, whatever is typed', () => {
    const t = '{{// @setting Nickname }}\n{{setvar::nick::Fox}}', a = write(t, 'nick', '7').content;
    assert.equal(a, '{{// @setting Nickname | text }}\n{{setvar::nick::7}}');
    assert.equal(read(a)[0].kind, 'text');
    assert.equal(write(a, 'nick', 'poet').content, '{{// @setting Nickname | text }}\n{{setvar::nick::poet}}');
    assert.equal(write('{{//@setting N | | x | default on}}{{setvar::n::a}}', 'n', 'on').content, '{{//@setting N | text | x | default on}}{{setvar::n::on}}');
    assert.equal(write(t, 'nick', 'Vox').content, t.replace('::Fox', '::Vox')); // (nothing to say when it stays a text by itself)
    assert.equal(write('{{// @setting N}}{{setvar::n::1}}', 'n', '2').content, '{{// @setting N}}{{setvar::n::2}}');
});

test('a name twice: a prompt that is only sent now and then does not hide the usual one', () => {
    const p = (identifier, v, injection_trigger) => ({ identifier, injection_trigger, content: `{{// @setting L}}{{setvar::l::${v}}}` }), on = ids => ids.map(identifier => ({ identifier, enabled: true }));
    const prompts = [p('1', 1, []), p('2', 2, ['continue']), p('3', 3, ['normal', 'swipe']), p('4', 4, ['quiet'])];
    const v = (...ids) => readSettings(prompts, on(ids))[0].value;
    assert.deepEqual([v('1', '2'), v('2', '1'), v('1', '3'), v('2', '4'), v('1', '2', '3', '4')], ['1', '1', '3', '4', '3']);
});

test('a long or hostile preset is read fast', () => {
    for (const part of ['{{// @setting A | text }}{{setvar::a::x ', '{{// @setting A | text }}{{setvar::a}}x ', '{{// @setting A }} ', '{{// @setting A | number 1-']) {
        const t0 = performance.now(); readSettings([one(part.repeat(6000))], [{ identifier: 'a', enabled: true }]);
        assert.ok(performance.now() - t0 < 200, `${part} ${performance.now() - t0}`);
    }
    assert.equal(read('{{// @setting A}}{{setvar::a::x {{// @setting B}}{{setvar::b::1}}').map(s => s.name).join(), 'b');
    const big = '{{// @setting A | text }}{{setvar::a}}'.repeat(4000) + '{{'.repeat(40000) + '{{// @setting ' + ' '.repeat(40000);
    const t0 = performance.now(); readSettings([one(big)], [{ identifier: 'a', enabled: true }]);
    assert.ok(performance.now() - t0 < 300, String(performance.now() - t0));
    assert.ok(read('{{// @setting N}}{{setvar::n1::1}}'.replace(/N}}/, 'N}}') + Array.from({ length: 500 }, (_, i) => `{{// @setting N${i}}}{{setvar::v${i}::1}}`).join('')).length <= 100);
});
