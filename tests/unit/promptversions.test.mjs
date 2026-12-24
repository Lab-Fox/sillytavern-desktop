// Versions of a prompt (shared/promptversions.js): the chosen one is the prompt itself, the others wait in the preset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, FIRST, bodyOf, versionsIn, withVersion, addVersion, switchTo, stepTo, renameVersion, removeVersion, asItCame, versionText, asPrompt, lostVariables, versionChange } from '../../shared/promptversions.js';
import { analyzePromptMacros } from '../../shared/promptgraph.js';

const P = (more = {}) => ({ identifier: 'style', name: 'Writing style', role: 'system', content: 'Long text.', system_prompt: false, marker: false, injection_position: 1, injection_depth: 2, ...more });
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const read = (raw, prompts = [P()]) => versionsIn({ [KEY]: raw }, prompts);
const two = () => addVersion(freeze(P()), null, { id: 'b' });

test('a new version: the text stays, the one before waits under "Original"', () => {
    const rec = two();
    assert.deepEqual(rec, { on: 'b', list: [{ id: FIRST, name: 'Original', body: { role: 'system', content: 'Long text.', injection_position: 1, injection_depth: 2 } }, { id: 'b', name: 'Version 2' }] });
    const three = addVersion(P({ content: 'Changed.' }), freeze(rec), { id: 'c' });
    assert.equal(three.on, 'c'); assert.deepEqual(three.list.map(v => v.name), ['Original', 'Version 2', 'Version 3']); assert.equal(three.list[1].body.content, 'Changed.');
    assert.equal(addVersion(P(), renameVersion(three, 'b', 'Version 4'), { id: 'd' }).list.at(-1).name, 'Version 5');
});

test('what belongs to the row stays with it: id, name, on or off, whose it is', () => {
    assert.deepEqual(Object.keys(bodyOf(P({ enabled: false, forbid_overrides: true }))).sort(), ['content', 'forbid_overrides', 'injection_depth', 'injection_position', 'role']);
    const rec = two(), main = P({ identifier: 'main', name: 'New name', system_prompt: true, enabled: true, content: 'Short.', role: 'user', injection_trigger: ['normal'] });
    const r = switchTo(freeze(main), freeze(rec), FIRST);
    assert.deepEqual(r.prompt, { identifier: 'main', name: 'New name', system_prompt: true, marker: false, enabled: true, role: 'system', content: 'Long text.', injection_position: 1, injection_depth: 2 });
    assert.equal(r.record.on, FIRST); assert.ok(!('body' in r.record.list[0])); assert.deepEqual(r.record.list[1].body.injection_trigger, ['normal']);
});

test('there and back again gives the same', () => {
    const p = P({ content: 'Mine.', injection_trigger: ['swipe'] }), a = switchTo(p, two(), FIRST), b = switchTo(a.prompt, a.record, 'b');
    assert.deepEqual(b.prompt, p); assert.deepEqual(b.record, two());
    assert.equal(switchTo(p, two(), 'b'), null); assert.equal(switchTo(p, two(), 'nobody'), null); assert.equal(switchTo(p, null, 'b'), null);
});

test('a version never brings another id, name or kind with it', () => {
    const rec = { on: 'b', list: [{ id: 'a', name: 'A', body: { content: 'x', identifier: 'main', name: 'Evil', marker: true, system_prompt: true, enabled: false } }, { id: 'b', name: 'B' }] };
    const { prompt } = switchTo(P(), read({ style: rec }).style, 'a');
    assert.deepEqual(prompt, { identifier: 'style', name: 'Writing style', marker: false, system_prompt: false, content: 'x' });
});

test('the next and the one before go round', () => {
    const rec = addVersion(P(), two(), { id: 'c' });
    assert.deepEqual([stepTo(rec, 1), stepTo(rec, -1), stepTo(null, 1)], [FIRST, 'b', null]);
});

test('its name', () => {
    assert.equal(renameVersion(freeze(two()), 'b', '  My taste ').list[1].name, 'My taste');
    assert.equal(renameVersion(two(), 'b', '   ').list[1].name, 'Version 2');
});

test('deleting: another one, the shown one, and the last but one', () => {
    const three = addVersion(P({ content: 'Two.' }), two(), { id: 'c' }), p = P({ content: 'Three.' });
    const other = removeVersion(p, freeze(three), FIRST); assert.equal(other.prompt, p); assert.deepEqual(other.record.list.map(v => v.id), ['b', 'c']);
    const shown = removeVersion(p, three, 'c'); assert.equal(shown.prompt.content, 'Two.'); assert.equal(shown.record.on, 'b'); assert.equal(shown.record.list.length, 2);
    const last = removeVersion(P({ content: 'Mine.' }), two(), 'b'); assert.equal(last.prompt.content, 'Long text.'); assert.equal(last.record, null);
    assert.equal(removeVersion(p, three, 'nobody'), null);
});

