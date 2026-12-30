// A new version of a preset put into the one that is there (shared/presetupdate.js): each row of the plan's table, and odd files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pairPrompts, inCommon, planUpdate, applyUpdate, checkResult, compareVersions, olderOnes, summary, settingName, mapSections, mapStudio } from '../../shared/presetupdate.js';
import { versionsIn, addVersion, switchTo, withVersion, FIRST, KEY } from '../../shared/promptversions.js';
import { baseOf, linksIn, withLinks } from '../../shared/promptregex.js';
import { orderIn } from '../../shared/presetcame.js';
import { only, follow, joined } from '../../shared/versionregex.js';

const pr = (identifier, content, more = {}) => ({ identifier, name: identifier.toUpperCase(), role: 'system', content, system_prompt: false, marker: false, ...more });
const chat = { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true };
const preset = (prompts, more = {}) => ({ temperature: 1, prompts: [...prompts, chat], prompt_order: [{ character_id: 100001, order: [...prompts, chat].map(p => ({ identifier: p.identifier, enabled: true })) }], extensions: {}, ...more });
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const copy = o => JSON.parse(JSON.stringify(o));
const change = (p, fn) => { const c = copy(p); fn(c, id => c.prompts.find(x => x.identifier === id), c.prompt_order[0].order); return c; };
let ids = 0;
const run = (came, now, next, choices, more = {}) => { ids = 0; const plan = planUpdate(freeze(copy(came)), freeze(copy(now)), freeze(copy(next)), { newId: () => `new-${++ids}`, ...more }), r = choices ? applyUpdate(plan, choices) : applyUpdate(plan); assert.deepEqual(r.problems, []); return { ...r, plan, text: id => r.body.prompts.find(p => p.identifier === id)?.content, list: orderIn(r.body).map(e => (e.enabled ? '' : '-') + e.identifier).join(' '), kinds: r.items.map(i => `${i.kind}:${i.name ?? ''}`), vers: id => { const v = versionsIn(r.body.extensions, r.body.prompts)[id]; return v ? v.list.map(x => (x.id === v.on ? '*' : '') + x.name + (x.body ? `=${x.body.content}` : '')).join('|') : ''; } }; };
const V1 = preset([pr('a', 'A one'), pr('b', 'B one'), pr('c', 'C one')]);

test('nobody changed anything: exactly the maker\'s', () => {
    const next = preset([pr('a', 'A two'), pr('b', 'B one'), pr('n', 'New')], { temperature: 0.8 }), r = run(V1, V1, next);
    assert.deepEqual(r.body.prompts, next.prompts); assert.deepEqual(r.body.prompt_order, next.prompt_order); assert.equal(r.body.temperature, 0.8); assert.deepEqual(r.kinds, ['changed:A', 'new:N', 'gone:C', 'setting:temperature']);
    const same = run(V1, V1, V1); assert.deepEqual(same.body, V1); assert.deepEqual(same.kinds, []);
});

test('only I changed it: mine stays; the maker changed it too: both, mine is shown', () => {
    const now = change(V1, (p, at) => { at('a').content = 'A mine'; at('b').content = 'B mine'; }), next = change(V1, (p, at) => { at('b').content = 'B two'; at('c').content = 'C two'; }), r = run(V1, now, next);
    assert.equal(r.text('a'), 'A mine'); assert.equal(r.vers('a'), ''); assert.equal(r.text('b'), 'B mine'); assert.equal(r.vers('b'), 'Original=B two|*Mine'); assert.equal(r.text('c'), 'C two'); assert.deepEqual(r.kinds, ['kept:A', 'both:B', 'changed:C']);
    // the same change on both sides is none
    const twice = run(V1, now, change(V1, (p, at) => { at('a').content = 'A mine'; })); assert.equal(twice.vers('a'), ''); assert.ok(!twice.kinds.includes('both:A'));
    // and at the next version the maker's one is replaced, mine stays
    const third = run(next, r.body, change(next, (p, at) => { at('b').content = 'B three'; })); assert.equal(third.vers('b'), 'Original=B three|*Mine'); assert.equal(third.text('b'), 'B mine'); assert.equal(third.text('a'), 'A mine');
});

test('how it is sent and what it says are two things', () => {
    const now = change(V1, (p, at) => { at('a').injection_position = 1; at('a').injection_depth = 2; at('b').content = 'B mine'; }), next = change(V1, (p, at) => { at('a').content = 'A two'; at('b').role = 'user'; }), r = run(V1, now, next);
    const at = id => r.body.prompts.find(p => p.identifier === id); assert.deepEqual([at('a').content, at('a').injection_position, at('a').injection_depth], ['A two', 1, 2]); assert.deepEqual([at('b').content, at('b').role], ['B mine', 'user']); assert.equal(r.vers('a') + r.vers('b'), '');
});

test('one I renamed keeps my name; one the maker renamed gets the new one', () => {
    const now = change(V1, (p, at) => { at('a').name = 'My name'; }), next = change(V1, (p, at) => { at('a').name = 'Theirs'; at('b').name = 'B new'; }), r = run(V1, now, next), name = id => r.body.prompts.find(p => p.identifier === id).name;
    assert.equal(name('a'), 'My name'); assert.equal(name('b'), 'B new'); assert.equal(run(V1, now, next, { 'p:a': 'theirs' }).body.prompts[0].name, 'Theirs');
});

