// Batch 47 unit tests: calm 3-column prompt graph model, problem detection & 1-click repairs,
// section/prompt reordering, and 160-prompt performance benchmark.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildPromptGraph,
    buildCalmGraphModel,
    analyzeGraphProblems,
    reorderBlocksOrder,
} from '../../shared/promptgraph.js';

function makeBasePreset() {
    const prompts = [
        { identifier: 'main', name: 'Main prompt', role: 'system', content: 'You are {{user}}\'s helpful narrator.' },
        { identifier: 'who', name: 'Who the character is', role: 'system', content: '{{description}}' },
        { identifier: 'examples', name: 'How they talk', role: 'system', content: '{{mesExamples}}' },
        { identifier: 'persona', name: 'Who you are', role: 'system', content: '{{persona}}' },
        { identifier: 'worldInfoBefore', name: 'Lorebook, before', marker: true },
        { identifier: 'off1', name: 'Disabled A', content: 'unused A' },
        { identifier: 'off2', name: 'Disabled B', content: 'unused B' },
        { identifier: 'chatHistory', name: 'Chat History', marker: true },
        { identifier: 'styleReader', name: 'Scene rules', content: '{{char}} tone: {{getvar::style}} {{getvar::mood}}', injection_position: 1, injection_depth: 1 },
        { identifier: 'moodWriter', name: 'Tone', content: '{{setvar::mood::calm}} {{setvar::style::crisp}}', injection_position: 1, injection_depth: 1 },
        { identifier: 'stay', name: 'Stay in character', content: 'Always stay as {{char}}.' },
        { identifier: 'charDescription', name: 'Char Description', marker: true },
        { identifier: 'scenario', name: 'Scenario', marker: true },
    ];
    const order = [
        { identifier: 'main', enabled: true },
        { identifier: 'who', enabled: true },
        { identifier: 'examples', enabled: true },
        { identifier: 'persona', enabled: true },
        { identifier: 'worldInfoBefore', enabled: true },
        { identifier: 'off1', enabled: false },
        { identifier: 'off2', enabled: false },
        { identifier: 'charDescription', enabled: true }, // duplicate with `who`!
        { identifier: 'scenario', enabled: false },       // missing scenario!
        { identifier: 'chatHistory', enabled: true },
        { identifier: 'styleReader', enabled: true },     // reads style & mood BEFORE moodWriter sets them!
        { identifier: 'moodWriter', enabled: true },
        { identifier: 'stay', enabled: true },
    ];
    const frames = [
        { id: 'f-world', name: 'World and people', nodeIds: ['who', 'examples', 'persona', 'worldInfoBefore'] },
        { id: 'f-orphan', name: 'New section', nodeIds: ['gone-prompt-id'] },
    ];
    return { prompts, order, frames };
}

test('buildCalmGraphModel creates 3 fixed stages, folds disabled prompts, preserves sections & orphan sections', () => {
    const { prompts, order, frames } = makeBasePreset();
    const graph = buildPromptGraph({ prompts, order });
    const model = buildCalmGraphModel(graph, frames, { chatCount: 61 });

    // Left sources
    assert.deepEqual(model.sources.map(s => s.id), ['__src_char', '__src_persona', '__src_lore', '__src_chat']);
    assert.equal(model.sources.find(s => s.id === '__src_chat').subtitle, '61 messages');
    const personaSrc = model.sources.find(s => s.id === '__src_persona');
    assert.ok(personaSrc.promptIds.includes('persona'));
    assert.ok(personaSrc.promptIds.includes('main'));

    // 3 stages
    assert.deepEqual(model.stages.map(s => s.id), ['before', 'chat', 'after']);
    const before = model.stages[0];
    const chat = model.stages[1];
    const after = model.stages[2];

    const sec = before.blocks.find(b => b.kind === 'section');
    assert.equal(sec.title, 'World and people');
    assert.equal(sec.activeCount, 4);

    const orphan = before.blocks.find(b => b.kind === 'orphan-section');
    assert.ok(orphan);
    assert.equal(orphan.title, 'New section');

    const folded = before.blocks.find(b => b.kind === 'folded-off');
    assert.ok(folded);
    assert.equal(folded.count, 2);

    const inChat = chat.blocks.find(b => b.kind === 'section' && b.virtual);
    assert.ok(inChat);
    assert.equal(inChat.title, 'Put into the chat');
    assert.equal(inChat.items[0].badges[0].text, 'before your last message'); // (each says its own depth)

    assert.ok(after.blocks.some(b => b.kind === 'prompt' && b.node.id === 'stay'));

    // Variables
    const styleVar = model.variables.find(v => v.name === 'style');
    assert.equal(styleVar.readBeforeWrite, true);
    assert.equal(styleVar.summary, 'read before it is set');
});

