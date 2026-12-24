// The rules for the regexes of a preset (shared/promptregex.js): which prompt they go with, order, copying, changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { replacedSince, baseWith, patternOf, marksOf, ties, tieKeeper, MANY, placeFor, sortLike, sameRegex, copyRegexes, regexChanges, lostTies, rememberTies, kindOf, runsOn, compareOrders, moveScripts, runOne, LINKS, linksIn, withLinks, deletedWith, follow, followAll, baseOf, carryRegexes, tiesOfEach, clearOnes, copyLinks } from '../../shared/promptregex.js';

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

// ---- Attached by hand ----
const L = links => ({ [LINKS]: { links } }), plain = o => JSON.parse(JSON.stringify(o));

test('links are read from a preset somebody else made: only what fits', () => {
    const s = [X('a'), X('b'), X('twice'), X('twice'), X('toString')], p = [P('p1', ''), P('p2', ''), P('mark', '', { marker: true })];
    assert.deepEqual(plain(linksIn(L({ a: ['p1', 'gone', 'p1', 5, 'mark'], b: ['gone'], twice: ['p1'], none: ['p1'] }), s, p)), { a: ['p1'] });
    for (const bad of [null, undefined, {}, { [LINKS]: null }, { [LINKS]: 'x' }, L(null), L('x'), L([['a']]), L({ a: 'p1' }), L({ a: null })]) assert.deepEqual(plain(linksIn(bad, s, p)), {});
    assert.equal(linksIn(L({}), s, p).toString, undefined);
});

test('links are written without touching anything else, and leave nothing behind', () => {
    const was = { regex_scripts: [], other: 1 }, e = withLinks(was, { a: ['p1'], b: [] });
    assert.deepEqual(e, { regex_scripts: [], other: 1, [LINKS]: { links: { a: ['p1'] } } });
    assert.deepEqual(was, { regex_scripts: [], other: 1 });
    assert.deepEqual(withLinks(e, {}), was);
    assert.deepEqual(withLinks({ [LINKS]: { links: { a: ['p1'] }, more: 1 } }, {}), { [LINKS]: { more: 1 } });
    assert.deepEqual(withLinks(undefined, { a: ['p1'] }), { [LINKS]: { links: { a: ['p1'] } } });
});

test('deleted with its prompt: only with the last one it is attached to', () => {
    const s = [X('a'), X('b'), X('c'), X('d')], links = { a: ['p1'], b: ['p1', 'p2'], c: ['p3'] };
    const one = deletedWith(s, links, ['p1']);
    assert.equal(ids(one.gone), 'a'); assert.deepEqual(plain(one.links), { b: ['p2'], c: ['p3'] });
    assert.equal(ids(deletedWith(s, links, ['p1', 'p2']).gone), 'a b');
    assert.equal(ids(deletedWith(s, links, ['p9']).gone), '');
});