test('versions I made: mine stay, "Original" becomes the maker\'s', () => {
    let rec = addVersion(V1.prompts[0], null, { id: 'v2', name: 'My taste' }); const now = change(V1, (p, at) => { at('a').content = 'A mine'; p.extensions = withVersion(p.extensions, 'a', rec); }), next = change(V1, (p, at) => { at('a').content = 'A two'; });
    let r = run(V1, now, next); assert.equal(r.vers('a'), 'Original=A two|*My taste'); assert.equal(r.text('a'), 'A mine');
    // the original is the one I use: the new one comes
    const s = switchTo({ ...V1.prompts[0], content: 'A mine' }, rec, FIRST), back = change(V1, p => { p.prompts[0] = s.prompt; p.extensions = withVersion(p.extensions, 'a', s.record); }); r = run(V1, back, next); assert.equal(r.text('a'), 'A two'); assert.equal(r.vers('a'), '*Original|My taste=A mine');
    // I changed the original as well: all three are there
    const both = copy(now); both.extensions[KEY].a.list[0].body.content = 'A one, mended'; r = run(V1, both, next); assert.equal(r.vers('a'), 'Original=A two|*My taste|Mine=A one, mended');
    // the maker did nothing: nothing changes
    assert.deepEqual(run(V1, both, V1).body, both);
});

test('versions of the maker: they come, change and go; the one I chose stays', () => {
    const rec = { on: FIRST, list: [{ id: FIRST, name: 'Original' }, { id: 'm', name: 'Short', body: { role: 'system', content: 'A short' } }] }, withRec = (p, r) => change(p, c => { c.extensions = withVersion(c.extensions, 'a', r); });
    let r = run(V1, V1, withRec(V1, rec)); assert.equal(r.vers('a'), '*Original|Short=A short');
    const came = withRec(V1, rec), s = switchTo(V1.prompts[0], rec, 'm'), now = change(came, p => { p.prompts[0] = s.prompt; p.extensions = withVersion(p.extensions, 'a', s.record); }), next = change(came, p => { p.extensions[KEY].a.list[1].body.content = 'A shorter'; p.prompts[0].content = 'A two'; });
    r = run(came, now, next); assert.equal(r.vers('a'), 'Original=A two|*Short'); assert.equal(r.text('a'), 'A shorter');
    r = run(came, came, V1); assert.equal(r.vers('a'), ''); assert.equal(r.text('a'), 'A one'); r = run(came, now, change(V1, (p, at) => { at('a').content = 'A two'; })); assert.equal(r.text('a'), 'A two', 'the one I had chosen is gone at the maker\'s, and I had not changed it');
});

test('one I made stays where it stands', () => {
    const now = change(V1, (p, at, o) => { p.prompts.push(pr('x', 'I made it')); o.splice(1, 0, { identifier: 'x', enabled: false }); }), next = preset([pr('n', 'New'), pr('a', 'A one'), pr('n2', 'New'), pr('b', 'B one'), pr('c', 'C one')]), r = run(V1, now, next);
    assert.equal(r.list, 'n a -x n2 b c chatHistory'); assert.equal(r.text('x'), 'I made it'); assert.ok(r.kinds.includes('own:X'));
    // behind one that is gone: behind the one before that
    assert.equal(run(V1, change(V1, (p, at, o) => { p.prompts.push(pr('x', 'X')); o.splice(2, 0, { identifier: 'x', enabled: true }); }), preset([pr('a', 'A one'), pr('c', 'C one')])).list, 'a x c chatHistory');
    // and at the top
    assert.equal(run(V1, change(V1, (p, at, o) => { p.prompts.push(pr('x', 'X')); o.unshift({ identifier: 'x', enabled: true }); }), next).list, 'n x a n2 b c chatHistory');
});

test('the maker took one out: gone when I hadn\'t touched it, else kept but not in the list', () => {
    const next = preset([pr('a', 'A one')]), now = change(V1, (p, at) => { at('b').content = 'B mine'; }), r = run(V1, now, next);
    assert.equal(r.text('c'), undefined); assert.equal(r.text('b'), 'B mine'); assert.equal(r.list, 'a chatHistory'); assert.deepEqual(r.kinds, ['left:B', 'gone:C']);
    const kept = run(V1, now, next, { 'p:b': 'mine', 'p:c': 'mine' }); assert.equal(kept.list, 'a b c chatHistory'); assert.equal(kept.text('c'), 'C one');
    assert.equal(run(V1, now, next, { 'p:b': 'theirs' }).text('b'), undefined);
});

test('one I deleted or took out of the list stays out, also when the maker changed it', () => {
    const now = change(V1, (p, at, o) => { p.prompts.splice(0, 1); o.splice(0, 1); o.splice(1, 1); }), next = change(V1, (p, at) => { at('a').content = 'A two'; at('c').content = 'C two'; }), r = run(V1, now, next);
    assert.equal(r.text('a'), undefined); assert.equal(r.text('c'), 'C two'); assert.equal(r.list, 'b chatHistory'); assert.ok(r.kinds.includes('out:A'));
    const back = run(V1, now, next, { 'p:a': 'theirs' }); assert.equal(back.text('a'), 'A two'); assert.equal(back.list, 'a b chatHistory');
});

test('on, off and the place: mine where I changed them, else the maker\'s', () => {
    const now = change(V1, (p, at, o) => { o[0].enabled = false; o.splice(0, 3, o[0], o[2], o[1]); }), next = change(V1, (p, at, o) => { o[1].enabled = false; p.prompts.push(pr('n', 'N')); o.splice(1, 0, { identifier: 'n', enabled: true }); }), r = run(V1, now, next);
    assert.match(r.list, /^-a /); assert.ok(r.list.indexOf(' c') < r.list.indexOf('-b'), r.list); assert.ok(r.list.includes(' n')); const o = r.items.find(i => i.kind === 'order'); assert.deepEqual([o.switched, o.moved.length], [['A'], 1]);
    assert.equal(run(V1, now, next, { order: 'theirs' }).list, 'a n -b c chatHistory'); assert.equal(run(V1, V1, next).list, 'a n -b c chatHistory');
});

