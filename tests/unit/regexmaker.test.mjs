// Making a regex without knowing regex (R2): shared/regexmaker.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatsIn, formatOf, findOf, makeRegexes, exampleOf, findsWhat, missesGroup, tryOut, titleOf } from '../../shared/regexmaker.js';
import { runOne, runsOn, marksOf } from '../../shared/promptregex.js';

const names = (text, replies) => formatsIn(text, replies).map(f => f.shown + (f.likely ? '!' : ''));

test('formats in a prompt: what the AI is told to write comes first', () => {
    assert.deepEqual(names('End with <status>mood</status>. The <status> block is short.'), ['<status>!']);
    assert.deepEqual(names('<rules>\nBe kind. End with <status>x</status>, one <status> only.\n</rules>'), ['<status>!']);   // around the whole prompt: no format
    assert.deepEqual(names('Write <b>bold</b> and <details>x</details>, think in <think>x</think>.'), []);                    // tags of the page, thinking
    assert.deepEqual(names('Say <mood>x</mood> once.'), ['<mood>']);                                                          // named once: offered, not pushed
    assert.deepEqual(names('Say <mood>x</mood> once.', ['Hi <mood>sad</mood>']), ['<mood>!']);                               // the AI writes it: sure
    assert.deepEqual(names('Start with [Weather: sunny].'), ['[Weather: …]']);
    assert.deepEqual(names('Start with [Weather: sunny].', ['[weather: rain] Hello']), ['[Weather: …]!']);
    assert.deepEqual(names('Write [ooc]text[/ooc].'), ['[ooc]']);
    assert.deepEqual(names('Wrap the status in <status> tags at the end.'), ['<status>']);
    assert.deepEqual(names('Hello <user>, you are <char>. {{getvar::x}} <{{char}}> 3 < 4 > 2'), []);
    assert.deepEqual(names(''), []); assert.deepEqual(names(null), []);
});
test('the likely ones first, no more than five, each once', () => {
    const l = names('<a1>x</a1> <a2>x</a2> <a3>x</a3> <a4>x</a4> <a5>x</a5> <a6>x</a6> <Z>x</Z> and <z> again. Bye.');
    assert.equal(l.length, 5); assert.equal(l[0], '<Z>!');
});

test('typed in plain words', () => {
    const f = t => { const x = formatOf(t); return x && [x.kind, x.shown, findOf(x)]; };
    assert.deepEqual(f('<status>'), ['tag', '<status>', '/<status(?:\\s[^>]*)?>((?:(?!<status[\\s>])[\\s\\S])*?)<\\/status\\s*>/gi']);
    assert.equal(f(' </Status> ')[1], '<Status>'); assert.equal(f('<status>…</status>')[1], '<status>'); assert.equal(f('<status mood="x">')[1], '<status>');
    assert.deepEqual(f('[Weather: ...]'), ['label', '[Weather: …]', '/\\[Weather:\\s*((?:[^\\]\\n]|\\n(?!\\s*\\n))*)\\]/gi']);
    assert.equal(f('[ooc]')[0], 'bb'); assert.equal(f('(OOC: …)')[2], '/\\(OOC: ([\\s\\S]*?)\\)/gi'); assert.equal(f('HP: ...')[2], '/HP: ([^\\n]*)/gi');
    assert.equal(f('a/b.c')[2], '/a\\/b\\.c/gi'); assert.deepEqual(f('/x+/g'), ['raw', '/x+/g', '/x+/g']);
    for (const none of ['', '   ', '…', '...', '<>', null]) assert.equal(formatOf(none), null, String(none));
});
test('what they find, as SillyTavern runs it', () => {
    const run = (typed, text) => runOne({ findRegex: findOf(formatOf(typed)), replaceString: '{$1}' }, text);
    assert.equal(run('<status>', 'a <STATUS x="1">b\nc</status > d <status>e</status>'), 'a {b\nc} d {e}');
    assert.equal(run('<status>', 'a <status>b, never closed. More.'), 'a <status>b, never closed. More.'); // nothing is swallowed
    assert.equal(run('<status>', '<statusbar>x</statusbar>'), '<statusbar>x</statusbar>');
    assert.equal(run('<a.b>', '<a.b>x</a.b> <aXb>y</aXb>'), '{x} <aXb>y</aXb>');
    assert.equal(run('[Weather: …]', '[weather: rain] and [Weather:sun]'), '{rain} and {sun}');
    assert.equal(run('[ooc]', '[OOC]x\ny[/OOC]'), '{x\ny}'); assert.equal(run('```status', 'a\n```status\nHP 1\n```\nb'), 'a\n{HP 1}\nb');
    assert.equal(run('HP: …', 'HP: 10\nMP: 5'), '{10}\nMP: 5');
});
test('its tag is known again', () => { assert.deepEqual(marksOf(findOf(formatOf('<status>'))), ['<status']); });