test('its text, without switching; and as a prompt of its own', () => {
    const p = P({ content: 'Mine.' });
    assert.equal(versionText(p, two(), FIRST), 'Long text.'); assert.equal(versionText(p, two(), 'b'), 'Mine.');
    assert.deepEqual(asPrompt(p, two(), FIRST, 'new'), { identifier: 'new', name: 'Writing style (Original)', system_prompt: false, marker: false, role: 'system', content: 'Long text.', injection_position: 1, injection_depth: 2 });
});

test('kept in the preset next to what others keep there', () => {
    const ext = freeze({ regex_scripts: [1], [KEY]: { gone: { on: 'x', list: [{ id: 'x' }, { id: 'y', name: 'Y', body: { content: 'kept' } }] } } });
    const next = withVersion(ext, 'style', two());
    assert.deepEqual(next.regex_scripts, [1]); assert.deepEqual(next[KEY].gone, ext[KEY].gone); assert.deepEqual(next[KEY].style, two());
    assert.deepEqual(withVersion(next, 'style', null), ext);
    assert.deepEqual(withVersion({ [KEY]: { style: two() }, a: 1 }, 'style', null), { a: 1 });
    assert.deepEqual(withVersion(undefined, 'style', two()), { [KEY]: { style: two() } });
});

test('versions of prompts that are gone, and of entries SillyTavern fills in, are not shown', () => {
    assert.deepEqual(Object.keys(read({ style: two(), gone: two() })), ['style']);
    assert.deepEqual(Object.keys(read({ style: two() }, [P({ marker: true })])), []);
});

test('damaged data does no harm', () => {
    for (const raw of [null, 7, 'x', [], [two()], { style: null }, { style: [] }, { style: { on: 'b' } }, { style: { on: 'b', list: 'x' } }, { style: { on: 'b', list: [{ id: 'b', name: 'B' }] } }, { style: { on: 'b', list: [null, 3, { id: 'b' }, { id: 'c' }, { id: 5, body: {} }, { id: 'd', body: { content: 4 } }] } }]) assert.deepEqual(Object.keys(read(raw)), [], JSON.stringify(raw));
    assert.deepEqual(Object.keys(versionsIn(undefined, undefined)), []); assert.deepEqual(Object.keys(versionsIn({ [KEY]: { style: two() } }, [null, {}, P()])), ['style']);
});

test('nobody knows which one is shown: the shown text counts as one more', () => {
    const rec = read({ style: { on: 'lost', list: [{ id: 'a', name: 'A', body: { content: 'one' } }, { id: 'b', name: 'B', body: { content: 'two' } }] } }).style;
    assert.equal(rec.list.length, 3); assert.equal(rec.list.find(v => v.id === rec.on).body, undefined); assert.equal(switchTo(P(), rec, 'a').record.list.at(-1).body.content, 'Long text.');
});

test('what could not be read stays in the preset when the versions are changed', () => {
    const junk = [{ id: 'z', body: { content: 4 } }, { id: 'a', name: 'Same id', body: { content: 'second' } }], raw = { style: { on: 'b', later: true, list: [{ id: 'a', name: 'A', body: { content: 'one' }, regexes: ['r'] }, junk[0], { id: 'b', name: 'B' }, junk[1]] } }, rec = read(raw).style;
    assert.deepEqual(rec.list.map(v => v.name), ['A', 'B']); assert.deepEqual(rec.list[0].regexes, ['r']);
    const out = withVersion({ [KEY]: raw }, 'style', switchTo(P(), rec, 'a').record)[KEY].style;
    assert.equal(out.later, true); assert.equal(out.on, 'a'); assert.deepEqual(out.list.slice(2), junk); assert.deepEqual(out.list[0].regexes, ['r']);
    assert.deepEqual(withVersion({ [KEY]: raw }, 'style', null)[KEY].style.list, junk);
});

test('ids like __proto__ are only ids', () => {
    const p = P({ identifier: '__proto__' }), ext = withVersion({}, '__proto__', two());
    assert.equal(versionsIn(JSON.parse(JSON.stringify(ext)), [p])['__proto__']?.on, 'b'); assert.equal({}.on, undefined);
});

