// Auto-Loadouts: main.cjs with a small SillyTavern that behaves like the real one
// where it matters: a connection profile brings its own preset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildSteps } = require('../../addons/char-loadouts/steps.cjs');
const { splitNames } = require('../../addons/char-loadouts/schema.cjs');
const carry = require('../../addons/char-loadouts/carry.cjs');
const main = require('../../addons/char-loadouts/main.cjs');

const HERE = { url: 'http://localhost:8000/' };
const clone = v => JSON.parse(JSON.stringify(v));

function setup() {
    const store = new Map(), page = new Map(), panel = new Map(), menu = [], sent = [], steps = [];
    const make = () => ({
        avatar: 'Aria.png', groupId: '', characterName: 'Aria', chatId: 'chat-1', stTags: ['fantasy'], cardTags: ['knight'], isGenerating: false,
        current: { profile: 'P1', preset: 'Balanced', persona: 'Alex', lorebooks: ['Base'], theme: 'Dark' },
        options: { profiles: ['P1', 'P2'], presets: ['Balanced', 'Medieval', 'Own', 'mood=dark'], personas: ['Alex', 'Rowen'], lorebooks: ['Base', 'Kingdom', 'A, B'], themes: ['Dark', 'Azure', 'Parchment'], allTags: ['fantasy'], characters: [] },
    });
    const st = make();
    const tabs = new Map([['tab', st]]); // each with a state of its own, the first one in front
    const hooks = {}; // before: called before each step
    const brings = { P1: 'Balanced', P2: 'Own' };
    const list = { profile: 'profiles', preset: 'presets', persona: 'personas', theme: 'themes' };
    const keyOf = s => `${s.avatar}|${s.groupId}|${s.chatId}`;
    const work = {
        'read-snapshot': (job, st) => ({ ok: true, snapshot: clone(st) }),
        'apply-steps': (job, st) => {
            steps.push(clone(job.steps));
            const applied = [], errors = [], gone = [], css = st.css;
            let stopped = '';
            for (const s of job.steps) {
                hooks.before?.(s, st);
                if (job.key !== keyOf(st)) { stopped = 'chat'; break; }
                if (st.isGenerating) { stopped = 'busy'; break; }
                if (s.slot === 'lorebooks') {
                    st.current.lorebooks = [...st.current.lorebooks.filter(b => !s.off.includes(b)), ...s.on];
                    applied.push('books');
                } else if (st.options[list[s.slot]].includes(s.name)) {
                    st.current[s.slot] = s.name;
                    if (s.slot === 'profile') st.current.preset = brings[s.name];
                    if (s.slot === 'theme') st.css = s.css ?? `css of ${s.name}`;
                    applied.push(s.label);
                } else if (!s.quiet) errors.push(`gone: ${s.name}`);
                else gone.push(s.slot);
            }
            return { ok: !errors.length, applied, errors, stopped, gone, css, afterState: clone(st) };
        },
    };
    const api = {
        storage: { get: (k, d) => (store.has(k) ? clone(store.get(k)) : d), set: (k, v) => store.set(k, clone(v)) },
        sillytavern: { url: () => HERE.url, folder: () => 'X:/st' },
        pages: {
            count: () => 1, addScript() {}, handle: (c, fn) => page.set(c, fn),
            run: code => {
                const id = /runJob\("([^"]+)"\)/.exec(code)[1];
                for (const [token, state] of tabs) {
                    const job = page.get('job-pull')(HERE, id, token);
                    if (job.claimed) page.get('job-done')(HERE, id, work[job.kind](job, state), token);
                }
            },
        },
        sidepanel: { handle: (c, fn) => panel.set(c, fn), send: m => sent.push(m) },
        menu: { add: i => menu.push(i) },
        log() {},
    };
    main.activate(api);
    const call = (c, a) => panel.get(c)(a);
    const rule = (name, match, loadout, extra = {}) => call('save-rule', { rule: { id: name, name, scope: match.avatar ? 'character' : match.tags ? 'tag' : 'default', match, loadout, ...extra } });
    const chat = (avatar, chatId = 'chat-1', token = 'tab', from = HERE) => { const st = tabs.get(token) || make(); Object.assign(st, { avatar, characterName: avatar.replace('.png', ''), chatId, stTags: [] }); return page.get('context-changed')(from, clone(st), token); };
    return { st, tabs, make, hooks, store, steps, call, rule, chat, page, menu, sent };
}
const each = fn => async () => { const t = setup(); try { await fn(t); } finally { main.deactivate(); } };

