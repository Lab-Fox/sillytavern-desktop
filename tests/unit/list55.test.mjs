// Batch 55: a "<" that is no tag, where a prompt stands in words, and the note about a chat that went back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loneAngles } from '../../shared/chatscreen.js';
import { placeWords } from '../../shared/prompteditor.js';
import fs from 'node:fs';

test('a "<" that begins no tag is written so that nobody takes it for one', () => {
    assert.equal(loneAngles('>_< "Hello" >_<'), '>_&lt; "Hello" >_&lt;');
    assert.equal(loneAngles('I <3 you, 1 < 2, <- there, << two'), 'I &lt;3 you, 1 &lt; 2, &lt;- there, &lt;&lt; two');
    assert.equal(loneAngles('ends with <'), 'ends with &lt;');
    for (const same of ['<b class="x">bold</b>', '<br/>', '<!-- note -->', '<?xml?>', 'nothing', '', '<Custom-Tag a="1">x</Custom-Tag>', '<style>@media (width < 600px) { a { b: c } }</style>', '<script>if (a < 2) b();</script>']) assert.equal(loneAngles(same), same);
    assert.equal(loneAngles(null), '');
});

test('the quote rule of SillyTavern finds the quotes again', () => {
    const quotes = s => { const kept = s.replace(/<([^>]+)>/g, (_, c) => '<' + c.replace(/"/g, '\ufffe') + '>'); return [...kept.matchAll(/`[\s\S]*?`|(".*?")/g)].filter(m => m[1]).length; };
    const text = '`>_<`\n\n"One," she says.\n\n"Two."\n\n`>_>`\n\n"Three."';
    assert.equal(quotes(text), 1); assert.equal(quotes(loneAngles(text)), 3);
});

test('where a prompt stands, in words', () => {
    assert.deepEqual([null, 0, 1, 4].map(depth => placeWords({ depth })), ['in this order', 'in the chat, after the last message', 'in the chat, before the last message', 'in the chat, before the last 4 messages']);
});

test('both are in the page', () => {
    const kit = fs.readFileSync(new URL('../../pagekit.js', import.meta.url), 'utf8');
    assert.match(kit, /return \{ groupOptions[^}]*loneAngles/); assert.match(kit, /return \{ plainName[^}]*placeWords/); assert.match(kit, /'chatwheel', 'chatwidth', 'shown'/);
});
