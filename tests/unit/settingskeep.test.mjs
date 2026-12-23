// Presets that use {{setvar}} without our lines, and a new version of a preset (shared/presetsettings.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSettings, promptChanges, offers, showSetting, hideSetting, carryOver, previousPreset, checkSettings, writeSetting } from '../../shared/presetsettings.js';

const P = (identifier, content, on = true, name = identifier) => ({ identifier, content, on, name });
const preset = (...list) => ({ prompts: list.map(({ on, ...p }) => p), order: list.map(p => ({ identifier: p.identifier, enabled: p.on })) });
const read = p => readSettings(p.prompts, p.order);
const RESET = '{{setvar::tense::}}{{setvar::cot::}}{{setvar::len::300}}{{setvar::mode::on}}\n{{setvar::who::a poet}}{{trim}}';
const USE = 'Write in {{getvar::tense}}. {{getvar::cot}} {{getvar::len}} {{getvar::mode}} {{getvar::who}}';
const old = () => preset(P('init', RESET), P('past', '{{setvar::tense::past tense}}', true, 'Past'), P('now', '{{setvar::tense}}present\ntense{{/setvar}}', false, '├ Present'), P('think', '{{setvar::cot::Think first.}}', false, 'Thinking'), P('main', USE));
const show = (p, ...names) => { for (const n of names) { const o = offers(p.prompts, p.order).find(x => x.name === n && !x.shown); const q = p.prompts.find(x => x.identifier === o.prompt); q.content = showSetting(q.content, o); } return p; };

test('a list out of the prompts that fill a variable', () => {
    const p = preset(P('init', '{{// @setting Tense | prompts }}{{setvar::tense::}}'), P('past', '{{setvar::tense::past}}', true, 'Past'), P('now', 'x {{setvar::tense::now}}', false, 'Present'), P('empty', '{{setvar::tense::}}', false), P('gone', '{{setvar::tensed::x}}'));
    const [s] = read(p);
    assert.deepEqual([s.kind, s.value, s.choices, s.names, s.several], ['prompts', 'past', ['past', 'now'], ['Past', 'Present'], false]);
    assert.deepEqual(promptChanges(s, 'now'), [['past', false], ['now', true]]);
    assert.deepEqual(promptChanges(s, ''), [['past', false], ['now', false]]);
    assert.equal(promptChanges(s, 'init').error !== undefined, true);
    p.order[2].enabled = true; assert.equal(read(p)[0].several, true); assert.equal(read(p)[0].value, 'now');
    p.order[1].enabled = p.order[2].enabled = false; assert.equal(read(p)[0].value, '');
    // only what comes after the reset; nothing to choose: not shown, and the maker is told
    const wrong = preset(P('past', '{{setvar::tense::past}}'), P('init', '{{// @setting Tense | prompts }}{{setvar::tense::}}'));
    assert.deepEqual(read(wrong), []);
    assert.match(checkSettings(wrong.prompts[1].content, { id: 'init', prompts: wrong.prompts, order: wrong.order })[0].message, /No prompt below/);
    assert.deepEqual(checkSettings(p.prompts[0].content, { id: 'init', prompts: p.prompts, order: p.order }), []);
    assert.deepEqual(read(preset(P('init', '{{// @setting Tense | prompts }}{{setvar::tense::x}}'), P('past', '{{setvar::tense::past}}'))), []);
    assert.ok(writeSetting(p.prompts[0].content, 'tense', 'x').error);
});