test('steps: the profile first, exact names as they are, lorebooks in one step', () => {
    assert.deepEqual(buildSteps([
        { slot: 'theme', to: 'Midnight' }, { slot: 'preset', to: 'mood=dark|2' }, { slot: 'profile', to: 'P2' }, { slot: 'persona', to: 'Sir "Rowen"' },
        { slot: 'lorebooks', add: ['A, B'], remove: ['Old'] },
    ], ['theme']).map(s => [s.slot, s.name ?? [s.off, s.on], s.quiet]), [
        ['profile', 'P2', false], ['preset', 'mood=dark|2', false], ['persona', 'Sir "Rowen"', false], ['lorebooks', [['Old'], ['A, B']], false], ['theme', 'Midnight', true],
    ]);
});

test('names with a comma stay whole when they are known', () => {
    assert.deepEqual(splitNames('A, B, C', ['A, B']), ['A, B', 'C']);
    assert.deepEqual(splitNames('a, b,C', ['A, B', 'A, B, C']), ['A, B', 'C']);
    assert.deepEqual(splitNames('A, B, C'), ['A', 'B', 'C']);
    assert.deepEqual(splitNames('A, Bee', ['A, B']), ['A', 'Bee']);
    assert.deepEqual(splitNames(' ,, x\ny ,'), ['x', 'y']);
    assert.deepEqual(splitNames(''), []);
});

test('a rule with a profile and the preset in use ends with that preset', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { profile: 'P2', preset: 'Balanced' });
    const res = await t.chat('Aria.png');
    assert.equal(res.ok, true);
    assert.deepEqual([t.st.current.profile, t.st.current.preset], ['P2', 'Balanced']);
}));

test('a name that is gone is said, and nothing else is taken for it', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { preset: 'Mediev', theme: 'Azure' });
    const res = await t.chat('Aria.png');
    assert.deepEqual([res.ok, res.errors, t.st.current.preset, t.st.current.theme], [false, ['gone: Mediev'], 'Balanced', 'Azure']);
}));

test('the same chat loading again keeps what was chosen by hand; opened anew the rule counts', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { preset: 'Medieval' });
    await t.chat('Aria.png');
    t.st.current.preset = 'Own';
    assert.equal((await t.chat('Aria.png')).skipped, true);
    assert.equal(t.st.current.preset, 'Own');
    await t.chat('Bea.png');
    assert.equal(t.st.current.preset, 'Own'); // changed by hand: it isn't the rule's any more
    await t.chat('Aria.png');
    assert.equal(t.st.current.preset, 'Medieval');
}));

test('in a chat no rule is about, what was there before comes back', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { profile: 'P2', persona: 'Rowen', theme: 'Azure', lorebooks: { mode: 'add', names: ['Kingdom'] } });
    t.st.current.preset = 'mood=dark'; // chosen by hand on P1
    const before = clone(t.st.current);
    await t.chat('Aria.png');
    assert.deepEqual(t.st.current, { profile: 'P2', preset: 'Own', persona: 'Rowen', theme: 'Azure', lorebooks: ['Base', 'Kingdom'] });
    t.st.current.lorebooks.push('A, B'); // by hand, during the chat
    await t.chat('Bea.png');
    assert.deepEqual(t.st.current, { ...before, lorebooks: ['Base', 'A, B'] });
    assert.deepEqual(t.store.get('carried').slots, {});
}));

test('from one rule to the next: the value from before the first one is kept', each(async t => {
    await t.rule('a', { avatar: 'Aria.png' }, { theme: 'Azure', lorebooks: { mode: 'replace', names: ['Kingdom'] } });
    await t.rule('b', { avatar: 'Bea.png' }, { theme: 'Parchment' });
    await t.rule('c', { avatar: 'Cai.png' }, { theme: 'Gone' });
    await t.chat('Aria.png');
    assert.deepEqual(t.st.current.lorebooks, ['Kingdom']);
    await t.chat('Bea.png');
    assert.deepEqual([t.st.current.theme, t.st.current.lorebooks], ['Parchment', ['Base']]);
    await t.chat('Cai.png'); // its theme is gone: it stays, but isn't forgotten
    assert.equal(t.st.current.theme, 'Parchment');
    await t.chat('Dee.png');
    assert.equal(t.st.current.theme, 'Dark');
}));

test('while an answer is written nothing is set; afterwards it is', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { theme: 'Azure' });
    t.st.isGenerating = true;
    assert.equal((await t.chat('Aria.png')).skipped, true);
    assert.equal(t.st.current.theme, 'Dark');
    t.st.isGenerating = false;
    assert.equal((await t.chat('Aria.png')).applied, true);
    assert.equal(t.st.current.theme, 'Azure');
}));

