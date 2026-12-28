// Unit tests for Batch 53 panePlacement() layout math.
import assert from 'node:assert/strict';
import test from 'node:test';
import { panePlacement } from '../../shared/prompteditor.js';

test('wide docked placement sits directly beside #left-nav-panel', () => {
    const p = panePlacement({ innerWidth: 1500, innerHeight: 900, panelRight: 526, panelOpen: true, panelBig: false, stripRight: 60 });
    assert.equal(p.mode, 'docked');
    assert.equal(p.left, 526);
    assert.equal(p.top, 0);
    assert.equal(p.height, 900);
    assert.equal(p.showSplit, true);
    assert.equal(p.modal, false);
    assert.ok(p.width >= 420 && p.width <= 640);
    assert.equal(p.maxW, 1500 - 526);
});

test('savedW is honored and clamped to [340, innerWidth - panelRight]', () => {
    const ok = panePlacement({ innerWidth: 1400, panelRight: 460, panelOpen: true, savedW: 580 });
    assert.equal(ok.width, 580);
    const tiny = panePlacement({ innerWidth: 1400, panelRight: 460, panelOpen: true, savedW: 120 });
    assert.equal(tiny.width, 340);
    const huge = panePlacement({ innerWidth: 1400, panelRight: 460, panelOpen: true, savedW: 2000 });
    assert.equal(huge.width, 940);
});

test('narrow viewport (< 900px) or insufficient remaining width opens over the chat', () => {
    const n820 = panePlacement({ innerWidth: 820, innerHeight: 700, panelRight: 460, panelOpen: true, stripRight: 60 });
    assert.equal(n820.mode, 'narrow');
    assert.equal(n820.left, 60);
    assert.equal(n820.width, 760);
    assert.equal(n820.showSplit, false);
    assert.equal(n820.modal, false);

    const n640 = panePlacement({ innerWidth: 640, innerHeight: 700, panelRight: 460, panelOpen: true, stripRight: 60 });
    assert.equal(n640.mode, 'narrow');
    assert.equal(n640.left, 60); // (the strip can be reached)
    assert.equal(n640.width, 580);

    const squeezed = panePlacement({ innerWidth: 1000, panelRight: 700, panelOpen: true, stripRight: 60 });
    assert.equal(squeezed.mode, 'narrow');
    assert.equal(squeezed.left, 60);
    assert.equal(squeezed.width, 940);
});

test('as wide as it gets keeps the list; only the graph takes the whole page', () => {
    const big = panePlacement({ innerWidth: 1400, innerHeight: 900, panelRight: 500, big: true });
    assert.deepEqual([big.mode, big.left, big.width, big.showSplit, big.modal, big.chatRoom], ['docked', 500, 900, false, false, false]);
    const graph = panePlacement({ innerWidth: 1400, innerHeight: 900, panelRight: 500, graph: true });
    assert.deepEqual([graph.mode, graph.left, graph.width, graph.modal, graph.showSplit], ['full', 0, 1400, true, false]);
});

test('the chat moves over while it stays wide enough to read', () => {
    assert.equal(panePlacement({ innerWidth: 1700, panelRight: 460, stripRight: 60 }).chatRoom, true);
    assert.equal(panePlacement({ innerWidth: 1300, panelRight: 460, stripRight: 60 }).chatRoom, false);
    assert.equal(panePlacement({ innerWidth: 1700, panelRight: 460, stripRight: 60, savedW: 1100 }).chatRoom, false);
    // (another panel pinned on the right is not covered)
    const two = panePlacement({ innerWidth: 1700, panelRight: 460, stripRight: 60, roomRight: 400, big: true });
    assert.deepEqual([two.left, two.width], [460, 840]);
});

test('a panel pinned on the right has the text on its left side', () => {
    const p = panePlacement({ innerWidth: 1700, panelLeft: 1300, panelRight: 1700, stripRight: 60 });
    assert.deepEqual([p.mode, p.onRight, p.left + p.width, p.chatRoom], ['docked', true, 1300, true]);
    const both = panePlacement({ innerWidth: 1700, panelLeft: 1300, panelRight: 1700, roomLeft: 400, stripRight: 60, big: true });
    assert.deepEqual([both.left, both.width], [460, 840]);
});