const make = (typed, how) => { let n = 0; return makeRegexes(formatOf(typed), { screen: 'as', ai: 'all', last: 3, ...how }, () => 'id' + ++n); };
const what = l => l.map(s => [s.scriptName, runsOn(s, 'screen', { depth: 9 }), runsOn(s, 'ai', { depth: 9 }), runsOn(s, 'chat', { depth: 9 }), s.minDepth]);
test('two questions, one or two regexes, never the chat itself', () => {
    assert.deepEqual(what(make('<status>', { screen: 'box' })), [['Status: box', true, false, false, null]]);
    assert.deepEqual(what(make('<status>', { screen: 'fold', ai: 'last' })), [['Status: folded', true, false, false, null], ['Status: only the last 3 sent', false, true, false, 6]]);
    assert.deepEqual(what(make('<status>', { screen: 'hide', ai: 'never' })), [['Status: hidden, not sent', true, true, false, null]]);
    assert.deepEqual(what(make('<status>', { screen: 'hide', ai: 'last', last: 1 })), [['Status: hidden', true, false, false, null], ['Status: only the last one sent', false, true, false, 2]]);
    assert.deepEqual(what(make('<status>', { ai: 'never' })), [['Status: not sent', false, true, false, null]]);
    assert.deepEqual(make('<status>', {}), []); assert.deepEqual(makeRegexes(null, { screen: 'hide' }, () => 'x'), []);
    const s = make('<status>', { screen: 'box' })[0];
    assert.deepEqual([s.id, s.placement, s.trimStrings, s.disabled, s.runOnEdit, s.substituteRegex, s.maxDepth], ['id1', [2], [], false, true, 0, null]);
    for (const last of [0, -2, 'x', null, 1e9]) assert.ok(make('<status>', { ai: 'last', last })[0].minDepth >= 2 && make('<status>', { ai: 'last', last })[0].minDepth <= 2000);
});
test('what stands there afterwards', () => {
    const out = (typed, how, text) => make(typed, how).reduce((t, s) => runOne(s, t), text), T = 'Hi.\n\n<status>calm</status>\n\nBye.';
    assert.equal(out('<status>', { screen: 'hide' }, T), 'Hi.\n\nBye.');
    assert.match(out('<status>', { screen: 'box' }, T), /^Hi\.\n\n\n\n<div markdown="1" style="[^"]+">\ncalm\n<\/div>\n\n\n\nBye\.$/);
    assert.match(out('<status>', { screen: 'fold' }, T), /<details><summary>Status<\/summary>\n\ncalm\n\n<\/details>/);
    assert.match(out('[Weather: …]', { screen: 'box' }, '[Weather: rain]'), /\n\*\*Weather:\*\* rain\n/);
    assert.match(out('(OOC: …)', { screen: 'box' }, '(OOC: hi)'), /\n\(OOC: hi\)\n/);        // (the words around it are part of it)
    assert.match(out('/x(\\d)/g', { screen: 'fold' }, 'x1'), /<summary>More<\/summary>\n\nx1\n/);
});
test('names are safe and readable', () => {
    assert.equal(titleOf(formatOf('<status_block>')), 'Status block'); assert.equal(titleOf(formatOf('<StatusBar>')), 'StatusBar'); assert.equal(titleOf(formatOf('(OOC: …)')), 'OOC');
    assert.ok(titleOf(formatOf('x'.repeat(200))).length <= 40);
    const s = makeRegexes(formatOf('<b> & "$1" {{user}}'), { screen: 'fold', ai: 'all' }, () => 'x'); for (const x of s) assert.ok(!/\$1"|\{\{user/.test(x.replaceString.split('</summary>')[0]));
});

test('an example to look at', () => {
    assert.equal(exampleOf(formatOf('<status>')), 'She looks up and smiles.\n\n<status>…</status>');
    assert.equal(exampleOf(formatOf('/x/g')), 'She looks up and smiles.');
});

test('what is wrong with a pattern', () => {
    assert.equal(findsWhat(''), 'empty'); assert.equal(findsWhat('/(/g'), 'broken'); assert.equal(findsWhat('/x*/g'), 'nothing'); assert.equal(findsWhat('/x/g'), ''); assert.equal(findsWhat('plain'), '');
});

const X = (id, find, put, more) => ({ id, scriptName: id, findRegex: find, replaceString: put, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, minDepth: null, maxDepth: null, ...more });
const go = o => tryOut({ depth: 0, place: 2, replies: [], example: 'none', ...o }, { runsOn, runOne });
test('trying it out: a reply that has it, through all regexes in their order', () => {
    const list = [X('up', '/hi/g', 'HI'), X('mine', '/<s>(.*?)<\\/s>/g', '[$1]'), X('end', '/\\]/g', '}')];
    const r = go({ list, mine: ['mine'], replies: ['no', 'hi <s>a</s>', 'x <s>b</s>'] });
    assert.deepEqual([r.text, r.from, r.screen, r.found, r.of, r.blocked, r.wide], ['hi <s>a</s>', 1, 'HI [a}', 2, 3, '', false]);
    const e = go({ list, mine: ['mine'], replies: ['no'], example: 'e <s>c</s>' }); assert.deepEqual([e.text, e.from, e.screen, e.found], ['e <s>c</s>', -1, 'e [c}', 0]);
    assert.equal(go({ list, mine: ['mine'], text: 'own <s>d</s>', replies: ['hi <s>a</s>'] }).screen, 'own [d}');
});
test('trying it out: for the AI, and another regex that was faster', () => {
    const list = [X('first', '/<s>.*?<\\/s>/g', ''), X('mine', '/<s>(.*?)<\\/s>/g', '[$1]'), X('ai', '/<s>.*?<\\/s>/g', '', { markdownOnly: false, promptOnly: true, minDepth: 6 })];
    const r = go({ list, mine: ['mine', 'ai'], replies: ['a <s>b</s>'] }); assert.deepEqual([r.screen, r.ai, r.blocked], ['a ', 'a ', 'first']);
    assert.equal(go({ list: list.slice(1), mine: ['mine', 'ai'], replies: ['a <s>b</s>'] }).blocked, '');
    assert.equal(go({ list: [X('all', '/[\\s\\S]+/g', '')], mine: ['all'], replies: ['x'.repeat(200)] }).wide, true);
});
test('trying it out: one that waits is shown where it runs, and says so', () => {
    const r = go({ list: [X('mine', '/b/g', 'c', { minDepth: 4 })], mine: ['mine'], replies: ['a b'] }); assert.deepEqual([r.screen, r.later], ['a c', { screen: true, ai: false, chat: false }]);
    const two = go({ list: [X('mine', '/b/g', 'c'), X('ai', '/b/g', '', { markdownOnly: false, promptOnly: true, minDepth: 6 })], mine: ['mine', 'ai'], replies: ['a b'] }); assert.deepEqual([two.screen, two.ai, two.later], ['a c', 'a ', { screen: false, ai: true, chat: false }]);
});
test('trying it out: no reply has it, but a prompt shows it', () => {
    const r = go({ list: [X('mine', '/<s>(.*?)<\\/s>/g', '[$1]')], mine: ['mine'], replies: ['no'], example: 'She smiles.', prompts: ['x', 'End with <s>mood</s>, always.'] }); assert.deepEqual([r.text, r.from, r.screen], ['She smiles.\n\n<s>mood</s>', -1, 'She smiles.\n\n[mood]']);
    assert.equal(go({ list: [X('mine', '/q/g', '')], mine: ['mine'], replies: ['no'], example: 'e', prompts: ['x'] }).text, 'e');
});
test('a pattern with fewer groups than its text asks for: named; one SillyTavern would stop at does not stop the try-out', () => {
    for (const [find, put, n] of [['/b/g', '[$1]', 1], ['/(b)/g', '[$1$3]', 3], ['/(b)/g', '[$1]', 0], ['/(?<in>b)/g', '$<in>', 0], ['/b/g', '$0 {{match}} $', 0], ['/(/g', '$1', 0], ['b', '$1', 1]]) assert.equal(missesGroup({ findRegex: find, replaceString: put }), n, find + put);
    const r = go({ list: [X('a', '/b/g', '[$1]', { trimStrings: ['x'] })], mine: ['a'], replies: ['ab'] }); assert.deepEqual([r.screen, r.found], ['ab', 1]);
});

// ---- Found by the review ----
const run = (typed, text, put = '', gone = false) => runOne({ findRegex: findOf(formatOf(typed), gone), replaceString: put }, text);
test('one that is never closed does not take the story up to the next one', () => {
    assert.equal(run('<status>', '<status>mood: calm\n\nStory.\n\n<status>mood: sad</status>\nBye.'), '<status>mood: calm\n\nStory.\n\n\nBye.');
    assert.equal(run('[ooc]', '[ooc]a Story [ooc]b[/ooc] Bye'), '[ooc]a Story  Bye');
    assert.equal(run('<status>', '<status><statusline>x</statusline></status>!'), '!');
});
test('a tag of the page with something in it: only that one', () => {
    const f = formatOf('<div class="status">…</div>'); assert.equal(f.shown, '<div class="status">');
    assert.equal(run('<div class="status">', 'A <div class="status">x</div> B <div>other</div> C'), 'A  B <div>other</div> C');
    assert.equal(run('<div class="status">', '<div  class="status" id="q">x</div>'), ''); assert.equal(titleOf(f), 'Div');
    assert.equal(run('<status mood="x">', '<status mood="y">x</status>'), ''); // (its own tag: whatever stands in it)
});
test('a tag with a space in its name', () => {
    assert.deepEqual(names('Use <Status Bar>x</Status Bar>, one <Status Bar> only, please, at the very end of the reply.'), ['<Status Bar>!']);
    assert.equal(run('<Status Bar>', 'a <status bar>x</Status Bar> b'), 'a  b'); assert.equal(run('<Status Bar>…</Status Bar>', '<Status Bar>x</Status Bar>'), '');
    assert.deepEqual(marksOf(findOf(formatOf('<Status Bar>'))), ['<status']); assert.equal(exampleOf(formatOf('<Status Bar>')).split('\n').at(-1), '<Status Bar>…</Status Bar>');
});
test('closed by another tag is not closed', () => { assert.deepEqual(names('Write <stat> first, then <status>x</status>. A <stat> is short, and <status> too, both of them.'), ['<status>!', '<stat>']); });
test('[Name: …] may go over lines, not over an empty one', () => {
    assert.equal(run('[Status: …]', '[Status:\nHP: 10\nMP: 5] x', '{$1}'), '{HP: 10\nMP: 5} x');
    assert.equal(run('[Status: …]', '[Status: open\n\nStory [b] x', '-'), '[Status: open\n\nStory [b] x');
});
test('a pattern for the start or the end is not one that fits between all letters', () => { for (const p of ['/^/', '/^/g', '/$/', '/\\s*$/', '/^([\\s\\S]*)$/g', '/x*/', '/(?=b)/g', '/\\b/g']) assert.equal(findsWhat(p), '', p); assert.equal(findsWhat('/(?:)/g'), 'nothing'); });
test('the prompt shows how it looks before the bare example does', () => {
    const f = formatOf('<status>'), list = makeRegexes(f, { screen: 'hide', ai: 'all' }, () => 'mine'); assert.equal(go({ list, mine: ['mine'], replies: ['no'], example: exampleOf(f), prompts: ['End with\n<status>mood: x</status>.'] }).text, 'She looks up and smiles.\n\n<status>mood: x</status>');
});
