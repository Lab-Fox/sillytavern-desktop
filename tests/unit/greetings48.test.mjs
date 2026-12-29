// Cleaning up greetings (shared/greetings.js, page/greetings.js): what isn't prose stays letter for letter, and saving and undoing reach
// the card they belong to, whatever is open by then.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as G from '../../shared/greetings.js';
import { Nx, Tx } from '../../shared/say.js'; // (pagekit.js puts them around each part)

const c = G.cleanGreeting, strip = { stars: 'strip' }, wrap = { stars: 'wrap' }, quotes = { stars: 'off', quotes: true }, repair = { stars: 'off', repair: true }, ALL = [strip, wrap, quotes, repair, { stars: 'off', bold: true }, { stars: 'strip', quotes: true, bold: true, repair: true, extra: '_ ~' }];

test('HTML, styles, pictures, links, macros, tables and code stay as they are', () => {
    for (const t of ['<img src="https://a.moe/a_b.png" style="width: 50%; border: 1px solid">', '<style>\n.c { width: calc(2*3*4px); }\n* { margin: 0 }\n</style>', '![Vera](https://x.moe/a*b_c.png "Vera \'smiles\'")', '| Name | Mood |\n|---|---|\n| Vera | calm |',
        '{{setvar::mood::"happy"}}\n{{random::{{char}}::*b*}}\n{{// a "note"}}', '~~~\n*a* "b"\n~~~', '```\n*a* "b" _c_', '<!-- *x* "y" -->', '****', '* * *', 'What the f*** is this?', '* one\n* two']) for (const o of ALL) assert.equal(c(t, o), t, JSON.stringify([t, o]));
    assert.equal(c('<div class="c"\n style="color: red">She walks in.</div>', wrap), '<div class="c"\n style="color: red">*She walks in.*</div>');
    assert.equal(c('{{char}} nods. {{random::a::b}} "Hi."', { stars: 'wrap', quotes: true }), '*{{char}} nods. {{random::a::b}}* Hi.');
    assert.equal(c('See https://x.moe/a_b*c.png, *she says*.', { stars: 'strip', extra: '_' }), 'See https://x.moe/a_b*c.png, she says.');
    assert.equal(c('`a` ~b~', { stars: 'off', extra: '~ `' }), 'a b'); // (own signs are the user's word)
});
test('stars that are right stay right, over several lines and with bold and speech in them', () => {
    for (const t of ['*She reads "Exit" on the sign and sighs.*', '*She walks in\nand sits down.*', '*She smiles **softly***', '***Softly** she smiles.*', '_She smiles._ "Hi."', '"I went there.\nAnd left." *She nods.*']) for (const o of [wrap, repair]) assert.equal(c(t, o), t, JSON.stringify([t, o]));
    assert.deepEqual(['*She walks in\nand sits down.*', '*She smiles **softly***', '*She says "no *way* at all" loudly.*'].map(t => c(t, strip)), ['She walks in\nand sits down.', 'She smiles **softly**', 'She says "no way at all" loudly.']);
});
test('speech of other languages, inch marks', () => {
    assert.equal(c('Elle sourit. « Bonjour. » Elle part.', wrap), '*Elle sourit.* « Bonjour. » *Elle part.*'); assert.equal(c('Elle sourit. « Bonjour. » Elle part.', quotes), 'Elle sourit. Bonjour. Elle part.');
    assert.equal(c('„Hallo“, sagt sie.', wrap), '„Hallo“, *sagt sie.*'); assert.equal(c('他笑了。＂你好＂', wrap), '*他笑了。*＂你好＂');
    assert.equal(c('He is 5\'11" tall. "Hi," he says. "Bye."', quotes), 'He is 5\'11" tall. Hi, he says. Bye.');
});
test('random texts: nothing but signs is ever added or taken, twice is the same as once, and it is quick', () => {
    let seed = 7; const rand = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * n); };
    const bits = ['*', '**', '***', '"', '“', '”', ' ', ' ', '\n', '\n\n', 'She walks', 'nods', '2 * 3', '{{char}}', '{{random::a::*b*}}', '<b>', '</b>', '<i class="x">', '`c "d"`', '![p](https://a.b/c_d.png)', '- item', '* item', '5"', '.', ',', '彼女は笑う', '«', '»', '```', '|', '_x_'];
    const bare = t => t.replace(/[*"“”«»\s]/g, ''), t0 = performance.now();
    for (let i = 0; i < 6000; i++) { const t = Array.from({ length: 2 + rand(24) }, () => bits[rand(bits.length)]).join(''); for (const o of [strip, wrap, quotes, repair]) { const r = c(t, o); assert.equal(bare(r), bare(t), JSON.stringify([t, o, r])); for (const keep of t.match(/\{\{[^{}]*\}\}|!\[p\]\([^)]*\)|<i class="x">/g) || []) if (!/```|`c/.test(t)) assert.ok(r.includes(keep), JSON.stringify([t, o, r])); } }
    assert.ok(performance.now() - t0 < 15000);
    for (const x of ['* a '.repeat(5000), '***a b '.repeat(5000), `*${'a '.repeat(20000)}`, '{{'.repeat(5000), '<a '.repeat(5000), '['.repeat(5000), '"a\n'.repeat(5000)]) { const t = performance.now(); c(x, { stars: 'wrap', repair: true, quotes: true, bold: true }); assert.ok(performance.now() - t < 1500, `${x.slice(0, 9)}: ${performance.now() - t}`); }
});
test('the regexes for the AI\'s answers leave HTML alone', () => {
    const run = (t, o) => G.applyRegexScripts(t, G.buildAiRegexes(o));
    assert.equal(run('<div style="color: red">"Hi" «so»</div> <img alt="a b">', quotes), '<div style="color: red">Hi so</div> <img alt="a b">');
    assert.equal(run('<div class=x>Hi\n  - item\n| a | b |\n![x](https://a.b/c.png)\nShe nods.', wrap), '<div class=x>Hi\n  - item\n| a | b |\n![x](https://a.b/c.png)\n*She nods.*');
    const t = performance.now(); run(`${'She walks and '.repeat(1500)}"hi"`, wrap); assert.ok(performance.now() - t < 300);
});