test('temperature and the like: mine when I changed it; the connection is never touched', () => {
    const now = { ...copy(V1), temperature: 1.3, top_p: 0.9, reverse_proxy: 'http://mine', openai_model: 'mine', top_k: 5 }, came = { ...copy(V1), top_p: 0.9 }, next = { ...copy(V1), temperature: 0.7, top_p: 0.5, min_p: 0.1, reverse_proxy: 'http://theirs', claude_model: 'theirs', name: 'x' }, r = run(came, now, next);
    assert.deepEqual([r.body.temperature, r.body.top_p, r.body.min_p, r.body.top_k, r.body.reverse_proxy, r.body.openai_model], [1.3, 0.5, 0.1, 5, 'http://mine', 'mine']); assert.ok(!('claude_model' in r.body) && !('name' in r.body));
    assert.equal(run(came, now, next, { 's:temperature': 'theirs' }).body.temperature, 0.7); assert.equal(run(came, now, next, { 's:top_p': 'mine' }).body.top_p, 0.9);
});

test('new ids for all prompts: everything of mine finds its place', () => {
    const now = change(V1, (p, at, o) => { at('b').content = 'B mine'; p.prompts.push(pr('x', 'X')); o.splice(2, 0, { identifier: 'x', enabled: true }); o[0].enabled = false; }), next = change(V1, (p, at, o) => { for (const l of [p.prompts, o]) for (const e of l) if (e.identifier.length === 1) e.identifier = `id-${e.identifier}`; p.prompts[1].content = 'B two'; }), r = run(V1, now, next);
    assert.equal(r.list, '-id-a id-b x id-c chatHistory'); assert.equal(r.vers('id-b'), 'Original=B two|*Mine'); assert.equal(r.ids.get('b'), 'id-b'); assert.equal(r.text('b'), undefined);
});

test('the same id for another prompt, and one of mine with an id the maker uses now', () => {
    const next = change(V1, (p, at) => { at('a').name = 'Weather'; at('a').content = 'Something about rain, wind, fog and a lot of snow.'; }), now = change(V1, (p, at) => { at('a').content = 'A mine, with words of my own'; at('a').name = 'A'; }), r = run(V1, now, next);
    assert.equal(r.text('a'), next.prompts[0].content); assert.equal(r.vers('a'), ''); const mine = r.body.prompts.find(p => p.content === 'A mine, with words of my own'); assert.ok(mine && mine.identifier !== 'a'); assert.ok(r.kinds.includes('new:Weather') && r.kinds.includes('left:A'));
    const made = change(V1, (p, at, o) => { p.prompts.push(pr('q', 'Made by me')); o.push({ identifier: 'q', enabled: true }); }), taken = change(V1, (p, at, o) => { p.prompts.push(pr('q', 'The maker needs quite another text here', { name: 'Q2' })); o.push({ identifier: 'q', enabled: true }); }), t = run(V1, made, taken);
    assert.equal(t.body.prompts.filter(p => /Made by me|quite another/.test(p.content || '')).length, 2); assert.equal(t.text(t.ids.get('q')), 'Made by me');
    // (I had copied the maker's new one by hand: one is enough)
    const by = change(V1, (p, at, o) => { p.prompts.push(pr('hand', 'The maker needs quite another text here', { name: 'Q2' })); o.push({ identifier: 'hand', enabled: true }); }); assert.equal(run(V1, by, taken).body.prompts.filter(p => /quite another/.test(p.content || '')).length, 1);
});

test('values chosen in the panel go into the new text and are no other text', () => {
    const T = (v, more = '') => `{{// @setting Length | number 50-900 }}{{setvar::len::${v}}}Write long.${more}`, came = preset([pr('a', T(300))]), now = preset([pr('a', T(500))]), next = preset([pr('a', T(200, ' And well.'))]), r = run(came, now, next);
    assert.equal(r.text('a'), T(500, ' And well.')); assert.equal(r.vers('a'), ''); assert.ok(r.items.some(i => i.kind === 'values' && i.name === 'Length')); assert.equal(run(came, came, next).text('a'), T(200, ' And well.'));
    // changed by me beyond the value: both
    assert.equal(run(came, preset([pr('a', T(500, ' Mine.'))]), next).vers('a'), `Original=${T(500, ' And well.')}|*Mine`);
});

test('regexes and what they are attached to come along, also to new ids', () => {
    const re = (id, find, more = {}) => ({ id, scriptName: id, findRegex: find, replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, ...more });
    const came = { ...copy(V1), extensions: { regex_scripts: [re('r1', '/one/'), re('r2', '/two/')], other: { v: 1 } } }, now = copy(came); now.extensions = withLinks({ ...now.extensions, regex_scripts: [re('r1', '/one/', { disabled: true }), re('r2', '/two/'), re('mine', '/mine/')] }, { mine: ['b'] });
    const next = change({ ...copy(V1), extensions: { regex_scripts: [re('r1', '/one/'), re('r3', '/three/')], other: { v: 2 } } }, (p, at, o) => { for (const l of [p.prompts, o]) for (const e of l) if (e.identifier.length === 1) e.identifier = `id-${e.identifier}`; }), r = run(came, now, next, null, { rx: baseOf({ prompts: came.prompts, extensions: came.extensions }) });
    assert.deepEqual(r.body.extensions.regex_scripts.map(s => (s.disabled ? '-' : '') + s.id).sort(), ['-r1', 'mine', 'r3']); assert.deepEqual({ ...linksIn(r.body.extensions, r.body.extensions.regex_scripts, r.body.prompts) }, { mine: ['id-b'] }); assert.deepEqual(r.body.extensions.other, { v: 2 });
    assert.deepEqual(run(came, now, next, { regexes: 'theirs' }).body.extensions.regex_scripts.map(s => s.id), ['r1', 'r3']);
});

