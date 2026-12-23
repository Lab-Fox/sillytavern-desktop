// completionmode.test.mjs — Unit tests for Chat Completion / Text Completion focus mode (Batch 18B).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    DEFAULT_COMPLETION_MODE,
    VALID_COMPLETION_MODES,
    cleanCompletionMode,
    migrateCompletionMode,
    apiToCompletionMode,
    isApiOptionAllowed,
    isPresetKindAllowed,
    isMapEntryAllowed,
    isActionAllowedInMode,
    isSlashCommandAllowed,
} from '../../shared/completionmode.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide', 'map.json'), 'utf8'));

test('cleanCompletionMode and apiToCompletionMode normalize values cleanly', () => {
    assert.equal(DEFAULT_COMPLETION_MODE, 'auto');
    // (a fixed Chat or Text would leave the panels empty when the other kind is connected)
    assert.deepEqual(VALID_COMPLETION_MODES, ['auto', 'all']);
    assert.equal(cleanCompletionMode('chat'), 'auto');
    assert.equal(cleanCompletionMode(' TEXT '), 'auto');
    assert.equal(cleanCompletionMode(' ALL '), 'all');
    assert.equal(cleanCompletionMode('bogus'), 'auto');
    assert.equal(cleanCompletionMode(null), 'auto');

    assert.equal(apiToCompletionMode('openai'), 'chat');
    assert.equal(apiToCompletionMode('textgenerationwebui'), 'text');
    assert.equal(apiToCompletionMode('kobold'), 'text');
    assert.equal(apiToCompletionMode('novel'), 'text');
});

test('settings from before "auto": "all" was the default and becomes auto, once; a choice stays', () => {
    const go = s => migrateCompletionMode(s).completionMode;
    assert.deepEqual([go({ completionMode: 'all' }), go({ completionMode: 'chat' }), go({ completionMode: 'all', completionAuto: true }), go({})], ['auto', 'auto', 'all', 'auto']);
    for (const f of [isApiOptionAllowed, isPresetKindAllowed]) assert.equal(f('openai', 'auto') && f('textgenerationwebui', 'auto'), true, 'nothing is hidden before it is worked out');
});

test('isApiOptionAllowed and isPresetKindAllowed filter strictly per mode', () => {
    assert.equal(isApiOptionAllowed('openai', 'all'), true);
    assert.equal(isApiOptionAllowed('textgenerationwebui', 'all'), true);

    assert.equal(isApiOptionAllowed('openai', 'chat'), true);
    assert.equal(isApiOptionAllowed('textgenerationwebui', 'chat'), false);
    assert.equal(isApiOptionAllowed('kobold', 'chat'), false);
    assert.equal(isApiOptionAllowed('novel', 'chat'), false);

    assert.equal(isApiOptionAllowed('openai', 'text'), false);
    assert.equal(isApiOptionAllowed('textgenerationwebui', 'text'), true);
    assert.equal(isApiOptionAllowed('kobold', 'text'), true);
    assert.equal(isApiOptionAllowed('novel', 'text'), true);

    assert.equal(isPresetKindAllowed('openai', 'chat'), true);
    assert.equal(isPresetKindAllowed('reasoning', 'chat'), true);
    assert.equal(isPresetKindAllowed('textgenerationwebui', 'chat'), false);
    assert.equal(isPresetKindAllowed('context', 'chat'), false);
    assert.equal(isPresetKindAllowed('instruct', 'chat'), false);
    assert.equal(isPresetKindAllowed('sysprompt', 'chat'), false);

    assert.equal(isPresetKindAllowed('openai', 'text'), false);
    assert.equal(isPresetKindAllowed('textgenerationwebui', 'text'), true);
    assert.equal(isPresetKindAllowed('context', 'text'), true);
    assert.equal(isPresetKindAllowed('instruct', 'text'), true);
    assert.equal(isPresetKindAllowed('sysprompt', 'text'), true);
    assert.equal(isPresetKindAllowed('reasoning', 'text'), true);
});

test('isMapEntryAllowed classifies real guide/map.json entries cleanly', () => {
    const byId = new Map(MAP.page.map(e => [e.id, e]));
    assert.ok(!byId.has('layout-completion-mode'), 'the switch in the header is gone');

    let chatHidden = 0;
    let textHidden = 0;
    for (const e of MAP.page) {
        assert.equal(isMapEntryAllowed(e, 'all'), true);
        if (!isMapEntryAllowed(e, 'chat')) chatHidden++;
        if (!isMapEntryAllowed(e, 'text')) textHidden++;
    }
    assert.ok(chatHidden >= 10, `expected >=10 TC entries hidden in chat mode, got ${chatHidden}`);
    assert.ok(textHidden >= 10, `expected >=10 CC entries hidden in text mode, got ${textHidden}`);

    // Actions & slash commands gated per mode
    assert.equal(isActionAllowedInMode('stplus:node-studio', 'chat'), true);
    assert.equal(isActionAllowedInMode('stplus:node-studio', 'text'), false);
    assert.equal(isActionAllowedInMode('stplus:prompt-selector', 'text'), false);
    assert.equal(isActionAllowedInMode('stplus:node-studio', 'all'), true);

    assert.equal(isSlashCommandAllowed('instruct', 'chat'), false);
    assert.equal(isSlashCommandAllowed('/instruct-on', 'chat'), false);
    assert.equal(isSlashCommandAllowed('sysprompt', 'chat'), false);
    assert.equal(isSlashCommandAllowed('context', 'chat'), false);
    assert.equal(isSlashCommandAllowed('echo', 'chat'), true);
    assert.equal(isSlashCommandAllowed('instruct', 'text'), true);
    assert.equal(isSlashCommandAllowed('instruct', 'all'), true);
});
