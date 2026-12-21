import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
    hasMacros,
    classifyPromptCategory,
    isDividerPrompt,
    detectAutoSections,
    reorderMultiMove,
    movePromptsToLandmark,
    migratePromptsToPreset,
    detectCollisions,
} from '../../shared/promptops.js';
import * as pluspromptmgr from '../../pluspromptmgr.js';

test('classifyPromptCategory, hasMacros, and detectAutoSections work cleanly', () => {
    assert.equal(classifyPromptCategory({ name: 'Chat History', marker: true }), 'System / Markers');
    assert.equal(classifyPromptCategory({ name: '[DIRTY TALK RULES]' }), '[Bracketed]');
    assert.equal(classifyPromptCategory({ name: '<user_persona>' }), '<XML Tags>');
    assert.equal(classifyPromptCategory({ name: 'Depth Note', injection_position: 1 }), 'In-Chat @Depth');
    assert.equal(classifyPromptCategory({ name: 'Style Guide' }), 'Custom Prompts');
    assert.equal(hasMacros('Hello {{char}}!'), true);
    assert.equal(hasMacros('Plain text only'), false);

    const prompts = [
        { identifier: 'div1', name: '=== RULES ===', content: '' },
        { identifier: 'p1', name: 'Rule A', content: 'Be nice' },
        { identifier: 'p2', name: 'Rule B', content: '{{user}}' },
        { identifier: 'div2', name: '--- THINKING ---', content: '{{// divider note}}' },
        { identifier: 'p3', name: 'CoT', content: 'Think step by step' },
    ];
    const order = prompts.map(p => ({ identifier: p.identifier, enabled: true }));
    assert.equal(isDividerPrompt(prompts[0]), true);
    assert.equal(isDividerPrompt(prompts[1]), false);
    const secs = detectAutoSections(prompts, order);
    assert.equal(secs.length, 2);
    assert.equal(secs[0].name, 'RULES');
    assert.deepEqual(secs[0].promptIds, ['div1', 'p1', 'p2']);
    assert.equal(secs[1].name, 'THINKING');
    assert.deepEqual(secs[1].promptIds, ['div2', 'p3']);
});

test('reorderMultiMove and movePromptsToLandmark move multi-selected blocks contiguously', () => {
    const order = ['a', 'b', 'c', 'd', 'e', 'chatHistory', 'f'].map(id => ({ identifier: id, enabled: true }));
    // Select b & d, drag b after e -> domOrderIds has b after e, d still between c & e
    const moved = reorderMultiMove(order, ['b', 'd'], ['a', 'c', 'd', 'e', 'b', 'chatHistory', 'f'], 'b');
    assert.deepEqual(moved.map(x => x.identifier), ['a', 'c', 'e', 'b', 'd', 'chatHistory', 'f']);

    // Landmarks
    assert.deepEqual(
        movePromptsToLandmark(order, ['d', 'f'], 'top').map(x => x.identifier),
        ['d', 'f', 'a', 'b', 'c', 'e', 'chatHistory'],
    );
    assert.deepEqual(
        movePromptsToLandmark(order, ['a', 'c'], 'before:chatHistory').map(x => x.identifier),
        ['b', 'd', 'e', 'a', 'c', 'chatHistory', 'f'],
    );
    assert.deepEqual(
        movePromptsToLandmark(order, ['a', 'c'], 'after:chatHistory').map(x => x.identifier),
        ['b', 'd', 'e', 'chatHistory', 'a', 'c', 'f'],
    );
});

