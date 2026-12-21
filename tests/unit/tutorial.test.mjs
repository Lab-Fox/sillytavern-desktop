// tutorial.test.mjs — Unit tests for Interactive Tutorial pure logic (Batch 18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    DEFAULT_TUTORIAL_STATE,
    TRACK_NEW,
    TRACK_SOME,
    cleanTutorialState,
    getTrackSteps,
    shouldAutoPrompt,
    evaluateStepDone,
} from '../../shared/tutorialsteps.js';
import * as pagekit from '../../pagekit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide', 'map.json'), 'utf8'));

test('DEFAULT_TUTORIAL_STATE and cleanTutorialState sanitize arbitrary input', () => {
    assert.deepEqual(DEFAULT_TUTORIAL_STATE, { answered: false, track: null, step: 0, done: false });
    assert.deepEqual(cleanTutorialState(null), { answered: false, track: null, step: 0, done: false });
    assert.deepEqual(cleanTutorialState({ answered: 'yes', track: 'bogus', step: 99, done: 1 }), {
        answered: false, track: null, step: 0, done: false,
    });
    assert.deepEqual(cleanTutorialState({ answered: true, track: 'new', step: 999, done: false }), {
        answered: true, track: 'new', step: TRACK_NEW.length - 1, done: false,
    });
    assert.deepEqual(cleanTutorialState({ answered: true, track: 'some', step: -5, done: false }), {
        answered: true, track: 'some', step: 0, done: false,
    });
    assert.deepEqual(cleanTutorialState({ answered: true, track: 'new', step: 3.9, done: false }), {
        answered: true, track: 'new', step: 3, done: false,
    });
    assert.deepEqual(cleanTutorialState({ answered: true, track: 'experienced', step: 4, done: true }), {
        answered: true, track: 'experienced', step: 0, done: true,
    });
});

test('TRACK_NEW has 8 steps and TRACK_SOME has 4 steps, all referencing valid guide/map.json IDs', () => {
    assert.equal(TRACK_NEW.length, 8);
    assert.equal(TRACK_SOME.length, 4);
    assert.equal(getTrackSteps('new'), TRACK_NEW);
    assert.equal(getTrackSteps('some'), TRACK_SOME);
    assert.deepEqual(getTrackSteps('experienced'), []);
    assert.deepEqual(getTrackSteps(null), []);

    const validIds = new Set([...MAP.page.map(e => e.id), ...MAP.bar.map(e => e.id)]);
    for (const [name, track] of [['new', TRACK_NEW], ['some', TRACK_SOME]]) {
        for (const step of track) {
            assert.ok(step.id && step.title && step.body, `${name}:${step.id} fields`);
            assert.ok(Array.isArray(step.mapIds), `${name}:${step.id} mapIds`);
            for (const id of step.mapIds) {
                assert.ok(validIds.has(id), `${name}:${step.id} references unknown mapId "${id}"`);
            }
        }
    }
    assert.ok(validIds.has('ui-plus-tutorial'), 'guide/map.json has ui-plus-tutorial');
});

test('shouldAutoPrompt respects readOnly, remote, visibility, ST welcome dialog, busy modal and state', () => {
    const fresh = { answered: false, track: null, step: 0, done: false };
    assert.equal(shouldAutoPrompt({ state: fresh }), 'question');
    assert.equal(shouldAutoPrompt({ state: fresh, readOnly: true }), null);
    assert.equal(shouldAutoPrompt({ state: fresh, remote: true }), null);
    assert.equal(shouldAutoPrompt({ state: fresh, visible: false }), null);
    assert.equal(shouldAutoPrompt({ state: fresh, stWelcomeOpen: true }), null);
    assert.equal(shouldAutoPrompt({ state: fresh, busyModal: true }), null);

    const midNew = { answered: true, track: 'new', step: 3, done: false };
    assert.equal(shouldAutoPrompt({ state: midNew }), 'resume');
    assert.equal(shouldAutoPrompt({ state: midNew, readOnly: true }), null);
    assert.equal(shouldAutoPrompt({ state: midNew, stWelcomeOpen: true }), null);

    const midSome = { answered: true, track: 'some', step: 1, done: false };
    assert.equal(shouldAutoPrompt({ state: midSome }), 'resume');

    assert.equal(shouldAutoPrompt({ state: { answered: true, track: 'experienced', step: 0, done: true } }), null);
    assert.equal(shouldAutoPrompt({ state: { answered: true, track: 'new', step: 7, done: true } }), null);
});

test('evaluateStepDone checks live page environment purely', () => {
    const connStep = TRACK_NEW.find(s => s.id === 'connection');
    const charStep = TRACK_NEW.find(s => s.id === 'characters');
    const personaStep = TRACK_NEW.find(s => s.id === 'persona');
    const overviewStep = TRACK_NEW.find(s => s.id === 'overview');

    assert.equal(evaluateStepDone(connStep, { connected: false }), false);
    assert.equal(evaluateStepDone(connStep, { connected: true }), true);
    assert.equal(evaluateStepDone(charStep, { hasCharacter: false }), false);
    assert.equal(evaluateStepDone(charStep, { hasCharacter: true }), true);
    assert.equal(evaluateStepDone(personaStep, { hasPersona: false }), false);
    assert.equal(evaluateStepDone(personaStep, { hasPersona: true }), true);
    assert.equal(evaluateStepDone(overviewStep, { connected: true, hasCharacter: true, hasPersona: true }), false);
});

test('pagekit treats tutorial as always wanted (zero startup DOM when done)', () => {
    assert.equal(pagekit.wanted('tutorial'), true);
    assert.equal(pagekit.wanted('tutorial', false), true);
    assert.equal(pagekit.wanted('tutorial', { mode: 'off', plus: false }), true);
    assert.equal(typeof pagekit.openTutorial, 'function');
});