test('what a preset without our lines can offer', () => {
    const p = old();
    assert.deepEqual(offers(p.prompts, p.order).map(o => [o.name, o.label, o.kind, o.value, o.names]), [
        ['tense', 'Tense', 'prompts', 'past', ['Past', '├ Present']], ['cot', 'Cot', 'prompts', '', ['Thinking']], ['len', 'Len', 'number', '300', undefined], ['mode', 'Mode', 'switch', 'on', undefined], ['who', 'Who', 'text', 'a poet', undefined]]);
    const none = (...list) => { const q = preset(...list); return offers(q.prompts, q.order).map(o => o.name); };
    assert.deepEqual(none(P('a', '{{setvar::x::5}}')), []); // read nowhere
    assert.deepEqual(none(P('a', '{{setvar::x::5}}', false), P('b', '{{getvar::x}}')), []); // off
    assert.deepEqual(none(P('a', '{{setvar::x::5}}'), P('c', '{{setvar::x::6}}'), P('b', '{{getvar::x}}')), []); // no reset, and no prompt above for one
    assert.deepEqual(none(P('a', `{{setvar::x::${'long '.repeat(40)}}}`), P('b', '{{getvar::x}}')), []);
    assert.deepEqual(none(P('a', '{{setvar::x::}}'), P('c', '{{setvar::x::{{getvar::x}} more}}'), P('d', '{{setvar::x::b}}'), P('b', '{{getvar::x}}')), []); // they add to each other
    assert.deepEqual(none(P('a', '{{random::{{setvar::x::5}}::b}}'), P('b', '{{getvar::x}}')), []); // inside of another macro
    assert.deepEqual(none(P('a', '{{setvar::x::{{roll:d6}}}}'), P('b', '{{getvar::x}}')), []); // not a value one sets
    // two variables that the same prompts fill are one choice
    assert.deepEqual(none(P('a', '{{setvar::x::}}{{setvar::y::}}'), P('c', '{{setvar::x::1}}{{setvar::y::2}}'), P('b', '{{getvar::x}}{{getvar::y}}')), ['x']);
    assert.deepEqual(none(P('a', '{{// @setting X | number 1-9 }}{{setvar::x::5}}'), P('b', '{{getvar::x}}')), []); // the maker did it
});

test('a variable that is never emptied gets that line too', () => {
    // (SillyTavern keeps variables in the chat: with every filling prompt off, the value of the last reply would stay)
    const p = preset(P('mark', '', true), P('off', 'x', false), P('top', 'Be nice.'), P('one', '{{setvar::x::1}}', false, 'One'), P('two', '{{setvar::x::2}}', true, 'Two'), P('b', '{{getvar::x}}'));
    delete p.prompts[0].content;
    const [o] = offers(p.prompts, p.order);
    assert.deepEqual([o.name, o.kind, o.value, o.names, o.prompt, o.reset], ['x', 'prompts', 'two', ['One', 'Two'], 'top', true]);
    show(p, 'x');
    assert.equal(p.prompts[2].content, '{{// @setting X | prompts }}{{setvar::x::}}Be nice.');
    assert.deepEqual(read(p).map(s => [s.name, s.value]), [['x', 'two']]);
    assert.equal(hideSetting(p.prompts[2].content, 'x'), '{{setvar::x::}}Be nice.'); // (the emptying line stays: it is right)
    assert.equal(showSetting('{{setvar::x::}}Be nice.', o), p.prompts[2].content); // (ticked, taken out and ticked again: not a second one)
    // one long text in a prompt that is always on is nothing to choose
    const q = preset(P('top', 'Be nice.'), P('one', `{{setvar::x::${'long '.repeat(30)}}}`), P('b', '{{getvar::x}}')); assert.deepEqual(offers(q.prompts, q.order), []);
    q.order[1].enabled = false; assert.equal(offers(q.prompts, q.order)[0].reset, true);
});

test('showing one puts a comment in front, hiding takes it out again', () => {
    const p = old(), was = p.prompts[0].content;
    show(p, 'tense', 'len', 'who');
    assert.equal(p.prompts[0].content, '{{// @setting Tense | prompts }}{{setvar::tense::}}{{setvar::cot::}}{{// @setting Len | number }}{{setvar::len::300}}{{setvar::mode::on}}\n{{// @setting Who | text }}{{setvar::who::a poet}}{{trim}}');
    assert.deepEqual(read(p).map(s => [s.label, s.kind, s.value]), [['Tense', 'prompts', 'past'], ['Len', 'number', '300'], ['Who', 'text', 'a poet']]);
    assert.deepEqual(offers(p.prompts, p.order).map(o => [o.name, !!o.shown]), [['tense', true], ['cot', false], ['len', true], ['mode', false], ['who', true]]);
    for (const n of ['len', 'tense', 'who']) p.prompts[0].content = hideSetting(p.prompts[0].content, n);
    assert.equal(p.prompts[0].content, was);
    const made = '{{// @setting Len | number 1-5 }}{{setvar::len::3}}'; assert.equal(hideSetting(made, 'len'), made); // (only our own)
});