test('a variable others read and the new version no longer sets', () => {
    const others = [{ content: 'Write {{getvar::len}} words, {{getvar::mood}}.' }, { content: '{{getvar::own}}' }], was = '{{setvar::len::300}}{{setvar::unread::1}}{{setvar::mood::dark}}';
    assert.deepEqual(lostVariables(was, '{{setvar::mood::light}}', others, analyzePromptMacros), ['len']);
    assert.deepEqual(lostVariables(was, was, others, analyzePromptMacros), []); assert.deepEqual(lostVariables(was, '', [...others, { content: '{{setvar::len::5}}' }], analyzePromptMacros), ['mood']);
});

test('there and back: the fields of the prompt stand in their old order, wherever its name and id are', () => {
    const p = freeze({ name: 'Writing style', system_prompt: false, role: 'system', content: 'Long text.', identifier: 'style', injection_position: 1, enabled: true, injection_depth: 2 });
    const there = switchTo({ ...p, content: 'Mine.' }, addVersion(p, null, { id: 'b' }), FIRST), back = switchTo(there.prompt, there.record, 'b');
    assert.equal(JSON.stringify(there.prompt), JSON.stringify(p)); assert.equal(JSON.stringify(back.prompt), JSON.stringify({ ...p, content: 'Mine.' }));
    // (fields only one of them has: none is lost, none stays behind)
    const more = switchTo({ ...p, injection_trigger: ['normal'] }, addVersion(p, null, { id: 'b' }), FIRST);
    assert.equal(JSON.stringify(more.prompt), JSON.stringify(p)); assert.deepEqual(switchTo(more.prompt, more.record, 'b').prompt, { ...p, injection_trigger: ['normal'] });
});

test('as it came: shown again, what there was waits as a version', () => {
    const came = freeze({ identifier: 'style', name: 'Old name', role: 'system', content: 'As the maker wrote it.' }), same = (a, b) => a.content === b.content, now = freeze(P({ content: 'Mine.' }));
    const r = asItCame(now, null, came, { id: 'n', same });
    assert.equal(r.prompt.content, 'As the maker wrote it.'); assert.equal(r.prompt.name, 'Writing style'); assert.deepEqual(r.record.list.map(v => [v.name, v.body?.content]), [['Original', undefined], ['Version 2', 'Mine.']]); assert.equal(r.record.on, FIRST);
    assert.equal(asItCame({ ...now, content: came.content }, null, came, { id: 'n', same }), null);
    assert.equal(switchTo(r.prompt, r.record, 'n').prompt.content, 'Mine.');
    // (it waits already: that one is chosen, no second one)
    const rec = freeze({ on: 'b', list: [{ id: FIRST, name: 'Original', body: { role: 'system', content: 'As the maker wrote it.' } }, { id: 'b', name: 'My taste' }] }), again = asItCame(now, rec, came, { id: 'n', same });
    assert.equal(again.record.on, FIRST); assert.equal(again.record.list.length, 2); assert.equal(again.record.list[1].body.content, 'Mine.');
    // (the original was changed: one more)
    const third = asItCame(now, { ...rec, list: [{ ...rec.list[0], body: { content: 'Changed' } }, rec.list[1]] }, came, { id: 'n', same }); assert.deepEqual(third.record.list.map(v => v.name), ['Original', 'My taste', 'As it came']); assert.equal(third.record.on, 'n'); assert.equal(third.record.list[1].body.content, 'Mine.');
});

test('what changed since saving, in words', () => {
    const rec = two(), three = addVersion(P(), rec, { id: 'c' });
    assert.equal(versionChange(rec, rec), ''); assert.equal(versionChange(undefined, null), ''); assert.equal(versionChange(null, rec), 'new version');
    assert.equal(versionChange(rec, switchTo(P(), rec, FIRST).record), 'now Original'); assert.equal(versionChange(rec, three), 'new version'); assert.equal(versionChange(three, rec), 'version deleted');
    assert.equal(versionChange(rec, null), 'version deleted'); assert.equal(versionChange(rec, renameVersion(rec, 'b', 'Mine')), 'version renamed');
});

test('everything keeps its place in the preset (a changed order looks like an unsaved change)', () => {
    const ext = { a: 1, [KEY]: { one: two(), style: two(), last: two() }, z: 1 }, keys = o => Object.keys(o).join();
    const next = withVersion(ext, 'style', addVersion(P(), two(), { id: 'c' }));
    assert.equal(keys(next), keys(ext)); assert.equal(keys(next[KEY]), 'one,style,last');
    assert.equal(JSON.stringify(withVersion(next, 'style', two())), JSON.stringify(ext));
    assert.equal(JSON.stringify(withVersion({ [KEY]: { odd: null, style: two() } }, 'style', two())), JSON.stringify({ [KEY]: { odd: null, style: two() } }));
    assert.deepEqual(withVersion({ [KEY]: { odd: null, style: two() } }, 'style', null), { [KEY]: { odd: null } });
});
