// Prompts in the clipboard: into this preset, into another one, into a text editor (shared/promptclip.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { toClip, readClip, pastePrompts, pasteText, bring } from '../../shared/promptclip.js';
import { KEY, versionsIn } from '../../shared/promptversions.js';
import { linksIn } from '../../shared/promptregex.js';
import { follow, regexesOf } from '../../shared/versionregex.js';

const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const P = (id, name, content = `${name} text`, more = {}) => ({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false, ...more });
const X = (id, tag, more = {}) => ({ id, scriptName: `R ${id}`, findRegex: `/<${tag}>/g`, replaceString: id, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, ...more });
const state = (prompts, order, extensions) => freeze({ prompts, order: order.map(id => ({ identifier: id.replace('-', ''), enabled: id[0] !== '-' })), ...(extensions ? { extensions } : {}) });
let n = 0; const newId = () => `new-${++n}`, fixed = p => ['main', 'nsfw'].includes(p.identifier), orderOf = r => r.order.map(o => (o.enabled ? '' : '-') + o.identifier).join(' '), names = r => r.prompts.map(p => p.name).join('|');
const HERE = state([P('main', 'Main', 'main', { system_prompt: true }), P('a', 'Style', 'Write <sty>', { injection_position: 1, injection_depth: 3 }), P('b', 'Status', 'End with <mood>'), { identifier: 'chat', name: 'Chat', marker: true, system_prompt: true }], ['main', 'a', '-b', 'chat'], { regex_scripts: [X('ra', 'sty'), X('rb', 'mood'), X('own', 'sty', { disabled: true, replaceString: 'own' }), X('free', 'zzz')], st_desktop_regex: { links: { ra: ['a'], own: ['a'] } }, [KEY]: { a: { on: 'v1', list: [{ id: 'v1', name: 'One', regexes: ['ra'] }, { id: 'v2', name: 'Two', regexes: ['own'], body: { role: 'system', content: 'Two <sty>' } }] } } });
const clip = (ids, more) => toClip(HERE, ids, { mark: 'M', ...more }), read = (c, mark = 'M') => readClip(c.data, mark);