const F = (list, links, was, now, moved) => { const s = list.split(' ').map(i => X(i)), r = follow(s, links, O(...was.split(' ')), O(...now.split(' ')), moved.split(' ')); return ids(r.scripts) + ' ' + r.moved.length; };
test('attached ones follow their prompt, by the smallest move that does it', () => {
    const one = { a: ['A'], b: ['B'], c: ['C'] };
    assert.equal(F('a x b y c z', one, 'A B C', 'B A C', 'A'), 'x b a y c z 1');                 // down: right behind the last it has to follow
    assert.equal(F('a x b y c z', one, 'A B C', 'C A B', 'C'), 'c a x b y z 1');                 // up: right before the first
    assert.equal(F('a x b y c z', one, 'A B C D', 'A B D C', 'C'), 'a x b y c z 0');             // passed one without regexes
    assert.equal(F('b x a', one, 'A B', 'B A', 'A'), 'b x a 0');                                 // the hand had them the other way: now it fits
    assert.equal(F('c a b', one, 'A B C', 'B A C', 'A'), 'c b a 1');                             // c was put first by hand and stays there
    assert.equal(F('a1 x a2 b', { a1: ['A'], a2: ['A'], b: ['B'] }, 'A B', 'B A', 'A'), 'x b a1 a2 2');
    assert.equal(F('a1 b a2', { a1: ['A'], a2: ['A'], b: ['B'] }, 'A B', 'B A', 'A'), 'b a1 a2 1');
});
test('several prompts at once keep their order; what belongs to one that stays, stays', () => {
    const one = { a: ['A'], b: ['B'], c: ['C'], d: ['D'] };
    assert.equal(F('a b c d', one, 'A B C D', 'C D A B', 'A B'), 'c d a b 2');
    assert.equal(F('a b c d', one, 'A B C D', 'C D A B', 'C D'), 'c d a b 2');
    assert.equal(F('a b c d', one, 'A B C D', 'B A D C', 'A D'), 'b a d c 2');
    assert.equal(F('a b', { a: ['A', 'C'], b: ['B'] }, 'A B C', 'B A C', 'A'), 'a b 0');
    assert.equal(F('a b', { a: ['A', 'C'], b: ['B'] }, 'A C B', 'B A C', 'A C'), 'b a 1');
    assert.equal(F('b a', { a: ['A', 'C'], b: ['B'] }, 'B A C', 'A B C', 'B'), 'a b 1');
    assert.equal(F('a b', {}, 'A B', 'B A', 'A'), 'a b 0');
    assert.equal(F('a b', one, 'B', 'B A', 'A'), 'a b 0');                                       // it wasn't in the list before: nothing to compare
});
test('there and back again changes nothing', () => {
    const s = 'a x b y c z'.split(' ').map(i => X(i)), links = { a: ['A'], b: ['B'], c: ['C'] };
    for (const [m, to] of [['A', 'B C A'], ['B', 'B A C'], ['C', 'C A B'], ['B', 'A C B']]) {
        const there = follow(s, links, O('A', 'B', 'C'), O(...to.split(' ')), [m]).scripts, back = follow(there, links, O(...to.split(' ')), O('A', 'B', 'C'), [m]).scripts;
        assert.deepEqual(ids(back.filter(q => 'abc'.includes(q.id))), 'a b c', m);
        assert.equal(back.length, 6);
    }
});

test('the clear ones: they fit one prompt, and are not attached yet', () => {
    const s = [X('a', '/<status>/'), X('b', '/\\[weather: .*?\\]/i'), X('c', '/\\n/'), X('d', '/<status_bar>/'), X('e', '/<status_bar>/'), X('e', '/<status_bar>/')];
    assert.equal(ids(clearOnes(s, ties(s, PROMPTS), { d: ['other'] })), 'b');
});

test('copied: attached there too, never to something others there still need', () => {
    let k = 0; const newId = () => 'new' + ++k, src = [X('a', '/<status>/'), X('b', '/<plan>/'), X('c', '/<mood>/')], links = { a: ['box', 'x'], b: ['box'] }, map = new Map([['box', 'box-copy']]);
    const go = (target, more = {}) => { const r = copyRegexes(src, target, { newId, promptIds: ['box-copy'], ...more }); return plain(copyLinks(src, links, r, map, { ...target, scripts: r.scripts }, target.links || {})); };
    assert.deepEqual(go({ prompts: [P('box-copy', '<status> <plan>')], scripts: [] }), { a: ['box-copy'], b: ['box-copy'] });
    // the same one is there already and nobody attached it: it stays free. Attached: to both
    assert.deepEqual(go({ prompts: [P('box-copy', '<status>')], scripts: [X('old', '/<status>/')] }), { b: ['box-copy'] });
    assert.deepEqual(go({ prompts: [P('box-copy', '<status>'), P('mine', '')], scripts: [X('old', '/<status>/')], links: { old: ['mine'] } }), { old: ['mine', 'box-copy'], b: ['box-copy'] });
    // put in the place of an older one another prompt there goes with
    const older = { prompts: [P('box-copy', '<status>'), P('mine', 'also <status>')], scripts: [X('a', '/<status>/', { replaceString: 'old' })] };
    assert.deepEqual(go(older, { replace: true }), { a: ['box-copy', 'mine'], b: ['box-copy'] });
});

test('a tag that is gone is told for attached ones too', () => {
    const s = [X('a', '/<status>/')], links = { a: ['box'] }, was = [P('box', 'End with <status>.')], now = [P('box', 'End with <state>.')], last = new Map();
    rememberTies(last, s, ties(s, was, { links }), was);
    const T = ties(s, now, { links });
    rememberTies(last, s, T, now);
    assert.deepEqual(lostTies(s, last, T, now, links), [{ id: 'a', name: 'a', mark: '<status>', prompts: ['box'] }]);
    assert.deepEqual(lostTies(s, last, ties(s, was, { links }), was, links), []);
    // never there: nothing is gone
    const free = [X('q', '/<mood>/')], l2 = { q: ['box'] }, seen = new Map(); rememberTies(seen, free, ties(free, was, { links: l2 }), was);
    assert.deepEqual(lostTies(free, seen, ties(free, was, { links: l2 }), was, l2), []);
});

