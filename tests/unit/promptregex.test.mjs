// The rules for the regexes of a preset (shared/promptregex.js): which prompt they go with, order, copying, changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternOf, marksOf, ties, tieKeeper, MANY, placeFor, sortLike, sameRegex, copyRegexes, regexChanges, lostTies, rememberTies, kindOf, runsOn, compareOrders, moveScripts, runOne } from '../../shared/promptregex.js';

const X = (id, findRegex, more = {}) => ({ id, scriptName: id, findRegex, replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, ...more });
const P = (identifier, content, more = {}) => ({ identifier, name: identifier, content, ...more });
const O = (...ids) => ids.map(x => ({ identifier: x.replace(/^-/, ''), enabled: !x.startsWith('-') }));
const ids = list => list.map(x => x.id).join(' ');
const pairs = m => [...m].map(([k, v]) => `${k}:${v.join('+')}`).join(' ');

test('the find field: with and without slashes', () => {
    assert.deepEqual(patternOf('/a\\/b/gi'), { source: 'a\\/b', flags: 'gi' });
    assert.deepEqual(patternOf('plain'), { source: 'plain', flags: '' });
    assert.deepEqual(patternOf(null), { source: '', flags: '' });
});

test('a regex is known by the tags it looks for', () => {
    for (const [find, marks] of [
        ['/<status>([\\s\\S]*?)<\\/status>/g', ['<status']],
        ['/<\\/?Status_Bar(\\s[^>]*)?>/gi', ['<status_bar']],
        ['<div class="x">[\\s\\S]*?<\\/div>', ['div class="x">']],               // tags of the page say nothing, its other text does
        ['/<(?:\\/)?mood\\b[^>]*>/', ['<mood']],
        ['/(?<name>\\w+) <plan>/', ['<plan']],                                   // the name of a group is no tag
        ['/<状态栏>[\\s\\S]*<\\/状态栏>/', ['<状态栏']],
        ['/<a>x<\\/a><scene_1>/', ['<scene_1']],
        ['/<(status|mood)>([\\s\\S]*?)<\\/\\1>/g', ['<status', '<mood']],          // a choice of tags
        ['/<(?:think|thinking)>[\\s\\S]*?<\\/(?:think|thinking)>/', ['<think', '<thinking']],
        ['/<think(?:ing)?>/', ['<think', '<thinking']],
        ['/<\\/?characters?>/', ['<character', '<characters']],
        ['/(?!<status>)<mood>/', ['<mood']],                                     // what must not stand there says nothing
        ['/(?<!<plan>)<mood>/', ['<mood']],
        ['/<(?<tag>note|memo)>.*<\\/\\k<tag>>/', ['<note', '<memo']],
    ]) assert.deepEqual(marksOf(find).map(m => m.replace(/^<(?=div )/, '')), marks, find);
});

test('or else by the plain text in it; what is too short or not sure to stand there doesn\'t count', () => {
    assert.deepEqual(marksOf('/\\[Weather: (.*?)\\]/g'), ['[weather:']);
    assert.deepEqual(marksOf('/(?:Time|Location report):/'), ['location report']);
    assert.deepEqual(marksOf('/【时间】(.*)/'), ['【时间】']);
    assert.deepEqual(marksOf('/(?!Chapter one)\\d+/'), []);
    for (const none of ['/\\n{3,}/g', '/^\\s+|\\s+$/g', '/[“”]/g', '/\\*/g', '/ab?/', '', null, '/<[^>]+>/g', '/[/']) assert.deepEqual(marksOf(none), [], String(none));
});

const PROMPTS = [P('main', 'Write.'), P('box', 'End with <status>mood</status>.'), P('box2', 'Use </Status> at the end, and [Weather: sun].'), P('other', 'A <status_bar> is something else.'), P('chat', '<status>', { marker: true })];

test('ties: one, several or none; whole tags only; SillyTavern\'s own entries don\'t count', () => {
    const T = ties([X('a', '/<status>.*?<\\/status>/s'), X('b', '/\\[weather: .*?\\]/i'), X('c', '/\\n+/'), X('d', '/<status_bar>/'), null, { findRegex: 'x' }], PROMPTS);
    assert.equal(pairs(T), 'a:box+box2 b:box2 c: d:other');
});

test('what many prompts name is about the whole preset', () => {
    const many = Array.from({ length: MANY + 1 }, (_, i) => P(`p${i}`, 'think in <think>'));
    assert.equal(pairs(ties([X('a', '/<think>/')], many)), 'a:');
    assert.equal(ties([X('a', '/<think>/')], many.slice(1)).get('a').length, MANY);
});

