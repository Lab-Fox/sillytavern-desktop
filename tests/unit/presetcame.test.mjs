// A preset as it came (shared/presetcame.js): what is a change and what SillyTavern only completed, one's own copy, another device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addVersion, switchTo, withVersion, versionsIn, KEY, FIRST } from '../../shared/promptversions.js';
import { textMarks, sameBody, sameValue, sameField, isConnection, cleanBody, marksIn, putAnew, alike, cameAfter, orderIn, promptsIn } from '../../shared/presetcame.js';

const pr = (identifier, content, more = {}) => ({ identifier, name: identifier.toUpperCase(), role: 'system', content, system_prompt: false, marker: false, ...more });
const preset = (prompts, more = {}) => ({ temperature: 1, prompts, prompt_order: [{ character_id: 100001, order: prompts.map(p => ({ identifier: p.identifier, enabled: true })) }], extensions: {}, ...more });
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };

test('what SillyTavern completes by itself is no change', () => {
    const came = { identifier: 'a', name: 'A', content: 'One\r\nTwo' };
    assert.ok(sameBody(came, { ...came, content: 'One\nTwo', role: 'system', injection_position: 0, injection_depth: 4, injection_order: 100, injection_trigger: [], forbid_overrides: false, enabled: true, system_prompt: false, marker: false }));
    assert.ok(sameBody(came, { ...came, injection_depth: '4', role: '' })); assert.ok(!sameBody(came, { ...came, injection_depth: 2 })); assert.ok(!sameBody(came, { ...came, role: 'user' })); assert.ok(!sameBody(came, { ...came, content: 'One' }));
    assert.ok(sameValue(1, '1') && sameValue({ a: 1, b: [2] }, { b: [2], a: 1 }) && !sameValue([1], [2]) && !sameValue(true, false) && sameField({}, { role: 'system' }, 'role'));
});

test('proxy, keys and models are not kept, the rest is', () => {
    for (const k of ['reverse_proxy', 'proxy_password', 'custom_url', 'custom_include_headers', 'custom_include_body', 'chat_completion_source', 'openai_model', 'claude_model', 'azure_base_url', 'vertexai_region', 'workers_ai_account_id', 'zai_endpoint', 'nanogpt_provider', 'sort_models', 'openrouter_providers', 'show_external_models', 'custom_prompt_post_processing', 'openai_token_limit_parameter']) assert.ok(isConnection(k), k);
    for (const k of ['temperature', 'top_p', 'openai_max_tokens', 'openai_max_context', 'stream_openai', 'prompts', 'prompt_order', 'extensions', 'impersonation_prompt', 'assistant_prefill', 'reasoning_effort', 'names_behavior', 'seed', 'n', 'wi_format', 'squash_system_messages']) assert.ok(!isConnection(k), k);
    const body = freeze(preset([pr('a', 'A')], { reverse_proxy: 'x', openai_model: 'y', extensions: { st_desktop_preset: { icon: 1 }, keep: { me: 1 } } })), clean = cleanBody(body);
    assert.deepEqual(Object.keys(clean), ['temperature', 'prompts', 'prompt_order', 'extensions']); assert.deepEqual(clean.extensions, { keep: { me: 1 } });
    assert.deepEqual(cleanBody(null), {});
});

test('damaged presets are read as far as they go', () => {
    assert.deepEqual(promptsIn({ prompts: [null, 3, {}, pr('a', '1'), pr('a', '2')] }).map(p => p.content), ['1']); assert.deepEqual(promptsIn(null), []);
    assert.equal(orderIn({}), null); assert.equal(orderIn({ prompt_order: 'x' }), null);
    assert.deepEqual(orderIn({ prompt_order: [{ character_id: 100000, order: [{ identifier: 'z' }] }, { character_id: '100001', order: [null, { identifier: 'a' }, { identifier: 'a' }, {}] }] }).map(e => e.identifier), ['a']);
});

test('put there by another device: many texts are others; a few by hand are not that; new ids alone neither', () => {
    const many = preset(Array.from({ length: 20 }, (_, i) => pr(`p${i}`, `Text ${i}`))), seen = marksIn(many), edit = n => marksIn(preset(many.prompts.map((p, i) => (i < n ? { ...p, content: `New ${i}` } : p))));
    assert.ok(!putAnew(seen, seen)); assert.ok(!putAnew(seen, edit(5))); assert.ok(putAnew(seen, edit(6)));
    assert.ok(!putAnew(seen, marksIn(preset(many.prompts.map(p => ({ ...p, identifier: `n-${p.identifier}` }))))));
    const two = marksIn(preset([pr('a', '1'), pr('b', '2')])); assert.ok(putAnew(two, marksIn(preset([pr('a', '3'), pr('b', '4')])))); assert.ok(!putAnew(two, marksIn(preset([pr('a', '3'), pr('b', '2')])))); assert.ok(!putAnew({}, two)); assert.ok(alike(two, { ...two }) && !alike(two, seen));
    // (what SillyTavern put in by itself is nothing)
    assert.ok(alike(two, marksIn(preset([pr('a', '1'), pr('b', '2'), pr('main', "Write {{char}}'s next reply in a fictional chat between {{charIfNotGroup}} and {{user}}."), pr('nsfw', '')])))); assert.ok(!alike(two, marksIn(preset([pr('a', '1'), pr('b', '2'), pr('main', 'Mine')]))));
});

