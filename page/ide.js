// page/ide.js — SillyTavern+ Universal Prompt & Macro IDE + Embedded Find & Replace (Batch 17F).
// Lazy-loads CodeMirror 6 (page/vendor/cm6.js) via IPC `plus:ide` ('ensureCm6') ONLY on first open.
// 17F.1 Lazy CM6 host inside open shadow roots styled with --SmartTheme*
// 17F.2 Macro/XML/Markdown syntax highlighting, live ctx.macros.registry + preset variable autocomplete,
//       live linting (macro + XML + undefined vars + regex mode), folding, read-only Dry-Run Preview
// 17F.3 Always-on Embedded Find & Replace inside Prompt Edit (#completion_prompt_manager_popup_edit)
// 17F.4 The large editor of any field: SillyTavern's own ⛶ opens it (Batch 25); fields without a ⛶
//       (author's notes, greetings, quick replies, regex) get a button that looks the same.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.ide) return;

    const TR = window.__stDesktopTextReplace;
    const LANG = window.__stDesktopIdeLang;
    const SET = window.__stDesktopPresetSettings;
    const HOST_ATTR = 'data-stdesk-part';
    const OWN_ATTR = 'data-stdesk-ide-own';

    const UNIVERSAL_SURFACES = [
        { sel: '#world_popup_entries_list textarea[name="content"]', label: Tx('Lorebook Entry') },
        { sel: '#description_textarea', label: Tx('Character Description') },
        { sel: '#personality_textarea', label: Tx('Character Personality') },
        { sel: '#scenario_pole', label: Tx('Scenario') },
        { sel: '#firstmessage_textarea', label: Tx('First Message') },
        { sel: '#system_prompt_textarea', label: Tx('Character System Prompt') },
        { sel: '#post_history_instructions_textarea', label: Tx('Character Post-History') },
        { sel: '#mes_example_textarea', label: Tx('Example Messages') },
        { sel: '#depth_prompt_prompt', label: Tx('Character Note') },
        { sel: '#creator_notes_textarea', label: Tx('Creator Notes') },
        { sel: '.alternate_greeting_text', label: Tx('Alternate Greeting') },
        { sel: '#persona_description', label: Tx('Persona Description') },
        { sel: '#extension_floating_prompt', label: Tx("Author's Note") },
        { sel: '#extension_floating_chara', label: Tx("Character Author's Note") },
        { sel: '#extension_floating_default', label: Tx("Default Author's Note") },
        { sel: '#qr--modal-message', label: Tx('Quick Reply') },
        { sel: '.qr--set-itemMessage', label: Tx('Quick Reply') },
        { sel: 'textarea.regex_replace_string', label: Tx('Regex Replace String') },
        { sel: '.find_regex', label: Tx('Regex Pattern'), regexMode: true },
        { sel: '#context_story_string', label: Tx('Story String Template') },
        { sel: '#sysprompt_content', label: Tx('System Prompt') },
        { sel: '#sysprompt_post_history', label: Tx('System Post-History') },
        { sel: 'textarea.maximized_textarea[data-for]', label: Tx('Maximized Editor') },
    ];
    const SURFACE_SELECTOR = UNIVERSAL_SURFACES.map(s => s.sel).join(', ');

    const IDE_CSS = `
        :host {
            display: block;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 13px;
            line-height: 1.4;
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        .ide-shell {
            display: flex;
            flex-direction: column;
            width: 100%;
            height: 100%;
            min-height: 0;
            border-radius: 9px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 85%, #fff 10%);
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(20, 22, 28, 0.98)) 97%, #000));
            overflow: hidden;
            box-shadow: 0 8px 26px rgba(0, 0, 0, 0.4);
        }

        /* Top IDE Header Toolbar */
        .ide-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 6px;
            padding: 4px 8px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.09);
            background: rgba(255, 255, 255, 0.03);
        }
        .ide-title {
            font-weight: 700;
            font-size: 12.5px;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            display: inline-flex;
            align-items: center;
            gap: 6px;
        }
        .ide-tools {
            display: flex;
            align-items: center;
            gap: 4px;
            flex-wrap: wrap;
        }
        .tbtn {
            height: 24px;
            padding: 0 8px;
            border-radius: 5px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 68%, transparent);
            background: rgba(255, 255, 255, 0.05);
            font-size: 11.5px;
            font-weight: 600;
            white-space: nowrap;
            opacity: 0.86;
        }
        .tbtn:hover { opacity: 1; border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.11); }
        .tbtn.on {
            opacity: 1;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 20%, transparent);
        }
        .tbtn.primary {
            opacity: 1;
            border-color: var(--SmartThemeQuoteColor, #e18a24);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 24%, transparent);
        }

        /* Always-On Embedded Find & Replace Strip (Reference Images 1 & 2) */
        .ef-bar {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 4px 8px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.09);
            background: rgba(0, 0, 0, 0.24);
        }
        .ef-row {
            display: flex;
            align-items: center;
            gap: 5px;
            flex-wrap: wrap;
        }
        .ef-inp-wrap {
            flex: 1 1 170px;
            min-width: 120px;
            height: 24px;
            display: flex;
            align-items: center;
            gap: 2px;
            padding: 0 4px 0 7px;
            border-radius: 5px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 70%, transparent);
            background: rgba(0, 0, 0, 0.36);
        }
        .ef-inp-wrap:focus-within { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .ef-inp-wrap.err { border-color: #ef4444; }
        .ef-inp {
            flex: 1 1 auto;
            min-width: 0;
            border: 0;
            background: transparent;
            outline: none;
            font-size: 12.5px;
        }
        .ef-inp::placeholder { opacity: 0.46; }
        .ef-opt {
            height: 20px;
            min-width: 22px;
            padding: 0 4px;
            border-radius: 4px;
            border: 1px solid transparent;
            font-size: 11px;
            font-weight: 700;
            opacity: 0.68;
        }
        .ef-opt:hover { opacity: 1; background: rgba(255, 255, 255, 0.1); }
        .ef-opt.on {
            opacity: 1;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 75%, transparent);
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 22%, transparent);
        }
        .ef-opt.word { text-decoration: underline; text-underline-offset: 2px; }
        .ef-stat {
            font-size: 11px;
            min-width: 58px;
            text-align: right;
            font-variant-numeric: tabular-nums;
            opacity: 0.75;
            white-space: nowrap;
        }
        .ef-stat.none { color: #f87171; opacity: 0.95; }
        .ef-btn {
            height: 24px;
            padding: 0 7px;
            border-radius: 5px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 68%, transparent);
            background: rgba(255, 255, 255, 0.06);
            font-size: 11.5px;
            font-weight: 600;
            white-space: nowrap;
        }
        .ef-btn:hover:not(:disabled) { border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.12); }
        .ef-btn:disabled { opacity: 0.35; cursor: default; }

        /* Main Editor + Optional Split Dry-Run Preview */
        .ide-main {
            flex: 1 1 auto;
            min-height: 200px;
            display: flex;
            overflow: hidden;
        }
        .cm-host {
            flex: 1 1 55%;
            min-width: 0;
            height: 100%;
            position: relative;
            overflow: hidden;
            display: flex;
            flex-direction: column;
        }
        .cm-host.above::before {
            content: ''; position: absolute; z-index: 3; inset: 0 0 auto; height: 12px; pointer-events: none;
            border-top: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 22%, transparent);
            background: linear-gradient(rgba(0, 0, 0, 0.32), transparent);
        }
        .cm-host .cm-editor {
            flex: 1 1 auto;
            height: 100%;
            min-height: 140px;
            max-height: 100%;
            background: transparent;
            color: var(--SmartThemeBodyColor, #e8ebf0);
            font-family: 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, monospace;
            font-size: var(--ide-font-size, 13px);
        }
        /* (the third class: CodeMirror's own style asks for "monospace", and comes later) */
        .cm-host .cm-editor .cm-scroller {
            overflow: auto;
            font-family: inherit; font-size: inherit;
            line-height: 1.5;
        }
        .cm-host .cm-gutters {
            background: rgba(0, 0, 0, 0.25);
            border-right: 1px solid rgba(255, 255, 255, 0.08);
            color: rgba(200, 210, 225, 0.45);
        }
        .cm-host .cm-activeLineGutter {
            background: rgba(255, 255, 255, 0.06);
            color: var(--SmartThemeQuoteColor, #f59e0b);
        }
        .cm-host .cm-activeLine { background: rgba(255, 255, 255, 0.035); }
        .cm-host .cm-cursor { border-left-color: var(--SmartThemeQuoteColor, #f59e0b); }
        .cm-host .cm-selectionBackground, .cm-host ::selection {
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 30%, transparent) !important;
        }
        .cm-host .cm-ide-match {
            background: rgba(234, 179, 8, 0.32);
            border-radius: 2px;
        }
        .cm-host .cm-ide-match-active {
            background: rgba(249, 115, 22, 0.72);
            color: #fff;
            border-radius: 2px;
        }
        .cm-host .cm-tooltip {
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, rgba(22, 24, 30, 0.98)) 98%, #000));
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 85%, #fff 10%);
            border-radius: 7px;
            color: var(--SmartThemeBodyColor, #e8ebf0);
            box-shadow: 0 10px 26px rgba(0, 0, 0, 0.6);
        }
        .cm-host .cm-tooltip-autocomplete ul li[aria-selected] {
            background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 28%, transparent);
            color: #fff;
        }
        .cm-host .cm-diagnostic-error { border-left: 3px solid #ef4444; }
        .cm-host .cm-diagnostic-warning { border-left: 3px solid #f59e0b; }

        .preview-pane {
            flex: 0 0 42%;
            min-width: 180px;
            border-left: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(0, 0, 0, 0.22);
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        .preview-hdr {
            padding: 5px 9px;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            opacity: 0.74;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            justify-content: space-between;
            gap: 6px;
        }
        .preview-body {
            flex: 1 1 auto;
            overflow: auto;
            padding: 9px;
            margin: 0;
            white-space: pre-wrap;
            word-break: break-word;
            font-family: inherit;
            font-size: 12.5px;
            line-height: 1.5;
        }

        /* Making a setting out of what is selected (over the text, right under the buttons) */
        .ide-body { position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
        .mk {
            position: absolute; z-index: 5; top: 6px; right: 8px; width: min(420px, calc(100% - 16px)); max-height: calc(100% - 12px); overflow: auto;
            display: flex; flex-direction: column; gap: 9px; padding: 12px 14px; border-radius: 11px; font-size: 13.5px;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 80%, #fff 14%);
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #16181e) 98%, #000)); box-shadow: 0 14px 34px rgba(0, 0, 0, 0.6);
        }
        .mk-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .mk-row > label, .mk-lbl { flex: 0 0 52px; opacity: 0.7; }
        .mk-what { opacity: 0.75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-style: italic; }
        .mk input, .mk select {
            flex: 1 1 60px; min-width: 0; height: 30px; padding: 0 9px; border-radius: 8px; font: inherit; color: inherit; outline: none; margin: 0;
            border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 90%, transparent); background: rgba(0, 0, 0, 0.3);
        }
        .mk option { color: var(--SmartThemeBodyColor, #e8ebf0); background: var(--SmartThemeBlurTintColor, #16181e); }
        .mk :is(input, select):focus-visible { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .mk-seg { flex: 1 1 auto; display: flex; border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 90%, transparent); border-radius: 8px; overflow: hidden; }
        .mk-seg button { flex: 1 1 auto; height: 28px; padding: 0 8px; }
        .mk-seg button:hover:not(:disabled) { background: rgba(255, 255, 255, 0.09); }
        .mk-seg button[aria-pressed="true"] { background: var(--SmartThemeQuoteColor, #e18a24); color: #14161c; font-weight: 600; }
        .mk-seg button:disabled { opacity: 0.35; cursor: default; }
        .mk-note { color: var(--SmartThemeQuoteColor, #f59e0b); line-height: 1.4; }
        .mk-hint { opacity: 0.7; line-height: 1.4; }
        .mk-end { display: flex; justify-content: flex-end; gap: 8px; }
        .mk-end button { height: 30px; padding: 0 14px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--SmartThemeBorderColor, #555) 90%, transparent); }
        .mk-end button:hover { background: rgba(255, 255, 255, 0.09); }
        .mk-end .go { border-color: var(--SmartThemeQuoteColor, #e18a24); color: var(--SmartThemeQuoteColor, #e18a24); font-weight: 600; }

        /* Prose, not code: the letters of the page. "Fixed width" in the menu goes back. Lines don't get longer than one can follow. */
        .quiet.prose .cm-host .cm-editor { font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); }
        .quiet.prose .cm-content { line-height: 1.6; padding-right: max(12px, calc(100% - 860px)); }
        .quiet { border: 0; border-radius: 0; background: none; box-shadow: none; }
        .quiet .ide-bar { display: none; }
        .quiet .ide-foot { min-height: 30px; border-top: 0; background: none; }
        .quiet .diag-badge.ok { display: none; }
        .quiet .ide-foot, .quiet .preview-hdr { font-size: 12.5px; }

        /* Status Footer */
        .ide-foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 4px 9px;
            border-top: 1px solid rgba(255, 255, 255, 0.09);
            background: rgba(0, 0, 0, 0.26);
            font-size: 11.5px;
            opacity: 0.8;
            font-variant-numeric: tabular-nums;
        }
        .ide-foot-l, .ide-foot-r { display: flex; align-items: center; gap: 10px; }
        .diag-badge.err { color: #f87171; font-weight: 700; }
        .diag-badge.warn { color: #fbbf24; font-weight: 700; }
        .diag-badge.ok { color: #4ade80; }
    `;

    const MODAL_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            z-index: 5098;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            color: var(--SmartThemeBodyColor, #e8ebf0);
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        .backdrop {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            pointer-events: auto;
            background: rgba(0, 0, 0, 0.62);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }
        .modal-card {
            position: relative;
            width: min(980px, 94vw);
            height: min(84vh, 760px);
            display: flex;
            flex-direction: column;
            border: 1px solid var(--SmartThemeBorderColor, #444);
            border-radius: 14px;
            background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000));
            box-shadow: 0 14px 38px var(--SmartThemeShadowColor, rgba(0, 0, 0, 0.55));
            overflow: hidden;
        }
        .modal-head { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; height: 50px; padding: 0 12px 0 18px; border-bottom: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, transparent); font-size: 14px; }
        .modal-title { flex: 1 1 auto; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .modal-ico { width: 32px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; cursor: pointer; opacity: 0.7; }
        .modal-macros { flex: 0 0 auto; height: 30px; padding: 0 11px; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; font-size: 13px; cursor: pointer; opacity: 0.85; } .modal-macros:is(:hover, [aria-expanded="true"]) { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 10%, transparent); }
        .modal-ico:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); }
        .modal-mount { flex: 1 1 auto; min-height: 0; padding: 6px 12px 8px; }
        .modal-menu { position: absolute; right: 12px; top: 46px; z-index: 3; min-width: 226px; padding: 6px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 11px; background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000)); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5); font-size: 14px; }
        .modal-item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 32px; padding: 0 11px; border: 0; border-radius: 7px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
        .modal-item:hover, .modal-item:focus-visible { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); }
        .modal-item span { flex: 1 1 auto; } .modal-item small { opacity: 0.55; } .modal-item i { color: var(--SmartThemeQuoteColor, #e18a24); font-size: 12px; }
    `;

    // ---- State ----
    let on = false;
    let cm6Promise = null;
    let cachedMacros = { at: 0, list: [], names: new Set() };
    let bodyObs = null;
    let scanTimer = null;

    // Embedded Prompt Edit IDE state
    let promptHost = null;
    let promptInst = null;
    let promptTextarea = null;
    let promptSyncTimer = null;
    let promptPollTimer = null;
    let lastKnownPromptVal = '';

    // Universal Modal IDE state
    let modalHost = null;
    let modalRoot = null;
    let modalBackdrop = null;
    let modalMount = null;
    let modalInst = null;
    let modalTargetTextarea = null;
    let modalOpen = false;

    const getCtx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    async function ensureCm6() {
        if (window.__stDesktopCM6) return window.__stDesktopCM6;
        if (!cm6Promise) {
            cm6Promise = (async () => {
                const api = window.__stDesktopPlus?.ide;
                if (typeof api === 'function') {
                    const res = await api('ensureCm6');
                    if (res && res.error) throw new Error(res.error);
                }
                if (!window.__stDesktopCM6) throw new Error(Tx('CodeMirror 6 did not load'));
                return window.__stDesktopCM6;
            })().catch(err => {
                cm6Promise = null;
                throw err;
            });
        }
        return cm6Promise;
    }

    function getLiveMacros() {
        const now = Date.now();
        if (cachedMacros.list.length && now - cachedMacros.at < 5000) return cachedMacros;
        const list = [];
        const names = new Set();
        try {
            const ctx = getCtx();
            const raw = ctx?.macros?.registry?.getAllMacros?.({ excludeHiddenAliases: true }) || [];
            for (const m of raw) {
                if (!m || !m.name) continue;
                const name = String(m.name);
                names.add(name);
                const args = [...(Array.isArray(m.unnamedArgDefs) ? m.unnamedArgDefs : []).filter(a => !a?.optional).map(a => a?.name || 'arg'), ...(m.list ? ['a', 'b'] : [])].map(a => `::${a}`).join('');
                list.push({
                    name,
                    args,
                    category: String(m.category || 'macro'),
                    description: String(m.description || '').slice(0, 180),
                });
            }
        } catch { /* fallback below */ }
        if (!list.length) {
            for (const name of ['char', 'user', 'persona', 'scenario', 'description', 'personality', 'mesExamples', 'wiBefore', 'wiAfter', 'lastMessage', 'getvar', 'setvar', 'addvar', 'incvar', 'getglobalvar', 'setglobalvar', 'outlet', 'random', 'pick', 'roll', 'if', 'else', '/if']) {
                names.add(name);
                list.push({ name, args: name.includes('var') ? '::name' : '', category: 'macro', description: Tx('SillyTavern macro {{{name}}}', { name }) });
            }
        }
        cachedMacros = { at: now, list, names };
        return cachedMacros;
    }

    function getPresetAndChatVars() {
        const ctx = getCtx();
        const sources = [];
        try {
            const pm = ctx?.chatCompletionSettings?.prompts;
            if (Array.isArray(pm)) {
                for (const p of pm) if (p && typeof p.content === 'string') sources.push(p);
            }
        } catch { /* ignore */ }
        const chatLocal = ctx?.chatMetadata?.variables || {};
        const globalVars = ctx?.extensionSettings?.variables?.global || {};
        return LANG ? LANG.scrapeVariables(sources, chatLocal, globalVars) : { local: new Set(), global: new Set(), outlets: new Set() };
    }

    function getReadOnlyEnv() {
        const ctx = getCtx();
        const ch = ctx?.characterId !== undefined ? ctx.characters?.[ctx.characterId] : null;
        return {
            char: ctx?.name2 || ch?.name || 'Character',
            user: ctx?.name1 || 'User',
            persona: ctx?.powerUserSettings?.persona_description || '',
            description: ch?.description || ch?.data?.description || '',
            personality: ch?.personality || ch?.data?.personality || '',
            scenario: ch?.scenario || ch?.data?.scenario || '',
            model: ctx?.getChatCompletionModel?.() || '',
            localVars: ctx?.chatMetadata?.variables || {},
            globalVars: ctx?.extensionSettings?.variables?.global || {},
        };
    }

    // ---- Custom SillyTavern Macro + XML + Markdown StreamLanguage ----
    function buildStLanguage(CM) {
        return CM.StreamLanguage.define({
            name: 'st-prompt',
            startState: () => ({ inMacro: false, macroComment: false }),
            token(stream, state) {
                if (state.inMacro) {
                    if (stream.match('}}')) {
                        state.inMacro = false;
                        state.macroComment = false;
                        return 'brace';
                    }
                    if (state.macroComment) {
                        stream.next();
                        return 'comment';
                    }
                    if (stream.match('::')) return 'operator';
                    if (stream.match(/^(?:\+=|-=|\?\?=|==|!=|=)/)) return 'operator';
                    if (stream.match(/^[.$][A-Za-z0-9_.-]+/)) return 'variableName';
                    if (stream.match(/^\/?(?:if|else)\b/i)) return 'controlKeyword';
                    if (stream.match(/^#[A-Za-z0-9_-]+/)) return 'attributeName';
                    if (stream.match(/^[A-Za-z_][A-Za-z0-9_-]*/)) return 'keyword';
                    stream.next();
                    return 'string';
                }
                if (stream.match('{{//')) {
                    state.inMacro = true;
                    state.macroComment = true;
                    return 'comment';
                }
                if (stream.match('{{')) {
                    state.inMacro = true;
                    state.macroComment = false;
                    return 'brace';
                }
                // XML prompt tags like <user_persona>, </rules>
                if (stream.match(/^<\/?[A-Za-z_][A-Za-z0-9_.:-]*(?:\s[^<>]*)?\/?>/)) return 'tagName';
                // Markdown heading at start of line
                if (stream.sol() && stream.match(/^#{1,6}\s+.*$/)) return 'heading';
                // Inline code
                if (stream.match(/^`[^`]+`/)) return 'monospace';
                // Bold / italic
                if (stream.match(/^\*\*[^*]+\*\*/)) return 'strong';
                if (stream.match(/^\*[^*\n]+\*/)) return 'emphasis';
                stream.next();
                return null;
            },
        });
    }

    function buildHighlightStyle(CM) {
        const t = CM.tags;
        return CM.HighlightStyle.define([
            { tag: t.brace, color: '#f59e0b', fontWeight: '700' },
            { tag: t.keyword, color: '#fbbf24', fontWeight: '600' },
            { tag: t.controlKeyword, color: '#c084fc', fontWeight: '700' },
            { tag: t.variableName, color: '#38bdf8', fontWeight: '600' },
            { tag: t.operator, color: '#fb7185', fontWeight: '700' },
            { tag: t.attributeName, color: '#34d399' },
            { tag: t.comment, color: '#86efac', fontStyle: 'italic', opacity: '0.78' },
            { tag: t.tagName, color: '#60a5fa', fontWeight: '600' },
            { tag: t.heading, color: '#f97316', fontWeight: '700' },
            { tag: t.strong, fontWeight: '700', color: '#f8fafc' },
            { tag: t.emphasis, fontStyle: 'italic', color: '#cbd5e1' },
            { tag: t.monospace, color: '#a5f3fc' },
            { tag: t.string, color: '#fde68a' },
        ]);
    }

    // ---- Reusable CodeMirror 6 IDE Instance ----
    // ---- a preset's own settings: made from what is selected, without writing a macro ----
    // source(): { id, prompts, order, engineOff } of the prompt being edited; view(): the editor.
    let toldPanel = false;
    function settingTool({ source, view, button }) {
        const card = el('div', 'mk');
        card.hidden = true;
        card.setAttribute('role', 'dialog');
        let mode = '', touched = false, apply = null;
        const text = () => view().state.doc.toString();
        const field = (guide, value = '', placeholder = '') => {
            const i = el('input');
            Object.assign(i, { type: 'text', value, placeholder, autocomplete: 'off', spellcheck: false });
            i.setAttribute('data-guide', guide);
            i.addEventListener('input', () => { touched = true; });
            return i;
        };
        const choose = (label, list, value, run) => {
            const s = el('select');
            s.setAttribute('data-guide', 'ui-plus-ide-setform');
            s.setAttribute('aria-label', label);
            for (const [v, t] of list) { const o = el('option', '', t); o.value = v; s.append(o); }
            s.value = value;
            s.addEventListener('change', () => { touched = true; run(s.value); });
            return s;
        };
        const row = (name, ...what) => { const r = el('div', 'mk-row'); r.append(el('span', 'mk-lbl', name), ...what); return r; };
        const note = el('div', 'mk-note');
        note.setAttribute('role', 'status');
        const say = t => { note.textContent = t || ''; note.hidden = !t; };
        function end(word) {
            const e = el('div', 'mk-end'), no = el('button', '', word ? Tx('Cancel') : Tx('Close'));
            no.type = 'button';
            no.setAttribute('data-guide', 'ui-plus-ide-setform');
            no.addEventListener('click', () => { close(); view().focus(); });
            e.append(no);
            if (word) { const go = el('button', 'go', word); go.type = 'button'; go.setAttribute('data-guide', 'ui-plus-ide-setform'); go.addEventListener('click', () => apply?.()); e.append(go); }
            return e;
        }
        // One step for Undo; the cursor stands behind what was changed.
        function write(edits) {
            const last = edits.at(-1), before = edits.slice(0, -1).reduce((n, e) => n + e.insert.length - (e.to - e.from), 0);
            close();
            view().dispatch({ changes: edits, selection: { anchor: last.from + before + last.insert.length }, scrollIntoView: true, userEvent: 'input' });
            view().focus();
        }
        // The prompts with the text as it stands here now.
        function now() {
            const s = source(), here = { ...(s.prompts.find(p => p?.identifier === s.id) || {}), identifier: s.id, content: text() };
            const prompts = [...s.prompts.filter(p => p && p.identifier !== s.id), here];
            return { ...s, prompts, all: prompts.map(p => ({ identifier: p.identifier, enabled: true })), order: s.order.some(e => e?.identifier === s.id) ? s.order.map(e => (e?.identifier === s.id ? { ...e, enabled: true } : e)) : [...s.order, { identifier: s.id, enabled: true }] };
        }
        const said = (what, t) => { const w = el('span', 'mk-what', t.replace(/\s+/g, ' ').slice(0, 200)); w.title = t.slice(0, 600); return row(what, w); };

        function make(range, wanted) {
            const doc = text(), g = SET.guessSetting(doc, range.from, range.to);
            card.setAttribute('aria-label', Tx('Make a setting'));
            apply = null;
            if (g.error) { card.replaceChildren(el('div', 'mk-hint', g.error), end()); return; }
            let kind = wanted && g.kinds[wanted] ? wanted : g.kind;
            const name = field('ui-plus-ide-setform', g.label, Tx('Response length')), min = field('ui-plus-ide-setform'), max = field('ui-plus-ide-setform'), unit = field('ui-plus-ide-setform', g.unit, 'words'), choices = field('ui-plus-ide-setform', '', Tx('Cozy, Slow burn'));
            for (const [i, l] of [[name, Tx('Name')], [min, Tx('From')], [max, Tx('To')], [unit, Tx('Unit')], [choices, Tx('Other choices')]]) i.setAttribute('aria-label', l);
            min.inputMode = max.inputMode = 'decimal';
            const seg = el('div', 'mk-seg'), what = el('div'), more = el('div');
            seg.setAttribute('role', 'group');
            seg.setAttribute('aria-label', Tx('Kind'));
            const pick = k => {
                kind = k;
                for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.kind === k));
                what.replaceChildren(said(Tx('Text'), doc.slice(...(k === 'switch' ? g.block : g.value))));
                more.replaceChildren(...(k === 'number' ? [row(Tx('From'), min, el('span', '', Tx('to')), max, unit)] : k === 'choice' ? [row(Tx('Others'), choices)] : k === 'switch' ? [el('div', 'mk-hint', Tx('This text is only sent while it is on.'))] : []));
                more.hidden = k === 'text';
                say('');
            };
            for (const [k, t] of [['number', Tx('Number')], ['choice', Tx('List')], ['switch', Tx('On / off')], ['text', Tx('Text')]]) {
                const b = el('button', '', t);
                b.type = 'button'; b.dataset.kind = k; b.disabled = !g.kinds[k];
                b.setAttribute('data-guide', 'ui-plus-ide-setform');
                b.addEventListener('click', () => { touched = true; pick(k); if (k === 'choice') choices.focus(); });
                seg.append(b);
            }
            pick(kind);
            card.replaceChildren(what, row(Tx('Name'), name), row(Tx('Kind'), seg), more, note, end(Tx('Make it')));
            apply = () => {
                const n = now(), taken = SET.variableNames(n.prompts.map(p => p.content)); // (not those of the chat: they stay there after a setting is gone)
                const r = SET.makeSetting(doc, range.from, range.to, { label: name.value, kind, min: min.value, max: max.value, unit: unit.value, choices: choices.value }, { taken, labels: new Set(SET.readSettings(n.prompts, n.all).map(s => s.label.toLowerCase())), engineOff: n.engineOff });
                if (r.error) { say(r.error); return; }
                write(r.edits);
                if (!toldPanel) { toldPanel = true; window.toastr?.info?.(Tx('Save the prompt, and it is in the small AI panel.'), Tx('Setting made')); }
            };
            (g.label ? (kind === 'number' ? min : name) : name).focus({ preventScroll: true });
        }

        function when(range) {
            const doc = text(), n = now(), list = SET.readSettings(n.prompts, n.order), NEW = '\nnew';
            card.setAttribute('aria-label', Tx('Only when'));
            apply = null;
            const first = SET.onlyWhen(doc, range.from, range.to, { name: 'x', is: 'on', engineOff: n.engineOff });
            if (first.error) { card.replaceChildren(el('div', 'mk-hint', first.error), end()); return; }
            if (!list.length) { make(range, 'switch'); return; }
            let s = null, is = '', value = '';
            const line = el('div', 'mk-row'), result = () => SET.onlyWhen(doc, range.from, range.to, { name: s.name, kind: s.kind, is, value, engineOff: n.engineOff });
            // (says at once when that setting comes too late or is off)
            const look = () => { const r = SET.onlyWhen(doc, range.from, range.to, { name: s.name, is: 'on' }); say(r.error || SET.checkSettings(SET.applyEdits(doc, r.edits), n).find(d => ['order', 'off'].includes(d.kind) && d.message.startsWith(`"${s.label}"`))?.message); };
            const ask = keep => {
                const c = SET.conditions(s.kind);
                if (!keep) { is = c[0][0]; value = s.kind === 'choice' ? s.choices[0] : ''; }
                const parts = [choose(Tx('When'), c.map(x => [x[0], x[1]]), is, v => { is = v; ask(true); })];
                if (c.find(x => x[0] === is)[2]) {
                    if (s.kind === 'choice') parts.push(choose(Tx('Value'), s.choices.map(v => [v, v]), value, v => { value = v; look(); }));
                    else { const i = field('ui-plus-ide-setform', value, s.value); i.setAttribute('aria-label', Tx('Value')); i.inputMode = 'decimal'; i.addEventListener('input', () => { value = i.value; look(); }); parts.push(i); }
                }
                line.replaceChildren(el('span', 'mk-lbl', ''), ...parts);
                look();
            };
            const which = choose(Tx('Setting'), [...list.map(x => [x.name, x.label]), [NEW, Tx('A new on / off setting...')]], list[0].name, v => { if (v === NEW) { make(range, 'switch'); return; } s = list.find(x => x.name === v); ask(); });
            s = list[0];
            ask();
            card.replaceChildren(said(Tx('Text'), doc.slice(range.from, range.to).trim()), row(Tx('When'), which), line, note, end(Tx('Only send it then')));
            apply = () => { const r = result(); if (r.error) say(r.error); else write(r.edits); };
            which.focus({ preventScroll: true });
        }

        function open(m) {
            if (mode === m) { close(); view().focus(); return; }
            const { from, to } = view().state.selection.main;
            mode = m; touched = false; say('');
            card.hidden = false;
            buttons.forEach((b, i) => b.classList.toggle('on', ['make', 'when'][i] === m));
            (m === 'make' ? make : when)({ from, to });
        }
        function close() { mode = ''; apply = null; card.hidden = true; card.replaceChildren(); buttons.forEach(b => b.classList.remove('on')); }
        card.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.isComposing) { e.preventDefault(); apply?.(); } });
        const buttons = [button(Tx('Make a setting'), Tx('Make the selected number or text changeable in the small AI panel'), () => open('make')), button(Tx('Only when...'), Tx('Send the selected text only with a certain setting'), () => open('when'))];
        buttons.forEach((b, i) => b.setAttribute('data-guide', ['ui-plus-ide-setting', 'ui-plus-ide-when'][i]));
        return {
            card, buttons, close,
            // One of the guide "Macros"
            example(x) { const n = now(); write(SET.placeExample(text(), view().state.selection.main.to, x, { taken: SET.variableNames(n.prompts.map(p => p.content)), labels: new Set(SET.readSettings(n.prompts, n.all).map(s => s.label.toLowerCase())) })); },
            isOpen: () => !!mode,
            // Something else was selected or written meanwhile.
            changed(doc) { if (!mode) return; if (doc || !view().hasFocus) { close(); return; } if (!touched) { const m = mode; mode = ''; open(m); view().focus(); } },
            checks: doc => { try { return SET.checkSettings(doc, source()); } catch { return []; } },
        };
    }

    async function createEditor({ settings = null, mountEl, initialText = '', title = Tx('Prompt IDE'), regexMode = false, quiet = false, readOnly = false, onChange = null, onToggleFullscreen = null, onMacros = null }) {
        const CM = await ensureCm6();
        const host = document.createElement('div');
        host.setAttribute('data-stdesk-ide-editor', '1');
        host.setAttribute('data-stdesk-no-wheel', '1');
        host.style.cssText = 'width:100%;height:100%;display:flex;flex-direction:column;';
        const root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });

        const st = el('style');
        st.textContent = IDE_CSS + (kit.macroGuide?.LOOK || '');

        // quiet (the prompt editor, SillyTavern's ⛶): only the text. Its tools are in the menu of the
        // window around it (tools()), the find bar comes with Ctrl+F, "Make a setting" with a selection.
        const shell = el('div', 'ide-shell' + (quiet ? ' quiet' : ''));
        shell.setAttribute('data-stdesk-ide-editor', '1');

        // Header Toolbar
        const bar = el('div', 'ide-bar');
        const titleEl = el('span', 'ide-title', (regexMode ? Tx('{title} · Regex', { title }) : `${title}`));
        const tools = el('div', 'ide-tools');
        let wordWrap = true;
        // (how somebody reads: kept for all quiet editors)
        const TYPE_KEY = 'stdesk-ide-type';
        let type = {}; try { type = (quiet && JSON.parse(localStorage.getItem(TYPE_KEY) || '{}')) || {}; } catch { /* as it comes */ }
        const keepType = more => { if (!quiet) return; type = { ...type, ...more }; try { localStorage.setItem(TYPE_KEY, JSON.stringify(type)); } catch { /* until it is closed */ } };
        let fontSize = quiet ? (type.size >= 11 && type.size <= 20 ? type.size : 14) : 13;
        shell.classList.toggle('prose', quiet && !regexMode && !type.fixed);
        let previewOn = false;
        let fullOn = false;

        const mkTool = (lbl, tip, fn, cls = '') => {
            const b = el('button', 'tbtn' + (cls ? ` ${cls}` : ''), lbl);
            b.type = 'button';
            b.title = tip;
            b.setAttribute('data-guide', 'ui-plus-ide-tool');
            b.addEventListener('click', fn);
            return b;
        };

        const wrapComp = new CM.Compartment();
        const wrapBtn = mkTool(Tx('Wrap'), Tx('Toggle word wrap'), () => {
            wordWrap = !wordWrap;
            wrapBtn.classList.toggle('on', wordWrap);
            view.dispatch({ effects: wrapComp.reconfigure(wordWrap ? CM.EditorView.lineWrapping : []) });
        }, 'on');
        const decFont = mkTool('A-', Tx('Smaller font'), () => {
            fontSize = Math.max(11, fontSize - 1); keepType({ size: fontSize });
            cmHost.style.setProperty('--ide-font-size', `${fontSize}px`);
        });
        const incFont = mkTool('A+', Tx('Larger font'), () => {
            fontSize = Math.min(20, fontSize + 1); keepType({ size: fontSize });
            cmHost.style.setProperty('--ide-font-size', `${fontSize}px`);
        });
        const prevBtn = mkTool(Tx('Dry-Run Preview'), Tx('Read-only macro preview (never mutates variables or calls AI)'), () => {
            previewOn = !previewOn;
            prevBtn.classList.toggle('on', previewOn);
            previewPane.hidden = !previewOn;
            if (previewOn) updatePreview();
        });
        const maker = settings && SET ? settingTool({ source: settings, view: () => view, button: mkTool }) : null;
        if (maker && !quiet) tools.append(...maker.buttons);
        // The guide "Macros". Its button stands at the top of the window around a quiet editor (onMacros tells it), else in the toolbar here.
        let macrosBtn = null;
        if (!quiet && !regexMode && kit.macroGuide) { macrosBtn = mkTool('{{ }} ' + Tx('Macros'), Tx('How to use macros, with examples'), () => guide.toggle()); macrosBtn.setAttribute('data-guide', 'ui-plus-ide-macros'); macrosBtn.setAttribute('aria-expanded', 'false'); tools.append(macrosBtn); }
        tools.append(wrapBtn, decFont, incFont, prevBtn);

        let fullBtn = null;
        if (typeof onToggleFullscreen === 'function') {
            fullBtn = mkTool(Tx('Fullscreen'), Tx('Expand editor to full window'), () => {
                fullOn = !fullOn;
                fullBtn.classList.toggle('on', fullOn);
                fullBtn.textContent = fullOn ? Tx('Exit Fullscreen') : Tx('Fullscreen');
                onToggleFullscreen(fullOn);
            });
            tools.append(fullBtn);
        }
        bar.append(titleEl, tools);

        // Always-On Embedded Find & Replace Bar (Reference Images 1 & 2)
        const efBar = el('div', 'ef-bar');
        const efRow1 = el('div', 'ef-row');
        const efFindWrap = el('div', 'ef-inp-wrap');
        const efFindInp = el('input', 'ef-inp');
        efFindInp.type = 'text';
        efFindInp.placeholder = Tx('Find in prompt…');
        efFindInp.setAttribute('aria-label', Tx('Find in prompt'));
        efFindInp.setAttribute('data-guide', 'ui-plus-ide-find');

        let fCase = false, fWord = false, fRegex = false, fPreserve = false;
        let fMatches = [];
        let fIdx = -1;
        let fCompiled = null;

        const mkOpt = (txt, cls, tip, fn) => {
            const b = el('button', 'ef-opt' + (cls ? ` ${cls}` : ''), txt);
            b.type = 'button';
            b.title = tip;
            b.setAttribute('data-guide', 'ui-plus-ide-find');
            b.addEventListener('click', fn);
            return b;
        };
        const optCase = mkOpt(Tx('Aa'), '', Tx('Match Case'), () => { fCase = !fCase; optCase.classList.toggle('on', fCase); runEmbeddedFind(true); });
        const optWord = mkOpt('ab', 'word', Tx('Whole Word'), () => { fWord = !fWord; optWord.classList.toggle('on', fWord); runEmbeddedFind(true); });
        const optRegex = mkOpt('.*', '', Tx('Regular Expression'), () => { fRegex = !fRegex; optRegex.classList.toggle('on', fRegex); runEmbeddedFind(true); });
        efFindWrap.append(efFindInp, optCase, optWord, optRegex);

        const efStat = el('span', 'ef-stat', '');
        const prevMatchBtn = el('button', 'ef-btn', '↑');
        prevMatchBtn.type = 'button'; prevMatchBtn.title = Tx('Previous match (Shift+Enter)');
        prevMatchBtn.setAttribute('data-guide', 'ui-plus-ide-find');
        prevMatchBtn.addEventListener('click', () => stepEmbeddedFind(-1));
        const nextMatchBtn = el('button', 'ef-btn', '↓');
        nextMatchBtn.type = 'button'; nextMatchBtn.title = Tx('Next match (Enter)');
        nextMatchBtn.setAttribute('data-guide', 'ui-plus-ide-find');
        nextMatchBtn.addEventListener('click', () => stepEmbeddedFind(1));
        efRow1.append(efFindWrap, efStat, prevMatchBtn, nextMatchBtn);

        const efRow2 = el('div', 'ef-row');
        const efRepWrap = el('div', 'ef-inp-wrap');
        const efRepInp = el('input', 'ef-inp');
        efRepInp.type = 'text';
        efRepInp.placeholder = Tx('Replace with…');
        efRepInp.setAttribute('aria-label', Tx('Replace with'));
        efRepInp.setAttribute('data-guide', 'ui-plus-ide-find');
        const optPres = mkOpt('AB', '', Tx('Preserve Case'), () => { fPreserve = !fPreserve; optPres.classList.toggle('on', fPreserve); });
        efRepWrap.append(efRepInp, optPres);

        const repOneBtn = el('button', 'ef-btn', Tx('Replace'));
        repOneBtn.type = 'button'; repOneBtn.title = Tx('Replace current match');
        repOneBtn.setAttribute('data-guide', 'ui-plus-ide-find');
        repOneBtn.addEventListener('click', () => doEmbeddedReplaceOne());
        const repAllBtn = el('button', 'ef-btn', Tx('Replace all'));
        repAllBtn.type = 'button'; repAllBtn.title = Tx('Replace all matches in this prompt');
        repAllBtn.setAttribute('data-guide', 'ui-plus-ide-find');
        repAllBtn.addEventListener('click', () => doEmbeddedReplaceAll());
        efRow2.append(efRepWrap, repOneBtn, repAllBtn);
        efBar.append(efRow1, efRow2);

        // Main Editor + Dry-Run Preview Split
        const mainArea = el('div', 'ide-main');
        const cmHost = el('div', 'cm-host'); cmHost.style.setProperty('--ide-font-size', `${fontSize}px`);
        cmHost.setAttribute('data-guide', 'ui-plus-ide-open');
        const previewPane = el('div', 'preview-pane');
        previewPane.hidden = true;
        const previewHdr = el('div', 'preview-hdr');
        const previewBadge = el('span', '', Tx('Read-only · 0 writes'));
        previewHdr.append(el('span', '', Tx('Dry-Run Preview')), previewBadge);
        const previewBody = el('pre', 'preview-body', '');
        previewPane.append(previewHdr, previewBody);
        mainArea.append(cmHost, previewPane);
        const guide = regexMode ? null : kit.macroGuide?.({ main: mainArea, view: () => view, readOnly, own: maker?.example || null, onOpen: open => { macrosBtn?.classList.toggle('on', open); macrosBtn?.setAttribute('aria-expanded', String(open)); onMacros?.(open); } }) || null;

        // Footer
        const foot = el('div', 'ide-foot');
        const footL = el('div', 'ide-foot-l');
        const posEl = el('span', '', Tx('Ln 1, Col 1'));
        const tokEl = el('span', '', Tx('0 tokens'));
        footL.append(posEl, tokEl);
        const footR = el('div', 'ide-foot-r');
        const diagEl = el('span', 'diag-badge ok', Tx('0 issues'));
        if (maker && quiet) { footR.append(...maker.buttons); for (const b of maker.buttons) b.hidden = true; }
        footR.append(diagEl);
        if (quiet) { posEl.hidden = true; tokEl.hidden = !!maker; efBar.hidden = true; } // (the prompt editor's list has the sizes)
        foot.append(footL, footR);

        const body = el('div', 'ide-body');
        body.append(efBar, mainArea);
        if (maker) body.append(maker.card);
        shell.append(bar, body, foot);
        root.append(st, shell);
        mountEl.replaceChildren(host);

        // CodeMirror Find Decorations StateField
        const setFindDecos = CM.StateEffect.define();
        const findField = CM.StateField.define({
            create: () => CM.Decoration.none,
            update(val, tr) {
                for (const ef of tr.effects) if (ef.is(setFindDecos)) return ef.value;
                return tr.docChanged ? val.map(tr.changes) : val;
            },
            provide: f => CM.EditorView.decorations.from(f),
        });

        // Dynamic Macro + Variable + XML Closing Tag Autocomplete
        const completionSource = context => {
            const line = context.state.doc.lineAt(context.pos);
            const before = line.text.slice(0, context.pos - line.from);

            // 1. Variable autocomplete after {{getvar:: / {{hasvar:: / {{. / {{getglobalvar:: / {{$
            const varM = /\{\{(?:(getvar|hasvar|setvar|addvar|incvar|decvar|getglobalvar|hasglobalvar|setglobalvar)::([A-Za-z0-9_.-]*)|([.$])([A-Za-z0-9_.-]*))$/.exec(before);
            if (varM) {
                const isGlobal = Boolean(varM[3] === '$' || (varM[1] && varM[1].includes('global')));
                const prefix = varM[2] ?? varM[4] ?? '';
                const vars = getPresetAndChatVars();
                const bag = isGlobal ? vars.global : vars.local;
                const opts = [...bag].sort().map(v => ({
                    label: v,
                    type: 'variable',
                    detail: isGlobal ? Tx('global var') : Tx('local var'),
                }));
                return { from: context.pos - prefix.length, options: opts, validFor: /^[A-Za-z0-9_.-]*$/ };
            }

            // 2. Macro autocomplete after {{
            const macM = /\{\{([A-Za-z0-9_/-]*)$/.exec(before);
            if (macM) {
                const prefix = macM[1];
                const { list } = getLiveMacros();
                const options = list.map(m => ({
                    label: m.name,
                    type: 'keyword',
                    detail: m.args || m.category,
                    info: m.description,
                    apply: m.args ? `${m.name}::` : `${m.name}}}`,
                }));
                options.unshift(CM.snippetCompletion('if ${condition}}}\n\t${body}\n{{/if}}', {
                    label: Tx('if … /if'),
                    type: 'keyword',
                    detail: Tx('conditional block'),
                }));
                return { from: context.pos - prefix.length, options, validFor: /^[A-Za-z0-9_/-]*$/ };
            }

            // 3. Closing XML tag autocomplete after </
            const xmlM = /<\/([A-Za-z0-9_.:-]*)$/.exec(before);
            if (xmlM) {
                const docUpTo = context.state.doc.sliceString(0, context.pos - xmlM[0].length);
                const openTags = [];
                const re = /<(\/?)([A-Za-z_][A-Za-z0-9_.:-]*)(?:\s[^<>]*?)?(\/?)>/g;
                let m;
                while ((m = re.exec(docUpTo)) !== null) {
                    if (m[3] === '/') continue;
                    if (m[1] === '/') {
                        const i = openTags.lastIndexOf(m[2]);
                        if (i >= 0) openTags.splice(i, 1);
                    } else {
                        openTags.push(m[2]);
                    }
                }
                const unique = [...new Set(openTags.reverse())];
                return {
                    from: context.pos - xmlM[1].length,
                    options: unique.map(t => ({ label: `${t}>`, type: 'type', detail: Tx('close XML tag') })),
                    validFor: /^[A-Za-z0-9_.:-]*$/,
                };
            }
            return null;
        };

        // Live Linter
        const lintExt = CM.linter(v => {
            if (!LANG) return [];
            const doc = v.state.doc.toString();
            const { names } = getLiveMacros();
            const vars = getPresetAndChatVars();
            const diags = LANG.analyzePromptText(doc, {
                knownMacros: names,
                localVars: vars.local,
                globalVars: vars.global,
                checkVars: true,
                regexMode,
            });
            if (maker) diags.push(...maker.checks(doc).map(d => ({ ...d, severity: 'warning' })));
            // Update footer diagnostic badge
            const errs = diags.filter(d => d.severity === 'error').length;
            const warns = diags.filter(d => d.severity === 'warning').length;
            if (errs) {
                diagEl.className = 'diag-badge err';
                diagEl.textContent = (warns ? Tx('{n} error, {warnings} warn|{n} errors, {warnings} warn', { n: errs, warnings: warns }) : Tx('{n} error|{n} errors', { n: errs }));
            } else if (warns) {
                diagEl.className = 'diag-badge warn';
                diagEl.textContent = Tx('{n} warning|{n} warnings', { n: warns });
            } else {
                diagEl.className = 'diag-badge ok';
                diagEl.textContent = Tx('0 issues');
            }
            diagEl.title = diags.map(d => d.message).slice(0, 8).join('\n');
            return diags.map(d => ({
                from: Math.max(0, Math.min(doc.length, d.from)),
                to: Math.max(0, Math.min(doc.length, Math.max(d.to, d.from + 1))),
                severity: d.severity,
                message: d.message,
            }));
        }, { delay: 250 });

        // Custom Fold Service (XML, {{if}}, Markdown)
        const customFold = CM.foldService.of((state, lineStart) => {
            if (!LANG) return null;
            const line = state.doc.lineAt(lineStart);
            const res = LANG.computeFoldRange(line.text, line.number, n => state.doc.line(n).text, state.doc.lines);
            if (!res || res.endLine <= line.number) return null;
            const endLine = state.doc.line(res.endLine);
            return { from: line.to, to: endLine.to };
        });

        let tokTimer = null;
        const scheduleTokens = text => {
            clearTimeout(tokTimer);
            tokTimer = setTimeout(async () => {
                try {
                    const ctx = getCtx();
                    if (typeof ctx?.getTokenCountAsync === 'function') {
                        const n = await ctx.getTokenCountAsync(text);
                        tokEl.textContent = Tx('{count} tokens', { count: n });
                        return;
                    }
                } catch { /* fallback */ }
                tokEl.textContent = Tx('~{ceil} tokens', { ceil: Math.ceil(text.length / 4) });
            }, 300);
        };

        const updatePreview = () => {
            if (!previewOn || !LANG) return;
            const res = LANG.safeDryRunPreview(view.state.doc.toString(), getReadOnlyEnv());
            previewBody.textContent = res.text;
            previewBadge.textContent = res.skippedWrites.length
                ? Tx('Read-only · {n} write macro skipped|Read-only · {n} write macros skipped', { n: res.skippedWrites.length })
                : Tx('Read-only · 0 writes');
        };

        let internalUpdate = false;
        const updateListener = CM.EditorView.updateListener.of(upd => {
            if (upd.selectionSet || upd.docChanged) {
                const head = upd.state.selection.main.head;
                const ln = upd.state.doc.lineAt(head);
                posEl.textContent = Tx('Ln {number}, Col {head}', { number: ln.number, head: head - ln.from + 1 });
            }
            if (quiet && maker && upd.selectionSet) { const none = upd.state.selection.main.empty; for (const b of maker.buttons) b.hidden = none && !maker.isOpen(); }
            if (upd.docChanged || upd.selectionSet) maker?.changed(upd.docChanged);
            if (upd.docChanged) {
                const text = upd.state.doc.toString();
                scheduleTokens(text);
                if (previewOn) updatePreview();
                if (efFindInp.value) runEmbeddedFind(false);
                if (!internalUpdate && typeof onChange === 'function') onChange(text);
            }
        });

        const cmDarkTheme = CM.EditorView.theme({
            '&': {
                backgroundColor: 'transparent',
                color: 'var(--SmartThemeBodyColor, #e8ebf0)',
            },
            '.cm-gutters': {
                backgroundColor: 'rgba(0, 0, 0, 0.34)',
                color: 'rgba(200, 210, 225, 0.5)',
                borderRight: '1px solid rgba(255, 255, 255, 0.09)',
            },
            '.cm-activeLineGutter': {
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                color: 'var(--SmartThemeQuoteColor, #f59e0b)',
            },
            '.cm-activeLine': {
                backgroundColor: 'rgba(255, 255, 255, 0.045)',
            },
            '.cm-cursor, .cm-dropCursor': {
                borderLeftColor: 'var(--SmartThemeQuoteColor, #f59e0b)',
            },
            '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
                backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 32%, transparent)',
            },
            '.cm-foldPlaceholder': {
                backgroundColor: 'rgba(255, 255, 255, 0.1)',
                border: '1px solid rgba(255, 255, 255, 0.18)',
                color: '#d4d8e2',
            },
            '.cm-matchingBracket': {
                backgroundColor: 'rgba(245, 158, 11, 0.25)',
                outline: '1px solid rgba(245, 158, 11, 0.5)',
            },
        }, { dark: true });

        const editorExtensions = [
            cmDarkTheme,
            ...(quiet ? [] : [CM.lineNumbers(), CM.highlightActiveLineGutter(), CM.highlightActiveLine()]),
            ...(readOnly ? [CM.EditorState.readOnly.of(true)] : []),
            CM.drawSelection(),
            CM.history(),
            CM.bracketMatching(),
            CM.indentOnInput(),
            ...(quiet ? [] : [CM.foldGutter()]),
            customFold,
            wrapComp.of(CM.EditorView.lineWrapping),
            buildStLanguage(CM),
            CM.syntaxHighlighting(buildHighlightStyle(CM)),
            CM.autocompletion({ override: [completionSource] }),
            ...(quiet ? [] : [CM.lintGutter()]),
            lintExt,
            findField,
            updateListener,
            CM.keymap.of([
                ...CM.defaultKeymap,
                ...CM.historyKeymap,
                CM.indentWithTab,
                { key: 'Mod-f', run: () => { onIdeFind({ detail: { replace: false } }); return true; } },
                { key: 'Mod-h', run: () => { onIdeFind({ detail: { replace: true } }); return true; } },
            ]),
        ];

        const view = new CM.EditorView({
            root,
            parent: cmHost,
            state: CM.EditorState.create({
                doc: String(initialText ?? ''),
                extensions: editorExtensions,
            }),
        });

        // There is more above: a line and a shade at the top edge (it never looks cut off).
        const onScrolled = () => cmHost.classList.toggle('above', view.scrollDOM.scrollTop > 1);
        view.scrollDOM.addEventListener('scroll', onScrolled, { passive: true });

        // ---- Embedded Find & Replace Logic ----
        function paintFindDecos(scroll) {
            const builder = new CM.RangeSetBuilder();
            const docLen = view.state.doc.length;
            for (let i = 0; i < fMatches.length; i++) {
                const m = fMatches[i];
                if (m.start < 0 || m.end > docLen || m.end <= m.start) continue;
                builder.add(m.start, m.end, CM.Decoration.mark({ class: i === fIdx ? 'cm-ide-match-active' : 'cm-ide-match' }));
            }
            const effects = [setFindDecos.of(builder.finish())];
            if (scroll && fIdx >= 0 && fMatches[fIdx]) {
                const m = fMatches[fIdx];
                view.dispatch({ effects, selection: { anchor: m.start, head: m.end }, scrollIntoView: true });
            } else {
                view.dispatch({ effects });
            }
        }

        function runEmbeddedFind(scroll) {
            if (!TR) return;
            const q = efFindInp.value;
            fCompiled = TR.compileQuery({ query: q, matchCase: fCase, wholeWord: fWord, regex: fRegex });
            efFindWrap.classList.toggle('err', !fCompiled.ok && !fCompiled.empty);
            if (!fCompiled.ok) {
                fMatches = [];
                fIdx = -1;
                efStat.textContent = fCompiled.empty ? '' : Tx('Invalid regex');
                efStat.classList.toggle('none', !fCompiled.empty);
                prevMatchBtn.disabled = true; nextMatchBtn.disabled = true;
                repOneBtn.disabled = true; repAllBtn.disabled = true;
                repAllBtn.textContent = Tx('Replace all');
                paintFindDecos(false);
                return;
            }
            const doc = view.state.doc.toString();
            fMatches = TR.findMatches(doc, fCompiled, { maxMatches: 3000 });
            if (!fMatches.length) {
                fIdx = -1;
                efStat.textContent = Tx('No results');
                efStat.classList.add('none');
            } else {
                fIdx = fIdx >= 0 ? Math.min(fIdx, fMatches.length - 1) : 0;
                efStat.textContent = Tx('{i} of {count}', { i: fIdx + 1, count: fMatches.length });
                efStat.classList.remove('none');
            }
            const has = fMatches.length > 0;
            prevMatchBtn.disabled = !has; nextMatchBtn.disabled = !has;
            repOneBtn.disabled = !has; repAllBtn.disabled = !has;
            repAllBtn.textContent = has ? Tx('All ({count})', { count: fMatches.length }) : Tx('Replace all');
            paintFindDecos(scroll);
        }

        function stepEmbeddedFind(delta) {
            if (!fMatches.length) return;
            fIdx = (fIdx + delta + fMatches.length) % fMatches.length;
            efStat.textContent = Tx('{i} of {count}', { i: fIdx + 1, count: fMatches.length });
            paintFindDecos(true);
        }

        function doEmbeddedReplaceOne() {
            if (!TR || !fCompiled?.ok || !fMatches.length || fIdx < 0) return;
            const m = fMatches[fIdx];
            const doc = view.state.doc.toString();
            const r = TR.replaceAt(doc, m.start, m.end, efRepInp.value, { preserve: fPreserve, compiled: fCompiled });
            if (!r.hit) return;
            const inserted = r.text.slice(m.start, m.start + r.hit[1]);
            const nextCursor = m.start + inserted.length;
            view.dispatch({ changes: { from: m.start, to: m.end, insert: inserted } });
            runEmbeddedFind(false);
            if (fMatches.length) {
                const nextI = fMatches.findIndex(x => x.start >= nextCursor);
                fIdx = nextI >= 0 ? nextI : 0;
                efStat.textContent = Tx('{i} of {count}', { i: fIdx + 1, count: fMatches.length });
                paintFindDecos(true);
            }
        }

        function doEmbeddedReplaceAll() {
            if (!TR || !fCompiled?.ok || !fMatches.length) return;
            const doc = view.state.doc.toString();
            const r = TR.replaceAllInText(doc, fCompiled, efRepInp.value, { preserve: fPreserve });
            if (!r.hits.length) return;
            view.dispatch({ changes: { from: 0, to: doc.length, insert: r.text } });
            runEmbeddedFind(false);
        }

        efFindInp.addEventListener('input', () => runEmbeddedFind(true));
        efFindInp.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); stepEmbeddedFind(e.shiftKey ? -1 : 1); }
        });
        efRepInp.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (e.ctrlKey && e.altKey) doEmbeddedReplaceAll();
                else doEmbeddedReplaceOne();
            }
        });

        const closeMacros = () => { if (!guide?.close()) return false; view.focus(); return true; };
        let efOpen = !quiet;
        function closeFindBar() { if (!quiet || efBar.hidden) return false; efBar.hidden = true; efOpen = false; efFindInp.value = ''; runEmbeddedFind(false); view.focus(); return true; }
        // Handle Ctrl+F / Ctrl+H routed from shell.js -> chatfind.js (`stdesk:ide-find`)
        const onIdeFind = e => {
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
            const wantReplace = Boolean(e?.detail?.replace);
            if (quiet) { efBar.hidden = false; efRow2.hidden = readOnly || !(wantReplace || !efRow2.hidden && efOpen); efOpen = true; }
            const sel = view.state.selection.main;
            if (sel.to > sel.from && sel.to - sel.from <= 120) {
                const chosen = view.state.doc.sliceString(sel.from, sel.to);
                if (!chosen.includes('\n')) {
                    efFindInp.value = chosen;
                    runEmbeddedFind(false);
                }
            }
            if (wantReplace && efFindInp.value) { efRepInp.focus(); efRepInp.select(); }
            else { efFindInp.focus(); efFindInp.select(); }
        };
        shell.addEventListener('stdesk:ide-find', onIdeFind);

        scheduleTokens(String(initialText ?? ''));
        runEmbeddedFind(false);

        return {
            host,
            root,
            view,
            getValue: () => view.state.doc.toString(),
            setTitle: nextTitle => {
                titleEl.textContent = (regexMode ? Tx('{nextTitle} · Regex', { nextTitle: String(nextTitle || Tx('Prompt IDE')) }) : `${String(nextTitle || Tx('Prompt IDE'))}`);
            },
            setValue: next => {
                const str = String(next ?? '');
                if (str === view.state.doc.toString()) return;
                internalUpdate = true;
                try {
                    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: str } });
                } finally {
                    internalUpdate = false;
                }
            },
            // place: from place(), where the text was read before; without it the text begins at its beginning
            place: () => ({ top: view.scrollDOM.scrollTop, snap: view.scrollSnapshot(), at: view.state.selection.main.head }),
            resetDocument: (next, place = null) => {
                const str = String(next ?? '');
                internalUpdate = true;
                maker?.close();
                try {
                    const known = place && place.at <= str.length;
                    // (the box keeps the scroll position of the text before; asked for first, while nothing has to be laid out for it)
                    if (view.scrollDOM.scrollTop) view.scrollDOM.scrollTop = 0;
                    view.setState(CM.EditorState.create({ doc: str, extensions: editorExtensions, ...(known ? { selection: { anchor: place.at } } : {}) }));
                    if (known && place.top > 0) view.dispatch({ effects: place.snap });
                } finally {
                    internalUpdate = false;
                }
                cmHost.classList.remove('above'); // (a place further down: its scrolling says so)
                scheduleTokens(str);
                if (previewOn) updatePreview();
                runEmbeddedFind(false);
            },
            closeSetting: (quiet = false) => { if (!maker?.isOpen()) return false; maker.close(); if (!quiet) view.focus(); return true; },
            focusFind: (replace = false) => onIdeFind({ detail: { replace } }),
            // One step back inside: the form of a setting, then the find bar.
            back: () => { if (maker?.isOpen()) { maker.close(); view.focus(); return true; } return closeFindBar() || closeMacros(); },
            // The guide "Macros"; null: not in this editor
            macros: guide && (() => guide.toggle()), closeMacros,
            // For a menu around it: [words, run, { small, on }]
            tools: () => [
                [Tx('Find in the text'), () => onIdeFind({ detail: { replace: false } }), { small: 'Ctrl+F' }],
                !readOnly && [Tx('Replace in the text'), () => onIdeFind({ detail: { replace: true } }), { small: 'Ctrl+H' }],
                ...(maker && !readOnly ? maker.buttons.map(b => [b.textContent, () => { b.hidden = false; b.click(); }]) : []),
                [Tx('With macros filled in'), () => prevBtn.click(), { on: previewOn }],
                [Tx('Wrap long lines'), () => wrapBtn.click(), { on: wordWrap }],
                quiet && !regexMode && [Tx('Fixed width letters'), () => { keepType({ fixed: !type.fixed }); shell.classList.toggle('prose', !type.fixed); view.requestMeasure(); }, { on: !!type.fixed }],
                [Tx('Larger text'), () => incFont.click()], [Tx('Smaller text'), () => decFont.click()],
            ].filter(Boolean),
            togglePreview: force => {
                previewOn = force === undefined ? !previewOn : !!force;
                prevBtn.classList.toggle('on', previewOn);
                previewPane.hidden = !previewOn;
                if (previewOn) updatePreview();
                return previewOn;
            },
            destroy: () => {
                clearTimeout(tokTimer);
                try { view.destroy(); } catch { /* ignore */ }
                try { host.remove(); } catch { /* ignore */ }
            },
        };
    }

    // ---- 17F.3 Embedded Prompt Edit Upgrade ----
    function isElementVisible(node) {
        if (!node || !node.isConnected) return false;
        if (getComputedStyle(node).display === 'none') return false;
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    }

    function syncTextareaToSt(ta, text) {
        if (!ta || ta.value === text) return;
        ta.value = text;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // The prompts of the preset, and which of them is in the form.
    let openai = null;
    function promptSource() {
        const m = openai?.promptManager, active = m?.activeCharacter;
        return {
            id: document.querySelector('#completion_prompt_manager_popup_entry_form_save')?.dataset.pmPrompt || '',
            prompts: m?.serviceSettings?.prompts || [],
            order: active ? m.getPromptOrderForCharacter(active) || [] : [],
            engineOff: getCtx()?.powerUserSettings?.experimental_macro_engine === false,
        };
    }
    let promptMounting = false;
    let promptWasVisible = false;
    let lastPromptName = '';
    async function mountPromptEditIde() {
        const editArea = document.querySelector('#completion_prompt_manager_popup_edit');
        const ta = document.querySelector('#completion_prompt_manager_popup_entry_form_prompt');
        if (!editArea || !ta) return;

        const visible = isElementVisible(editArea) && !ta.disabled;
        if (!visible) {
            promptWasVisible = false;
            promptInst?.closeSetting(true);
            if (promptHost) promptHost.hidden = true;
            if (ta.classList.contains('stdesk-ide-replaced')) {
                ta.classList.remove('stdesk-ide-replaced');
                ta.removeAttribute('data-macros-autocomplete');
            }
            return;
        }

        const freshlyOpened = !promptWasVisible;
        promptWasVisible = true;
        promptTextarea = ta;

        if (!promptHost) {
            promptHost = document.createElement('div');
            promptHost.setAttribute(HOST_ATTR, 'ide-prompt');
            promptHost.setAttribute(OWN_ATTR, '1');
            promptHost.className = 'stdesk-ide-host-inline';
            ta.after(promptHost);
        }

        const nameVal = document.querySelector('#completion_prompt_manager_popup_entry_form_name')?.value || Tx('Prompt Edit IDE');
        if (!promptInst) {
            if (promptMounting) return;
            promptMounting = true;
            try {
                openai ||= await import('/scripts/openai.js').catch(() => null);
                promptInst = await createEditor({
                    mountEl: promptHost,
                    initialText: ta.value,
                    title: nameVal || Tx('Prompt Edit IDE'),
                    settings: promptSource,
                    onChange: text => {
                        lastKnownPromptVal = text;
                        syncTextareaToSt(ta, text);
                    },
                    onToggleFullscreen: full => {
                        if (promptHost) promptHost.classList.toggle('stdesk-ide-fullscreen', full);
                    },
                });
                if (!on || !isElementVisible(editArea)) {
                    promptInst.destroy();
                    promptInst = null;
                    promptHost.hidden = true;
                    return;
                }
                ta.setAttribute('data-macros-autocomplete', 'hide');
                ta.classList.add('stdesk-ide-replaced');
                promptHost.hidden = false;
                lastKnownPromptVal = ta.value;
                lastPromptName = nameVal;
            } catch (err) {
                // Keep native textarea visible if CM6 fails to load.
                ta.classList.remove('stdesk-ide-replaced');
                ta.removeAttribute('data-macros-autocomplete');
                if (promptHost) promptHost.hidden = true;
                throw err;
            } finally {
                promptMounting = false;
            }
        } else {
            ta.setAttribute('data-macros-autocomplete', 'hide');
            ta.classList.add('stdesk-ide-replaced');
            promptHost.hidden = false;
            promptInst.setTitle(nameVal || Tx('Prompt Edit IDE'));
            if (freshlyOpened || nameVal !== lastPromptName || ta.value !== lastKnownPromptVal) {
                lastKnownPromptVal = ta.value;
                lastPromptName = nameVal;
                promptInst.resetDocument(ta.value);
            }
        }

        if (!promptPollTimer) {
            promptPollTimer = setInterval(() => {
                if (!on || !promptTextarea || !promptInst) return;
                const area = document.querySelector('#completion_prompt_manager_popup_edit');
                const vis = isElementVisible(area) && !promptTextarea.disabled;
                if (!vis) {
                    promptWasVisible = false;
                    promptInst.closeSetting(true);
                    if (promptHost) {
                        promptHost.hidden = true;
                        promptHost.classList.remove('stdesk-ide-fullscreen');
                    }
                    promptTextarea.classList.remove('stdesk-ide-replaced');
                    clearInterval(promptPollTimer);
                    promptPollTimer = null;
                    return;
                }
                const curName = document.querySelector('#completion_prompt_manager_popup_entry_form_name')?.value || Tx('Prompt Edit IDE');
                promptInst.setTitle(curName);
                if (curName !== lastPromptName || promptTextarea.value !== lastKnownPromptVal) {
                    lastKnownPromptVal = promptTextarea.value;
                    lastPromptName = curName;
                    promptInst.resetDocument(promptTextarea.value);
                }
            }, 220);
        }
    }

    function teardownPromptEditIde() {
        clearInterval(promptPollTimer);
        promptPollTimer = null;
        if (promptInst) { promptInst.destroy(); promptInst = null; }
        if (promptHost) { promptHost.remove(); promptHost = null; }
        if (promptTextarea) {
            promptTextarea.classList.remove('stdesk-ide-replaced');
            promptTextarea.removeAttribute('data-macros-autocomplete');
            promptTextarea = null;
        }
    }

    // ---- The large editor of a field (SillyTavern's ⛶) ----
    // What is typed is in the field at once, as in SillyTavern's own pop-up: no Apply, no question.
    let modalInitialText = '', modalWritten = '', modalWarned = false, modalAsked = false, modalUi = null, modalTimer = 0, modalJob = 0, modalFocus = null;
    function ensureModalHost() {
        if (modalHost) return;
        modalHost = document.createElement('div');
        modalHost.setAttribute(HOST_ATTR, 'ide-modal');
        modalHost.setAttribute('data-stdesk-no-wheel', '1');
        modalRoot = kit.shadow ? kit.shadow(modalHost) : modalHost.attachShadow({ mode: 'open' });
        const st = el('style'), link = href => Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
        st.textContent = MODAL_CSS;
        modalBackdrop = el('div', 'backdrop');
        modalBackdrop.hidden = true;
        const card = el('div', 'modal-card'), head = el('div', 'modal-head'), title = el('span', 'modal-title'), menu = el('div', 'modal-menu');
        const mk = (name, tip, run) => { const b = el('button', 'modal-ico'), i = el('i', `fa-solid ${name}`); b.type = 'button'; b.title = tip; b.setAttribute('aria-label', tip); b.setAttribute('data-guide', 'ui-plus-ide-btn'); i.setAttribute('aria-hidden', 'true'); b.append(i); b.addEventListener('click', run); return b; };
        const more = mk('fa-ellipsis', Tx('More'), () => {
            if (!menu.hidden) { menu.hidden = true; return; }
            menu.replaceChildren(...[...(modalInst?.tools() || []), modalInst && modalInst.getValue() !== modalInitialText && [Tx('Put the old text back'), () => { modalInst.setValue(modalInitialText); toField(modalInitialText); }]].filter(Boolean).map(([text, run, { small, on: ticked } = {}]) => {
                const b = el('button', 'modal-item'); b.type = 'button'; b.setAttribute('data-guide', 'ui-plus-ide-btn');
                b.append(el('span', '', text)); if (small) b.append(el('small', '', small)); if (ticked) { const i = el('i', 'fa-solid fa-check'); b.append(i); b.setAttribute('aria-pressed', 'true'); }
                b.addEventListener('click', () => { menu.hidden = true; run(); });
                return b;
            }));
            menu.hidden = false;
        });
        const macros = el('button', 'modal-macros', '{{ }} ' + Tx('Macros')); macros.type = 'button'; macros.title = Tx('How to use macros, with examples'); macros.setAttribute('data-guide', 'ui-plus-ide-macros'); macros.addEventListener('click', () => modalInst?.macros?.());
        head.append(title, macros, more, mk('fa-xmark', Tx('Close (Esc)'), () => closeModalIde(true)));
        menu.hidden = true;
        modalMount = el('div', 'modal-mount');
        card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true');
        card.append(head, modalMount, menu);
        card.addEventListener('mousedown', e => { if (!menu.hidden && !menu.contains(e.target) && !more.contains(e.target)) menu.hidden = true; }, true);
        modalBackdrop.append(card);
        modalBackdrop.addEventListener('mousedown', e => { if (e.target === modalBackdrop) closeModalIde(true); });
        for (const t of ['keydown', 'keyup', 'keypress']) modalHost.addEventListener(t, e => e.stopPropagation());
        modalRoot.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), st, modalBackdrop);
        modalUi = { title, menu, card, macros };
        document.body.append(modalHost);
    }
    // The field was drawn anew (a lorebook that was loaded again): the same one is found by its id and its text.
    function fieldNow() {
        const f = modalTargetTextarea;
        if (!f || f.isConnected) return f;
        const n = f.id && document.getElementById(f.id);
        if (n && n.tagName === f.tagName && fieldText(n) === modalWritten) { modalTargetTextarea = n; return n; }
        return null;
    }
    const fieldText = f => String((f.isContentEditable ? f.innerText : f.value) ?? '');
    function toField(text) {
        clearTimeout(modalTimer); modalTimer = 0;
        const f = fieldNow();
        if (!f) { if (modalOpen && !modalWarned) modalUi.title.textContent = Tx('{name} (this field is gone: copy your text)', { name: modalUi.title.textContent }); modalWarned = true; return; }
        modalWritten = text;
        if (fieldText(f) === text) return;
        if (f.isContentEditable) f.innerText = text; else f.value = text;
        f.dispatchEvent(new Event('input', { bubbles: true }));
    }

    async function openModalForTextarea(ta, label = Tx('Text'), regexMode = false) {
        if (!on || !ta || kit.dialogOpen?.() && !ta.closest('dialog')) return false;
        ensureModalHost();
        closeModalIde();
        // (over a dialog of SillyTavern only what is inside it can be seen and used)
        const home = ta.closest('dialog') || document.body;
        if (modalHost.parentNode !== home) home.append(modalHost);
        const job = ++modalJob;
        modalFocus = document.activeElement;
        modalTargetTextarea = ta;
        modalInitialText = modalWritten = fieldText(ta); modalWarned = modalAsked = false;
        modalOpen = true;
        modalUi.title.textContent = label; modalUi.card.setAttribute('aria-label', label); modalUi.macros.hidden = true; modalUi.macros.setAttribute('aria-expanded', 'false');
        modalBackdrop.hidden = false;
        const made = await createEditor({
            mountEl: modalMount, initialText: modalInitialText, title: label, regexMode, quiet: true, readOnly: !!(ta.readOnly || ta.disabled),
            onChange: text => { clearTimeout(modalTimer); modalTimer = setTimeout(() => toField(text), 250); }, onMacros: open => modalUi.macros.setAttribute('aria-expanded', String(open)),
        }).catch(() => null);
        if (job !== modalJob || !modalOpen) { made?.destroy(); return false; }
        if (!made) { closeModalIde(); return false; }
        modalInst = made; modalUi.macros.hidden = !made.macros;
        made.view.focus();
        return true;
    }

    function closeModalIde(asked = false) {
        if (modalInst && modalTimer) toField(modalInst.getValue());
        if (asked && modalWarned && !modalAsked) { modalAsked = true; return; } // (the title says it: the text can still be copied. The second time it closes)
        const field = modalOpen && modalTargetTextarea;
        modalOpen = false; modalJob++;
        clearTimeout(modalTimer); modalTimer = 0;
        // (some fields are only kept by SillyTavern when they are left)
        if (field && field.isConnected && !field.isContentEditable && fieldText(field) !== modalInitialText) { field.dispatchEvent(new Event('change', { bubbles: true })); field.dispatchEvent(new FocusEvent('blur')); }
        modalTargetTextarea = null;
        modalInitialText = '';
        if (modalInst) { modalInst.destroy(); modalInst = null; }
        if (modalUi) modalUi.menu.hidden = true;
        if (modalBackdrop) modalBackdrop.hidden = true;
        if (field && modalFocus?.isConnected && modalFocus !== document.body) modalFocus.focus?.({ preventScroll: true });
        modalFocus = null;
    }

    // SillyTavern's ⛶ opens it. (Not in the prompt form: its text is this editor already.)
    function onMaximize(e) {
        const b = e.target?.closest?.('.editor_maximize');
        if (!on || !b || e.button || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        const id = b.getAttribute('data-for'), field = id && document.getElementById(id);
        if (!field || id === 'completion_prompt_manager_popup_entry_form_prompt' || !(field.isContentEditable || /^(TEXTAREA|INPUT)$/.test(field.tagName))) return;
        e.preventDefault(); e.stopImmediatePropagation();
        openModalForTextarea(field, labelOf(field));
    }
    function labelOf(field) {
        const known = UNIVERSAL_SURFACES.find(s => { try { return field.matches(s.sel); } catch { return false; } });
        if (known) return known.label;
        const l = field.id && document.querySelector(`label[for="${CSS.escape(field.id)}"]`);
        return (l?.innerText || field.getAttribute('aria-label') || field.getAttribute('placeholder') || '').trim().split('\n')[0].slice(0, 60) || Tx('Text');
    }

    const hasMaximize = ta => !!(ta.id && document.querySelector(`.editor_maximize[data-for="${CSS.escape(ta.id)}"]`)) || ta.matches('textarea.maximized_textarea');
    function attachUniversalButtons() {
        if (!on) return;
        for (const ta of document.querySelectorAll(SURFACE_SELECTOR)) {
            if (ta.dataset.stdeskIdeBtnAttached === '1') continue;
            if (ta.id === 'completion_prompt_manager_popup_entry_form_prompt') continue;
            // (SillyTavern's own ⛶ at this field opens the same. A template is copied, our button would come along without its click.)
            if (hasMaximize(ta) || ta.closest('.template_element')) continue;
            const cfg = UNIVERSAL_SURFACES.find(s => { try { return ta.matches(s.sel); } catch { return false; } });
            if (!cfg) continue;

            ta.dataset.stdeskIdeBtnAttached = '1';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'stdesk-ide-launch';
            const icon = document.createElement('i');
            icon.className = 'fa-solid fa-maximize';
            icon.setAttribute('aria-hidden', 'true');
            btn.append(icon);
            btn.title = Tx('Open in the large editor');
            btn.setAttribute('aria-label', Tx('{name}: open in the large editor', { name: cfg.label }));
            btn.setAttribute(OWN_ATTR, '1');
            btn.setAttribute('data-guide', 'ui-plus-ide-open');
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                openModalForTextarea(ta, cfg.label, !!cfg.regexMode);
            });

            // Beside its label, or right before the field
            const lbl = ta.id ? document.querySelector(`label[for="${CSS.escape(ta.id)}"]`) : null;
            if (lbl && lbl.parentNode) lbl.after(btn);
            else if (ta.parentNode) ta.before(btn);
        }
    }

    function scheduleScan() {
        clearTimeout(scanTimer);
        scanTimer = setTimeout(() => {
            if (!on) return;
            attachUniversalButtons();
            const editArea = document.querySelector('#completion_prompt_manager_popup_edit');
            if (isElementVisible(editArea)) {
                mountPromptEditIde().catch(() => {});
            }
        }, 120);
    }

    let keyOff = null;
    function enable() {
        if (!LANG || !TR) return 'not possible: IDE helpers missing';
        if (on) return 'on';
        on = true;

        bodyObs = new MutationObserver(muts => {
            const hasChildAdd = muts.some(m => m.type === 'childList' && m.addedNodes.length > 0);
            const editChanged = muts.some(m => m.type === 'attributes' && (m.target?.id === 'completion_prompt_manager_popup_edit' || m.target?.closest?.('#completion_prompt_manager_popup')));
            if (hasChildAdd || editChanged) scheduleScan();
        });
        bodyObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

        kit.esc?.register('ide-modal', 82, () => {
            if (!on) return false;
            if (modalOpen) {
                if (modalInst?.root?.querySelector?.('.cm-tooltip-autocomplete')) return false;
                if (!modalUi.menu.hidden) { modalUi.menu.hidden = true; return true; }
                if (!modalInst?.back()) closeModalIde(true);
                return true;
            }
            if (promptHost && promptHost.classList.contains('stdesk-ide-fullscreen')) {
                promptHost.classList.remove('stdesk-ide-fullscreen');
                return true;
            }
            return false;
        });
        kit.esc?.register('ide-setting', 83, () => on && !!promptHost && isElementVisible(promptHost) && !!(promptInst?.closeSetting() || promptInst?.closeMacros()));
        keyOff = () => { kit.esc?.unregister('ide-modal'); kit.esc?.unregister('ide-setting'); };

        window.addEventListener('click', onMaximize, true);
        scheduleScan();
        return 'on';
    }

    function disable() {
        if (!on) return;
        on = false;
        clearTimeout(scanTimer);
        clearTimeout(promptSyncTimer);
        if (bodyObs) { bodyObs.disconnect(); bodyObs = null; }
        if (keyOff) { keyOff(); keyOff = null; }
        window.removeEventListener('click', onMaximize, true);
        closeModalIde();
        teardownPromptEditIde();
        if (modalHost) { modalHost.remove(); modalHost = null; modalRoot = null; modalBackdrop = null; modalMount = null; modalUi = null; }
        for (const b of document.querySelectorAll(`[${OWN_ATTR}]`)) b.remove();
        for (const ta of document.querySelectorAll('[data-stdesk-ide-btn-attached]')) {
            delete ta.dataset.stdeskIdeBtnAttached;
        }
    }

    kit.parts.ide = {
        enable,
        disable,
        isOn: () => on,
        createEditor,
        openModalForTextarea,
        closeModalIde,
        mountPromptEditIde,
        getState: () => ({
            on,
            cm6Loaded: Boolean(window.__stDesktopCM6),
            promptEditActive: Boolean(promptInst && promptHost && !promptHost.hidden),
            modalOpen,
            launchButtons: document.querySelectorAll('button.stdesk-ide-launch').length,
        }),
    };
})();