test('what other extensions keep there: mine when it was changed since, else the maker\'s', () => {
    const P = ext => ({ ...copy(V1), extensions: ext }), r = run(P({ a: 1, b: 1, gone: 1 }), P({ a: 2, b: 1, gone: 1, added: 1 }), P({ a: 3, b: 3, new: 1 })); assert.deepEqual(r.body.extensions, { a: 2, b: 3, added: 1, new: 1 });
});

test('settings I switched to Default stay so in the new version; a maker\'s own switches come', () => {
    const off = (...l) => c => { c.extensions = { ...c.extensions, st_desktop_samplers: { off: l } }; };
    assert.deepEqual(run(V1, change(V1, off('top_k')), change(V1, c => { c.temperature = 0.7; })).body.extensions.st_desktop_samplers, { off: ['top_k'] });
    assert.deepEqual(run(V1, V1, change(V1, off('temperature'))).body.extensions.st_desktop_samplers, { off: ['temperature'] });
});

test('one side is asked for: it is shown, the other waits', () => {
    const now = change(V1, (p, at) => { at('a').content = 'A mine'; at('b').content = 'B mine'; }), next = change(V1, (p, at) => { at('b').content = 'B two'; at('c').content = 'C two'; });
    let r = run(V1, now, next, { 'p:b': 'theirs' }); assert.equal(r.text('b'), 'B two'); assert.equal(r.vers('b'), '*Original|Mine=B mine'); r = run(V1, now, next, { 'p:c': 'mine' }); assert.equal(r.text('c'), 'C one'); assert.equal(r.vers('c'), 'Original=C two|*Mine');
    r = run(V1, now, next, { 'p:a': 'theirs' }); assert.equal(r.text('a'), 'A one'); assert.equal(r.vers('a'), '*Original|Mine=A mine');
});

test('what SillyTavern put in by itself is not mine', () => {
    const now = change(V1, p => { p.prompts.push({ identifier: 'enhanceDefinitions', name: 'Enhance Definitions', system_prompt: true, marker: false, role: 'system', content: "If you have more knowledge of {{char}}, add to the character's lore and personality to enhance them but keep the Character Sheet's definitions absolute." }, { identifier: 'nsfw', name: 'Auxiliary Prompt', system_prompt: true, role: 'system', content: '' }); }), next = change(V1, p => { p.prompts.push({ identifier: 'nsfw', name: 'Auxiliary Prompt', system_prompt: true, role: 'system', content: 'From the maker' }); });
    const r = run(V1, now, next); assert.equal(r.text('nsfw'), 'From the maker'); assert.equal(r.vers('nsfw'), ''); assert.ok(!r.kinds.some(k => /Enhance|own/.test(k)), r.kinds.join());
    const typed = change(now, (p, at) => { at('nsfw').content = 'I typed this'; }); assert.equal(run(V1, typed, next).vers('nsfw'), 'Original=From the maker|*Mine'); assert.equal(run(V1, typed, V1).text('nsfw'), 'I typed this');
});

test('how I send SillyTavern\'s own entries (Scenario ...) stays', () => {
    const m = more => ({ identifier: 'scenario', name: 'Scenario', system_prompt: true, marker: true, ...more }), came = preset([pr('a', 'A one'), m()]), now = preset([pr('a', 'A one'), m({ role: 'user', injection_position: 1, injection_depth: 3 })]), next = preset([pr('a', 'A two'), m({ role: 'assistant' })]), r = run(came, now, next), s = r.body.prompts.find(p => p.identifier === 'scenario');
    assert.deepEqual([s.role, s.injection_position, s.injection_depth], ['user', 1, 3]); assert.ok(r.kinds.includes('kept:Scenario')); assert.equal(run(came, came, next).body.prompts.find(p => p.identifier === 'scenario').role, 'assistant');
    // (nobody knows it: SillyTavern put it in, and I changed it)
    assert.equal(run(V1, change(V1, p => { p.prompts.push(m({ role: 'user' })); }), change(V1, p => { p.prompts.push(m()); })).body.prompts.find(p => p.identifier === 'scenario').role, 'user');
});

test('a value I chose that the new version can\'t take: my text stays, it doesn\'t vanish', () => {
    const T = (v, kind = 'number 50-900', more = '') => `{{// @setting Length | ${kind} }}{{setvar::len::${v}}}Write long.${more}`, came = preset([pr('a', T(300))]), now = preset([pr('a', T(800))]);
    let r = run(came, now, preset([pr('a', 'No setting any more.')])); assert.equal(r.vers('a'), 'Original=No setting any more.|*Mine'); assert.equal(r.text('a'), T(800));
    r = run(came, now, preset([pr('a', T(100, 'number 50-200'))])); assert.equal(r.text('a'), T(800)); assert.match(r.vers('a'), /^Original=.*len::100/);
    r = run(came, now, preset([pr('b', 'Another one, with nothing of it')])); assert.equal(r.text('a'), T(800)); assert.ok(r.kinds.includes('left:A'));
    // (the check would say so)
    const ok = run(came, now, preset([pr('a', T(300, 'number 50-900', ' New.'))])); assert.equal(ok.text('a'), T(800, 'number 50-900', ' New.')); const bad = copy(ok.body); bad.prompts[0].content = T(300, 'number 50-900', ' New.'); assert.match(checkResult({ body: bad, ids: ok.ids }, { came, now }).join(), /value|text of the user/);
    // set to what its maker calls the usual one: the new version's counts, and no text of mine is made of it
    const D = v => `{{// @setting Length | number | default 300 }}{{setvar::len::${v}}}Write.`; const d = run(preset([pr('a', D(500))]), preset([pr('a', D(300))]), preset([pr('a', `${D(700)} New.`)])); assert.equal(d.text('a'), `${D(700)} New.`); assert.equal(d.vers('a'), '');
    // a value changed after I made a version: the original wasn't touched
    let rec = addVersion(came.prompts[0], null, { id: 'v2', name: 'My taste' }); const v = change(now, p => { p.extensions = withVersion(p.extensions, 'a', rec); }); assert.equal(run(came, v, preset([pr('a', T(300, 'number 50-900', ' New.'))])).vers('a'), `Original=${T(800, 'number 50-900', ' New.')}|*My taste`);
});

