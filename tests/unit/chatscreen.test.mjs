// The chat screen's own rules (shared/chatscreen.js): what goes where in the
// + menu, which message button is which, and the names of the days.
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupOptions, signatureOf, dayKey, dayLabel, dayMarks, contextLevel, chatTitle, writingText, undoPlace, WRITE_FOR_ME } from '../../shared/chatscreen.js';

const row = (id, label = id) => ({ id, label });

test('the chats stand in the header: in the + menu they are among the rare ones', () => {
    const rows = ['option_regenerate', 'option_start_new_chat', 'option_select_chat', 'option_back_to_main', 'option_close_chat'].map(id => ({ id, label: id }));
    const g = groupOptions(rows, { header: true }); assert.deepEqual(g.map(x => x.name), ['Write', 'More']); assert.deepEqual(g[1].rows.map(r => r.id), ['option_start_new_chat', 'option_select_chat', 'option_back_to_main', 'option_close_chat']); assert.equal(g[1].fold, true);
    assert.deepEqual(groupOptions(rows).map(x => x.name), ['Write', 'Chat', 'More']);
});
test('the + menu: three groups in a fixed order, whatever order SillyTavern has, the rest folded', () => {
    const g = groupOptions(['option_toggle_AN', 'option_toggle_logprobs', 'option_start_new_chat', 'option_select_chat', 'option_regenerate', 'option_impersonate', 'option_continue', 'attachFile'].map(id => row(id)));
    assert.deepEqual(g.map(x => [x.name, !!x.fold]), [['Write', false], ['Add', false], ['Chat', false], ['More', true]]);
    assert.deepEqual(g[0].rows.map(r => r.id), ['option_regenerate', 'option_continue', 'option_impersonate']);
    assert.deepEqual(g[1].rows.map(r => r.id), ['attachFile', 'option_toggle_AN']);
    assert.deepEqual(g[2].rows.map(r => r.id), ['option_start_new_chat', 'option_select_chat']);
    assert.deepEqual(g[3].rows.map(r => r.id), ['option_toggle_logprobs']);
});

test('the + menu: rare chat entries are folded away, the way back out of a branch is not', () => {
    const g = groupOptions(['option_delete_mes', 'option_new_bookmark', 'option_back_to_main', 'option_start_new_chat', 'option_convert_to_group', 'option_close_chat'].map(id => row(id)));
    assert.deepEqual(g.map(x => x.name), ['Chat', 'More']);
    assert.deepEqual(g[0].rows.map(r => r.id), ['option_start_new_chat', 'option_back_to_main']);
    assert.deepEqual(g[1].rows.map(r => r.id), ['option_new_bookmark', 'option_convert_to_group', 'option_delete_mes', 'option_close_chat']);
});

test('who is writing: an answer has a name, background work and swipes say nothing', () => {
    assert.equal(writingText('normal', 'Ilse'), 'Ilse is writing…');
    assert.equal(writingText(undefined, 'Ilse'), 'Ilse is writing…');
    assert.equal(writingText('regenerate', ''), 'Writing…');
    assert.equal(writingText('impersonate', 'Ilse'), 'Writing for you…');
    assert.equal(writingText('quiet', 'Ilse'), '');
    assert.equal(writingText('swipe', 'Ilse'), '');
    assert.equal(writingText('normal', 'Ilse', true), '', 'a dry run only counts tokens');
});

test('the + menu: an entry an extension added is kept, an id that is there twice is shown once, empty groups go', () => {
    const g = groupOptions([row('option_close_chat'), row('my_extension_entry', 'Mine'), row('option_close_chat'), row('', 'No id')]);
    assert.deepEqual(g.map(x => x.name), ['More']);
    assert.deepEqual(g[0].rows.map(r => r.label), ['option_close_chat', 'Mine', 'No id']);
});

test('the + menu: only "Impersonate" gets a plain name', () => {
    const g = groupOptions([row('option_impersonate', 'Impersonate'), row('option_continue', 'Weiter')]);
    assert.deepEqual(g[0].rows.map(r => r.label), ['Weiter', WRITE_FOR_ME]);
});

