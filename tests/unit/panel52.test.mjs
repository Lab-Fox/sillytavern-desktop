import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landmarkTarget, moveIds, groupRows, sectionsAfterMove } from '../../shared/prompteditor.js';

const ord = (...ids) => ids.map(identifier => ({ identifier, enabled: true }));

test('landmarkTarget + moveIds cover top, bottom, before/after chatHistory', () => {
    const base = ord('main', 'world', 'chatHistory', 'jailbreak', 'tail');

    assert.equal(landmarkTarget(base, 'top'), 'main');
    assert.deepEqual(
        moveIds(base, ['tail'], landmarkTarget(base, 'top')).map(o => o.identifier),
        ['tail', 'main', 'world', 'chatHistory', 'jailbreak'],
    );

    assert.equal(landmarkTarget(base, 'bottom'), null);
    assert.deepEqual(
        moveIds(base, ['main'], landmarkTarget(base, 'bottom')).map(o => o.identifier),
        ['world', 'chatHistory', 'jailbreak', 'tail', 'main'],
    );

    assert.equal(landmarkTarget(base, 'before:chatHistory'), 'chatHistory');
    assert.deepEqual(
        moveIds(base, ['jailbreak', 'tail'], landmarkTarget(base, 'before:chatHistory')).map(o => o.identifier),
        ['main', 'world', 'jailbreak', 'tail', 'chatHistory'],
    );

    assert.equal(landmarkTarget(base, 'after:chatHistory'), 'jailbreak');
    assert.deepEqual(
        moveIds(base, ['main', 'world'], landmarkTarget(base, 'after:chatHistory')).map(o => o.identifier),
        ['chatHistory', 'main', 'world', 'jailbreak', 'tail'],
    );
});

test('landmarkTarget falls back cleanly when chatHistory is last or missing', () => {
    assert.equal(landmarkTarget(ord('main', 'chatHistory'), 'after:chatHistory'), null);
    assert.equal(landmarkTarget(ord('main', 'other'), 'before:chatHistory'), null);
    assert.equal(landmarkTarget(ord('main', 'other'), 'after:chatHistory'), null);
    assert.equal(landmarkTarget([], 'top'), null);
    assert.equal(landmarkTarget([], 'bottom'), null);
});

test('groupRows hides auto-section divider row and preserves manual sections on move', () => {
    const rows = [
        { id: 'h1', name: '━━ Rules ━━', on: true },
        { id: 'r1', name: 'Rule 1', on: true },
        { id: 'r2', name: 'Rule 2', on: false },
        { id: 'x', name: 'Extra', on: true },
    ];
    const auto = [{ id: 'auto-h1', name: 'Rules', dividerId: 'h1', auto: true, promptIds: ['h1', 'r1', 'r2'], collapsed: false }];
    const items = groupRows(rows, [], { auto, open: false });
    assert.equal(items.length, 4);
    assert.equal(items[0].section?.name, 'Rules');
    assert.equal(items[0].count, 2);
    assert.equal(items[1].row?.id, 'r1');
    assert.equal(items[2].row?.id, 'r2');
    assert.equal(items[3].row?.id, 'x');

    // Moving a prompt between two members of a manual section keeps it in the section
    const nextOrder = moveIds(ord('a', 'b', 'c'), ['c'], 'b');
    const secs = sectionsAfterMove([{ id: 's1', name: 'Sec', promptIds: ['a', 'b'] }], nextOrder, ['c']);
    assert.deepEqual(secs[0].promptIds, ['a', 'c', 'b']);
});