test('two that have the same id are two: each has its own choice', () => {
    const next = change(V1, (p, at) => { at('a').name = 'Weather'; at('a').content = 'Something about rain, wind, fog and a lot of snow.'; }), now = change(V1, (p, at) => { at('a').content = 'A mine, with words of my own'; }), r = run(V1, now, next), keys = r.items.map(i => i.key); assert.equal(new Set(keys).size, keys.length, keys.join());
    const neu = r.items.find(i => i.kind === 'new').key, left = r.items.find(i => i.kind === 'left').key; assert.ok(run(V1, now, next, { [neu]: 'theirs' }).body.prompts.some(p => p.content === 'A mine, with words of my own')); const both = run(V1, now, next, { [left]: 'mine' }); assert.ok(both.body.prompts.some(p => p.name === 'Weather')); assert.ok(both.list.split(' ').length === 5, both.list);
    assert.ok(!run(V1, now, next, { [neu]: 'mine' }).body.prompts.some(p => p.name === 'Weather'));
});

test('the maker leaves it in the file but not in the list, and I had changed it: said, and it can stay', () => {
    const now = change(V1, (p, at) => { at('b').content = 'B mine'; }), next = change(V1, (p, at, o) => { o.splice(1, 1); }), r = run(V1, now, next); assert.equal(r.text('b'), 'B mine'); assert.equal(r.list, 'a c chatHistory'); assert.ok(r.kinds.includes('left:B'), r.kinds.join()); assert.equal(run(V1, now, next, { 'p:b': 'mine' }).list, 'a b c chatHistory');
    assert.ok(run(V1, V1, next).kinds.includes('gone:B'));
});

test('lists as other files have them: the merged one is where SillyTavern reads it; doubles go', () => {
    const next = change(V1, (p, at, o) => { p.prompts.push(pr('n', 'N')); o.push({ identifier: 'n', enabled: true }); p.prompt_order[0].character_id = 100000; }), r = run(V1, change(V1, (p, at, o) => { o[0].enabled = false; }), next), l = r.body.prompt_order.find(o => o.character_id === 100001); assert.equal(l.order.map(e => (e.enabled ? '' : '-') + e.identifier).join(' '), '-a b c chatHistory n');
    const twice = change(V1, p => { p.prompt_order.push({ character_id: 7, order: [{ identifier: 'a', enabled: true }, { identifier: 'a', enabled: true }] }); }); assert.equal(run(V1, twice, V1).body.prompt_order.find(o => o.character_id === 7).order.length, 1); assert.equal(run(V1, V1, twice).body.prompt_order.find(o => o.character_id === 7).order.length, 1);
});

test('texts that are kept elsewhere have to be fetched first: else it is a problem', () => {
    const cold = change(V1, (p, at) => { at('a').content = ''; at('a').nemoPromptBody = { schema: 2 }; }); for (const [w, n] of [[cold, V1], [V1, cold]]) assert.match(planUpdate(V1, w, n).problems?.join() ?? applyUpdate(planUpdate(V1, w, n)).problems.join(), /elsewhere/);
});

test('nobody knows how it came: the maker\'s new one, what is only here stays out of it', () => {
    const r = run(null, V1, change(V1, (p, at) => { at('a').content = 'A two'; })) ; assert.equal(r.text('a'), 'A two'); assert.equal(r.vers('a'), ''); assert.equal(r.plan.unknown, true); assert.equal(run(V1, V1, V1).plan.unknown, false);
});

test('damaged and odd files: no crash, a whole preset or a problem that is named', () => {
    const odd = [{}, { prompts: null }, { prompts: [null, 5, {}, { identifier: 'a' }], prompt_order: 'x' }, { ...copy(V1), prompt_order: [] }, { ...copy(V1), prompts: [...V1.prompts, pr('a', 'twice')] }, { ...copy(V1), prompt_order: [{ character_id: 100001, order: [null, { identifier: 'nobody', enabled: true }, { identifier: 'a', enabled: true }, { identifier: 'a', enabled: true }] }] }, { ...copy(V1), extensions: { [KEY]: { a: 'x', __proto__x: 1 }, regex_scripts: 'no' } }, { ...copy(V1), extensions: null }];
    for (const [i, x] of odd.entries()) for (const [c, w, n] of [[V1, V1, x], [x, V1, V1], [V1, x, V1]]) { const plan = planUpdate(copy(c), copy(w), copy(n), { newId: () => `n${++ids}` }), r = applyUpdate(plan); assert.ok(Array.isArray(r.problems), String(i)); assert.ok(Array.isArray(r.body.prompts)); if (!r.problems.length) for (const e of orderIn(r.body)) assert.ok(r.body.prompts.some(p => p.identifier === e.identifier)); }
});