test('what changed names attaching', () => {
    const s = [X('a'), X('b'), X('c')], now = [X('a'), X('b', '', { disabled: true }), X('c')];
    assert.deepEqual(regexChanges(s, now, { was: { a: ['p1'], c: ['p1', 'p2'] }, is: { b: ['p1'], c: ['p2', 'p1'] } }).map(c => c.id + ':' + c.what), ['a:detached', 'b:off, attached']);
});

test('prompts moved together keep the order their regexes had, also one set by hand', () => {
    assert.equal(F('b a c', { a: ['A'], b: ['B'], c: ['C'] }, 'A B C', 'C A B', 'A B'), 'c b a 2');
    assert.equal(F('c b a', { a: ['A'], b: ['B'], c: ['C'] }, 'C A B', 'A B C', 'A B'), 'b a c 2');
});

const all = (list, links, was, ...moves) => { const s = list.split(' ').map(i => X(i)); let from = was; const r = followAll(s, links, moves.map(([id, to]) => { const m = { ids: [id], was: O(...from.split(' ')), now: O(...to.split(' ')) }; from = to; return m; })); return ids(r.scripts) + ' ' + r.moved.length; };
test('several moves at once are what they are one after the other', () => {
    const one = { a: ['A'], b: ['B'], c: ['C'] };
    assert.equal(all('a b', one, 'A B C D', ['B', 'B A C D'], ['A', 'B C A D']), 'b a 1');         // both of them moved, past each other
    assert.equal(all('a b c', one, 'A B C', ['A', 'B A C'], ['A', 'B C A']), 'b c a 1');
    assert.equal(all('a b c', one, 'A B C', ['A', 'B A C'], ['A', 'A B C']), 'a b c 0');           // there and back: nothing to do
    assert.equal(all('a b c', one, 'A B C'), 'a b c 0');
});

test('two regexes with one id: each goes with its own prompt', () => {
    const p = [P('A', '<alpha>'), P('B', '<beta>')], s = [X('dup', '/<alpha>/'), X('dup', '/<beta>/'), X('one', '/<beta>/'), null];
    const of = tiesOfEach(s, ties(s, p), p);
    assert.deepEqual(s.map(x => of.get(x) || null), [['A'], ['B'], ['B'], null]);
});

test('comparing two orders runs only what can matter', () => {
    const s = 'p1 p2 a x b e1 e2'.split(' ').map(i => X(i, '/' + i + '/g', { replaceString: i === 'a' ? 'B' : i === 'b' ? 'B' : i })), ran = [], run = (r, t) => { ran.push(r.id); return runOne(r, t); };
    const other = [s[0], s[1], s[3], s[4], s[2], s[5], s[6]];
    assert.deepEqual(compareOrders(s, other, [{ text: 'a b x', place: 2, depth: 0 }], run).differ, []);
    assert.equal(ran.join(' '), 'p1 p2 a x b x b a');                    // what stands before once, what stands behind not at all
    // different in between, the same at the end: no difference
    const e = [X('one', '/m/', { replaceString: 'n' }), X('two', '/m|n/', { replaceString: 'k' }), X('end', '/[a-z]/g', { replaceString: '' })];
    assert.deepEqual(compareOrders(e, [e[1], e[0], e[2]], [{ text: 'mn', place: 2, depth: 0 }], runOne).differ, []);
    const d = compareOrders(e.slice(0, 2), [e[1], e[0]], [{ text: 'mm', place: 2, depth: 0 }], runOne).differ;
    assert.deepEqual([d[0].before, d[0].after], ['km', 'kn']);
});

// ---- One's own regexes and a new version of the preset ----
let made = 0;
const newId = () => `new${++made}`;
const V = (scripts, prompts = [], links = null) => ({ prompts, order: prompts.map(p => ({ identifier: p.identifier, enabled: true })), extensions: { regex_scripts: scripts, ...(links ? { [LINKS]: { links } } : {}) } });
const list = r => r.scripts.map(s => (s.disabled ? '-' : '') + s.id).join(' ');