const S = (label, name, kind, value, more = '') => `{{// @setting ${label} | ${kind}${more} }}\n{{setvar::${name}::${value}}}\n`;
const carry = (a, b) => { const r = carryOver(a, b); for (const [id, c] of r.contents) b.prompts.find(p => p.identifier === id).content = c; for (const [id, on] of r.enabled) b.order.find(o => o.identifier === id).enabled = on; return { ...r, values: Object.fromEntries(read(b).map(s => [s.name, s.value])) }; };

test('a new version keeps own values', () => {
    const a = preset(P('s', S('Length', 'len', 'number 50-2000', 450, ' | default 300') + S('Theme', 'theme', 'choice Cozy, Dark', 'Dark') + S('Same', 'same', 'number', 5, ' | default 5') + S('Old', 'gone', 'text', 'x') + S('Big', 'big', 'number 1-900', 900) + S('Mood', 'mood', 'choice Sad, Glad', 'Sad')));
    const b = preset(P('new', S('Theme', 'theme', 'choice Cozy, Dark, Slow', 'Cozy') + S('Reply length', 'len', 'number 50-1000', 350, ' | default 350') + S('Same', 'same', 'number', 7, ' | default 7') + S('Big', 'big', 'number 1-100', 50) + S('Mood', 'mood', 'choice Happy, Angry', 'Happy') + 'text'));
    const before = JSON.stringify(b), r = carryOver(a, b);
    assert.equal(JSON.stringify(b), before); // (only says it)
    const done = carry(a, b);
    assert.deepEqual(done.values, { theme: 'Dark', len: '450', same: '7', big: '50', mood: 'Happy' });
    assert.deepEqual(r.kept.map(({ label, value }) => ({ label, value })), [{ label: 'Reply length', value: '450' }, { label: 'Theme', value: 'Dark' }]);
    assert.deepEqual(r.lost, [{ label: 'Big', value: '900' }, { label: 'Mood', value: 'Sad' }]);
    assert.deepEqual(carryOver(a, preset(P('x', 'nothing'))), { contents: new Map(), enabled: new Map(), kept: [], lost: [] });
    for (const bad of [null, {}, { prompts: 5, order: 'x' }]) assert.deepEqual(carryOver(bad, b).kept, []);
});

test('the choice of a prompt goes along, also with a line added by the user', () => {
    const a = show(old(), 'tense', 'len', 'cot'); a.order[1].enabled = false; a.order[2].enabled = true; a.prompts[0].content = writeSetting(a.prompts[0].content, 'len', '700').content;
    const b = old(); b.prompts[2] = { ...b.prompts[2], identifier: 'now-2' }; b.order[2].identifier = 'now-2'; // (another id, the same name)
    const r = carry(a, b);
    assert.deepEqual(r.values, { tense: 'now-2', cot: '', len: '700' });
    assert.deepEqual(r.kept.map(({ label, value }) => ({ label, value })), [{ label: 'Tense', value: '├ Present' }, { label: 'Len', value: '700' }]);
    // the prompt is gone: the new version's own choice stays
    const c = old(); c.prompts.splice(2, 1); c.order.splice(2, 1); const q = carry(a, c);
    assert.equal(q.values.tense, 'past'); assert.deepEqual(q.lost, [{ label: 'Tense', value: '├ Present' }]);
});

