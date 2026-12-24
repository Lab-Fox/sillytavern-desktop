// shared/completionmode.js — Pure Chat Completion / Text Completion focus mode model (Batch 18B).
// Zero external dependencies. Used by main.js, pagekit.js, Node unit tests, and injected into
// SillyTavern+ page parts as window.__stDesktopCompletionMode.

// auto: follows the connection in use (page/layout.js works out which: "chat" or "text");
// all: shows both. (Until 1.9.1 one could fix it to one of them. With the other kind
// connected that hides what is in use, so it is "auto" now.)
export const DEFAULT_COMPLETION_MODE = 'auto';
export const VALID_COMPLETION_MODES = Object.freeze(['auto', 'all']);

const TEXT_APIS = new Set(['textgenerationwebui', 'kobold', 'koboldhorde', 'novel']);
const CHAT_ONLY_PRESET_KINDS = new Set(['openai']);
const TEXT_ONLY_PRESET_KINDS = new Set(['textgenerationwebui', 'kobold', 'koboldhorde', 'novel', 'context', 'instruct', 'sysprompt']);

export function cleanCompletionMode(raw) {
    const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    return VALID_COMPLETION_MODES.includes(v) ? v : DEFAULT_COMPLETION_MODE;
}

// Until 1.9.1 "all" was the default nobody had picked: it becomes "auto" once.
export function migrateCompletionMode(settings) {
    const mode = settings.completionAuto || settings.completionMode !== 'all' ? cleanCompletionMode(settings.completionMode) : 'auto';
    return { completionMode: mode, completionAuto: true };
}

// What a check goes by: "chat" or "text"; anything else, also "auto" not worked out yet, shows everything.
const known = mode => { const m = String(mode || '').trim().toLowerCase(); return m === 'chat' || m === 'text' ? m : 'all'; };

export function apiToCompletionMode(mainApi) {
    return String(mainApi || '').trim() === 'openai' ? 'chat' : 'text';
}

export function isApiOptionAllowed(apiVal, mode) {
    const m = known(mode);
    if (m === 'all') return true;
    const v = String(apiVal || '').trim();
    if (m === 'chat') return v === 'openai';
    return TEXT_APIS.has(v) || v !== 'openai';
}

export function isPresetKindAllowed(kind, mode) {
    const m = known(mode);
    if (m === 'all') return true;
    const k = String(kind || '').trim();
    if (m === 'chat') return !TEXT_ONLY_PRESET_KINDS.has(k);
    return !CHAT_ONLY_PRESET_KINDS.has(k);
}

const CHAT_ONLY_ID_RE = /^(?:oai-|pm-|ui-plus-promptmgr-|ui-plus-nodestudio-|ui-plus-pe-|ui-preset-studio$|ui-preset-compare$)/;
const TEXT_ONLY_ID_RE = /^(?:tg-|kobold-|novel-|ctx-|inst-|sysp-|tok-)/;
const CHAT_ONLY_SEL_RE = /#openai_|#completion_prompt_manager|#chat_completion_source|#settings_preset_openai|#oai_|#claude_|#google_|#openrouter_|#makersuite_|#vertexai_/i;
const TEXT_ONLY_SEL_RE = /#textgenerationwebui_|#kobold|#novel_|#InstructSettingsColumn|#instruct_|#SystemPromptBlock|#sysprompt_|#context_presets|#context_story_string|#context_example_separator|#context_chat_start|#tokenizer|#token_padding|#bind_model_templates|#always-force-name2|#single_line|#af_master_|#settings_preset(?:\b|$)|\[data-cc-null\]/i;

export function isMapEntryAllowed(entry, mode) {
    const m = known(mode);
    if (m === 'all' || !entry) return true;
    const id = String(entry.id || '');
    const sels = Array.isArray(entry.sel) ? entry.sel.join(' ') : String(entry.sel || '');
    if (m === 'chat') {
        if (TEXT_ONLY_ID_RE.test(id)) return false;
        if (TEXT_ONLY_SEL_RE.test(sels) && !CHAT_ONLY_SEL_RE.test(sels)) return false;
        return true;
    }
    if (CHAT_ONLY_ID_RE.test(id)) return false;
    if (CHAT_ONLY_SEL_RE.test(sels) && !TEXT_ONLY_SEL_RE.test(sels)) return false;
    return true;
}

export function isActionAllowedInMode(actionId, mode) {
    const m = known(mode);
    if (m === 'all') return true;
    const id = String(actionId || '');
    if (m === 'text' && (id === 'openPrompts' || id === 'openNodeStudio' || id === 'stplus:node-studio' || id === 'stplus:prompt-selector')) {
        return false;
    }
    return true;
}

const TEXT_ONLY_CMD_RE = /^(?:instruct(?:-(?:on|off|state|type))?|context|sysprompt(?:-(?:on|off|state))?)$/i;

export function isSlashCommandAllowed(cmdName, mode) {
    const m = known(mode);
    if (m === 'all') return true;
    const name = String(cmdName || '').replace(/^\/+/, '').trim();
    if (!name) return true;
    if (m === 'chat' && TEXT_ONLY_CMD_RE.test(name)) return false;
    return true;
}