test('a tie set by hand wins, as long as its prompt is there', () => {
    const s = [X('a', '/<status>/'), X('b', '/\\n/')];
    assert.equal(pairs(ties(s, PROMPTS, { links: { a: ['main'], b: ['gone', 'main'] } })), 'a:main b:main');
    assert.equal(pairs(ties(s, PROMPTS, { links: { a: ['gone'], b: 'broken' } })), 'a:box+box2 b:');
    assert.equal(pairs(ties(s, PROMPTS, { links: null })), 'a:box+box2 b:');
});

test('the keeper gives the same answers and only looks at what changed', () => {
    const s = [X('a', '/<status>/'), X('b', '/\\[weather: /')];
    let read = 0;
    const text = p => { read++; return p.content; }, keep = tieKeeper();
    assert.equal(pairs(keep(s, PROMPTS, { text })), pairs(ties(s, PROMPTS)));
    const next = PROMPTS.map(p => (p.identifier === 'main' ? { ...p, content: 'Now <status> here too.' } : p));
    assert.equal(pairs(keep(s, next, { text })), pairs(ties(s, next)));
    assert.equal(pairs(keep([X('n', '/<status_bar>/'), ...s], next)), pairs(ties([X('n', '/<status_bar>/'), ...s], next)));
    assert.equal(pairs(keep([], [])), '');
});

test('a new regex goes behind those of its prompt, else of the nearest prompt above, else to the end', () => {
    const s = [X('a'), X('b'), X('c'), X('free')], T = new Map([['a', ['p1']], ['b', ['p3']], ['c', ['p1', 'p3']], ['free', []]]), order = O('p1', 'p2', 'p3', 'p4');
    assert.equal(placeFor(s, T, ['p1'], order), 3);   // c goes with p1 as well
    assert.equal(placeFor(s.slice(0, 2), T, ['p2'], order), 1);
    assert.equal(placeFor(s.slice(0, 2), T, ['p4'], order), 2);
    assert.equal(placeFor([X('free')], T, ['p1'], order), 1);
    assert.equal(placeFor(s, T, ['not listed'], order), 4);
    assert.equal(placeFor([], T, ['p1'], order), 0);
});

test('sorting like the prompts: only those with a prompt change places, equal ones keep their order', () => {
    const s = [X('z'), X('b1'), X('a1'), X('free'), X('b2'), X('a2')], T = new Map([['z', ['off', 'c']], ['b1', ['b']], ['b2', ['b']], ['a1', ['a']], ['a2', ['a', 'c']], ['free', []]]);
    const out = sortLike(s, T, O('-off', 'a', 'b', 'c'));
    assert.equal(ids(out), 'a1 a2 b1 free b2 z');     // z: its prompt that is on counts
    assert.equal(ids(s), 'z b1 a1 free b2 a2');       // a new list
    assert.equal(ids(sortLike(s, new Map(), O('a'))), ids(s));
    assert.equal(ids(sortLike(s, T, O('-off'))), ids(s));
});

test('moving regexes by hand', () => {
    const s = [X('a'), X('b'), X('c')];
    assert.equal(ids(moveScripts(s, 'c', 'a')), 'c a b');
    assert.equal(ids(moveScripts(s, 'a', null)), 'b c a');
    assert.equal(ids(moveScripts(s, 'a', 'a')), 'a b c');
    assert.equal(ids(moveScripts(s, 'gone', 'a')), 'a b c');
});

test('the same regex: name, id and switch don\'t matter', () => {
    assert.equal(sameRegex(X('a', '/x/'), X('b', '/x/', { disabled: true, scriptName: 'other' })), true);
    assert.equal(sameRegex(X('a', '/x/'), X('a', '/x/', { promptOnly: true })), false);
    assert.equal(sameRegex(X('a', '/x/'), X('a', '/x/', { replaceString: 'y' })), false);
    assert.equal(sameRegex({ findRegex: 'x' }, { findRegex: 'x', trimStrings: [], minDepth: null, markdownOnly: false }), true);
});

test('copying along: in their order, not twice, never two with one id', () => {
    let n = 0;
    const newId = () => `new${++n}`, from = [X('a', '/<status>1/'), X('b', '/<status>2/'), X('c', '/<status>3/')];
    const target = { prompts: [P('main', ''), P('copy', '<status>')], order: O('main', 'copy'), scripts: [X('m', '/zzzzzz/'), X('b', '/something else/'), X('q', '/<status>3/')] };
    const r = copyRegexes(from, target, { newId, promptIds: ['copy'] });
    assert.equal(r.added, 2);
    assert.equal(ids(r.scripts), 'm b q a new1');
    assert.equal(r.scripts[4].findRegex, '/<status>2/');
    assert.notEqual(r.scripts[3], from[0]);
    assert.equal(ids(target.scripts), 'm b q');
    assert.equal(copyRegexes([from[2]], target, { newId, promptIds: ['copy'] }).added, 0);
    assert.equal(ids(copyRegexes(from.slice(0, 1), { prompts: null, order: null, scripts: null }, { newId }).scripts), 'a');
});

