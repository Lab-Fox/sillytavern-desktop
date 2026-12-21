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
    assert.equal(DEFAULT_COMPLETION_MODE, 'all');
    assert.deepEqual(VALID_COMPLETION_MODES, ['all', 'chat', 'text']);
    assert.equal(cleanCompletionMode('chat'), 'chat');
    assert.equal(cleanCompletionMode(' TEXT '), 'text');
    assert.equal(cleanCompletionMode('all'), 'all');
    assert.equal(cleanCompletionMode('bogus'), 'all');
    assert.equal(cleanCompletionMode(null), 'all');

    assert.equal(apiToCompletionMode('openai'), 'chat');
    assert.equal(apiToCompletionMode('textgenerationwebui'), 'text');
    assert.equal(apiToCompletionMode('kobold'), 'text');
    assert.equal(apiToCompletionMode('novel'), 'text');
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
    assert.ok(byId.has('layout-completion-mode'));
    assert.ok(byId.has('ui-plus-int-mode'));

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