// ---------- the page ----------
const SRC = fs.readFileSync(new URL('../../page/greetings.js', import.meta.url), 'utf8').replace("import('/script.js')", 'window.__st()').replace("import('/scripts/extensions/regex/engine.js')", 'window.__rx()');
function page({ ls = new Map([['stdesk-greetings.style', '{"stars":"strip"}']]), tracker = false } = {}) {
    const any = () => new Proxy(function () {}, { get: (t, k) => (k in t ? t[k] : k === 'hidden' ? false : k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : any()), set: (t, k, v) => { t[k] = v; return true; }, apply: () => any() });
    const make = (a, first, ...alts) => ({ name: a, avatar: `${a}.png`, first_mes: first, data: { first_mes: first, alternate_greetings: alts, extensions: { mine: 1 } } });
    const L = { chars: [make('A', '*A smiles.*', '*A one*', 'A two'), make('B', 'B GREETING', 'B alt')], disk: {}, cur: 0, chat: [], chatSaved: [], events: [], fired: 0, menu: 'character_edit', create: { alternate_greetings: [] }, hook: null, ls };
    for (const ch of L.chars) L.disk[ch.avatar] = structuredClone(ch);
    const ta = L.ta = { value: '', dispatchEvent() { L.fired++; } };
    L.open = (i, swipe = 0) => { L.cur = i; const ch = L.chars[i]; ta.value = ch.first_mes; const sw = [ch.first_mes, ...ch.data.alternate_greetings].filter((x, j) => j || x); L.chat.splice(0, L.chat.length, { mes: sw[swipe], swipe_id: swipe, swipes: sw }); };
    const ctx = () => ({ characters: L.chars, characterId: L.cur, chat: L.chat, chatId: `chat-${L.cur}`, groupId: null, getRequestHeaders: () => ({}), saveChat: async () => { L.chatSaved.push([L.chars[L.cur].avatar, L.chat[0].mes, L.chat[0].swipe_id]); } });
    const st = { create_save: L.create, updateMessageBlock() {}, getOneCharacter: async a => { const i = L.chars.findIndex(x => x.avatar === a); L.chars[i] = structuredClone(L.disk[a]); } }, rx = L.rx = {};
    const engine = { SCRIPT_TYPES: { GLOBAL: 0, SCOPED: 1 }, getScriptsByType: t => rx[t ? L.cur : 'g'] || [], saveScriptsByType: async (s, t) => { rx[t ? L.cur : 'g'] = s; }, allowScopedScripts() {} };
    const fetch = async (url, o) => { const b = JSON.parse(o.body); await L.hook?.(); if (url.endsWith('/get')) return { ok: true, json: async () => structuredClone(L.disk[b.avatar_url]) }; const d = L.disk[b.avatar]; d.first_mes = d.data.first_mes = b.first_mes; d.data.alternate_greetings = [...b.data.alternate_greetings]; return { ok: true }; };
    const window = { __stDesktopPageKit: {}, __stDesktopGreetings: G, $: () => ({ data: () => L.cur }), SillyTavern: { getContext: ctx }, dispatchEvent: e => { L.events.push([e.type, e.detail.avatar, e.detail.fields.join()]); return !tracker; }, __st: async () => st, __rx: async () => engine };
    const document = { querySelector: s => (s === '#right-nav-panel' ? { dataset: { menuType: L.menu } } : s === '#firstmessage_textarea' ? ta : s === '.open_alternate_greetings' ? { dataset: {} } : null), querySelectorAll: () => [], createElement: any, createTextNode: any, createDocumentFragment: any, body: any(), head: any() };
    vm.runInNewContext(SRC, { Tx, Nx, window, document, fetch, localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v), removeItem: k => ls.delete(k) }, MutationObserver: class { observe() {} disconnect() {} }, CustomEvent: class { constructor(type, o) { Object.assign(this, o, { type }); } }, Event: class {}, setTimeout: () => 0, clearTimeout() {}, console: { warn() {} }, crypto, Math, Date });
    L.g = window.__stDesktopPageKit.greetings(); L.g.enable();
    L.greets = a => [L.disk[a].data.first_mes, ...L.disk[a].data.alternate_greetings];
    return L;
}
const tick = () => new Promise(r => setImmediate(r));

