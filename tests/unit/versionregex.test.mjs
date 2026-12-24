// Regexes that are only for one version of a prompt, and several prompts put into one (shared/versionregex.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { follow, only, everyone, dropped, release, apart, joined, joinedLike, carried, applied, onlyShown, pruned, countWaiting, regexesOf, shortNames, whyNotJoined, arrive, orphaned, double } from '../../shared/versionregex.js';
import { KEY, FIRST, versionsIn, addVersion, switchTo, asItCame } from '../../shared/promptversions.js';
import { asMeant, baseOf, carryRegexes, linksIn } from '../../shared/promptregex.js';

const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; }, copy = x => JSON.parse(JSON.stringify(x));
const P = (id, name, content = `${name} text`, more = {}) => ({ identifier: id, name, role: 'system', content, system_prompt: false, marker: false, ...more });
const X = (id, find = '<thoughts>', more = {}) => ({ id, scriptName: `R ${id}`, findRegex: `/${find}([\\s\\S]*?)${find.replace('<', '<\\/')}/g`, replaceString: `<b>${id}</b>`, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, ...more });
let n = 0;
const newId = () => `new-${++n}`;
// A preset with one prompt "a" in versions: { id: { regexes, off } }, the chosen one first named in on
const versions = (on, list, id = 'a') => ({ [id]: { on, list: Object.entries(list).map(([v, more]) => ({ id: v, name: v, ...more, ...(v === on ? {} : { body: { role: 'system', content: `text ${v}` } }) })) } });
const ext = (scripts, recs, links = Object.fromEntries(scripts.map(s => [s.id, ['a']]))) => freeze({ regex_scripts: scripts, st_desktop_regex: { links }, [KEY]: recs });
const A = freeze([P('a', 'Thoughts', 'text v1')]);
const on = e => e.regex_scripts.filter(s => !s.disabled).map(s => s.id).join(), rec = (e, id = 'a', prompts = A) => versionsIn(e, prompts)[id];
const lists = (e, id = 'a', prompts = A) => rec(e, id, prompts).list.map(v => `${v.id === rec(e, id, prompts).on ? '*' : ''}${v.id}:${regexesOf(v).join('+')}${v.off ? `-${v.off.join('+')}` : ''}`).join(' ');
const go = (e, to, prompts = A, id = 'a') => { const r = rec(e, id, prompts), s = switchTo(prompts.find(p => p.identifier === id), r, to); return follow(e, id, r, s.record); };

