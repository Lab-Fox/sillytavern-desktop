// shared/tutorialsteps.js — Pure Interactive Tutorial state, guards & step definitions (Batch 18).
// Zero external dependencies. Used by main.js, Node unit tests, and injected into page/tutorial.js
// by pagekit.js as window.__stDesktopTutorialSteps.

import { Tx } from './say.js';
export const DEFAULT_TUTORIAL_STATE = Object.freeze({
    answered: false,
    track: null, // 'experienced' | 'new' | null
    step: 0,
    done: false,
});

const VALID_TRACKS = new Set(['experienced', 'new']);

export function cleanTutorialState(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const said = src.track === 'some' ? 'new' : src.track; // (until 1.9.1 there was a second tour)
    const track = typeof said === 'string' && VALID_TRACKS.has(said) ? said : null;
    const stepsLen = getTrackSteps(track).length;
    const rawStep = Number(src.step);
    const step = Number.isFinite(rawStep)
        ? Math.max(0, Math.min(Math.max(0, stepsLen - 1), Math.floor(rawStep)))
        : 0;
    return {
        answered: src.answered === true,
        track,
        step,
        done: src.done === true,
    };
}

// The tour: 4 steps, about a minute. Every step finds its control by an entry of guide/map.json, so it works
// with SillyTavern+ on and off. It never sends anything to an AI.
export const TRACK_NEW = Object.freeze([
    {
        id: 'connection',
        title: Tx('Connect an AI'),
        body: Tx('Choose the AI service you use, paste its key or address, and click Connect. No account anywhere? "AI apps" in the launcher runs a model on this PC.'),
        mapIds: ['layout-open-ai', 'top-connection'],
        drawer: '#rm_api_block',
        doneCheck: 'connected',
        doneLabel: Tx('Connected'),
        placement: 'auto',
    },
    {
        id: 'characters',
        title: Tx('Choose who to talk to'),
        body: Tx('Click a character to open its chat. Seraphina is there to try it out; drop character cards onto the window to add your own. Who you are yourself stands under "You".'),
        mapIds: ['layout-open-characters', 'top-characters'],
        drawer: '#right-nav-panel',
        doneCheck: 'hasCharacter',
        doneLabel: Tx('Character open'),
        placement: 'auto',
    },
    {
        id: 'write-send',
        title: Tx('Write'),
        body: Tx('Type here and press Enter. Not happy with the answer? The arrow beside it asks for another one. Everything else a message can do is behind its ⋯.'),
        offlineNote: Tx('No AI is connected yet, so nothing is sent.'),
        mapIds: ['send-textarea', 'send-button'],
        fallbackSel: '#send_textarea',
        drawer: null,
        placement: 'auto',
    },
    {
        id: 'find',
        title: Tx('Find everything else'),
        body: Tx('Ctrl+F finds settings, characters, chats and words in them. And Shift+F1 explains whatever you click, without pressing it.'),
        bodyOff: Tx('Shift+F1, or the ? in the top bar, explains whatever you click, without pressing it. SillyTavern+ also finds every setting, character and chat with Ctrl+F.'),
        mapIds: ['layout-find', 'top-settings'],
        drawer: null,
        placement: 'auto',
        isAskStep: true,
    },
]);

export function getTrackSteps(track) {
    if (track === 'new') return TRACK_NEW;
    return [];
}

// Pure decision gate: returns 'question' | 'resume' | null.
// Guarantees the tutorial NEVER fights with SillyTavern's own welcome dialog,
// read-only tabs, remote SillyTavern, kept-ready hidden windows, or active modals.
export function shouldAutoPrompt({ state, readOnly = false, remote = false, visible = true, stWelcomeOpen = false, busyModal = false } = {}) {
    if (readOnly || remote || !visible || stWelcomeOpen || busyModal) return null;
    const s = cleanTutorialState(state);
    if (!s.answered) return 'question';
    if (!s.done && s.track === 'new') return 'resume';
    return null;
}

// Evaluates whether a tour step is already satisfied on the live page (pure, read-only).
export function evaluateStepDone(step, env = {}) {
    if (!step || !step.doneCheck) return false;
    if (step.doneCheck === 'connected') return Boolean(env.connected);
    if (step.doneCheck === 'hasCharacter') return Boolean(env.hasCharacter);
    return false;
}

// "Things moved", once, for those who had SillyTavern+ on before Batch 26: what is where now.
export const MOVED = Object.freeze([
    [Tx('Model, preset, connection'), Tx('AI, in the strip on the left')],
    [Tx('Zen and the edge panels'), Tx('Focus: Alt+Z')],
    [Tx('Settings of SillyTavern+'), Tx('Settings → SillyTavern+')],
    [Tx('The rest of a panel'), Tx('"All settings" at its end')],
]);