test('that line is only added where it changes nothing', () => {
    const got = (use, ...more) => { const q = preset(P('top', 'Be nice.'), ...more, P('one', '{{setvar::x::1}}', false), P('two', '{{setvar::x::2}}', false), P('b', use)); return offers(q.prompts, q.order).length; };
    assert.equal(got('{{getvar::x}}'), 1);
    // it counts, asks whether it is set, or has a value for "not set"
    for (const use of ['{{addvar::x::1}}{{getvar::x}}', '{{incvar::x}} {{getvar::x}}', '{{ decvar::x }}{{getvar::x}}', '{{#if {{hasvar::x}}}}a{{else}}b{{/if}}{{getvar::x}}', '{{varexists::x}}{{getvar::x}}', '{{deletevar::x}}{{getvar::x}}', '{{getvar::x}}{{setvarkey::x::a::1}}', '{{.x ?? third person}}', '{{.x ??= y}}{{getvar::x}}', '{{.x || y}}', '{{.x++}}{{getvar::x}}', '{{.x += 1}}{{getvar::x}}', '{{.x = 4}}{{getvar::x}}', '{{getvar::x}}{{random::{{setvar::x::5}}::b}}']) assert.equal(got(use), 0, use);
    // read before it is filled: the value of the last reply is wanted; one that is sent only now and then sets it
    assert.equal(got('{{getvar::x}}', P('early', 'Last: {{getvar::x}}')), 0);
    const q = preset(P('top', 'Be nice.'), P('go', '{{setvar::x::on}}'), P('one', '{{setvar::x::1}}', false), P('b', '{{getvar::x}}')); q.prompts[1].injection_trigger = ['continue']; assert.deepEqual(offers(q.prompts, q.order), []);
    // it goes into a prompt that is always sent
    const w = preset(P('some', 'Only now and then.'), P('top', 'Be nice.'), P('one', '{{setvar::x::1}}', false), P('b', '{{getvar::x}}')); w.prompts[0].injection_trigger = ['normal']; assert.equal(offers(w.prompts, w.order)[0].prompt, 'top');
    // the prompt with the line was switched off: another one can have it
    const h = show(preset(P('top', 'Be nice.'), P('next', 'Be kind.'), P('one', '{{setvar::x::1}}', false), P('b', '{{getvar::x}}')), 'x'); h.order[0].enabled = false;
    assert.deepEqual(read(h), []); assert.deepEqual(offers(h.prompts, h.order).map(o => [o.prompt, o.shown]), [['next', false]]);
});

test('what is offered can be switched without switching something else', () => {
    const names = (...list) => { const q = preset(P('r', '{{setvar::x::}}{{setvar::y::}}'), ...list, P('b', '{{getvar::x}}{{getvar::y}}')); return offers(q.prompts, q.order).map(o => o.name); };
    assert.deepEqual(names(P('c', '{{setvar::x::1}}{{setvar::y::1}}'), P('d', '{{setvar::x::2}}'), P('e', '{{setvar::y::2}}')), []);
    assert.deepEqual(names(P('c', '{{setvar::x::1}}{{setvar::y::1}}'), P('d', '{{setvar::x::2}}')), ['x']); // y belongs to one choice of x
    assert.deepEqual(names(P('c', 'Rules. {{setvar::x::1}} {{getvar::x}} {{setvar::x::2}}')), []); // one prompt, several values: not on / off
    const main = preset(P('r', '{{setvar::x::}}'), P('main', 'Write. {{setvar::x::1}}'), P('b', '{{getvar::x}}')); main.prompts[1].system_prompt = true; assert.deepEqual(offers(main.prompts, main.order), []);
});

test('what is shown can always be taken out again', () => {
    for (const v of ['long '.repeat(20).trim(), '', 'Bob: {{getvar::z}}']) {
        const p = show(old(), 'who'); p.prompts[0].content = writeSetting(p.prompts[0].content, 'who', v).content;
        const o = offers(p.prompts, p.order).find(x => x.name === 'who'); assert.ok(o?.shown, v); assert.equal(o.prompt, 'init');
        assert.doesNotMatch(hideSetting(p.prompts[0].content, 'who'), /@setting/);
    }
    const p = show(old(), 'tense'); p.prompts = p.prompts.filter(x => !['past', 'now'].includes(x.identifier)); assert.ok(offers(p.prompts, p.order).find(x => x.name === 'tense')?.shown);
});