test('the check finds what is missing', () => {
    const now = change(V1, (p, at, o) => { at('a').content = 'A mine'; p.prompts.push(pr('x', 'X')); o.push({ identifier: 'x', enabled: true }); }), r = run(V1, now, V1), bad = fn => { const b = copy(r.body); fn(b); return checkResult({ body: b, ids: r.ids }, { came: V1, now }).join(); };
    assert.match(bad(b => { b.prompts[0].content = 'A one'; }), /text of the user/); assert.match(bad(b => { b.prompts = b.prompts.filter(p => p.identifier !== 'x'); }), /not there|text of the user/); assert.match(bad(b => { b.prompts.push(b.prompts[0]); }), /twice/); assert.match(bad(b => { b.prompt_order[0].order.pop(); }), /not in the list/); assert.match(bad(b => { b.prompt_order[0].order = []; }), /empty/);
});

test('which preset a file is a new version of', () => {
    const T = (v, n = 6) => preset(Array.from({ length: n }, (_, i) => pr(`p${i}`, `Text ${i} of ${i < 4 ? 'all' : v} with some words to tell them apart ${i * 7}`))), other = preset(Array.from({ length: 6 }, (_, i) => pr(`q${i}`, `Something else entirely ${i}`, { name: `Q${i}` })));
    const all = [{ name: 'Default', body: preset([]) }, { name: 'Celia 4.4', body: T(44) }, { name: 'Celia v4.5', body: T(45) }, { name: 'Other 4.5', body: other }], names = (n, b = T(46), l = all) => olderOnes(n, b, l).map(x => (x.newer ? '!' : '') + x.name).join();
    assert.equal(names('Celia 4.6'), 'Celia v4.5,Celia 4.4'); assert.equal(names('Celia 4.4'), 'Celia 4.4,!Celia v4.5'); assert.equal(names('Celia 4.3'), '!Celia v4.5,!Celia 4.4'); assert.equal(names('Celia 4.6', other), 'Other 4.5');
    assert.match(names('A new name of it'), /^Celia/); assert.deepEqual([olderOnes('A new name of it', T(46), all)[0].family, olderOnes('Celia 4.6', T(46), all)[0].family], [false, true]); assert.equal(names('Celia 4.6', preset([pr('z', 'Nothing like that at all')])), ''); assert.equal(names('x', preset([])), '');
    assert.ok(compareVersions('A 4.10', 'A 4.9') > 0 && compareVersions('A 1.2c', 'A 1.2a') > 0 && compareVersions('GLM 5.2 v1.3', 'GLM 5.2 v1.4') < 0 && compareVersions('A 8B', 'A') === 0 && compareVersions('A 2', 'A 2.0') === 0);
});

test('what it does, in words', () => {
    const it = (kind, who = 'maker', more = {}) => ({ kind, who, ...more }), w = l => { const s = summary(l); return [s.news, s.yours, s.both].join(' | '); };
    assert.equal(w([it('changed'), it('changed'), it('new'), it('gone'), it('both', 'both'), it('kept', 'you')]), '3 prompts changed, 1 new, 1 gone. | Your 2 changes stay. | 1'); assert.equal(w([]), 'Nothing new in it. |  | 0'); assert.equal(w([it('setting'), it('setting', 'you')]), '1 setting changed. | Your change stays. | 0');
    assert.equal(w([it('regexes', 'you', { kept: ['a', 'b'], lost: [] }), it('order', 'you', { switched: ['x'], moved: [] }), it('values', 'you', { n: 2 })]), 'Nothing new in it. | Your 5 changes stay. | 0'); assert.deepEqual([settingName('top_p'), settingName('openai_max_tokens'), settingName('wi_format')], ['Top P', 'Reply length', 'Wi format']);
});

test('sections and the graph go along to new ids', () => {
    const ids = new Map([['a', 'A1'], ['b', 'B1'], ['gone', undefined], ['longer-id', 'L1']]), order = ['A1', 'new', 'B1', 'other', 'L1'].map(identifier => ({ identifier })), sec = [{ id: 's', name: 'One', promptIds: ['b', 'a', 'gone'] }, { id: 't', name: 'Two', promptIds: ['longer-id'] }, { id: 'u', name: 'Empty', promptIds: ['gone'] }];
    assert.deepEqual(mapSections(sec, ids, order), [{ id: 's', name: 'One', promptIds: ['A1', 'new', 'B1'] }, { id: 't', name: 'Two', promptIds: ['L1'] }]);
    const s = mapStudio({ positions: { a: { x: 1 }, gone: { x: 2 }, same: { x: 3 } }, collapsed: { b: true }, frames: [{ id: 'f', nodeIds: ['a', 'gone', 'same'] }], reroutes: [{ id: 'r', edgeId: 'flow:longer-id->same' }], viewport: { zoom: 1 } }, ids); assert.deepEqual(s, { positions: { A1: { x: 1 }, same: { x: 3 } }, collapsed: { B1: true }, frames: [{ id: 'f', nodeIds: ['A1', 'same'] }], reroutes: [{ id: 'r', edgeId: 'flow:L1->same' }], viewport: { zoom: 1 } });
});

test('which is which, and how much two presets have in common', () => {
    const div = (i, n = '———') => pr(i, '', { name: n }), A = preset([div('d1'), pr('a', 'One two three four five six seven eight', { name: 'Style' }), div('d2'), pr('b', 'x', { name: 'Same' })]), B = preset([div('e1'), pr('z', 'One two three four five six seven ten', { name: 'Look' }), div('e2'), pr('y', 'q', { name: '✨ same ✨' })]);
    assert.deepEqual([...pairPrompts(A, B)].filter(([k]) => k !== 'chatHistory').sort(), [['a', 'z'], ['b', 'y'], ['d1', 'e1'], ['d2', 'e2']]); assert.equal(inCommon(A, B), 1); assert.equal(inCommon(A, preset([pr('o', 'Nothing of that at all, really')])), 0); assert.equal(inCommon({}, A), 0);
});