test('what changed', () => {
    const was = [X('a', '/1/'), X('b', '/2/'), X('c', '/3/'), X('d', '/4/')], now = [X('d', '/4/'), X('a', '/1/', { disabled: true }), X('c', '/33/', { scriptName: 'Sea' }), X('e', '/5/')];
    assert.deepEqual(regexChanges(was, now).map(c => `${c.name}: ${c.what}`), ['d: moved', 'a: off', 'Sea: changed', 'e: added', 'b: removed']);
    assert.deepEqual(regexChanges(was, structuredClone(was)), []);
    assert.deepEqual(regexChanges(null, undefined), []);
});

test('a tag that was renamed in the prompt', () => {
    const s = [X('a', '/<status>/'), X('b', '/<status>/', { disabled: true }), X('c', '/\\n/')], last = rememberTies(new Map(), s, ties(s, PROMPTS), PROMPTS);
    const now = PROMPTS.map(p => ({ ...p, content: p.content.replace(/status>/gi, 'state>') }));
    assert.deepEqual(lostTies(s, last, ties(s, now), now), [{ id: 'a', name: 'a', mark: '<status>', prompts: ['box', 'box2'] }]);
    const one = PROMPTS.map(p => (p.identifier === 'box' ? { ...p, content: '<state>' } : p));
    assert.deepEqual(lostTies(s, last, ties(s, one), one), []);            // another prompt still names it
    const gone = PROMPTS.filter(p => !p.identifier.startsWith('box'));
    assert.deepEqual(lostTies(s, last, ties(s, gone), gone), []);          // the prompts were deleted: nothing was renamed
    // it names what stood in the prompt, not another tag of the regex
    const two = [X('m', '/<mood_board>|<status>/')], lm = rememberTies(new Map(), two, ties(two, PROMPTS), PROMPTS);
    assert.equal(lostTies(two, lm, ties(two, now), now)[0].mark, '<status>');
    // ordinary words come and go
    const word = [X('w', '/\\bsymphony\\b/i')], wp = [P('p', 'No symphony here.')], lw = rememberTies(new Map(), word, ties(word, wp), wp), wn = [P('p', 'Nothing.')];
    assert.deepEqual(lostTies(word, lw, ties(word, wn), wn), []);
    // the regex itself was changed: the prompt never had the new tag
    const other = [X('a', '/<memory>/')];
    assert.deepEqual(lostTies(other, rememberTies(last, other, ties(other, PROMPTS), PROMPTS), ties(other, PROMPTS), PROMPTS), []);
});

test('what a regex changes, and when SillyTavern runs it', () => {
    assert.equal(kindOf(X('a')), 'screen');
    assert.equal(kindOf(X('a', '/x/', { markdownOnly: false, promptOnly: true })), 'ai');
    assert.equal(kindOf(X('a', '/x/', { promptOnly: true })), 'both');
    assert.equal(kindOf(X('a', '/x/', { markdownOnly: false })), 'chat');
    assert.equal(runsOn(X('a', '/x/'), 'screen', { place: 2 }), true);
    assert.equal(runsOn(X('a', '/x/'), 'ai', { place: 2 }), false);
    assert.equal(runsOn(X('a', '/x/', { promptOnly: true }), 'ai', { place: 2 }), true);
    assert.equal(runsOn(X('a', '/x/', { markdownOnly: false }), 'chat', { place: 2 }), true);
    assert.equal(runsOn(X('a', '/x/', { markdownOnly: false }), 'screen', { place: 2 }), false);
    assert.equal(runsOn(X('a', '/x/', { disabled: true }), 'screen', { place: 2 }), false);
    assert.equal(runsOn(X('a', '/x/'), 'screen', { place: 1 }), false);
    for (const [min, max, depth, yes] of [[2, null, 1, false], [2, null, 2, true], [null, 3, 4, false], [null, 3, 3, true], [0, 0, 0, true], [null, null, 9, true], [5, null, undefined, true], ['', '', 0, true], ['', '', 1, false]]) assert.equal(runsOn(X('a', '/x/', { minDepth: min, maxDepth: max }), 'screen', { place: 2, depth }), yes, `${min} ${max} ${depth}`);
});

