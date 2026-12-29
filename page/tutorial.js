// page/tutorial.js — SillyTavern Desktop Interactive Tutorial (Batch 18).
// Zero startup DOM when already answered & done. Never fights with SillyTavern's own
// welcome dialog, read-only tabs, remote SillyTavern, kept-ready hidden pages, or Ask mode.
// Reuses the crisp amber spotlight & card language from Batch 16 (page/guide.js) with zero external libs.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.tutorial) return;

    const STEPS = window.__stDesktopTutorialSteps;
    const HOST_ATTR = 'data-stdesk-part';
    const PART_NAME = 'tutorial';

    const el = (tag, cls, txt) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (txt !== undefined) n.textContent = txt;
        return n;
    };

    // Small crisp inline SVG preview picture for "Try SillyTavern+" in the welcome question card (18.1).
    const PLUS_PREVIEW_SVG = `
        <svg viewBox="0 0 132 76" width="132" height="76" aria-hidden="true">
            <rect x="1" y="1" width="130" height="74" rx="7" fill="#171a22" stroke="#3c4354" stroke-width="1.5"/>
            <rect x="3" y="3" width="22" height="70" rx="4" fill="#222733"/>
            <circle cx="14" cy="13" r="3.2" fill="#e18a24"/>
            <rect x="9" y="22" width="10" height="3.2" rx="1.5" fill="#6b7489"/>
            <rect x="9" y="30" width="10" height="3.2" rx="1.5" fill="#6b7489"/>
            <rect x="9" y="38" width="10" height="3.2" rx="1.5" fill="#e18a24"/>
            <rect x="9" y="46" width="10" height="3.2" rx="1.5" fill="#6b7489"/>
            <rect x="28" y="3" width="101" height="12" rx="3.5" fill="#232936"/>
            <rect x="32" y="7" width="24" height="4" rx="2" fill="#e18a24"/>
            <rect x="60" y="7" width="18" height="4" rx="2" fill="#525c73"/>
            <rect x="82" y="7" width="18" height="4" rx="2" fill="#525c73"/>
            <rect x="104" y="7" width="20" height="4" rx="2" fill="#2dd4bf"/>
            <rect x="28" y="18" width="32" height="55" rx="4" fill="#202531" stroke="#394052" stroke-width="1"/>
            <rect x="33" y="24" width="22" height="4" rx="1.5" fill="#e18a24" opacity="0.85"/>
            <rect x="33" y="33" width="20" height="3" rx="1.5" fill="#6c758a"/>
            <rect x="33" y="40" width="16" height="3" rx="1.5" fill="#6c758a"/>
            <rect x="33" y="47" width="22" height="3" rx="1.5" fill="#6c758a"/>
            <rect x="64" y="18" width="65" height="42" rx="4" fill="#1b1f29"/>
            <rect x="69" y="24" width="44" height="8" rx="3" fill="#2b3142"/>
            <rect x="80" y="37" width="44" height="8" rx="3" fill="#3a2e22" stroke="#e18a24" stroke-width="0.8"/>
            <rect x="69" y="50" width="38" height="6" rx="2.5" fill="#2b3142"/>
            <rect x="64" y="63" width="65" height="10" rx="3.5" fill="#252b38" stroke="#3b4254" stroke-width="1"/>
        </svg>
    `;

    const SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0;
            top: 0;
            width: 100vw;
            height: 100vh;
            height: 100dvh;
            z-index: 5120;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 13.5px;
            line-height: 1.45;
            color: #eef1f7;
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        .backdrop {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            background: rgba(10, 12, 16, 0.56);
            backdrop-filter: blur(2px);
            pointer-events: auto;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 12px 16px;
        }

        /* One-time Welcome Question Card */
        .welcome-card {
            width: min(560px, 95vw);
            max-height: calc(100dvh - 32px);
            overflow-y: auto;
            border-radius: 12px;
            background: #1f232c;
            border: 2px solid #e18a24;
            box-shadow: 5px 5px 0 rgba(0, 0, 0, 0.55), 0 18px 48px rgba(0, 0, 0, 0.65);
            padding: 18px 20px;
            display: flex;
            flex-direction: column;
            gap: 14px;
        }
        .w-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
        }
        .w-title {
            margin: 0;
            font-size: 17px;
            font-weight: 700;
            color: #fff;
        }
        .w-sub {
            margin: 3px 0 0;
            font-size: 12.5px;
            color: rgba(232, 236, 244, 0.72);
        }
        .w-close {
            width: 26px;
            height: 26px;
            border-radius: 6px;
            border: 1px solid rgba(255, 255, 255, 0.14);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 15px;
            opacity: 0.78;
            flex: 0 0 auto;
        }
        .w-close:hover { opacity: 1; border-color: #e18a24; background: rgba(255, 255, 255, 0.08); }

        .choices {
            display: grid;
            grid-template-columns: 1fr;
            gap: 8px;
        }
        .choice {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 11px 13px;
            border-radius: 9px;
            border: 1px solid rgba(255, 255, 255, 0.14);
            background: rgba(255, 255, 255, 0.04);
            text-align: left;
            transition: border-color 110ms ease, background 110ms ease;
        }
        .choice:hover, .choice:focus-visible {
            border-color: #e18a24;
            background: rgba(225, 138, 36, 0.14);
            outline: none;
        }
        .choice-l { display: flex; flex-direction: column; gap: 2px; }
        .choice-name { font-weight: 700; font-size: 14px; color: #fff; }
        .choice-desc { font-size: 12px; color: rgba(232, 236, 244, 0.72); }
        .choice-tag {
            flex: 0 0 auto;
            font-size: 11px;
            font-weight: 700;
            padding: 2px 8px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.08);
            color: #fcd34d;
            white-space: nowrap;
        }

        /* Try SillyTavern+ preview strip inside welcome card */
        .plus-box {
            display: flex;
            align-items: center;
            gap: 14px;
            padding: 11px 13px;
            border-radius: 9px;
            border: 1px solid rgba(225, 138, 36, 0.35);
            background: rgba(225, 138, 36, 0.07);
        }
        .plus-pic { flex: 0 0 auto; line-height: 0; }
        .plus-info { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
        .plus-lbl {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-weight: 700;
            font-size: 13.5px;
            color: #fff;
            cursor: pointer;
        }
        .plus-lbl input { width: 16px; height: 16px; accent-color: #e18a24; cursor: pointer; }
        .plus-desc { font-size: 12px; color: rgba(232, 236, 244, 0.78); }

        /* Spotlight Frame + Tour Card */
        .spot-frame {
            position: fixed;
            z-index: 2;
            pointer-events: none;
            border: 2.5px solid #e18a24;
            border-radius: 8px;
            background: rgba(225, 138, 36, 0.08);
            box-shadow: 0 0 0 9999px rgba(10, 12, 16, 0.52), 0 0 18px rgba(225, 138, 36, 0.5);
            transition: left 140ms ease, top 140ms ease, width 140ms ease, height 140ms ease;
        }
        .tour-card {
            position: fixed;
            z-index: 3;
            pointer-events: auto;
            width: min(390px, calc(100vw - 24px));
            padding: 15px 16px 13px;
            border-radius: 11px;
            background: #1f232c;
            border: 2px solid #e18a24;
            box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.55), 0 14px 36px rgba(0, 0, 0, 0.62);
            display: flex;
            flex-direction: column;
            gap: 9px;
        }
        .tour-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .tour-step {
            font-size: 11.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #f0a04b;
        }
        .tour-done {
            font-size: 11px;
            font-weight: 700;
            padding: 2px 8px;
            border-radius: 999px;
            background: rgba(34, 197, 94, 0.2);
            border: 1px solid rgba(34, 197, 94, 0.55);
            color: #86efac;
        }
        :host(.light) .tour-done {
            background: rgba(22, 163, 74, 0.14);
            border-color: rgba(22, 163, 74, 0.55);
            color: #15803d;
        }
        .tour-title {
            margin: 0;
            font-size: 16px;
            font-weight: 700;
            color: #fff;
        }
        .tour-body {
            margin: 0;
            font-size: 13.5px;
            color: #e6e9ef;
        }
        .tour-note {
            margin: 0;
            padding: 6px 9px;
            border-radius: 6px;
            background: rgba(255, 255, 255, 0.05);
            border-left: 3px solid #f0a04b;
            font-size: 12px;
            color: rgba(232, 236, 244, 0.82);
        }
        .tour-foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-top: 3px;
        }
        .tour-acts { display: flex; align-items: center; gap: 6px; }
        .btn {
            height: 30px;
            padding: 0 11px;
            border-radius: 6px;
            border: 1px solid rgba(255, 255, 255, 0.18);
            background: rgba(255, 255, 255, 0.06);
            font-size: 12.5px;
            font-weight: 600;
            white-space: nowrap;
        }
        .btn:hover:not(:disabled) { border-color: #e18a24; background: rgba(255, 255, 255, 0.12); }
        .btn:disabled { opacity: 0.35; cursor: default; }
        .btn.primary {
            border-color: #e18a24;
            background: #e18a24;
            color: #15171d;
            font-weight: 700;
        }
        .btn.primary:hover { background: #f0a04b; border-color: #f0a04b; }
        .btn.link {
            border: 0;
            background: none;
            color: rgba(232, 236, 244, 0.72);
            padding: 0 6px;
        }
        .btn.link:hover { color: #fff; text-decoration: underline; }

        /* Top-Bar Pointer Hint (Ask button hint or Ask step) */
        .ask-hint {
            position: fixed;
            top: 10px;
            right: 84px;
            z-index: 4;
            pointer-events: auto;
            max-width: min(360px, calc(100vw - 24px));
            padding: 10px 13px;
            border-radius: 10px;
            background: #1f232c;
            border: 2px solid #e18a24;
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.6);
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .ask-arrow {
            position: absolute;
            top: -8px;
            right: 22px;
            width: 14px;
            height: 14px;
            background: #1f232c;
            border-left: 2px solid #e18a24;
            border-top: 2px solid #e18a24;
            transform: rotate(45deg);
        }
        .ask-hint-txt { font-size: 12.5px; color: #eef1f7; }

        .news { position: fixed; left: calc(100vw - 20px); top: calc(100dvh - 92px); translate: -100% -100%; z-index: 3; pointer-events: auto; width: min(400px, calc(100vw - 32px)); padding: 16px 18px; border-radius: 12px; background: #1f232c; border: 2px solid #e18a24; box-shadow: 0 14px 36px rgba(0, 0, 0, 0.5); }
        .news-list { display: grid; grid-template-columns: auto 1fr; gap: 7px 14px; margin: 12px 0; font-size: 13.5px; }
        .news-list dt { color: rgba(232, 236, 244, 0.72); }
        .news-list dd { margin: 0; font-weight: 600; }
        .news .tour-acts { justify-content: flex-end; margin-top: 12px; }

        /* Light-theme adaptation (Batch 18C) */
        :host(.light) { color: #1a1e26; }
        :host(.light) .welcome-card,
        :host(.light) .tour-card,
        :host(.light) .news,
        :host(.light) .ask-hint {
            background: #f8f6f2;
            color: #1a1e26;
            border-color: #c97312;
            box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.16), 0 14px 36px rgba(0, 0, 0, 0.22);
        }
        :host(.light) .ask-arrow { background: #f8f6f2; border-color: #c97312; }
        :host(.light) .w-title,
        :host(.light) .tour-title,
        :host(.light) .choice-name,
        :host(.light) .plus-lbl { color: #11151c; }
        :host(.light) .w-sub,
        :host(.light) .choice-desc,
        :host(.light) .plus-desc,
        :host(.light) .tour-note,
        :host(.light) .btn.link { color: #464e5e; }
        :host(.light) .tour-body,
        :host(.light) .ask-hint-txt { color: #1e2430; }
        :host(.light) .choice,
        :host(.light) .btn,
        :host(.light) .w-close { border-color: rgba(20, 24, 34, 0.2); background: rgba(20, 24, 34, 0.04); }
        :host(.light) .choice-tag { background: rgba(201, 115, 18, 0.16); color: #7d4203; }
        :host(.light) .tour-step { color: #985005; }
        :host(.light) .news-list dt { color: #464e5e; }
    `;

    // ---- State ----
    let on = false;
    let readOnly = false;
    let remote = false;
    let state = { answered: false, track: null, step: 0, done: false };
    let plusOn = false;

    let mode = 'idle'; // 'idle' | 'question' | 'tour' | 'ask-hint' | 'news'
    let host = null;
    let root = null;
    let ui = null;

    let autoTimer = null;
    let watchTimer = null;
    let hintTimer = null;
    let newsDone = null;
    let keyOff = null;
    let reposOff = null;

    const bridge = () => window.__stDesktopTutorial;

    function getCtx() {
        try { return window.SillyTavern?.getContext?.() || null; } catch { return null; }
    }

    function isVisibleEl(node) {
        if (!node || !node.isConnected) return false;
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    }

    function isStWelcomeOrBusy() {
        if (isVisibleEl(document.querySelector('.splash-screen'))) return true;
        if (isVisibleEl(document.querySelector('#loading_overlay'))) return true;
        // SillyTavern's own welcome / onboarding dialogs
        if (document.querySelector('dialog[open], .popup[open]')) return true;
        if (isVisibleEl(document.querySelector('#onboarding_popup'))) return true;
        if (isVisibleEl(document.querySelector('#shadow_popup'))) return true;
        if (isVisibleEl(document.querySelector('#dialogue_popup'))) return true;
        if (document.documentElement.classList.contains('stdesk-guide-ask')) return true;
        return false;
    }

    function getLiveEnv() {
        const ctx = getCtx();
        const online = ctx?.onlineStatus && ctx.onlineStatus !== 'no_connection';
        const hasChar = ctx?.characterId !== undefined && ctx?.characterId !== null && ctx?.characterId !== '' && Number(ctx.characterId) >= 0;
        const personaVal = (document.querySelector('#persona_description')?.value || '').trim();
        return {
            connected: Boolean(online),
            hasCharacter: Boolean(hasChar),
            hasPersona: personaVal.length > 0,
            plusOn: Boolean(plusOn || document.body.classList.contains('stdesk-plus-layout')),
        };
    }

    // Resolves a map entry ID (from guide/map.json) across document and open shadow roots (ST+ strip/bar/etc.)
    function findTargetForStep(step) {
        if (!step) return null;
        const map = window.__stDesktopGuideMap;
        const byId = new Map((map?.page || []).map(e => [e.id, e]));

        const isVis = node => {
            if (!node || !node.isConnected) return false;
            const r = node.getBoundingClientRect();
            return r.width >= 4 && r.height >= 4 && getComputedStyle(node).visibility !== 'hidden' && getComputedStyle(node).display !== 'none';
        };

        const searchRoots = () => {
            const out = [document];
            for (const n of document.querySelectorAll('[data-stdesk-part]')) {
                if (n.shadowRoot && n.getAttribute(HOST_ATTR) !== PART_NAME) out.push(n.shadowRoot);
            }
            return out;
        };
        const roots = searchRoots();

        for (const id of (step.mapIds || [])) {
            // 1. Own ST+ controls tagged with data-guide="<id>"
            for (const r of roots) {
                const hit = r.querySelector(`[data-guide="${CSS.escape(id)}"]`);
                if (isVis(hit)) return hit;
            }
            // 2. Map selectors in guide/map.json
            const entry = byId.get(id);
            if (entry && Array.isArray(entry.sel)) {
                for (const sel of entry.sel) {
                    try {
                        const hit = document.querySelector(sel);
                        if (isVis(hit)) return hit;
                    } catch { /* ignore */ }
                }
            }
        }
        if (step.fallbackSel) {
            try {
                const fb = document.querySelector(step.fallbackSel);
                if (isVis(fb)) return fb;
            } catch { /* ignore */ }
        }
        return null;
    }

    function openDrawerIfNeeded(drawerSel) {
        if (!drawerSel) return;
        if (kit.parts.layout?.openDrawer?.(drawerSel)) return;
        const panel = document.querySelector(drawerSel);
        if (!panel || panel.classList.contains('openDrawer')) return;
        const toggle = panel.closest('.drawer')?.querySelector('.drawer-toggle');
        if (toggle) {
            try { toggle.click(); } catch { /* ignore */ }
        }
    }

    function detectLightTheme() {
        return Boolean(kit.isLightTheme?.());
    }

    // ---- Lazy Shadow DOM Host ----
    function ensureHost() {
        if (host) { host.classList.toggle('light', detectLightTheme()); return; }
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART_NAME);
        host.setAttribute('data-stdesk-no-wheel', '1');
        host.classList.toggle('light', detectLightTheme());
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });

        const st = el('style');
        st.textContent = SHADOW_CSS;

        const backdrop = el('div', 'backdrop');
        backdrop.hidden = true;
        const welcomeCard = el('div', 'welcome-card');
        welcomeCard.setAttribute('role', 'dialog');
        welcomeCard.setAttribute('aria-label', Tx('SillyTavern Desktop tutorial'));
        backdrop.append(welcomeCard);

        const spotFrame = el('div', 'spot-frame');
        spotFrame.hidden = true;

        const tourCard = el('div', 'tour-card');
        tourCard.setAttribute('role', 'dialog');
        tourCard.setAttribute('aria-label', Tx('Tutorial step'));
        tourCard.hidden = true;

        const askHint = el('div', 'ask-hint');
        askHint.hidden = true;

        root.append(st, backdrop, spotFrame, tourCard, askHint);
        document.body.append(host);
        ui = { backdrop, welcomeCard, spotFrame, tourCard, askHint };
    }

    function teardownHost() {
        if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
        if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
        if (keyOff) { keyOff(); keyOff = null; }
        if (reposOff) { reposOff(); reposOff = null; }
        if (host) { host.remove(); host = null; root = null; ui = null; }
        mode = 'idle';
    }

    async function persistState(patch) {
        state = STEPS.cleanTutorialState({ ...state, ...patch });
        try { await bridge()?.save?.(state); } catch { /* ignore */ }
    }

    // ---- 18.1 One-time Welcome Question ----
    function renderWelcomeQuestion() {
        ensureHost();
        mode = 'question';
        ui.spotFrame.hidden = true;
        ui.tourCard.hidden = true;
        ui.askHint.hidden = true;
        ui.backdrop.hidden = false;

        const card = ui.welcomeCard;
        card.replaceChildren();

        const head = el('div', 'w-head');
        const headText = el('div');
        headText.append(
            el('h2', 'w-title', Tx('New to SillyTavern?')),
            el('p', 'w-sub', Tx('Asked only once. The tour is always in the menu and in Settings.'))
        );
        const closeBtn = el('button', 'w-close', '×');
        closeBtn.type = 'button';
        closeBtn.title = Tx('Skip for now');
        closeBtn.setAttribute('data-guide', 'ui-plus-tutorial');
        closeBtn.addEventListener('click', () => chooseTrack('experienced'));
        head.append(headText, closeBtn);

        const choices = el('div', 'choices');
        const mkChoice = (name, desc, tag, track) => {
            const b = el('button', 'choice');
            b.type = 'button';
            b.dataset.track = track;
            b.setAttribute('data-guide', 'ui-plus-tutorial');
            const l = el('div', 'choice-l');
            l.append(el('span', 'choice-name', name), el('span', 'choice-desc', desc));
            b.append(l, el('span', 'choice-tag', tag));
            b.addEventListener('click', () => chooseTrack(track));
            return b;
        };
        choices.append(
            mkChoice(Tx('Yes, show me around'), Tx('Connect an AI, choose a character, write, find things.'), Tx('4 steps · 1 min'), 'new'),
            mkChoice(Tx('No, I know my way'), Tx('Straight to it.'), Tx('No tour'), 'experienced')
        );

        // "Try SillyTavern+" with small preview picture
        const plusBox = el('div', 'plus-box');
        const pic = el('div', 'plus-pic');
        pic.innerHTML = PLUS_PREVIEW_SVG;
        const info = el('div', 'plus-info');
        const lbl = el('label', 'plus-lbl');
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = Boolean(plusOn);
        chk.setAttribute('data-guide', 'ui-plus-tutorial');
        chk.addEventListener('change', async () => {
            plusOn = chk.checked;
            try { await bridge()?.setPlus?.({ plus: plusOn }); } catch { /* ignore */ }
        });
        lbl.append(chk, document.createTextNode(Tx('Try SillyTavern+')));
        const desc = el('div', 'plus-desc', Tx('Everything beside the chat, the usual settings first, one search, better presets and prompts. Switch it off anytime.'));
        info.append(lbl, desc);
        plusBox.append(pic, info);

        card.append(head, choices, plusBox);
        attachKeys();
    }

    async function chooseTrack(track) {
        if (track === 'experienced') {
            await persistState({ answered: true, track: 'experienced', step: 0, done: true });
            showAskHint();
            return;
        }
        await persistState({ answered: true, track, step: 0, done: false });
        startTour(track, 0);
    }

    function showAskHint() {
        ensureHost();
        mode = 'ask-hint';
        ui.backdrop.hidden = true;
        ui.spotFrame.hidden = true;
        ui.tourCard.hidden = true;
        ui.askHint.hidden = false;
        ui.askHint.replaceChildren();
        ui.askHint.append(
            el('div', 'ask-arrow'),
            el('div', 'ask-hint-txt', Tx('Tip: Click the ? button in the top bar (or press Shift+F1) anytime to explain any control without pressing it.'))
        );
        const okBtn = el('button', 'btn', Tx('Got it'));
        okBtn.type = 'button';
        okBtn.setAttribute('data-guide', 'ui-plus-tutorial');
        okBtn.addEventListener('click', () => teardownHost());
        ui.askHint.append(okBtn);

        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => { if (mode === 'ask-hint') teardownHost(); }, 7500);
    }

    // Once after the update, for who knew the old places: a card in the corner, nothing is blocked.
    function showNews() {
        ensureHost();
        mode = 'news';
        for (const k of ['backdrop', 'spotFrame', 'tourCard', 'askHint']) ui[k].hidden = true;
        const card = el('div', 'news'), list = el('dl', 'news-list'), acts = el('div', 'tour-acts'), done = () => { bridge()?.newsSeen?.(); teardownHost(); };
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-label', Tx('Things moved'));
        for (const [what, where] of STEPS.MOVED) list.append(el('dt', '', what), el('dd', '', where));
        const button = (text, cls, run) => { const b = el('button', cls, text); b.type = 'button'; b.setAttribute('data-guide', 'ui-plus-tutorial'); b.addEventListener('click', run); acts.append(b); };
        button(Tx('Search'), 'btn', () => { done(); kit.parts.plus?.openFind?.(); });
        button(Tx('Got it'), 'btn primary', done);
        card.append(el('h2', 'tour-title', Tx('Things moved')), list, el('p', 'tour-body', Tx('Anything else: Ctrl+F finds it.')), acts);
        root.append(card);
        newsDone = done;
        attachKeys();
    }

    // ---- 18.2 / 18.3 Interactive Spotlight Tour ----
    function positionTourCard(targetRect, placement) {
        if (!ui) return;
        const card = ui.tourCard;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const cw = Math.min(390, vw - 24);
        const ch = card.offsetHeight || 220;

        if (placement === 'center' || !targetRect) {
            card.style.left = `${Math.max(12, Math.round((vw - cw) / 2))}px`;
            card.style.top = `${Math.max(24, Math.round((vh - ch) / 2))}px`;
            return;
        }
        if (placement === 'top-bar') {
            card.style.left = `${Math.max(12, vw - cw - 28)}px`;
            card.style.top = '18px';
            return;
        }
        // Try below target, then right, then left, then above, clamped to viewport
        let left = targetRect.left;
        let top = targetRect.bottom + 14;
        if (top + ch > vh - 12) {
            if (targetRect.right + 14 + cw <= vw - 12) {
                left = targetRect.right + 14;
                top = Math.max(14, Math.min(vh - ch - 12, targetRect.top));
            } else if (targetRect.left - 14 - cw >= 12) {
                left = targetRect.left - 14 - cw;
                top = Math.max(14, Math.min(vh - ch - 12, targetRect.top));
            } else {
                top = Math.max(14, targetRect.top - ch - 14);
            }
        }
        left = Math.max(12, Math.min(vw - cw - 12, Math.round(left)));
        top = Math.max(12, Math.min(vh - ch - 12, Math.round(top)));
        card.style.left = `${left}px`;
        card.style.top = `${top}px`;
    }

    function updateStepSpotlight() {
        if (mode !== 'tour' || !ui) return;
        const steps = STEPS.getTrackSteps(state.track);
        const step = steps[state.step];
        if (!step) return;

        if (step.placement === 'center' || step.placement === 'top-bar') {
            ui.spotFrame.hidden = true;
            positionTourCard(null, step.placement);
            return;
        }
        const target = findTargetForStep(step);
        if (target) {
            let r = target.getBoundingClientRect();
            const vw = window.innerWidth || 1024;
            const vh = window.innerHeight || 768;
            if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) {
                try { target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* ignore */ }
                r = target.getBoundingClientRect();
            }
            if (r.bottom < 4 || r.top > vh - 4 || r.right < 4 || r.left > vw - 4) {
                ui.spotFrame.hidden = true;
                positionTourCard(null, 'center');
                return;
            }
            const pad = 5;
            ui.spotFrame.hidden = false;
            ui.spotFrame.style.left = `${Math.max(2, Math.round(r.left - pad))}px`;
            ui.spotFrame.style.top = `${Math.max(2, Math.round(r.top - pad))}px`;
            ui.spotFrame.style.width = `${Math.max(16, Math.round(r.width + pad * 2))}px`;
            ui.spotFrame.style.height = `${Math.max(16, Math.round(r.height + pad * 2))}px`;
            positionTourCard(r, 'auto');
        } else {
            ui.spotFrame.hidden = true;
            positionTourCard(null, 'center');
        }
    }

    function renderTourStep() {
        ensureHost();
        const steps = STEPS.getTrackSteps(state.track);
        if (!steps.length) { teardownHost(); return; }
        if (state.step >= steps.length) {
            finishTour();
            return;
        }
        const step = steps[state.step];
        mode = 'tour';
        ui.backdrop.hidden = true;
        ui.askHint.hidden = true;
        ui.tourCard.hidden = false;

        if (step.drawer) openDrawerIfNeeded(step.drawer);

        const env = getLiveEnv();
        const isDone = STEPS.evaluateStepDone(step, env);

        const card = ui.tourCard;
        card.replaceChildren();

        const top = el('div', 'tour-top');
        top.append(el('span', 'tour-step', Tx('Step {step} of {steps}', { step: state.step + 1, steps: steps.length })));
        const topRight = el('div', 'tour-acts');
        if (isDone) topRight.append(el('span', 'tour-done', `${step.doneLabel || Tx('Done')} ✓`));
        const pauseBtn = el('button', 'w-close', '×');
        pauseBtn.type = 'button';
        pauseBtn.title = Tx('Pause tutorial (resumes here next time)');
        pauseBtn.setAttribute('data-guide', 'ui-plus-tutorial');
        pauseBtn.addEventListener('click', () => pauseTour());
        topRight.append(pauseBtn);
        top.append(topRight);

        card.append(top, el('h3', 'tour-title', step.title), el('p', 'tour-body', (!env.plusOn && step.bodyOff) || step.body));

        if (step.offlineNote && !env.connected) {
            card.append(el('p', 'tour-note', step.offlineNote));
        }

        const foot = el('div', 'tour-foot');
        const skipBtn = el('button', 'btn link', Tx('Skip tour'));
        skipBtn.type = 'button';
        skipBtn.setAttribute('data-guide', 'ui-plus-tutorial');
        skipBtn.addEventListener('click', () => finishTour());

        const acts = el('div', 'tour-acts');
        if (state.step > 0) {
            const backBtn = el('button', 'btn', Tx('Back'));
            backBtn.type = 'button';
            backBtn.setAttribute('data-guide', 'ui-plus-tutorial');
            backBtn.addEventListener('click', () => goStep(state.step - 1));
            acts.append(backBtn);
        }
        if (step.isAskStep) {
            const tryAsk = el('button', 'btn', Tx('Try Ask mode'));
            tryAsk.type = 'button';
            tryAsk.setAttribute('data-guide', 'ui-plus-tutorial');
            tryAsk.addEventListener('click', async () => {
                await finishTour();
                try { await bridge()?.startAsk?.(); } catch { /* ignore */ }
            });
            acts.append(tryAsk);
        }
        const isLast = state.step >= steps.length - 1;
        const nextBtn = el('button', 'btn primary', isLast ? Tx('Finish') : Tx('Next'));
        nextBtn.type = 'button';
        nextBtn.setAttribute('data-guide', 'ui-plus-tutorial');
        nextBtn.addEventListener('click', () => (isLast ? finishTour() : goStep(state.step + 1)));
        acts.append(nextBtn);

        foot.append(skipBtn, acts);
        card.append(foot);

        // Position immediately & re-position once drawer animation settles
        updateStepSpotlight();
        setTimeout(updateStepSpotlight, 180);

        if (!reposOff) {
            let repRaf = 0;
            const onRep = () => {
                if (repRaf) return;
                repRaf = requestAnimationFrame(() => { repRaf = 0; updateStepSpotlight(); });
            };
            window.addEventListener('resize', onRep, { passive: true });
            window.addEventListener('scroll', onRep, true);
            reposOff = () => {
                if (repRaf) { cancelAnimationFrame(repRaf); repRaf = 0; }
                window.removeEventListener('resize', onRep);
                window.removeEventListener('scroll', onRep, true);
            };
        }
        clearInterval(watchTimer);
        watchTimer = setInterval(() => {
            if (mode !== 'tour') return;
            updateStepSpotlight();
        }, 600);
        attachKeys();
    }

    async function goStep(idx) {
        const steps = STEPS.getTrackSteps(state.track);
        const clamped = Math.max(0, Math.min(steps.length - 1, idx));
        await persistState({ step: clamped, done: false });
        renderTourStep();
    }

    function startTour(track, stepIdx = 0) {
        state = STEPS.cleanTutorialState({ answered: true, track, step: stepIdx, done: false });
        renderTourStep();
    }

    async function pauseTour() {
        // Keeps done: false and current step so it resumes right where it stopped!
        await persistState({ done: false });
        teardownHost();
    }

    async function finishTour() {
        await persistState({ answered: true, done: true });
        teardownHost();
    }

    function attachKeys() {
        if (keyOff) return;
        kit.esc?.register('tutorial', 100, () => {
            if (mode === 'idle') return false;
            if (mode === 'question') chooseTrack('experienced');
            else if (mode === 'tour') pauseTour();
            else if (mode === 'news') newsDone?.();
            else teardownHost();
            return true;
        });
        keyOff = () => kit.esc?.unregister('tutorial');
    }

    // ---- Auto-prompt Scheduler (Waits for ST's own welcome dialog to finish!) ----
    async function tryAutoPrompt() {
        if (!on || mode !== 'idle') return;
        if (readOnly || remote) return;
        const res = await bridge()?.load?.().catch(() => null);
        if (!on || !res) return;
        state = STEPS.cleanTutorialState(res.state);
        plusOn = Boolean(res.plusOn);
        if (!res.eligible) return;

        const decision = STEPS.shouldAutoPrompt({
            state,
            readOnly: readOnly || !!res.readOnly,
            remote: remote || !!res.remote,
            visible: document.visibilityState === 'visible',
            stWelcomeOpen: !window.SillyTavern?.getContext || isStWelcomeOrBusy(),
            busyModal: false,
        });
        if (!decision) {
            // If unanswered/unfinished only because ST's welcome dialog or splash is still up, re-check cleanly!
            const rawNeeded = STEPS.shouldAutoPrompt({ state, readOnly: readOnly || !!res.readOnly, remote: remote || !!res.remote, visible: true, stWelcomeOpen: false, busyModal: false });
            if (rawNeeded) {
                clearTimeout(autoTimer);
                autoTimer = setTimeout(tryAutoPrompt, 900);
            } else if (res.news) {
                if (document.visibilityState === 'visible' && window.SillyTavern?.getContext && !isStWelcomeOrBusy()) showNews(); else { clearTimeout(autoTimer); autoTimer = setTimeout(tryAutoPrompt, 900); }
            }
            return;
        }
        if (decision === 'question') renderWelcomeQuestion();
        else if (decision === 'resume') startTour(state.track, state.step);
    }

    // Manual launch from window menu "Show the tutorial" or launcher Settings
    async function openManual({ restart = false } = {}) {
        if (!on || !STEPS) return false;
        const res = await bridge()?.load?.().catch(() => null);
        if (res) {
            state = STEPS.cleanTutorialState(res.state);
            plusOn = Boolean(res.plusOn);
        }
        // If mid-tour and not forcing restart, resume right where it stopped; otherwise show the welcome question!
        if (!restart && state.answered && !state.done && state.track === 'new') {
            startTour(state.track, state.step);
        } else {
            renderWelcomeQuestion();
        }
        return true;
    }

    function enable(cfg) {
        if (!STEPS) return 'not possible: tutorial steps missing';
        readOnly = !!cfg?.readOnly;
        remote = !!cfg?.remote;
        if (on) return 'on';
        on = true;
        clearTimeout(autoTimer);
        autoTimer = setTimeout(tryAutoPrompt, 1000);
        return 'on';
    }

    function configure(cfg) {
        readOnly = !!cfg?.readOnly;
        remote = !!cfg?.remote;
        return on ? 'on' : 'off';
    }

    function disable() {
        on = false;
        clearTimeout(autoTimer);
        teardownHost();
    }

    kit.parts[PART_NAME] = {
        enable,
        configure,
        disable,
        isOn: () => on,
        open: openManual,
        close: () => teardownHost(),
        chooseTrack,
        goStep,
        pauseTour,
        finishTour,
        getState: () => ({
            on,
            open: mode !== 'idle',
            mode,
            domMounted: Boolean(host),
            state: { ...state },
            plusOn,
            readOnly,
            remote,
        }),
    };
})();