// ---- Regexes of single versions, prompts that were put into one (V2) ----
const rx = (id, by = id, more = {}) => ({ id, scriptName: `R ${id}`, findRegex: '/<thoughts>([\\s\\S]*?)<\\/thoughts>/g', replaceString: `<b>${by}</b>`, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, ...more });
const withRx = (p, scripts, links) => change(p, c => { c.extensions = withLinks({ ...c.extensions, regex_scripts: scripts }, links); });
const lit = r => (r.body.extensions.regex_scripts || []).filter(s => !s.disabled).map(s => s.id).join(), held = (r, id) => versionsIn(r.body.extensions, r.body.prompts)[id].list.map(v => `${v.name}:${(v.regexes || []).join('+')}${v.off ? `-${v.off}` : ''}`).join(' ');

test('a regex that is only for my version stays with it, whatever the maker does to the others', () => {
    const came = withRx(V1, [rx('t')], { t: ['a'] }); ids = 50; const rec = addVersion(came.prompts[0], null, { id: 'v2', name: 'Mine' });
    let now = change(came, (p, at) => { at('a').content = 'A mine'; p.extensions = withVersion(p.extensions, 'a', rec); }); const o = only(now.extensions, 'a', rec, 't', { newId: () => 'own', prompts: now.prompts }); now = { ...now, extensions: change({ ...now, extensions: o.extensions }, p => { p.extensions.regex_scripts.find(s => s.id === 'own').replaceString = 'MINE'; }).extensions };
    const next = change(withRx(V1, [rx('t', 'new look')], { t: ['a'] }), (p, at) => { at('a').content = 'A two'; }), r = run(came, now, next);
    assert.equal(r.vers('a'), 'Original=A two|*Mine'); assert.equal(held(r, 'a'), 'Original:t Mine:own'); assert.equal(lit(r), 'own'); assert.equal(r.body.extensions.regex_scripts.find(s => s.id === 't').replaceString, '<b>new look</b>');
    // the maker gives it another id
    const other = run(came, now, change(withRx(V1, [rx('t9', 't', { scriptName: 'R t' })], { t9: ['a'] }), (p, at) => { at('a').content = 'A two'; })); assert.equal(held(other, 'a'), 'Original:t9 Mine:own'); assert.equal(lit(other), 'own');
    // the maker takes it out
    const none = run(came, now, change(V1, (p, at) => { at('a').content = 'A two'; })); assert.equal(held(none, 'a'), 'Original: Mine:own'); assert.equal(lit(none), 'own');
    // nothing new: nothing changes, and switching is no change of mine
    const same = run(came, now, came); assert.deepEqual(same.body, now); assert.ok(!same.items.some(i => i.kind === 'regexes' && i.kept.length > 1), JSON.stringify(same.items));
    // the maker's text asked for: its regex goes on with it
    const theirs = run(came, now, next, { 'p:a': 'theirs' }); assert.equal(theirs.text('a'), 'A two'); assert.equal(lit(theirs), 't');
});

test('the maker ships regexes for single versions: they come with them', () => {
    const rec = { on: FIRST, list: [{ id: FIRST, name: 'Original', regexes: ['t'] }, { id: 'm', name: 'Short', regexes: ['m'], body: { role: 'system', content: 'A short' } }] }, next = change(withRx(V1, [rx('t'), rx('m', 'm', { disabled: true })], { t: ['a'], m: ['a'] }), p => { p.extensions = withVersion(p.extensions, 'a', rec); });
    const r = run(V1, V1, next); assert.deepEqual(r.body, next); const s = switchTo(next.prompts[0], rec, 'm'), now = change(next, p => { p.prompts[0] = s.prompt; p.extensions = follow(next.extensions, 'a', rec, s.record); }); assert.equal(now.extensions.regex_scripts.filter(x => !x.disabled).map(x => x.id).join(), 'm');
    const v3 = change(next, p => { p.extensions.regex_scripts[1].replaceString = 'm2'; p.extensions[KEY].a.list[1].body.content = 'A shorter'; }), u = run(next, now, v3); assert.equal(u.text('a'), 'A shorter'); assert.equal(lit(u), 'm'); assert.equal(u.body.extensions.regex_scripts[1].replaceString, 'm2'); assert.ok(!u.items.some(i => i.kind === 'regexes'), JSON.stringify(u.items));
});