const run = (s, text) => { const { source, flags } = patternOf(s.findRegex); return text.replace(new RegExp(source, flags), s.replaceString); };
test('two orders are run and compared', () => {
    const s = [X('a', '/lamp/g', { replaceString: 'sun' }), X('b', '/sun/g', { replaceString: 'moon' }), X('c', '/x/g', { promptOnly: true, markdownOnly: false })], back = [s[1], s[0], s[2]];
    const r = compareOrders(s, back, [{ text: 'a lamp' }, { text: 'nothing' }], run);
    assert.deepEqual(r, { checked: 2, stopped: false, differ: [{ text: 'a lamp', on: 'screen', before: 'a moon', after: 'a sun' }] });
    assert.equal(compareOrders(s, [s[0], s[2], s[1]], [{ text: 'a lamp x' }], run).differ.length, 0);
    // what comes out differently each time ({{random}}) says nothing about the order
    let n = 0;
    assert.equal(compareOrders([X('a', '/a/', { replaceString: '1' }), X('b', '/b/')], [X('b', '/b/'), X('a', '/a/')], [{ text: 'ab' }], (q, t) => t + n++).differ.length, 0);
    // a broken one is left out, a slow one ends it
    assert.equal(compareOrders([X('a', '/(/'), s[0], s[1]], [s[1], s[0], X('a', '/(/')], [{ text: 'lamp' }], run).differ.length, 1);
    let t = 0;
    assert.deepEqual(compareOrders(s, back, [{ text: 'q' }, { text: 'lamp' }], (q, x) => { t += 400; return x; }, { budget: 500, now: () => t }).stopped, true);
});

test('copying over a prompt: the older version of its regex is replaced in its place', () => {
    const newId = () => 'new', target = { prompts: [P('copy', '<status>')], order: O('copy'), scripts: [X('m', '/zz/'), X('a', '/<status>/', { replaceString: 'old', disabled: true }), X('q', '/yy/')] };
    const r = copyRegexes([X('a', '/<status>/', { replaceString: 'new' })], target, { newId, promptIds: ['copy'], replace: true });
    assert.deepEqual([ids(r.scripts), r.scripts[1].replaceString, r.added], ['m a q', 'new', 1]);
    // copied under another id before: the same name and find
    const t2 = { ...target, scripts: [X('other', '/<status>/', { scriptName: 'a', replaceString: 'old' })] };
    const r2 = copyRegexes([X('a', '/<status>/', { replaceString: 'new' })], t2, { newId, promptIds: ['copy'], replace: true });
    assert.deepEqual([ids(r2.scripts), r2.scripts[0].replaceString], ['other', 'new']);
    assert.equal(ids(copyRegexes([X('a', '/<status>/', { replaceString: 'new' })], target, { newId, promptIds: ['copy'] }).scripts), 'm a new q');
});

test('two with one id, and some without: each is itself', () => {
    const a = X('a', '/1/'), b = X('a', '/2/'), none = { ...X('n', '/3/'), id: undefined };
    assert.deepEqual(regexChanges([a, b], structuredClone([a, b])), []);
    assert.deepEqual(regexChanges([a, b], [a, { ...b, disabled: true }]).map(c => c.what), ['off']);
    assert.deepEqual(regexChanges([none], [{ ...none, id: 'given' }]), []);       // SillyTavern gives ids to the live list only
    assert.deepEqual(moveScripts([a, b], b, a).map(s => s.findRegex), ['/2/', '/1/']);
    const x = X('a', '/lamp/', { replaceString: 'sun' }), y = X('a', '/sun/', { replaceString: 'moon' });
    assert.equal(compareOrders([x, y], [y, x], [{ text: 'lamp' }], run).differ.length, 1);
});

test('running one like SillyTavern', () => {
    assert.equal(runOne(X('a', '/<s>(.*?)<\\/s>/g', { replaceString: '[$1|{{match}}|$2]' }), 'x <s>hi</s> y'), 'x [hi|<s>hi</s>|2] y'); // (a group that isn't there: SillyTavern puts the place of the match)
    assert.equal(runOne(X('a', '(?<who>\\w+)!', { replaceString: '$<who>?', trimStrings: ['e'] }), 'hello! there!'), 'hllo? there!');
    assert.equal(runOne(X('a', '/(/', { replaceString: 'x' }), '('), '(');
    assert.equal(runOne(X('a', '/a/q', { replaceString: 'x' }), 'a /a/q'), 'a x');
    assert.equal(runOne(X('a', '/a/', { replaceString: null }), 'a'), '');
});