test('paused, turned off, no chat, another SillyTavern: nothing happens', each(async t => {
    await t.rule('r', { avatar: '' }, { theme: 'Azure' });
    await t.call('save-settings', { paused: true });
    await t.chat('Aria.png');
    await t.call('save-settings', { paused: false, autoApply: false });
    await t.chat('Bea.png');
    await t.call('save-settings', { autoApply: true });
    await t.chat('', '');
    assert.equal((await t.chat('Cai.png', 'c', 'x', { url: 'http://other-pc:8000/' })).ok, false);
    assert.equal(t.st.current.theme, 'Dark');
    assert.equal(t.steps.length, 0);
}));

test('Revert: the preset a profile replaced comes back too, and later changes stay', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { profile: 'P2', lorebooks: { mode: 'add', names: ['Kingdom'] } });
    t.st.current.preset = 'mood=dark';
    await t.chat('Aria.png');
    t.st.current.lorebooks.push('A, B');
    t.st.current.theme = 'Azure';
    const { activity } = await t.call('init');
    const res = await t.call('revert-activity', { activityId: activity[0].id });
    assert.equal(res.ok, true);
    assert.deepEqual(t.st.current, { profile: 'P1', preset: 'mood=dark', persona: 'Alex', theme: 'Azure', lorebooks: ['Base', 'A, B'] });
    await t.chat('Bea.png');
    assert.equal(t.st.current.theme, 'Azure');
}));

test('no connection profile before: said, not made up', each(async t => {
    t.st.current.profile = '';
    await t.rule('r', { avatar: 'Aria.png' }, { profile: 'P2' });
    await t.chat('Aria.png');
    const { activity } = await t.call('init');
    const res = await t.call('revert-activity', { activityId: activity[0].id });
    assert.match(res.message, /no connection profile before/);
    assert.match(activity[0].hint, /stays on in other chats too/);
    assert.equal(t.st.current.profile, 'P2');
    await t.chat('Bea.png');
    assert.equal(t.st.current.profile, 'P2');
}));

test('the editor: lists as typed; capture, export, import, delete', each(async t => {
    await t.call('init');
    const saved = await t.call('save-rule', { rule: { name: 'x', scope: 'tag', match: { tags: 'fantasy, dark elf' }, loadout: { lorebooks: { mode: 'replace', names: 'A, B, Base' } } } });
    assert.deepEqual([saved.savedRule.match.tags, saved.savedRule.loadout.lorebooks.names], [['fantasy', 'dark elf'], ['A, B', 'Base']]);
    const cap = await t.call('capture-rule', { scope: 'chat', name: 'Aria Chat 1' });
    assert.deepEqual([cap.savedRule.scope, cap.savedRule.match.chatId, cap.savedRule.loadout.profile], ['chat', 'chat-1', 'P1']);
    const exp = await t.call('export-rules');
    assert.equal((await t.call('import-rules', { jsonText: exp.json, merge: false })).importedCount, 2);
    assert.equal((await t.call('delete-rule', { id: saved.savedRule.id })).rules.length, 1);
    assert.equal(t.menu.length, 1);
}));

test('the list isn\'t filled with the same failure', each(async t => {
    await t.rule('r', { avatar: '' }, { theme: 'Gone' });
    for (const who of ['Aria.png', 'Bea.png', 'Cai.png']) await t.chat(who);
    assert.equal((await t.call('init')).activity.length, 1);
}));

test('random chats, rules and changes by hand: without rules in the end, all is as the user left it', async () => {
    let seed = 7;
    const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 12) % n; };
    const pick = list => list[rnd(list.length)];
    for (let round = 0; round < 800; round++) {
        await each(async t => {
            const books = ['Base', 'Kingdom', 'A, B'];
            for (const who of ['Aria.png', 'Bea.png', 'Cai.png']) {
                if (rnd(4)) await t.rule(who, { avatar: who }, {
                    profile: rnd(2) ? pick(['P1', 'P2']) : null, preset: rnd(2) ? pick(['Balanced', 'Medieval', 'Own', 'mood=dark']) : null,
                    theme: rnd(2) ? pick(['Azure', 'Parchment', 'Dark']) : null, persona: rnd(2) ? pick(['Alex', 'Rowen']) : null,
                    lorebooks: { mode: pick(['keep', 'add', 'replace']), names: books.filter(() => rnd(2)) },
                });
            }
            t.st.current.preset = pick(['Balanced', 'mood=dark']);
            const mine = clone(t.st.current); // what the user would have without rules
            for (let i = 0; i < 12; i++) await t.chat(pick(['Aria.png', 'Bea.png', 'Cai.png', 'Dee.png']));
            await t.chat('Zed.png', 'end');
            t.st.current.lorebooks.sort(); mine.lorebooks.sort();
            assert.deepEqual(t.st.current, mine);
        })();
    }
});

const FULL = { profile: 'P2', persona: 'Rowen', theme: 'Azure', lorebooks: { mode: 'add', names: ['Kingdom'] } };