test('a message button is recognised by its own class or its action id, not by its icon', () => {
    assert.equal(signatureOf({ className: 'mes_button mes_translate fa-solid fa-language' }), '.mes_translate');
    assert.equal(signatureOf({ className: 'mes_button fa-solid fa-star interactable', actionId: 'my-ext:do "it"' }), '[data-action-id="my-ext:do \\"it\\""]');
    assert.equal(signatureOf({ className: 'mes_button fa-solid fa-star' }), '');
    assert.equal(signatureOf({ className: 'mes_button sd_message_gen fa-solid fa-paintbrush stdesk-x' }), '.sd_message_gen');
    assert.equal(signatureOf({ className: 'mes_button my.odd:class fa-solid' }), '.my\\.odd\\:class');
});

test('days: today and yesterday by name, a weekday for the last week, then the date', () => {
    const now = new Date(2026, 11, 23, 0, 30);
    const at = (...a) => dayLabel(new Date(...a), now, 'en-US');
    assert.equal(at(2026, 11, 23, 0, 1), 'Today');
    assert.equal(at(2026, 11, 22, 23, 59), 'Yesterday');
    assert.equal(at(2026, 11, 20, 12), 'Sunday');
    assert.equal(at(2026, 11, 16, 12), 'December 16');
    assert.equal(at(2025, 11, 23, 12), 'December 23, 2025');
    assert.equal(at(2026, 11, 25, 12), 'December 25'); // a clock that was wrong
    assert.equal(dayLabel(new Date(2026, 11, 23), now, 'de-DE'), 'Heute');
    assert.equal(dayLabel(new Date(2026, 11, 23), now, 'not a locale!'), 'Today');
    assert.equal(dayLabel(new Date(NaN), now, 'en-US'), '');
});

test('days: a mark on the first shown message and where the day changes, none for a message without a date', () => {
    const now = new Date(2026, 11, 23, 12), d = (day, h) => new Date(2026, 11, day, h);
    assert.deepEqual(dayMarks([d(22, 10), d(22, 11), null, d(22, 12), d(23, 1), d(23, 2)], now, 'en-US'), ['Yesterday', '', '', '', 'Today', '']);
    assert.deepEqual(dayMarks([null, d(23, 1)], now, 'en-US'), ['', 'Today']);
    assert.deepEqual(dayMarks([], now, 'en-US'), []);
    assert.notEqual(dayKey(new Date(2026, 0, 11)), dayKey(new Date(2026, 10, 1)));
});

test('the context line is there only when it is nearly full', () => {
    assert.equal(contextLevel(0), '');
    assert.equal(contextLevel(84.9), '');
    assert.equal(contextLevel(85), 'warn');
    assert.equal(contextLevel(95), 'high');
    assert.equal(contextLevel(NaN), '');
});

test('the header shows a chat\'s name only when somebody gave it one', () => {
    assert.equal(chatTitle('Ilse - 2026-5-12 @21h 32m 29s 224ms', 'Ilse'), '');
    assert.equal(chatTitle('Ilse - 2026-05-12@21h32m29s', 'Ilse'), '');
    assert.equal(chatTitle('Ilse - 2026-5-12 @21h 32m 29s 224ms - Checkpoint #1', 'Ilse'), 'Checkpoint #1');
    assert.equal(chatTitle('Ilse - The ferry', 'Ilse'), 'The ferry');
    assert.equal(chatTitle('The ferry at night', 'Ilse'), 'The ferry at night');
    assert.equal(chatTitle('2026-5-12 @21h 32m 29s 224ms', 'Ilse'), '');
    assert.equal(chatTitle('', 'Ilse'), '');
});

test('undo a deleted message: it goes back where it stood, also after the chat was read anew', () => {
    const m = (mes, send_date = mes) => ({ name: 'A', mes, send_date }), chat = [m('one'), m('two'), m('four'), m('five')];
    assert.equal(undoPlace(chat, chat[1], chat[2]), 2);
    assert.equal(undoPlace(structuredClone(chat), chat[1], chat[2]), 2); // (other objects, the same messages)
    assert.equal(undoPlace(chat, null, chat[0]), 0); // the first one
    assert.equal(undoPlace(chat, chat[3], null), 4); // the last one
    assert.equal(undoPlace([...chat, m('six')], chat[3], null), 4); // somebody wrote meanwhile
    assert.equal(undoPlace([m('four')], m('two'), m('four')), 0); // the one before is gone too
    assert.equal(undoPlace([], null, null), 0); // it was the only one
    assert.equal(undoPlace([m('x')], m('two'), m('four')), -1); // nothing to hold on to
    assert.equal(undoPlace([m('same', 1), m('same', 2)], m('same', 1), null), 1);
});