const copy = o => JSON.parse(JSON.stringify(o)), texts = b => b.prompts.map(p => `${p.identifier}=${p.content ?? ''}`).sort().join(' '), withV = (b, id, r) => { const c = copy(b); c.extensions = withVersion(c.extensions, id, r); return c; };
test('my own copy with versions: they stay mine, waiting ones too', () => {
    const came = preset([pr('a', 'Old'), pr('b', 'B')]), rec = addVersion(came.prompts[0], null, { id: 'v2', name: 'My taste' }), taste = withV(came, 'a', rec); taste.prompts[0].content = 'Taste';
    let after = cameAfter(freeze(came), freeze(copy(taste)), freeze(copy(taste))); assert.equal(texts(after), 'a=Old b=B'); assert.deepEqual({ ...versionsIn(after.extensions, after.prompts) }, {});
    const s = switchTo(taste.prompts[0], taste.extensions[KEY].a, FIRST), back = withV(taste, 'a', s.record); back.prompts[0] = s.prompt; after = cameAfter(freeze(came), freeze(copy(back)), freeze(copy(back))); assert.equal(texts(after), 'a=Old b=B'); assert.deepEqual({ ...versionsIn(after.extensions, after.prompts) }, {});
    // (the maker's own versions stay the maker's)
    const theirs = withV(came, 'b', { on: FIRST, list: [{ id: FIRST, name: 'Original' }, { id: 'm', name: 'Short', body: { role: 'system', content: 'b' } }] }), mine = withV(theirs, 'a', rec); after = cameAfter(freeze(theirs), freeze(copy(mine)), freeze(copy(mine))); assert.deepEqual(after.extensions, theirs.extensions);
});

test('an older copy of mine, everything was changed since: my texts are known by their marks', () => {
    const came = preset([pr('a', 'Old'), pr('b', 'B'), pr('c', 'C'), pr('d', 'D')]), old = copy(came); old.prompts[0].content = 'My edit 1'; old.prompts.push(pr('x', 'Made then')); const now = copy(came); now.prompts[0].content = 'My edit 2';
    const own = textMarks(old, came); assert.equal(Object.keys(own).length, 2); assert.equal(texts(cameAfter(freeze(came), freeze(now), freeze(copy(old)), own)), 'a=Old b=B c=C d=D');
    // (without them nobody can know)
    assert.match(texts(cameAfter(came, now, copy(old))), /a=My edit 1/);
    // a copy from before the last release: what is not mine is the maker's of then
    const before = preset([pr('a', 'My edit 1'), pr('b', 'B then'), pr('c', 'C then'), pr('d', 'D then')]); assert.equal(texts(cameAfter(came, now, before, own)), 'a=Old b=B then c=C then d=D then');
});

test('my own copy without a prompt I deleted: it is still the maker\'s that is gone', () => {
    const came = preset([pr('a', 'A'), pr('b', 'B'), pr('c', 'C')]), mine = preset([pr('a', 'A'), pr('c', 'C')]), after = cameAfter(came, mine, copy(mine)); assert.equal(texts(after), 'a=A b=B c=C'); assert.deepEqual(after.prompt_order, came.prompt_order);
});

test('how I send one of SillyTavern\'s own entries is mine in my copy', () => {
    const m = more => ({ identifier: 'scenario', name: 'Scenario', system_prompt: true, marker: true, ...more }), came = preset([pr('a', 'A'), m()]), mine = preset([pr('a', 'A'), m({ role: 'user', injection_position: 1 })]); assert.deepEqual(cameAfter(came, mine, copy(mine)).prompts, came.prompts);
});

test('a new version imported over it: from now on that is how it came', () => {
    const came = freeze(preset([pr('a', 'Old'), pr('b', 'B')])), now = freeze(preset([pr('a', 'Mine'), pr('b', 'B')])), next = freeze(preset([pr('a', 'New'), pr('b', 'B'), pr('c', 'C')], { proxy_password: 'x' }));
    assert.deepEqual(cameAfter(came, now, next), cleanBody(next)); assert.deepEqual(cameAfter(null, now, next), cleanBody(next));
});

test('my own copy imported over it: what is mine stays known as mine', () => {
    const came = freeze(preset([pr('a', 'Old'), pr('b', 'B'), pr('d', 'D')], { temperature: 0.7 })), now = freeze({ ...preset([pr('b', 'B'), pr('a', 'Mine'), pr('x', 'I made it'), pr('d', 'D')], { temperature: 1.2 }) });
    now.prompt_order; const off = JSON.parse(JSON.stringify(now)); off.prompt_order[0].order[3].enabled = false;
    const after = cameAfter(came, freeze(off), freeze(JSON.parse(JSON.stringify(off))));
    assert.deepEqual(after.prompts.map(p => `${p.identifier}=${p.content}`).sort(), ['a=Old', 'b=B', 'd=D']); assert.deepEqual(after.prompt_order, came.prompt_order); assert.equal(after.temperature, 0.7);
    // (an older copy of mine, the rest was changed since)
    const older = JSON.parse(JSON.stringify(off)); older.prompts.find(p => p.identifier === 'b').content = 'B before'; assert.deepEqual(cameAfter(came, off, older).prompts.map(p => `${p.identifier}=${p.content}`).sort(), ['a=Old', 'b=B before', 'd=D']);
});