test('going back that is cut short is finished in the next chat, or after the answer', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, FULL);
    const mine = clone(t.st.current);
    await t.chat('Aria.png');
    t.hooks.before = (s, st) => { if (s.slot === 'persona') st.chatId = 'other'; }; // the user opens another chat meanwhile
    await t.chat('Bea.png');
    assert.equal(t.st.current.theme, 'Azure');
    t.hooks.before = null;
    await t.chat('Cai.png');
    assert.deepEqual(t.st.current, mine);

    await t.chat('Aria.png');
    t.hooks.before = (s, st) => { if (s.slot === 'persona') st.isGenerating = true; };
    const res = await t.chat('Bea.png');
    assert.match(res.errors.join(), /applied when it is done/);
    t.hooks.before = null; t.st.isGenerating = false;
    await t.chat('Bea.png'); // told again after the answer
    assert.deepEqual(t.st.current, mine);
}));

test('two tabs: each has its own memory, and the work is done in the tab it is about', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { theme: 'Azure', lorebooks: { mode: 'add', names: ['Kingdom'] } });
    t.tabs.set('two', t.make());
    const two = t.tabs.get('two');
    await t.chat('Aria.png', 'c', 'two');
    assert.deepEqual([t.st.current.theme, two.current.theme], ['Dark', 'Azure']);
    await t.chat('Bea.png', 'c', 'tab'); // a chat without a rule in the other tab
    assert.deepEqual(t.st.current.lorebooks, ['Base']);
    await t.chat('Bea.png', 'c', 'two');
    assert.deepEqual([two.current.theme, two.current.lorebooks], ['Dark', ['Base']]);
}));

test('after a new start the last memory counts, if the values are still the rule\'s', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { theme: 'Azure', persona: 'Rowen' });
    await t.chat('Aria.png');
    t.tabs.clear();
    t.tabs.set('new', t.make());
    Object.assign(t.tabs.get('new').current, { theme: 'Azure', persona: 'Alex' });
    await t.chat('Bea.png', 'c', 'new');
    assert.deepEqual([t.tabs.get('new').current.theme, t.tabs.get('new').current.persona], ['Dark', 'Alex']);
}));

test('a persona SillyTavern has locked to the chat stays', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { persona: 'Rowen' });
    await t.chat('Aria.png');
    t.st.current.personaLocked = true;
    await t.chat('Bea.png');
    assert.equal(t.st.current.persona, 'Rowen');
    t.st.current.personaLocked = false; // the next one isn't locked, but Rowen is no longer the rule's
    await t.chat('Cai.png');
    assert.equal(t.st.current.persona, 'Rowen');
}));

test('two rules with one profile: the second gets the profile\'s own preset', each(async t => {
    await t.rule('a', { avatar: 'Aria.png' }, { profile: 'P2', preset: 'Medieval' });
    await t.rule('b', { avatar: 'Bea.png' }, { profile: 'P2' });
    t.st.current.preset = 'mood=dark';
    await t.chat('Aria.png');
    await t.chat('Bea.png');
    assert.deepEqual([t.st.current.profile, t.st.current.preset], ['P2', 'Own']);
    await t.chat('Cai.png');
    assert.deepEqual([t.st.current.profile, t.st.current.preset], ['P1', 'mood=dark']);
}));

test('Custom CSS that was never saved comes back with the theme', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { theme: 'Azure' });
    t.st.css = 'mine';
    await t.chat('Aria.png');
    assert.equal(t.st.css, 'css of Azure');
    await t.chat('Bea.png');
    assert.deepEqual([t.st.current.theme, t.st.css], ['Dark', 'mine']);
}));

test('Revert while an answer is written: says so, does nothing, forgets nothing', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { theme: 'Azure' });
    await t.chat('Aria.png');
    const { activity } = await t.call('init');
    t.st.isGenerating = true;
    const res = await t.call('revert-activity', { activityId: activity[0].id });
    assert.match(res.errors.join(), /Try again when it is done/);
    t.st.isGenerating = false;
    await t.chat('Bea.png');
    assert.equal(t.st.current.theme, 'Dark');
}));

test('a value from before that is gone is given up, not tried for ever', each(async t => {
    await t.rule('r', { avatar: 'Aria.png' }, { theme: 'Azure' });
    await t.chat('Aria.png');
    t.st.options.themes = ['Azure', 'Parchment'];
    assert.deepEqual((await t.chat('Bea.png')).errors, []);
    assert.deepEqual(t.store.get('carried').slots, {});
}));

test('carry: nothing remembered, nothing wanted', () => {
    const cur = { profile: 'P', preset: 'x', persona: '', theme: 'T', lorebooks: ['a'] };
    assert.deepEqual(carry.wantedLoadout(cur, null, {}).back, []);
    assert.deepEqual(carry.settle({}, cur, cur, null), {});
});