test('migratePromptsToPreset handles rename, overwrite, skip, and insertion position without mutating inputs', () => {
    const target = {
        prompts: [
            { identifier: 'main', name: 'Main Prompt', role: 'system', content: 'Main', system_prompt: true, marker: false },
            { identifier: 'chatHistory', name: 'Chat History', role: 'system', content: '', system_prompt: true, marker: true },
            { identifier: 'p-style', name: 'Style', role: 'system', content: 'Old style' },
        ],
        prompt_order: [
            { character_id: 100001, order: [{ identifier: 'main', enabled: true }, { identifier: 'p-style', enabled: true }, { identifier: 'chatHistory', enabled: true }] },
        ],
    };
    const src = [
        { identifier: 'p-style', name: 'Style', role: 'system', content: 'New style' },
        { identifier: 'p-new', name: 'Fresh Rule', role: 'user', content: '{{char}} rule' },
    ];
    const enabledMap = new Map([['p-style', true], ['p-new', false]]);
    assert.equal(detectCollisions(target, src).length, 1);

    let seq = 1;
    const renamed = migratePromptsToPreset(target, src, enabledMap, {
        position: 'beforeChatHistory',
        conflict: 'rename',
        makeId: () => `gen-${seq++}`,
    });
    // Input untouched
    assert.equal(target.prompts.length, 3);
    assert.equal(renamed.added.length, 2);
    assert.equal(renamed.added[0].name, 'Style (2)');
    assert.deepEqual(
        renamed.preset.prompt_order[0].order.map(x => x.identifier),
        ['main', 'p-style', 'gen-1', 'p-new', 'chatHistory'],
    );
    assert.equal(renamed.preset.prompt_order[0].order[3].enabled, false);

    const overw = migratePromptsToPreset(target, src, enabledMap, { position: 'end', conflict: 'overwrite' });
    assert.equal(overw.overwritten.length, 1);
    assert.equal(overw.preset.prompts.find(p => p.identifier === 'p-style').content, 'New style');

    const skipped = migratePromptsToPreset(target, src, enabledMap, { position: 'start', conflict: 'skip' });
    assert.equal(skipped.skipped.length, 1);
    assert.equal(skipped.added.length, 1);
    assert.equal(skipped.preset.prompt_order[0].order[0].identifier, 'p-new');
});

test('pluspromptmgr persists virtual groups and backs up / restores preset JSON via changes.js', async () => {
    const root = fs.mkdtempSync(path.join(process.env.ST_TEST_DATA || os.tmpdir(), 'stdesk-17e-'));
    try {
        const userData = path.join(root, 'ud');
        const stDir = path.join(root, 'st');
        fs.mkdirSync(path.join(stDir, 'data', 'default-user', 'OpenAI Settings'), { recursive: true });
        fs.writeFileSync(path.join(stDir, 'server.js'), '// st');
        fs.writeFileSync(path.join(stDir, 'package.json'), JSON.stringify({ name: 'sillytavern' }));
        const presetFile = path.join(stDir, 'data', 'default-user', 'OpenAI Settings', 'TargetPreset.json');
        const origJson = JSON.stringify({ prompts: [{ identifier: 'a', name: 'A' }] });
        fs.writeFileSync(presetFile, origJson);

        pluspromptmgr.init({ userData });
        const saved = pluspromptmgr.saveGroups('MyPreset', {
            compact: true,
            showCheckboxes: true,
            sections: [{ id: 'sec-1', name: 'Core Rules', color: '#e18a24', collapsed: true, promptIds: ['p1', 'p2'] }],
        });
        assert.equal(saved.state.compact, true);
        assert.equal(pluspromptmgr.loadGroups('MyPreset').state.sections[0].name, 'Core Rules');

        const bak = await pluspromptmgr.backupPreset({ folder: stDir, presetName: 'TargetPreset', meta: { count: 2 } });
        assert.ok(bak.id);
        fs.writeFileSync(presetFile, JSON.stringify({ prompts: [{ identifier: 'a', name: 'A' }, { identifier: 'b', name: 'B' }] }));
        const fin = await pluspromptmgr.finishPresetBackup(bak.id);
        assert.equal(fin.ok, true);

        const rest = await pluspromptmgr.restorePresetBackup(bak.id, bak.rel);
        assert.equal(rest.ok, true);
        assert.equal(fs.readFileSync(presetFile, 'utf8'), origJson);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
