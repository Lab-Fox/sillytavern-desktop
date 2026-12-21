// page/plus.js — SillyTavern+ Batch 17:
//   17.1 Find anything (strip button + Ctrl+Shift+K; Ctrl+K untouched):
//        settings in all drawers, presets, characters, chats of the open
//        character, lorebooks, slash commands; everyday words from the map.
//   17.2 Basic / Everything: hides non-basic, unchanged SillyTavern settings
//        with an "N more settings" footer button per drawer; changed-from-
//        default settings and everything of extensions always stay visible.
//   17.3 Chats at hand: open character's chats and last 10 recent chats
//        (pinned first) in the Characters panel, reading only what SillyTavern
//        already lists.
// All own controls live in open shadow roots; turning off removes everything.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.plus) return;

    const PART = 'plus';
    const HOST_ATTR = 'data-stdesk-part';
    const BASIC_BODY_CLASS = 'stdesk-plus-basic';
    const BASIC_HIDE_CLASS = 'stdesk-basic-hide';
    const FLASH_CLASS = 'stdesk-plus-flash';

    const DRAWERS = [
        { key: 'characters', label: 'Characters', sel: '#right-nav-panel', basicApply: true },
        { key: 'persona', label: 'Persona', sel: '#PersonaManagement', basicApply: true },
        { key: 'connection', label: 'Connection', sel: '#rm_api_block', basicApply: true },
        { key: 'presets', label: 'Presets', sel: '#left-nav-panel', basicApply: true },
        { key: 'formatting', label: 'Formatting', sel: '#AdvancedFormatting', basicApply: true },
        { key: 'lorebooks', label: 'Lorebooks', sel: '#WorldInfo', basicApply: true },
        { key: 'extensions', label: 'Extensions', sel: '#rm_extensions_block', basicApply: false },
        { key: 'background', label: 'Background', sel: '#Backgrounds', basicApply: true },
        { key: 'settings', label: 'Settings', sel: '#user-settings-block', basicApply: true },
    ];
    const DRAWER_BY_ID = new Map(DRAWERS.map(d => [d.sel.slice(1), d]));
    const DRAWER_SELECTOR = DRAWERS.map(d => d.sel).join(', ');

    const PRESET_KIND_LABELS = {
        openai: 'Chat completion preset',
        textgenerationwebui: 'Text completion preset',
        kobold: 'KoboldAI preset',
        koboldhorde: 'KoboldAI preset',
        novel: 'NovelAI preset',
        context: 'Context template',
        instruct: 'Instruct template',
        sysprompt: 'System prompt',
        reasoning: 'Reasoning template',
    };

    const EXT_PREFIXES = ['ext-', 'exp-', 'sd-', 'tts-', 'qr-', 'tr-', 'cap-', 'sum-', 'rx-', 'vec-', 'extras-', 'nemo-'];

    // Core navigation, search and action controls inside drawers that Basic
    // mode must never hide even when map.json marks them basic: false.
    const KEEP_ALWAYS_IDS = new Set([
        'ch-sort', 'ch-search', 'ch-fav', 'ch-selected', 'ch-add-avatar', 'ch-back',
        'ch-favorite', 'ch-create', 'ch-nav-list', 'ch-more', 'ch-export', 'ch-duplicate', 'ch-delete',
        'ch-creator-notes-toggle', 'ch-styles', 'ch-notes',
        'persona-search', 'persona-sort', 'persona-card', 'persona-image', 'persona-delete',
        'persona-page-first', 'persona-page-prev', 'persona-page-next', 'persona-page-last', 'persona-page-size',
        'conn-create-profile', 'conn-update-profile', 'conn-edit-profile', 'conn-reload-profile', 'conn-delete-profile',
        'pr-import', 'pr-export', 'pr-delete', 'pr-update', 'pr-rename', 'pr-new',
        'wi-search', 'wi-sort', 'wi-refresh', 'wi-delete', 'wi-duplicate', 'wi-export',
        'bg-filter', 'bg-sort', 'bg-global', 'bg-chat', 'bg-example', 'bg-auto',
        'set-search', 'set-theme-import', 'set-theme-export', 'set-theme-save', 'set-theme-update', 'set-theme-delete',
    ]);

    // Verified SillyTavern default values (from power-user.js, openai.js,
    // world-info.js) so Basic mode keeps any setting the user changed.
    // Checkboxes not listed here default to false.
    const CONTROL_DEFAULTS = {
        // User Settings (power-user.js)
        fast_ui_mode: true,
        confirm_message_delete: true,
        'gestures-checkbox': true,
        'swipes-checkbox': true,
        auto_scroll_chat_to_bottom: true,
        auto_fix_generated_markdown: true,
        hotswapEnabled: true,
        messageTimerEnabled: true,
        messageTimestampsEnabled: true,
        prefer_character_prompt: true,
        prefer_character_jailbreak: true,
        world_import_dialog: true,
        restore_user_input: true,
        compact_input_area: true,
        forbid_external_media: true,
        pin_styles: true,
        experimental_macro_engine: true,
        customCSSEnabled: true,
        chat_width_slider: 50,
        chat_width_slider_counter: 50,
        blur_strength: 10,
        blur_strength_counter: 10,
        shadow_width: 2,
        shadow_width_counter: 2,
        chat_truncation: 100,
        chat_truncation_counter: 100,
        streaming_fps: 30,
        streaming_fps_counter: 30,
        auto_swipe_minimum_length: 0,
        auto_swipe_blacklist_threshold: 2,
        auto_continue_target_length: 400,
        stscript_autocomplete_font_scale: 0.8,
        stscript_autocomplete_font_scale_counter: 0.8,
        avatar_style: '0',
        chat_display: '0',
        media_display: 'list',
        toastr_position: 'toast-top-center',
        send_on_enter: '0',
        aux_field: 'character_version',
        tag_import_setting: '0',
        example_messages_behavior: 'normal',
        image_overswipe: 'generate',
        stscript_matching: 'fuzzy',
        stscript_autocomplete_state: '2',
        stscript_autocomplete_style: 'theme',
        stscript_autocomplete_width_left: '1',
        stscript_autocomplete_width_right: '1',
        stscript_autocomplete_select: '3',
        // OpenAI / Chat Completion presets (openai.js)
        freq_pen_openai: 0,
        freq_pen_counter_openai: 0,
        pres_pen_openai: 0,
        pres_pen_counter_openai: 0,
        top_p_openai: 1,
        top_p_counter_openai: 1,
        top_k_openai: 0,
        top_k_counter_openai: 0,
        min_p_openai: 0,
        min_p_counter_openai: 0,
        top_a_openai: 0,
        top_a_counter_openai: 0,
        repetition_penalty_openai: 1,
        repetition_penalty_counter_openai: 1,
        seed_openai: -1,
        n_openai: 1,
        openai_media_inlining: true,
        bind_preset_to_connection: true,
        openai_inline_image_quality: 'auto',
        openai_reasoning_effort: 'auto',
        openai_verbosity: 'auto',
        openrouter_middleout: 'on',
        custom_prompt_post_processing: '',
        continue_postfix_space: true,
        // Formatting (power-user.js)
        instruct_wrap: true,
        instruct_macro: true,
        instruct_sequences_as_stop_strings: true,
        context_use_stop_strings: true,
        context_names_as_stop_strings: true,
        custom_stopping_strings_macro: true,
        token_padding: 64,
        reasoning_max_additions: 1,
        // World Info (world-info.js)
        world_info_include_names: true,
        world_info_budget: 25,
        world_info_budget_counter: 25,
        world_info_budget_cap: 0,
        world_info_budget_cap_counter: 0,
        world_info_min_activations: 0,
        world_info_min_activations_counter: 0,
        world_info_min_activations_depth_max: 0,
        world_info_min_activations_depth_max_counter: 0,
        world_info_max_recursion_steps: 0,
        world_info_max_recursion_steps_counter: 0,
        world_info_character_strategy: '1',
        // Persona
        persona_show_notifications: true,
        persona_description_position: '0',
    };

    const LAYOUT_CONTAINERS = new Set([
        'UI-Theme-Block', 'user-settings-block-content', 'wiSliders', 'wiCheckboxes',
        'wi-holder', 'wiTopBlock', 'world_popup', 'rm_characters_block',
        'rm_ch_create_block', 'form_create', 'left-nav-panel', 'right-nav-panel',
        'rm_api_block', 'AdvancedFormatting', 'WorldInfo', 'user-settings-block',
        'Backgrounds', 'PersonaManagement', 'rm_extensions_block', 'openai_settings',
        'user_avatar_block', 'avatar_div', 'charListFixedTop', 'rm_print_characters_block',
    ]);

    const FIND_CATS = [
        { id: 'all', label: 'All' },
        { id: 'setting', label: 'Settings' },
        { id: 'preset', label: 'Presets' },
        { id: 'character', label: 'Characters' },
        { id: 'chat', label: 'Chats' },
        { id: 'lorebook', label: 'Lorebooks' },
        { id: 'command', label: 'Commands' },
    ];
    const CAT_BADGE = {
        setting: 'Setting',
        preset: 'Preset',
        character: 'Character',
        chat: 'Chat',
        lorebook: 'Lorebook',
        command: 'Command',
    };

    // ---- Pure helpers (also exposed on kit.parts.plus._helpers for unit tests) ----
    const STEM_EXACT = {
        replies: 'reply',
        shorter: 'short',
        shortest: 'short',
        longer: 'long',
        longest: 'long',
        bigger: 'big',
        biggest: 'big',
        larger: 'large',
        smaller: 'small',
        smallest: 'small',
        faster: 'fast',
        slower: 'slow',
        repeating: 'repeat',
        repetitive: 'repeat',
        repeats: 'repeat',
        colours: 'color',
        colour: 'color',
        colors: 'color',
        favourites: 'favorite',
        favourite: 'favorite',
        favorites: 'favorite',
        entries: 'entry',
        histories: 'history',
        memories: 'memory',
        personalities: 'personality',
    };

    function stemWord(w) {
        const s = String(w || '').toLowerCase().trim();
        if (!s) return '';
        if (STEM_EXACT[s]) return STEM_EXACT[s];
        if (s.length > 4 && s.endsWith('ies')) return s.slice(0, -3) + 'y';
        if (s.length > 5 && s.endsWith('ing')) return s.slice(0, -3);
        if (s.length > 4 && s.endsWith('es') && /(ch|sh|x|z|s)es$/.test(s)) return s.slice(0, -2);
        if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) return s.slice(0, -1);
        return s;
    }

    function tokenize(text) {
        const trimmed = String(text || '').toLowerCase().trim();
        if (!trimmed) return { raw: '', tokens: [], stems: [] };
        const clean = trimmed.replace(/[^\p{L}\p{N}/._-]+/gu, ' ').trim();
        const tokens = clean ? clean.split(/\s+/).filter(Boolean) : [];
        const stems = tokens.map(stemWord);
        return { raw: clean || trimmed, tokens, stems };
    }

    function stripHtml(text) {
        return String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function computeSearchFields(item) {
        const titleLow = String(item.title || '').toLowerCase();
        const subLow = String(item.sub || '').toLowerCase();
        const wordsLow = String(item.words || '').toLowerCase();
        const textLow = String(item.text || '').toLowerCase();
        return {
            titleLow,
            subLow,
            wordsLow,
            textLow,
            titleTok: tokenize(titleLow),
            wordsTok: tokenize(wordsLow),
            subTok: tokenize(subLow),
            textTok: tokenize(textLow),
        };
    }

    function prepareFindItem(item) {
        item._q = computeSearchFields(item);
        return item;
    }

    function scoreItem(item, query) {
        const q = typeof query === 'string' ? tokenize(query) : query;
        if (!q.raw) return 1;
        const { titleLow, subLow, wordsLow, textLow, titleTok, wordsTok, subTok, textTok } = item._q || computeSearchFields(item);

        let score = 0;
        if (titleLow === q.raw) score += 1000;
        else if (titleLow.startsWith(q.raw)) score += 500;
        else if (titleLow.includes(q.raw)) score += 300;
        else if (wordsLow.includes(q.raw)) score += 220;
        else if (subLow.includes(q.raw)) score += 120;
        else if (textLow.includes(q.raw)) score += 80;

        // Symbol / emoji-only queries (no letter/number tokens): match by substring.
        if (!q.tokens.length) {
            if (score === 0) return 0;
            if (item.boost) score += item.boost;
            return score;
        }

        for (let i = 0; i < q.tokens.length; i++) {
            const tok = q.tokens[i];
            const stem = q.stems[i];
            let best = 0;
            if (titleTok.tokens.some(t => t === tok)) best = Math.max(best, 140);
            else if (titleTok.tokens.some(t => t.startsWith(tok))) best = Math.max(best, 110);
            else if (titleLow.includes(tok)) best = Math.max(best, 90);
            else if (titleTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 85);

            if (wordsTok.tokens.some(t => t === tok)) best = Math.max(best, 95);
            else if (wordsTok.tokens.some(t => t.startsWith(tok))) best = Math.max(best, 75);
            else if (wordsLow.includes(tok)) best = Math.max(best, 70);
            else if (wordsTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 65);

            if (subTok.tokens.some(t => t.startsWith(tok)) || subLow.includes(tok)) best = Math.max(best, 55);
            else if (subTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 45);

            if (textTok.tokens.some(t => t === tok)) best = Math.max(best, 35);
            else if (textLow.includes(tok) || textTok.stems.some(t => t === stem || t.startsWith(stem))) best = Math.max(best, 25);

            if (best === 0) return 0; // every query term must match
            score += best;
        }
        if (item.boost) score += item.boost;
        return score;
    }

    function pinKeyOf(chat) {
        return `${chat.group ? 'group_' + chat.group : ''}${chat.avatar ? 'char_' + chat.avatar : ''}_${chat.file_name}`;
    }

    function parseTimeMs(val) {
        if (typeof val === 'number' && Number.isFinite(val)) return val > 0 ? val : 0;
        const s = String(val || '').trim();
        if (!s) return 0;
        const n = Number(s);
        if (Number.isFinite(n) && n > 1e9) return n;
        // SillyTavern timestamp format: "YYYY-MM-DD @HHh MMm SSs" or "YYYY-MM-DD@HHhMMmSSsNNNms"
        const stMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})\s*@\s*(\d{1,2})h\s*(\d{1,2})m\s*(\d{1,2})s(?:\s*(\d{1,3})ms)?$/i.exec(s);
        if (stMatch) {
            const t = new Date(
                Number(stMatch[1]), Number(stMatch[2]) - 1, Number(stMatch[3]),
                Number(stMatch[4]), Number(stMatch[5]), Number(stMatch[6]),
                stMatch[7] ? Number(stMatch[7]) : 0,
            ).getTime();
            if (Number.isFinite(t)) return t;
        }
        // SillyTavern human format: "June 19, 2023 2:20pm" / "June 19, 2023 2:20 pm"
        const ampm = /^([A-Za-z]+\s+\d{1,2},?\s+\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i.exec(s);
        if (ampm) {
            let hh = Number(ampm[2]);
            const ap = ampm[5].toLowerCase();
            if (ap === 'pm' && hh < 12) hh += 12;
            if (ap === 'am' && hh === 12) hh = 0;
            const d = Date.parse(`${ampm[1]} ${String(hh).padStart(2, '0')}:${ampm[3]}:${ampm[4] || '00'}`);
            if (Number.isFinite(d)) return d;
        }
        // SillyTavern's own Moment parser when running inside the app page.
        try {
            const m = window?.SillyTavern?.getContext?.()?.timestampToMoment?.(s);
            if (m && typeof m.isValid === 'function' && m.isValid()) {
                const v = m.valueOf();
                if (Number.isFinite(v)) return v;
            }
        } catch { /* fallback to Date.parse */ }
        const d = Date.parse(s);
        return Number.isFinite(d) ? d : 0;
    }

    function formatChatDate(val) {
        if (val == null || val === '') return '';
        const s = String(val).trim();
        if (!s) return '';
        const isEpoch = typeof val === 'number' || /^\d{10,13}$/.test(s);
        const isIso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s);
        const ms = (isEpoch || isIso) ? parseTimeMs(val) : 0;
        if (ms > 0) {
            const d = new Date(ms);
            const pad = n => String(n).padStart(2, '0');
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        }
        const stMatch = /^(\d{4}-\d{1,2}-\d{1,2})\s*@\s*(\d{1,2})h\s*(\d{1,2})m/i.exec(s);
        if (stMatch) return `${stMatch[1]} ${stMatch[2].padStart(2, '0')}:${stMatch[3].padStart(2, '0')}`;
        return s.slice(0, 24);
    }

    function sortChats(list, pinnedState = {}) {
        const pin = pinnedState && typeof pinnedState === 'object' ? pinnedState : {};
        const seen = new Set();
        const out = [];
        for (const item of Array.isArray(list) ? list : []) {
            if (!item || !item.file_name) continue;
            const key = pinKeyOf(item);
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
                ...item,
                chat_name: item.chat_name || String(item.file_name).replace(/\.jsonl$/i, ''),
                pinned: Boolean(item.pinned || (key in pin)),
                _ts: parseTimeMs(item.last_mes),
            });
        }
        out.sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            if (a._ts !== b._ts) return b._ts - a._ts;
            if ((a._ord ?? -1) !== (b._ord ?? -1)) return (b._ord ?? -1) - (a._ord ?? -1);
            return String(b.file_name).localeCompare(String(a.file_name));
        });
        return out;
    }

    function isControlChanged(el, defaults = CONTROL_DEFAULTS) {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return false;
        const id = el.id || '';
        const hasDef = id && Object.prototype.hasOwnProperty.call(defaults, id);
        if (tag === 'INPUT') {
            const type = String(el.type || 'text').toLowerCase();
            if (type === 'hidden' || type === 'button' || type === 'submit' || type === 'file' || type === 'reset') return false;
            if (type === 'checkbox' || type === 'radio') {
                const def = hasDef ? Boolean(defaults[id]) : Boolean(el.defaultChecked);
                return Boolean(el.checked) !== def;
            }
            if (type === 'number' || type === 'range') {
                const cur = Number(el.value);
                if (!Number.isFinite(cur)) return false;
                if (hasDef) return Math.abs(cur - Number(defaults[id])) > 1e-4;
                const attrVal = el.getAttribute ? el.getAttribute('value') : null;
                if (attrVal != null && attrVal !== '' && Number.isFinite(Number(attrVal))) {
                    return Math.abs(cur - Number(attrVal)) > 1e-4;
                }
                return false;
            }
            const cur = String(el.value || '').trim();
            const def = hasDef ? String(defaults[id] ?? '').trim() : String(el.defaultValue || '').trim();
            return cur !== def;
        }
        if (tag === 'TEXTAREA') {
            const cur = String(el.value || '').trim();
            const def = hasDef ? String(defaults[id] ?? '').trim() : String(el.defaultValue || '').trim();
            return cur !== def;
        }
        if (tag === 'SELECT') {
            const cur = String(el.value ?? '');
            if (hasDef) return cur !== String(defaults[id]);
            const opts = el.options ? [...el.options] : [];
            const defOpt = opts.find(o => o.defaultSelected) || opts.find(o => !o.disabled);
            return defOpt ? cur !== String(defOpt.value ?? '') : false;
        }
        return false;
    }

    // ---- Shadow styles ----
    const FIND_SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5100;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            font-size: var(--mainFontSize, 15px);
            line-height: 1.35;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input { font: inherit; color: inherit; }
        .backdrop {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.45);
            pointer-events: auto;
            display: flex;
            align-items: flex-start;
            justify-content: center;
            padding: min(10vh, 72px) 14px 14px;
        }
        .dialog {
            width: min(620px, 100%);
            max-height: min(76vh, 560px);
            display: flex;
            flex-direction: column;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 11px;
            background-color: var(--SmartThemeBlurTintColor, #1f232c);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            box-shadow: 0 14px 38px var(--SmartThemeShadowColor, rgba(0, 0, 0, 0.55));
            overflow: hidden;
            pointer-events: auto;
        }
        .head {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 10px 12px;
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
        }
        .head-icon { opacity: 0.75; font-size: 14px; flex: 0 0 auto; }
        .find-input {
            flex: 1 1 auto;
            min-width: 0;
            background: transparent;
            border: 0;
            outline: none;
            font-size: 15px;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .find-input::placeholder { color: var(--SmartThemeBodyColor, #e8ebf0); opacity: 0.5; }
        .find-close {
            width: 26px;
            height: 26px;
            border: 0;
            border-radius: 6px;
            background: none;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            opacity: 0.78;
        }
        .find-close:hover { opacity: 1; box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor, #444); }
        .cats {
            display: flex;
            align-items: center;
            gap: 4px;
            padding: 6px 10px;
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
            overflow-x: auto;
            flex: 0 0 auto;
        }
        .cat {
            padding: 3px 9px;
            border-radius: 999px;
            border: 1px solid transparent;
            background: none;
            font-size: 12px;
            cursor: pointer;
            white-space: nowrap;
            opacity: 0.78;
        }
        .cat:hover { opacity: 1; border-color: var(--SmartThemeBorderColor, #444); }
        .cat.active {
            opacity: 1;
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            color: var(--SmartThemeQuoteColor, #e18a24);
            font-weight: 600;
        }
        .list {
            flex: 1 1 auto;
            overflow-y: auto;
            padding: 6px;
            min-height: 80px;
        }
        .row {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            padding: 7px 9px;
            border: 1px solid transparent;
            border-radius: 7px;
            background: none;
            text-align: left;
            cursor: pointer;
        }
        .row:hover, .row.active {
            border-color: var(--SmartThemeBorderColor, #444);
            background: rgba(255, 255, 255, 0.06);
        }
        .row.active { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .row-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
        .row-title { font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .row-sub { font-size: 12px; opacity: 0.72; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .row-badge {
            flex: 0 0 auto;
            font-size: 11px;
            padding: 2px 7px;
            border-radius: 999px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            opacity: 0.85;
            white-space: nowrap;
        }
        .empty { padding: 20px 12px; text-align: center; opacity: 0.7; font-size: 13.5px; }
        .foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 12px;
            border-top: 1px solid var(--SmartThemeBorderColor, #444);
            font-size: 11.5px;
            opacity: 0.72;
        }
    `;

    const CHATS_SHADOW_CSS = `
        :host {
            display: block;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            font-size: var(--mainFontSize, 14px);
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        .box {
            border: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 8px;
            background-color: var(--SmartThemeBlurTintColor, rgba(20, 22, 28, 0.7));
            overflow: hidden;
        }
        .hdr-bar {
            display: flex;
            align-items: center;
            gap: 4px;
            padding-right: 5px;
        }
        .hdr {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex: 1 1 auto;
            min-width: 0;
            padding: 6px 9px;
            font-size: 12.5px;
            font-weight: 700;
            text-align: left;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .hdr:hover { background: rgba(255, 255, 255, 0.05); }
        .hdr-left { display: inline-flex; align-items: center; gap: 6px; }
        .hdr-chev { font-size: 11px; opacity: 0.75; }
        .hdr-new {
            flex: 0 0 auto;
            width: 24px;
            height: 24px;
            border-radius: 5px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            opacity: 0.8;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .hdr-new:hover { opacity: 1; background: rgba(255, 255, 255, 0.09); color: var(--SmartThemeQuoteColor, #e18a24); }
        .hdr-new:disabled { opacity: 0.35; cursor: default; }
        .body {
            border-top: 1px solid var(--SmartThemeBorderColor, #444);
            max-height: 280px;
            overflow-y: auto;
            padding: 5px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .chats-filter {
            width: 100%;
            padding: 4px 7px;
            font: inherit;
            font-size: 12px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 5px;
            background: rgba(0, 0, 0, 0.22);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            outline: none;
        }
        .chats-filter:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .chats-filter::placeholder { color: var(--SmartThemeBodyColor, #e8ebf0); opacity: 0.5; }
        .secs { display: flex; flex-direction: column; gap: 6px; }
        .sec-title {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.04em;
            text-transform: uppercase;
            color: var(--SmartThemeEmColor, #aab);
            opacity: 0.85;
            padding: 2px 5px;
        }
        .list { display: flex; flex-direction: column; gap: 2px; }
        .item-row {
            display: flex;
            align-items: center;
            gap: 2px;
            border-radius: 6px;
        }
        .item-row:hover { background: rgba(255, 255, 255, 0.04); }
        .item {
            display: flex;
            align-items: center;
            gap: 6px;
            flex: 1 1 auto;
            min-width: 0;
            padding: 4px 7px;
            border-radius: 6px;
            border: 1px solid transparent;
            text-align: left;
            font-size: 12.5px;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .item:hover { border-color: var(--SmartThemeBorderColor, #444); background: rgba(255, 255, 255, 0.06); }
        .item.active { border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #e18a24); font-weight: 600; }
        .item-pin { font-size: 10px; color: var(--SmartThemeQuoteColor, #e18a24); flex: 0 0 auto; }
        .item-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
        .item-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .item-meta { font-size: 11px; opacity: 0.68; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .item-acts {
            flex: 0 0 auto;
            display: inline-flex;
            align-items: center;
            gap: 1px;
            padding-right: 2px;
            opacity: 0.48;
            transition: opacity 0.12s;
        }
        .item-row:hover .item-acts, .item-row:focus-within .item-acts, .item-acts.pinned-vis { opacity: 1; }
        .item-act {
            width: 22px;
            height: 22px;
            border-radius: 5px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 10.5px;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        .item-act:hover { background: rgba(255, 255, 255, 0.12); }
        .item-act.on { color: var(--SmartThemeQuoteColor, #e18a24); }
        .rename-row {
            display: flex;
            align-items: center;
            gap: 4px;
            width: 100%;
            padding: 3px 4px;
        }
        .rename-inp {
            flex: 1 1 auto;
            min-width: 0;
            padding: 3px 6px;
            font: inherit;
            font-size: 12px;
            border: 1px solid var(--SmartThemeQuoteColor, #e18a24);
            border-radius: 5px;
            background: rgba(0, 0, 0, 0.3);
            color: var(--SmartThemeBodyColor, #e8ebf0);
            outline: none;
        }
        .rename-btn {
            width: 22px;
            height: 22px;
            border-radius: 5px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
        }
        .rename-btn.ok { color: #7ee787; border-color: #7ee787; }
        .rename-btn:hover { background: rgba(255, 255, 255, 0.12); }
        .empty { font-size: 12px; opacity: 0.68; padding: 4px 6px; }
    `;

    const MORE_SHADOW_CSS = `
        :host {
            display: block;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        button {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            width: 100%;
            padding: 7px 10px;
            border: 1px dashed var(--SmartThemeBorderColor, #555);
            border-radius: 7px;
            background: transparent;
            color: var(--SmartThemeBodyColor, #e8ebf0);
            font: 600 12.5px/1.3 var(--mainFontFamily, 'Noto Sans', sans-serif);
            cursor: pointer;
            opacity: 0.9;
        }
        button:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #e18a24); }
    `;

    // ---- State ----
    let on = false;
    let cfg = { strip: true, quickBar: true, picker: true, basic: false };

    // Find state
    let findHost = null;
    let findRoot = null;
    let findUi = null;
    let findOpen = false;
    let findCat = 'all';
    let findQuery = '';
    let findItems = [];
    let findMatches = [];
    let findActiveIdx = 0;
    let findReturnFocus = null;
    let findChatCache = { key: '', items: [] };
    let findRecentCache = [];
    let findFetchToken = 0;
    let flashEl = null;
    let flashTimer = 0;

    // Basic state
    const expandedDrawers = new Set();
    const moreHosts = new Map(); // drawerSel -> { host, btn }
    let basicTimer = 0;
    let drawerClickTimer = 0;

    // Chats state
    let chatsHost = null;
    let chatsRoot = null;
    let chatsUi = null;
    let chatsCollapsed = false;
    let chatsFetchToken = 0;
    let chatsCharKey = '';
    let chatsCharList = [];
    let chatsRecentList = [];
    let chatsLoadedOnce = false;
    let chatsDrawerObs = null;
    let chatsDrawerWasOpen = false;
    let chatsFilter = '';
    let chatsRenamingKey = '';

    // Subscriptions
    const docListeners = [];
    const winListeners = [];
    const stSubs = [];
    let stEventsAttached = false;
    let ctxTimer = 0;

    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const getMapPage = () => (Array.isArray(window.__stDesktopGuideMap?.page) ? window.__stDesktopGuideMap.page : []);

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function addFaLinks(root) {
        const fa = el('link');
        fa.rel = 'stylesheet';
        fa.href = '/css/fontawesome.min.css';
        const faSolid = el('link');
        faSolid.rel = 'stylesheet';
        faSolid.href = '/css/solid.min.css';
        root.append(fa, faSolid);
    }

    function readPinnedChats(ctx) {
        try {
            const raw = ctx?.accountStorage?.getItem?.('pinnedChats');
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch { return {}; }
    }

    // ---- 17.1 Find anything ----
    function buildFindHost() {
        if (findHost) return;
        findHost = document.createElement('div');
        findHost.setAttribute(HOST_ATTR, PART);
        findRoot = findHost.attachShadow({ mode: 'open' });
        addFaLinks(findRoot);
        const style = el('style');
        style.textContent = FIND_SHADOW_CSS;

        const backdrop = el('div', 'backdrop');
        backdrop.hidden = true;
        const dialog = el('div', 'dialog');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', 'Find anything');

        const head = el('div', 'head');
        const icon = el('i', 'head-icon fa-solid fa-magnifying-glass');
        icon.setAttribute('aria-hidden', 'true');
        const input = el('input', 'find-input');
        input.type = 'text';
        input.placeholder = 'Find settings, presets, characters, chats, lorebooks, commands…';
        input.setAttribute('aria-label', 'Find anything');
        input.setAttribute('data-guide', 'ui-plus-find-input');
        const closeBtn = el('button', 'find-close');
        closeBtn.type = 'button';
        closeBtn.title = 'Close (Esc)';
        closeBtn.setAttribute('aria-label', 'Close finder');
        closeBtn.setAttribute('data-guide', 'ui-plus-find-close');
        const closeIcon = el('i', 'fa-solid fa-xmark');
        closeIcon.setAttribute('aria-hidden', 'true');
        closeBtn.append(closeIcon);
        head.append(icon, input, closeBtn);

        const cats = el('div', 'cats');
        cats.setAttribute('role', 'tablist');
        const catBtns = {};
        for (const c of FIND_CATS) {
            const b = el('button', 'cat' + (c.id === 'all' ? ' active' : ''), c.label);
            b.type = 'button';
            b.dataset.cat = c.id;
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', c.id === 'all' ? 'true' : 'false');
            b.setAttribute('data-guide', 'ui-plus-find-filter');
            b.addEventListener('click', () => {
                findCat = c.id;
                updateCatButtons();
                renderFindList();
                try { input.focus(); } catch { /* none */ }
            });
            cats.append(b);
            catBtns[c.id] = b;
        }

        const list = el('div', 'list');
        list.setAttribute('role', 'listbox');

        const foot = el('div', 'foot');
        const footHint = el('span', '', '↑↓ move · Enter open · Esc close');
        const footCount = el('span', '');
        foot.append(footHint, footCount);

        dialog.append(head, cats, list, foot);
        backdrop.append(dialog);
        findRoot.append(style, backdrop);
        document.body.appendChild(findHost);

        backdrop.addEventListener('mousedown', e => {
            e.stopPropagation();
            if (e.target === backdrop) closeFind();
        });
        dialog.addEventListener('mousedown', e => e.stopPropagation());
        dialog.addEventListener('keydown', onFindKeyDown);
        closeBtn.addEventListener('click', closeFind);
        input.addEventListener('input', () => {
            findQuery = input.value;
            findActiveIdx = 0;
            renderFindList();
        });
        list.addEventListener('click', e => {
            const row = e.target?.closest?.('.row');
            if (!row) return;
            const idx = Number(row.dataset.idx);
            const item = findMatches[idx];
            if (item) activateFindItem(item);
        });

        findUi = { backdrop, dialog, input, closeBtn, catBtns, list, footCount };
    }

    function unmountFindHost() {
        closeFind();
        if (findHost) { try { findHost.remove(); } catch { /* gone */ } }
        findHost = null;
        findRoot = null;
        findUi = null;
        findItems = [];
        findMatches = [];
    }

    function updateCatButtons() {
        if (!findUi) return;
        for (const [id, btn] of Object.entries(findUi.catBtns)) {
            const active = id === findCat;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        }
    }

    function firstMatchEl(sels) {
        for (const sel of sels || []) {
            if (!sel) continue;
            const mId = /^#([\w-]+)$/.exec(sel);
            if (mId) {
                const found = document.getElementById(mId[1]);
                if (found) return found;
                continue;
            }
            try {
                const found = document.querySelector(sel);
                if (found) return found;
            } catch { /* bad selector */ }
        }
        return null;
    }

    function drawerOfEl(node) {
        if (!node || !node.closest) return null;
        const d = node.closest(DRAWER_SELECTOR);
        return d ? DRAWER_BY_ID.get(d.id) || null : null;
    }

    function gatherSyncItems() {
        const items = [];
        const ctx = getCtx();

        // 1. Settings across all drawers (from guide/map.json).
        const CM = window.__stDesktopCompletionMode;
        const mode = kit.parts.layout?.getCompletionMode?.() || cfg.completionMode || 'all';
        const settingEntries = [];
        const nonGroupTitles = new Set();
        for (const entry of getMapPage()) {
            if (!entry.sel || !entry.sel.length) continue;
            if (entry.id.startsWith('top-') || entry.id.startsWith('mes-') || entry.id.startsWith('send-') || entry.id.startsWith('opt-')) continue;
            if (CM && !CM.isMapEntryAllowed(entry, mode)) continue;
            const node = firstMatchEl(entry.sel);
            if (!node) continue;
            const drawer = drawerOfEl(node);
            if (!drawer) continue;
            if (!entry.id.startsWith('grp-')) nonGroupTitles.add(`${drawer.sel}|${String(entry.name || '').toLowerCase()}`);
            settingEntries.push({ entry, drawer });
        }
        for (const { entry, drawer } of settingEntries) {
            if (entry.id.startsWith('grp-') && nonGroupTitles.has(`${drawer.sel}|${String(entry.name || '').toLowerCase()}`)) continue;
            items.push({
                kind: 'setting',
                id: 'set:' + entry.id,
                title: entry.name,
                sub: entry.id.startsWith('grp-') ? `${drawer.label} · Section` : drawer.label,
                words: Array.isArray(entry.words) ? entry.words.join(' ') : String(entry.words || ''),
                text: entry.text || '',
                drawerSel: drawer.sel,
                sels: entry.sel,
                boost: entry.basic ? 15 : 0,
            });
        }

        // 2. Presets across all preset pickers.
        for (const sel of document.querySelectorAll('select[data-preset-manager-for]')) {
            const kind = sel.getAttribute('data-preset-manager-for') || '';
            if (CM && !CM.isPresetKindAllowed(kind, mode)) continue;
            const kindLabel = PRESET_KIND_LABELS[kind] || `${kind} preset`;
            for (const opt of sel.options) {
                if (opt.disabled || opt.value === 'gui') continue;
                const name = opt.textContent.trim();
                if (!name) continue;
                items.push({
                    kind: 'preset',
                    id: `preset:${kind}:${opt.value}`,
                    title: name,
                    sub: kindLabel,
                    words: `preset ${kind} ${kindLabel}`,
                    text: '',
                    presetKind: kind,
                    selectId: sel.id || '',
                    optValue: opt.value,
                    optName: name,
                });
            }
        }

        // 3. Characters & Groups.
        if (ctx && Array.isArray(ctx.characters)) {
            for (let i = 0; i < ctx.characters.length; i++) {
                const ch = ctx.characters[i];
                if (!ch || !ch.name) continue;
                items.push({
                    kind: 'character',
                    id: `char:${i}:${ch.avatar || ch.name}`,
                    title: String(ch.name),
                    sub: 'Character',
                    words: 'character card bot',
                    text: '',
                    charIndex: i,
                    avatar: ch.avatar || '',
                });
            }
        }
        if (ctx && Array.isArray(ctx.groups)) {
            for (const g of ctx.groups) {
                if (!g || !g.name) continue;
                items.push({
                    kind: 'character',
                    id: `group:${g.id}`,
                    title: String(g.name),
                    sub: 'Group chat',
                    words: 'group character',
                    text: '',
                    groupId: g.id,
                });
            }
        }

        // 4. Lorebooks.
        let wiNames = [];
        try {
            const n = ctx?.getWorldInfoNames?.();
            if (Array.isArray(n)) wiNames = n.map(String).filter(Boolean);
        } catch { /* none */ }
        const wiSel = document.querySelector('#world_info');
        const activeWi = new Set(wiSel ? [...wiSel.selectedOptions].map(o => o.textContent.trim()) : []);
        if (!wiNames.length && wiSel) {
            wiNames = [...wiSel.options].map(o => o.textContent.trim()).filter(t => t && !/^--.*--$/.test(t));
        }
        if (!wiNames.length) {
            const edSel = document.querySelector('#world_editor_select');
            if (edSel) wiNames = [...edSel.options].filter(o => o.value !== '').map(o => o.textContent.trim()).filter(Boolean);
        }
        for (const name of wiNames) {
            items.push({
                kind: 'lorebook',
                id: `wi:${name}`,
                title: name,
                sub: activeWi.has(name) ? 'Lorebook · Active' : 'Lorebook',
                words: 'lorebook world info book memory',
                text: '',
                loreName: name,
            });
        }

        // 5. Slash commands.
        const cmds = ctx?.SlashCommandParser?.commands;
        if (cmds && typeof cmds === 'object') {
            const seenCmd = new Set();
            for (const cmd of Object.values(cmds)) {
                if (!cmd || !cmd.name || seenCmd.has(cmd.name)) continue;
                if (CM && typeof CM.isSlashCommandAllowed === 'function' && !CM.isSlashCommandAllowed(cmd.name, mode)) continue;
                seenCmd.add(cmd.name);
                const aliases = Array.isArray(cmd.aliases) ? cmd.aliases.filter(Boolean) : [];
                const help = stripHtml(cmd.helpString || '').slice(0, 140);
                items.push({
                    kind: 'command',
                    id: `cmd:${cmd.name}`,
                    title: '/' + cmd.name,
                    sub: help || (aliases.length ? `Aliases: ${aliases.map(a => '/' + a).join(', ')}` : 'Slash command'),
                    words: `command slash ${cmd.name} ${aliases.join(' ')}`,
                    text: help,
                    cmdName: cmd.name,
                });
            }
        }

        // 6. SillyTavern+ tools (Intuitive UI & Radial Wheel customizers when active).
        if (kit.parts.intuitive?.isOn?.()) {
            items.push({
                kind: 'setting',
                id: 'stplus:intuitive-customizer',
                title: 'Configure Intuitive UI (edge reveal)',
                sub: 'SillyTavern+ · Edge-reveal sliding panels',
                words: 'intuitive ui edge reveal slide hover panel customizer left right top hud',
                text: 'Choose which panel slides in from the left, right and top screen edges, adjust delays and corner deadzones.',
                boost: 25,
                runAction: () => kit.parts.intuitive?.openCustomizer?.(),
            });
        }
        if (kit.parts.wheel?.isOn?.()) {
            items.push({
                kind: 'setting',
                id: 'stplus:wheel-customizer',
                title: 'Customize radial pie wheel',
                sub: 'SillyTavern+ · Hold right-click quick actions',
                words: 'radial pie wheel right click hold menu quick pick customize slices',
                text: 'Customize the 4, 6 or 8 quick-action wedges shown when holding the right mouse button.',
                boost: 25,
                runAction: () => kit.parts.wheel?.openCustomizer?.(),
            });
        }
        if (kit.parts.chatfind?.isOn?.()) {
            items.push({
                kind: 'setting',
                id: 'stplus:chat-find',
                title: 'Search & replace in chat (Ctrl+F)',
                sub: 'SillyTavern+ · Find words & replace AI slop with Undo',
                words: 'search find replace chat ctrl f ctrl h slop words regex undo',
                text: 'Open the Chat Search & Replace bar to find words fast and replace recurring slop words in one click.',
                boost: 26,
                runAction: () => kit.parts.chatfind?.open?.({ replace: true }),
            });
        }
        if (kit.parts.nodestudio?.isOn?.() && (!CM || CM.isActionAllowedInMode('stplus:node-studio', mode))) {
            items.push({
                kind: 'setting',
                id: 'stplus:node-studio',
                title: 'Advanced Prompt Studio (Node Graph)',
                sub: 'SillyTavern+ · Blender-style visual prompt & macro graph',
                words: 'advanced prompt studio node graph blender macro wires sockets frames visual editor',
                text: 'Open the full-window Blender-style visual Prompt Studio to inspect and wire prompts, macro variables, and frames.',
                boost: 28,
                runAction: () => kit.parts.nodestudio?.open?.(),
            });
        }
        if (kit.parts.promptmgr?.isOn?.() && (!CM || CM.isActionAllowedInMode('stplus:prompt-selector', mode))) {
            items.push({
                kind: 'setting',
                id: 'stplus:prompt-selector',
                title: 'Browse & search prompts (Prompt Manager Pro)',
                sub: 'SillyTavern+ · Search, attach, multi-select & migrate prompts',
                words: 'prompt manager selector search migrate multi select sections',
                text: 'Open the searchable Prompt Selector popup for the active Chat Completion preset.',
                boost: 24,
                runAction: () => {
                    kit.parts.layout?.openDrawer?.('#left-nav-panel');
                    setTimeout(() => kit.parts.promptmgr?.openSelector?.(), 150);
                },
            });
        }
        const setModeAction = nextMode => () => {
            if (kit.parts.layout?.setCompletionMode) kit.parts.layout.setCompletionMode(nextMode);
            else window.__stDesktopCompletion?.setMode?.(nextMode);
        };
        items.push(
            {
                kind: 'setting',
                id: 'stplus:mode-chat',
                title: 'Focus: Chat Completion only',
                sub: `SillyTavern+ · Hide Text Completion UI${mode === 'chat' ? ' (Active)' : ''}`,
                words: 'chat completion mode focus hide text completion openai claude gemini',
                text: 'Hide Text Completion settings, presets and templates so only Chat Completion controls are shown.',
                boost: 24,
                runAction: setModeAction('chat'),
            },
            {
                kind: 'setting',
                id: 'stplus:mode-text',
                title: 'Focus: Text Completion only',
                sub: `SillyTavern+ · Hide Chat Completion UI${mode === 'text' ? ' (Active)' : ''}`,
                words: 'text completion mode focus hide chat completion kobold llamacpp instruct context',
                text: 'Hide Chat Completion settings, presets and prompt manager so only Text Completion controls are shown.',
                boost: 24,
                runAction: setModeAction('text'),
            },
            {
                kind: 'setting',
                id: 'stplus:mode-all',
                title: 'Focus: Show all completion modes',
                sub: `SillyTavern+ · Show both Chat and Text Completion${mode === 'all' ? ' (Active)' : ''}`,
                words: 'all completion modes show both chat text reset focus',
                text: 'Show both Chat Completion and Text Completion controls in every drawer and picker.',
                boost: 20,
                runAction: setModeAction('all'),
            },
            {
                kind: 'setting',
                id: 'stplus:hub',
                title: 'SillyTavern+ Hub (quick controls)',
                sub: 'SillyTavern+ · Completion focus, customizers, tutorial & shortcuts',
                words: 'hub settings workspace controls preferences customizer center',
                text: 'Open the SillyTavern+ Hub to switch completion focus, toggle Basic/Zen mode, or jump to any customizer.',
                boost: 26,
                runAction: () => openHub('hub'),
            },
            {
                kind: 'setting',
                id: 'stplus:shortcuts',
                title: 'Keyboard shortcuts & gestures (Ctrl+/)',
                sub: 'SillyTavern+ · Reference for every shortcut and mouse gesture',
                words: 'keyboard shortcuts hotkeys gestures cheat sheet help keys ctrl',
                text: 'View all SillyTavern Desktop and SillyTavern+ keyboard shortcuts and mouse gestures in one place.',
                boost: 26,
                runAction: () => openHub('shortcuts'),
            }
        );

        return items.map(prepareFindItem);
    }

    async function fetchOpenCharChats(ctx) {
        if (!ctx) return [];
        if (ctx.groupId && Array.isArray(ctx.groups)) {
            const g = ctx.groups.find(x => String(x.id) === String(ctx.groupId));
            const pinned = readPinnedChats(ctx);
            const raw = (g && Array.isArray(g.chats) ? g.chats : []).map((file, idx) => ({
                file_name: file.endsWith('.jsonl') ? file : file + '.jsonl',
                chat_name: file.replace(/\.jsonl$/i, ''),
                group: g.id,
                char_name: g.name,
                _ord: idx,
            }));
            return sortChats(raw, pinned);
        }
        const ch = ctx.characterId != null && Array.isArray(ctx.characters) ? ctx.characters[ctx.characterId] : null;
        if (!ch || !ch.avatar) return [];
        const headers = typeof ctx.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : { 'Content-Type': 'application/json' };
        const res = await fetch('/api/characters/chats', {
            method: 'POST',
            headers,
            body: JSON.stringify({ avatar_url: ch.avatar }),
        });
        if (!res.ok) return [];
        const data = await res.json();
        if (!data || data.error) return [];
        const pinned = readPinnedChats(ctx);
        const list = (Array.isArray(data) ? data : Object.values(data)).map(c => ({
            ...c,
            avatar: ch.avatar,
            char_name: ch.name,
        }));
        return sortChats(list, pinned);
    }

    function openCharCacheKey(ctx) {
        if (!ctx) return '';
        if (ctx.groupId) return 'group:' + ctx.groupId;
        const ch = ctx.characterId != null && Array.isArray(ctx.characters) ? ctx.characters[ctx.characterId] : null;
        return ch?.avatar ? 'char:' + ch.avatar : '';
    }

    function chatItemsFromList(list, ctx) {
        const curChat = String(ctx?.getCurrentChatId?.() || ctx?.chatId || '');
        return list.map(c => prepareFindItem({
            kind: 'chat',
            id: `chat:${c.group || c.avatar || ''}:${c.chat_name}`,
            title: c.chat_name,
            sub: (c.pinned ? 'Pinned · ' : '') + (c.chat_name === curChat ? 'Current chat' : (c.char_name ? `Chat with ${c.char_name}` : 'Chat')) + (c.chat_items ? ` · ${c.chat_items} ${Number(c.chat_items) === 1 ? 'msg' : 'msgs'}` : ''),
            words: 'chat conversation history ' + (c.char_name || ''),
            text: '',
            chatName: c.chat_name,
            avatar: c.avatar || '',
            groupId: c.group || '',
            boost: c.pinned ? 12 : 0,
        }));
    }

    function mergeChatFindItems(charItems, recentItems) {
        const seen = new Set();
        const out = [];
        for (const it of [...(charItems || []), ...(recentItems || [])]) {
            if (!it || seen.has(it.id)) continue;
            seen.add(it.id);
            out.push(it);
        }
        return out;
    }

    function openFind() {
        if (!on) return false;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return false;
        buildFindHost();
        if (!findUi) return false;
        if (!findOpen) findReturnFocus = document.activeElement;
        findOpen = true;
        findQuery = '';
        findCat = 'all';
        findActiveIdx = 0;
        findUi.input.value = '';
        updateCatButtons();
        findItems = gatherSyncItems();
        const ctx = getCtx();
        const key = openCharCacheKey(ctx);
        const cachedChar = (key && findChatCache.key === key) ? findChatCache.items : [];
        const cachedMerged = mergeChatFindItems(cachedChar, findRecentCache);
        if (cachedMerged.length) findItems.push(...cachedMerged);
        if (ctx) {
            const tok = ++findFetchToken;
            Promise.all([
                key ? fetchOpenCharChats(ctx).catch(() => []) : Promise.resolve([]),
                fetchRecentChats(ctx).catch(() => []),
            ]).then(([charList, recentList]) => {
                if (!on || tok !== findFetchToken) return;
                const mappedChar = chatItemsFromList(charList, ctx);
                const mappedRecent = chatItemsFromList(recentList, ctx);
                if (key) findChatCache = { key, items: mappedChar };
                findRecentCache = mappedRecent;
                if (!findOpen) return;
                const merged = mergeChatFindItems(mappedChar, mappedRecent);
                findItems = findItems.filter(x => x.kind !== 'chat').concat(merged);
                renderFindList();
            }).catch(() => {});
        }
        findUi.backdrop.hidden = false;
        renderFindList();
        try { findUi.input.focus(); } catch { /* none */ }
        requestAnimationFrame(() => { if (findOpen && findUi) { try { findUi.input.focus(); } catch { /* none */ } } });
        return true;
    }

    function toggleFind() {
        if (!on) return false;
        if (findOpen) { closeFind(); return true; }
        return openFind();
    }

    function closeFind() {
        if (!findOpen) return;
        findOpen = false;
        if (findUi) findUi.backdrop.hidden = true;
        const ret = findReturnFocus;
        findReturnFocus = null;
        if (ret && ret.isConnected && typeof ret.focus === 'function') {
            try { ret.focus({ preventScroll: true }); } catch { /* none */ }
        }
    }

    function renderFindList() {
        if (!findUi) return;
        const q = tokenize(findQuery);
        const pool = findCat === 'all' ? findItems : findItems.filter(x => x.kind === findCat);
        let scored;
        if (!q.raw) {
            // Empty query: show useful quick jumps (basic settings, chats, presets, characters).
            const picked = [];
            if (findCat === 'all') {
                const take = (k, max) => {
                    let n = 0;
                    for (const it of pool) {
                        if (it.kind !== k) continue;
                        if (k === 'setting' && !it.boost) continue;
                        picked.push(it);
                        if (++n >= max) break;
                    }
                };
                take('chat', 6);
                take('setting', 14);
                take('preset', 8);
                take('character', 8);
                take('lorebook', 6);
                take('command', 6);
            } else {
                picked.push(...pool.slice(0, 50));
            }
            scored = picked;
        } else {
            const hits = [];
            for (const item of pool) {
                const s = scoreItem(item, q);
                if (s > 0) hits.push({ item, s });
            }
            hits.sort((a, b) => b.s - a.s || String(a.item.title).localeCompare(String(b.item.title)));
            scored = hits.slice(0, 60).map(h => h.item);
        }
        findMatches = scored;
        if (findActiveIdx >= findMatches.length) findActiveIdx = Math.max(0, findMatches.length - 1);

        findUi.list.replaceChildren();
        if (!findMatches.length) {
            findUi.list.append(el('div', 'empty', findQuery.trim() ? 'No matches found.' : 'Nothing here yet.'));
        } else {
            const frag = document.createDocumentFragment();
            findMatches.forEach((item, idx) => {
                const row = el('button', 'row' + (idx === findActiveIdx ? ' active' : ''));
                row.type = 'button';
                row.title = item.title;
                row.dataset.idx = String(idx);
                row.dataset.kind = item.kind;
                row.dataset.id = item.id;
                row.setAttribute('data-guide', 'ui-plus-find-item');
                row.setAttribute('role', 'option');
                row.setAttribute('aria-selected', idx === findActiveIdx ? 'true' : 'false');
                const main = el('div', 'row-main');
                main.append(el('div', 'row-title', item.title));
                if (item.sub) main.append(el('div', 'row-sub', item.sub));
                const badge = el('span', 'row-badge', CAT_BADGE[item.kind] || item.kind);
                row.append(main, badge);
                frag.append(row);
            });
            findUi.list.append(frag);
        }
        findUi.footCount.textContent = `${findMatches.length} shown`;
    }

    function moveFindActive(delta) {
        if (!findMatches.length || !findUi) return;
        findActiveIdx = (findActiveIdx + delta + findMatches.length) % findMatches.length;
        const rows = findUi.list.querySelectorAll('.row');
        rows.forEach((r, i) => {
            const active = i === findActiveIdx;
            r.classList.toggle('active', active);
            r.setAttribute('aria-selected', active ? 'true' : 'false');
            if (active) {
                try { r.scrollIntoView({ block: 'nearest' }); } catch { /* none */ }
            }
        });
    }

    function onFindKeyDown(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); return; }
        if (e.key === 'Tab' && findUi?.dialog) {
            const focusables = [...findUi.dialog.querySelectorAll('input, button:not([disabled])')].filter(n => !n.hidden && n.offsetParent !== null);
            if (focusables.length) {
                const cur = findRoot?.activeElement;
                const idx = focusables.indexOf(cur);
                e.preventDefault();
                const next = e.shiftKey
                    ? focusables[(idx <= 0 ? focusables.length : idx) - 1]
                    : focusables[(idx < 0 || idx >= focusables.length - 1) ? 0 : idx + 1];
                try { next.focus(); } catch { /* none */ }
            }
            return;
        }
        if (e.key === 'ArrowDown') { e.preventDefault(); moveFindActive(1); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); moveFindActive(-1); return; }
        if (e.key === 'Enter' && e.target === findUi?.input) {
            e.preventDefault();
            const item = findMatches[findActiveIdx];
            if (item) activateFindItem(item);
        }
    }

    function clearFlash() {
        if (flashTimer) { clearTimeout(flashTimer); flashTimer = 0; }
        if (flashEl) {
            try { flashEl.classList.remove(FLASH_CLASS); } catch { /* gone */ }
            flashEl = null;
        }
    }

    function flashTarget(target) {
        clearFlash();
        if (!target || !target.isConnected) return;
        let show = target;
        const r = show.getBoundingClientRect ? show.getBoundingClientRect() : null;
        if (!r || r.width < 2 || r.height < 2) {
            show = target.closest?.('label, .range-block, .flex-container') || target.parentElement || target;
        }
        flashEl = show;
        show.classList.remove(FLASH_CLASS);
        void show.offsetWidth; // restart animation if same control jumped to twice
        show.classList.add(FLASH_CLASS);
        flashTimer = setTimeout(clearFlash, 2250);
    }

    async function ensureDrawerOpen(drawerSel) {
        const drawer = document.querySelector(drawerSel);
        if (!drawer) return null;
        if (drawer.classList.contains('openDrawer')) return drawer;
        const handled = kit.parts.layout?.openDrawer?.(drawerSel);
        if (!handled) {
            const toggle = drawer.closest('.drawer')?.querySelector('.drawer-toggle');
            const icon = toggle?.querySelector?.('.drawer-icon') || toggle;
            if (icon) icon.click();
        }
        for (let i = 0; i < 20 && !drawer.classList.contains('openDrawer'); i++) {
            await new Promise(r => setTimeout(r, 30));
        }
        return drawer;
    }

    async function jumpToSetting(item) {
        const drawer = await ensureDrawerOpen(item.drawerSel);
        if (!drawer) return;
        const target = firstMatchEl(item.sels);
        if (!target) return;
        // If the target lives inside the Character Editor (#rm_ch_create_block)
        // while the character list view is shown, open the selected character editor.
        const editBlock = target.closest?.('#rm_ch_create_block');
        if (editBlock && getComputedStyle(editBlock).display === 'none') {
            const selBtn = document.querySelector('#rm_button_selected_ch');
            if (selBtn && getComputedStyle(selBtn).display !== 'none') {
                try { selBtn.click(); } catch { /* none */ }
                await new Promise(r => setTimeout(r, 80));
            }
        }
        // If Basic mode hid this setting or an ancestor, expand this drawer first.
        if (cfg.basic && (target.classList.contains(BASIC_HIDE_CLASS) || target.closest('.' + BASIC_HIDE_CLASS))) {
            expandedDrawers.add(item.drawerSel);
            applyBasicToDrawer(DRAWERS.find(d => d.sel === item.drawerSel));
        }
        // Expand any collapsed .inline-drawer ancestors (outermost first).
        const collapsed = [];
        let cur = target.parentElement;
        while (cur && cur !== drawer) {
            if (cur.classList && cur.classList.contains('inline-drawer')) {
                const content = cur.querySelector(':scope > .inline-drawer-content');
                const toggle = cur.querySelector(':scope > .inline-drawer-toggle, :scope > .inline-drawer-header');
                if (content && toggle && getComputedStyle(content).display === 'none') collapsed.push(toggle);
            }
            cur = cur.parentElement;
        }
        for (let i = collapsed.length - 1; i >= 0; i--) {
            try { collapsed[i].click(); } catch { /* none */ }
        }
        if (collapsed.length) await new Promise(r => setTimeout(r, 60));
        let scrollEl = target;
        const r = scrollEl.getBoundingClientRect ? scrollEl.getBoundingClientRect() : null;
        if (!r || r.width < 2 || r.height < 2) {
            scrollEl = target.closest?.('label, .range-block, .flex-container') || target;
        }
        try { scrollEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }); }
        catch { try { scrollEl.scrollIntoView(true); } catch { /* none */ } }
        flashTarget(scrollEl);
    }

    function selectDomOption(select, value) {
        if (!select) return;
        select.value = value;
        const jq = window.jQuery || window.$;
        let triggered = false;
        if (typeof jq === 'function') {
            try { jq(select).val(value).trigger('change'); triggered = true; } catch { triggered = false; }
        }
        if (!triggered) {
            try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        }
    }

    async function activateFindItem(item) {
        closeFind();
        if (typeof item.runAction === 'function') {
            item.runAction();
            return;
        }
        const ctx = getCtx();
        if (item.kind === 'setting') {
            await jumpToSetting(item);
            return;
        }
        if (item.kind === 'preset') {
            const escKind = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(item.presetKind) : item.presetKind;
            const sel = item.selectId ? document.getElementById(item.selectId)
                : document.querySelector(`select[data-preset-manager-for="${escKind}"]`);
            if (sel) {
                if (kit.parts.presets?.isOn?.() && typeof kit.parts.presets.selectPresetByName === 'function') {
                    await kit.parts.presets.selectPresetByName(sel, item.optName);
                } else {
                    selectDomOption(sel, item.optValue);
                }
            }
            return;
        }
        if (item.kind === 'character') {
            if (item.groupId) {
                import('/scripts/group-chats.js').then(m => m.openGroupById?.(item.groupId)).catch(() => {});
            } else if (ctx && typeof ctx.selectCharacterById === 'function') {
                ctx.selectCharacterById(String(item.charIndex));
            }
            return;
        }
        if (item.kind === 'chat') {
            await openChatEntry({ group: item.groupId, avatar: item.avatar, chat_name: item.chatName });
            return;
        }
        if (item.kind === 'lorebook') {
            await ensureDrawerOpen('#WorldInfo');
            const ed = document.querySelector('#world_editor_select');
            if (ed) {
                const opt = [...ed.options].find(o => o.textContent.trim() === item.loreName);
                if (opt) selectDomOption(ed, opt.value);
            }
            return;
        }
        if (item.kind === 'command') {
            const box = document.querySelector('#send_textarea');
            if (box) {
                const snippet = `/${item.cmdName} `;
                box.focus();
                let start = box.value.length;
                let end = start;
                let text = snippet;
                if (box.value) {
                    start = typeof box.selectionStart === 'number' ? box.selectionStart : box.value.length;
                    end = typeof box.selectionEnd === 'number' ? box.selectionEnd : start;
                    const prefix = start > 0 && !/\s$/.test(box.value.slice(0, start)) ? '\n' : '';
                    text = prefix + snippet;
                }
                try { box.setSelectionRange(start, end); } catch { /* none */ }
                let inserted = false;
                try { inserted = document.execCommand('insertText', false, text); } catch { inserted = false; }
                if (!inserted) {
                    box.value = box.value.slice(0, start) + text + box.value.slice(end);
                    const caret = start + text.length;
                    try { box.setSelectionRange(caret, caret); } catch { /* none */ }
                    try { box.dispatchEvent(new Event('input', { bubbles: true })); } catch { /* none */ }
                }
            }
        }
    }

    // ---- 17.2 Basic / Everything ----
    function isExtensionNode(node, entry, stopAt) {
        if (entry) {
            if (EXT_PREFIXES.some(p => entry.id.startsWith(p))) return true;
            if (String(entry.text || '').startsWith('Third-party extension:')) return true;
        }
        if (!node || node.nodeType !== 1) return false;
        let cur = node;
        while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
            const id = cur.id || '';
            if (id === 'rm_extensions_block' || id === 'extensions_settings' || id === 'extensions_settings2' || id === 'extensions_settings_top') return true;
            if (cur === stopAt) break;
            if (cur.hasAttribute?.('data-extension') || cur.hasAttribute?.('data-extension-name')) return true;
            const cls = typeof cur.className === 'string' ? cur.className : '';
            if (/\bextension[_-]settings\b/.test(cls)) return true;
            if (!LAYOUT_CONTAINERS.has(id) && (/\bnemo-|preset-?card/i.test(cls) || /nemo|preset-?card/i.test(id))) return true;
            cur = cur.parentElement;
        }
        return false;
    }

    function unitControls(unit) {
        if (!unit || !unit.querySelectorAll) return [];
        const list = [...unit.querySelectorAll('input, select, textarea')];
        if (unit.tagName === 'INPUT' || unit.tagName === 'SELECT' || unit.tagName === 'TEXTAREA') list.unshift(unit);
        return list;
    }

    function isUnitChanged(unit) {
        return unitControls(unit).some(c => isControlChanged(c, CONTROL_DEFAULTS));
    }

    function hasAnyInSet(container, set) {
        for (const el of set) {
            if (el === container || container.contains(el)) return true;
        }
        return false;
    }

    function rowUnitFor(target, drawer, protectedEls) {
        if (!target || target === drawer) return null;
        if (hasAnyInSet(target, protectedEls)) return null;
        const candidates = [];
        const label = target.closest?.('label.checkbox_label');
        if (label && drawer.contains(label)) candidates.push(label);
        const rb = target.closest?.('.range-block');
        if (rb && drawer.contains(rb)) candidates.push(rb);
        // Small single-setting flex wrapper (e.g., Avatar Style, Chat Width, Blur Strength).
        let p = target.parentElement;
        for (let d = 0; p && p !== drawer && d < 2; d++, p = p.parentElement) {
            if (LAYOUT_CONTAINERS.has(p.id)) break;
            if (p.classList?.contains('inline-drawer') || p.classList?.contains('inline-drawer-content')) break;
            if (p.classList?.contains('drawer-content') || p.classList?.contains('scrollableInner')) break;
            const ctrls = unitControls(p);
            // Allow 1 control, or 2 paired range+number inputs (data-for).
            const paired = ctrls.length === 2 && ctrls.some(c => c.type === 'range') && ctrls.some(c => c.type === 'number');
            if (ctrls.length === 1 || paired) candidates.push(p);
        }
        // Pick the outermost safe candidate that doesn't touch protected elements.
        let chosen = target;
        for (const c of candidates) {
            if (LAYOUT_CONTAINERS.has(c.id)) continue;
            if (hasAnyInSet(c, protectedEls)) continue;
            if (isExtensionNode(c, null, drawer)) continue;
            chosen = c;
        }
        return chosen;
    }

    function removeMoreFooter(drawerSel) {
        const rec = moreHosts.get(drawerSel);
        if (!rec) return;
        moreHosts.delete(drawerSel);
        try { rec.host.remove(); } catch { /* gone */ }
    }

    function ensureMoreFooter(drawer, drawerSel, hiddenCount, expanded) {
        let rec = moreHosts.get(drawerSel);
        const container = drawer.querySelector(':scope > .scrollableInner') || drawer;
        if (!rec || !rec.host.isConnected) {
            const host = document.createElement('div');
            host.setAttribute(HOST_ATTR, 'basic-more');
            host.dataset.drawer = drawerSel;
            const root = host.attachShadow({ mode: 'open' });
            const style = el('style');
            style.textContent = MORE_SHADOW_CSS;
            const btn = el('button');
            btn.type = 'button';
            btn.setAttribute('data-guide', 'ui-plus-basic-more');
            btn.addEventListener('click', e => {
                e.stopPropagation();
                if (expandedDrawers.has(drawerSel)) expandedDrawers.delete(drawerSel);
                else expandedDrawers.add(drawerSel);
                applyBasicToDrawer(DRAWERS.find(d => d.sel === drawerSel));
            });
            root.append(style, btn);
            container.appendChild(host);
            rec = { host, btn };
            moreHosts.set(drawerSel, rec);
        }
        rec.btn.textContent = expanded
            ? 'Show basic settings only'
            : `${hiddenCount} more ${hiddenCount === 1 ? 'setting' : 'settings'}`;
        rec.btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    }

    function clearBasicInDrawer(drawerSel) {
        const drawer = document.querySelector(drawerSel);
        if (drawer) {
            for (const n of drawer.querySelectorAll('.' + BASIC_HIDE_CLASS)) n.classList.remove(BASIC_HIDE_CLASS);
        }
        removeMoreFooter(drawerSel);
    }

    function applyBasicToDrawer(d) {
        if (!d || !d.basicApply) return;
        const drawer = document.querySelector(d.sel);
        if (!drawer) return;

        const syncHideClasses = nextHide => {
            for (const el of drawer.querySelectorAll('.' + BASIC_HIDE_CLASS)) {
                if (!nextHide.has(el)) el.classList.remove(BASIC_HIDE_CLASS);
            }
            for (const el of nextHide) {
                if (!el.classList.contains(BASIC_HIDE_CLASS)) el.classList.add(BASIC_HIDE_CLASS);
            }
        };

        if (!on || !cfg.basic) {
            syncHideClasses(new Set());
            removeMoreFooter(d.sel);
            return;
        }

        const mapPage = getMapPage();
        const protectedEls = new Set();
        const advEntries = [];

        // Gather protected elements (basic: true, core nav/keep-always, extensions).
        for (const entry of mapPage) {
            if (!entry.sel || !entry.sel.length) continue;
            const node = firstMatchEl(entry.sel);
            if (!node || !drawer.contains(node)) continue;
            if (entry.basic || KEEP_ALWAYS_IDS.has(entry.id) || isExtensionNode(node, entry, drawer)) {
                protectedEls.add(node);
            } else {
                advEntries.push({ entry, node });
            }
        }
        // Protect character spoiler-free wrapper and any extension DOM nodes inside
        // the drawer that may not be in the map.
        for (const extNode of drawer.querySelectorAll('#spoiler_free_desc, #extensions_settings, #extensions_settings2, #extensions_settings_top, .extension_settings, .extension-settings, [data-extension], [data-extension-name], [class*="nemo-"], [id*="nemo"], [class*="preset-card"], [id*="preset-card"], [data-stdesk-part]')) {
            if (!LAYOUT_CONTAINERS.has(extNode.id)) protectedEls.add(extNode);
        }
        // Treat radio button groups atomically: if any radio in a group is protected
        // or changed from its default, keep every radio in that name group visible.
        const radiosByName = new Map();
        for (const radio of drawer.querySelectorAll('input[type="radio"][name]')) {
            const nm = radio.getAttribute('name');
            if (!nm) continue;
            if (!radiosByName.has(nm)) radiosByName.set(nm, []);
            radiosByName.get(nm).push(radio);
        }
        for (const group of radiosByName.values()) {
            if (group.some(r => protectedEls.has(r) || isControlChanged(r, CONTROL_DEFAULTS))) {
                for (const r of group) protectedEls.add(r);
            }
        }

        // Determine which non-basic units are unchanged from default and safe to hide.
        // Never hide an .inline-drawer-toggle / .inline-drawer-header or grp-* entry
        // standalone — whole inline-drawers only collapse when all their contents hide.
        const hideUnits = new Set();
        const unitSettingCount = new Map();
        for (const { entry, node } of advEntries) {
            if (protectedEls.has(node)) continue;
            if (entry.id.startsWith('grp-')) continue;
            if (node.matches?.('.inline-drawer-toggle, .inline-drawer-header') || node.closest?.('.inline-drawer-toggle, .inline-drawer-header')) continue;
            const unit = rowUnitFor(node, drawer, protectedEls);
            if (!unit || isUnitChanged(unit)) continue;
            if (unit.matches?.('.inline-drawer-toggle, .inline-drawer-header')) continue;
            hideUnits.add(unit);
            unitSettingCount.set(unit, (unitSettingCount.get(unit) || 0) + 1);
        }

        const isCoveredByHideUnits = el => {
            if (hideUnits.has(el)) return true;
            for (const u of hideUnits) if (u.contains(el)) return true;
            return false;
        };

        // Collapse whole .inline-drawer blocks only when they have no protected/extension/
        // changed controls AND every non-hidden control inside is covered by hideUnits.
        for (const idr of drawer.querySelectorAll('.inline-drawer')) {
            if (hasAnyInSet(idr, protectedEls) || isExtensionNode(idr, null, drawer)) continue;
            if (isUnitChanged(idr)) continue;
            const ctrls = [...idr.querySelectorAll('input, select, textarea, button, .menu_button')].filter(c =>
                !c.closest('.inline-drawer-toggle, .inline-drawer-header')
                && !c.closest('[data-stdesk-part]')
                && c.type !== 'hidden'
                && !c.hidden
                && c.style?.display !== 'none',
            );
            if (ctrls.length > 0 && !ctrls.every(isCoveredByHideUnits)) continue;
            let insideCount = 0;
            for (const u of [...hideUnits]) {
                if (idr.contains(u)) insideCount += unitSettingCount.get(u) || 1;
            }
            if (insideCount > 0) {
                for (const u of [...hideUnits]) {
                    if (idr.contains(u)) { hideUnits.delete(u); unitSettingCount.delete(u); }
                }
                hideUnits.add(idr);
                unitSettingCount.set(idr, insideCount);
            }
        }

        // Drop nested hide units whose ancestor is already in hideUnits.
        let hiddenSettings = 0;
        const finalUnits = [];
        for (const u of hideUnits) {
            let nested = false;
            for (const other of hideUnits) {
                if (other !== u && other.contains(u)) { nested = true; break; }
            }
            if (!nested) {
                finalUnits.push(u);
                hiddenSettings += unitSettingCount.get(u) || 1;
            }
        }

        if (hiddenSettings === 0) {
            syncHideClasses(new Set());
            removeMoreFooter(d.sel);
            return;
        }
        const expanded = expandedDrawers.has(d.sel);
        syncHideClasses(expanded ? new Set() : new Set(finalUnits));
        ensureMoreFooter(drawer, d.sel, hiddenSettings, expanded);
    }

    function applyBasicAll() {
        document.body.classList.toggle(BASIC_BODY_CLASS, Boolean(on && cfg.basic));
        for (const d of DRAWERS) {
            if (!d.basicApply) continue;
            if (on && cfg.basic) applyBasicToDrawer(d);
            else clearBasicInDrawer(d.sel);
        }
    }

    function scheduleBasicRefresh(targetDrawer) {
        if (!on || !cfg.basic) return;
        if (basicTimer) clearTimeout(basicTimer);
        basicTimer = setTimeout(() => {
            basicTimer = 0;
            if (!on || !cfg.basic) return;
            if (targetDrawer) applyBasicToDrawer(targetDrawer);
            else applyBasicAll();
        }, 120);
    }

    // ---- 17.3 Chats at hand (in Characters panel) ----
    async function openChatEntry(entry) {
        const ctx = getCtx();
        if (!ctx || !entry || !entry.chat_name) return;
        if (entry.group) {
            const sameGroup = String(ctx.groupId || '') === String(entry.group);
            if (!sameGroup) {
                try {
                    const mod = await import('/scripts/group-chats.js');
                    await mod.openGroupById?.(entry.group);
                } catch { return; }
            }
            const fresh = getCtx();
            if (!fresh || String(fresh.groupId || '') !== String(entry.group)) return;
            const after = String(fresh.getCurrentChatId?.() || fresh.chatId || '');
            if (after !== entry.chat_name) {
                await fresh.openGroupChat?.(entry.group, entry.chat_name);
            }
            return;
        }
        const curChar = ctx.characterId != null && Array.isArray(ctx.characters) ? ctx.characters[ctx.characterId] : null;
        if (entry.avatar && (ctx.groupId || !curChar || curChar.avatar !== entry.avatar)) {
            const idx = Array.isArray(ctx.characters) ? ctx.characters.findIndex(c => c && c.avatar === entry.avatar) : -1;
            if (idx < 0) return;
            await ctx.selectCharacterById?.(String(idx));
            const fresh = getCtx();
            const freshChar = fresh && fresh.characterId != null && Array.isArray(fresh.characters) ? fresh.characters[fresh.characterId] : null;
            if (!fresh || fresh.groupId || !freshChar || freshChar.avatar !== entry.avatar) return;
            const after = String(fresh.getCurrentChatId?.() || fresh.chatId || '');
            if (after !== entry.chat_name) {
                await fresh.openCharacterChat?.(entry.chat_name);
            }
            return;
        }
        const currentChat = String(ctx.getCurrentChatId?.() || ctx.chatId || '');
        if (currentChat !== entry.chat_name) {
            await ctx.openCharacterChat?.(entry.chat_name);
        }
    }

    function writePinnedChats(ctx, state) {
        try {
            ctx?.accountStorage?.setItem?.('pinnedChats', JSON.stringify(state || {}));
            return true;
        } catch { return false; }
    }

    function togglePinChat(entry) {
        const ctx = getCtx();
        if (!ctx || !entry || !entry.file_name) return;
        const pinState = { ...readPinnedChats(ctx) };
        const key = pinKeyOf(entry);
        if (key in pinState) {
            delete pinState[key];
        } else {
            const rec = { file_name: entry.file_name };
            if (entry.group) rec.group = entry.group;
            if (entry.avatar) rec.avatar = entry.avatar;
            pinState[key] = rec;
        }
        writePinnedChats(ctx, pinState);
        chatsCharList = sortChats(chatsCharList.map(c => ({ ...c, pinned: false })), pinState);
        chatsRecentList = sortChats(chatsRecentList.map(c => ({ ...c, pinned: false })), pinState);
        findChatCache = { key: '', items: [] };
        findRecentCache = [];
        renderChats();
    }

    async function renameChatEntry(entry, rawNextName) {
        const ctx = getCtx();
        if (!ctx || !entry || !entry.chat_name) return false;
        const clean = String(rawNextName || '').trim().replace(/\.jsonl$/i, '').trim();
        if (!clean || clean === entry.chat_name) return false;
        let characterId;
        let groupId;
        if (entry.group) {
            groupId = entry.group;
        } else if (entry.avatar && Array.isArray(ctx.characters)) {
            const idx = ctx.characters.findIndex(c => c && c.avatar === entry.avatar);
            if (idx < 0) return false;
            characterId = idx;
        } else if (ctx.characterId != null) {
            characterId = ctx.characterId;
        } else {
            return false;
        }
        try {
            const mod = await import('/script.js');
            if (typeof mod?.renameGroupOrCharacterChat !== 'function') return false;
            await mod.renameGroupOrCharacterChat({
                characterId,
                groupId,
                oldFileName: entry.chat_name,
                newFileName: clean,
                loader: false,
            });
            // Migrate pinned entry if this chat was pinned.
            const oldKey = pinKeyOf(entry);
            const pinState = { ...readPinnedChats(ctx) };
            if (oldKey in pinState) {
                const oldRec = pinState[oldKey];
                delete pinState[oldKey];
                const nextFile = `${clean}.jsonl`;
                const nextRec = { ...oldRec, file_name: nextFile };
                pinState[pinKeyOf(nextRec)] = nextRec;
                writePinnedChats(ctx, pinState);
            }
            findChatCache = { key: '', items: [] };
            findRecentCache = [];
            await refreshChats();
            return true;
        } catch {
            return false;
        }
    }

    async function startNewChat() {
        const ctx = getCtx();
        if (!ctx || (ctx.characterId == null && !ctx.groupId)) return;
        try {
            let fn = typeof ctx.doNewChat === 'function' ? ctx.doNewChat : null;
            if (!fn) {
                const mod = await import('/script.js');
                if (typeof mod?.doNewChat === 'function') fn = mod.doNewChat;
            }
            if (typeof fn === 'function') {
                await fn({ deleteCurrentChat: false });
                findChatCache = { key: '', items: [] };
                findRecentCache = [];
                await refreshChats();
            }
        } catch { /* ignore */ }
    }

    function mountChatsHost() {
        if (!on || !cfg.strip || kit.parts.layout?.hasConflict?.()) { unmountChatsHost(); return; }
        const panel = document.querySelector('#right-nav-panel');
        if (!panel) return;
        const container = panel.querySelector(':scope > .scrollableInner') || panel;
        if (chatsHost && chatsHost.isConnected) return;

        chatsHost = document.createElement('div');
        chatsHost.setAttribute(HOST_ATTR, 'chats');
        chatsRoot = chatsHost.attachShadow({ mode: 'open' });
        addFaLinks(chatsRoot);
        const style = el('style');
        style.textContent = CHATS_SHADOW_CSS;

        const box = el('div', 'box');
        const hdrBar = el('div', 'hdr-bar');
        const hdr = el('button', 'hdr');
        hdr.type = 'button';
        hdr.setAttribute('data-guide', 'ui-plus-chats-header');
        hdr.setAttribute('aria-expanded', chatsCollapsed ? 'false' : 'true');
        const hdrLeft = el('span', 'hdr-left');
        const hdrIcon = el('i', 'fa-solid fa-comments');
        hdrIcon.setAttribute('aria-hidden', 'true');
        const hdrLabel = el('span', '', 'Chats');
        hdrLeft.append(hdrIcon, hdrLabel);
        const chev = el('i', 'hdr-chev fa-solid ' + (chatsCollapsed ? 'fa-chevron-right' : 'fa-chevron-down'));
        chev.setAttribute('aria-hidden', 'true');
        hdr.append(hdrLeft, chev);

        const newBtn = el('button', 'hdr-new');
        newBtn.type = 'button';
        newBtn.title = 'Start a new chat';
        newBtn.setAttribute('aria-label', 'Start a new chat');
        newBtn.setAttribute('data-guide', 'ui-plus-chats-new');
        const newIcon = el('i', 'fa-solid fa-plus');
        newIcon.setAttribute('aria-hidden', 'true');
        newBtn.append(newIcon);
        hdrBar.append(hdr, newBtn);

        const body = el('div', 'body');
        body.hidden = chatsCollapsed;

        const filterInput = el('input', 'chats-filter');
        filterInput.type = 'search';
        filterInput.placeholder = 'Filter chats…';
        filterInput.value = chatsFilter;
        filterInput.setAttribute('aria-label', 'Filter chats');
        filterInput.setAttribute('data-guide', 'ui-plus-chats-search');

        const secs = el('div', 'secs');
        const charSec = el('div', 'sec');
        charSec.hidden = true;
        const charTitle = el('div', 'sec-title', 'This character');
        const charList = el('div', 'list');
        charSec.append(charTitle, charList);

        const recentSec = el('div', 'sec');
        const recentTitle = el('div', 'sec-title', 'Recent chats');
        const recentList = el('div', 'list');
        recentSec.append(recentTitle, recentList);

        secs.append(charSec, recentSec);
        body.append(filterInput, secs);
        box.append(hdrBar, body);
        chatsRoot.append(style, box);
        container.insertBefore(chatsHost, container.firstChild);

        hdr.addEventListener('click', e => {
            e.stopPropagation();
            chatsCollapsed = !chatsCollapsed;
            body.hidden = chatsCollapsed;
            hdr.setAttribute('aria-expanded', chatsCollapsed ? 'false' : 'true');
            chev.className = 'hdr-chev fa-solid ' + (chatsCollapsed ? 'fa-chevron-right' : 'fa-chevron-down');
            if (!chatsCollapsed && !chatsLoadedOnce) refreshChats();
        });
        newBtn.addEventListener('click', e => {
            e.stopPropagation();
            startNewChat();
        });
        filterInput.addEventListener('input', () => {
            chatsFilter = filterInput.value;
            renderChats();
        });
        filterInput.addEventListener('keydown', e => {
            if (e.key === 'Escape' && chatsFilter) {
                e.stopPropagation();
                chatsFilter = '';
                filterInput.value = '';
                renderChats();
            }
        });
        body.addEventListener('click', e => {
            const pinBtn = e.target?.closest?.('.act-pin');
            if (pinBtn) {
                e.stopPropagation();
                togglePinChat({
                    chat_name: pinBtn.dataset.chat || '',
                    file_name: pinBtn.dataset.file || '',
                    avatar: pinBtn.dataset.avatar || '',
                    group: pinBtn.dataset.group || '',
                });
                return;
            }
            const renBtn = e.target?.closest?.('.act-ren');
            if (renBtn) {
                e.stopPropagation();
                chatsRenamingKey = renBtn.dataset.renKey || '';
                renderChats();
                const inp = chatsRoot?.querySelector('.rename-inp');
                if (inp) { try { inp.focus(); inp.select(); } catch { /* none */ } }
                return;
            }
            const btn = e.target?.closest?.('.item');
            if (!btn) return;
            e.stopPropagation();
            openChatEntry({
                chat_name: btn.dataset.chat || '',
                avatar: btn.dataset.avatar || '',
                group: btn.dataset.group || '',
            });
        });

        chatsUi = { box, hdr, newBtn, body, filterInput, secs, charSec, charTitle, charList, recentSec, recentTitle, recentList };

        chatsDrawerWasOpen = panel.classList.contains('openDrawer');
        if (!chatsDrawerObs) {
            try {
                chatsDrawerObs = new MutationObserver(() => {
                    const isOpen = panel.classList.contains('openDrawer');
                    const justOpened = isOpen && !chatsDrawerWasOpen;
                    chatsDrawerWasOpen = isOpen;
                    if (on && cfg.strip && justOpened && !chatsCollapsed) refreshChats();
                });
                chatsDrawerObs.observe(panel, { attributes: true, attributeFilter: ['class'] });
            } catch { chatsDrawerObs = null; }
        }
        if (chatsDrawerWasOpen && !chatsCollapsed) refreshChats();
        else renderChats();
    }

    function unmountChatsHost() {
        if (chatsDrawerObs) { try { chatsDrawerObs.disconnect(); } catch { /* gone */ } chatsDrawerObs = null; }
        if (chatsHost) { try { chatsHost.remove(); } catch { /* gone */ } }
        chatsHost = null;
        chatsRoot = null;
        chatsUi = null;
        chatsLoadedOnce = false;
        chatsDrawerWasOpen = false;
        chatsCharKey = '';
        chatsFilter = '';
        chatsRenamingKey = '';
    }

    function renderChatRows(container, list, showCharName, currentChat, curAvatar, curGroup, secTag) {
        container.replaceChildren();
        const q = chatsFilter.trim().toLowerCase();
        const filtered = q
            ? list.filter(c => String(c.chat_name || '').toLowerCase().includes(q)
                || String(c.char_name || '').toLowerCase().includes(q))
            : list;
        if (!filtered.length) {
            container.append(el('div', 'empty', q ? 'No matching chats' : 'No chats yet'));
            return;
        }
        const frag = document.createDocumentFragment();
        for (const c of filtered) {
            const sameEntity = c.group ? String(c.group) === String(curGroup || '') : (!curGroup && (!c.avatar || c.avatar === curAvatar));
            const isActive = sameEntity && currentChat && c.chat_name === currentChat;
            const renKey = `${secTag}:${pinKeyOf(c)}`;
            const row = el('div', 'item-row');
            if (chatsRenamingKey && chatsRenamingKey === renKey) {
                const rbox = el('div', 'rename-row');
                const inp = el('input', 'rename-inp');
                inp.type = 'text';
                inp.value = c.chat_name;
                inp.setAttribute('aria-label', 'New chat name');
                inp.setAttribute('data-guide', 'ui-plus-chats-rename');
                const okBtn = el('button', 'rename-btn ok');
                okBtn.type = 'button';
                okBtn.title = 'Save chat name';
                okBtn.setAttribute('aria-label', 'Save chat name');
                okBtn.setAttribute('data-guide', 'ui-plus-chats-rename');
                const okIc = el('i', 'fa-solid fa-check');
                okIc.setAttribute('aria-hidden', 'true');
                okBtn.append(okIc);
                const cancelBtn = el('button', 'rename-btn');
                cancelBtn.type = 'button';
                cancelBtn.title = 'Cancel rename';
                cancelBtn.setAttribute('aria-label', 'Cancel rename');
                cancelBtn.setAttribute('data-guide', 'ui-plus-chats-rename');
                const cxIc = el('i', 'fa-solid fa-xmark');
                cxIc.setAttribute('aria-hidden', 'true');
                cancelBtn.append(cxIc);
                const commit = async () => {
                    const nextVal = inp.value;
                    chatsRenamingKey = '';
                    renderChats();
                    await renameChatEntry(c, nextVal);
                };
                const cancel = () => {
                    chatsRenamingKey = '';
                    renderChats();
                };
                inp.addEventListener('keydown', e => {
                    e.stopPropagation();
                    if (e.key === 'Enter') { e.preventDefault(); commit(); }
                    else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
                });
                okBtn.addEventListener('click', e => { e.stopPropagation(); commit(); });
                cancelBtn.addEventListener('click', e => { e.stopPropagation(); cancel(); });
                rbox.append(inp, okBtn, cancelBtn);
                row.append(rbox);
                frag.append(row);
                continue;
            }

            const btn = el('button', 'item' + (isActive ? ' active' : ''));
            btn.type = 'button';
            btn.dataset.chat = c.chat_name;
            if (c.avatar) btn.dataset.avatar = c.avatar;
            if (c.group) btn.dataset.group = String(c.group);
            btn.setAttribute('data-guide', 'ui-plus-chats-item');
            if (c.pinned) {
                const pin = el('i', 'item-pin fa-solid fa-thumbtack');
                pin.setAttribute('aria-hidden', 'true');
                pin.title = 'Pinned chat';
                btn.append(pin);
            }
            const main = el('span', 'item-main');
            main.append(el('span', 'item-name', showCharName && c.char_name ? `${c.char_name} — ${c.chat_name}` : c.chat_name));
            const metaBits = [];
            if (c.chat_items) metaBits.push(`${c.chat_items} ${Number(c.chat_items) === 1 ? 'msg' : 'msgs'}`);
            const when = formatChatDate(c.last_mes);
            if (when) metaBits.push(when);
            if (metaBits.length) main.append(el('span', 'item-meta', metaBits.join(' · ')));
            btn.append(main);

            const acts = el('span', 'item-acts' + (c.pinned ? ' pinned-vis' : ''));
            const pinAct = el('button', 'item-act act-pin' + (c.pinned ? ' on' : ''));
            pinAct.type = 'button';
            pinAct.title = c.pinned ? 'Unpin chat' : 'Pin chat';
            pinAct.setAttribute('aria-label', c.pinned ? 'Unpin chat' : 'Pin chat');
            pinAct.setAttribute('data-guide', 'ui-plus-chats-pin');
            pinAct.dataset.chat = c.chat_name;
            pinAct.dataset.file = c.file_name || `${c.chat_name}.jsonl`;
            if (c.avatar) pinAct.dataset.avatar = c.avatar;
            if (c.group) pinAct.dataset.group = String(c.group);
            const pinActIc = el('i', 'fa-solid fa-thumbtack');
            pinActIc.setAttribute('aria-hidden', 'true');
            pinAct.append(pinActIc);

            const renAct = el('button', 'item-act act-ren');
            renAct.type = 'button';
            renAct.title = 'Rename chat';
            renAct.setAttribute('aria-label', 'Rename chat');
            renAct.setAttribute('data-guide', 'ui-plus-chats-rename');
            renAct.dataset.renKey = renKey;
            const renActIc = el('i', 'fa-solid fa-pen');
            renActIc.setAttribute('aria-hidden', 'true');
            renAct.append(renActIc);

            acts.append(pinAct, renAct);
            row.append(btn, acts);
            frag.append(row);
        }
        container.append(frag);
    }

    function renderChats() {
        if (!chatsUi) return;
        const ctx = getCtx();
        const curChat = String(ctx?.getCurrentChatId?.() || ctx?.chatId || '');
        const curChar = ctx?.characterId != null && Array.isArray(ctx?.characters) ? ctx.characters[ctx.characterId] : null;
        const curGroup = ctx?.groupId || '';
        const entityName = curGroup
            ? (ctx?.groups?.find(g => String(g.id) === String(curGroup))?.name || 'This group')
            : (curChar?.name || '');

        if (chatsUi.newBtn) chatsUi.newBtn.disabled = !entityName;
        if (entityName) {
            chatsUi.charSec.hidden = false;
            chatsUi.charTitle.textContent = `Chats with ${entityName}`;
            renderChatRows(chatsUi.charList, chatsCharList, false, curChat, curChar?.avatar || '', curGroup, 'char');
        } else {
            chatsUi.charSec.hidden = true;
            chatsUi.charList.replaceChildren();
        }
        renderChatRows(chatsUi.recentList, chatsRecentList.slice(0, 10), true, curChat, curChar?.avatar || '', curGroup, 'rec');
    }

    async function fetchRecentChats(ctx) {
        if (!ctx) return [];
        const pinnedState = readPinnedChats(ctx);
        const pinnedList = Object.values(pinnedState);
        const headers = typeof ctx.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : { 'Content-Type': 'application/json' };
        const res = await fetch('/api/chats/recent', {
            method: 'POST',
            headers,
            body: JSON.stringify({ max: 10, pinned: pinnedList }),
            cache: 'no-cache',
        });
        if (!res.ok) return [];
        const data = await res.json();
        if (!Array.isArray(data)) return [];
        const chars = Array.isArray(ctx.characters) ? ctx.characters : [];
        const groups = Array.isArray(ctx.groups) ? ctx.groups : [];
        const enriched = data
            .map(c => {
                const ch = c.avatar ? chars.find(x => x && x.avatar === c.avatar) : null;
                const g = c.group ? groups.find(x => x && String(x.id) === String(c.group)) : null;
                if (!ch && !g) return null;
                return { ...c, char_name: ch?.name || g?.name || '' };
            })
            .filter(Boolean);
        return sortChats(enriched, pinnedState).slice(0, 10);
    }

    async function refreshChats() {
        if (!on || !cfg.strip || !chatsUi) return;
        const ctx = getCtx();
        if (!ctx) return;
        const key = openCharCacheKey(ctx);
        if (key !== chatsCharKey) {
            chatsCharKey = key;
            chatsCharList = [];
            renderChats();
        }
        const tok = ++chatsFetchToken;
        chatsLoadedOnce = true;
        try {
            const [charChats, recentChats] = await Promise.all([
                fetchOpenCharChats(ctx).catch(() => []),
                fetchRecentChats(ctx).catch(() => []),
            ]);
            if (!on || !cfg.strip || tok !== chatsFetchToken) return;
            chatsCharList = charChats;
            chatsRecentList = recentChats;
            renderChats();
        } catch { /* ignore transient fetch failure */ }
    }

    // ---- SillyTavern+ Hub & Shortcuts Cheat Sheet (Batch 18C, zero startup DOM) ----
    let hubHost = null;
    let hubRoot = null;
    let hubOpen = false;
    let hubTab = 'hub';

    const HUB_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5110;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 13.5px;
            line-height: 1.4;
            color: var(--SmartThemeBodyColor, #eef1f7);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        .hub-bd {
            position: fixed; inset: 0; pointer-events: auto;
            background: rgba(10, 12, 16, 0.56);
            backdrop-filter: blur(2px);
            display: flex; align-items: center; justify-content: center; padding: 16px;
        }
        .hub-dlg {
            width: min(620px, 95vw);
            max-height: min(86vh, 640px);
            display: flex; flex-direction: column;
            border-radius: 12px;
            border: 1.5px solid var(--SmartThemeBorderColor, #444);
            background: color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 25, 33, 0.98)) 96%, #000);
            box-shadow: 0 20px 54px rgba(0, 0, 0, 0.65);
            overflow: hidden;
        }
        .hub-head {
            display: flex; align-items: center; justify-content: space-between; gap: 10px;
            padding: 11px 14px;
            border-bottom: 1px solid var(--SmartThemeBorderColor, #444);
        }
        .hub-tabs { display: inline-flex; gap: 4px; background: rgba(0, 0, 0, 0.18); padding: 3px; border-radius: 9px; }
        .hub-tab {
            height: 28px; padding: 0 12px; border-radius: 7px; font-weight: 600; font-size: 13px; opacity: 0.78;
        }
        .hub-tab:hover { opacity: 1; }
        .hub-tab.active {
            opacity: 1;
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 26%, var(--SmartThemeBlurTintColor, #1a1c24));
            color: var(--SmartThemeBodyColor, #eef1f7);
            box-shadow: inset 0 0 0 1px var(--SmartThemeQuoteColor, #e18a24);
        }
        .hub-close {
            width: 28px; height: 28px; border-radius: 7px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            display: inline-flex; align-items: center; justify-content: center; font-size: 15px; opacity: 0.8;
        }
        .hub-close:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .hub-body { padding: 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
        .hub-sec { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.72; }
        .hub-row {
            display: flex; align-items: center; justify-content: space-between; gap: 12px;
            padding: 9px 11px; border-radius: 9px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            background: rgba(255, 255, 255, 0.04);
        }
        .hub-row-l { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .hub-row-l b { font-size: 13.5px; }
        .hub-row-l span { font-size: 12px; opacity: 0.72; }
        .hub-seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 10px; border: 1px solid var(--SmartThemeBorderColor, #444); background: rgba(0, 0, 0, 0.16); }
        .hub-seg button { height: 24px; padding: 0 10px; border-radius: 8px; font-size: 12px; font-weight: 600; opacity: 0.75; }
        .hub-seg button.active {
            opacity: 1;
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 26%, var(--SmartThemeBlurTintColor, #1a1c24));
            color: var(--SmartThemeBodyColor, #eef1f7);
            box-shadow: inset 0 0 0 1px var(--SmartThemeQuoteColor, #e18a24);
        }
        .hub-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .hub-chip-btn {
            height: 26px; padding: 0 10px; border-radius: 999px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            font-size: 12px; font-weight: 600; opacity: 0.55;
        }
        .hub-chip-btn.on {
            opacity: 1;
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            background: rgba(225, 138, 36, 0.16);
        }
        .hub-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 8px; }
        .hub-card {
            display: flex; flex-direction: column; gap: 3px; text-align: left;
            padding: 10px 11px; border-radius: 9px;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            background: rgba(255, 255, 255, 0.04);
        }
        .hub-card:hover { border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.09); }
        .hub-card b { font-size: 13px; }
        .hub-card span { font-size: 11.5px; opacity: 0.72; }
        .keys-list { display: flex; flex-direction: column; gap: 6px; }
        .key-row {
            display: flex; align-items: center; justify-content: space-between; gap: 12px;
            padding: 7px 10px; border-radius: 8px;
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(127, 127, 127, 0.22);
        }
        .key-desc { font-size: 12.5px; }
        .key-kbd {
            flex: 0 0 auto; font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; font-weight: 700;
            padding: 2px 8px; border-radius: 6px;
            border: 1px solid var(--SmartThemeBorderColor, #555);
            background: rgba(0, 0, 0, 0.28);
            color: var(--SmartThemeQuoteColor, #f0a04b);
            white-space: nowrap;
        }
    `;

    const SHORTCUTS_LIST = [
        ['Ctrl + Shift + K', 'Find anything (settings, presets, characters, chats, commands)'],
        ['Ctrl + F / Ctrl + H', 'Chat Search & Replace (or Prompt IDE Find when editor is focused)'],
        ['Alt + Z', 'Toggle Zen reading mode (full-screen chat)'],
        ['Shift + F1', 'Toggle Ask mode (click any control to explain it)'],
        ['Ctrl + /', 'Open this Shortcuts & Gestures reference'],
        ['Hold Right-Click', 'Open customizable Radial Pie Wheel (quick right-click keeps normal menu)'],
        ['Aim at Left / Right / Top edge', 'Intuitive UI — slide in Presets, Characters, or Quick Settings HUD'],
        ['Ctrl + Click / Shift + Click', 'Multi-select & multi-drag prompts in Prompt Manager Pro'],
        ['Shift + A  (Node Studio)', 'Quick-add a new prompt node'],
        ['M  (Node Studio)', 'Mute / unmute selected prompt node'],
        ['Ctrl + J  (Node Studio)', 'Group selected nodes into a collapsible Frame'],
        ['Alt + Drag  (Node Studio)', 'Slice / disconnect macro wires'],
        ['Alt + ↑ / ↓  (Node Studio)', 'Move selected prompt up or down in order'],
    ];

    function closeHub() {
        hubOpen = false;
        if (hubHost) { try { hubHost.remove(); } catch { /* gone */ } }
        hubHost = null;
        hubRoot = null;
    }

    function renderHub() {
        if (!hubOpen || !hubRoot) return;
        const body = hubRoot.querySelector('.hub-body');
        if (!body) return;
        for (const t of hubRoot.querySelectorAll('.hub-tab')) {
            const act = t.dataset.tab === hubTab;
            t.classList.toggle('active', act);
            t.setAttribute('aria-selected', String(act));
        }
        body.replaceChildren();

        if (hubTab === 'shortcuts') {
            body.append(el('div', 'hub-sec', 'Keyboard shortcuts & mouse gestures'));
            const list = el('div', 'keys-list');
            for (const [kbd, desc] of SHORTCUTS_LIST) {
                const r = el('div', 'key-row');
                r.append(el('span', 'key-desc', desc), el('span', 'key-kbd', kbd));
                list.append(r);
            }
            body.append(list);
            return;
        }

        // Hub tab
        const curMode = kit.parts.layout?.getCompletionMode?.() || cfg.completionMode || 'all';
        const modeRow = el('div', 'hub-row');
        const modeL = el('div', 'hub-row-l');
        modeL.append(el('b', '', 'Completion focus'), el('span', '', 'Hide Text Completion UI in Chat mode, or hide Chat UI in Text mode.'));
        const seg = el('div', 'hub-seg');
        for (const [m, lbl] of [['chat', 'Chat'], ['text', 'Text'], ['all', 'All']]) {
            const b = el('button', m === curMode ? 'active' : '', lbl);
            b.type = 'button';
            b.dataset.mode = m;
            b.setAttribute('data-guide', 'ui-plus-hub');
            b.addEventListener('click', async () => {
                if (kit.parts.layout?.setCompletionMode) await kit.parts.layout.setCompletionMode(m);
                else try { await window.__stDesktopCompletion?.setMode?.(m); } catch { /* ignore */ }
                renderHub();
            });
            seg.append(b);
        }
        modeRow.append(modeL, seg);
        body.append(el('div', 'hub-sec', 'Workspace focus'), modeRow);

        if (kit.parts.layout?.getQuickPrefs) {
            const qp = kit.parts.layout.getQuickPrefs();
            const hiddenSet = new Set(qp.hiddenChips || []);
            const minRow = el('div', 'hub-row');
            const minL = el('div', 'hub-row-l');
            minL.append(el('b', '', 'Minimal Quick Bar header'), el('span', '', 'Ultra-slim 30 px translucent header (Tavo / Lumiverse style).'));
            const minSeg = el('div', 'hub-seg');
            for (const [val, lbl] of [[false, 'Standard'], [true, 'Minimal']]) {
                const mb = el('button', (qp.minimal === val) ? 'active' : '', lbl);
                mb.type = 'button';
                mb.setAttribute('data-guide', 'ui-plus-hub');
                mb.addEventListener('click', () => { kit.parts.layout.setQuickPrefs({ minimal: val }); renderHub(); });
                minSeg.append(mb);
            }
            minRow.append(minL, minSeg);

            const chipWrap = el('div', 'hub-chips');
            for (const [k, lbl] of [
                ['mode', 'Chat/Text pill'],
                ['connection', 'Connection'],
                ['model', 'Model'],
                ['preset', 'Preset'],
                ['persona', 'Persona'],
                ['lorebooks', 'Lorebooks'],
                ['context', 'Context meter'],
            ]) {
                const onChip = !hiddenSet.has(k);
                const cb = el('button', 'hub-chip-btn' + (onChip ? ' on' : ''), `${onChip ? '✓ ' : ''}${lbl}`);
                cb.type = 'button';
                cb.dataset.qchip = k;
                cb.setAttribute('data-guide', 'ui-plus-hub');
                cb.addEventListener('click', () => {
                    const next = new Set(kit.parts.layout.getQuickPrefs().hiddenChips || []);
                    if (next.has(k)) next.delete(k); else next.add(k);
                    kit.parts.layout.setQuickPrefs({ hiddenChips: [...next] });
                    renderHub();
                });
                chipWrap.append(cb);
            }
            body.append(el('div', 'hub-sec', 'Quick Bar header & visible chips'), minRow, chipWrap);
        }

        body.append(el('div', 'hub-sec', 'Quick tools & customizers'));
        const grid = el('div', 'hub-grid');
        const addCard = (title, desc, onClick) => {
            const b = el('button', 'hub-card');
            b.type = 'button';
            b.setAttribute('data-guide', 'ui-plus-hub');
            b.append(el('b', '', title), el('span', '', desc));
            b.addEventListener('click', () => { closeHub(); onClick(); });
            grid.append(b);
        };
        if (kit.parts.intuitive?.isOn?.()) addCard('Intuitive UI edges…', 'Configure Left / Right / Top hover panels & delays', () => kit.parts.intuitive.openCustomizer());
        if (kit.parts.wheel?.isOn?.()) addCard('Radial pie wheel…', 'Edit Hold-RMB slices, delay & actions', () => kit.parts.wheel.openCustomizer());
        if (kit.parts.chatfind?.isOn?.()) addCard('Chat Search & Slop', 'Find/replace words & edit AI Slop Watchlist', () => kit.parts.chatfind.open({ replace: true }));
        if (curMode !== 'text' && kit.parts.nodestudio?.isOn?.()) addCard('Prompt Node Studio', 'Open Blender-style visual prompt & macro graph', () => kit.parts.nodestudio.open());
        if (kit.parts.layout) {
            const isZen = document.body.classList.contains('stdesk-plus-zen');
            addCard(isZen ? 'Exit Zen mode' : 'Zen reading mode', 'Full-screen distraction-free chat (Alt+Z)', () => kit.parts.layout.setZen(!isZen));
        }
        addCard('Interactive tutorial', 'Reopen the welcome question or guided walkthrough', () => kit.parts.tutorial?.open?.({ restart: true }));
        body.append(grid);
    }

    function openHub(initialTab = 'hub') {
        if (!on) return false;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return false;
        hubTab = initialTab === 'shortcuts' ? 'shortcuts' : 'hub';
        if (!hubHost) {
            hubHost = document.createElement('div');
            hubHost.setAttribute(HOST_ATTR, 'plus-hub');
            hubHost.setAttribute('data-stdesk-no-wheel', '1');
            hubRoot = hubHost.attachShadow({ mode: 'open' });
            const st = el('style');
            st.textContent = HUB_CSS;
            const bd = el('div', 'hub-bd');
            const dlg = el('div', 'hub-dlg');
            dlg.setAttribute('role', 'dialog');
            dlg.setAttribute('aria-modal', 'true');
            dlg.setAttribute('aria-label', 'SillyTavern+ Hub and Shortcuts');
            const head = el('div', 'hub-head');
            const tabs = el('div', 'hub-tabs');
            tabs.setAttribute('role', 'tablist');
            for (const [id, lbl] of [['hub', 'SillyTavern+ Hub'], ['shortcuts', 'Shortcuts & Gestures']]) {
                const tb = el('button', 'hub-tab', lbl);
                tb.type = 'button';
                tb.setAttribute('role', 'tab');
                tb.dataset.tab = id;
                tb.setAttribute('data-guide', 'ui-plus-hub');
                tb.addEventListener('click', () => { hubTab = id; renderHub(); });
                tabs.append(tb);
            }
            const xBtn = el('button', 'hub-close', '×');
            xBtn.type = 'button';
            xBtn.title = 'Close (Esc)';
            xBtn.setAttribute('data-guide', 'ui-plus-hub');
            xBtn.addEventListener('click', closeHub);
            head.append(tabs, xBtn);
            const body = el('div', 'hub-body');
            dlg.append(head, body);
            bd.append(dlg);
            bd.addEventListener('mousedown', e => { e.stopPropagation(); if (e.target === bd) closeHub(); });
            dlg.addEventListener('mousedown', e => e.stopPropagation());
            hubRoot.append(st, bd);
            document.body.append(hubHost);
        }
        hubOpen = true;
        renderHub();
        return true;
    }

    // ---- Events & lifecycle ----
    function onWinKeyDown(e) {
        if (!on) return;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return;
        if (!e.repeat && (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey
            && (e.code === 'KeyK' || String(e.key || '').toLowerCase() === 'k')) {
            e.preventDefault();
            e.stopPropagation();
            toggleFind();
            return;
        }
        if (!e.repeat && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === 'Slash' || e.key === '/')) {
            let ae = document.activeElement;
            while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement;
            const inText = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable || ae.closest?.('.cm-content'));
            if (!inText) {
                e.preventDefault();
                e.stopPropagation();
                if (hubOpen && hubTab === 'shortcuts') closeHub();
                else openHub('shortcuts');
                return;
            }
        }
    }

    function onDocChange(e) {
        if (!on || !cfg.basic) return;
        const d = drawerOfEl(e.target);
        if (d && d.basicApply) scheduleBasicRefresh(d);
    }

    function onDocClick(e) {
        if (!on || !cfg.basic) return;
        const toggle = e.target?.closest?.('.drawer-toggle');
        if (!toggle) return;
        const drawerEl = toggle.closest('.drawer')?.querySelector(DRAWER_SELECTOR);
        const d = drawerEl ? DRAWER_BY_ID.get(drawerEl.id) : null;
        if (drawerClickTimer) clearTimeout(drawerClickTimer);
        drawerClickTimer = setTimeout(() => {
            drawerClickTimer = 0;
            if (!on || !cfg.basic) return;
            if (d && d.basicApply) applyBasicToDrawer(d);
            else applyBasicAll();
        }, 180);
    }

    function attachStEvents(ctx) {
        if (stEventsAttached || !ctx?.eventSource?.on) return;
        stEventsAttached = true;
        const es = ctx.eventSource;
        const types = ctx.eventTypes || {};
        const onChatChange = () => {
            findChatCache = { key: '', items: [] };
            findRecentCache = [];
            if (on && cfg.strip && document.querySelector('#right-nav-panel')?.classList?.contains('openDrawer')) {
                refreshChats();
            } else if (chatsUi) {
                chatsLoadedOnce = false;
            }
        };
        const onSettingsChange = () => {
            if (on && cfg.basic) scheduleBasicRefresh(null);
        };
        for (const name of ['CHAT_CHANGED', 'CHAT_CREATED', 'CHAT_RENAMED', 'CHAT_DELETED']) {
            const k = types[name] || name.toLowerCase();
            try { es.on(k, onChatChange); stSubs.push({ es, key: k, fn: onChatChange }); } catch { /* none */ }
        }
        for (const name of ['SETTINGS_LOADED', 'SETTINGS_UPDATED', 'PRESET_CHANGED', 'OAI_PRESET_CHANGED_AFTER', 'WORLDINFO_SETTINGS_UPDATED']) {
            const k = types[name] || name.toLowerCase();
            try { es.on(k, onSettingsChange); stSubs.push({ es, key: k, fn: onSettingsChange }); } catch { /* none */ }
        }
    }

    function scheduleCtx() {
        if (!on || ctxTimer) return;
        ctxTimer = setTimeout(() => {
            ctxTimer = 0;
            if (!on) return;
            const ctx = getCtx();
            if (ctx) {
                attachStEvents(ctx);
                if (cfg.strip) mountChatsHost();
                if (cfg.basic) applyBasicAll();
            } else {
                scheduleCtx();
            }
        }, 250);
    }

    function applyConfig(nextCfg) {
        const CM = window.__stDesktopCompletionMode;
        const mode = CM ? CM.cleanCompletionMode(nextCfg?.completionMode) : (nextCfg?.completionMode === 'chat' || nextCfg?.completionMode === 'text' ? nextCfg.completionMode : 'all');
        cfg = {
            strip: nextCfg?.strip !== false,
            quickBar: nextCfg?.quickBar !== false,
            picker: nextCfg?.picker !== false,
            basic: nextCfg?.basic === true,
            completionMode: mode,
        };
        if (!document.body.classList.contains('stdesk-plus-layout')) {
            document.body.classList.toggle('stdesk-mode-chat', mode === 'chat');
            document.body.classList.toggle('stdesk-mode-text', mode === 'text');
        }
        buildFindHost();
        if (cfg.strip) {
            mountChatsHost();
        } else {
            unmountChatsHost();
        }
        kit.esc?.register('plus-hub', 90, () => {
            if (on && hubOpen) { closeHub(); return true; }
            return false;
        });
        kit.esc?.register('plus-find', 85, () => {
            if (on && findOpen) { closeFind(); return true; }
            return false;
        });
        if (!cfg.basic) expandedDrawers.clear();
        applyBasicAll();
        if (findOpen) {
            findItems = gatherSyncItems();
            renderFindList();
        }
    }

    function turnOff() {
        on = false;
        kit.esc?.unregister('plus-hub');
        kit.esc?.unregister('plus-find');
        clearFlash();
        if (basicTimer) { clearTimeout(basicTimer); basicTimer = 0; }
        if (drawerClickTimer) { clearTimeout(drawerClickTimer); drawerClickTimer = 0; }
        if (ctxTimer) { clearTimeout(ctxTimer); ctxTimer = 0; }
        expandedDrawers.clear();
        document.body.classList.remove(BASIC_BODY_CLASS);
        if (!document.body.classList.contains('stdesk-plus-layout')) {
            document.body.classList.remove('stdesk-mode-chat', 'stdesk-mode-text');
        }
        for (const d of DRAWERS) clearBasicInDrawer(d.sel);
        unmountChatsHost();
        unmountFindHost();
        closeHub();
        findChatCache = { key: '', items: [] };
        findRecentCache = [];
        for (const [type, fn, opts] of docListeners.splice(0)) document.removeEventListener(type, fn, opts);
        for (const [type, fn, opts] of winListeners.splice(0)) window.removeEventListener(type, fn, opts);
        for (const s of stSubs.splice(0)) {
            try {
                if (typeof s.es.removeListener === 'function') s.es.removeListener(s.key, s.fn);
                else if (typeof s.es.off === 'function') s.es.off(s.key, s.fn);
            } catch { /* gone */ }
        }
        stEventsAttached = false;
    }

    kit.parts.plus = {
        enable(nextCfg) {
            if (on) { applyConfig(nextCfg); return 'on'; }
            if (typeof document === 'undefined' || !document.body) return 'not possible: no document body';
            on = true;
            try {
                const addDoc = (t, f, o) => { document.addEventListener(t, f, o); docListeners.push([t, f, o]); };
                const addWin = (t, f, o) => { window.addEventListener(t, f, o); winListeners.push([t, f, o]); };
                addWin('keydown', onWinKeyDown, true);
                addDoc('change', onDocChange, true);
                addDoc('click', onDocClick, true);
                applyConfig(nextCfg);
                const ctx = getCtx();
                if (ctx) attachStEvents(ctx);
                else scheduleCtx();
                return 'on';
            } catch (e) {
                try { turnOff(); } catch { /* none */ }
                throw e;
            }
        },
        configure(nextCfg) {
            if (!on) return 'off';
            applyConfig(nextCfg);
            return 'on';
        },
        disable() {
            turnOff();
        },
        openFind() {
            return openFind();
        },
        toggleFind() {
            return toggleFind();
        },
        closeFind() {
            closeFind();
        },
        openHub(tab) {
            return openHub(tab);
        },
        closeHub() {
            closeHub();
        },
        isHubOpen() {
            return hubOpen;
        },
        refreshChats() {
            return refreshChats();
        },
        _helpers: {
            stemWord,
            tokenize,
            stripHtml,
            scoreItem,
            pinKeyOf,
            parseTimeMs,
            formatChatDate,
            sortChats,
            isControlChanged,
            CONTROL_DEFAULTS,
        },
    };
})();
