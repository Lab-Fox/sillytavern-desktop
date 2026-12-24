// shared/tutorialsteps.js — Pure Interactive Tutorial state, guards & step definitions (Batch 18).
// Zero external dependencies. Used by main.js, Node unit tests, and injected into page/tutorial.js
// by pagekit.js as window.__stDesktopTutorialSteps.

export const DEFAULT_TUTORIAL_STATE = Object.freeze({
    answered: false,
    track: null, // 'experienced' | 'some' | 'new' | null
    step: 0,
    done: false,
});

const VALID_TRACKS = new Set(['experienced', 'some', 'new']);

export function cleanTutorialState(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const track = typeof src.track === 'string' && VALID_TRACKS.has(src.track) ? src.track : null;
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

// 8-step tour for newcomers (~2 minutes). Every step resolves controls by guide/map.json entry IDs
// so it works identically with SillyTavern+ ON and OFF. Never sends anything to an AI provider.
export const TRACK_NEW = Object.freeze([
    {
        id: 'overview',
        title: 'How SillyTavern works',
        body: 'SillyTavern brings three pieces together: an AI connection (the brain), a character card (who you talk to), and your persona (who you are). This quick tour takes about two minutes and never sends anything to an AI.',
        mapIds: [],
        drawer: null,
        placement: 'center',
    },
    {
        id: 'connection',
        title: 'Connect an AI',
        body: 'Start here to pick your AI service (OpenAI, Claude, Gemini, OpenRouter, or a local model from the launcher\'s AI apps page), paste your key or server address, and click Connect.',
        mapIds: ['layout-open-ai', 'top-connection'],
        drawer: '#rm_api_block',
        doneCheck: 'connected',
        doneLabel: 'Connected already',
        placement: 'auto',
    },
    {
        id: 'characters',
        title: 'Pick a character',
        body: 'Open Characters to choose who you want to chat with — Seraphina comes built in so you can try everything right away, or import character cards by dragging them onto the window.',
        mapIds: ['layout-open-characters', 'top-characters'],
        drawer: '#right-nav-panel',
        doneCheck: 'hasCharacter',
        doneLabel: 'Character open',
        placement: 'auto',
    },
    {
        id: 'persona',
        title: 'Set your persona',
        body: 'Your persona tells the AI who you are in the chat ({{user}}). Add your name and a short description here whenever you want the character to remember details about you.',
        mapIds: ['layout-open-persona', 'top-persona'],
        drawer: '#PersonaManagement',
        doneCheck: 'hasPersona',
        doneLabel: 'Persona set',
        placement: 'auto',
    },
    {
        id: 'write-send',
        title: 'Write and send',
        body: 'Type your message in the box below and press Enter (or click Send). When you have a connection active, the character replies in the chat above.',
        offlineNote: 'No AI connected yet — shown for reference. Nothing is sent by this tour.',
        mapIds: ['send-textarea', 'send-button'],
        fallbackSel: '#send_textarea',
        drawer: null,
        placement: 'auto',
    },
    {
        id: 'swipe-edit',
        title: 'Swipe, regenerate and edit',
        body: 'Want a different reply? Use the arrows on the last message to swipe for an alternate response, or hover any message to edit, copy, hide or regenerate it.',
        offlineNote: 'Once you chat with an AI, swipe arrows and edit buttons appear on every reply.',
        mapIds: ['mes-swipe-right', 'mes-message'],
        fallbackSel: '#chat',
        drawer: null,
        placement: 'auto',
    },
    {
        id: 'presets',
        title: 'Presets and prompts',
        body: 'Presets control reply length, creativity (temperature), and the system instructions sent to the AI. With SillyTavern+ on, one window has all prompts and their regexes (what makes a status block look nice), and Import puts a new version of a preset into the one you have: what you changed stays.',
        mapIds: ['layout-open-ai', 'top-config'],
        drawer: '#left-nav-panel',
        placement: 'auto',
    },
    {
        id: 'ask-button',
        title: 'Ask anytime (Shift+F1)',
        body: 'Not sure what a button or slider does? Click the magnifier-with-question-mark button in the top bar (or press Shift+F1) to turn on Ask mode — then click any control for a plain explanation without changing anything.',
        mapIds: ['bar-ask'],
        placement: 'top-bar',
        isAskStep: true,
    },
]);

// 4-step tour for users who already know SillyTavern a little ("what is special here").
export const TRACK_SOME = Object.freeze([
    {
        id: 'desktop-bar',
        title: 'Tabs, read-only copies and profiles',
        body: 'SillyTavern Desktop runs SillyTavern with no command window. Use + in the top bar for extra tabs, open a safe read-only copy to inspect presets, or switch SillyTavern profiles from the menu.',
        mapIds: ['bar-new-tab', 'bar-new-menu'],
        placement: 'top-bar',
    },
    {
        id: 'desktop-plus',
        title: 'SillyTavern+ workspace',
        body: 'Turn on SillyTavern+ for docked side drawers, a quick-switch bar, searchable Preset Library, edge-reveal Intuitive UI, Hold-RMB Radial Wheel, Chat Search & Replace (Ctrl+F), Prompt IDE and visual Node Studio. Toggle any piece individually anytime.',
        mapIds: ['layout-open-ai', 'top-config'],
        drawer: null,
        placement: 'auto',
        showPlusToggle: true,
    },
    {
        id: 'desktop-find',
        title: 'Search everything (Ctrl+F)',
        body: 'With SillyTavern+ on, press Ctrl+F or click the magnifier in the header: words in your chats, characters, presets, and settings by everyday words like "shorter replies".',
        mapIds: ['layout-find', 'top-settings'],
        drawer: null,
        placement: 'auto',
    },
    {
        id: 'ask-button',
        title: 'Ask mode (Shift+F1)',
        body: 'Click the magnifier-with-question-mark button in the top bar (or press Shift+F1) anytime to inspect any SillyTavern or desktop control without pressing it. Reopen this tutorial anytime from the window menu or Settings.',
        mapIds: ['bar-ask'],
        placement: 'top-bar',
        isAskStep: true,
    },
]);

export function getTrackSteps(track) {
    if (track === 'new') return TRACK_NEW;
    if (track === 'some') return TRACK_SOME;
    return [];
}

// Pure decision gate: returns 'question' | 'resume' | null.
// Guarantees the tutorial NEVER fights with SillyTavern's own welcome dialog,
// read-only tabs, remote SillyTavern, kept-ready hidden windows, or active modals.
export function shouldAutoPrompt({ state, readOnly = false, remote = false, visible = true, stWelcomeOpen = false, busyModal = false } = {}) {
    if (readOnly || remote || !visible || stWelcomeOpen || busyModal) return null;
    const s = cleanTutorialState(state);
    if (!s.answered) return 'question';
    if (!s.done && (s.track === 'new' || s.track === 'some')) return 'resume';
    return null;
}

// Evaluates whether a tour step is already satisfied on the live page (pure, read-only).
export function evaluateStepDone(step, env = {}) {
    if (!step || !step.doneCheck) return false;
    if (step.doneCheck === 'connected') return Boolean(env.connected);
    if (step.doneCheck === 'hasCharacter') return Boolean(env.hasCharacter);
    if (step.doneCheck === 'hasPersona') return Boolean(env.hasPersona);
    return false;
}