test('without marks, or with nothing of one\'s own, nothing is carried', () => {
    const a = V([X('a', '/a/'), X('b', '/b/')]);
    assert.equal(carryRegexes(a, V([X('a', '/a2/')]), null, { newId }), null);
    const r = carryRegexes(a, V([X('a', '/a2/')]), baseOf(a), { newId });       // the maker changed one and dropped one
    assert.equal(list(r), 'a'); assert.deepEqual([r.kept, r.lost, r.any], [[], [], false]);
    for (const bad of [null, {}, V(null), { extensions: 5 }]) { assert.deepEqual(baseOf(bad), {}); assert.equal(carryRegexes(bad, bad, {}, { newId }).any, false); }
});

test('a regex of one\'s own goes along, behind those of the same prompt, with its prompt', () => {
    const P1 = [P('mood', 'say <mood>'), P('st', 'write <status>')], before = V([X('m', '/<mood>/'), X('s', '/<status>/'), X('z', '/zzzzzz/')], P1);
    const mine = X('mine', '/<status>x/', { scriptName: 'My box' }), now = V([...before.extensions.regex_scripts, mine], P1, { mine: ['st'] });
    const next = V([X('m', '/<mood>2/'), X('s', '/<status>2/'), X('y', '/yyyyyy/')], P1), was = JSON.stringify([now, next]);
    const r = carryRegexes(now, next, baseOf(before), { newId });
    assert.equal(list(r), 'm s mine y'); assert.deepEqual(r.links, { mine: ['st'] }); assert.deepEqual([r.kept, r.lost, r.any], [['My box'], [], true]);
    assert.equal(JSON.stringify([now, next]), was);                              // nothing is changed in place
    // the prompt has another id there but the same name; or it is gone
    assert.deepEqual(carryRegexes(now, V([X('m', '/<mood>2/')], [P('mood', ''), P('other', 'x', { name: 'st' })]), baseOf(before), { newId }).links, { mine: ['other'] });
    assert.deepEqual(carryRegexes(now, V([], [P('mood', '')]), baseOf(before), { newId }).links, {});
    // it is there already: not twice
    assert.equal(list(carryRegexes(now, V([X('other', '/<status>x/')], P1), baseOf(before), { newId })), 'other');
    // its id is taken by another one
    assert.match(list(carryRegexes(now, V([X('mine', '/else/')], P1), baseOf(before), { newId })), /^mine new\d+$/);
});

test('one that was changed goes along only when the maker left it as it was', () => {
    const before = V([X('a', '/a/'), X('b', '/b/'), X('c', '/c/')]), now = V([X('a', '/a mine/'), X('b', '/b mine/'), X('c', '/c mine/')]);
    const r = carryRegexes(now, V([X('b', '/b theirs/'), X('a', '/a/')]), baseOf(before), { newId });
    assert.deepEqual(r.scripts.map(s => s.findRegex), ['/b theirs/', '/a mine/']); assert.deepEqual([r.kept, r.lost], [['a'], ['b', 'c']]);
    // the maker gave all of them new ids
    const s = carryRegexes(now, V([X('n1', '/a/', { scriptName: 'a' })]), baseOf(before), { newId });
    assert.deepEqual(s.scripts.map(x => [x.id, x.findRegex]), [['n1', '/a mine/']]);
    // the maker has the same now: nothing to say
    assert.deepEqual((r => [r.kept, r.lost, r.any])(carryRegexes(V([X('a', '/x/')]), V([X('a', '/x/')]), baseOf(V([X('a', '/a/')])), { newId })), [[], [], false]);
});

test('switched on or off stays so, whatever the maker did to the rest of it', () => {
    const before = V([X('a', '/a/'), X('b', '/b/', { disabled: true }), X('c', '/c/')]), now = V([X('a', '/a/', { disabled: true }), X('b', '/b/'), X('c', '/c/', { disabled: true })]);
    const r = carryRegexes(now, V([X('a', '/a theirs/'), X('b', '/b/', { disabled: true })]), baseOf(before), { newId });
    assert.equal(list(r), '-a b'); assert.equal(r.scripts[0].findRegex, '/a theirs/'); assert.deepEqual([r.kept, r.lost], [['a', 'b'], []]);
    // changed and switched
    const both = carryRegexes(V([X('a', '/mine/', { disabled: true })]), V([X('a', '/theirs/')]), baseOf(before), { newId });
    assert.deepEqual([list(both), both.scripts[0].findRegex, both.kept, both.lost], ['-a', '/theirs/', [], ['a']]);
});