// ---- Switching ----
test('a switch: its regexes go on, those of the other one off, and back to the letter', () => {
    const e = ext([X('r1'), X('r2', '<thoughts>', { disabled: true }), X('all', '<status>')], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } }));
    const there = go(e, 'v2'); assert.equal(on(there), 'r2,all'); assert.equal(lists(there), 'v1:r1 *v2:r2');
    const back = go(there, 'v1'); assert.equal(on(back), 'r1,all'); assert.equal(JSON.stringify(back.regex_scripts), JSON.stringify(e.regex_scripts));
    assert.equal(JSON.stringify(go(go(back, 'v2'), 'v1')), JSON.stringify(back)); assert.equal(e.regex_scripts[1].disabled, true);
});
test('it stays on when no other one handles its format: old messages need it', () => {
    const e = ext([X('r1'), X('plain', 'delve', { findRegex: '/delve/g' })], versions('v1', { v1: { regexes: ['r1', 'plain'] }, v2: {} }));
    assert.equal(on(go(e, 'v2')), 'r1'); assert.equal(on(go(go(e, 'v2'), 'v1')), 'r1,plain');
    // (two of one version for one format, as makers have them for a tag's begin and end: both)
    assert.equal(on(go(ext([X('r1'), X('r1b')], versions('v1', { v1: { regexes: ['r1', 'r1b'] }, v2: {} })), 'v2')), 'r1,r1b');
    // three: the last one that handled it stays, and goes when another one comes
    const three = ext([X('r1'), X('r2', '<thoughts>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] }, v3: {} })), third = go(go(three, 'v2'), 'v3');
    assert.equal(on(third), 'r2'); assert.equal(on(go(third, 'v1')), 'r1');
});
test('one for all versions counts only when it works at the same place', () => {
    const shared = more => ext([X('r1'), X('all', '<thoughts>', more)], versions('v1', { v1: { regexes: ['r1'] }, v2: {} }));
    assert.equal(on(go(shared({}), 'v2')), 'all'); assert.equal(on(go(shared({ markdownOnly: false, promptOnly: true }), 'v2')), 'r1,all'); assert.equal(on(go(shared({ markdownOnly: false }), 'v2')), 'all'); assert.equal(on(go(shared({ disabled: true }), 'v2')), 'r1');
});
test('one the user had off stays off when its version comes back', () => {
    const e = ext([X('r1', '<thoughts>', { disabled: true }), X('r2', '<thoughts>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } }));
    const there = go(e, 'v2'); assert.equal(on(there), 'r2'); assert.equal(lists(there), 'v1:r1-r1 *v2:r2'); const back = go(there, 'v1'); assert.equal(on(back), ''); assert.equal(lists(back), '*v1:r1 v2:r2');
    // (its own one is off on purpose: that of the other version doesn't come in its place)
    assert.equal(on(go(ext([X('r1'), X('r2', '<thoughts>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'], off: ['r2'] } })), 'v2')), '');
});
test('one that is for two of three stays as it is between those two', () => {
    const e = ext([X('r1', '<thoughts>', { disabled: true }), X('r3', '<thoughts>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r1'] }, v3: { regexes: ['r3'] } }));
    const two = go(e, 'v2'); assert.equal(on(two), ''); assert.equal(on(go(go(two, 'v3'), 'v2')), '');
});
test('without regexes, or without a list, a switch is only a switch', () => {
    for (const e of [{ [KEY]: versions('v1', { v1: {}, v2: {} }) }, { regex_scripts: null, [KEY]: versions('v1', { v1: { regexes: 'x' }, v2: { regexes: [4, 'gone'] } }) }]) { const s = switchTo(A[0], rec(e), 'v2'), out = follow(freeze(e), 'a', rec(e), s.record); assert.equal(rec(out).on, 'v2'); assert.equal(out.regex_scripts, e.regex_scripts); assert.equal('regex_scripts' in out, 'regex_scripts' in e); }
});
test('a new version, and one as it came, use what the one before uses', () => {
    const r = versions('v1', { v1: { regexes: ['r1'] }, [FIRST]: { regexes: ['r0'] } }).a, next = addVersion(A[0], freeze(r), { id: 'v3' });
    assert.deepEqual(next.list.at(-1), { id: 'v3', name: 'Version 3', regexes: ['r1'] });
    const came = asItCame(A[0], r, P('a', 'Thoughts', 'As the maker wrote it'), { id: 'c', same: (a, b) => a.content === b.content }).record; assert.deepEqual(regexesOf(came.list.at(-1)), ['r0']);
});

// ---- For one version, for all ----
test('"Only this version": it gets its own copy, the others keep the old one', () => {
    n = 0; const e = ext([X('r1'), X('z', '<status>')], versions('v2', { v1: {}, v2: {}, v3: {} })), r = only(e, 'a', rec(e), 'r1', { newId, prompts: A });
    assert.equal(r.id, 'new-1'); assert.deepEqual(r.extensions.regex_scripts.map(s => `${s.id}${s.disabled ? ' off' : ''}`), ['r1 off', 'new-1', 'z']); assert.equal(lists(r.extensions), 'v1:r1 *v2:new-1 v3:r1');
    assert.deepEqual(r.extensions.st_desktop_regex.links, { r1: ['a'], z: ['a'], 'new-1': ['a'] }); assert.equal(on(go(r.extensions, 'v3')), 'r1,z');
    // (of two that share it, one: the other keeps it; of the others only: a copy, switched on)
    const back = go(r.extensions, 'v3'), again = only(back, 'a', rec(back), 'r1', { newId, prompts: A }); assert.equal(lists(again.extensions), 'v1:r1 v2:new-1 *v3:new-2'); assert.equal(on(again.extensions), 'new-2,z');
    const theirs = only(r.extensions, 'a', rec(r.extensions), 'r1', { newId, prompts: A }); assert.equal(on(theirs.extensions), 'new-3,new-1,z');
    assert.equal(only(r.extensions, 'a', rec(r.extensions), 'new-1', { newId, prompts: A }), null); assert.equal(only(e, 'a', rec(e), 'nobody', { newId, prompts: A }), null);
});
test('one that was off is off for all of them', () => {
    const e = ext([X('r1', '<thoughts>', { disabled: true })], versions('v2', { v1: {}, v2: {} })), r = only(e, 'a', rec(e), 'r1', { newId, prompts: A }).extensions; assert.equal(on(r), ''); assert.equal(on(go(r, 'v1')), ''); assert.match(lists(r), /^v1:r1-r1 /);
});
test('it belongs to the prompt from then on, also when it was only a guess', () => {
    const e = ext([X('r1')], versions('v2', { v1: {}, v2: {} }), {}), r = only(e, 'a', rec(e), 'r1', { newId, prompts: A }).extensions; assert.equal(Object.keys(r.st_desktop_regex.links).length, 2);
});
test('"All versions" again: a twin goes, another one for the same format is off, nothing runs twice', () => {
    const base = ext([X('r1'), X('r2', '<thoughts>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } })), r = everyone(base, 'a', rec(base), 'r1', { prompts: A });
    assert.equal(lists(r), '*v1: v2:r2-r2'); assert.equal(on(r), 'r1'); assert.equal(on(go(r, 'v2')), 'r1');
    const twin = ext([X('r1'), { ...X('r2'), disabled: true, scriptName: 'Other name', replaceString: '<b>r1</b>' }], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } })), t = everyone(twin, 'a', rec(twin), 'r1', { prompts: A });
    assert.deepEqual(t.regex_scripts.map(s => s.id), ['r1']); assert.equal(lists(t), '*v1: v2:'); assert.deepEqual(Object.keys(t.st_desktop_regex.links), ['r1']);
    // one of a version that waits: it is on for all then
    const w = everyone(base, 'a', rec(base), 'r2', { prompts: A }); assert.equal(on(w), 'r2'); assert.equal(lists(w), '*v1:r1 v2:');
    // another place, another format: both stay as they are
    const other = ext([X('r1'), X('r2', '<status>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } })); assert.equal(lists(everyone(other, 'a', rec(other), 'r1', { prompts: A })), '*v1: v2:r2');
});
test('there and back leaves no trace', () => {
    const e = ext([X('r1')], versions('v2', { v1: {}, v2: {} })), r = only(e, 'a', rec(e), 'r1', { newId: () => 'c', prompts: A }).extensions, b = everyone(r, 'a', rec(r), 'r1', { prompts: A }); assert.equal(JSON.stringify(b), JSON.stringify(e));
});
test('let go: no version has it any more', () => {
    const e = ext([X('r1'), X('r2')], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'], off: ['r2'] } })), r = release(e, A, ['r2']); assert.equal(lists(r), '*v1:r1 v2:'); assert.equal(release(e, A, ['nobody']), e); assert.equal(release(e, A, ['r1', 'r2'], 'a'), e);
});

// ---- Deleting, taking out ----
const removed = (e, vid) => { const r = rec(e), list = r.list.filter(v => v.id !== vid), next = vid === r.on ? switchTo(A[0], r, list[0].id).record : r, left = next.list.filter(v => v.id !== vid); return dropped(e, 'a', r, left.length > 1 ? { ...next, list: left } : null, vid, { prompts: A }); };
test('a version deleted: its regexes go too, but not one that old messages still need', () => {
    const e = ext([X('r1'), X('r2', '<thoughts>', { disabled: true }), X('r3', '<mood>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2', 'r3'] }, v3: {} }));
    const r = removed(e, 'v2'); assert.deepEqual(r.extensions.regex_scripts.map(s => s.id), ['r1']); assert.equal(r.gone, 2); assert.deepEqual(Object.keys(r.extensions.st_desktop_regex.links), ['r1']); assert.equal(lists(r.extensions), '*v1:r1 v3:');
    const shown = removed(e, 'v1'); assert.equal(rec(shown.extensions).on, 'v2'); assert.deepEqual(shown.extensions.regex_scripts.map(s => `${s.id}${s.disabled ? ' off' : ''}`), ['r2', 'r3']); assert.equal(shown.gone, 1);
    const last = ext([X('r1'), X('r2', '<mood>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } })), one = removed(last, 'v1'); assert.equal(on(one.extensions), 'r1,r2'); assert.equal(one.gone, 0); assert.equal(one.extensions[KEY], undefined);
});
test('one that another version has too stays', () => {
    const e = ext([X('r1', '<thoughts>', { disabled: true }), X('r3')], versions('v3', { v1: { regexes: ['r1'] }, v2: { regexes: ['r1'] }, v3: { regexes: ['r3'] } })), r = removed(e, 'v2'); assert.equal(r.gone, 0); assert.equal(lists(r.extensions), 'v1:r1 *v3:r3');
});

const body = (prompts, order, extensions = {}) => freeze({ prompts, order: order.map(id => ({ identifier: id.replace('-', ''), enabled: id[0] !== '-' })), extensions });
const orderOf = r => r.order.map(o => (o.enabled ? '' : '-') + o.identifier).join(' '), vs = (r, id) => { const x = versionsIn(r.extensions, r.prompts)[id], p = r.prompts.find(p => p.identifier === id); return x.list.map(v => `${v.id === x.on ? '*' : ''}${v.name}=${v.id === x.on ? p.content : v.body.content}`).join('|'); };
test('several prompts into one: the row that is on stays, the others are its versions', () => {
    n = 0; const b = body([P('m', 'Main'), P('s', 'Style: Short', 'short', { injection_depth: 2 }), P('l', 'Style: Long', 'long'), P('d', 'Style: Dark', 'dark'), P('e', 'End')], ['m', '-s', 'l', '-d', 'e']), r = joined(b, ['s', 'l', 'd'], { newId });
    assert.equal(orderOf(r), 'm l e'); assert.equal(r.id, 'l'); assert.deepEqual(r.gone, ['s', 'd']); assert.equal(r.sent, 1); assert.equal(r.named, true); assert.equal(r.shown, 'Long');
    assert.deepEqual(r.prompts.map(p => p.identifier), ['m', 'l', 'e']); assert.equal(r.prompts[1].name, 'Style'); assert.equal(vs(r, 'l'), 'Short=short|*Long=long|Dark=dark'); assert.equal(versionsIn(r.extensions, r.prompts).l.list.find(v => v.name === 'Short').body.injection_depth, 2); assert.equal(b.prompts.length, 5);
});
test('names without a common part stay whole; two of the same get a number', () => {
    assert.deepEqual(shortNames(['Style: Short', 'Style: Long']), { common: 'Style', names: ['Short', 'Long'] }); assert.deepEqual(shortNames(['Short style', 'Long style']), { common: 'style', names: ['Short', 'Long'] });
    assert.deepEqual(shortNames(['✅ Short', '✅ Long']), { common: '', names: ['✅ Short', '✅ Long'] }); assert.deepEqual(shortNames(['Style', 'Style (long)']), { common: 'Style', names: ['Style', 'long'] });
    assert.deepEqual(shortNames(['Storm', 'Story']), { common: '', names: ['Storm', 'Story'] }); assert.deepEqual(shortNames(['Length 1', 'Length 2']), { common: 'Length', names: ['Length 1', 'Length 2'] }); assert.deepEqual(shortNames(['Same', 'Same']), { common: 'Same', names: ['Same', 'Same 2'] });
    assert.deepEqual(shortNames(['🎭 [Tone] Dark', '🎭 [Tone] Light']), { common: '🎭 [Tone]', names: ['Dark', 'Light'] }); assert.equal(shortNames(['', '']).common, ''); assert.deepEqual(shortNames(['', 'A']), { common: '', names: ['No name', 'A'] });
});
test('their regexes are only for them then; one for all of them stays for all', () => {
    n = 0; const b = body([P('s', 'Short'), P('l', 'Long'), P('q', 'Other')], ['s', '-l', 'q'], { regex_scripts: [X('rs'), X('rl'), X('both', '<mood>'), X('three', '<x-y>'), X('free', '<free>'), X('loff', '<thoughts>', { disabled: true })], st_desktop_regex: { links: { rs: ['s'], rl: ['l'], both: ['s', 'l'], three: ['l', 'q'], loff: ['l'] } } });
    const r = joined(b, ['l', 's'], { newId }), x = versionsIn(r.extensions, r.prompts).s; assert.equal(r.id, 's'); assert.deepEqual(x.list.map(v => [v.name, regexesOf(v), v.off]), [['Short', ['rs'], undefined], ['Long', ['rl', 'loff'], ['loff']]]);
    assert.equal(on(r.extensions), 'rs,both,three,free'); assert.deepEqual(r.extensions.st_desktop_regex.links, { rs: ['s'], rl: ['s'], both: ['s'], three: ['s', 'q'], loff: ['s'] });
});
test('several on: only one is sent now; none on: the first stays, off', () => {
    const two = joined(body([P('s', 'Short'), P('l', 'Long')], ['s', 'l']), ['s', 'l'], { newId }); assert.equal(two.sent, 2); assert.equal(two.id, 's'); assert.equal(orderOf(two), 's'); const none = joined(body([P('s', 'Short'), P('l', 'Long')], ['-s', '-l']), ['s', 'l'], { newId }); assert.equal(orderOf(none), '-s'); assert.equal(none.id, 's');
});
test('SillyTavern\'s own prompt stays the row, and keeps its name', () => {
    const b = body([P('main', 'Main Prompt', 'main text', { system_prompt: true }), P('l', 'Main Long', 'long')], ['-main', 'l']), r = joined(b, ['main', 'l'], { newId, fixed: p => p.system_prompt }); assert.equal(r.id, 'main'); assert.equal(orderOf(r), 'main'); assert.equal(r.prompts[0].name, 'Main Prompt'); assert.equal(r.prompts[0].system_prompt, true); assert.equal(r.prompts[0].content, 'long'); assert.equal(vs(r, 'main'), 'Main Prompt=main text|*Main Long=long');
});
test('prompts that have versions already bring all of them', () => {
    n = 0; const b = body([P('s', 'Short', 'short now'), P('a', 'Thoughts', 'text v1')], ['s', '-a'], { regex_scripts: [X('r1'), X('r2', '<thoughts>', { disabled: true })], st_desktop_regex: { links: { r1: ['a'], r2: ['a'] } }, [KEY]: versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } }) }), r = joined(b, ['s', 'a'], { newId });
    assert.equal(vs(r, 's'), '*Short=short now|Thoughts (v1)=text v1|Thoughts (v2)=text v2'); assert.deepEqual(versionsIn(r.extensions, r.prompts).s.list.map(regexesOf), [[], ['r1'], ['r2']]); assert.equal(on(r.extensions), 'r1'); assert.equal(versionsIn(r.extensions, b.prompts).a, undefined);
});
test('what can\'t be put together says why', () => {
    const own = p => p.system_prompt, two = [P('main', 'Main', '', { system_prompt: true }), P('nsfw', 'Extra', '', { system_prompt: true })], set = id => (id === 'x' ? 'Length' : '');
    assert.match(whyNotJoined([P('c', 'Chat', '', { marker: true }), P('a', 'A')], { fixed: own }), /fills in/); assert.match(whyNotJoined(two, { fixed: own }), /SillyTavern needs/); assert.match(whyNotJoined([P('x', 'X'), P('a', 'A')], { fixed: own, setting: set }), /Length/); assert.equal(whyNotJoined([P('a', 'A'), two[0]], { fixed: own, setting: set }), ''); assert.match(whyNotJoined([P('a', 'A')], {}), /two/);
});
test('its own prompt again: below, off, with its old id, name and regexes', () => {
    n = 0; const b = body([P('s', 'Style: Short', 'short'), P('l', 'Style: Long', 'long'), P('e', 'End')], ['s', '-l', 'e'], { regex_scripts: [X('rs'), X('rl'), X('both', '<mood>')], st_desktop_regex: { links: { rs: ['s'], rl: ['l'], both: ['s', 'l'] } } }), j = joined(b, ['s', 'l'], { newId });
    const long = versionsIn(j.extensions, j.prompts).s.list[1].id, r = apart(freeze({ prompts: j.prompts, order: j.order, extensions: j.extensions }), 's', long, { newId }); assert.equal(r.id, 'l'); assert.equal(orderOf(r), 's -l e'); assert.deepEqual(r.prompts.find(p => p.identifier === 'l'), b.prompts[1]);
    assert.equal(on(r.extensions), 'rs,rl,both'); assert.deepEqual(linksIn(r.extensions, r.extensions.regex_scripts, r.prompts).rl, ['l']); assert.deepEqual(r.extensions.st_desktop_regex.links.both, ['s', 'l']); assert.equal(r.extensions[KEY], undefined);
    // the shown one: the one before it is shown then; one that two versions have is copied
    const e = ext([X('r1'), X('r2', '<status>')], versions('v2', { v1: {}, v2: { regexes: ['r1'] }, v3: { regexes: ['r1'] } }), { r1: ['a'], r2: ['a'] }), t = apart(freeze({ prompts: [...A], order: [{ identifier: 'a', enabled: true }], extensions: e }), 'a', 'v2', { newId: () => 'own' });
    assert.equal(orderOf(t), 'a -own'); assert.equal(t.prompts[0].content, 'text v1'); assert.equal(t.prompts[1].name, 'Thoughts (v2)'); assert.equal(t.extensions.regex_scripts.filter(s => t.extensions.st_desktop_regex.links[s.id].includes('own')).length, 2);
});

// ---- Into another preset, out of this one ----
test('copied: the versions go along, with their regexes under their new ids', () => {
    const r = versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2', 'gone'], off: ['r2'] } }).a; assert.deepEqual(carried(r, new Map([['r1', 'x1'], ['r2', 'x2']])).list.map(v => [v.regexes, v.off]), [[['x1'], undefined], [['x2'], ['x2']]]); assert.deepEqual(carried(r, new Map()).list.map(v => Object.keys(v).join()), ['id,name', 'id,name,body']);
});
test('what is meant, and what is switched: the state of now is no wish of the user', () => {
    const e = ext([X('r1', '<thoughts>', { disabled: true }), X('r2'), X('r3', '<thoughts>', { disabled: true })], versions('v2', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] }, v3: { regexes: ['r3'], off: ['r3'] } }));
    assert.equal(asMeant(e.regex_scripts, e).filter(s => !s.disabled).map(s => s.id).join(), 'r1,r2'); assert.equal(asMeant(e.regex_scripts, { regex_scripts: e.regex_scripts }), e.regex_scripts);
    const meant = { ...e, regex_scripts: asMeant(e.regex_scripts, e) }; assert.equal(JSON.stringify(applied(meant, A, e.regex_scripts)), JSON.stringify(e)); const plain = ext([X('r1')], versions('v1', { v1: {}, v2: {} })); assert.equal(applied(plain, A), plain);
    // two that wait for the same format: the one that is on stays the one
    const w = ext([X('r1', '<thoughts>', { disabled: true }), X('r2')], versions('v3', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] }, v3: {} })); assert.equal(on(applied({ ...w, regex_scripts: asMeant(w.regex_scripts, w) }, A, w.regex_scripts)), 'r2');
});
test('a switch is no change of a regex: the marks of how it came stay', () => {
    const e = ext([X('r1'), X('r2', '<thoughts>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } })), t = go(e, 'v2'), b = baseOf({ prompts: A, extensions: e }); assert.deepEqual(baseOf({ prompts: A, extensions: t }), b);
    const r = carryRegexes({ prompts: A, extensions: t, order: [] }, { prompts: A, extensions: e, order: [] }, b, { newId }); assert.equal(r.any, false); assert.equal(r.ids.get('r1'), 'r1');
});
test('an export with only the version shown', () => {
    const e = ext([X('r1'), X('r2', '<thoughts>', { disabled: true }), X('all', '<status>')], { ...versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } }), gone: versions('v1', { v1: {}, v2: {} }).a }), out = onlyShown(e, A); assert.equal(out[KEY], undefined); assert.deepEqual(out.regex_scripts.map(s => s.id), ['r1', 'all']); assert.deepEqual(Object.keys(out.st_desktop_regex.links), ['r1', 'all']);
    assert.equal(countWaiting(e, A), 1); assert.deepEqual(Object.keys(pruned(e, A)[KEY]), ['a']); assert.equal(pruned(ext([], versions('v1', { v1: {}, v2: {} })), A)[KEY].a.on, 'v1'); assert.equal(pruned({ [KEY]: { gone: 1 }, z: 1 }, A)[KEY], undefined);
});
test('another preset is read as if its prompts were put together the same way', () => {
    n = 0; const b = body([P('s', 'Short', 'short'), P('l', 'Long', 'long')], ['s', '-l'], { regex_scripts: [X('rs'), X('rl')], st_desktop_regex: { links: { rs: ['s'], rl: ['l'] } } }), j = joined(b, ['s', 'l'], { newId }), now = { prompts: j.prompts, prompt_order: [{ character_id: 100001, order: j.order }], extensions: j.extensions };
    const next = freeze({ prompts: [P('s2', 'Short', 'short 2'), P('l2', 'Long', 'long 2'), P('q', 'New')], prompt_order: [{ character_id: 100001, order: [{ identifier: 's2', enabled: true }, { identifier: 'l2', enabled: false }, { identifier: 'q', enabled: true }] }], extensions: b.extensions && { ...copy(b.extensions), st_desktop_regex: { links: { rs: ['s2'], rl: ['l2'] } } } }), to = new Map([['s', 's2'], ['l', 'l2']]);
    const out = joinedLike(next, now, id => to.get(id)); assert.deepEqual(out.prompts.map(p => p.identifier), ['s2', 'q']); assert.deepEqual(out.prompt_order[0].order.map(o => o.identifier), ['s2', 'q']); const x = versionsIn(out.extensions, out.prompts).s2, w = versionsIn(now.extensions, now.prompts).s;
    assert.deepEqual(x.list.map(v => [v.id, v.name, v.body?.content]), [[w.list[0].id, 'Short', undefined], [w.list[1].id, 'Long', 'long 2']]); assert.deepEqual(x.list.map(regexesOf), w.list.map(regexesOf)); assert.deepEqual(out.extensions.st_desktop_regex.links, { rs: ['s2'], rl: ['s2'] });
    // (in the order the user has them)
    const l2 = joined(b, ['s', 'l'], { newId, fixed: p => p.identifier === 'l' }), order2 = { prompts: l2.prompts, extensions: l2.extensions }; assert.deepEqual(versionsIn(joinedLike(next, order2, id => to.get(id)).extensions, next.prompts).l2.list.map(v => v.id), versionsIn(l2.extensions, l2.prompts).l.list.map(v => v.id));
    assert.equal(joinedLike(next, { prompts: next.prompts }, id => id), next); assert.equal(joinedLike(next, now, () => null), next);
});
test('ids like __proto__ and damaged lists do no harm', () => {
    const e = ext([X('__proto__')], versions('v1', { v1: { regexes: ['__proto__'] }, v2: { regexes: { a: 1 }, off: 3 } })); assert.equal(on(go(e, 'v2')), '__proto__'); assert.equal(asMeant(e.regex_scripts, { ...e, [KEY]: { a: null, b: { list: [null, 4, { regexes: ['x'] }] } } }).length, 1);
});
test('a regex whose id is a number (some presets have them) is one like the others', () => {
    n = 0; const five = { ...X('r'), id: 5 }, b = body([P('s', 'Short'), P('l', 'Long')], ['s', '-l'], { regex_scripts: [X('rs'), five], st_desktop_regex: { links: { rs: ['s'], 5: ['l'] } } }), r = joined(b, ['s', 'l'], { newId }), long = versionsIn(r.extensions, r.prompts).s.list[1];
    assert.deepEqual(regexesOf(long), ['5']); assert.equal(on(r.extensions), 'rs'); assert.equal(five.id, 5); const there = go(r.extensions, long.id, r.prompts, 's'); assert.equal(on(there), '5'); assert.deepEqual(regexesOf(versionsIn(there, r.prompts).s.list[1]), ['5']);
    const e = ext([five], versions('v2', { v1: {}, v2: {} }), { 5: ['a'] }), o = only(e, 'a', rec(e), 5, { newId, prompts: A }); assert.equal(on(o.extensions), o.id); assert.equal(on(go(o.extensions, 'v1')), '5'); const back = everyone(o.extensions, 'a', rec(o.extensions), '5', { prompts: A }); assert.equal(back.regex_scripts.length, 1);
});