test('by itself only what the user changed is kept', () => {
    const v = (len, who) => preset(P('s', S('Length', 'len', 'number', len) + S('Who', 'who', 'text', who) + S('Known', 'known', 'number', 9, ' | default 5')), P('b', '{{getvar::len}}'));
    const a = v(300, 'Write as {{char}}.'), b = v(500, 'Write only as {{char}}.'), labels = r => r.kept.map(k => k.label), mine = m => (name, value) => m[name] === value;
    b.prompts[0].content = b.prompts[0].content.replace('::9}}', '::7}}');
    assert.deepEqual(labels(carryOver(a, b)), ['Length', 'Who', 'Known']);
    assert.deepEqual(labels(carryOver(a, b, { mine: mine({}) })), ['Known']); // the maker said where it starts
    assert.deepEqual(labels(carryOver(a, b, { mine: mine({ len: '300', who: 'something else' }) })), ['Length', 'Known']);
    const p = show(old(), 'tense', 'cot'), q = old(); q.order[1].enabled = false; q.order[2].enabled = true;
    const r = carryOver(p, q, { mine: mine({}) }); assert.deepEqual([r.kept, r.enabled.size, r.contents.size], [[], 0, 1]); // the line goes along, the choice of the new version stays
    assert.deepEqual(labels(carryOver(p, q, { mine: mine({ tense: 'past' }) })), ['Tense']);
    assert.deepEqual(carryOver(p, q).kept.map(k => [k.name, k.raw]), [['tense', 'past']]);
});

test('a value stays only where it means the same', () => {
    const one = (kind, v) => preset(P('s', S('X', 'x', kind, v)), P('b', '{{getvar::x}}')), go = (k1, v1, k2, v2) => { const r = carryOver(one(k1, v1), one(k2, v2)); return r.kept.length ? r.kept[0].value : r.lost.map(l => l.value).join(); };
    const lost = (...x) => { const r = carryOver(one(x[0], x[1]), one(x[2], x[3])); assert.equal(r.kept.length, 0, x.join()); assert.equal(r.lost.length, 1, x.join()); };
    lost('number', 300, 'switch', 'off'); lost('text', 'a poet', 'switch', 'off'); lost('switch', 'off', 'text', 'A novelist');
    assert.equal(go('number', 300, 'text', 'long'), '300'); assert.equal(go('text', 'Dark', 'choice Cozy, Dark', 'Cozy'), 'Dark');
});

test('which preset was the version before', () => {
    const all = ['Celia 4.3', 'Celia v4.4', 'Celia Mini 4.4', 'Other', 'Default', '4.4'];
    assert.deepEqual(previousPreset('Celia 4.5', all), ['Celia v4.4', 'Celia 4.3']);
    assert.deepEqual(previousPreset('celia_v5 (1)', all), ['Celia v4.4', 'Celia 4.3']);
    assert.deepEqual(previousPreset('Celia V4.4', all), ['Celia v4.4', 'Celia 4.3']);
    assert.deepEqual(previousPreset('Other', all), ['Other']);
    assert.deepEqual(previousPreset('5.0', all), []);
    assert.deepEqual(previousPreset('Marinara 70B', ['Marinara 8B', 'Marinara 70B v2']), ['Marinara 70B v2']); // (the size of a model)
    assert.deepEqual(previousPreset('Celia 4.10', ['Celia 4.9', 'Celia 4.2']), ['Celia 4.9', 'Celia 4.2']);
});

test('huge and broken presets are read fast', () => {
    for (const t of ['{{setvar::', '{{setvar::a::', '{{setvar::a}}', '{{setvar::a::{{', `{{setvar::${' '.repeat(3000)}`, '{{// @setting A | prompts }}{{setvar::a::}}', '{{setvar::a::b}}{{getvar::a}}']) {
        const text = t.repeat(Math.ceil(200000 / t.length)), p = preset(P('a', text), P('b', text), P('c', text)), t0 = performance.now();
        const o = offers(p.prompts, p.order); read(p); carryOver(p, p); if (o[0]) showSetting(text, o[0]); hideSetting(text, 'a');
        assert.ok(performance.now() - t0 < 700, `${t.slice(0, 30)} ${performance.now() - t0}`);
    }
    const many = preset(P('r', Array.from({ length: 300 }, (_, i) => `{{setvar::v${i}::}}`).join('')), ...Array.from({ length: 300 }, (_, i) => P(`p${i}`, `{{setvar::v${i}::${'word '.repeat(150)}}} {{getvar::v${i}}}`))), t0 = performance.now();
    assert.equal(offers(many.prompts, many.order).length, 300); assert.ok(performance.now() - t0 < 200, String(performance.now() - t0));
});