test('Undo reaches the card that was cleaned, with another one open, and after a new start', async () => {
    const L = page(); L.open(0); await L.g.applyMyStyle(-1); assert.deepEqual(L.greets('A.png'), ['A smiles.', '*A one*', 'A two']); assert.equal(L.fired, 0);
    L.open(1); assert.equal(await L.g.undo(), false); assert.equal(await L.g.undo('A.png'), true); assert.deepEqual([L.greets('A.png'), L.greets('B.png'), L.ta.value], [['*A smiles.*', '*A one*', 'A two'], ['B GREETING', 'B alt'], 'B GREETING']);
    assert.equal(L.disk['A.png'].data.extensions.mine, 1);
    L.open(0); await L.g.applyMyStyle(-1); const M = page({ ls: L.ls }); M.disk = L.disk; M.chars[0] = structuredClone(L.disk['A.png']); M.open(0); assert.equal(M.g.getState().hasUndo, true);
});
test('Undo leaves alone what was written since', async () => {
    const L = page(); L.open(0); await L.g.applyMyStyle(-1); for (const x of [L.chars[0], L.disk['A.png']]) { x.data.alternate_greetings[1] = 'REWRITTEN'; x.data.alternate_greetings.push('NEW'); }
    await L.g.undo(); assert.deepEqual(L.greets('A.png'), ['*A smiles.*', '*A one*', 'REWRITTEN', 'NEW']);
    await L.g.applyMyStyle(-1); L.ta.value = L.chars[0].first_mes = L.disk['A.png'].data.first_mes = 'MINE'; await L.g.undo(); assert.equal(L.greets('A.png')[0], 'MINE');
});
test('the open chat: the greeting that is shown stays shown; another chat opened meanwhile isn\'t touched', async () => {
    const L = page(); L.open(0, 1); await L.g.applyMyStyle(0); assert.deepEqual(L.chatSaved, [['A.png', 'A one', 1]]); await L.g.undo(); assert.deepEqual([L.chat[0].mes, L.chat[0].swipe_id], ['*A one*', 1]);
    const M = page(); M.open(0); M.hook = () => { M.hook = null; M.open(1); }; await M.g.applyMyStyle(-1); await tick(); assert.deepEqual([M.chatSaved, M.chat[0].mes, M.greets('B.png')], [[], 'B GREETING', ['B GREETING', 'B alt']]);
    const N = page(); N.chars[0].first_mes = N.chars[0].data.first_mes = N.disk['A.png'].data.first_mes = ''; N.open(0, 0); await N.g.applyMyStyle(0); assert.deepEqual([N.chat[0].mes, [...N.chat[0].swipes]], ['A one', ['A one', 'A two']]);
});
test('a card that is being made: its alternates too, and nothing is saved to another card', async () => {
    const L = page(); await tick(); L.menu = 'create'; L.ta.value = '*New.*'; L.create.alternate_greetings.push('*x*'); await L.g.applyMyStyle(-1); await L.g.applyMyStyle(0); assert.deepEqual([L.ta.value, L.create.alternate_greetings.join()], ['New.', 'x']);
    L.menu = 'character_edit'; L.open(1); assert.equal(await L.g.undo(''), false); assert.deepEqual([L.greets('B.png'), L.ta.value], [['B GREETING', 'B alt'], 'B GREETING']);
});
test('what waits for the Card Tracker: names of parts only, nothing when it listens, gone after Undo', async () => {
    const q = L => JSON.parse(L.ls.get('stdesk-greetings.edits') || '[]').map(x => [x.avatar, x.fields.join(), Object.keys(x).length]);
    const L = page(); L.open(0); await L.g.applyMyStyle(-1); await L.g.applyMyStyle(0); assert.deepEqual(q(L), [['A.png', 'first_mes', 3], ['A.png', 'alternate_greetings', 3]]); await L.g.undo(); await L.g.undo(); assert.deepEqual(q(L), []);
    const M = page({ tracker: true }); M.open(0); await M.g.applyMyStyle(-1); assert.deepEqual([q(M), M.events], [[], [['stdesk:card-edited', 'A.png', 'first_mes']]]);
});