// ---- Found by the review ----
test('copied into a preset that has all the regexes already: its own versions keep theirs', () => {
    const target = ext([X('r1'), X('r2', '<thoughts>', { disabled: true }), X('m', '<mood>')], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } }), { r1: ['a'], r2: ['a'] }), prompts = [...A, P('q', 'Mood')], there = asMeant(target.regex_scripts, target);
    const r = arrive(target, prompts, { was: target.regex_scripts, copied: { scripts: there, fresh: new Set(), at: new Map() } }); assert.equal(on(r), 'r1,m'); assert.equal(lists(r), '*v1:r1 v2:r2'); assert.equal(on(go(r, 'v2')), 'r2,m');
    // with versions of its own that come along
    const src = versions('w1', { w1: { regexes: ['s1'] }, w2: { regexes: ['s2'] } }, 'q').q, s1 = X('s1', '<mood>'), s2 = X('s2', '<mood>'), c = { scripts: [...there, s1, s2], fresh: new Set(['s1', 's2']), at: new Map([[s1, 's1'], [s2, 's2']]) }, both = arrive({ ...target, st_desktop_regex: { links: { r1: ['a'], r2: ['a'], s1: ['q'], s2: ['q'] } } }, prompts, { was: target.regex_scripts, copied: c, records: [['q', src]] });
    assert.equal(lists(both, 'q', prompts), '*w1:s1 w2:s2'); assert.equal(on(both), 'r1,m,s1'); assert.equal(lists(both), '*v1:r1 v2:r2');
});
test('put together in two steps: each still knows which prompt it was', () => {
    n = 0; const b = body([P('s', 'Style: Short', 'short'), P('l', 'Style: Long', 'long'), P('d', 'Style: Dark', 'dark')], ['s', 'l', '-d']), one = joined(b, ['l', 'd'], { newId }), two = joined(one, ['s', 'l'], { newId }), of = name => versionsIn(two.extensions, two.prompts).s.list.find(v => v.name.includes(name)).id;
    assert.equal(vs(two, 's'), '*Short=short|Long=long|Dark=dark'); const dark = apart(two, 's', of('Dark'), { newId }); assert.equal(dark.id, 'd'); assert.equal(dark.name, 'Style: Dark'); assert.equal(dark.prompts.find(p => p.identifier === 'd').content, 'dark'); const long = apart(two, 's', of('Long'), { newId }); assert.equal(long.id, 'l'); assert.equal(long.name, 'Style: Long');
    // one with versions of its own: both have a name of their own when they are taken out
    const own = joined(body([P('s', 'Short'), P('a', 'Thoughts', 'text v1')], ['s', 'a'], { [KEY]: versions('v1', { v1: {}, v2: {} }) }), ['s', 'a'], { newId }), [, x, y] = versionsIn(own.extensions, own.prompts).s.list, p1 = apart(own, 's', x.id, { newId }), p2 = apart(p1, 's', y.id, { newId }); assert.deepEqual([p1.id, p1.name], ['a', 'Thoughts']); assert.equal(p2.name, 'Thoughts (v2)');
});
test('the row has its old name again when it is alone, and the one that was the row takes its id along', () => {
    n = 0; const b = body([P('s', 'Style: Short', 'short'), P('l', 'Style: Long', 'long')], ['s', '-l'], { regex_scripts: [X('rs'), X('rl')], st_desktop_regex: { links: { rs: ['s'], rl: ['l'] } } }), j = joined(b, ['s', 'l'], { newId }), [short, long] = versionsIn(j.extensions, j.prompts).s.list;
    const r = apart(j, 's', long.id, { newId }); assert.equal(r.prompts.find(p => p.identifier === 's').name, 'Style: Short'); assert.deepEqual(new Set(r.prompts.map(p => JSON.stringify(p))).size, 2); assert.deepEqual(r.prompts.find(p => p.identifier === 's'), b.prompts[0]);
    const o = apart(j, 's', short.id, { newId }); assert.equal(o.id, 's'); assert.deepEqual(o.prompts.find(p => p.identifier === 's'), b.prompts[0]); assert.deepEqual(o.prompts.find(p => p.identifier === 'l'), b.prompts[1]); assert.equal(orderOf(o), 'l -s'); assert.deepEqual(linksIn(o.extensions, o.extensions.regex_scripts, o.prompts), Object.assign(Object.create(null), { rs: ['s'], rl: ['l'] }));
    // (renamed by the user: that name stays)
    const mine = { ...j, prompts: j.prompts.map(p => (p.identifier === 's' ? { ...p, name: 'My name' } : p)) }; assert.equal(apart(mine, 's', long.id, { newId }).prompts[0].name, 'My name');
});
test('two regexes with one id: the one that was clicked', () => {
    n = 0; const one = { ...X('dup'), scriptName: 'First' }, two = { ...X('dup', '<mood>'), scriptName: 'Second' }, e = ext([one, two], versions('v2', { v1: {}, v2: {} }), {}), r = only(e, 'a', rec(e), e.regex_scripts[1], { newId, prompts: A }).extensions;
    assert.deepEqual(r.regex_scripts.map(s => `${s.scriptName}${s.disabled ? ' off' : ''}`), ['First', 'Second off', 'Second']); assert.equal(new Set(r.regex_scripts.map(s => s.id)).size, 3); assert.equal(on(go(r, 'v1')).split(',').length, 2);
});
test('handled means all of it: every format, on the replies, on the same side', () => {
    const e = (r1, r2) => ext([{ ...X('r1'), ...r1 }, { ...X('r2'), disabled: true, ...r2 }], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } })), both = { findRegex: '/<(?:thoughts|mood)>/g' };
    assert.equal(on(go(e(both, X('r2', '<mood>', { disabled: true })), 'v2')), 'r1,r2'); assert.equal(on(go(e({}, { placement: [1] }), 'v2')), 'r1,r2'); assert.equal(on(go(e({}, { markdownOnly: false, promptOnly: true }), 'v2')), 'r1,r2'); assert.equal(on(go(e({ placement: [1, 2] }, {}), 'v2')), 'r2'); assert.equal(on(go(e({}, { minDepth: 4 }), 'v2')), 'r2');
    const shared = ext([X('r1'), X('all', '<thoughts>', { minDepth: 4 })], versions('v1', { v1: { regexes: ['r1'] }, v2: {} })); assert.equal(on(go(shared, 'v2')), 'r1,all');
});
test('one that is off is made for all: it switches nobody else off', () => {
    const e = ext([X('r1', '<thoughts>', { disabled: true }), X('r2', '<thoughts>', { disabled: true })], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'] } })), r = everyone(e, 'a', rec(e), 'r1', { prompts: A }); assert.equal(lists(r), '*v1: v2:r2'); assert.equal(on(go(r, 'v2')), 'r2');
});
test('a list with one prompt twice, and two prompts with one id: nothing is lost', () => {
    n = 0; const twice = joined(body([P('s', 'Short'), P('l', 'Long')], ['s', 'l', 's']), ['s', 'l'], { newId }); assert.equal(twice.prompts.length, 1); assert.deepEqual(twice.gone, ['l']); assert.equal(orderOf(twice), 's s');
    const same = joined(body([P('s', 'Short'), P('l', 'Long', 'first'), P('l', 'Long', 'second')], ['s', 'l']), ['s', 'l'], { newId }); assert.ok(same.prompts.some(p => p.content === 'second'));
});
test('regexes of versions that did not come along with an import are off', () => {
    const old = ext([X('r1'), X('own', '<thoughts>', { disabled: true })], versions('v1', { v1: {}, v2: { regexes: ['own'] } })), now = { regex_scripts: [X('r1'), X('own')], st_desktop_regex: { links: { r1: ['a'], own: ['a'] } } }; assert.equal(on(orphaned(now, A, old, new Map([['own', 'own'], ['r1', 'r1']]), [X('r1')])), 'r1'); assert.equal(orphaned(old, A, old, new Map([['own', 'own']]), []), old);
});
test('a regex duplicated: right behind, attached to the same, for the same versions', () => {
    const e = ext([X('r1'), X('r2', '<thoughts>', { disabled: true }), X('free', '<mood>')], versions('v1', { v1: { regexes: ['r1'] }, v2: { regexes: ['r2'], off: ['r2'] } }), { r1: ['a'], r2: ['a'] }), one = double(e, A, e.regex_scripts[0], { newId: () => 'c' }); assert.deepEqual(one.extensions.regex_scripts.map(s => `${s.id}:${s.scriptName}`), ['r1:R r1', 'c:R r1 (copy)', 'r2:R r2', 'free:R free']); assert.equal(one.id, 'c'); assert.deepEqual(one.extensions.st_desktop_regex.links.c, ['a']); assert.equal(lists(one.extensions), '*v1:r1+c v2:r2-r2');
    assert.equal(lists(double(e, A, e.regex_scripts[1], { newId: () => 'c' }).extensions), '*v1:r1 v2:r2+c-r2+c'); const f = double(e, A, e.regex_scripts[2], { newId: () => 'c' }).extensions; assert.equal(f.st_desktop_regex.links.c, undefined); assert.equal(f[KEY], e[KEY]);
});