test('for other programs: names and texts, in the order of the list', () => {
    assert.equal(clip(['b', 'a']).text, 'Style\n\nWrite <sty>\n\n\nStatus\n\nEnd with <mood>'); assert.equal(clip(['chat']), null); assert.equal(clip(['nobody']), null); assert.equal(clip(['chat', 'b']).n, 1);
});
test('into another preset: settings, on or off, versions and regexes come along; a free id is kept', () => {
    n = 0; const there = state([P('main', 'Main', 'other', { system_prompt: true }), P('z', 'Last')], ['main', 'z']), r = pastePrompts(there, read(clip(['a', 'b'])), { after: 'main', newId, fixed });
    assert.equal(orderOf(r), 'main a -b z'); assert.deepEqual(r.ids, ['a', 'b']); assert.equal(r.prompts.find(p => p.identifier === 'a').injection_depth, 3); assert.equal(there.prompts.length, 2);
    const v = versionsIn(r.extensions, r.prompts).a; assert.deepEqual(v.list.map(x => [x.name, regexesOf(x)]), [['One', ['ra']], ['Two', ['own']]]); assert.deepEqual(r.extensions.regex_scripts.map(s => `${s.id}${s.disabled ? ' off' : ''}`), ['ra', 'rb', 'own off']); assert.deepEqual({ ...linksIn(r.extensions, r.extensions.regex_scripts, r.prompts) }, { ra: ['a'], own: ['a'] }); assert.equal(r.regexes, 3); assert.equal(r.first, true);
});
test('into the same preset: new ids and names, attached regexes are for both, those of a version are copied', () => {
    n = 0; const r = pastePrompts(HERE, read(clip(['a', 'b'])), { after: 'b', newId, fixed }); assert.equal(orderOf(r), `main a -b ${r.ids[0]} -${r.ids[1]} chat`); assert.equal(names(r), 'Main|Style|Status|Chat|Style (copy)|Status (copy)');
    const l = linksIn(r.extensions, r.extensions.regex_scripts, r.prompts), mine = versionsIn(r.extensions, r.prompts)[r.ids[0]]; assert.deepEqual(l.ra, ['a']); assert.equal(mine.list.every(v => regexesOf(v).length === 1 && l[regexesOf(v)[0]].join() === r.ids[0]), true); assert.deepEqual(versionsIn(r.extensions, r.prompts).a, versionsIn(HERE.extensions, HERE.prompts).a);
    // switching one leaves the other alone
    const rec = versionsIn(r.extensions, r.prompts)[r.ids[0]], e = follow(r.extensions, r.ids[0], rec, { on: 'v2', list: rec.list.map(v => (v.id === 'v1' ? { ...v, body: { content: 'x' } } : { id: v.id, name: v.name, regexes: v.regexes })) }); assert.equal(e.regex_scripts.find(s => s.id === 'ra').disabled, false);
});
test('cut and pasted again: the same prompt', () => {
    const cut = { ...HERE, prompts: HERE.prompts.filter(p => p.identifier !== 'b'), order: HERE.order.filter(o => o.identifier !== 'b') }, r = pastePrompts(cut, read(clip(['b'])), { after: 'chat', newId, fixed }); assert.deepEqual(r.ids, ['b']); assert.equal(r.prompts.at(-1).name, 'Status'); assert.equal(orderOf(r), 'main a chat -b'); assert.equal(r.regexes, 0);
});
test('SillyTavern\'s own prompt becomes an ordinary one', () => {
    n = 0; const r = pastePrompts(state([P('x', 'X')], ['x']), read(clip(['main'])), { after: 'nobody', newId, fixed }); assert.equal(r.ids[0], 'new-1'); assert.equal(r.prompts.at(-1).system_prompt, false); assert.equal(orderOf(r), 'x new-1');
});
test('only what this SillyTavern put there is more than text', () => {
    const c = clip(['a']); assert.equal(read(c, 'other'), null); assert.equal(read(c, ''), null); assert.equal(readClip('', 'M'), null); assert.equal(readClip('{', 'M'), null); assert.equal(readClip('null', 'M'), null);
    for (const bad of [{ prompts: 'x' }, { prompts: [] }, { prompts: [null, 3, { prompt: 5 }] }, { v: 9 }]) assert.equal(readClip(JSON.stringify({ ...JSON.parse(c.data), ...bad }), 'M'), null, JSON.stringify(bad));
    const odd = readClip(JSON.stringify({ ...JSON.parse(c.data), regexes: { a: 1 }, links: [], versions: null }), 'M'), r = pastePrompts(HERE, odd, { after: 'a', newId, fixed }); assert.equal(r.ids.length, 1);
});
test('regexes nobody allowed come switched off, also those of a version that waits', () => {
    n = 0; const there = state([P('z', 'Last')], ['z'], { regex_scripts: [X('zz', 'other')] }), r = pastePrompts(there, read(clip(['a', 'b'])), { after: 'z', newId, fixed, quiet: true }); assert.deepEqual(r.extensions.regex_scripts.filter(s => !s.disabled).map(s => s.id), ['zz']); const rec = versionsIn(r.extensions, r.prompts).a; assert.deepEqual(rec.list[1].off, rec.list[1].regexes); assert.equal(r.regexes, 3);
});
test('one that is in the preset but not in its list can be copied', () => { const c = toClip({ ...HERE, order: HERE.order.filter(o => o.identifier !== 'b') }, ['b'], { mark: 'M' }); assert.equal(c.n, 1); assert.equal(read(c).prompts[0].on, false); });
test('text from elsewhere: a new prompt', () => {
    n = 0; const r = pasteText(HERE, '\r\nBe kind.\r\nAlways.\n', { after: 'main', newId }); assert.equal(orderOf(r), 'main new-1 a -b chat'); assert.deepEqual(r.prompts.at(-1), { identifier: 'new-1', name: 'New prompt', role: 'system', content: 'Be kind.\nAlways.', system_prompt: false, marker: false }); assert.equal(pasteText(HERE, '  \n ', { after: 'main', newId }), null); assert.equal(r.extensions, HERE.extensions);
});
test('copied twice into a preset: each copy has the regexes of its versions for itself', () => {
    n = 0; const there = state([P('z', 'Last')], ['z']), one = pastePrompts(there, read(clip(['a'])), { after: 'z', newId, fixed }), two = pastePrompts(one, read(clip(['a'])), { after: 'z', newId, fixed }), l = linksIn(two.extensions, two.extensions.regex_scripts, two.prompts); assert.equal(Object.values(l).every(x => x.length === 1), true); assert.equal(two.extensions.regex_scripts.length, 4); assert.equal(one.first, true); assert.equal(two.first, false);
});
test('the copy dialog uses the same: over an older one its regex is replaced', () => {
    n = 0; const there = { prompts: [P('a', 'Style', 'new')], order: [{ identifier: 'a', enabled: true }], extensions: { regex_scripts: [{ ...X('ra', 'sty'), replaceString: 'old' }] } }, r = bring(there, { regexes: [X('ra', 'sty')], links: { ra: ['a'] }, versions: {} }, new Map([['a', 'a']]), { newId, replace: true }); assert.deepEqual(r.extensions.regex_scripts.map(s => s.replaceString), ['ra']); assert.equal(r.added, 1);
});