test('attaching and detaching stay, unless the maker says something else', () => {
    const p = [P('A', '1'), P('B', '2')], s = [X('a', '/a/'), X('b', '/b/')], before = V(s, p, { b: ['A'] }), now = V(s, p, { a: ['B'] });
    const r = carryRegexes(now, V(s, p, { b: ['A'] }), baseOf(before), { newId });
    assert.deepEqual([r.links, r.kept, r.any], [{ a: ['B'] }, ['a', 'b'], true]);
    assert.deepEqual(carryRegexes(now, V(s, p, { a: ['A'], b: ['B'] }), baseOf(before), { newId }).links, { a: ['A'], b: ['B'] });
});

test('the marks of the new version still know what is one\'s own', () => {
    const before = V([X('a', '/a/'), X('b', '/b/'), X('o', '/o/')]), now = V([X('a', '/a mine/'), X('b', '/b/', { disabled: true }), X('o', '/o/'), X('mine', '/m/')]);
    const next = V([X('a', '/a/'), X('b', '/b/'), X('o', '/o/')]), r = carryRegexes(now, next, baseOf(before), { newId });
    const again = carryRegexes({ ...next, extensions: { regex_scripts: r.scripts } }, V([X('a', '/a/'), X('b', '/b/')]), r.base, { newId });
    assert.equal(list(again), 'a -b mine'); assert.deepEqual(again.kept, ['a', 'b', 'mine']);
    // one's own export brought in again over it: they stay one's own
    const back = carryRegexes(now, structuredClone(now), baseOf(before), { newId });
    assert.equal(list(back), 'a -b o mine'); assert.equal(back.any, false);
    assert.deepEqual(carryRegexes(now, V([X('a', '/a/'), X('b', '/b/')]), back.base, { newId }).kept, ['a', 'b', 'mine']);
});

test('SillyTavern gives a regex its id later: it is still the maker\'s', () => {
    const none = V([{ ...X('', '/a/'), id: undefined }, { ...X('', '/b/'), id: undefined }]), now = V([X('i1', '/a/', { scriptName: '' }), X('i2', '/b/', { scriptName: '' })]);
    assert.equal(carryRegexes(now, V([]), baseOf(none), { newId }).any, false);
    // two with one id
    const twin = V([X('d', '/a/'), X('d', '/b/')]);
    assert.equal(carryRegexes(twin, V([]), baseOf(twin), { newId }).any, false);
});

test('replaced elsewhere: many of the regexes seen last are gone or others; one\'s own few changes are not that', () => {
    const l = n => Array.from({ length: n }, (_, i) => X('r' + i, `/r${i}/`)), b = s => baseOf(V(s)), ten = l(10), other = (s, k) => s.map((x, i) => (i < k ? { ...x, findRegex: x.findRegex + 'g' } : x));
    assert.equal(replacedSince(b(ten), b(ten)), false);
    assert.equal(replacedSince(b(ten), b([...ten, ...l(20).slice(10)])), false, 'more of them: a copy of prompts brings some along');
    assert.equal(replacedSince(b(ten), b(other(ten, 3))), false);
    assert.equal(replacedSince(b(ten), b(other(ten, 4))), true);
    assert.equal(replacedSince(b(ten), b(ten.slice(5))), true);
    assert.equal(replacedSince(b(l(2)), b(other(l(2), 2))), true);
    assert.equal(replacedSince(b(l(2)), b(other(l(2), 1))), false);
    assert.equal(replacedSince(b(ten), b(ten.map((x, i) => ({ ...x, id: 'n' + i })))), false, 'the same under other ids');
    assert.equal(replacedSince(b(ten), b(ten.map(x => ({ ...x, disabled: true })))), false, 'all switched off');
    assert.equal(replacedSince({}, b(ten)), false);
});

test('taken over later: what was changed in the new version before the click stays one\'s own', () => {
    const came = V([X('a', '/a/'), X('b', '/b/')]), old = V([X('a', '/a/', { disabled: true }), X('b', '/b/'), X('mine', '/m/')]);
    const now = V([X('a', '/a/'), X('b', '/b/', { disabled: true }), X('later', '/l/')]);
    const r = carryRegexes(old, now, baseOf(came), { newId }), base = baseWith(baseOf(came), baseOf(now), r.base);
    const v3 = V([X('a', '/a/'), X('b', '/b/')]), next = carryRegexes({ ...now, extensions: { regex_scripts: r.scripts } }, v3, base, { newId });
    assert.deepEqual(next.kept.sort(), ['a', 'b', 'later', 'mine']);
});
