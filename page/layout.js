// page/layout.js — SillyTavern+ layout (Batch 15). Put into SillyTavern's
// page by pagekit.js while SillyTavern+ is on; adds nothing while off.
//
// One host on <body> with an open shadow root holds everything of our own:
//   .rail        left strip with SillyTavern's own drawer icons and names
//   .quick       quick bar above the chat (character, chat, Connection,
//                Model, Preset, Persona, Lorebooks)
//   .menu        one small list under the chip that was clicked
//   .resize-handle.left/.right   drag a drawer's width (remembered)
//   .scroll-end  "to the end" button while the chat is scrolled up
// SillyTavern's drawers stay where they are; page/layout.css only moves them
// beside the chat while the body class is on. Nothing is moved in the DOM.
// Features that change the page layout themselves (Moonlit Echoes,
// Guinevere UI, seeker, movable UI, native pinned panels, custom CSS, visual
// novel mode) cannot work with it: enable() says why once and leaves the page
// untouched.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.layout) return;

    const HOST_ATTR = 'data-stdesk-part';
    const PART = 'layout';
    const BODY_CLASS = 'stdesk-plus-layout';
    const STRIP_CLASS = 'stdesk-plus-strip';
    const QUICK_CLASS = 'stdesk-plus-quick';
    const COLLAPSED_CLASS = 'stdesk-rail-collapsed';
    const ZEN_CLASS = 'stdesk-plus-zen';
    const DOCK_KEY = 'stdesk-layout.dockWidth';
    const RIGHT_KEY = 'stdesk-layout.rightWidth';
    const COLLAPSE_KEY = 'stdesk-layout.railCollapsed';
    const QUICK_PREFS_KEY = 'stdesk-layout.quickPrefs';
    const ALL_QUICK_CHIPS = ['mode', 'connection', 'model', 'preset', 'persona', 'lorebooks', 'context'];
    const MIN_W = 240;
    const MAX_W = 560;
    const DEFAULT_W = 300;

    // Rail order: same order as the plan. Each panel is SillyTavern's own
    // drawer (a .drawer-content inside a .drawer with a .drawer-toggle).
    const PANELS = [
        { key: 'characters', label: 'Characters', icon: 'fa-solid fa-address-card', drawer: '#right-nav-panel' },
        { key: 'persona', label: 'Persona', icon: 'fa-solid fa-face-smile', drawer: '#PersonaManagement' },
        { key: 'connection', label: 'Connection', icon: 'fa-solid fa-plug-circle-exclamation', drawer: '#rm_api_block' },
        { key: 'presets', label: 'Presets', icon: 'fa-solid fa-sliders', drawer: '#left-nav-panel' },
        { key: 'formatting', label: 'Formatting', icon: 'fa-solid fa-font', drawer: '#AdvancedFormatting' },
        { key: 'lorebooks', label: 'Lorebooks', icon: 'fa-solid fa-book-atlas', drawer: '#WorldInfo' },
        { key: 'extensions', label: 'Extensions', icon: 'fa-solid fa-cubes', drawer: '#rm_extensions_block' },
        { key: 'background', label: 'Background', icon: 'fa-solid fa-panorama', drawer: '#Backgrounds' },
        { key: 'settings', label: 'Settings', icon: 'fa-solid fa-user-cog', drawer: '#user-settings-block' },
    ];

    // Chat completion source -> its model <select> (see openai.js).
    const MODEL_SELECTS = {
        openai: '#model_openai_select',
        claude: '#model_claude_select',
        makersuite: '#model_google_select',
        vertexai: '#model_vertexai_select',
        custom: '#model_custom_select',
        azure_openai: '#azure_openai_model',
        openrouter: '#model_openrouter_select',
        ai21: '#model_ai21_select',
        mistralai: '#model_mistralai_select',
        cohere: '#model_cohere_select',
        perplexity: '#model_perplexity_select',
        groq: '#model_groq_select',
        chutes: '#model_chutes_select',
        siliconflow: '#model_siliconflow_select',
        minimax: '#model_minimax_select',
        electronhub: '#model_electronhub_select',
        nanogpt: '#model_nanogpt_select',
        deepseek: '#model_deepseek_select',
        aimlapi: '#model_aimlapi_select',
        xai: '#model_xai_select',
        pollinations: '#model_pollinations_select',
        cometapi: '#model_cometapi_select',
        moonshot: '#model_moonshot_select',
        fireworks: '#model_fireworks_select',
        workers_ai: '#model_workers_ai_select',
        zai: '#model_zai_select',
    };

    // The two menus beside the text box get readable group headings (15.3).
    const OPTION_GROUPS = [
        { before: '#option_toggle_AN', text: 'Tools' },
        { before: '#option_back_to_main', text: 'Chat' },
        { before: '#option_delete_mes', text: 'Message' },
    ];

    const ST_EVENTS = [
        'CHAT_CHANGED', 'CHAT_RENAMED', 'CHAT_CREATED',
        'MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED',
        'PERSONA_CHANGED', 'PERSONA_UPDATED',
        'CONNECTION_PROFILE_LOADED', 'CONNECTION_PROFILE_UPDATED',
        'CHATCOMPLETION_MODEL_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED', 'MAIN_API_CHANGED',
        'PRESET_CHANGED', 'OAI_PRESET_CHANGED_AFTER',
        'WORLDINFO_SETTINGS_UPDATED', 'WORLDINFO_UPDATED',
        'CHARACTER_EDITED', 'CHARACTER_RENAMED',
        'SETTINGS_LOADED', 'SETTINGS_UPDATED',
    ];

    // Shadow-root styles live here (pagekit puts page/layout.css into the
    // page, which cannot reach inside the shadow root).
    const SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            /* Explicit viewport size: at <=1000px SillyTavern fixes <body>, so
               <html> is 0px tall and inset: 0 would collapse the host. */
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5000;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', sans-serif);
            font-size: var(--mainFontSize, 15px);
            line-height: 1.35;
            color: var(--SmartThemeBodyColor);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button {
            font: inherit;
            color: inherit;
            background: none;
            border: 0;
            padding: 0;
            margin: 0;
            cursor: pointer;
        }
        button:focus-visible { outline: 1px solid var(--SmartThemeQuoteColor); outline-offset: 1px; }

        .rail {
            position: absolute;
            left: 0;
            top: 0;
            bottom: 0;
            width: var(--stdesk-layout-strip, 148px);
            display: flex;
            flex-direction: column;
            gap: 2px;
            padding: 6px;
            background-color: var(--SmartThemeBlurTintColor);
            border-right: 1px solid var(--SmartThemeBorderColor);
            overflow-y: auto;
            overflow-x: hidden;
            pointer-events: auto;
        }
        .row { position: relative; display: flex; align-items: center; border-radius: 7px; }
        .row-btn {
            display: flex;
            align-items: center;
            gap: 9px;
            width: 100%;
            min-height: 34px;
            padding: 5px 8px;
            border-radius: 7px;
            color: var(--SmartThemeBodyColor);
            text-align: left;
        }
        .row-btn:hover { box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .rail-find {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            min-height: 32px;
            padding: 4px 8px;
            margin-bottom: 4px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 7px;
            color: var(--SmartThemeBodyColor);
            text-align: left;
            opacity: 0.92;
        }
        .rail-find:hover { opacity: 1; box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .rail-find .row-name { opacity: 0.78; }
        .rail-foot {
            margin-top: auto;
            padding-top: 6px;
            border-top: 1px solid var(--SmartThemeBorderColor);
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .rail-util {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            min-height: 30px;
            padding: 4px 8px;
            border-radius: 7px;
            color: var(--SmartThemeBodyColor);
            text-align: left;
            opacity: 0.78;
        }
        .rail-util:hover { opacity: 1; box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .rail.collapsed .row-name { display: none; }
        .rail.collapsed .row-btn, .rail.collapsed .rail-find, .rail.collapsed .rail-util { justify-content: center; gap: 0; padding: 5px 0; }
        .rail.collapsed .row:hover .row-btn, .rail.collapsed .row.pinned .row-btn { padding-right: 0; }
        .rail.collapsed .row-pin { right: -1px; }
        .row-icon {
            width: 20px;
            min-width: 20px;
            height: 20px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 15px;
            color: var(--SmartThemeBodyColor);
        }
        .row-name {
            font-size: 13px;
            color: var(--SmartThemeBodyColor);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .row-pin {
            position: absolute;
            right: 2px;
            top: 50%;
            transform: translateY(-50%);
            width: 20px;
            height: 20px;
            border-radius: 5px;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            color: var(--SmartThemeBodyColor);
        }
        .row-pin i { font-size: 11px; }
        .row:hover .row-pin, .row.pinned .row-pin { opacity: 1; pointer-events: auto; }
        .row.pinned .row-pin { color: var(--SmartThemeQuoteColor); }
        .row:hover .row-btn, .row.pinned .row-btn { padding-right: 26px; }

        @media (max-width: 899px) {
            .row-name { display: none; }
            .row-btn, .rail-util { justify-content: center; gap: 0; padding: 5px 0; }
            .rail-find { justify-content: center; gap: 0; padding: 4px 0; }
            .row:hover .row-btn, .row.pinned .row-btn { padding-right: 0; }
            .row-pin { right: -1px; }
            .rail-collapse { display: none; }
        }

        .quick {
            position: absolute;
            top: 0;
            left: calc(var(--stdesk-layout-strip, 148px) + var(--stdesk-layout-dock, 0px));
            right: var(--stdesk-layout-right, 0px);
            height: 40px;
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 0 10px;
            background-color: var(--SmartThemeBlurTintColor);
            border-bottom: 1px solid var(--SmartThemeBorderColor);
            pointer-events: auto;
            overflow: hidden;
        }
        .quick.quick-standalone {
            top: var(--topBarBlockSize, 45px);
            left: 0;
            right: 0;
        }
        .quick.minimal {
            height: 30px;
            padding: 0 8px;
            gap: 6px;
            background-color: color-mix(in srgb, var(--SmartThemeBlurTintColor) 78%, transparent);
            backdrop-filter: blur(8px);
        }
        .quick.minimal .quick-char { font-size: 13px; }
        .quick.minimal .quick-chat { display: none; }
        .quick.minimal .chip { height: 22px; padding: 0 7px; font-size: 11.5px; border-radius: 11px; }
        .quick.minimal .chip .chip-ico { width: 14px; height: 14px; border-radius: 3px; }
        .quick.minimal .mode-seg { height: 22px; }
        .quick.minimal .mode-seg-btn { height: 18px; padding: 0 6px; font-size: 11px; }
        .quick-who { display: flex; align-items: baseline; gap: 7px; min-width: 0; flex: 0 1 auto; }
        .quick-char {
            font-weight: 600;
            color: var(--SmartThemeBodyColor);
            white-space: nowrap;
            max-width: clamp(80px, 22%, 180px);
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .quick-chat {
            color: var(--SmartThemeBodyColor);
            opacity: 0.7;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 170px;
        }
        .quick-chips { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1 1 auto; overflow: hidden; }
        .chip {
            position: relative;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            max-width: 175px;
            height: 26px;
            padding: 0 9px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 13px;
            color: var(--SmartThemeBodyColor);
            font-size: 12.5px;
            white-space: nowrap;
            flex: 0 0 auto;
            overflow: hidden;
        }
        .chip.chip-overflowed { display: none !important; }
        .chip:hover { box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .chip i { width: 13px; font-size: 11px; opacity: 0.8; flex: 0 0 auto; }
        .chip .chip-ico { width: 16px; height: 16px; border-radius: 4px; object-fit: cover; flex: 0 0 auto; }
        .chip .chip-text { overflow: hidden; text-overflow: ellipsis; }
        .chip-context { padding-bottom: 1px; }
        .ctx-meter {
            position: absolute;
            left: 8px;
            right: 8px;
            bottom: 1px;
            height: 2px;
            border-radius: 2px;
            background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 18%, transparent);
            overflow: hidden;
            pointer-events: none;
        }
        .ctx-meter-fill { height: 100%; width: 0%; background: #4ec98b; transition: width 180ms ease; }
        .ctx-meter-fill.warn { background: #e1a824; }
        .ctx-meter-fill.high { background: #e15241; }
        .quick-more {
            flex: 0 0 auto;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 26px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 13px;
            color: var(--SmartThemeBodyColor);
            font-size: 12px;
            opacity: 0.88;
        }
        .quick-more:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor); color: var(--SmartThemeQuoteColor); }
        .mode-seg {
            flex: 0 0 auto;
            display: inline-flex;
            align-items: center;
            height: 26px;
            padding: 2px;
            gap: 1px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 13px;
            background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent);
        }
        .mode-seg-btn {
            height: 20px;
            padding: 0 7px;
            border-radius: 10px;
            font-size: 11.5px;
            font-weight: 600;
            color: var(--SmartThemeBodyColor);
            opacity: 0.72;
            white-space: nowrap;
            transition: background-color 110ms ease, color 110ms ease, opacity 110ms ease;
        }
        .mode-seg-btn:hover { opacity: 1; }
        .mode-seg-btn.active {
            opacity: 1;
            background-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 26%, var(--SmartThemeBlurTintColor, #1a1c24));
            color: var(--SmartThemeBodyColor);
            box-shadow: inset 0 0 0 1px var(--SmartThemeQuoteColor, #e18a24);
        }

        .menu {
            position: absolute;
            min-width: 220px;
            max-width: min(420px, calc(100vw - 20px));
            max-height: min(60vh, 460px);
            display: flex;
            flex-direction: column;
            padding: 5px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 9px;
            background-color: var(--SmartThemeBlurTintColor);
            color: var(--SmartThemeBodyColor);
            box-shadow: 0 8px 24px var(--SmartThemeShadowColor);
            pointer-events: auto;
            z-index: 10;
        }
        .menu-search-wrap {
            padding: 2px 2px 5px;
            border-bottom: 1px solid var(--SmartThemeBorderColor);
            margin-bottom: 4px;
            flex: 0 0 auto;
        }
        .menu-search {
            width: 100%;
            padding: 5px 8px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 6px;
            background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent);
            color: var(--SmartThemeBodyColor);
            font: inherit;
            font-size: 12.5px;
            outline: none;
        }
        .menu-search:focus { border-color: var(--SmartThemeQuoteColor); }
        .menu-list { overflow-y: auto; flex: 1 1 auto; min-height: 0; }
        .menu-item {
            display: flex;
            align-items: center;
            gap: 6px;
            width: 100%;
            padding: 6px 8px;
            border-radius: 6px;
            color: var(--SmartThemeBodyColor);
            font-size: 13px;
            text-align: left;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .menu-item::before { content: ''; width: 12px; flex: 0 0 auto; }
        .menu-item.active::before { content: '\\2713'; color: var(--SmartThemeQuoteColor); }
        .menu-item:hover, .menu-item.kb-active { box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 10%, transparent); }
        .menu-item.active { color: var(--SmartThemeQuoteColor); font-weight: 600; }
        .menu-empty { padding: 8px; opacity: 0.7; font-size: 12.5px; }

        .zen-exit {
            position: fixed;
            top: 10px;
            right: 14px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 5px 11px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 999px;
            background-color: var(--SmartThemeBlurTintColor);
            color: var(--SmartThemeBodyColor);
            font-size: 12px;
            opacity: 0.35;
            transition: opacity 150ms ease;
            pointer-events: auto;
            z-index: 30;
        }
        .zen-exit:hover, .zen-exit:focus-visible { opacity: 1; border-color: var(--SmartThemeQuoteColor); color: var(--SmartThemeQuoteColor); }

        .inspector-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.45);
            display: flex;
            align-items: flex-start;
            justify-content: center;
            padding: min(8vh, 60px) 14px 14px;
            pointer-events: auto;
            z-index: 40;
        }
        .inspector-dialog {
            width: min(680px, 100%);
            max-height: min(80vh, 620px);
            display: flex;
            flex-direction: column;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 11px;
            background-color: var(--SmartThemeBlurTintColor);
            color: var(--SmartThemeBodyColor);
            box-shadow: 0 14px 38px var(--SmartThemeShadowColor);
            overflow: hidden;
        }
        .insp-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 10px 14px;
            border-bottom: 1px solid var(--SmartThemeBorderColor);
        }
        .insp-title { font-weight: 700; font-size: 14.5px; display: inline-flex; align-items: center; gap: 8px; }
        .insp-close {
            width: 26px; height: 26px; border-radius: 6px;
            display: inline-flex; align-items: center; justify-content: center; opacity: 0.78;
        }
        .insp-close:hover { opacity: 1; box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); }
        .insp-summary {
            padding: 10px 14px;
            border-bottom: 1px solid var(--SmartThemeBorderColor);
            display: flex;
            flex-direction: column;
            gap: 6px;
            font-size: 12.5px;
        }
        .insp-bar-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .insp-bar { height: 7px; border-radius: 999px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, transparent); overflow: hidden; }
        .insp-bar-fill { height: 100%; background: #4ec98b; }
        .insp-bar-fill.warn { background: #e1a824; }
        .insp-bar-fill.high { background: #e15241; }
        .insp-controls { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; opacity: 0.85; font-size: 12px; }
        .insp-filter {
            padding: 2px 9px; border-radius: 999px; border: 1px solid var(--SmartThemeBorderColor); font-size: 11.5px;
        }
        .insp-filter.active { border-color: var(--SmartThemeQuoteColor); color: var(--SmartThemeQuoteColor); }
        .insp-list { flex: 1 1 auto; overflow-y: auto; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
        .insp-row {
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 7px;
            padding: 6px 9px;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .insp-row.disabled { opacity: 0.55; }
        .insp-row-top { display: flex; align-items: center; gap: 8px; }
        .insp-role {
            font-size: 10px; font-weight: 700; text-transform: uppercase;
            padding: 1px 5px; border-radius: 4px; border: 1px solid var(--SmartThemeBorderColor); opacity: 0.85; flex: 0 0 auto;
        }
        .insp-name { flex: 1 1 auto; min-width: 0; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .insp-tok { font-size: 12px; opacity: 0.82; white-space: nowrap; flex: 0 0 auto; }
        .insp-jump {
            font-size: 11px; padding: 2px 7px; border-radius: 5px; border: 1px solid var(--SmartThemeBorderColor); opacity: 0.82; flex: 0 0 auto;
        }
        .insp-jump:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor); color: var(--SmartThemeQuoteColor); }
        .insp-share { height: 3px; border-radius: 3px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 12%, transparent); overflow: hidden; }
        .insp-share > span { display: block; height: 100%; background: var(--SmartThemeQuoteColor, #e18a24); }
        .insp-snippet {
            font-size: 11.5px; opacity: 0.72; white-space: pre-wrap; max-height: 76px; overflow-y: auto;
            padding-top: 3px; border-top: 1px dashed var(--SmartThemeBorderColor);
        }
        .insp-foot {
            padding: 7px 14px;
            border-top: 1px solid var(--SmartThemeBorderColor);
            font-size: 12px;
            opacity: 0.8;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }

        .resize-handle {
            position: absolute;
            top: var(--stdesk-quick-h, 40px);
            bottom: 0;
            width: 9px;
            cursor: ew-resize;
            pointer-events: auto;
            z-index: 20;
        }
        .resize-handle.no-quick { top: 0; }
        .resize-handle:hover { background-color: var(--SmartThemeQuoteColor); opacity: 0.35; }
        .resize-handle.left { left: calc(var(--stdesk-layout-strip, 148px) + var(--stdesk-layout-dock, 0px) - 4px); }
        .resize-handle.right { right: calc(var(--stdesk-layout-right, 0px) - 4px); }

        .scroll-end {
            position: absolute;
            right: calc(var(--stdesk-layout-right, 0px) + 20px);
            bottom: calc(var(--stdesk-form-h, 152px) + 16px);
            width: 34px;
            height: 34px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 1px solid var(--SmartThemeBorderColor);
            background-color: var(--SmartThemeBlurTintColor);
            color: var(--SmartThemeBodyColor);
            box-shadow: 0 4px 12px var(--SmartThemeShadowColor);
            pointer-events: auto;
            z-index: 15;
        }
        .scroll-end:hover { color: var(--SmartThemeQuoteColor); }
    `;

    // ---- state ----
    let on = false;
    let showStrip = true;
    let showQuick = true;
    let allowCustomCss = false;
    let railCollapsed = false;
    let zenMode = false;
    let quickPrefs = { minimal: false, hiddenChips: [] };
    let completionMode = 'all';
    let lastTextApi = 'textgenerationwebui';
    let modeApplyingApi = false;
    let host = null;
    let root = null;
    let ui = null;
    let built = false;
    let leftKey = null;          // drawer shown on the left (or about to open there)
    let pinnedKey = null;        // drawer pinned on the right
    let pinnedEl = null;
    let dockWidth = DEFAULT_W;
    let rightWidth = DEFAULT_W;
    let menuKind = '';
    let menuChip = null;
    let menuFilter = '';
    let menuEntries = [];
    let menuKbIdx = -1;
    let inspectorOpen = false;
    let inspectorOnlyEnabled = true;
    let internalDepth = 0;
    let pendingKey = null;       // a drawer SillyTavern opens after its 125ms delay
    let pendingUntil = 0;
    let drag = null;
    let chatEl = null;
    let formEl = null;
    let formObs = null;
    let personasMod = null;
    let personasLoading = null;
    let openaiMod = null;
    let openaiLoading = null;
    let stEventsAttached = false;
    let ctxTimer = null;
    let optionsObs = null;
    let pinRetryTimer = null;
    let chatBindTimer = null;
    let quickLayoutRaf = 0;
    let stashedTipEl = null;

    const docListeners = [];
    const winListeners = [];
    const stSubs = [];

    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const panelByKey = key => PANELS.find(p => p.key === key) || null;

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function readWidth(key) {
        try {
            const v = Number(localStorage.getItem(key));
            if (Number.isFinite(v) && v >= MIN_W && v <= MAX_W) return Math.round(v);
        } catch { /* storage off */ }
        return DEFAULT_W;
    }
    function saveWidth(key, w) {
        try { localStorage.setItem(key, String(Math.round(w))); } catch { /* storage off */ }
    }

    // ---- conflicts (15.5) ----
    function pinCheckboxChecked(sel) {
        const el = document.querySelector(sel);
        return !!(el && el.checked);
    }
    function nativePinned() {
        if (pinCheckboxChecked('#rm_button_panel_pin') || pinCheckboxChecked('#lm_button_panel_pin') || pinCheckboxChecked('#WI_panel_pin')) return true;
        const ctx = getCtx();
        const as = ctx?.accountStorage;
        if (as && typeof as.getItem === 'function') {
            for (const k of ['NavLockOn', 'LNavLockOn', 'WINavLockOn']) {
                let v = null;
                try { v = as.getItem(k); } catch { /* none */ }
                if (v === 'true' || v === true) return true;
            }
        }
        return !!document.querySelector('#top-settings-holder .drawer-content.pinnedOpen:not(.stdesk-layout-pinned)');
    }
    function findConflict(cfgOverride) {
        const ctx = getCtx();
        if (!ctx) return '';
        const pu = ctx.powerUserSettings || {};
        const allowCss = cfgOverride && typeof cfgOverride === 'object' && 'allowCustomCss' in cfgOverride
            ? cfgOverride.allowCustomCss === true
            : allowCustomCss;
        if (/moonlit\s*echoes/i.test(String(pu.theme || ''))) return 'Moonlit Echoes changes the page layout';
        if (ctx.extensionSettings?.['Guinevere-UI-Extension']?.enabled === true) return 'the Guinevere UI extension changes the page layout';
        if (document.body.classList.contains('seeker')) return 'seeker mode changes the page layout';
        if (pu.movingUI) return 'movable UI is on';
        if (nativePinned()) return 'native pinned panels are in use';
        if (!allowCss && String(pu.custom_css || '').trim() && pu.custom_css_enabled !== false) return 'custom CSS is on';
        if (pu.waifuMode) return 'visual novel mode is on';
        return '';
    }

    // ---- small helpers ----
    function internal(fn) {
        internalDepth++;
        try { return fn(); } finally { internalDepth--; }
    }
    function drawerElOf(panel) {
        return panel ? document.querySelector(panel.drawer) : null;
    }
    function toggleOf(panel) {
        const drawer = drawerElOf(panel);
        return drawer?.closest('.drawer')?.querySelector('.drawer-toggle') || null;
    }

    // ---- dock / pin state on <body> ----
    let autoHideChrome = false;
    let cancelActiveDrag = null;
    function clampDrawerWidths() {
        const vw = window.innerWidth || 1280;
        const stripW = (!showStrip || zenMode || autoHideChrome) ? 0 : (railCollapsed ? 48 : 148);
        const minChat = 280;
        const budget = Math.max(MIN_W, vw - stripW - minChat);
        if (leftKey && pinnedKey) {
            if (dockWidth + rightWidth > budget) {
                const half = Math.max(MIN_W, Math.floor(budget / 2));
                dockWidth = Math.min(dockWidth, Math.max(MIN_W, budget - Math.min(rightWidth, half)));
                rightWidth = Math.min(rightWidth, Math.max(MIN_W, budget - dockWidth));
            }
        } else if (leftKey) {
            dockWidth = Math.min(dockWidth, Math.max(MIN_W, budget));
        } else if (pinnedKey) {
            rightWidth = Math.min(rightWidth, Math.max(MIN_W, budget));
        }
        if (leftKey && on && showStrip) document.body.style.setProperty('--stdesk-layout-dock', Math.round(dockWidth) + 'px');
        if (pinnedKey && on && showStrip) document.body.style.setProperty('--stdesk-layout-right', Math.round(rightWidth) + 'px');
    }
    function syncChromeVisibility() {
        if (!ui) return;
        const hidden = zenMode || autoHideChrome;
        ui.rail.hidden = hidden || !showStrip;
        ui.quick.hidden = hidden || !showQuick;
        ui.leftHandle.hidden = hidden || !leftKey || !showStrip;
        ui.rightHandle.hidden = hidden || !pinnedKey || !showStrip;
        ui.zenExit.hidden = !zenMode;
    }
    function applyDock() {
        if (!on || !showStrip) return;
        clampDrawerWidths();
        document.body.style.setProperty('--stdesk-layout-dock', Math.round(dockWidth) + 'px');
        syncChromeVisibility();
        scheduleQuickLayout();
    }
    function clearDock() {
        document.body.style.removeProperty('--stdesk-layout-dock');
        if (ui) ui.leftHandle.hidden = true;
        scheduleQuickLayout();
    }
    function applyRight() {
        if (!on || !showStrip) return;
        clampDrawerWidths();
        document.body.style.setProperty('--stdesk-layout-right', Math.round(rightWidth) + 'px');
        syncChromeVisibility();
        scheduleQuickLayout();
    }
    function clearRight() {
        document.body.style.removeProperty('--stdesk-layout-right');
        if (ui) ui.rightHandle.hidden = true;
        scheduleQuickLayout();
    }
    function readCollapsed() {
        try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
    }
    function setRailCollapsed(collapsed) {
        railCollapsed = Boolean(collapsed);
        try { localStorage.setItem(COLLAPSE_KEY, railCollapsed ? '1' : '0'); } catch { /* none */ }
        document.body.classList.toggle(COLLAPSED_CLASS, Boolean(on && showStrip && railCollapsed));
        if (ui) {
            ui.rail.classList.toggle('collapsed', railCollapsed);
            const ic = ui.railCollapse.querySelector('i');
            if (ic) ic.className = 'row-icon fa-solid ' + (railCollapsed ? 'fa-angles-right' : 'fa-angles-left');
            ui.railCollapse.title = railCollapsed ? 'Expand strip' : 'Collapse strip';
            ui.railCollapse.setAttribute('aria-label', railCollapsed ? 'Expand panel strip' : 'Collapse panel strip');
            const nm = ui.railCollapse.querySelector('.row-name');
            if (nm) nm.textContent = railCollapsed ? 'Expand' : 'Collapse';
        }
        clampDrawerWidths();
        scheduleQuickLayout();
    }
    function setZenMode(next) {
        zenMode = Boolean(next);
        document.body.classList.toggle(ZEN_CLASS, Boolean(on && zenMode));
        syncChromeVisibility();
        if (zenMode) closeMenu();
        if (!zenMode && !autoHideChrome) scheduleQuickLayout();
    }
    function updatePinButtons() {
        if (!ui) return;
        for (const [key, row] of Object.entries(ui.rows)) {
            row.classList.toggle('pinned', key === pinnedKey);
            const pin = row.querySelector('.row-pin');
            if (pin) pin.title = key === pinnedKey ? 'Unpin' : 'Pin on the right';
        }
    }

    // ---- drawers ----
    function openPanel(key) {
        if (!on) return;
        if (pinnedKey === key) return;
        const panel = panelByKey(key);
        const drawer = drawerElOf(panel);
        const toggle = toggleOf(panel);
        if (!drawer || !toggle) return;
        if (drawer.classList.contains('stdesk-int-peek')) {
            try { kit.parts.intuitive?.hideEdge?.(true); } catch { /* ok */ }
        }
        const wasOpen = drawer.classList.contains('openDrawer');
        internal(() => toggle.click());
        if (wasOpen) {
            leftKey = null;
            pendingKey = null;
            pendingUntil = 0;
            clearDock();
        } else {
            leftKey = key;
            // SillyTavern closes the previous drawer first and opens this one
            // 125ms later; keep the room reserved until it shows up.
            pendingKey = key;
            pendingUntil = Date.now() + 500;
            applyDock();
        }
    }

    function removePinnedClasses(drawer, key) {
        if (drawer) {
            drawer.classList.remove('stdesk-layout-pinned');
            drawer.classList.remove('pinnedOpen');
        }
        const toggle = key ? toggleOf(panelByKey(key)) : null;
        if (toggle) toggle.classList.remove('drawerPinnedOpen');
    }

    function pinDrawer(key, drawer) {
        if (!on || !drawer || !drawer.classList.contains('openDrawer')) return;
        pendingKey = null;
        pendingUntil = 0;
        // Only one drawer on the right: an older pinned one goes back to being
        // the left drawer.
        if (pinnedKey && pinnedKey !== key) {
            const oldKey = pinnedKey;
            const oldEl = pinnedEl;
            removePinnedClasses(oldEl, oldKey);
            pinnedKey = null;
            pinnedEl = null;
            clearRight();
            if (oldEl && oldEl.isConnected && oldEl.classList.contains('openDrawer')) {
                leftKey = oldKey;
                applyDock();
            }
        }
        if (leftKey === key) {
            leftKey = null;
            clearDock();
        }
        drawer.classList.add('pinnedOpen', 'stdesk-layout-pinned');
        const toggle = toggleOf(panelByKey(key));
        if (toggle) toggle.classList.add('drawerPinnedOpen');
        pinnedKey = key;
        pinnedEl = drawer;
        applyRight();
        updatePinButtons();
    }

    function unpinDrawer() {
        if (!pinnedKey) return;
        pendingKey = null;
        pendingUntil = 0;
        const key = pinnedKey;
        const drawer = pinnedEl;
        removePinnedClasses(drawer, key);
        pinnedKey = null;
        pinnedEl = null;
        clearRight();
        updatePinButtons();
        if (drawer && drawer.isConnected && drawer.classList.contains('openDrawer')) {
            // One open at a time again: close any other left drawer so this
            // one can take the left side.
            for (const p of PANELS) {
                if (p.key === key) continue;
                const other = drawerElOf(p);
                if (!other || !other.classList.contains('openDrawer')) continue;
                if (other.classList.contains('stdesk-layout-pinned')) continue;
                const t = toggleOf(p);
                if (t) internal(() => t.click());
            }
            leftKey = key;
            applyDock();
        } else {
            leftKey = null;
            clearDock();
        }
    }

    function onRowButton(key) {
        if (!on) return;
        closeMenu();
        if (pinnedKey === key) return;
        openPanel(key);
    }

    function onRowPin(key) {
        if (!on) return;
        closeMenu();
        if (pinnedKey === key) { unpinDrawer(); return; }
        const panel = panelByKey(key);
        const drawer = drawerElOf(panel);
        if (!drawer) return;
        if (drawer.classList.contains('openDrawer') && !(pinnedKey && pinnedEl === drawer)) {
            pinDrawer(key, drawer);
            return;
        }
        const toggle = toggleOf(panel);
        if (!toggle) return;
        const wasOpen = drawer.classList.contains('openDrawer');
        internal(() => toggle.click());
        if (drawer.classList.contains('openDrawer') && !wasOpen) {
            pinDrawer(key, drawer);
        } else if (!wasOpen) {
            // SillyTavern waits for another drawer to close first.
            if (pinRetryTimer) clearTimeout(pinRetryTimer);
            pinRetryTimer = setTimeout(() => {
                pinRetryTimer = null;
                if (!on) return;
                if (drawer.classList.contains('openDrawer')) pinDrawer(key, drawer);
            }, 200);
        }
    }

    // Adopt what SillyTavern's own drawer code did (outside clicks auto-close
    // open drawers, .drawer-opener opens one, etc.).
    function syncFromDom() {
        if (!on || !showStrip) return;
        // A drawer that SillyTavern is about to open after its own 125ms delay:
        // keep the room reserved, and do not treat the gap as "all closed".
        if (pendingKey) {
            const pd = drawerElOf(panelByKey(pendingKey));
            if (pd && pd.classList.contains('openDrawer')) {
                pendingKey = null;
                pendingUntil = 0;
            } else if (Date.now() < pendingUntil) {
                return;
            } else {
                pendingKey = null;
                pendingUntil = 0;
            }
        }
        // Pinned drawer closed or replaced by SillyTavern?
        if (pinnedKey) {
            if (!pinnedEl || !pinnedEl.isConnected || !pinnedEl.classList.contains('stdesk-layout-pinned')) {
                if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
                pinnedKey = null;
                pinnedEl = null;
                clearRight();
                updatePinButtons();
            }
        }
        let openLeft = null;
        for (const p of PANELS) {
            if (p.key === pinnedKey) continue;
            const d = drawerElOf(p);
            if (d && d.classList.contains('openDrawer') && !d.classList.contains('stdesk-layout-pinned') && !d.classList.contains('stdesk-int-peek')) {
                openLeft = p;
                break;
            }
        }
        if (openLeft) {
            leftKey = openLeft.key;
            if (!document.body.style.getPropertyValue('--stdesk-layout-dock') || Math.round(parseFloat(document.body.style.getPropertyValue('--stdesk-layout-dock'))) !== Math.round(dockWidth)) {
                applyDock();
            } else {
                syncChromeVisibility();
            }
        } else {
            leftKey = null;
            clearDock();
        }
        syncChromeVisibility();
    }

    // ---- drag ----
    function startDrag(side) {
        return e => {
            if (e.button !== 0) return;
            e.preventDefault();
            if (cancelActiveDrag) cancelActiveDrag();
            const startX = e.clientX;
            const startW = side === 'left' ? dockWidth : rightWidth;
            drag = { side, startX, startW };
            const move = ev => {
                if (!drag || drag.side !== side) return;
                const delta = ev.clientX - startX;
                const vw = window.innerWidth || 1280;
                const stripW = (!showStrip || zenMode || autoHideChrome) ? 0 : (railCollapsed ? 48 : 148);
                const otherW = side === 'left' ? (pinnedKey ? rightWidth : 0) : (leftKey ? dockWidth : 0);
                const dynMax = Math.max(MIN_W, Math.min(MAX_W, vw - stripW - otherW - 280));
                const w = Math.round(clamp(side === 'left' ? startW + delta : startW - delta, MIN_W, dynMax));
                if (side === 'left') {
                    dockWidth = w;
                    if (leftKey) document.body.style.setProperty('--stdesk-layout-dock', w + 'px');
                    saveWidth(DOCK_KEY, w);
                } else {
                    rightWidth = w;
                    if (pinnedKey) document.body.style.setProperty('--stdesk-layout-right', w + 'px');
                    saveWidth(RIGHT_KEY, w);
                }
            };
            const up = () => {
                drag = null;
                cancelActiveDrag = null;
                window.removeEventListener('mousemove', move, true);
                window.removeEventListener('mouseup', up, true);
                window.removeEventListener('blur', up);
            };
            cancelActiveDrag = up;
            window.addEventListener('mousemove', move, true);
            window.addEventListener('mouseup', up, true);
            window.addEventListener('blur', up);
        };
    }

    // ---- quick bar ----
    function setChip(key, text) {
        const c = ui?.chips?.[key];
        if (!c) return;
        const t = String(text == null ? '' : text);
        if (c.text.textContent !== t) c.text.textContent = t;
    }
    function updatePresetChipIcon(ctx, presetName) {
        const c = ui?.chips?.preset;
        if (!c || !c.btn) return;
        const api = activeMainApi(ctx);
        const kind = api === 'koboldhorde' ? 'kobold' : api;
        const url = kit.parts.presets?.getIconUrl?.(kind, presetName) || null;
        const fa = c.btn.querySelector('i');
        let img = c.btn.querySelector('img.chip-ico');
        if (url) {
            if (!img) {
                img = document.createElement('img');
                img.className = 'chip-ico';
                img.alt = '';
                c.btn.insertBefore(img, c.text);
            }
            if (img.src !== url) img.src = url;
            img.hidden = false;
            if (fa) fa.hidden = true;
        } else {
            if (img) img.hidden = true;
            if (fa) fa.hidden = false;
        }
    }
    function setQuickText(el, text) {
        if (!el) return;
        const t = String(text == null ? '' : text);
        if (el.textContent !== t) el.textContent = t;
    }

    function loadPersonas() {
        if (personasMod) return Promise.resolve(personasMod);
        if (personasLoading) return personasLoading;
        personasLoading = import('/scripts/personas.js')
            .then(m => {
                personasMod = m;
                personasLoading = null;
                if (on) refresh();
                return m;
            })
            .catch(() => { personasLoading = null; return null; });
        return personasLoading;
    }

    function connectionManager(ctx) {
        const cm = ctx?.extensionSettings?.connectionManager;
        return cm && Array.isArray(cm.profiles) ? cm : null;
    }
    function connectionLabel(ctx) {
        const cm = connectionManager(ctx);
        if (!cm) return 'Connection';
        // SillyTavern commits selectedProfile only after it applies the profile
        // (and its connection check), so this is the connection actually in use.
        const sel = document.querySelector('#connection_profiles');
        const id = cm.selectedProfile || (sel && sel.value) || '';
        const profile = id ? cm.profiles.find(p => p.id === id) : null;
        return profile?.name || 'No profile';
    }
    function loadOpenAI() {
        if (openaiMod) return Promise.resolve(openaiMod);
        if (openaiLoading) return openaiLoading;
        openaiLoading = import('/scripts/openai.js')
            .then(m => {
                openaiMod = m;
                openaiLoading = null;
                if (on) {
                    refreshContextChip();
                    if (inspectorOpen) renderInspector();
                }
                return m;
            })
            .catch(() => { openaiLoading = null; return null; });
        return openaiLoading;
    }

    function fmtTok(n) {
        const v = Number(n) || 0;
        if (v >= 10000) return `${(v / 1000).toFixed(1)}k`;
        if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
        return String(Math.round(v));
    }

    function readQuickPrefs() {
        try {
            const raw = JSON.parse(localStorage.getItem(QUICK_PREFS_KEY) || 'null');
            const minimal = raw?.minimal === true;
            const hiddenChips = Array.isArray(raw?.hiddenChips)
                ? raw.hiddenChips.filter(k => ALL_QUICK_CHIPS.includes(k))
                : [];
            return { minimal, hiddenChips };
        } catch {
            return { minimal: false, hiddenChips: [] };
        }
    }

    function applyQuickPrefs() {
        const hiddenSet = new Set(quickPrefs.hiddenChips || []);
        document.body.classList.toggle('stdesk-quick-minimal', Boolean(quickPrefs.minimal));
        if (ui) {
            ui.quick.classList.toggle('minimal', Boolean(quickPrefs.minimal));
            if (ui.modeSeg) ui.modeSeg.hidden = hiddenSet.has('mode');
            for (const [k, c] of Object.entries(ui.chips)) {
                c.btn.hidden = hiddenSet.has(k);
            }
        }
        scheduleQuickLayout();
    }

    function setQuickPrefs(patch) {
        if (patch && typeof patch === 'object') {
            if (typeof patch.minimal === 'boolean') quickPrefs.minimal = patch.minimal;
            if (Array.isArray(patch.hiddenChips)) {
                quickPrefs.hiddenChips = [...new Set(patch.hiddenChips.filter(k => ALL_QUICK_CHIPS.includes(k)))];
            }
            try { localStorage.setItem(QUICK_PREFS_KEY, JSON.stringify(quickPrefs)); } catch { /* ignore */ }
        }
        applyQuickPrefs();
        return { minimal: quickPrefs.minimal, hiddenChips: [...quickPrefs.hiddenChips] };
    }

    function activeMainApi(ctx) {
        return String(ctx?.mainApi || document.querySelector('#main_api')?.value || 'openai');
    }

    function activePresetSelect(ctx) {
        const api = activeMainApi(ctx);
        if (api === 'textgenerationwebui') return document.querySelector('#settings_preset_textgenerationwebui');
        if (api === 'novel') return document.querySelector('#settings_preset_novel');
        if (api === 'kobold' || api === 'koboldhorde') return document.querySelector('#settings_preset');
        return document.querySelector('#settings_preset_openai');
    }

    function syncMainApiOptions(mode) {
        const sel = document.querySelector('#main_api');
        if (!sel) return;
        const CM = window.__stDesktopCompletionMode;
        const m = CM ? CM.cleanCompletionMode(mode) : 'all';
        for (const opt of sel.options) {
            if (m === 'all') {
                opt.hidden = false;
            } else {
                const allowed = CM ? CM.isApiOptionAllowed(opt.value, m) : true;
                opt.hidden = !allowed && !opt.selected;
            }
        }
    }

    function switchMainApiForMode(mode) {
        const sel = document.querySelector('#main_api');
        if (!sel) return;
        const cur = String(sel.value || '');
        if (cur && cur !== 'openai') lastTextApi = cur;
        let next = '';
        if (mode === 'chat' && cur !== 'openai') next = 'openai';
        else if (mode === 'text' && cur === 'openai') next = lastTextApi || 'textgenerationwebui';
        if (!next || ![...sel.options].some(o => o.value === next)) return;
        modeApplyingApi = true;
        try {
            for (const o of sel.options) o.hidden = false;
            sel.value = next;
            const jq = window.jQuery || window.$;
            let done = false;
            if (typeof jq === 'function') {
                try { jq(sel).val(next).trigger('change'); done = true; } catch { done = false; }
            }
            if (!done) {
                try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
            }
        } finally {
            setTimeout(() => { modeApplyingApi = false; }, 120);
        }
    }

    function applyCompletionMode(rawMode, { syncApi = false } = {}) {
        const CM = window.__stDesktopCompletionMode;
        completionMode = CM ? CM.cleanCompletionMode(rawMode) : (rawMode === 'chat' || rawMode === 'text' ? rawMode : 'all');
        if (syncApi && completionMode !== 'all') switchMainApiForMode(completionMode);
        document.body.classList.toggle('stdesk-mode-chat', completionMode === 'chat');
        document.body.classList.toggle('stdesk-mode-text', completionMode === 'text');
        syncMainApiOptions(completionMode);
        if (ui?.modeBtns) {
            for (const [m, b] of Object.entries(ui.modeBtns)) {
                const isAct = m === completionMode;
                b.classList.toggle('active', isAct);
                b.setAttribute('aria-pressed', String(isAct));
            }
        }
        if (on && showQuick) refresh();
    }

    async function setCompletionModeFromUi(mode) {
        closeMenu();
        applyCompletionMode(mode, { syncApi: true });
        try { await window.__stDesktopCompletion?.setMode?.(completionMode); } catch { /* ignore */ }
        return completionMode;
    }

    function contextSummary(ctx) {
        const api = activeMainApi(ctx);
        const isChat = api === 'openai';
        const oai = openaiMod?.oai_settings || ctx?.chatCompletionSettings || null;
        const pmgr = openaiMod?.promptManager || null;
        let used = 0;
        let counts = null;
        if (isChat) {
            try {
                counts = pmgr?.tokenHandler?.getCounts?.() || null;
                const tot = Number(pmgr?.tokenHandler?.getTotal?.());
                if (Number.isFinite(tot) && tot > 0) used = tot;
                else if (counts && typeof counts === 'object') {
                    for (const v of Object.values(counts)) {
                        const n = Number(v);
                        if (Number.isFinite(n) && n > 0) used += n;
                    }
                }
            } catch { /* read-only */ }
            if (!used) {
                const headerEl = document.querySelector('#completion_prompt_manager .completion_prompt_manager_header > :last-child');
                const m = headerEl && /(\d[\d,]*)/.exec(headerEl.textContent || '');
                if (m) used = Number(m[1].replace(/,/g, '')) || 0;
            }
        }
        const maxCtx = isChat
            ? Number(oai?.openai_max_context || ctx?.maxContext || document.querySelector('#openai_max_context')?.value || 0)
            : Number(document.querySelector('#max_context')?.value || ctx?.maxContext || 0);
        const maxReply = isChat
            ? Number(oai?.openai_max_tokens || document.querySelector('#openai_max_tokens')?.value || 0)
            : Number(document.querySelector('#amount_gen')?.value || 0);
        const pct = maxCtx > 0 ? Math.min(100, Math.round((used / maxCtx) * 100)) : 0;
        return { used, maxCtx, maxReply, pct, counts, pmgr, oai };
    }

    function refreshContextChip() {
        if (!ui || !ui.chips.context) return;
        const ctx = getCtx();
        const { used, maxCtx, pct } = contextSummary(ctx);
        const label = maxCtx > 0
            ? (used > 0 ? `${fmtTok(used)} / ${fmtTok(maxCtx)}` : `0 / ${fmtTok(maxCtx)}`)
            : (used > 0 ? `${fmtTok(used)} tok` : 'Context');
        setChip('context', label);
        ui.chips.context.btn.title = maxCtx > 0
            ? `Context budget: ${used.toLocaleString()} / ${maxCtx.toLocaleString()} tokens (${pct}%) — click to inspect`
            : 'Context & prompt breakdown — click to inspect';
        if (ui.ctxFill) {
            ui.ctxFill.style.width = `${pct}%`;
            ui.ctxFill.classList.toggle('warn', pct >= 70 && pct < 90);
            ui.ctxFill.classList.toggle('high', pct >= 90);
        }
    }

    function modelSelect(ctx) {
        const api = activeMainApi(ctx);
        if (api === 'openai') {
            const source = String(ctx?.chatCompletionSettings?.chat_completion_source || document.querySelector('#chat_completion_source')?.value || '');
            const selector = MODEL_SELECTS[source];
            const direct = selector ? document.querySelector(selector) : null;
            if (direct && direct.options && direct.options.length > 0) return direct;
        }
        // Dynamic fallback for Text Completion or newly added SillyTavern sources.
        const block = document.querySelector('#rm_api_block');
        if (block) {
            const selects = block.querySelectorAll('select');
            for (const s of selects) {
                if (api !== 'openai' && s.closest('#openai_api')) continue;
                if (!/model/i.test(s.id || s.name || '')) continue;
                if (!s.options || !s.options.length) continue;
                const cs = getComputedStyle(s);
                if (cs.display !== 'none' && cs.visibility !== 'hidden' && s.offsetParent !== null) return s;
            }
        }
        return null;
    }
    function modelLabel(ctx) {
        const api = activeMainApi(ctx);
        if (api === 'openai') {
            try {
                const m = ctx.getChatCompletionModel?.();
                if (m) return String(m);
            } catch { /* none */ }
        }
        const select = modelSelect(ctx);
        const opt = select?.selectedOptions?.[0];
        if (opt && (opt.textContent.trim() || opt.value)) return opt.textContent.trim() || opt.value;
        if (api === 'textgenerationwebui') {
            const tg = document.querySelector('#textgen_type')?.selectedOptions?.[0]?.textContent?.trim();
            return tg || 'Text model';
        }
        if (api === 'novel') return 'NovelAI';
        if (api === 'kobold' || api === 'koboldhorde') return 'Kobold';
        return 'Model';
    }
    function presetLabel(ctx) {
        const api = activeMainApi(ctx);
        const kind = api === 'koboldhorde' ? 'kobold' : api;
        try {
            const name = ctx.getPresetManager?.(kind)?.getSelectedPresetName?.();
            if (name) return String(name);
        } catch { /* none */ }
        const sel = activePresetSelect(ctx);
        const opt = sel?.selectedOptions?.[0];
        return opt ? (opt.textContent.trim() || opt.value) : 'Preset';
    }
    function personaLabel(ctx) {
        let avatar = '';
        if (personasMod) {
            try { avatar = String(personasMod.user_avatar || ''); } catch { /* none */ }
        }
        if (!avatar) {
            avatar = document.querySelector('#user_avatar_block .avatar-container.selected')?.getAttribute('data-avatar-id') || '';
        }
        if (!avatar) return 'Persona';
        const personas = ctx.powerUserSettings?.personas || {};
        return String(personas[avatar] || avatar);
    }
    function loreState() {
        const sel = document.querySelector('#world_info');
        if (!sel) return { active: new Set(), count: 0 };
        const opts = [...sel.selectedOptions];
        return { active: new Set(opts.map(o => o.textContent.trim())), count: opts.length };
    }
    function lorebookNames(ctx) {
        try {
            const names = ctx.getWorldInfoNames?.();
            if (Array.isArray(names)) return names.map(String);
        } catch { /* none */ }
        const sel = document.querySelector('#world_info');
        return sel ? [...sel.options].map(o => o.textContent.trim()).filter(Boolean) : [];
    }

    function restoreStashedTip() {
        if (!stashedTipEl) return;
        try {
            const tip = stashedTipEl.getAttribute('data-stdesk-tip');
            if (tip != null && !stashedTipEl.getAttribute('title')) stashedTipEl.setAttribute('title', tip);
            stashedTipEl.removeAttribute('data-stdesk-tip');
        } catch { /* gone */ }
        stashedTipEl = null;
    }
    function onChatOver(e) {
        if (!on || !showStrip) return;
        const btn = e.target?.closest?.('.mes_button');
        if (btn === stashedTipEl) return;
        restoreStashedTip();
        if (!btn) return;
        const title = btn.getAttribute('title');
        if (!title) return;
        btn.setAttribute('data-stdesk-tip', title);
        btn.removeAttribute('title');
        stashedTipEl = btn;
    }
    function onChatOut(e) {
        if (!stashedTipEl) return;
        if (!e.relatedTarget || !stashedTipEl.contains(e.relatedTarget)) restoreStashedTip();
    }

    function updateFormHeight() {
        if (!host) return;
        const f = formEl && formEl.isConnected ? formEl : document.querySelector('#form_sheld');
        if (!f) return;
        const h = Math.round(f.getBoundingClientRect().height);
        if (h > 20 && h < 500) host.style.setProperty('--stdesk-form-h', `${h}px`);
    }
    function bindForm() {
        const f = document.querySelector('#form_sheld');
        if (f === formEl) { updateFormHeight(); return; }
        if (formObs) { try { formObs.disconnect(); } catch { /* gone */ } formObs = null; }
        formEl = f || null;
        if (formEl) {
            updateFormHeight();
            if (typeof ResizeObserver === 'function') {
                try {
                    formObs = new ResizeObserver(() => { if (on) updateFormHeight(); });
                    formObs.observe(formEl);
                } catch { formObs = null; }
            }
        }
    }

    function bindChat() {
        const c = document.querySelector('#chat');
        if (c === chatEl) return;
        if (chatEl) {
            chatEl.removeEventListener('scroll', onChatScroll);
            chatEl.removeEventListener('mouseover', onChatOver);
            chatEl.removeEventListener('mouseout', onChatOut);
        }
        chatEl = c || null;
        if (chatEl) {
            chatEl.addEventListener('scroll', onChatScroll, { passive: true });
            chatEl.addEventListener('mouseover', onChatOver);
            chatEl.addEventListener('mouseout', onChatOut);
        }
    }
    function ensureChat() {
        bindForm();
        if (chatEl && chatEl.isConnected) return;
        bindChat();
        if (!chatEl && !chatBindTimer) {
            chatBindTimer = setTimeout(() => { chatBindTimer = null; if (on) ensureChat(); }, 300);
        }
    }

    function scheduleQuickLayout() {
        if (!on || !built || !showQuick || quickLayoutRaf) return;
        quickLayoutRaf = requestAnimationFrame(() => {
            quickLayoutRaf = 0;
            if (on && built && showQuick && !zenMode) layoutQuickChips();
        });
    }

    function layoutQuickChips() {
        if (!ui || !ui.chipsWrap || !ui.quickMore) return;
        const order = ['connection', 'model', 'preset', 'persona', 'lorebooks', 'context'];
        for (const k of order) ui.chips[k]?.btn.classList.remove('chip-overflowed');
        ui.quickMore.hidden = true;
        const barW = ui.quick.clientWidth;
        if (barW <= 0) return;
        // Measure available width inside chipsWrap after quick-who.
        const fits = () => ui.chipsWrap.scrollWidth <= ui.chipsWrap.clientWidth + 2
            && ui.quick.scrollWidth <= ui.quick.clientWidth + 2;
        if (fits()) return;
        ui.quickMore.hidden = false;
        // Hide chips from lowest-priority right side first until chipsWrap fits cleanly.
        const hideOrder = ['context', 'lorebooks', 'persona', 'connection', 'model', 'preset'];
        for (const k of hideOrder) {
            if (fits()) break;
            if (ui.chips[k]?.btn.hidden) continue;
            ui.chips[k]?.btn.classList.add('chip-overflowed');
        }
    }

    function refresh() {
        if (!on || !built) return;
        ensureChat();
        const ctx = getCtx();
        if (!ctx) { scheduleCtx(); return; }
        attachStEvents(ctx);

        // Character and chat name.
        let charName = '';
        try { charName = String(ctx.name2 || ''); } catch { /* none */ }
        let chatId = '';
        try { chatId = String(ctx.getCurrentChatId?.() || ctx.chatId || ''); } catch { /* none */ }
        setQuickText(ui.quickChar, charName);
        let chatText = chatId;
        if (chatId && charName && !chatId.startsWith(charName + ' - ')) chatText = `${charName} - ${chatId}`;
        setQuickText(ui.quickChat, chatText);

        setChip('connection', connectionLabel(ctx));
        setChip('model', modelLabel(ctx));
        const activePreset = presetLabel(ctx);
        setChip('preset', activePreset);
        updatePresetChipIcon(ctx, activePreset);
        setChip('persona', personaLabel(ctx));
        if (!personasMod) loadPersonas();
        setChip('lorebooks', `Lorebooks (${loreState().count})`);
        if (!openaiMod) loadOpenAI();
        refreshContextChip();

        syncLoreMenu();
        onChatScroll();
        scheduleQuickLayout();
    }

    function scheduleCtx() {
        if (!on || ctxTimer) return;
        ctxTimer = setTimeout(() => {
            ctxTimer = null;
            if (!on) return;
            if (getCtx()) {
                // A page that was still starting when the part was enabled:
                // now that SillyTavern is ready, a look-changer is checked.
                if (findConflict()) { turnOff(); return; }
                refresh();
            } else {
                scheduleCtx();
            }
        }, 250);
    }

    function attachStEvents(ctx) {
        if (stEventsAttached) return;
        const es = ctx.eventSource;
        if (!es || typeof es.on !== 'function') return;
        stEventsAttached = true;
        const types = ctx.eventTypes || {};
        const notify = () => { if (on) refresh(); };
        for (const name of ST_EVENTS) {
            const key = types[name] || String(name).toLowerCase();
            try {
                es.on(key, notify);
                stSubs.push({ es, key, fn: notify });
            } catch { /* none */ }
        }
    }

    // ---- menu (searchable when >8 items, plus overflow menu) ----
    function closeMenu() {
        menuKind = '';
        menuChip = null;
        menuFilter = '';
        menuEntries = [];
        menuKbIdx = -1;
        if (ui && ui.menu) {
            ui.menu.hidden = true;
            ui.menu.replaceChildren();
        }
    }

    function collectMenuEntries(ctx) {
        const entries = [];
        if (menuKind === 'more') {
            const labels = {
                connection: 'Connection',
                model: 'Model',
                preset: 'Preset',
                persona: 'Persona',
                lorebooks: 'Lorebooks',
                context: 'Context breakdown',
            };
            for (const [key, c] of Object.entries(ui.chips)) {
                if (c.btn.hidden || !c.btn.classList.contains('chip-overflowed')) continue;
                const valText = c.text.textContent.trim();
                entries.push({ value: key, text: valText ? `${labels[key] || key}: ${valText}` : (labels[key] || key), active: false });
            }
            return entries;
        }
        if (!ctx) return entries;
        if (menuKind === 'model') {
            const select = modelSelect(ctx);
            const current = modelLabel(ctx);
            if (select) {
                for (const o of select.options) {
                    if (!o.value) continue;
                    const value = o.value;
                    const text = o.textContent.trim() || value;
                    entries.push({ value, text, active: value === current || o.selected });
                }
            }
        } else if (menuKind === 'connection') {
            const cm = connectionManager(ctx);
            const sel = document.querySelector('#connection_profiles');
            const activeId = (sel && sel.value) || cm?.selectedProfile || '';
            if (cm) {
                const list = [...cm.profiles].sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
                for (const p of list) entries.push({ value: String(p.id), text: String(p.name || p.id), active: p.id === activeId });
            }
        } else if (menuKind === 'persona') {
            const personas = ctx.powerUserSettings?.personas || {};
            const avatar = personasMod?.user_avatar || '';
            const list = Object.entries(personas).sort((a, b) => String(a[1] || a[0]).localeCompare(String(b[1] || b[0])));
            for (const [file, name] of list) entries.push({ value: String(file), text: String(name || file), active: String(file) === avatar });
        } else if (menuKind === 'preset') {
            const select = activePresetSelect(ctx);
            const current = presetLabel(ctx);
            if (select) {
                for (const o of select.options) {
                    if (o.disabled || o.value === 'gui') continue;
                    const text = o.textContent.trim();
                    if (!text) continue;
                    entries.push({ value: o.value, text, active: text === current || o.selected });
                }
            }
        } else if (menuKind === 'lorebooks') {
            const names = lorebookNames(ctx);
            const { active } = loreState();
            for (const name of names) entries.push({ value: String(name), text: String(name), active: active.has(name) });
        }
        return entries;
    }

    function renderMenuList(listEl) {
        if (!listEl) return;
        listEl.replaceChildren();
        const q = menuFilter.trim().toLowerCase();
        let filtered = q
            ? menuEntries.filter(it => it.text.toLowerCase().includes(q) || it.value.toLowerCase().includes(q))
            : menuEntries.slice();
        // Pin active items at top when list is long (>8) and unfiltered.
        if (!q && menuEntries.length > 8 && menuKind !== 'more') {
            const active = filtered.filter(it => it.active);
            const rest = filtered.filter(it => !it.active);
            filtered = [...active, ...rest];
        }
        if (!filtered.length) {
            listEl.append(el('div', 'menu-empty', q ? 'No matches' : 'Nothing here yet'));
            menuKbIdx = -1;
            return;
        }
        if (menuKbIdx >= filtered.length) menuKbIdx = filtered.length - 1;
        const frag = document.createDocumentFragment();
        filtered.forEach((it, idx) => {
            const b = el('button', 'menu-item' + (it.active ? ' active' : '') + (idx === menuKbIdx ? ' kb-active' : ''));
            b.type = 'button';
            b.dataset.value = it.value;
            b.setAttribute('role', 'menuitem');
            b.setAttribute('data-guide', menuKind === 'more' ? 'layout-quick-bar' : 'layout-chip-' + menuKind);
            b.textContent = it.text;
            frag.append(b);
        });
        listEl.append(frag);
    }

    function renderMenu() {
        if (!ui) return;
        const ctx = getCtx();
        menuEntries = collectMenuEntries(ctx);
        menuKbIdx = -1;
        ui.menu.replaceChildren();
        const needSearch = menuKind !== 'more' && menuEntries.length > 8;
        let searchInput = null;
        if (needSearch) {
            const wrap = el('div', 'menu-search-wrap');
            searchInput = el('input', 'menu-search');
            searchInput.type = 'text';
            searchInput.placeholder = 'Filter…';
            searchInput.value = menuFilter;
            searchInput.setAttribute('aria-label', 'Filter list');
            searchInput.setAttribute('data-guide', 'layout-menu-search');
            wrap.append(searchInput);
            ui.menu.append(wrap);
        }
        const listEl = el('div', 'menu-list');
        ui.menu.append(listEl);
        renderMenuList(listEl);
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                menuFilter = searchInput.value;
                menuKbIdx = menuFilter.trim() ? 0 : -1;
                renderMenuList(listEl);
            });
            searchInput.addEventListener('keydown', e => {
                const rows = [...listEl.querySelectorAll('.menu-item')];
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); return; }
                if (e.key === 'ArrowDown' && rows.length) {
                    e.preventDefault();
                    menuKbIdx = (menuKbIdx + 1) % rows.length;
                    rows.forEach((r, i) => r.classList.toggle('kb-active', i === menuKbIdx));
                    try { rows[menuKbIdx].scrollIntoView({ block: 'nearest' }); } catch { /* none */ }
                    return;
                }
                if (e.key === 'ArrowUp' && rows.length) {
                    e.preventDefault();
                    menuKbIdx = (menuKbIdx <= 0 ? rows.length : menuKbIdx) - 1;
                    rows.forEach((r, i) => r.classList.toggle('kb-active', i === menuKbIdx));
                    try { rows[menuKbIdx].scrollIntoView({ block: 'nearest' }); } catch { /* none */ }
                    return;
                }
                if (e.key === 'Enter' && rows.length) {
                    e.preventDefault();
                    const pick = rows[menuKbIdx >= 0 ? menuKbIdx : 0];
                    if (pick) pick.click();
                }
            });
            requestAnimationFrame(() => { if (!ui?.menu?.hidden) { try { searchInput.focus(); } catch { /* none */ } } });
        }
    }

    function syncLoreMenu() {
        if (!ui || ui.menu.hidden || menuKind !== 'lorebooks') return;
        const ctx = getCtx();
        const names = ctx ? lorebookNames(ctx) : [];
        if (menuEntries.length !== names.length) { renderMenu(); return; }
        const { active } = loreState();
        for (const entry of menuEntries) entry.active = active.has(entry.value);
        for (const item of ui.menu.querySelectorAll('.menu-item')) item.classList.toggle('active', active.has(item.dataset.value));
    }

    function positionMenu(chipEl) {
        if (!ui || !chipEl) return;
        const r = chipEl.getBoundingClientRect();
        const mw = ui.menu.getBoundingClientRect().width;
        const mh = ui.menu.getBoundingClientRect().height;
        const left = clamp(r.left, 8, Math.max(8, window.innerWidth - mw - 8));
        let top = r.bottom + 4;
        if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - 4 - mh);
        ui.menu.style.left = `${Math.round(left)}px`;
        ui.menu.style.top = `${Math.round(top)}px`;
    }

    function openMenu(kind, chipEl) {
        if (!on || !ui) return;
        if (menuKind === kind && !ui.menu.hidden) { closeMenu(); return; }
        menuKind = kind;
        menuChip = chipEl;
        menuFilter = '';
        renderMenu();
        ui.menu.hidden = false;
        positionMenu(chipEl);
    }

    function onMenuClick(e) {
        const item = e.target?.closest?.('.menu-item');
        if (!item) return;
        const value = item.dataset.value;
        if (menuKind === 'more') {
            const anchor = ui.quickMore;
            closeMenu();
            if (ui.chips[value]) onChipClick(value, anchor);
            return;
        }
        if (menuKind === 'model') { applyModel(value); closeMenu(); }
        else if (menuKind === 'connection') { applyConnection(value); closeMenu(); }
        else if (menuKind === 'preset') { applyPreset(value); closeMenu(); }
        else if (menuKind === 'persona') { applyPersona(value); closeMenu(); }
        else if (menuKind === 'lorebooks') { toggleLorebook(value); syncLoreMenu(); }
    }

    // ---- Dry-Run Context & Prompt Inspector (17A.3, read-only) ----
    function closeInspector() {
        inspectorOpen = false;
        if (ui?.inspectorBackdrop) ui.inspectorBackdrop.hidden = true;
        if (host) host.style.zIndex = '';
    }

    async function renderInspector() {
        if (!ui || !ui.inspectorBody) return;
        const ctx = getCtx();
        const mod = await loadOpenAI();
        const info = contextSummary(ctx);
        ui.inspectorBody.replaceChildren();

        const barRow = el('div', 'insp-bar-row');
        const usedStr = info.used.toLocaleString();
        const maxStr = info.maxCtx > 0 ? info.maxCtx.toLocaleString() : '—';
        barRow.append(
            el('span', '', `Used: ${usedStr} / ${maxStr} tokens${info.maxCtx > 0 ? ` (${info.pct}%)` : ''}`),
            el('span', '', info.maxReply > 0 ? `Max reply: ${info.maxReply.toLocaleString()} tok` : ''),
        );
        const bar = el('div', 'insp-bar');
        const fill = el('div', 'insp-bar-fill' + (info.pct >= 90 ? ' high' : (info.pct >= 70 ? ' warn' : '')));
        fill.style.width = `${info.pct}%`;
        bar.append(fill);

        const controls = el('div', 'insp-controls');
        const filterBtn = el('button', 'insp-filter' + (inspectorOnlyEnabled ? ' active' : ''), inspectorOnlyEnabled ? 'Showing enabled prompts' : 'Showing all prompts');
        filterBtn.type = 'button';
        filterBtn.setAttribute('data-guide', 'layout-chip-context');
        filterBtn.addEventListener('click', () => {
            inspectorOnlyEnabled = !inspectorOnlyEnabled;
            renderInspector();
        });
        const activeLore = [...loreState().active];
        controls.append(filterBtn, el('span', '', `Active lorebooks: ${activeLore.length ? activeLore.join(', ') : 'none'}`));
        ui.inspectorSummary.replaceChildren(barRow, bar, controls);

        const pmgr = mod?.promptManager || info.pmgr;
        const svc = pmgr?.serviceSettings || info.oai;
        const allPrompts = Array.isArray(svc?.prompts) ? svc.prompts : [];
        const byId = new Map(allPrompts.map(p => [p.identifier, p]));
        let order = [];
        try {
            if (pmgr && typeof pmgr.getPromptOrderForCharacter === 'function') {
                order = pmgr.getPromptOrderForCharacter(pmgr.activeCharacter) || [];
            } else if (Array.isArray(svc?.prompt_order) && svc.prompt_order.length) {
                order = svc.prompt_order[0]?.order || [];
            }
        } catch { order = []; }

        const counts = info.counts || {};
        const rows = [];
        for (const entry of order) {
            if (!entry || !entry.identifier) continue;
            const p = byId.get(entry.identifier);
            if (!p) continue;
            const enabled = entry.enabled !== false;
            if (inspectorOnlyEnabled && !enabled) continue;
            const tok = Number(counts[p.identifier]) || 0;
            rows.push({ p, enabled, tok });
        }

        if (!rows.length) {
            ui.inspectorBody.append(el('div', 'menu-empty', 'No Chat Completion prompts found for the current preset.'));
            ui.inspectorFoot.textContent = 'Read-only preview — no AI request is sent.';
            return;
        }

        const totalDenom = Math.max(1, info.used || rows.reduce((s, r) => s + r.tok, 0));
        const frag = document.createDocumentFragment();
        for (const r of rows) {
            const row = el('div', 'insp-row' + (r.enabled ? '' : ' disabled'));
            const top = el('div', 'insp-row-top');
            const roleLabel = r.p.marker ? 'MRK' : (r.p.role === 'user' ? 'USR' : (r.p.role === 'assistant' ? 'AST' : 'SYS'));
            top.append(
                el('span', 'insp-role', roleLabel),
                el('span', 'insp-name', r.p.name || r.p.identifier),
                el('span', 'insp-tok', r.tok > 0 ? `${r.tok.toLocaleString()} tok` : (r.enabled ? '—' : 'off')),
            );
            const jump = el('button', 'insp-jump', 'Open');
            jump.type = 'button';
            jump.setAttribute('data-guide', 'layout-chip-context');
            jump.addEventListener('click', () => {
                closeInspector();
                ensurePanelOpen('presets');
                setTimeout(() => {
                    const target = document.querySelector(`#completion_prompt_manager_list [data-pm-identifier="${CSS.escape(r.p.identifier)}"]`);
                    if (target) {
                        try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* none */ }
                    }
                }, 180);
            });
            top.append(jump);
            row.append(top);
            if (r.tok > 0) {
                const share = el('div', 'insp-share');
                const barSpan = el('span');
                barSpan.style.width = `${Math.min(100, Math.round((r.tok / totalDenom) * 100))}%`;
                share.append(barSpan);
                row.append(share);
            }
            const rawBody = typeof r.p.content === 'string' ? r.p.content.trim() : '';
            if (rawBody) {
                const snip = el('div', 'insp-snippet', rawBody.length > 260 ? `${rawBody.slice(0, 260)}…` : rawBody);
                row.append(snip);
            }
            frag.append(row);
        }
        ui.inspectorBody.append(frag);
        ui.inspectorFoot.textContent = `${rows.length} prompt${rows.length === 1 ? '' : 's'} shown · Read-only breakdown (zero API calls)`;
    }

    function ensurePanelOpen(key) {
        const panel = panelByKey(key);
        const drawer = drawerElOf(panel);
        if (!drawer) return;
        if (drawer.classList.contains('openDrawer') && !drawer.classList.contains('stdesk-int-peek')) return;
        if (showStrip) openPanel(key);
        else toggleOf(panel)?.click();
    }

    function openInspector() {
        if (!on || !ui?.inspectorBackdrop) return false;
        closeMenu();
        inspectorOpen = true;
        if (host) host.style.zIndex = '5105';
        ui.inspectorBackdrop.hidden = false;
        renderInspector();
        return true;
    }

    function onChipClick(key, btn) {
        if (!on) return;
        if (key === 'context') {
            openInspector();
            return;
        }
        if (key === 'preset') {
            closeMenu();
            const select = activePresetSelect(getCtx());
            const presets = kit.parts.presets;
            if (select && presets && presets.isOn?.() && typeof presets.openFor === 'function') {
                presets.openFor(select, btn);
                return;
            }
            if (select) { openMenu('preset', btn); return; }
            ensurePanelOpen('presets');
            return;
        }
        if (key === 'connection') {
            const ctx = getCtx();
            if (ctx && !connectionManager(ctx)) {
                closeMenu();
                ensurePanelOpen('connection');
                return;
            }
        }
        openMenu(key, btn);
    }

    function applyPreset(value) {
        const select = activePresetSelect(getCtx());
        if (!select) return;
        select.value = value;
        let dispatched = false;
        const jq = window.jQuery || window.$;
        if (typeof jq === 'function') {
            try { jq(select).val(value).trigger('change'); dispatched = true; } catch { dispatched = false; }
        }
        if (!dispatched) {
            try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        }
        const opt = select.selectedOptions?.[0];
        if (opt) setChip('preset', opt.textContent.trim() || value);
    }

    function applyModel(value) {
        const ctx = getCtx();
        if (!ctx) return;
        const select = modelSelect(ctx);
        if (!select) return;
        select.value = value;
        try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        setChip('model', value);
    }

    function applyConnection(value) {
        const select = document.querySelector('#connection_profiles');
        if (select) {
            if ([...select.options].some(o => o.value === value)) select.value = value;
            try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        }
    }

    function applyPersona(value) {
        const ctx = getCtx();
        const personas = ctx?.powerUserSettings?.personas || {};
        setChip('persona', String(personas[value] || value));
        loadPersonas().then(mod => mod?.setUserAvatar?.(value)).catch(() => {});
    }

    function toggleLorebook(name) {
        const select = document.querySelector('#world_info');
        if (!select) return;
        const option = [...select.options].find(o => o.textContent.trim() === name);
        if (!option) return;
        option.selected = !option.selected;
        try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* none */ }
        setChip('lorebooks', `Lorebooks (${loreState().count})`);
    }

    function onSelectChange(e) {
        if (!on) return;
        const target = e?.target;
        if (target && target.id === 'main_api') {
            const val = String(target.value || '');
            if (val && val !== 'openai') lastTextApi = val;
            if (!modeApplyingApi && completionMode !== 'all') {
                const CM = window.__stDesktopCompletionMode;
                const wantedMode = CM ? CM.apiToCompletionMode(val) : (val === 'openai' ? 'chat' : 'text');
                if (wantedMode !== completionMode) {
                    applyCompletionMode(wantedMode, { syncApi: false });
                    try { window.__stDesktopCompletion?.setMode?.(wantedMode); } catch { /* ignore */ }
                }
            } else {
                syncMainApiOptions(completionMode);
            }
        }
        refresh();
    }

    // ---- options menu headings (15.3) ----
    function injectOptionGroups() {
        const content = document.querySelector('#options .options-content');
        if (!content) return;
        for (const g of OPTION_GROUPS) {
            const anchor = content.querySelector(g.before);
            if (!anchor || !anchor.parentNode) continue;
            if (anchor.previousElementSibling?.classList?.contains('stdesk-layout-group')) continue;
            const div = el('div', 'stdesk-layout-group', g.text);
            anchor.parentNode.insertBefore(div, anchor);
        }
    }
    function removeOptionGroups() {
        for (const g of document.querySelectorAll('.stdesk-layout-group')) {
            try { g.remove(); } catch { /* gone */ }
        }
    }
    function watchOptions() {
        injectOptionGroups();
        if (optionsObs) return;
        const menu = document.querySelector('#options');
        if (!menu) return;
        try {
            optionsObs = new MutationObserver(() => { if (on) injectOptionGroups(); });
            optionsObs.observe(menu, { childList: true, subtree: true });
        } catch { optionsObs = null; }
    }

    // ---- scroll to end (15.3) ----
    function onChatScroll() {
        if (!ui) return;
        if (!showStrip) { ui.scrollEnd.hidden = true; return; }
        const c = chatEl && chatEl.isConnected ? chatEl : document.querySelector('#chat');
        if (!c) { ui.scrollEnd.hidden = true; return; }
        ui.scrollEnd.hidden = !(c.scrollTop + c.clientHeight < c.scrollHeight - 24);
    }
    function scrollToEnd() {
        const c = document.querySelector('#chat');
        if (!c) return;
        try { c.scrollTo({ top: c.scrollHeight, behavior: 'instant' }); }
        catch { c.scrollTop = c.scrollHeight; }
        requestAnimationFrame(() => { onChatScroll(); if (on) setTimeout(() => { if (on) onChatScroll(); }, 60); });
    }

    // ---- document / window listeners ----
    function onHostPointer(e) {
        // SillyTavern closes open drawers on html mousedown/touchstart; using
        // our own controls must not count as an outside click.
        e.stopPropagation();
        if (ui && !ui.menu.hidden) {
            const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
            if (!path.includes(ui.menu) && (!menuChip || !path.includes(menuChip))) closeMenu();
        }
    }
    function onDocMouseDown() {
        if (!on) return;
        closeMenu();
        if (internalDepth) return;
        syncFromDom();
        setTimeout(() => { if (on && !internalDepth) syncFromDom(); }, 0);
    }
    function onDocClick(e) {
        if (!on || internalDepth) return;
        if (e.target === host) return;
        setTimeout(() => { if (on && !internalDepth) syncFromDom(); }, 0);
        setTimeout(() => { if (on && !internalDepth) syncFromDom(); }, 190);
    }
    function onDocTransition(e) {
        if (!on || internalDepth) return;
        const t = e.target;
        if (t && t.classList && t.classList.contains('drawer-content')) syncFromDom();
    }
    function onDocKeyDown(e) {
        if (!on) return;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return;
        if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat
            && (e.code === 'KeyZ' || String(e.key || '').toLowerCase() === 'z')) {
            e.preventDefault();
            e.stopPropagation();
            setZenMode(!zenMode);
            return;
        }
    }
    function onResize() {
        clampDrawerWidths();
        if (on && ui && !ui.menu.hidden) positionMenu(menuChip);
        updateFormHeight();
        scheduleQuickLayout();
    }
    function addDoc(type, fn, opts) {
        document.addEventListener(type, fn, opts);
        docListeners.push([type, fn, opts]);
    }
    function addWin(type, fn, opts) {
        window.addEventListener(type, fn, opts);
        winListeners.push([type, fn, opts]);
    }

    function wireUi() {
        host.addEventListener('mousedown', onHostPointer);
        host.addEventListener('touchstart', onHostPointer);
        ui.menu.addEventListener('click', onMenuClick);

        ui.railFind.addEventListener('click', () => {
            if (!on) return;
            closeMenu();
            kit.parts.plus?.openFind?.();
        });
        ui.railHub.addEventListener('click', () => {
            if (!on) return;
            closeMenu();
            kit.parts.plus?.openHub?.();
        });
        ui.railZen.addEventListener('click', () => { if (on) setZenMode(!zenMode); });
        ui.zenExit.addEventListener('click', () => { if (on) setZenMode(false); });
        ui.railCollapse.addEventListener('click', () => { if (on) setRailCollapsed(!railCollapsed); });
        ui.quickMore.addEventListener('click', () => { if (on) openMenu('more', ui.quickMore); });
        ui.inspectorBackdrop.addEventListener('mousedown', e => { if (e.target === ui.inspectorBackdrop) closeInspector(); });
        ui.inspectorClose.addEventListener('click', closeInspector);
        for (const p of PANELS) {
            const row = ui.rows[p.key];
            row.querySelector('.row-btn').addEventListener('click', () => onRowButton(p.key));
            row.querySelector('.row-pin').addEventListener('click', () => onRowPin(p.key));
        }
        for (const [key, c] of Object.entries(ui.chips)) {
            c.btn.addEventListener('click', () => onChipClick(key, c.btn));
        }
        for (const [m, b] of Object.entries(ui.modeBtns)) {
            b.addEventListener('click', () => setCompletionModeFromUi(m));
        }
        ui.leftHandle.addEventListener('mousedown', startDrag('left'));
        ui.rightHandle.addEventListener('mousedown', startDrag('right'));
        ui.scrollEnd.addEventListener('click', scrollToEnd);

        addDoc('mousedown', onDocMouseDown);
        addDoc('click', onDocClick);
        addDoc('transitionend', onDocTransition, true);
        addDoc('change', onSelectChange, true);
        // jQuery's .trigger('change') does not reach native listeners, and
        // SillyTavern switches its preset <select> that way.
        const jq = window.jQuery || window.$;
        if (typeof jq === 'function' && jq.fn && typeof jq.fn.on === 'function') {
            try {
                jq(document).on('change.stdeskLayout', 'select', onSelectChange);
                docListeners.push(['jq', jq, null]);
            } catch { /* native listener above still works */ }
        }
        ui.menu.setAttribute('data-stdesk-no-wheel', '1');
        ui.inspectorBackdrop.setAttribute('data-stdesk-no-wheel', '1');
        addWin('resize', onResize);
        addWin('keydown', onDocKeyDown, true);
        kit.esc?.register('layout-inspector', 80, () => {
            if (on && inspectorOpen) { closeInspector(); return true; }
            return false;
        });
        kit.esc?.register('layout-menu', 40, () => {
            if (on && ui && !ui.menu.hidden) { closeMenu(); return true; }
            return false;
        });
        kit.esc?.register('layout-zen', 10, () => {
            if (on && zenMode) { setZenMode(false); return true; }
            return false;
        });
        addWin('stdesk:preset-icon-changed', () => { if (on) refresh(); });
    }

    // ---- host ----
    function makeChip(key, icon, title) {
        const btn = el('button', 'chip');
        btn.type = 'button';
        btn.dataset.chip = key;
        btn.title = title;
        btn.setAttribute('data-guide', 'layout-chip-' + key);
        const i = el('i', icon);
        i.setAttribute('aria-hidden', 'true');
        const text = el('span', 'chip-text');
        btn.append(i, text);
        return { btn, text };
    }

    function buildHost() {
        if (built) return;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART);
        root = host.attachShadow({ mode: 'open' });

        const style = el('style');
        style.textContent = SHADOW_CSS;

        // Font Awesome's rules live in the page's stylesheets, which do not
        // cross into the shadow root.
        const fa = el('link');
        fa.rel = 'stylesheet';
        fa.href = '/css/fontawesome.min.css';
        const faSolid = el('link');
        faSolid.rel = 'stylesheet';
        faSolid.href = '/css/solid.min.css';

        const rail = el('div', 'rail');
        rail.setAttribute('role', 'toolbar');
        rail.setAttribute('aria-label', 'SillyTavern panels');
        rail.setAttribute('data-guide', 'layout-rail');
        const railFind = el('button', 'rail-find');
        railFind.type = 'button';
        railFind.title = 'Find anything (Ctrl+Shift+K)';
        railFind.setAttribute('aria-label', 'Find anything (Ctrl+Shift+K)');
        railFind.setAttribute('data-guide', 'layout-find');
        const findIcon = el('i', 'row-icon fa-solid fa-magnifying-glass');
        findIcon.setAttribute('aria-hidden', 'true');
        const findName = el('span', 'row-name', 'Find…');
        railFind.append(findIcon, findName);
        rail.append(railFind);
        const rows = {};
        for (const p of PANELS) {
            const row = el('div', 'row');
            row.dataset.panel = p.key;
            const btn = el('button', 'row-btn');
            btn.type = 'button';
            btn.title = p.label;
            btn.setAttribute('aria-label', p.label);
            btn.setAttribute('data-guide', 'layout-open-' + p.key);
            const icon = el('i', 'row-icon ' + p.icon);
            icon.setAttribute('aria-hidden', 'true');
            const name = el('span', 'row-name', p.label);
            btn.append(icon, name);
            const pin = el('button', 'row-pin');
            pin.type = 'button';
            pin.title = 'Pin on the right';
            pin.setAttribute('aria-label', `Pin ${p.label} on the right`);
            pin.setAttribute('data-guide', 'layout-pin-' + p.key);
            const pinIcon = el('i', 'fa-solid fa-thumbtack');
            pinIcon.setAttribute('aria-hidden', 'true');
            pin.append(pinIcon);
            row.append(btn, pin);
            rail.append(row);
            rows[p.key] = row;
        }
        const railFoot = el('div', 'rail-foot');
        const railHub = el('button', 'rail-util rail-hub');
        railHub.type = 'button';
        railHub.title = 'SillyTavern+ Hub & Shortcuts (Ctrl+/)';
        railHub.setAttribute('aria-label', 'SillyTavern+ Hub and Shortcuts (Ctrl+/)');
        railHub.setAttribute('data-guide', 'layout-hub');
        const hubIcon = el('i', 'row-icon fa-solid fa-circle-question');
        hubIcon.setAttribute('aria-hidden', 'true');
        railHub.append(hubIcon, el('span', 'row-name', 'Hub & Keys'));

        const railZen = el('button', 'rail-util rail-zen');
        railZen.type = 'button';
        railZen.title = 'Zen reading mode (Alt+Z)';
        railZen.setAttribute('aria-label', 'Zen reading mode (Alt+Z)');
        railZen.setAttribute('data-guide', 'layout-zen');
        const zenIcon = el('i', 'row-icon fa-solid fa-expand');
        zenIcon.setAttribute('aria-hidden', 'true');
        railZen.append(zenIcon, el('span', 'row-name', 'Zen mode'));

        const railCollapse = el('button', 'rail-util rail-collapse');
        railCollapse.type = 'button';
        railCollapse.title = 'Collapse strip';
        railCollapse.setAttribute('aria-label', 'Collapse panel strip');
        railCollapse.setAttribute('data-guide', 'layout-rail-collapse');
        const colIcon = el('i', 'row-icon fa-solid fa-angles-left');
        colIcon.setAttribute('aria-hidden', 'true');
        railCollapse.append(colIcon, el('span', 'row-name', 'Collapse'));
        railFoot.append(railHub, railZen, railCollapse);
        rail.append(railFoot);

        const quick = el('div', 'quick');
        quick.setAttribute('data-guide', 'layout-quick-bar');
        const who = el('div', 'quick-who');
        const quickChar = el('span', 'quick-char');
        const quickChat = el('span', 'quick-chat');
        who.append(quickChar, quickChat);
        const chipsWrap = el('div', 'quick-chips');
        const chips = {
            connection: makeChip('connection', 'fa-solid fa-plug-circle-exclamation', 'Connection profile'),
            model: makeChip('model', 'fa-solid fa-microchip', 'Chat completion model'),
            preset: makeChip('preset', 'fa-solid fa-sliders', 'Chat completion preset'),
            persona: makeChip('persona', 'fa-solid fa-face-smile', 'Persona'),
            lorebooks: makeChip('lorebooks', 'fa-solid fa-book-atlas', 'Lorebooks'),
            context: makeChip('context', 'fa-solid fa-gauge-high', 'Context budget & prompt breakdown'),
        };
        chips.context.btn.classList.add('chip-context');
        const ctxMeter = el('span', 'ctx-meter');
        const ctxFill = el('span', 'ctx-meter-fill');
        ctxMeter.append(ctxFill);
        chips.context.btn.append(ctxMeter);
        for (const c of Object.values(chips)) chipsWrap.append(c.btn);
        const quickMore = el('button', 'quick-more');
        quickMore.type = 'button';
        quickMore.hidden = true;
        quickMore.title = 'More quick controls';
        quickMore.setAttribute('aria-label', 'More quick controls');
        quickMore.setAttribute('data-guide', 'layout-quick-bar');
        const moreIc = el('i', 'fa-solid fa-ellipsis');
        moreIc.setAttribute('aria-hidden', 'true');
        quickMore.append(moreIc);
        const modeSeg = el('div', 'mode-seg');
        modeSeg.setAttribute('role', 'group');
        modeSeg.setAttribute('aria-label', 'Completion mode focus');
        const modeBtns = {};
        for (const [m, lbl, tip] of [
            ['chat', 'Chat', 'Focus on Chat Completion (hides Text Completion settings & presets)'],
            ['text', 'Text', 'Focus on Text Completion (hides Chat Completion settings & presets)'],
            ['all', 'All', 'Show both Chat Completion and Text Completion controls'],
        ]) {
            const b = el('button', 'mode-seg-btn' + (m === completionMode ? ' active' : ''), lbl);
            b.type = 'button';
            b.dataset.mode = m;
            b.title = tip;
            b.setAttribute('aria-pressed', String(m === completionMode));
            b.setAttribute('data-guide', 'layout-completion-mode');
            modeSeg.append(b);
            modeBtns[m] = b;
        }
        quick.append(who, modeSeg, chipsWrap, quickMore);

        const zenExit = el('button', 'zen-exit');
        zenExit.type = 'button';
        zenExit.hidden = true;
        zenExit.setAttribute('data-guide', 'layout-zen');
        const exitIc = el('i', 'fa-solid fa-compress');
        exitIc.setAttribute('aria-hidden', 'true');
        zenExit.append(exitIc, el('span', '', 'Exit Zen (Alt+Z)'));

        const inspectorBackdrop = el('div', 'inspector-backdrop');
        inspectorBackdrop.hidden = true;
        const inspDialog = el('div', 'inspector-dialog');
        inspDialog.setAttribute('role', 'dialog');
        inspDialog.setAttribute('aria-modal', 'true');
        inspDialog.setAttribute('aria-label', 'Context and prompt breakdown');
        const inspHead = el('div', 'insp-head');
        const inspTitle = el('span', 'insp-title');
        const inspIc = el('i', 'fa-solid fa-gauge-high');
        inspIc.setAttribute('aria-hidden', 'true');
        inspTitle.append(inspIc, el('span', '', 'Context & Prompt Breakdown'));
        const inspectorClose = el('button', 'insp-close');
        inspectorClose.type = 'button';
        inspectorClose.title = 'Close (Esc)';
        inspectorClose.setAttribute('aria-label', 'Close context breakdown');
        inspectorClose.setAttribute('data-guide', 'layout-chip-context');
        const closeX = el('i', 'fa-solid fa-xmark');
        closeX.setAttribute('aria-hidden', 'true');
        inspectorClose.append(closeX);
        inspHead.append(inspTitle, inspectorClose);
        const inspectorSummary = el('div', 'insp-summary');
        const inspectorBody = el('div', 'insp-list');
        const inspectorFoot = el('div', 'insp-foot');
        inspDialog.append(inspHead, inspectorSummary, inspectorBody, inspectorFoot);
        inspectorBackdrop.append(inspDialog);

        const menu = el('div', 'menu');
        menu.hidden = true;
        menu.setAttribute('role', 'menu');

        const leftHandle = el('div', 'resize-handle left');
        leftHandle.title = 'Drag to resize the open drawer';
        leftHandle.setAttribute('data-guide', 'layout-resize-left');
        leftHandle.hidden = true;
        const rightHandle = el('div', 'resize-handle right');
        rightHandle.title = 'Drag to resize the pinned drawer';
        rightHandle.setAttribute('data-guide', 'layout-resize-right');
        rightHandle.hidden = true;

        const scrollEnd = el('button', 'scroll-end');
        scrollEnd.type = 'button';
        scrollEnd.title = 'To the end';
        scrollEnd.setAttribute('aria-label', 'Scroll to the end of the chat');
        scrollEnd.setAttribute('data-guide', 'layout-scroll-end');
        scrollEnd.hidden = true;
        const down = el('i', 'fa-solid fa-arrow-down');
        down.setAttribute('aria-hidden', 'true');
        scrollEnd.append(down);

        root.append(fa, faSolid, style, rail, quick, menu, leftHandle, rightHandle, scrollEnd, zenExit, inspectorBackdrop);
        document.body.appendChild(host);

        ui = {
            rail, railFind, railHub, railZen, railCollapse, zenExit,
            quick, quickChar, quickChat, modeSeg, modeBtns, chipsWrap, chips, ctxFill, quickMore, rows, menu,
            leftHandle, rightHandle, scrollEnd,
            inspectorBackdrop, inspectorClose, inspectorSummary, inspectorBody, inspectorFoot,
        };
        built = true;
        wireUi();
    }

    function applyPieces(cfg) {
        const nextStrip = cfg?.strip !== false;
        const nextQuick = cfg?.quickBar !== false;
        allowCustomCss = cfg?.allowCustomCss === true;
        showStrip = nextStrip;
        showQuick = nextQuick;
        document.body.classList.toggle(STRIP_CLASS, showStrip);
        document.body.classList.toggle(QUICK_CLASS, showQuick);
        document.body.classList.toggle(COLLAPSED_CLASS, Boolean(showStrip && railCollapsed));
        document.body.classList.toggle(ZEN_CLASS, Boolean(zenMode));
        if (ui) {
            ui.quick.classList.toggle('quick-standalone', showQuick && !showStrip);
            ui.leftHandle.classList.toggle('no-quick', !showQuick);
            ui.rightHandle.classList.toggle('no-quick', !showQuick);
            syncChromeVisibility();
        }
        ensureChat();
        if (!showQuick) { closeMenu(); closeInspector(); }
        if (!showStrip) {
            pendingKey = null;
            pendingUntil = 0;
            if (pinRetryTimer) { clearTimeout(pinRetryTimer); pinRetryTimer = null; }
            if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
            else if (pinnedKey) removePinnedClasses(null, pinnedKey);
            pinnedKey = null; pinnedEl = null;
            leftKey = null;
            clearDock();
            clearRight();
            updatePinButtons();
            if (optionsObs) { try { optionsObs.disconnect(); } catch { /* gone */ } optionsObs = null; }
            removeOptionGroups();
            if (ui) ui.scrollEnd.hidden = true;
        } else {
            watchOptions();
            syncFromDom();
            onChatScroll();
        }
        if ('completionMode' in (cfg || {})) applyCompletionMode(cfg.completionMode, { syncApi: false });
        if (showQuick) refresh();
        scheduleQuickLayout();
    }

    // ---- enable / disable ----
    function turnOff() {
        on = false;
        showStrip = true;
        showQuick = true;
        allowCustomCss = false;
        zenMode = false;
        autoHideChrome = false;
        if (cancelActiveDrag) cancelActiveDrag();
        kit.esc?.unregister('layout-inspector');
        kit.esc?.unregister('layout-menu');
        kit.esc?.unregister('layout-zen');
        closeMenu();
        closeInspector();
        restoreStashedTip();
        pendingKey = null;
        pendingUntil = 0;
        if (pinRetryTimer) { clearTimeout(pinRetryTimer); pinRetryTimer = null; }
        if (ctxTimer) { clearTimeout(ctxTimer); ctxTimer = null; }
        if (chatBindTimer) { clearTimeout(chatBindTimer); chatBindTimer = null; }
        if (quickLayoutRaf) { cancelAnimationFrame(quickLayoutRaf); quickLayoutRaf = 0; }
        if (formObs) { try { formObs.disconnect(); } catch { /* gone */ } formObs = null; }
        formEl = null;
        if (host) {
            host.removeEventListener('mousedown', onHostPointer);
            host.removeEventListener('touchstart', onHostPointer);
            try { host.remove(); } catch { /* gone */ }
        }
        host = null; root = null; ui = null; built = false;
        for (const [type, fn, opts] of docListeners.splice(0)) {
            if (type === 'jq') {
                try { fn(document).off('change.stdeskLayout', 'select', onSelectChange); } catch { /* gone */ }
            } else {
                document.removeEventListener(type, fn, opts);
            }
        }
        for (const [type, fn, opts] of winListeners.splice(0)) window.removeEventListener(type, fn, opts);
        for (const s of stSubs.splice(0)) {
            try {
                if (typeof s.es.removeListener === 'function') s.es.removeListener(s.key, s.fn);
                else if (typeof s.es.off === 'function') s.es.off(s.key, s.fn);
            } catch { /* gone */ }
        }
        stEventsAttached = false;
        if (optionsObs) { try { optionsObs.disconnect(); } catch { /* gone */ } optionsObs = null; }
        removeOptionGroups();
        if (chatEl) {
            chatEl.removeEventListener('scroll', onChatScroll);
            chatEl.removeEventListener('mouseover', onChatOver);
            chatEl.removeEventListener('mouseout', onChatOut);
            chatEl = null;
        }
        // Our pinned / dock state on SillyTavern's elements goes away.
        if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
        else if (pinnedKey) removePinnedClasses(null, pinnedKey);
        pinnedKey = null; pinnedEl = null;
        leftKey = null;
        document.body.classList.remove(BODY_CLASS, STRIP_CLASS, QUICK_CLASS, COLLAPSED_CLASS, ZEN_CLASS, 'stdesk-quick-minimal', 'stdesk-mode-chat', 'stdesk-mode-text');
        syncMainApiOptions('all');
        completionMode = 'all';
        document.body.style.removeProperty('--stdesk-layout-dock');
        document.body.style.removeProperty('--stdesk-layout-right');
        personaModReset();
        openaiMod = null;
        openaiLoading = null;
    }
    function personaModReset() {
        personasMod = null;
        personasLoading = null;
    }

    kit.parts.layout = {
        enable(cfg) {
            allowCustomCss = cfg?.allowCustomCss === true;
            if (on) {
                const why = findConflict(cfg);
                if (why) { turnOff(); return `not possible: ${why}`; }
                applyPieces(cfg);
                return 'on';
            }
            // Conflicts are checked before anything is added: the page stays
            // exactly as it is.
            const why = findConflict(cfg);
            if (why) return `not possible: ${why}`;
            on = true;
            try {
                dockWidth = readWidth(DOCK_KEY);
                rightWidth = readWidth(RIGHT_KEY);
                railCollapsed = readCollapsed();
                autoHideChrome = document.body.classList.contains('stdesk-intuitive-clean');
                quickPrefs = readQuickPrefs();
                buildHost();
                document.body.classList.add(BODY_CLASS);
                setRailCollapsed(railCollapsed);
                applyQuickPrefs();
                applyPieces(cfg);
                // SillyTavern may have a drawer open already.
                const wc = window.SillyTavern?.getContext?.();
                if (wc) attachStEvents(wc);
                refresh();
                return 'on';
            } catch (e) {
                try { turnOff(); } catch { /* none */ }
                throw e;
            }
        },
        configure(cfg) {
            allowCustomCss = cfg?.allowCustomCss === true;
            if (!on) return 'off';
            const why = findConflict(cfg);
            if (why) { turnOff(); return `not possible: ${why}`; }
            applyPieces(cfg);
            return 'on';
        },
        disable() {
            turnOff();
        },
        // Used by page/plus.js Find to open a drawer while keeping the strip's
        // dock state in sync.
        openDrawer(drawerSelector) {
            if (!on || !showStrip) return false;
            if (zenMode) setZenMode(false);
            const panel = PANELS.find(p => p.drawer === drawerSelector);
            if (!panel) return false;
            const drawer = drawerElOf(panel);
            if (!drawer) return false;
            if (drawer.classList.contains('openDrawer')) return true;
            openPanel(panel.key);
            return true;
        },
        setZen(next) {
            if (!on) return false;
            setZenMode(next);
            return zenMode;
        },
        setAutoHideChrome(hide) {
            if (!on || !ui) return false;
            autoHideChrome = Boolean(hide);
            document.body.classList.toggle('stdesk-intuitive-clean', autoHideChrome);
            syncChromeVisibility();
            clampDrawerWidths();
            if (!autoHideChrome && !zenMode) scheduleQuickLayout();
            return autoHideChrome;
        },
        setRailCollapsed(next) {
            if (!on) return false;
            setRailCollapsed(next);
            return railCollapsed;
        },
        openInspector() {
            return openInspector();
        },
        closeInspector() {
            closeInspector();
        },
        hasConflict() {
            return Boolean(findConflict());
        },
        setCompletionMode(mode) {
            return setCompletionModeFromUi(mode);
        },
        getCompletionMode() {
            return completionMode;
        },
        getQuickPrefs() {
            return { minimal: quickPrefs.minimal, hiddenChips: [...quickPrefs.hiddenChips] };
        },
        setQuickPrefs(patch) {
            return setQuickPrefs(patch);
        },
    };
})();
