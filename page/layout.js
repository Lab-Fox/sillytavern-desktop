// page/layout.js — SillyTavern+ layout (Batch 15). Put into SillyTavern's
// page by pagekit.js while SillyTavern+ is on; adds nothing while off.
//
// One host on <body> with an open shadow root holds everything of our own:
//   .rail        left strip: six icons for SillyTavern's nine drawers
//   .ptitle      the open drawer's title: its tabs (AI: Presets, Connection,
//                Formatting), pin and close
//   .quick       header above the chat: character, chat (its list and ⋯: page/chatbar.js), new chat, preset and model, search.
//                It hides by itself; the mouse near the top edge brings it, its pin keeps it
//   .top-grip    a small line where the header is hidden: for touch and the keyboard
//   .menu        one small list under the button that was clicked
//   .resize-handle.left/.right   drag a drawer's width (remembered)
//   .scroll-end  "to the end" button while the chat is scrolled up
// The chat itself (+, messages, text box) is page/chatscreen.js.
// SillyTavern's drawers stay where they are; page/layout.css only moves them
// beside the chat while the body class is on. Nothing is moved in the DOM.
// Features that change the page layout themselves (Moonlit Echoes,
// Guinevere UI, seeker, movable UI, custom CSS, visual novel mode) cannot work
// with it: enable() says why once and leaves the page untouched. Panels pinned
// in SillyTavern itself only stop the header without the strip.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.layout) return;

    const HOST_ATTR = 'data-stdesk-part';
    const PART = 'layout';
    const BODY_CLASS = 'stdesk-plus-layout';
    const STRIP_CLASS = 'stdesk-plus-strip';
    const QUICK_CLASS = 'stdesk-plus-quick';
    const NAMES_CLASS = 'stdesk-rail-names';
    const READ_CLASS = 'stdesk-read-page';
    const FOCUS_CLASS = 'stdesk-focus';
    const DOCK_KEY = 'stdesk-layout.dockWidth';
    const CARD_KEY = 'stdesk-layout.cardWidth';
    const CARD_W = 460;
    const RIGHT_KEY = 'stdesk-layout.rightWidth';
    const NAMES_KEY = 'stdesk-layout.names';
    const TABS_KEY = 'stdesk-layout.tabs';
    const FOCUS_KEY = 'stdesk-layout.focusStart';
    const HINT_KEY = 'stdesk-layout.focusHint';
    const KEEP_KEY = 'stdesk-layout.headKeep';
    const HEAD_HINT_KEY = 'stdesk-layout.headHint';
    const WIDTHS_KEY = 'stdesk-layout.widths';
    const HEAD_CLASS = 'stdesk-head-hides';
    const BIG_CLASS = 'stdesk-layout-big';
    const ROOMY_CLASS = 'stdesk-layout-roomy';
    const MIN_W = 240;
    const MIN_CHAT = 360;        // what a panel leaves the chat
    const ROOMY_W = 900;         // from here on SillyTavern's own columns fit
    const DEFAULT_W = 400;

    // Each panel is SillyTavern's own drawer (a .drawer-content inside a
    // .drawer with a .drawer-toggle).
    const PANELS = [
        { key: 'characters', label: 'Characters', drawer: '#right-nav-panel' },
        { key: 'persona', label: 'You', drawer: '#PersonaManagement' },
        { key: 'connection', label: 'Connection', drawer: '#rm_api_block' },
        { key: 'presets', label: 'Presets', drawer: '#left-nav-panel' },
        { key: 'formatting', label: 'Formatting', drawer: '#AdvancedFormatting' },
        { key: 'lorebooks', label: 'Lorebooks', drawer: '#WorldInfo' },
        { key: 'extensions', label: 'Extensions', drawer: '#rm_extensions_block' },
        { key: 'background', label: 'Background', drawer: '#Backgrounds' },
        { key: 'settings', label: 'Settings', drawer: '#user-settings-block' },
    ];
    // The strip: what one looks for, not what SillyTavern calls it. The panels
    // of one icon are tabs in the panel's title.
    const STRIP = [
        { key: 'characters', label: 'Characters', icon: 'fa-solid fa-address-card', tabs: ['characters'] },
        { key: 'persona', label: 'You', icon: 'fa-solid fa-face-smile', tabs: ['persona'] },
        { key: 'lorebooks', label: 'Lorebooks', icon: 'fa-solid fa-book-atlas', tabs: ['lorebooks'] },
        { key: 'ai', label: 'AI', icon: 'fa-solid fa-wand-magic-sparkles', tabs: ['presets', 'connection', 'formatting'] },
        { key: 'extensions', label: 'Extensions', icon: 'fa-solid fa-cubes', tabs: ['extensions'], foot: true },
        { key: 'settings', label: 'Settings', icon: 'fa-solid fa-gear', tabs: ['settings', 'background'], foot: true },
    ];
    const groupOf = key => STRIP.find(g => g.tabs.includes(key)) || null;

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
            width: var(--stdesk-layout-strip, 60px);
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 8px;
            background-color: var(--SmartThemeBlurTintColor);
            border-right: 1px solid var(--SmartThemeBorderColor);
            overflow-y: auto;
            overflow-x: hidden;
            pointer-events: auto;
        }
        .row-btn {
            position: relative;
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            width: 100%;
            height: 40px;
            border-radius: 10px;
            text-align: left;
        }
        .row-btn.foot { margin-top: auto; }
        .row-btn.foot ~ .row-btn.foot { margin-top: 0; }
        .row-btn i { width: 20px; text-align: center; font-size: 17px; opacity: 0.62; }
        .row-btn:hover, .row-btn.active, .row-btn[aria-expanded="true"] { background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); }
        .row-btn:hover i, .row-btn.active i { opacity: 1; }
        .row-btn.active i { color: var(--SmartThemeQuoteColor); }
        .addons-btn .addons-badge {
            position: absolute;
            right: 4px;
            top: 4px;
            min-width: 16px;
            height: 16px;
            padding: 0 4px;
            border-radius: 999px;
            background: #f0a93a;
            color: #1a1204;
            font-size: 10.5px;
            font-weight: 700;
            line-height: 16px;
            text-align: center;
        }
        .rail.names .addons-btn .addons-badge {
            position: static;
            margin-left: auto;
        }
        @media (max-width: 899px) {
            .rail.names .addons-btn .addons-badge {
                position: absolute;
                right: 4px;
                top: 4px;
                margin-left: 0;
            }
        }
        .addons-pop {
            position: fixed;
            min-width: 220px;
            max-width: min(300px, calc(100vw - 16px));
            max-height: calc(100vh - 16px);
            overflow-y: auto;
            padding: 6px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 12px;
            background-color: var(--SmartThemeBlurTintColor);
            color: var(--SmartThemeBodyColor);
            box-shadow: 0 10px 28px var(--SmartThemeShadowColor, rgba(0, 0, 0, 0.45));
            pointer-events: auto;
            z-index: 60;
        }
        .addons-head {
            padding: 4px 10px 6px;
            font-size: 12px;
            font-weight: 700;
            opacity: 0.78;
        }
        .addons-item {
            width: 100%;
            min-height: 34px;
            padding: 6px 10px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            gap: 10px;
            font-size: 13.5px;
            text-align: left;
        }
        .addons-item:hover, .addons-item:focus-visible {
            background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent);
            outline: none;
        }
        .addons-item:focus-visible {
            box-shadow: inset 0 0 0 2px var(--SmartThemeQuoteColor);
        }
        .addons-item i {
            width: 18px;
            text-align: center;
            font-size: 14px;
            opacity: 0.85;
            flex: 0 0 auto;
        }
        .addons-item.open i { color: var(--SmartThemeQuoteColor); opacity: 1; }
        .addons-item .addons-label {
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .addons-count {
            flex: 0 0 auto;
            min-width: 20px;
            height: 18px;
            padding: 0 6px;
            border-radius: 999px;
            background: #f0a93a;
            color: #1a1204;
            font-size: 11px;
            font-weight: 700;
            line-height: 18px;
            text-align: center;
        }
        .addons-pop hr {
            border: 0;
            border-top: 1px solid var(--SmartThemeBorderColor);
            margin: 5px 4px;
            opacity: 0.6;
        }
        .addons-manage { opacity: 0.88; font-size: 13px; }
        .ptitle-name {
            flex: 0 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: 14px;
            font-weight: 600;
            padding: 0 2px;
        }
        .people-seg {
            flex: 0 0 auto;
            display: inline-flex;
            align-items: center;
            margin-left: 6px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 7px;
            overflow: hidden;
        }
        .pseg-btn {
            height: 24px;
            padding: 0 7px;
            font-size: 11.5px;
            line-height: 1;
            white-space: nowrap;
            color: var(--SmartThemeBodyColor);
        }
        .pseg-btn + .pseg-btn {
            border-left: 1px solid var(--SmartThemeBorderColor);
        }
        .pseg-btn:not([aria-pressed="true"]):hover {
            background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent);
        }
        .pseg-btn[aria-pressed="true"] {
            background: var(--SmartThemeQuoteColor);
            color: oklch(from var(--SmartThemeQuoteColor) clamp(0, (0.62 - l) * 1000, 1) 0 0);
            font-weight: 600;
        }
        @media (prefers-reduced-motion: reduce) {
            .addons-pop, .addons-item, .pseg-btn { transition: none !important; }
        }
        .row-name { display: none; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rail.names .row-btn { justify-content: flex-start; padding: 0 9px; height: 36px; }
        .rail.names .row-name { display: block; }
        @media (max-width: 899px) {
            .rail.names .row-btn { justify-content: center; padding: 0; height: 40px; }
            .rail.names .row-name { display: none; }
        }

        /* The name of an icon, beside it, at once. */
        .tip {
            position: absolute;
            left: calc(var(--stdesk-layout-strip, 60px) + 6px);
            padding: 4px 10px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 8px;
            background-color: var(--SmartThemeBlurTintColor);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
            font-size: 13px;
            white-space: nowrap;
            transform: translateY(-50%);
            pointer-events: none;
            z-index: 25;
        }

        .ptitle {
            position: absolute;
            top: 0;
            height: var(--stdesk-quick-h, 46px);
            display: flex;
            align-items: center;
            gap: 2px;
            padding: 0 6px 0 8px;
            background-color: var(--SmartThemeBlurTintColor);
            border-bottom: 1px solid var(--SmartThemeBorderColor);
            pointer-events: auto;
            overflow: hidden;
        }
        .ptitle.left { left: var(--stdesk-layout-strip, 60px); width: var(--dock, 0px); border-right: 1px solid var(--SmartThemeBorderColor); }
        .ptitle.right { right: 0; width: var(--right, 0px); border-left: 1px solid var(--SmartThemeBorderColor); }
        .ptabs { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 2px; }
        .ptab { min-width: 0; height: 30px; padding: 0 8px; border-radius: 8px; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.78; }
        .ptab:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); }
        .ptab.active { opacity: 1; font-weight: 600; }
        .ptab.active:only-child { font-size: 15px; pointer-events: none; }
        .pbtn { flex: 0 0 auto; width: 28px; height: 30px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; font-size: 13px; opacity: 0.55; }
        .pbtn:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); }
        .pbtn.set { color: var(--SmartThemeQuoteColor); opacity: 1; }

        .quick {
            position: absolute;
            top: 0;
            left: calc(var(--stdesk-layout-strip, 60px) + var(--dock, 0px));
            right: var(--right, 0px);
            height: var(--stdesk-quick-h, 46px);
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 0 12px 0 16px;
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
        .find.keep.set { color: var(--SmartThemeQuoteColor); opacity: 1; }
        /* The header is hidden: touch and the keyboard bring it here, the mouse needs no click. */
        .top-grip {
            position: absolute;
            top: 0;
            left: calc((100vw + var(--stdesk-layout-strip, 60px) + var(--dock, 0px) - var(--right, 0px)) / 2 - 40px);
            width: 80px;
            height: 12px;
            pointer-events: auto;
        }
        .top-grip::before { content: ''; position: absolute; left: 22px; top: 3px; width: 36px; height: 3px; border-radius: 2px; background: var(--SmartThemeBodyColor); opacity: 0.22; }
        .top-grip:focus-visible { outline-offset: -1px; }
        /* A panel over the whole page: only its title and the strip stay. */
        :host(.big) .ptitle.left { width: calc(100vw - var(--stdesk-layout-strip, 60px)); }
        :host(.big) :is(.ptitle.right, .resize-handle, .quick, .top-grip, .scroll-end) { display: none; }
        /* Focus, and the header that hides: from the edges, over the chat */
        .rail.over, .quick.over, .ptitle.over { box-shadow: 0 0 24px rgba(0, 0, 0, 0.45); }
        .quick.over.alone { left: 0; right: 0; }
        @media (prefers-reduced-motion: no-preference) {
            .rail.over { animation: from-left 140ms ease-out; }
            .quick.over { animation: from-top 140ms ease-out; }
        }
        @keyframes from-left { from { transform: translateX(-100%); } }
        @keyframes from-top { from { transform: translateY(-100%); } }
        .quick-who { display: flex; align-items: baseline; gap: 12px; min-width: 0; flex: 1 1 auto; }
        .quick-who button { padding: 0; margin: 0; border: 0; background: none; color: inherit; font-family: inherit; cursor: pointer; text-align: left; }
        .quick-who button[hidden] { display: none; }
        .quick-who button:hover { opacity: 1; text-decoration: underline; text-underline-offset: 4px; text-decoration-thickness: 1px; }
        .quick-char { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .quick-who { align-items: center; }
        .quick-who .quick-chat, .quick-who .quick-new { display: flex; align-items: center; height: 30px; padding: 0 9px; border-radius: 9px; font-size: 13.5px; opacity: 0.8; white-space: nowrap; }
        .quick-who .quick-chat { min-width: 0; gap: 7px; margin-left: -9px; } .quick-who .quick-char + .quick-chat { margin-left: 0; } .quick-chat span { min-width: 0; overflow: hidden; text-overflow: ellipsis; } .quick-chat i { font-size: 9.5px; opacity: 0.7; }
        .quick-who .quick-new { flex: 0 0 auto; gap: 7px; opacity: 0.82; } .quick-new i { font-size: 11.5px; }
        .quick-who :is(.quick-chat, .quick-new):hover, .quick-who .quick-chat[aria-expanded="true"] { opacity: 1; text-decoration: none; background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); }
        .ai { flex: 0 1 auto; min-width: 0; display: flex; align-items: center; height: 32px; border: 1px solid var(--SmartThemeBorderColor); border-radius: 16px; overflow: hidden; }
        .chip { min-width: 0; height: 100%; display: inline-flex; align-items: center; gap: 8px; padding: 0 6px; font-size: 13.5px; }
        .chip:first-child { padding-left: 13px; flex: 0 1 auto; }
        .chip:last-child { padding-right: 14px; flex: 0 2 auto; }
        .chip:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); }
        .chip i { width: 14px; font-size: 13px; opacity: 0.75; flex: 0 0 auto; }
        .chip .chip-ico { width: 18px; height: 18px; border-radius: 5px; object-fit: cover; flex: 0 0 auto; }
        .chip-ai { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 100%; margin-left: -13px; padding: 0 9px 0 13px; flex: 0 0 auto; }
        .chip-ai:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 12%, transparent); }
        .chip-ai + .chip-text { margin-left: -6px; }
        .ai-words { font-size: 12.5px; color: var(--SmartThemeQuoteColor); white-space: nowrap; }
        .ai-words:empty { display: none; }
        .ai-dot { position: absolute; left: 25px; top: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--SmartThemeQuoteColor); }
        .row-btn.unsaved { position: relative; }
        .row-btn.unsaved::after { content: ''; position: absolute; right: 9px; top: 8px; width: 7px; height: 7px; border-radius: 50%; background: var(--SmartThemeQuoteColor); }
        .chip .chip-text { max-width: 210px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .chip-model { opacity: 0.78; }
        .chip-model:hover { opacity: 1; }
        .find { flex: 0 0 auto; width: 34px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 10px; font-size: 14px; opacity: 0.65; }
        .find:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 9%, transparent); }
        /* Narrow: first the chat's name goes, then the model. */
        .quick { container-type: inline-size; }
        @container (max-width: 760px) { .quick-new span { display: none; } }
        @container (max-width: 620px) { .quick-chat span, .ai-words { display: none; } .quick-who { gap: 4px; } .chip .chip-text { max-width: 130px; } }
        @container (max-width: 400px) { .quick-new { display: none !important; } .chip-model { display: none; } .chip:first-child { padding-right: 13px; } }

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
        .menu-item .what { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; } .menu-item small { display: block; overflow: hidden; text-overflow: ellipsis; font-size: 12px; font-weight: 400; opacity: 0.75; color: var(--SmartThemeBodyColor); }
        .menu-item:hover, .menu-item.kb-active { box-shadow: inset 0 0 0 1px var(--SmartThemeBorderColor); background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 10%, transparent); }
        .menu-item.active { color: var(--SmartThemeQuoteColor); font-weight: 600; }
        .menu-item.go { opacity: 0.75; border-bottom: 1px solid var(--SmartThemeBorderColor); border-radius: 6px 6px 0 0; margin-bottom: 4px; }
        .menu-item.go::before { content: none; }
        .menu-item.go::after { content: '\\203A'; margin-left: auto; padding-left: 10px; }
        .menu-empty { padding: 8px; opacity: 0.7; font-size: 12.5px; }

        .menu:has(> .ai-panel) { width: 340px; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); padding: 10px 14px; border-radius: 14px; overflow-y: auto; }
        .ai-panel { font-size: 14px; }
        .ai-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 42px; }
        .ai-name { opacity: 0.7; flex: 0 0 auto; }
        .ai-pick { display: flex; align-items: center; gap: 10px; flex: 0 1 210px; min-width: 0; height: 32px; padding: 0 11px; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; }
        .ai-pick span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
        .ai-pick i, .ai-go i { font-size: 10.5px; opacity: 0.55; }
        .ai-seg { display: flex; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; overflow: hidden; }
        .ai-seg button { min-height: 30px; padding: 3px 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.2; }
        .ai-seg small { font-size: 11px; opacity: 0.8; font-weight: 400; }
        .ai-seg button[aria-pressed="true"] small { opacity: 1; }
        .ai-seg small:empty { display: none; }
        .ai-hint { text-align: right; font-size: 12px; opacity: 0.78; margin: 2px 0 6px; }
        .ai-seg button + button { border-left: 1px solid var(--SmartThemeBorderColor); }
        .ai-seg button[aria-pressed="true"] { background: var(--SmartThemeQuoteColor); color: oklch(from var(--SmartThemeQuoteColor) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; }
        .ai-seg.none { opacity: 0.75; }
        .ai-pick:hover, .ai-go:hover, .ai-seg button:not([aria-pressed="true"]):hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .ai-limit { display: flex; align-items: center; gap: 8px; }
        .ai-limit span { opacity: 0.78; font-size: 13px; }
        .ai-limit input { width: 74px; height: 30px; padding: 0 10px; text-align: right; font: inherit; color: inherit; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; background: none; outline: none; }
        .ai-limit input:focus { border-color: var(--SmartThemeQuoteColor); }
        .ai-group { margin: 6px 0; padding: 4px 0; border: solid color-mix(in srgb, var(--SmartThemeBorderColor) 60%, transparent); border-width: 1px 0; }
        .ai-setting .ai-name { flex: 0 1 auto; min-width: 60px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-value { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; max-width: 210px; flex: 0 0 auto; }
        .ai-value span { opacity: 0.78; font-size: 13px; max-width: 70px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-value input, .ai-value select, .ai-value textarea { height: 30px; padding: 0 10px; font: inherit; color: inherit; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; background: none; outline: none; box-sizing: border-box; min-width: 0; margin: 0; }
        .ai-value input { width: 74px; text-align: right; }
        .ai-off { opacity: 0.6; }
        .ai-value select { max-width: 176px; padding: 0 6px; cursor: pointer; text-overflow: ellipsis; }
        .ai-value option { color: var(--SmartThemeBodyColor); background: var(--SmartThemeBlurTintColor); }
        .ai-value textarea { width: 176px; height: auto; min-height: 30px; max-height: 104px; padding: 5px 10px; line-height: 1.35; resize: none; field-sizing: content; }
        .ai-value :is(input, select, textarea):focus { border-color: var(--SmartThemeQuoteColor); }
        .ai-switch { position: relative; width: 40px; height: 22px; border: 1px solid var(--SmartThemeBorderColor); border-radius: 11px; }
        .ai-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: currentColor; opacity: 0.6; transition: translate 0.12s; }
        .ai-switch[aria-checked="true"] { background: var(--SmartThemeQuoteColor); }
        .ai-switch[aria-checked="true"]::after { translate: 18px; background: #14161c; opacity: 1; }
        .ai-back { width: 24px; height: 24px; border-radius: 7px; font-size: 11.5px; opacity: 0.55; }
        .ai-back:hover, .ai-more:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .ai-more { width: 100%; min-height: 30px; border-radius: 9px; opacity: 0.7; font-size: 13px; overflow-wrap: anywhere; }
        .ai-lead { text-align: left; }
        .ai-add > input { width: 100%; height: 32px; padding: 0 10px; margin: 2px 0 6px; font: inherit; color: inherit; border: 1px solid var(--SmartThemeBorderColor); border-radius: 9px; background: none; outline: none; box-sizing: border-box; }
        .ai-add > input:focus { border-color: var(--SmartThemeQuoteColor); }
        .ai-offers { max-height: min(380px, 55vh); overflow-y: auto; margin: 0 -8px; }
        .ai-offer { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 8px; border-radius: 9px; cursor: pointer; }
        .ai-offer[hidden] { display: none; }
        .ai-offer:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent); }
        .ai-offer input { appearance: none; flex: none; display: grid; place-content: center; margin: 0; width: 17px; height: 17px; border: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor) 45%, transparent); border-radius: 5px; cursor: pointer; }
        .ai-offer input:checked { border-color: var(--SmartThemeQuoteColor); background: var(--SmartThemeQuoteColor); }
        .ai-offer input:checked::before { content: ""; width: 10px; height: 10px; background: #14161c; clip-path: polygon(14% 44%, 0 65%, 40% 100%, 100% 16%, 84% 4%, 38% 67%); }
        .ai-offer input:focus-visible { outline: 2px solid var(--SmartThemeQuoteColor); outline-offset: 2px; }
        .ai-offer span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-offer small { flex: 0 1 auto; max-width: 45%; opacity: 0.78; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ai-note { color: var(--SmartThemeQuoteColor); opacity: 1; }
        .ai-unsaved { color: var(--SmartThemeQuoteColor); }
        .ai-what::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 8px; border-radius: 50%; background: currentColor; vertical-align: middle; }
        .ai-save { height: 30px; padding: 0 14px; border: 1px solid currentColor; border-radius: 9px; font-weight: 600; }
        .ai-save:disabled { opacity: 0.5; }
        .ai-panel hr { border: 0; border-top: 1px solid var(--SmartThemeBorderColor); margin: 6px 0; opacity: 0.6; }
        .ai-go { display: flex; align-items: center; justify-content: space-between; width: calc(100% + 16px); height: 36px; margin: 0 -8px; padding: 0 8px; border-radius: 9px; }

        .hint {
            position: absolute;
            top: 18px;
            left: 50%;
            transform: translateX(-50%);
            max-width: min(560px, 92vw);
            padding: 9px 16px;
            border: 1px solid var(--SmartThemeBorderColor);
            border-radius: 12px;
            background-color: var(--SmartThemeBlurTintColor);
            box-shadow: 0 6px 22px rgba(0, 0, 0, 0.4);
            font-size: 13.5px;
            text-align: center;
            pointer-events: none;
            z-index: 30;
        }

        .inspector-backdrop {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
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
            top: var(--stdesk-quick-h, 46px);
            bottom: 0;
            width: 9px;
            cursor: ew-resize;
            pointer-events: auto;
            z-index: 20;
        }
        .resize-handle:hover { background-color: var(--SmartThemeQuoteColor); opacity: 0.35; }
        .resize-handle.left { left: calc(var(--stdesk-layout-strip, 60px) + var(--dock, 0px) - 4px); }
        .resize-handle.right { right: calc(var(--right, 0px) - 4px); }

        .scroll-end {
            position: absolute;
            /* beside the text: the chat's middle + half a page, never past the window's edge */
            left: min(calc((100vw + var(--stdesk-layout-strip, 60px) + var(--dock, 0px) - var(--right, 0px) + var(--stdesk-read-w, 100vw)) / 2 + 12px), calc(100vw - var(--right, 0px) - 54px));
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
    let railNames = false;       // the names beside the strip's icons
    let lastTab = {};            // the tab last used of an icon with several
    let focus = false;           // only the chat (Alt+Z)
    let ctxInfo = { used: 0, maxCtx: 0, pct: 0 };
    let completionMode = 'all';  // what is shown: chat or text, by the connection (all: not known yet)
    let host = null;
    let root = null;
    let ui = null;
    let built = false;
    let leftKey = null;          // drawer shown on the left (or about to open there)
    let pinnedKey = null;        // drawer pinned on the right
    let pinnedEl = null;
    let firstWidth = DEFAULT_W;  // of a panel nobody has dragged yet
    let widths = {};             // icon of the strip -> the width its panel was dragged to
    let big = null;              // the panel over the whole page: { key, pinned: it was pinned at the right }
    let keepHead = false;        // the header stays (its pin)
    let menuKind = '';
    let menuByKey = false;       // opened with the keyboard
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
    let openaiMod = null;
    let openaiLoading = null;
    let stEventsAttached = false;
    let ctxTimer = null;
    let pinRetryTimer = null;
    let chatBindTimer = null;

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
            if (Number.isFinite(v) && v >= MIN_W) return Math.round(v);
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
    // SillyTavern's own pins (three panels) and the strip's panels don't go
    // together: the pins rest while the strip is on. Only the classes change, so
    // SillyTavern's setting stays, and its checkbox says what to bring back.
    const NATIVE_PINS = [['#right-nav-panel', '#rm_button_panel_pin'], ['#left-nav-panel', '#lm_button_panel_pin'], ['#WorldInfo', '#WI_panel_pin']];
    let pinObs = null;
    function restNativePins() {
        let rested = false;
        for (const [sel] of NATIVE_PINS) {
            const el = document.querySelector(sel);
            if (!el || !el.classList.contains('pinnedOpen') || el.classList.contains('stdesk-layout-pinned')) continue;
            el.classList.remove('pinnedOpen');
            rested = true;
        }
        if (!rested) return;
        // (the icons get their class right after the panel, in the same step)
        for (const p of PANELS) if (p.key !== pinnedKey) toggleOf(p)?.querySelectorAll('.drawerPinnedOpen').forEach(i => i.classList.remove('drawerPinnedOpen'));
        // Pinned panels may be open together; without pins it is one at a time.
        const open = PANELS.filter(p => p.key !== pinnedKey && drawerElOf(p)?.classList.contains('openDrawer'));
        for (const p of open.slice(1)) internal(() => toggleOf(p)?.click());
    }
    function watchNativePins() {
        restNativePins();
        if (pinObs) return;
        // SillyTavern puts its pins on while it starts, often after us.
        pinObs = new MutationObserver(() => { if (on && showStrip) restNativePins(); });
        for (const [sel] of NATIVE_PINS) { const el = document.querySelector(sel); if (el) pinObs.observe(el, { attributes: true, attributeFilter: ['class'] }); }
    }
    function restoreNativePins() {
        if (!pinObs) return;
        pinObs.disconnect(); pinObs = null;
        for (const [sel, box] of NATIVE_PINS) {
            if (!pinCheckboxChecked(box)) continue;
            document.querySelector(sel)?.classList.add('pinnedOpen');
            document.querySelector(sel)?.parentElement?.querySelector('.drawer-icon')?.classList.add('drawerPinnedOpen');
        }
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
        const strip = cfgOverride && typeof cfgOverride === 'object' ? cfgOverride.strip !== false : showStrip;
        if (!strip && nativePinned()) return 'native pinned panels are in use'; // (with the strip they rest: restNativePins)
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

    // ---- The room of the panels, in pixels ----
    // Never a value on <body>: everything in the page would be worked out anew at each click, the
    // whole chat too (38 ms; this way 1). The two values belong to the elements that use them and
    // aren't inherited; a sheet of ours holds them (SillyTavern empties the style of #sheld at times).
    const ROOM = { left: '--stdesk-layout-dock', right: '--stdesk-layout-right' }, room = { left: 0, right: 0 };
    for (const name of Object.values(ROOM)) { try { CSS.registerProperty({ name, syntax: '*', inherits: false }); } catch { /* it is, from before */ } }
    let roomSheet = null;
    function setRoom(side, px) {
        if (roomSheet && room[side] === (px || 0)) return;
        room[side] = px || 0;
        if (!roomSheet) {
            roomSheet = new CSSStyleSheet();
            roomSheet.replaceSync('#sheld, #top-settings-holder > .drawer > .drawer-content {}');
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, roomSheet];
        }
        const own = side === 'left' ? '--dock' : '--right', rule = roomSheet.cssRules[0].style;
        if (px) { rule.setProperty(ROOM[side], `${px}px`); host?.style.setProperty(own, `${px}px`); } else { rule.removeProperty(ROOM[side]); host?.style.removeProperty(own); }
    }
    function dropRoom() {
        setRoom('left', 0); setRoom('right', 0);
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== roomSheet); roomSheet = null;
    }

    // ---- SillyTavern's one rule that asks the whole page ----
    // "body:has(.drawer-content.maximized) #top-settings-holder:has(…) { z-index }" lifts the panels over
    // the character's window. For it Chromium looks at every element of the page whenever a panel opens or
    // closes (24 ms with a long chat). While this part is on the rule rests, and a class does the same.
    const LIFT = 'stdesk-lift';
    let rested = null, liftObs = null;
    function syncLift() {
        const holder = document.querySelector('#top-settings-holder');
        if (!holder || !rested) return;
        const over = !!document.querySelector('#character_popup.open') || !!holder.querySelector('.drawer-content:is(.maximized, .open)');
        if (!over && !holder.classList.contains(LIFT)) return;
        const yes = over && !!holder.querySelector('.drawer-content.openDrawer:not(.fillLeft):not(.fillRight)');
        if (holder.classList.contains(LIFT) !== yes) holder.classList.toggle(LIFT, yes);
    }
    function restRule() {
        if (rested) return;
        for (const sheet of document.styleSheets) {
            let rules; try { rules = sheet.cssRules; } catch { continue; } // (of another site)
            const i = [...rules].findIndex(r => /^body:has\(\.drawer-content\.maximized\)/.test(r.selectorText || '') && r.style.length === 1 && r.style.zIndex);
            if (i < 0) continue;
            rested = { sheet, i, css: rules[i].cssText };
            sheet.deleteRule(i);
            break;
        }
        if (rested) { liftObs = new MutationObserver(syncLift); for (const [sel, subtree] of [['#character_popup', false], ['#top-settings-holder', true]]) { const e = document.querySelector(sel); if (e) liftObs.observe(e, { attributes: true, attributeFilter: ['class'], subtree }); } }
        syncLift();
    }
    function wakeRule() {
        liftObs?.disconnect(); liftObs = null;
        document.querySelector('#top-settings-holder')?.classList.remove(LIFT);
        if (rested) { try { rested.sheet.insertRule(rested.css, Math.min(rested.i, rested.sheet.cssRules.length)); } catch { /* the sheet is gone */ } }
        rested = null;
    }

    // ---- dock / pin state on <body> ----
    let cancelActiveDrag = null;
    const stripWidth = () => (!showStrip ? 0 : (railNames && (window.innerWidth || 1280) >= 900 ? 148 : 60));
    // Every panel has a width of its own (the tabs of one icon share it), as wide as the window
    // allows: the chat keeps 360 pixels. What was dragged stays as it is when the window is too
    // small for it; only what is shown is less.
    const widthKey = key => groupOf(key)?.key || key;
    const ownWidth = key => widths[widthKey(key)] ?? firstWidth;
    const budget = () => Math.max(MIN_W, (window.innerWidth || 1280) - stripWidth() - MIN_CHAT);
    function shownWidths() {
        // (the character's form needs room: a width of its own while it is open)
        const wish = key => (!key ? 0 : wide && key === 'characters' ? Math.max(ownWidth(key), cardWidth) : ownWidth(key));
        const all = budget();
        let left = Math.min(wish(leftKey), all), right = Math.min(wish(pinnedKey), all);
        if (left && right && left + right > all) {
            const half = Math.max(MIN_W, Math.floor(all / 2));
            left = Math.min(left, Math.max(MIN_W, all - Math.min(right, half)));
            right = Math.min(right, Math.max(MIN_W, all - left));
        }
        return { left: Math.round(left), right: Math.round(right) };
    }
    function fitPanels() {
        if (!on || !showStrip || (!leftKey && !pinnedKey)) return;
        const w = shownWidths();
        if (leftKey) setRoom('left', w.left);
        if (pinnedKey) setRoom('right', w.right);
        markPanels();
    }
    // Which panel has room for SillyTavern's own columns, and which one is over the whole page.
    const marked = new Set();
    function markPanels() {
        const now = new Map();
        const w = shownWidths(), isBig = !!big && big.key === leftKey;
        for (const [key, px] of [[leftKey, isBig ? (window.innerWidth || 1280) - stripWidth() : w.left], [pinnedKey, w.right]]) { const e = key && drawerElOf(panelByKey(key)); if (e) now.set(e, [px >= ROOMY_W, isBig && key === leftKey]); }
        for (const e of new Set([...marked, ...now.keys()])) {
            const [roomy, whole] = now.get(e) || [false, false];
            e.classList.toggle(ROOMY_CLASS, roomy); e.classList.toggle(BIG_CLASS, whole);
            if (roomy || whole) marked.add(e); else marked.delete(e);
        }
        host?.classList.toggle('big', isBig);
    }
    function syncChromeVisibility() {
        if (!ui) return;
        // (another panel: it has its own size; the tabs of one icon go on in the same)
        if (big && big.key !== leftKey) { if (leftKey && widthKey(leftKey) === widthKey(big.key)) big = { key: leftKey, pinned: false }; else big = null; }
        const hides = headHides(), left = !focus || peek.left || !!leftKey, top = (!focus && !hides) || peek.top;
        ui.rail.hidden = !left || !showStrip;
        ui.quick.hidden = !top || !showQuick;
        ui.grip.hidden = !hides || top;
        ui.leftHandle.hidden = !leftKey || !showStrip;
        ui.rightHandle.hidden = !pinnedKey || !showStrip;
        for (const e of [ui.rail, ui.titles.left]) e.classList.toggle('over', focus);
        ui.quick.classList.toggle('over', focus || hides);
        ui.keep.hidden = focus || !showStrip;
        ui.titles.left.querySelector('.pin').hidden = focus || !!big;
        if (peek.left || peek.top) ui.hint.hidden = true;
        ui.quick.classList.toggle('alone', focus && !left);
        document.body.classList.toggle(FOCUS_CLASS + '-left', focus && left);
        document.body.classList.toggle(FOCUS_CLASS + '-top', focus && top);
        ui.tip.hidden = true;
        markPanels();
        syncTitles();
    }
    let wide = false, cardWidth = CARD_W;
    function setWide(next) {
        if (wide === !!next) return;
        wide = !!next;
        if (leftKey === 'characters') applyDock();
        if (pinnedKey === 'characters') applyRight();
    }
    function applyDock() {
        if (!on || !showStrip) return;
        fitPanels();
        syncChromeVisibility();
    }
    function clearDock() {
        if (room.left) setRoom('left', 0);
        syncChromeVisibility();
    }
    function applyRight() {
        if (!on || !showStrip) return;
        fitPanels();
        syncChromeVisibility();
    }
    function clearRight() {
        if (room.right) setRoom('right', 0);
        syncChromeVisibility();
    }
    function readNames() {
        try { return localStorage.getItem(NAMES_KEY) === '1'; } catch { return false; }
    }
    function setRailNames(next) {
        railNames = Boolean(next);
        document.body.classList.toggle(NAMES_CLASS, Boolean(on && showStrip && railNames));
        if (ui) ui.rail.classList.toggle('names', railNames);
        fitPanels();
    }

    // ---- What hides by itself ----
    // The header, always (its pin keeps it): the chat begins at the top of the page, and the mouse
    // near the top brings the header over it, so nothing jumps. Focus: only the chat. There the
    // left edge brings the strip too (what it opens lies over the chat). Alt+Z, + and Esc.
    const EDGE = 6, NEAR = 28, TOP = 32;
    const headHides = () => on && showStrip && showQuick && !focus && !keepHead;
    const watching = () => on && (focus || headHides());
    const peek = { left: false, top: false }, waits = { left: 0, top: 0 };
    let mouse = null;            // where it was last: what a closed list left open goes then
    let focusBack = null, focusPin = null, hintTimer = 0;
    // (a list or an open panel holds what it hangs on)
    const typing = () => { const a = root?.activeElement; return !!a && ui.quick.contains(a) && a.matches(':focus-visible'); };
    const held = side => (ui && !ui.menu.hidden) || (side === 'left' ? !!leftKey : typing());
    function setPeek(side, next) {
        clearTimeout(waits[side]); waits[side] = 0;
        if (peek[side] === next || (!next && held(side))) return;
        peek[side] = next;
        syncChromeVisibility();
    }
    function aim(side, near, ms) {
        if (near === peek[side]) { clearTimeout(waits[side]); waits[side] = 0; return; }
        waits[side] ||= setTimeout(() => { waits[side] = 0; if (watching()) setPeek(side, near); }, ms);
    }
    const dropWaits = () => { for (const s of ['left', 'top']) { clearTimeout(waits[s]); waits[s] = 0; } };
    function onEdgeMove(e) {
        if (!watching()) return;
        mouse = { x: e.clientX, y: e.clientY };
        if (e.buttons) { dropWaits(); return; }
        nearEdges();
    }
    // (above the chat, not above a panel beside it)
    const overChat = x => focus || (x >= stripWidth() + room.left && x <= (window.innerWidth || 1280) - room.right);
    function nearEdges() {
        const { x, y } = mouse, high = (showQuick ? 46 : 0) + (showStrip ? 0 : 45);
        const up = overChat(x) && y <= (peek.top ? high + NEAR : TOP);
        if (focus) { const left = showStrip && x <= (peek.left ? stripWidth() + NEAR : EDGE); aim('left', left, left ? 90 : 350); }
        aim('top', up, up ? 120 : 400);
    }
    // Over the edge and out of the page: there it is, long enough to come back.
    function onEdgeLeave(e) {
        if (!watching() || e.buttons) return;
        for (const [side, out] of [['left', focus && showStrip && e.clientX <= EDGE], ['top', overChat(e.clientX) && e.clientY <= EDGE]]) {
            if (out) setPeek(side, true);
            clearTimeout(waits[side]); waits[side] = 0;
            aim(side, false, 900);
        }
    }
    function sayHint(key, times, text) {
        let n = 0;
        try { n = Number(localStorage.getItem(key)) || 0; } catch { /* storage off */ }
        if (n >= times) return;
        try { localStorage.setItem(key, String(n + 1)); } catch { /* storage off */ }
        ui.hint.textContent = text;
        ui.hint.hidden = false;
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => { if (ui) ui.hint.hidden = true; }, 7000);
    }
    function watchEdges() {
        const yes = watching();
        window[yes ? 'addEventListener' : 'removeEventListener']('mousemove', onEdgeMove, { passive: true, capture: true });
        document.documentElement[yes ? 'addEventListener' : 'removeEventListener']('mouseleave', onEdgeLeave);
        document.body.classList.toggle(HEAD_CLASS, headHides());
        if (!yes) { dropWaits(); mouse = null; }
    }
    // (more or less room above the chat: its end stays its end)
    function keepingEnd(run) {
        const chat = document.querySelector('#chat'), atEnd = chat && chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
        run();
        if (atEnd) chat.scrollTop = chat.scrollHeight;
    }
    function setKeepHead(next) {
        if (keepHead === !!next) return;
        keepHead = !!next;
        try { if (keepHead) localStorage.setItem(KEEP_KEY, '1'); else localStorage.removeItem(KEEP_KEY); } catch { /* storage off */ }
        if (!on || !ui) return;
        syncKeep();
        // (let go under the mouse it stays until the mouse is gone)
        peek.top = !keepHead && !ui.quick.hidden;
        keepingEnd(() => { watchEdges(); syncChromeVisibility(); });
    }
    function syncKeep() {
        ui.keep.classList.toggle('set', keepHead);
        ui.keep.setAttribute('aria-pressed', String(keepHead));
        ui.keep.title = keepHead ? 'Let the header hide' : 'Keep the header here';
        ui.keep.setAttribute('aria-label', 'Keep the header here');
    }

    // ---- One panel over the whole page ----
    function setBig(side) {
        if (!on || focus && side === 'right') return;
        closeMenu();
        if (big) {
            const { key, pinned } = big;
            big = null;
            const e = drawerElOf(panelByKey(key));
            if (pinned && leftKey === key && !pinnedKey && e?.classList.contains('openDrawer')) pinDrawer(key, e);
        } else if (side === 'right') {
            const key = pinnedKey;
            unpinDrawer();
            if (leftKey === key) big = { key, pinned: true };
        } else if (leftKey) big = { key: leftKey, pinned: false };
        syncChromeVisibility();
    }
    // SillyTavern stops the AI with Escape, or closes one of its own: the message editor, a dialog, a floating window, the list of commands.
    const FLOATS = '#curEditTextarea, #mes_stop, #dialogue_popup, #select_chat_popup, #character_popup, #dialogue_del_mes_cancel, #logprobsViewer, #cfgConfig, #floatingPrompt, .autoComplete-wrap, #movingDivs > div:has(.floating_panel_close, .dragClose), .draggable';
    const needsEsc = () => document.body.dataset.generating === 'true' || !!kit.dialogOpen?.() || [...document.querySelectorAll(FLOATS)].some(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    function setFocus(next) {
        if (!on || !ui || focus === !!next) return focus;
        keepingEnd(() => changeFocus(!!next));
        return focus;
    }
    function changeFocus(next) {
        focus = next;
        dropWaits();
        peek.left = peek.top = false;
        big = null;
        closeMenu();
        kit.chatscreen?.close();
        watchEdges();
        document.body.classList.toggle(FOCUS_CLASS, focus);
        clearTimeout(hintTimer);
        ui.hint.hidden = true;
        syncStay();
        if (focus) {
            // Nothing stays pinned: that panel opens like the others, and is pinned again afterwards.
            focusBack = leftKey;
            focusPin = pinnedKey;
            if (pinnedKey) onTitleClose('right');
            if (leftKey) openPanel(leftKey); // (closes it)
            sayHint(HINT_KEY, 2, 'Only the chat. Alt+Z or Esc: back. The left edge brings the panels, the top edge the header.');
        } else {
            const pin = focusPin, back = leftKey && leftKey !== pin ? leftKey : focusBack;
            focusBack = focusPin = null;
            const again = () => { if (on && !focus && showStrip && back && back !== pinnedKey && !leftKey) openPanel(back); };
            if (!pin || !showStrip) again();
            else {
                if (leftKey !== pin) openPanel(pin);
                const wait = n => { if (!on || focus) return; const d = drawerElOf(panelByKey(pin)); if (d?.classList.contains('openDrawer')) { pinDrawer(pin, d); again(); } else if (n < 30) setTimeout(wait, 40, n + 1); };
                wait(0);
            }
        }
        syncChromeVisibility();
    }
    // The strip shows what is open; the panel's title has its tabs, pin and close.
    function syncTitles() {
        if (!ui) return;
        for (const g of STRIP) {
            const act = g.tabs.includes(leftKey) || g.tabs.includes(pinnedKey);
            ui.rows[g.key].classList.toggle('active', act);
            ui.rows[g.key].setAttribute('aria-expanded', String(act));
        }

        for (const side of ['left', 'right']) {
            const key = side === 'left' ? leftKey : pinnedKey, bar = ui.titles[side];
            bar.hidden = !showStrip || !key;
            const size = bar.querySelector('.size'), whole = side === 'left' && !!big;
            if (size.dataset.whole !== String(whole)) {
                size.dataset.whole = String(whole);
                size.title = whole ? 'Smaller (Esc)' : 'Enlarge';
                size.setAttribute('aria-label', whole ? 'Make the panel smaller' : 'Enlarge the panel');
                size.querySelector('i').className = whole ? 'fa-solid fa-compress' : 'fa-solid fa-expand';
            }
            const g = key && groupOf(key);
            if (!g) { bar.dataset.now = ''; continue; }
            const tabs = side === 'right' ? [key] : g.tabs.filter(k => k !== pinnedKey);
            const isPeople = key === 'characters' && !!kit.people?.setMode;
            const pMode = isPeople ? (kit.people.shown?.() || 'own') : '';
            const page = key === 'settings' && !!kit.parts.plus?.isPageOpen?.(), now = `${key}|${tabs}|${page}|${pMode}`;
            if (bar.dataset.now === now) continue;
            bar.dataset.now = now;
            const wrap = bar.querySelector('.ptabs');
            if (isPeople) {
                const seg = el('div', 'people-seg');
                seg.setAttribute('role', 'group');
                seg.setAttribute('aria-label', 'Character list view');
                for (const [m, label, guide] of [
                    ['own', "SillyTavern's list", 'people-mode-own'],
                    ['list', 'With chats', 'people-mode-list'],
                ]) {
                    const b = el('button', 'pseg-btn', label);
                    b.type = 'button';
                    b.setAttribute('aria-pressed', String(pMode === m));
                    b.setAttribute('data-guide', guide);
                    b.addEventListener('click', () => { kit.people?.setMode?.(m); syncTitles(); });
                    seg.append(b);
                }
                const titleName = el('span', 'ptitle-name', 'Characters');
                titleName.setAttribute('data-guide', 'layout-tab-characters');
                wrap.replaceChildren(titleName, seg);
                continue;
            }
            wrap.replaceChildren(...tabs.map(k => {
                const p = panelByKey(k), b = el('button', 'ptab' + (k === key && !page ? ' active' : ''), p.label);
                b.type = 'button';
                b.title = p.label;
                b.setAttribute('data-guide', 'layout-tab-' + k);
                if (k === key && !page) b.setAttribute('aria-current', 'true');
                b.addEventListener('click', () => { if (k !== key) openPanel(k); else kit.parts.plus?.closePage?.(); });
                return b;
            }));
            if (g.key === 'settings' && kit.parts.plus?.openPage) {
                const b = el('button', 'ptab' + (page ? ' active' : ''), 'SillyTavern+');
                if (page) b.setAttribute('aria-current', 'true');
                b.type = 'button';
                b.title = 'SillyTavern+';
                b.setAttribute('data-guide', 'layout-hub');
                b.addEventListener('click', () => { if (on) kit.parts.plus?.openPage?.(); });
                wrap.append(b);
            }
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
        const wasOpen = drawer.classList.contains('openDrawer');
        internal(() => toggle.click());
        if (wasOpen) {
            leftKey = null;
            pendingKey = null;
            pendingUntil = 0;
            clearDock();
        } else {
            leftKey = key;
            const g = groupOf(key);
            if (g?.tabs.length > 1 && lastTab[g.key] !== key) {
                lastTab[g.key] = key;
                try { localStorage.setItem(TABS_KEY, JSON.stringify(lastTab)); } catch { /* storage off */ }
            }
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
        syncTitles();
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
        syncTitles();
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

    // An icon of the strip: closes its open panel, or opens the tab used last.
    const icon = cls => { const i = el('i', cls); i.setAttribute('aria-hidden', 'true'); return i; };
    function railButton(g) {
        const b = el('button', 'row-btn' + (g.foot ? ' foot' : ''));
        b.type = 'button';
        b.dataset.panel = g.key;
        b.setAttribute('aria-label', g.label);
        b.setAttribute('data-guide', g.extra ? 'layout-open-extra' : 'layout-open-' + g.key);
        b.append(icon(g.icon), el('span', 'row-name', g.label));
        return b;
    }
    function wireRailButton(b, label, run) {
        b.addEventListener('click', e => { ui.tip.hidden = true; run(e); });
        const tip = () => {
            if (railNames && (window.innerWidth || 1280) >= 900) return;
            const r = b.getBoundingClientRect();
            ui.tip.textContent = b.dataset.tipLabel || label;
            ui.tip.style.top = `${Math.round(r.top + r.height / 2)}px`;
            ui.tip.hidden = false;
        };
        b.addEventListener('mouseenter', tip);
        b.addEventListener('focus', () => { if (b.matches(':focus-visible')) tip(); });
        for (const t of ['mouseleave', 'blur']) b.addEventListener(t, () => { ui.tip.hidden = true; });
    }

    // Icons that extensions put beside SillyTavern's nine: each gets one in the strip. With a
    // panel of its own it opens like the others; without one it is a plain click.
    let extrasObs = null;
    const extraKeys = new WeakMap();      // (not every extension gives its panel an id)
    let extraCount = 0;
    const extraKey = e => { if (!extraKeys.has(e)) extraKeys.set(e, 'extra-' + (e.id || ++extraCount)); return extraKeys.get(e); };
    function syncExtras() {
        const bar = document.querySelector('#top-settings-holder');
        if (!on || !ui || !bar) return;
        const own = new Set(STRIP.filter(g => !g.extra).flatMap(g => g.tabs).map(k => drawerElOf(panelByKey(k))?.closest('.drawer')));
        const found = new Map();
        for (const e of bar.children) if (!own.has(e) && e.querySelector('[class*="fa-"], .drawer-icon')) found.set(extraKey(e), e);
        for (const [key, e] of found) {
            if (ui.rows[key]) continue;
            const ic = e.querySelector('.drawer-icon') || e.querySelector('[class*="fa-"]'), content = e.querySelector(':scope > .drawer-content');
            const named = [ic, e.querySelector('.drawer-toggle'), e].find(x => x?.getAttribute('title')?.trim());
            const g = { key, extra: true, label: named?.getAttribute('title').trim().split('\n')[0] || 'Extension', icon: [...ic.classList].filter(c => /^fa-/.test(c) && c !== 'fa-fw').join(' ') || 'fa-solid fa-puzzle-piece', tabs: content ? [key] : [] };
            const b = railButton(g);
            if (content) {
                content.setAttribute('data-stdesk-extra', key);
                PANELS.push({ key, label: g.label, drawer: `[data-stdesk-extra="${CSS.escape(key)}"]` });
                STRIP.push(g);
                b.setAttribute('aria-expanded', 'false');
            }
            ui.rows[key] = b;
            wireRailButton(b, g.label, () => {
                if (!on) return;
                closeMenu();
                if (content) onRowButton(key);
                else if (e.isConnected) (e.querySelector('.drawer-icon') || e.querySelector('.drawer-toggle') || e).click();
            });
            ui.rail.insertBefore(b, ui.rail.querySelector('.foot'));
        }
        for (const key of Object.keys(ui.rows)) if (key.startsWith('extra-') && !found.has(key)) dropExtra(key);
        if (!extrasObs) { extrasObs = new MutationObserver(syncExtras); extrasObs.observe(bar, { childList: true }); }
    }
    function dropExtra(key) {
        ui?.rows[key]?.remove();
        if (ui) delete ui.rows[key];
        document.querySelector(`[data-stdesk-extra="${CSS.escape(key)}"]`)?.removeAttribute('data-stdesk-extra');
        for (const list of [PANELS, STRIP]) { const i = list.findIndex(x => x.key === key); if (i >= 0) list.splice(i, 1); }
    }
    function onRowButton(groupKey, byKey = false) {
        if (!on) return;
        const wasAi = menuKind === 'ai' && menuChip === ui.rows.ai;
        closeMenu();
        const g = STRIP.find(x => x.key === groupKey);
        if (!g) return;
        if (g.tabs.includes(leftKey)) { openPanel(leftKey); return; }
        const free = g.tabs.filter(k => k !== pinnedKey);
        let want = lastTab[g.key];
        if (g.key === 'ai') {
            // Nothing connected: that comes first.
            if (!document.querySelector('#send_form.no-connection')) { if (!wasAi) toggleAi(ui.rows.ai, byKey); return; }
            want = 'connection';
        }
        if (!free.length) return;
        openPanel(free.includes(want) ? want : free[0]);
    }
    function onTitlePin(side) {
        if (!on) return;
        closeMenu();
        if (side === 'right') { unpinDrawer(); return; }
        const key = leftKey, drawer = drawerElOf(panelByKey(key));
        if (drawer?.classList.contains('openDrawer')) { pinDrawer(key, drawer); return; }
        // SillyTavern waits for another drawer to close first.
        if (pinRetryTimer) clearTimeout(pinRetryTimer);
        pinRetryTimer = setTimeout(() => {
            pinRetryTimer = null;
            if (on && drawer?.classList.contains('openDrawer')) pinDrawer(key, drawer);
        }, 200);
    }
    function onTitleClose(side) {
        if (!on) return;
        closeMenu();
        if (side === 'left') { if (leftKey) openPanel(leftKey); return; }
        const toggle = toggleOf(panelByKey(pinnedKey));
        if (toggle) internal(() => toggle.click());
        syncFromDom();
        setTimeout(() => { if (on) syncFromDom(); }, 200);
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
            if (!pinnedEl || !pinnedEl.isConnected || !pinnedEl.classList.contains('stdesk-layout-pinned') || !pinnedEl.classList.contains('openDrawer')) {
                if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
                pinnedKey = null;
                pinnedEl = null;
                clearRight();
                syncTitles();
            }
        }
        let openLeft = null;
        for (const p of PANELS) {
            if (p.key === pinnedKey) continue;
            const d = drawerElOf(p);
            if (d && d.classList.contains('openDrawer') && !d.classList.contains('stdesk-layout-pinned')) {
                openLeft = p;
                break;
            }
        }
        if (openLeft) {
            leftKey = openLeft.key;
            if (room.left !== shownWidths().left) {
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
            const startX = e.clientX, key = side === 'left' ? leftKey : pinnedKey;
            if (!key) return;
            const card = wide && key === 'characters', startW = shownWidths()[side];
            drag = { side, startX, startW };
            const move = ev => {
                if (!drag || drag.side !== side) return;
                const delta = ev.clientX - startX, w = shownWidths(), other = side === 'left' ? w.right : w.left;
                const now = Math.round(clamp(side === 'left' ? startW + delta : startW - delta, MIN_W, Math.max(MIN_W, budget() - other)));
                if (now === w[side]) return;
                // (the list of characters is never wider than the form)
                if (card) { cardWidth = now; if (ownWidth(key) > now) widths.characters = now; } else widths[widthKey(key)] = now;
                fitPanels();
            };
            const up = () => {
                drag = null;
                cancelActiveDrag = null;
                window.removeEventListener('mousemove', move, true);
                window.removeEventListener('mouseup', up, true);
                window.removeEventListener('blur', up);
                if (card) saveWidth(CARD_KEY, cardWidth);
                try { localStorage.setItem(WIDTHS_KEY, JSON.stringify(widths)); } catch { /* storage off */ }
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
                c.ai.prepend(img);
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
                    refreshContext();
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

    const readFocusStart = () => { try { return localStorage.getItem(FOCUS_KEY) === '1'; } catch { return false; } };
    const getPrefs = () => ({ names: railNames, focusStart: readFocusStart(), keepHead });
    function setPrefs(patch) {
        const keep = (key, value) => { try { localStorage.setItem(key, value ? '1' : '0'); } catch { /* storage off */ } };
        if (typeof patch?.names === 'boolean') { setRailNames(patch.names); keep(NAMES_KEY, patch.names); }
        if (typeof patch?.focusStart === 'boolean') keep(FOCUS_KEY, patch.focusStart);
        if (typeof patch?.keepHead === 'boolean') setKeepHead(patch.keepHead);
        return getPrefs();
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

    const modeNow = () => (activeMainApi(getCtx()) === 'openai' ? 'chat' : 'text');
    // Shows or hides what belongs to the other kind of connection. Never changes the connection,
    // and never touches the list of connections: that is where one changes it.
    function applyCompletionMode() {
        completionMode = modeNow();
        document.body.classList.toggle('stdesk-mode-chat', completionMode === 'chat');
        document.body.classList.toggle('stdesk-mode-text', completionMode === 'text');
        kit.parts.plus?.panels?.()?.soon();
        if (on && showQuick) refresh();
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

    function refreshContext() {
        if (!ui) return;
        const m = kit.sent?.now()?.meter, { used, maxCtx, pct } = m?.max ? { used: m.used + m.reply, maxCtx: m.max, pct: m.pct } : contextSummary(getCtx());
        ctxInfo = { used, maxCtx, pct };
        kit.chatscreen?.setContext(ctxInfo);
    }
    function contextText() {
        const { used, maxCtx } = ctxInfo;
        return maxCtx > 0 ? `${fmtTok(used)} / ${fmtTok(maxCtx)}` : (used > 0 ? `${fmtTok(used)} tok` : 'Context');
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
        }
        chatEl = c || null;
        if (chatEl) {
            chatEl.addEventListener('scroll', onChatScroll, { passive: true });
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

    function chatName(ctx, file, who) {
        const P = window.__stDesktopPeople;
        if (!P || !file) return file;
        let ts = 0, locale;
        try { const m = ctx.timestampToMoment?.(ctx.chat?.at(-1)?.send_date); ts = m?.isValid?.() ? m.valueOf() : 0; } catch { /* the date in its name */ }
        try { locale = ctx.getCurrentLocale?.(); } catch { /* the PC's */ }
        return P.chatLabels([{ file, ts, count: ctx.chat?.length || 0 }], who, new Date(), locale || navigator.language)[0];
    }
    function refresh() {
        if (!on || !built) return;
        ensureChat();
        const ctx = getCtx();
        if (!ctx) { scheduleCtx(); return; }
        attachStEvents(ctx);
        // (SillyTavern sets the connection while it loads, without telling)
        if (modeNow() !== completionMode) applyCompletionMode();

        // Character and chat name.
        let charName = '';
        // (name2 is "SillyTavern System" without a character, and in a group whoever spoke last)
        try { charName = String((ctx.groupId ? ctx.groups?.find(g => g.id === ctx.groupId)?.name : ctx.characterId != null && ctx.name2) || ''); } catch { /* none */ }
        let chatId = '';
        try { chatId = String(ctx.getCurrentChatId?.() || ctx.chatId || ''); } catch { /* none */ }
        setQuickText(ui.quickChar, charName);
        // The name somebody gave, or its day and length as in the list of chats ("2026-5-12 @21h 32m" says nothing).
        setQuickText(ui.quickChat.firstChild, chatName(ctx, chatId, charName));
        ui.quickChat.hidden = !ui.quickChat.textContent;
        ui.quickNew.hidden = !showStrip || ui.quickChat.hidden || !charName;
        ui.more.hidden = !showStrip || !charName;
        ui.quickChar.hidden = !charName;
        // SillyTavern's chat width untouched: a page of about 75 letters a line (page/chatscreen.css).
        document.body.classList.toggle(READ_CLASS, Number(ctx.powerUserSettings?.chat_width ?? 50) === 50);

        setChip('model', modelLabel(ctx));
        const activePreset = presetLabel(ctx);
        setChip('preset', activePreset);
        updatePresetChipIcon(ctx, activePreset);
        ui.chips.preset.btn.title = `Preset: ${activePreset}`;
        ui.chips.model.btn.title = `Model: ${modelLabel(ctx)}`;
        refreshAi();
        if (!openaiMod) loadOpenAI();
        refreshContext();
        if (showStrip) { kit.chatscreen?.refresh(); kit.people?.refresh(); }
        onChatScroll();
    }

    // The AI's button: what was picked in its panel, and a dot when the preset isn't saved.
    function refreshAi() {
        const box = ui?.chips?.preset?.ai;
        if (!box || !kit.ai) return;
        kit.ai.refresh();
        const words = kit.ai.words(), changed = kit.ai.unsaved().length > 0;
        setQuickText(box.querySelector('.ai-words'), words);
        box.querySelector('.ai-dot').hidden = !changed;
        ui.rows.ai?.classList.toggle('unsaved', changed && !showQuick);
        box.title = [`AI: ${words || 'model, preset, temperature'}`, changed ? 'the preset has changes that are not saved' : ''].filter(Boolean).join(' · ');
    }
    function toggleAi(btn, byKey = false) {
        if (!on || !kit.ai) return;
        openMenu('ai', btn, byKey);
    }
    // Where the prompts are written: the list among the presets, or for a text connection the Formatting tab.
    async function openPromptList() {
        closeMenu();
        if (activeMainApi(getCtx()) !== 'openai') { ensurePanelOpen('formatting'); return; }
        if (kit.parts.prompteditor?.canOpen?.()) { kit.parts.prompteditor.open(); return; }
        ensurePanelOpen('presets');
        // (the panel slides in, and the list draws itself when it is seen)
        for (let last = NaN, i = 0; on && i < 30; i++) {
            await new Promise(r => setTimeout(r, 80));
            const list = document.querySelector('#completion_prompt_manager'), box = list?.closest('.scrollableInner');
            if (!box || !list.getBoundingClientRect().height) continue;
            const y = list.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8;
            box.scrollTop = y;
            if (Math.abs(y - last) < 2) return;
            last = y;
        }
    }
    // The lists stand where the panel stood.
    const aiAnchor = () => (menuChip?.isConnected ? menuChip : ui.chips.preset.btn);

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
        // (a chat chosen in the enlarged list: it is what one wants to see now)
        const opened = types.CHAT_CHANGED || 'chat_id_changed', small = () => { if (on && big?.key === 'characters') setBig('left'); };
        try { es.on(opened, small); stSubs.push({ es, key: opened, fn: small }); } catch { /* none */ }
        for (const name of ST_EVENTS) {
            const key = types[name] || String(name).toLowerCase();
            try {
                es.on(key, notify);
                stSubs.push({ es, key, fn: notify });
            } catch { /* none */ }
        }
    }

    // ---- menu (searchable when >8 items, plus overflow menu) ----
    // back: by keyboard, so the focus goes back to where it was opened.
    function closeMenu(back = false) {
        const chip = menuChip;
        kit.chatbar?.closed();
        kit.meter?.closed();
        menuKind = '';
        menuChip?.setAttribute('aria-expanded', 'false');
        menuChip = null;
        menuFilter = '';
        menuEntries = [];
        menuKbIdx = -1;
        if (ui && ui.menu) {
            const inside = ui.menu.contains(ui.menu.getRootNode().activeElement);
            ui.menu.hidden = true;
            ui.menu.replaceChildren();
            // (opened with the mouse from a header that hides: there it would hold the header)
            const hold = headHides() && !menuByKey && ui.quick.contains(chip);
            if (back === true && inside && !hold && chip?.isConnected) chip.closest('button')?.focus({ preventScroll: true });
            // (its list held the header there, the mouse may be gone long since)
            if (chip && mouse && watching()) nearEdges();
        }
    }

    // What a saved connection brings along: model, preset, and our extra parameters for that model
    let apis = null;
    function whatIn(ctx, p) {
        const X = window.__stDesktopParams, d = ctx.extensionSettings?.st_desktop_params, model = String(p.model || '');
        let set = null; try { set = X && d && model ? X.find(X.clean(d), apis?.[p.api]?.source || '', model)?.set : null; } catch { /* no sets */ }
        // (one without a model only changes the service: model and preset stay)
        const source = apis?.[p.api]?.source, service = model ? '' : (source && document.querySelector(`#chat_completion_source option[value="${CSS.escape(source)}"]`)?.textContent.trim()) || String(p.api || '');
        return [service, X?.shortName?.(model) || model, p.preset, set && `Extra: ${set.name}`].filter(Boolean).join(' · ');
    }
    function collectMenuEntries(ctx) {
        const entries = [];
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
                for (const p of list) entries.push({ value: String(p.id), text: String(p.name || p.id), sub: whatIn(ctx, p), active: p.id === activeId });
            }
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
        }
        return entries;
    }

    function renderMenuList(listEl) {
        if (!listEl) return;
        listEl.replaceChildren();
        const q = menuFilter.trim().toLowerCase();
        let filtered = q
            ? menuEntries.filter(it => it.text.toLowerCase().includes(q) || it.value.toLowerCase().includes(q) || it.sub?.toLowerCase().includes(q))
            : menuEntries.slice();
        // Pin active items at top when list is long (>8) and unfiltered.
        if (!q && menuEntries.length > 8) {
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
            b.setAttribute('data-guide', 'layout-chip-' + menuKind);
            if (it.sub) { const t = el('span', 'what', it.text); t.append(el('small', '', it.sub)); b.append(t); b.title = `${it.text}\n${it.sub}`; } else b.textContent = it.text;
            frag.append(b);
        });
        listEl.append(frag);
    }

    function renderMenu(byKey = false) {
        if (!ui) return;
        const ctx = getCtx();
        menuKbIdx = -1;
        ui.menu.replaceChildren();
        const ofChat = menuKind === 'chats' || menuKind === 'more';
        ui.menu.setAttribute('role', menuKind === 'ai' || menuKind === 'meter' || ofChat ? 'dialog' : 'menu');
        ui.menu.setAttribute('aria-label', menuKind === 'ai' ? 'AI' : menuKind === 'chats' ? 'Chats' : menuKind === 'more' ? 'This chat' : menuKind === 'meter' ? 'Context' : 'Choose');
        if (menuKind === 'meter') { menuEntries = []; kit.meter.draw(ui.menu); if (byKey) kit.meter.focus(); return; }
        if (ofChat) { menuEntries = []; kit.chatbar.draw(menuKind, ui.menu, { byKey }); return; }
        if (menuKind === 'ai') { menuEntries = []; kit.ai.draw(ui.menu, { byKey }); return; }
        menuEntries = collectMenuEntries(ctx);
        const needSearch = menuEntries.length > 8;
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
        if (menuKind === 'model' && connectionManager(ctx)?.profiles.length) {
            const go = el('button', 'menu-item go', connectionLabel(ctx));
            go.type = 'button';
            go.dataset.go = 'connection';
            go.title = 'Saved connections';
            go.setAttribute('role', 'menuitem');
            go.setAttribute('data-guide', 'layout-chip-connection');
            ui.menu.append(go);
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
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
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
        } else if (byKey) ui.menu.querySelector('.menu-item')?.focus();
    }

    function positionMenu(chipEl) {
        if (!ui || !chipEl) return;
        const r = chipEl.getBoundingClientRect();
        const mw = ui.menu.getBoundingClientRect().width;
        const mh = ui.menu.getBoundingClientRect().height;
        const strip = !!chipEl.closest('.rail');
        const left = clamp(strip ? r.right + 10 : r.left, 8, Math.max(8, window.innerWidth - mw - 8));
        let top = strip ? r.top : r.bottom + 4;
        if (strip && top + mh > window.innerHeight - 8) top = Math.max(8, window.innerHeight - 8 - mh);
        if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - 4 - mh);
        ui.menu.style.left = `${Math.round(left)}px`;
        ui.menu.style.top = `${Math.round(top)}px`;
    }

    function openMenu(kind, chipEl, byKey = false) {
        if (!on || !ui) return;
        if (menuKind === kind && !ui.menu.hidden) { closeMenu(); return; }
        if (kit.opening?.('layout-menu') === false) return;
        menuKind = kind;
        menuByKey = byKey;
        menuChip = chipEl;
        chipEl.setAttribute('aria-expanded', 'true');
        menuFilter = '';
        ui.menu.hidden = false;
        renderMenu(byKey);
        positionMenu(chipEl);
    }

    function onMenuClick(e) {
        const item = e.target?.closest?.('.menu-item');
        if (!item) return;
        // From the models to the saved connections: the same small list.
        if (item.dataset.go) { const chip = menuChip; closeMenu(); openMenu(item.dataset.go, chip); return; }
        const value = item.dataset.value;
        if (menuKind === 'model') applyModel(value);
        else if (menuKind === 'connection') applyConnection(value);
        else if (menuKind === 'preset') applyPreset(value);
        closeMenu();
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
        const activeLore = [...(document.querySelector('#world_info')?.selectedOptions || [])].map(o => o.textContent.trim());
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
        if (drawer.classList.contains('openDrawer')) return;
        if (showStrip) openPanel(key);
        else toggleOf(panel)?.click();
    }

    // What is sent. With a prompt list (Chat Completion) that is a view of the prompt editor.
    function openInspector() {
        if (!on || !ui?.inspectorBackdrop) return false;
        if (kit.parts.prompteditor?.canOpen?.()) { closeMenu(); kit.parts.prompteditor.open({ view: 'sent' }); return true; }
        if (kit.opening?.('layout-inspector') === false) return false;
        closeMenu();
        inspectorOpen = true;
        if (host) host.style.zIndex = '5105';
        ui.inspectorBackdrop.hidden = false;
        renderInspector();
        return true;
    }

    function onChipClick(key, btn, byKey = false) {
        if (!on) return;
        const ctx = getCtx();
        if (key === 'preset') {
            closeMenu();
            const select = activePresetSelect(ctx);
            const presets = kit.parts.presets;
            if (select && presets && presets.isOn?.() && typeof presets.openFor === 'function') {
                presets.openFor(select, btn);
                return;
            }
            if (select) { openMenu('preset', btn); return; }
            ensurePanelOpen('presets');
            return;
        }
        // No list of models (not connected yet, or a service without one): that is set in Connection.
        if (key === 'model' && !modelSelect(ctx) && !connectionManager(ctx)?.profiles.length) {
            closeMenu();
            ensurePanelOpen('connection');
            return;
        }
        openMenu(key, btn, byKey);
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

    function onSelectChange(e) {
        if (!on) return;
        const target = e?.target;
        if (target && target.id === 'main_api') applyCompletionMode();
        refresh();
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
            setFocus(!focus);
            return;
        }
        // The last chat, and back. (beside Alt+Z; AltGr is Ctrl+Alt, so no letter is lost)
        if (showStrip && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat && (e.code === 'KeyX' || String(e.key || '').toLowerCase() === 'x') && !kit.dialogOpen?.()) {
            e.preventDefault();
            e.stopPropagation();
            closeMenu();
            kit.chatbar?.last();
            return;
        }
    }
    // A panel stands beside the chat: a click in the chat leaves it open, or the page would jump
    // sideways under the pointer. SillyTavern closes its panels on every click outside, except in
    // what has one of a few classes; this one has no look of its own. With little room it closes.
    const STAY = 'select2-results';
    function syncStay() {
        document.querySelector('#sheld')?.classList.toggle(STAY, on && showStrip && !focus && (window.innerWidth || 1280) >= 900);
    }
    // ---- add-ons button & popup (Batch 43.1) ----
    let addonsList = [];
    let addonsReq = 0;
    function closeAddonsPop(restoreFocus = false) {
        if (!ui?.addonsPop || ui.addonsPop.hidden) return;
        ui.addonsPop.hidden = true;
        ui.addonsBtn?.setAttribute('aria-expanded', 'false');
        if (restoreFocus) ui.addonsBtn?.focus({ preventScroll: true });
    }
    function positionAddonsPop() {
        if (!ui?.addonsPop || ui.addonsPop.hidden || !ui.addonsBtn) return;
        const r = ui.addonsBtn.getBoundingClientRect();
        const w = ui.addonsPop.offsetWidth || 220;
        const h = ui.addonsPop.offsetHeight || 120;
        const left = Math.max(8, Math.min(r.right + 8, innerWidth - w - 8));
        const top = Math.max(8, Math.min(r.bottom - h, innerHeight - h - 8));
        ui.addonsPop.style.left = `${Math.round(left)}px`;
        ui.addonsPop.style.top = `${Math.round(top)}px`;
    }
    function renderAddonsBtn() {
        if (!ui?.addonsBtn) return;
        const list = addonsList;
        if (!list.length) {
            closeAddonsPop(false);
            ui.addonsBtn.hidden = true;
            ui.addonsBtn.classList.remove('active');
            return;
        }
        ui.addonsBtn.hidden = false;
        const total = list.reduce((sum, p) => sum + (Number(p.badge) || 0), 0);
        const anyOpen = list.some(p => p.open);
        ui.addonsBtn.classList.toggle('active', anyOpen);
        ui.addonsBtn.setAttribute('aria-label', list.length === 1 ? list[0].name : 'Add-ons');
        ui.addonsBtn.dataset.tipLabel = list.length === 1 ? list[0].name : 'Add-ons';
        ui.addonsBadge.hidden = total <= 0;
        ui.addonsBadge.textContent = total > 99 ? '99+' : String(total);
        if (ui.addonsPop && !ui.addonsPop.hidden) {
            if (list.length < 2) closeAddonsPop(false);
            else fillAddonsPop();
        }
    }
    function fillAddonsPop() {
        if (!ui?.addonsPop) return;
        const nodes = [el('div', 'addons-head', 'Add-ons')];
        for (const p of addonsList) {
            const b = el('button', 'addons-item' + (p.open ? ' open' : ''));
            b.type = 'button';
            b.setAttribute('role', 'menuitem');
            b.setAttribute('data-guide', 'layout-addons-item');
            b.setAttribute('data-addon-id', p.id);
            b.append(icon(p.icon || 'fa-solid fa-puzzle-piece'), el('span', 'addons-label', p.name));
            if (p.badge > 0) b.append(el('span', 'addons-count', p.badge > 99 ? '99+' : String(p.badge)));
            b.addEventListener('click', () => {
                closeAddonsPop(false);
                window.__stDesktopPlus?.addons?.('toggle', { id: p.id });
            });
            nodes.push(b);
        }
        nodes.push(el('hr'));
        const manage = el('button', 'addons-item addons-manage');
        manage.type = 'button';
        manage.setAttribute('role', 'menuitem');
        manage.setAttribute('data-guide', 'layout-addons-manage');
        manage.append(icon('fa-solid fa-sliders'), el('span', 'addons-label', 'Turn add-ons on or off…'));
        manage.addEventListener('click', () => {
            closeAddonsPop(false);
            window.__stDesktopPlus?.addons?.('manage');
        });
        nodes.push(manage);
        ui.addonsPop.replaceChildren(...nodes);
        positionAddonsPop();
    }
    async function refreshAddons() {
        if (!on || !ui?.addonsBtn) return;
        const fn = window.__stDesktopPlus?.addons;
        if (typeof fn !== 'function') { addonsList = []; renderAddonsBtn(); return; }
        const seq = ++addonsReq;
        try {
            const res = await fn('list');
            if (!on || seq !== addonsReq) return;
            addonsList = Array.isArray(res?.panels) ? res.panels : [];
        } catch {
            if (!on || seq !== addonsReq) return;
            addonsList = [];
        }
        renderAddonsBtn();
    }
    function onAddonsClick(byKey) {
        if (!addonsList.length) return;
        closeMenu();
        if (addonsList.length === 1) {
            closeAddonsPop(false);
            window.__stDesktopPlus?.addons?.('toggle', { id: addonsList[0].id });
            return;
        }
        if (!ui.addonsPop.hidden) { closeAddonsPop(byKey); return; }
        fillAddonsPop();
        ui.addonsPop.hidden = false;
        ui.addonsBtn.setAttribute('aria-expanded', 'true');
        positionAddonsPop();
        if (byKey) ui.addonsPop.querySelector('.addons-item')?.focus();
    }
    function onAddonsKey(e) {
        const items = [...ui.addonsPop.querySelectorAll('[role="menuitem"]')];
        if (!items.length) return;
        const i = items.indexOf(root.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
        else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
        else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
        else if (e.key === 'Tab') { closeAddonsPop(false); }
    }

    function onResize() {
        syncStay();
        fitPanels();
        if (on && ui && !ui.menu.hidden) positionMenu(menuChip);
        if (on && ui && ui.addonsPop && !ui.addonsPop.hidden) positionAddonsPop();
        updateFormHeight();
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

        ui.find.addEventListener('click', () => {
            if (!on) return;
            closeMenu();
            kit.parts.plus?.openFind?.();
        });
        ui.inspectorBackdrop.addEventListener('mousedown', e => { if (e.target === ui.inspectorBackdrop) closeInspector(); });
        ui.inspectorClose.addEventListener('click', closeInspector);
        for (const g of STRIP) {
            wireRailButton(ui.rows[g.key], g.label, e => onRowButton(g.key, e?.detail === 0));
        }
        wireRailButton(ui.addonsBtn, 'Add-ons', e => onAddonsClick(e?.detail === 0));
        ui.addonsPop.addEventListener('keydown', onAddonsKey);
        addDoc('mousedown', e => {
            if (!on || !ui?.addonsPop || ui.addonsPop.hidden) return;
            const path = e.composedPath?.() || [];
            if (!path.includes(ui.addonsPop) && !path.includes(ui.addonsBtn)) closeAddonsPop(false);
        });
        addWin('stdesk:addons-changed', refreshAddons);
        kit.esc?.register('layout-addons', 42, () => {
            if (on && ui?.addonsPop && !ui.addonsPop.hidden) { closeAddonsPop(true); return true; }
            return false;
        });
        for (const side of ['left', 'right']) {
            ui.titles[side].querySelector('.pin').addEventListener('click', () => onTitlePin(side));
            ui.titles[side].querySelector('.close').addEventListener('click', () => onTitleClose(side));
            ui.titles[side].querySelector('.size').addEventListener('click', () => setBig(side));
        }
        ui.keep.addEventListener('click', () => setKeepHead(!keepHead));
        ui.grip.addEventListener('click', e => { setPeek('top', true); if (e.detail === 0) ui.quick.querySelector('button:not([hidden])')?.focus(); });
        // (left with the keyboard, it goes)
        ui.quick.addEventListener('focusout', () => setTimeout(() => { if (ui && headHides() && !typing() && !(mouse && overChat(mouse.x) && mouse.y <= 46 + NEAR)) aim('top', false, 300); }, 0));
        for (const [key, c] of Object.entries(ui.chips)) {
            c.btn.addEventListener('click', e => { if (c.ai?.contains(e.target)) toggleAi(c.btn); else onChipClick(key, c.btn); });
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
        kit.esc?.register('layout-inspector', 88, () => {
            if (on && inspectorOpen) { closeInspector(); return true; }
            return false;
        });
        kit.esc?.register('layout-menu', 40, () => {
            if (on && ui && !ui.menu.hidden) { closeMenu(true); return true; }
            return false;
        });
        kit.esc?.register('layout-big', 30, () => {
            // (an open list of choices in the panel closes first)
            if (!on || !big || needsEsc() || document.querySelector('.select2-container--open')) return false;
            setBig('left');
            return true;
        });
        kit.esc?.register('layout-focus', 10, () => {
            if (!on || !focus || needsEsc()) return false;
            if (leftKey) { openPanel(leftKey); return true; }
            setFocus(false);
            return true;
        });
        addWin('stdesk:preset-icon-changed', () => { if (on) refresh(); });
        addWin('stdesk:preset-unsaved', () => { if (on) refreshAi(); });
    }

    // ---- host ----
    function makeChip(key, icon, title) {
        const btn = el('button', 'chip chip-' + key);
        btn.type = 'button';
        btn.dataset.chip = key;
        btn.title = title;
        btn.setAttribute('data-guide', 'layout-chip-' + key);
        const text = el('span', 'chip-text');
        let ai = null;
        if (icon) {
            // The icon is a place of its own in the button: the small panel. (By the keyboard: AI in the strip.)
            const i = el('i', icon);
            i.setAttribute('aria-hidden', 'true');
            ai = el('span', 'chip-ai');
            ai.title = 'AI: model, replies, style';
            ai.setAttribute('data-guide', 'layout-chip-ai');
            const dot = el('span', 'ai-dot');
            dot.hidden = true;
            ai.append(i, dot, el('span', 'ai-words'));
            btn.append(ai);
        }
        btn.append(text);
        return { btn, text, ai };
    }

    function buildHost() {
        if (built) return;
        host = document.createElement('div');
        if (room.left) host.style.setProperty('--dock', `${room.left}px`); if (room.right) host.style.setProperty('--right', `${room.right}px`);
        host.setAttribute(HOST_ATTR, PART);
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });

        const style = el('style');
        style.textContent = SHADOW_CSS + (kit.chatbar?.CSS || '') + (kit.meter?.CSS || '');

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
        rail.setAttribute('aria-orientation', 'vertical');
        rail.setAttribute('aria-label', 'SillyTavern panels');
        rail.setAttribute('data-guide', 'layout-rail');
        const rows = {};
        for (const g of STRIP) rail.append(rows[g.key] = railButton(g));
        const addonsBtn = el('button', 'row-btn foot addons-btn');
        addonsBtn.type = 'button';
        addonsBtn.hidden = true;
        addonsBtn.setAttribute('aria-label', 'Add-ons');
        addonsBtn.setAttribute('aria-haspopup', 'menu');
        addonsBtn.setAttribute('aria-expanded', 'false');
        addonsBtn.setAttribute('data-guide', 'layout-addons');
        const addonsBadge = el('span', 'addons-badge');
        addonsBadge.hidden = true;
        addonsBtn.append(icon('fa-solid fa-puzzle-piece'), el('span', 'row-name', 'Add-ons'), addonsBadge);
        rail.insertBefore(addonsBtn, rows.settings);
        const addonsPop = el('div', 'addons-pop');
        addonsPop.hidden = true;
        addonsPop.setAttribute('role', 'menu');
        addonsPop.setAttribute('aria-label', 'Add-ons');
        addonsPop.setAttribute('data-stdesk-no-wheel', '1');
        const tip = el('div', 'tip');
        tip.hidden = true;
        tip.setAttribute('aria-hidden', 'true');

        // The title of the open panel, and of the pinned one.
        const titles = {};
        for (const side of ['left', 'right']) {
            const bar = el('div', 'ptitle ' + side);
            bar.hidden = true;
            const pin = el('button', 'pbtn pin' + (side === 'right' ? ' set' : ''));
            pin.type = 'button';
            pin.title = side === 'right' ? 'Unpin' : 'Pin on the right';
            pin.setAttribute('aria-label', pin.title);
            pin.setAttribute('data-guide', 'layout-pin');
            pin.append(icon('fa-solid fa-thumbtack'));
            const shut = el('button', 'pbtn close');
            shut.type = 'button';
            shut.title = 'Close';
            shut.setAttribute('aria-label', 'Close the panel');
            shut.setAttribute('data-guide', 'layout-panel-close');
            shut.append(icon('fa-solid fa-xmark'));
            const size = el('button', 'pbtn size');
            size.type = 'button';
            size.setAttribute('data-guide', 'layout-enlarge');
            size.append(icon('fa-solid fa-expand'));
            bar.append(el('div', 'ptabs'), size, pin, shut);
            titles[side] = bar;
        }

        const quick = el('div', 'quick');
        quick.setAttribute('data-guide', 'layout-quick-bar');
        const quickWho = el('div', 'quick-who');
        const quickChar = el('button', 'quick-char');
        const quickChat = el('button', 'quick-chat'), quickNew = el('button', 'quick-new');
        quickChat.append(el('span'), icon('fa-solid fa-chevron-down'));
        quickNew.append(icon('fa-solid fa-plus'), el('span', '', 'New chat'));
        for (const [b, guide, title, run] of [
            [quickChar, 'layout-quick-char', 'Open the character', () => { if (kit.people?.show('card')) return; ensurePanelOpen('characters'); document.querySelector('#rm_button_selected_ch')?.click(); }],
            [quickChat, 'layout-quick-chat', 'Chats: switch, find, rename, delete', e => { if (showStrip && kit.chatbar) openMenu('chats', quickChat, e.detail === 0); else document.querySelector('#option_select_chat')?.click(); }],
            [quickNew, 'chat-bar-new', 'New chat', () => kit.people?.bar.add()],
        ]) { b.type = 'button'; b.title = title; b.setAttribute('data-guide', guide); b.addEventListener('click', run); }
        quickWho.append(quickChar, quickChat, quickNew);
        const ai = el('div', 'ai');
        const chips = {
            preset: makeChip('preset', 'fa-solid fa-wand-magic-sparkles', 'Preset'),
            model: makeChip('model', '', 'Model'),
        };
        ai.append(chips.preset.btn, chips.model.btn);
        const find = el('button', 'find');
        find.type = 'button';
        find.title = 'Search (Ctrl+F)';
        find.setAttribute('aria-label', 'Search');
        find.setAttribute('data-guide', 'layout-find');
        find.append(icon('fa-solid fa-magnifying-glass'));
        const moreBtn = el('button', 'find more');
        moreBtn.type = 'button';
        moreBtn.title = 'This chat: go to a message, checkpoints, export …';
        moreBtn.setAttribute('aria-label', 'More for this chat');
        moreBtn.setAttribute('data-guide', 'chat-bar-more');
        moreBtn.append(icon('fa-solid fa-ellipsis'));
        moreBtn.addEventListener('click', e => openMenu('more', moreBtn, e.detail === 0));
        const keep = el('button', 'find keep');
        keep.type = 'button';
        keep.setAttribute('data-guide', 'layout-keep');
        keep.append(icon('fa-solid fa-thumbtack'));
        const meter = el('button', 'meter');
        meter.type = 'button';
        meter.hidden = true;
        meter.setAttribute('data-guide', 'layout-chip-context');
        meter.addEventListener('click', e => openMenu('meter', meter, e.detail === 0));
        quick.append(quickWho, meter, ai, find, moreBtn, keep);
        const grip = el('button', 'top-grip');
        grip.type = 'button';
        grip.hidden = true;
        grip.setAttribute('aria-label', 'Show the header');
        grip.setAttribute('data-guide', 'layout-top-grip');

        const hint = el('div', 'hint');
        hint.hidden = true;
        hint.setAttribute('role', 'status');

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

        root.append(fa, faSolid, style, rail, titles.left, titles.right, grip, quick, tip, menu, addonsPop, leftHandle, rightHandle, scrollEnd, hint, inspectorBackdrop);
        document.body.appendChild(host);

        ui = {
            rail, rows, addonsBtn, addonsBadge, addonsPop, tip, titles, hint, quick, quickWho, quickChar, quickChat, quickNew, meter, chips, find, more: moreBtn, keep, grip, menu,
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
        document.body.classList.toggle(NAMES_CLASS, Boolean(showStrip && railNames));
        if (ui) {
            ui.quick.classList.toggle('quick-standalone', showQuick && !showStrip);
            ui.find.hidden = !showStrip; // (Find comes with the strip)
            if (!showStrip) ui.more.hidden = ui.quickNew.hidden = true; // (and so do the chats: refresh() shows them)
            syncKeep();
            watchEdges();
            syncChromeVisibility();
            if (headHides()) sayHint(HEAD_HINT_KEY, 1, 'The header hides by itself. The mouse at the top edge brings it back.');
        }
        ensureChat();
        if (!showQuick) { closeMenu(); closeInspector(); }
        kit.ai?.enable({
            connection: () => (connectionManager(getCtx())?.profiles.length ? connectionLabel(getCtx()) : ''),
            model: () => modelLabel(getCtx()), preset: () => presetLabel(getCtx()), changed: refreshAi,
            pick: (key, byKey) => { const at = aiAnchor(); closeMenu(); onChipClick(key, at, byKey); },
            resized: () => { if (menuKind === 'ai') positionMenu(menuChip); },
            close: () => closeMenu(), prompts: openPromptList, all: () => { closeMenu(); ensurePanelOpen('presets'); },
        });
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
            syncTitles();
            restoreNativePins();
            kit.chatscreen?.disable();
            kit.chatbar?.disable();
            kit.people?.disable();
            kit.sent?.use('layout', false); kit.settingPics?.disable();
            syncStay();
            if (ui) ui.scrollEnd.hidden = true;
        } else {
            kit.sent?.use('layout', true); kit.settingPics?.enable();
            kit.chatscreen?.enable({ openPanel: ensurePanelOpen, openInspector, focus: next => (next === undefined ? focus : setFocus(next)) });
            kit.people?.enable({ openPanel: ensurePanelOpen, wide: setWide, resume: cfg?.resume !== false, modeChanged: () => syncTitles() });
            kit.chatbar?.enable({ close: closeMenu, resized: () => { if (menuKind === 'chats' || menuKind === 'more') positionMenu(menuChip); } });
            refreshAddons();
            if (!apis) import('/scripts/slash-commands.js').then(m => { apis = m.CONNECT_API_MAP || {}; }, () => { apis = {}; });
            syncStay();
            watchNativePins();
            syncExtras();
            syncFromDom();
            onChatScroll();
        }
        if (showStrip && showQuick) kit.meter?.enable(ui.meter, { close: closeMenu, changed: refreshContext, panel: ensurePanelOpen, sent: openInspector, size: () => kit.parts.plus?.showSetting?.('#left-nav-panel', ['#openai_max_context_counter', '#openai_max_context']) });
        else { kit.meter?.disable(); if (ui) ui.meter.hidden = true; }
        applyCompletionMode();
        if (showQuick) refresh();
        kit.parts.plus?.layoutChanged?.();
    }

    // ---- enable / disable ----
    function turnOff() {
        on = false;
        extrasObs?.disconnect(); extrasObs = null;
        const extras = Object.keys(ui?.rows || {}).filter(key => key.startsWith('extra-'));
        showStrip = true;
        showQuick = true;
        allowCustomCss = false;
        focus = false;
        big = null;
        for (const e of marked) e.classList.remove(ROOMY_CLASS, BIG_CLASS);
        marked.clear();
        watchEdges();
        focusBack = focusPin = null;
        clearTimeout(hintTimer);
        dropWaits();
        peek.left = peek.top = false;
        if (cancelActiveDrag) cancelActiveDrag();
        kit.esc?.unregister('layout-inspector');
        kit.esc?.unregister('layout-menu');
        kit.esc?.unregister('layout-addons');
        kit.esc?.unregister('layout-big');
        kit.esc?.unregister('layout-focus');
        closeAddonsPop(false);
        addonsList = [];
        closeMenu();
        closeInspector();
        kit.chatscreen?.disable();
        kit.chatbar?.disable();
        kit.people?.disable();
        kit.sent?.use('layout', false); kit.meter?.disable(); kit.settingPics?.disable();
        kit.ai?.disable();
        syncStay();
        pendingKey = null;
        pendingUntil = 0;
        if (pinRetryTimer) { clearTimeout(pinRetryTimer); pinRetryTimer = null; }
        if (ctxTimer) { clearTimeout(ctxTimer); ctxTimer = null; }
        if (chatBindTimer) { clearTimeout(chatBindTimer); chatBindTimer = null; }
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
        if (chatEl) {
            chatEl.removeEventListener('scroll', onChatScroll);
            chatEl = null;
        }
        // Our pinned / dock state on SillyTavern's elements goes away.
        if (pinnedEl) removePinnedClasses(pinnedEl, pinnedKey);
        else if (pinnedKey) removePinnedClasses(null, pinnedKey);
        pinnedKey = null; pinnedEl = null;
        leftKey = null;
        extras.forEach(dropExtra);
        restoreNativePins();
        document.body.classList.remove(BODY_CLASS, STRIP_CLASS, QUICK_CLASS, NAMES_CLASS, READ_CLASS, FOCUS_CLASS, FOCUS_CLASS + '-left', FOCUS_CLASS + '-top', HEAD_CLASS, 'stdesk-mode-chat', 'stdesk-mode-text');
        kit.parts.plus?.layoutChanged?.();
        completionMode = 'all';
        dropRoom();
        wakeRule();
        openaiMod = null;
        openaiLoading = null;
    }
    kit.parts.layout = {
        room: () => ({ ...room }),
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
                firstWidth = Math.min(readWidth(DOCK_KEY), 560);
                widths = {};
                try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(WIDTHS_KEY)) || {})) if (Number.isFinite(v) && v >= MIN_W) widths[k] = v; } catch { /* none, or not ours */ }
                try { keepHead = localStorage.getItem(KEEP_KEY) === '1'; } catch { keepHead = false; }
                try { cardWidth = Number(localStorage.getItem(CARD_KEY)) || CARD_W; } catch { /* storage off */ }
                railNames = readNames();
                try { lastTab = JSON.parse(localStorage.getItem(TABS_KEY) || '{}') || {}; } catch { lastTab = {}; }
                buildHost();
                document.body.classList.add(BODY_CLASS);
                restRule();
                setRailNames(railNames);
                applyPieces(cfg);
                // SillyTavern may have a drawer open already.
                const wc = window.SillyTavern?.getContext?.();
                if (wc) attachStEvents(wc);
                refresh();
                if (readFocusStart()) setFocus(true);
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
            const panel = PANELS.find(p => p.drawer === drawerSelector);
            if (!panel) return false;
            const drawer = drawerElOf(panel);
            if (!drawer) return false;
            if (drawer.classList.contains('openDrawer')) return true;
            openPanel(panel.key);
            return true;
        },
        setFocus,
        isFocus: () => on && focus,
        contextText,
        openInspector() {
            return openInspector();
        },
        closeInspector() {
            closeInspector();
        },
        hasConflict() {
            return Boolean(findConflict());
        },
        getCompletionMode() {
            return completionMode;
        },
        getPrefs,
        setPrefs,
        titles() { if (on) syncTitles(); },
        // Something in the chat is shown: no enlarged panel stands over it
        showChat() { if (on && big) setBig('left'); },
        // (the page "SillyTavern+": as on the first day)
        reset() {
            for (const key of [DOCK_KEY, CARD_KEY, RIGHT_KEY, WIDTHS_KEY, NAMES_KEY, TABS_KEY, FOCUS_KEY, HINT_KEY, HEAD_HINT_KEY]) { try { localStorage.removeItem(key); } catch { /* storage off */ } }
            firstWidth = DEFAULT_W;
            widths = {};
            setKeepHead(false);
            kit.thoughts?.reset(); kit.picture?.reset(); kit.backdrop?.reset();
            cardWidth = CARD_W;
            lastTab = {};
            if (!on) return;
            setRailNames(false);
            if (leftKey) applyDock();
            if (pinnedKey) applyRight();
        },
    };
})();