test('prompts I put into one: the maker\'s new texts go into their versions', () => {
    const came = withRx(V1, [rx('ra'), rx('rb')], { ra: ['a'], rb: ['b'] }); ids = 0;
    const j = joined({ prompts: came.prompts, order: came.prompt_order[0].order, extensions: came.extensions }, ['a', 'b'], { newId: () => `j${++ids}` }), now = { ...copy(came), prompts: copy(j.prompts), prompt_order: [{ character_id: 100001, order: copy(j.order) }], extensions: copy(j.extensions) };
    const next = change(came, (p, at) => { at('a').content = 'A two'; at('b').content = 'B two'; p.extensions.regex_scripts[1].replaceString = 'new'; }), r = run(came, now, next);
    assert.equal(r.vers('a'), '*A=A two|B=B two'.replace('=A two', '')); assert.equal(r.text('a'), 'A two'); assert.equal(r.list, 'a c chatHistory'); assert.equal(held(r, 'a'), 'A:ra B:rb'); assert.equal(lit(r), 'ra'); assert.equal(r.body.extensions.regex_scripts[1].replaceString, 'new'); assert.ok(r.kinds.includes('changed:A (B)'), r.kinds.join()); assert.ok(!r.kinds.some(k => /^(out|new|gone):/.test(k)), r.kinds.join());
    assert.deepEqual(run(came, now, came).body, now); assert.deepEqual(run(came, now, came).kinds, []);
    // I changed the waiting one: both stay
    const mine = change(now, p => { p.extensions[KEY].a.list[1].body.content = 'B mine'; }); assert.equal(run(came, mine, next).vers('a'), '*A|B=B two|B 2=B mine'); assert.equal(run(came, mine, came).vers('a'), '*A|B=B mine');
    // new ids at the maker's, and nobody knows how it came
    const ids2 = change(next, p => { for (const x of p.prompts) if (!x.marker) x.identifier += '9'; for (const e of p.prompt_order[0].order) if (e.identifier !== 'chatHistory') e.identifier += '9'; p.extensions = withLinks(p.extensions, { ra: ['a9'], rb: ['b9'] }); }); const o = run(came, now, ids2); assert.equal(o.vers('a9'), '*A|B=B two'); assert.equal(held(o, 'a9'), 'A:ra B:rb'); assert.equal(o.list, 'a9 c9 chatHistory');
    const u = planUpdate(null, now, next, { newId: () => `u${++ids}` }); assert.deepEqual(u.first.problems, []); assert.equal(orderIn(u.first.body).map(e => e.identifier).join(' '), 'a c chatHistory');
    // Mine for the waiting text
    const keep = run(came, now, next, { [r.items.find(i => i.name === 'A (B)').key]: 'mine' }); assert.equal(keep.vers('a'), '*A|B=B one');
});

test('put together, and the maker uses an id again for another prompt: that one is new', () => {
    const came = preset([pr('s', 'Write short sentences and stop early every time', { name: 'Style: Short' }), pr('l', 'Write long and rich replies with many details', { name: 'Style: Long' })]); ids = 0; const j = joined({ prompts: came.prompts, order: came.prompt_order[0].order, extensions: {} }, ['s', 'l'], { newId: () => `j${++ids}` }), now = { ...copy(came), prompts: copy(j.prompts), prompt_order: [{ character_id: 100001, order: copy(j.order) }], extensions: copy(j.extensions) };
    const next = change(came, (p, at) => { Object.assign(at('l'), { name: 'Combat rules', content: 'When a fight begins roll the dice for everybody' }); }), r = run(came, now, next); assert.ok(r.kinds.includes('new:Combat rules'), r.kinds.join()); assert.ok(r.body.prompts.some(p => p.name === 'Combat rules')); assert.equal(r.vers('s'), ''); assert.ok(r.kinds.includes('gone:Style (Long)'), r.kinds.join()); assert.match(run(came, now, next, { [r.items.find(i => i.name === 'Style (Long)').key]: 'mine' }).vers('s'), /Long=Write long and rich/);
    const u = planUpdate(null, now, next, { newId: () => `u${++ids}` }).first; assert.ok(u.body.prompts.some(p => p.name === 'Combat rules')); assert.deepEqual(u.problems, []);
});
test('a prompt of the maker behind one of mine gets the new text too', () => {
    const came = withRx(preset([pr('l', 'Long one', { name: 'Style: Long' }), pr('b', 'B one')]), [rx('rl')], { rl: ['l'] }), mine = change(came, (p, at, o) => { p.prompts.unshift(pr('me', 'My text', { name: 'Style: Mine' })); o.unshift({ identifier: 'me', enabled: true }); }); ids = 0;
    const j = joined({ prompts: mine.prompts, order: mine.prompt_order[0].order, extensions: mine.extensions }, ['me', 'l'], { newId: () => `j${++ids}` }), now = { ...copy(mine), prompts: copy(j.prompts), prompt_order: [{ character_id: 100001, order: copy(j.order) }], extensions: copy(j.extensions) }, next = change(came, (p, at) => { at('l').content = 'Long two'; });
    const r = run(came, now, next); assert.equal(r.vers('me'), '*Mine|Long=Long two'); assert.equal(r.text('me'), 'My text'); assert.equal(r.list, 'me b chatHistory'); assert.ok(!r.kinds.some(k => /^(out|gone|new):/.test(k)), r.kinds.join()); assert.ok(r.kinds.includes('changed:Style (Long)'), r.kinds.join()); assert.deepEqual(linksIn(r.body.extensions, r.body.extensions.regex_scripts, r.body.prompts).rl, ['me']); assert.equal(held(r, 'me'), 'Mine: Long:rl');
    { const by = l => [...l].sort((x, y) => (x.identifier < y.identifier ? -1 : 1)); assert.deepEqual(by(run(came, now, came).body.prompts), by(now.prompts)); } const touched = change(now, p => { p.extensions[KEY].me.list[1].body.content = 'Long mine'; }); assert.equal(run(came, touched, next).vers('me'), '*Mine|Long=Long two|Long 2=Long mine'); const without = run(came, now, change(V1, () => {})); assert.equal(without.vers('me'), ''); assert.equal(without.text('me'), 'My text'); assert.ok(without.kinds.includes('gone:Style (Long)'));
});
test('a copy for one version that I only switched off stays off', () => {
    const came = withRx(V1, [rx('t')], { t: ['a'] }); ids = 50; const rec = addVersion(came.prompts[0], null, { id: 'v2', name: 'Mine' }), base = change(came, p => { p.extensions = withVersion(p.extensions, 'a', rec); }), o = only(base.extensions, 'a', rec, 't', { newId: () => 'own', prompts: base.prompts }), now = change({ ...base, extensions: o.extensions }, p => { p.extensions.regex_scripts.find(s => s.id === 'own').disabled = true; });
    const r = run(came, now, came); assert.equal(lit(r), ''); assert.equal(held(r, 'a'), 'Original:t Mine:own'); assert.deepEqual(r.body, now);
});