test('analyzeGraphProblems detects read-before-write, missing scenario, duplicate slot, and duplicate body', () => {
    const { prompts, order, frames } = makeBasePreset();
    prompts.push({ identifier: 'dupA', name: 'Rule A', content: 'Keep every reply vivid and grounded in the scene.' });
    prompts.push({ identifier: 'dupB', name: 'Rule B', content: 'Keep every reply vivid and grounded in the scene.' });
    order.push({ identifier: 'dupA', enabled: true }, { identifier: 'dupB', enabled: true });

    const graph = buildPromptGraph({ prompts, order });
    const model = buildCalmGraphModel(graph, frames);
    const probs = analyzeGraphProblems(graph, model);

    const rbw = probs.find(p => p.kind === 'read-before-write' && p.id.includes('style'));
    assert.ok(rbw);
    assert.equal(rbw.repair.action, 'move-before');
    assert.equal(rbw.repair.moveId, 'moodWriter');
    assert.equal(rbw.repair.beforeId, 'styleReader');

    const missingScen = probs.find(p => p.kind === 'missing-slot' && p.repair.slot === 'scenario');
    assert.ok(missingScen);
    assert.equal(missingScen.title, "Scenario isn't used anywhere");
    assert.equal(missingScen.repairLabel, 'Add it');

    const dupSlot = probs.find(p => p.kind === 'duplicate-slot');
    assert.ok(dupSlot);
    assert.equal(dupSlot.repair.promptId, 'charDescription'); // prefers muting the built-in marker

    const dupBody = probs.find(p => p.kind === 'duplicate-prompt');
    assert.ok(dupBody);
    assert.equal(dupBody.repair.promptId, 'dupB');
});

test('reorderBlocksOrder moves single prompt or whole section without losing or duplicating entries', () => {
    const order = [
        { identifier: 'a', enabled: true },
        { identifier: 'b', enabled: true },
        { identifier: 'c', enabled: true },
        { identifier: 'd', enabled: true },
        { identifier: 'e', enabled: true },
    ];
    const movedOne = reorderBlocksOrder(order, ['d'], 'b', 'before');
    assert.deepEqual(movedOne.map(x => x.identifier), ['a', 'd', 'b', 'c', 'e']);

    const movedSec = reorderBlocksOrder(order, ['c', 'd'], 'a', 'before');
    assert.deepEqual(movedSec.map(x => x.identifier), ['c', 'd', 'a', 'b', 'e']);

    const movedAfter = reorderBlocksOrder(order, ['a', 'b'], 'e', 'after');
    assert.deepEqual(movedAfter.map(x => x.identifier), ['c', 'd', 'e', 'a', 'b']);

    // Dropping onto itself is a no-op
    assert.deepEqual(reorderBlocksOrder(order, ['c', 'd'], 'c', 'before').map(x => x.identifier), ['a', 'b', 'c', 'd', 'e']);
});

test('160-prompt preset builds calm model & problems in under 50 ms', () => {
    const prompts = [{ identifier: 'chatHistory', name: 'Chat History', marker: true }];
    const order = [{ identifier: 'chatHistory', enabled: true }];
    const frames = [];
    for (let i = 0; i < 160; i++) {
        const id = `p-${i}`;
        const vIdx = i % 20;
        const body = i % 2 === 0
            ? `Prompt ${i} uses {{char}}, {{user}} and {{setvar::v${vIdx}::val${i}}}.`
            : `Prompt ${i} reads {{getvar::v${vIdx}}} and describes {{description}}.`;
        prompts.push({ identifier: id, name: `Prompt ${i}`, content: body, injection_position: i >= 140 ? 1 : 0, injection_depth: 2 });
        order.splice(i < 120 ? i : order.length, 0, { identifier: id, enabled: i % 5 !== 0 });
    }
    for (let f = 0; f < 12; f++) {
        frames.push({ id: `f-${f}`, name: `Section ${f}`, nodeIds: Array.from({ length: 6 }, (_, k) => `p-${f * 8 + k}`) });
    }
    const t0 = performance.now();
    const graph = buildPromptGraph({ prompts, order });
    const model = buildCalmGraphModel(graph, frames, { chatCount: 42 });
    const probs = analyzeGraphProblems(graph, model);
    const ms = performance.now() - t0;

    assert.equal(graph.promptNodes.length, 161);
    assert.equal(model.foldedOffCount, 32);
    assert.ok(probs.length >= 1);
    assert.ok(ms < 50, `Expected < 50 ms, got ${ms.toFixed(1)} ms`);
});
