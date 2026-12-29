// page/greetings.js — Clean up greetings (Batch 45).
// Bundled into SillyTavern pages via page/plus.js (kit.greetings()).
// Adds "Clean up" (and 1-click "My style" once remembered) beside First message
// and in each alternate greeting popup item. Uses popover="manual" so the dialog
// always sits above SillyTavern's native <dialog> Alternate Greetings popup.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.greetings) return;
    const G = window.__stDesktopGreetings;
    if (!G) return;

    const PART = 'greetings';
    const PART_ATTR = 'data-stdesk-part';
    const STYLE_TAG = 'data-stdesk-greetings-css';
    const GUIDE_OPEN = 'ui-plus-greetings-open';
    const GUIDE_MYSTYLE = 'ui-plus-greetings-mystyle';
    const GUIDE_DIALOG = 'ui-plus-greetings-dialog';

    const INLINE_CSS = `
.stdesk-greet-wrap { display: inline-flex; align-items: center; gap: 4px; margin-left: 6px; vertical-align: middle; flex-shrink: 0; }
.stdesk-greet-btn { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px; font-size: 12px; line-height: 1; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 24%, transparent); background: color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 82%, transparent); color: var(--SmartThemeBodyColor, #e8ebf0); cursor: pointer; white-space: nowrap; }
.stdesk-greet-btn:hover, .stdesk-greet-btn:focus-visible { border-color: var(--SmartThemeQuoteColor, #e18a24); background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 16%, var(--SmartThemeBlurTintColor, #1f232c)); outline: none; }
.stdesk-greet-btn.mystyle { border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 55%, transparent); }
.stdesk-greet-btn i { font-size: 11px; color: var(--SmartThemeQuoteColor, #e18a24); }
`;

    const DIALOG_CSS = `
:host { all: initial; position: fixed; inset: auto; left: 0; top: 0; width: 100vw; height: 100dvh; margin: 0; padding: 0; border: 0; background: none; overflow: visible; z-index: 2147482500; pointer-events: none; color: var(--SmartThemeBodyColor, #e8ebf0); font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 13.5px; line-height: 1.45; }
:host { --fg: var(--SmartThemeBodyColor, #e8ebf0); --bg: color-mix(in srgb, var(--SmartThemeBlurTintColor, #1b1f27) 98%, #000); --soft: color-mix(in srgb, var(--fg) 8%, transparent); --line: color-mix(in srgb, var(--fg) 18%, transparent); --hi: var(--SmartThemeQuoteColor, #e18a24); --hi-fg: #14120e; --del-bg: rgba(235, 87, 87, 0.24); --del-fg: #ffc6c6; --add-bg: rgba(46, 204, 113, 0.22); --add-fg: #c8f7dc; }
:host(.light) { --bg: color-mix(in srgb, var(--SmartThemeBlurTintColor, #f4f5f8) 98%, #fff); --del-bg: rgba(214, 48, 49, 0.16); --del-fg: #8b1414; --add-bg: rgba(0, 148, 50, 0.15); --add-fg: #0b5d2a; }
[hidden] { display: none !important; }
* { box-sizing: border-box; }
button, input, select { font: inherit; color: inherit; }
button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
button:disabled { opacity: 0.42; cursor: default; }

.backdrop { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.52); display: flex; align-items: center; justify-content: center; padding: 20px; pointer-events: auto; }
.card { width: min(980px, 100%); max-height: min(820px, 100%); display: flex; flex-direction: column; border-radius: 14px; background: var(--bg); border: 1px solid var(--line); box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55); overflow: hidden; }
.head { display: flex; align-items: center; gap: 10px; padding: 12px 14px 10px 18px; border-bottom: 1px solid var(--line); flex-shrink: 0; }
.head h2 { margin: 0; font-size: 16px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
.head h2 i { color: var(--hi); }
.head .sub { font-size: 12.5px; opacity: 0.78; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.head .x { margin-left: auto; width: 30px; height: 30px; border-radius: 8px; font-size: 20px; line-height: 1; opacity: 0.8; display: grid; place-items: center; }
.head .x:hover, .head .x:focus-visible { opacity: 1; background: var(--soft); outline: none; }

.controls { display: flex; flex-direction: column; gap: 9px; padding: 12px 18px; border-bottom: 1px solid var(--line); flex-shrink: 0; }
.pills { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.pill { height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--soft); font-size: 12.5px; display: inline-flex; align-items: center; gap: 6px; transition: background 80ms ease, border-color 80ms ease; }
.pill:hover, .pill:focus-visible { border-color: color-mix(in srgb, var(--hi) 70%, var(--line)); outline: none; }
.pill[aria-pressed="true"] { background: color-mix(in srgb, var(--hi) 24%, transparent); border-color: var(--hi); font-weight: 600; }
.pill .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--line); }
.pill[aria-pressed="true"] .dot { background: var(--hi); }

.row2 { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
.extra { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; }
.extra span { opacity: 0.85; white-space: nowrap; }
.extra input { width: 120px; height: 28px; padding: 0 9px; border-radius: 7px; border: 1px solid var(--line); background: var(--soft); outline: none; font-family: Consolas, ui-monospace, monospace; font-size: 12.5px; }
.extra input:focus { border-color: var(--hi); }

.seg { display: inline-flex; padding: 2px; border-radius: 9px; background: var(--soft); border: 1px solid var(--line); margin-left: auto; }
.seg button { height: 26px; padding: 0 11px; border-radius: 7px; font-size: 12.5px; opacity: 0.82; white-space: nowrap; }
.seg button:hover { opacity: 1; }
.seg button[aria-pressed="true"] { background: color-mix(in srgb, var(--fg) 16%, transparent); opacity: 1; font-weight: 600; }

.picker { display: flex; align-items: center; gap: 6px; padding: 7px 18px; border-bottom: 1px solid var(--line); overflow-x: auto; flex-shrink: 0; background: color-mix(in srgb, var(--fg) 3%, transparent); }
.pick { height: 26px; padding: 0 9px; border-radius: 7px; font-size: 12px; border: 1px solid transparent; background: var(--soft); white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; opacity: 0.8; }
.pick:hover { opacity: 1; }
.pick.changed::after { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--hi); }
.pick[aria-pressed="true"] { border-color: var(--hi); background: color-mix(in srgb, var(--hi) 18%, transparent); opacity: 1; font-weight: 600; }

.notice { margin: 8px 18px 0; padding: 7px 11px; border-radius: 8px; background: color-mix(in srgb, var(--hi) 14%, transparent); border: 1px solid color-mix(in srgb, var(--hi) 40%, transparent); font-size: 12.5px; flex-shrink: 0; }
.summary { padding: 8px 18px 0; font-size: 12.5px; opacity: 0.86; flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; }

.diff { flex: 1 1 auto; min-height: 180px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 10px 18px 12px; overflow: hidden; }
.pane { display: flex; flex-direction: column; min-height: 0; border: 1px solid var(--line); border-radius: 10px; background: color-mix(in srgb, var(--fg) 3%, transparent); overflow: hidden; }
.pane-head { padding: 6px 11px; font-size: 12px; font-weight: 600; opacity: 0.82; border-bottom: 1px solid var(--line); flex-shrink: 0; display: flex; justify-content: space-between; }
.pane-body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 10px 12px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.55; user-select: text; }
del { text-decoration: none; background: var(--del-bg); color: var(--del-fg); border-radius: 3px; padding: 0 2px; }
ins { text-decoration: none; background: var(--add-bg); color: var(--add-fg); border-radius: 3px; padding: 0 2px; }

.rx-body { flex: 1 1 auto; min-height: 220px; overflow: auto; padding: 14px 18px; display: flex; flex-direction: column; gap: 12px; }
.rx-note { font-size: 12.5px; opacity: 0.82; }
.rx-item { border: 1px solid var(--line); border-radius: 9px; padding: 9px 11px; background: var(--soft); display: flex; flex-direction: column; gap: 4px; }
.rx-item b { font-size: 13px; }
.rx-item code { font-family: Consolas, ui-monospace, monospace; font-size: 12px; opacity: 0.9; overflow-wrap: anywhere; background: color-mix(in srgb, var(--fg) 7%, transparent); padding: 2px 6px; border-radius: 5px; }
.rx-scope { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rx-preview { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.rx-preview .pane-body { max-height: 120px; }

.foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 18px 13px; border-top: 1px solid var(--line); flex-shrink: 0; }
.link { font-size: 12.5px; color: var(--hi); padding: 5px 8px; border-radius: 7px; }
.link:hover, .link:focus-visible { background: color-mix(in srgb, var(--hi) 14%, transparent); outline: none; }
.spacer { flex: 1 1 auto; }
.btn { height: 32px; padding: 0 14px; border-radius: 9px; background: var(--soft); border: 1px solid var(--line); font-size: 13px; }
.btn:hover:not(:disabled), .btn:focus-visible:not(:disabled) { border-color: color-mix(in srgb, var(--fg) 45%, transparent); outline: none; }
.btn.main { background: var(--hi); border-color: var(--hi); color: var(--hi-fg); font-weight: 600; }
.btn.main:hover:not(:disabled) { filter: brightness(1.06); }

.toast { position: absolute; right: 18px; bottom: 18px; display: flex; align-items: center; gap: 10px; padding: 9px 13px; border-radius: 10px; background: var(--bg); border: 1px solid var(--line); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5); pointer-events: auto; font-size: 13px; }
.toast button { color: var(--hi); font-weight: 600; padding: 3px 8px; border-radius: 6px; }
.toast button:hover { background: color-mix(in srgb, var(--hi) 15%, transparent); }

@media (max-width: 700px) {
    .backdrop { padding: 8px; }
    .diff, .rx-preview { grid-template-columns: 1fr; }
    .seg { margin-left: 0; }
}
`;

    const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    function hasSavedStyle() {
        try { return localStorage.getItem(G.STORAGE_KEY) !== null; } catch { return false; }
    }

    function loadOpts() {
        try {
            const raw = localStorage.getItem(G.STORAGE_KEY);
            return raw ? G.cleanOpts(JSON.parse(raw)) : G.cleanOpts(G.DEFAULT_OPTS);
        } catch {
            return G.cleanOpts(G.DEFAULT_OPTS);
        }
    }

    function saveOpts(opts) {
        try { localStorage.setItem(G.STORAGE_KEY, JSON.stringify(G.cleanOpts(opts))); } catch { /* ignore */ }
    }

    let scriptJs = null; // SillyTavern's own module, once it was asked for
    function setCreateAlternates(alts) { const kept = scriptJs?.create_save?.alternate_greetings; if (Array.isArray(kept)) kept.splice(0, kept.length, ...alts); }

    function getMenuState() {
        const panel = document.querySelector('#right-nav-panel');
        const menuType = panel?.dataset?.menuType || '';
        const isCreate = menuType === 'create';
        const btn = document.querySelector('.open_alternate_greetings');
        const jqChid = window.$ ? window.$('.open_alternate_greetings').data('chid') : undefined;
        const ctx = ctxOf();
        const chid = jqChid !== undefined ? jqChid : (btn?.dataset?.chid !== undefined ? Number(btn.dataset.chid) : ctx?.characterId);
        return { isCreate, chid, ctx };
    }

    function readCardGreetings() {
        const { isCreate, chid, ctx } = getMenuState();
        const firstTa = document.querySelector('#firstmessage_textarea');
        const firstMes = firstTa ? String(firstTa.value ?? '') : (!isCreate && ctx?.characters?.[chid] ? String(ctx.characters[chid].first_mes ?? '') : '');
        let alternates = [];
        if (isCreate) {
            // (SillyTavern keeps them here until the card is made; its list needn't be open)
            const kept = scriptJs?.create_save?.alternate_greetings;
            if (Array.isArray(kept)) alternates = kept.map(x => String(x ?? ''));
            else alternates = [...document.querySelectorAll('.alternate_greeting .alternate_greeting_text')].filter(t => !t.closest('.template_element, #alternate_greeting_form_template')).map(t => String(t.value ?? ''));
        } else if (ctx?.characters?.[chid]) {
            const arr = ctx.characters[chid].data?.alternate_greetings;
            alternates = Array.isArray(arr) ? arr.map(x => String(x ?? '')) : [];
            // Overlay any unsaved edits from open alternate greeting textareas
            for (const block of document.querySelectorAll('.alternate_greeting')) {
                const idx = Number(block.dataset.index);
                const ta = block.querySelector('.alternate_greeting_text');
                if (Number.isInteger(idx) && idx >= 0 && ta) {
                    while (alternates.length <= idx) alternates.push('');
                    alternates[idx] = String(ta.value ?? '');
                }
            }
        }
        return { isCreate, chid, ctx, firstMes, alternates };
    }

    function makeGreetingItems(firstMes, alternates) {
        const items = [{ key: 'first', index: -1, label: Tx('First message'), text: firstMes }];
        for (let i = 0; i < alternates.length; i++) {
            items.push({ key: `alt-${i}`, index: i, label: Tx('Alt #{i}', { i: i + 1 }), text: alternates[i] });
        }
        return items;
    }

    kit.greetings = () => {
        let on = false;
        let obs = null;
        let mountTimer = 0;
        let toastTimer = 0;
        let dialogOpen = false;
        let mode = 'clean'; // 'clean' | 'regex'
        let opts = G.cleanOpts(G.DEFAULT_OPTS);
        let scope = 'this'; // 'this' | 'all'
        let targetIndex = -1; // -1 = first message, 0..N-1 = alt
        let viewIndex = -1; // selected greeting in preview when scope === 'all'
        let rxScope = 'scoped'; // 'scoped' | 'global'
        let createUndo = null; // of a card that is being made: { items }
        const chatUndo = new Map(); // avatar -> { chatId, before, after }: the open chat, as long as the page lives
        let rxUndo = null;
        let host = null;
        let root = null;
        let ui = null;
        let syncLock = false;
        let stMod = null;
        let rxMod = null;

        async function loadSt() {
            if (!stMod) try { stMod = scriptJs = await import('/script.js'); } catch { stMod = null; }
            return stMod;
        }
        async function loadRx() {
            if (!rxMod) try { rxMod = await import('/scripts/extensions/regex/engine.js'); } catch { rxMod = null; }
            return rxMod;
        }

        function ensureInlineCss() {
            if (document.querySelector(`style[${STYLE_TAG}]`)) return;
            const s = document.createElement('style');
            s.setAttribute(STYLE_TAG, '');
            s.setAttribute(PART_ATTR, PART);
            s.textContent = INLINE_CSS;
            document.head.appendChild(s);
        }

        function makeInlineButtons(idx) {
            const wrap = el('span', 'stdesk-greet-wrap');
            wrap.setAttribute(PART_ATTR, PART);
            wrap.dataset.stdeskGreetIdx = String(idx);

            const cleanBtn = el('button', 'stdesk-greet-btn');
            cleanBtn.type = 'button';
            cleanBtn.setAttribute('data-guide', GUIDE_OPEN);
            cleanBtn.title = Tx('Clean up formatting (stars, quotes, bold, own signs)');
            const icon = el('i', 'fa-solid fa-broom');
            icon.setAttribute('aria-hidden', 'true');
            cleanBtn.append(icon, document.createTextNode(Tx('Clean up')));
            cleanBtn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                open(idx);
            });
            wrap.append(cleanBtn);

            if (hasSavedStyle()) {
                const msBtn = el('button', 'stdesk-greet-btn mystyle');
                msBtn.type = 'button';
                msBtn.setAttribute('data-guide', GUIDE_MYSTYLE);
                msBtn.title = Tx('Apply your saved greeting cleanup style in one click');
                const star = el('i', 'fa-solid fa-wand-magic-sparkles');
                star.setAttribute('aria-hidden', 'true');
                msBtn.append(star, document.createTextNode(Tx('My style')));
                msBtn.addEventListener('click', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    applyMyStyle(idx);
                });
                wrap.append(msBtn);
            }
            return wrap;
        }

        function refreshInlineButtons() {
            if (!on) return;
            ensureInlineCss();
            const showMs = hasSavedStyle();

            // 1. First message header (#first_message_div)
            const firstDiv = document.querySelector('#first_message_div');
            if (firstDiv) {
                const cur = firstDiv.querySelector(`.stdesk-greet-wrap[data-stdesk-greet-idx="-1"]`);
                const needsRebuild = !cur || (!!cur.querySelector('.mystyle') !== showMs);
                if (needsRebuild) {
                    cur?.remove();
                    const altBtn = firstDiv.querySelector('.open_alternate_greetings');
                    const wrap = makeInlineButtons(-1);
                    if (altBtn) altBtn.before(wrap);
                    else firstDiv.appendChild(wrap);
                }
            }

            // 2. Alternate greetings inside SillyTavern's popup (ignore hidden template!)
            for (const block of document.querySelectorAll('.alternate_greeting')) {
                if (block.closest('.template_element, #alternate_greeting_form_template')) continue;
                const idx = Number(block.dataset.index);
                if (!Number.isInteger(idx) || idx < 0) continue;
                const bar = block.querySelector('summary .title_restorable');
                if (!bar) continue;
                const cur = bar.querySelector('.stdesk-greet-wrap');
                const needsRebuild = !cur || cur.dataset.stdeskGreetIdx !== String(idx) || (!!cur.querySelector('.mystyle') !== showMs);
                if (needsRebuild) {
                    cur?.remove();
                    const wrap = makeInlineButtons(idx);
                    const delBtn = bar.querySelector('.move_up_alternate_greeting, .delete_alternate_greeting');
                    if (delBtn) delBtn.before(wrap);
                    else bar.appendChild(wrap);
                }
            }
        }

        function scheduleRefresh() {
            if (!on || mountTimer) return;
            mountTimer = setTimeout(() => {
                mountTimer = 0;
                refreshInlineButtons();
            }, 60);
        }

        function ensureHost() {
            if (host?.isConnected) return;
            host = document.createElement('div');
            host.setAttribute(PART_ATTR, 'greetings-dialog');
            host.setAttribute('data-guide', GUIDE_DIALOG);
            if ('popover' in host) host.popover = 'manual';
            root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
            const style = el('style', '', DIALOG_CSS);

            const backdrop = el('div', 'backdrop');
            backdrop.hidden = true;
            backdrop.addEventListener('click', e => {
                if (e.target === backdrop) closeDialog();
            });

            const card = el('div', 'card');
            card.setAttribute('role', 'dialog');
            card.setAttribute('aria-modal', 'true');
            card.setAttribute('aria-label', Tx('Clean up greetings'));

            // Header
            const head = el('div', 'head');
            const title = el('h2');
            const titleIco = el('i', 'fa-solid fa-broom');
            titleIco.setAttribute('aria-hidden', 'true');
            const titleTxt = el('span', '', Tx('Clean up greetings'));
            title.append(titleIco, titleTxt);
            const sub = el('span', 'sub');
            const xBtn = el('button', 'x', '\u00D7');
            xBtn.type = 'button';
            xBtn.setAttribute('aria-label', Tx('Close'));
            xBtn.addEventListener('click', closeDialog);
            head.append(title, sub, xBtn);

            // Controls (clean mode)
            const controls = el('div', 'controls');
            const pills = el('div', 'pills');
            const makePill = (label, onClick) => {
                const b = el('button', 'pill');
                b.type = 'button';
                b.setAttribute('aria-pressed', 'false');
                const dot = el('span', 'dot');
                b.append(dot, document.createTextNode(label));
                b.addEventListener('click', onClick);
                return b;
            };
            const pStrip = makePill('*narration* \u2192 plain', () => {
                opts.stars = opts.stars === 'strip' ? 'off' : 'strip';
                changedOpts();
            });
            const pWrap = makePill(Tx('plain → *narration*'), () => {
                opts.stars = opts.stars === 'wrap' ? 'off' : 'wrap';
                changedOpts();
            });
            const pQuotes = makePill(Tx('Remove "quotes"'), () => {
                opts.quotes = !opts.quotes;
                changedOpts();
            });
            const pBold = makePill(Tx('Remove **bold**'), () => {
                opts.bold = !opts.bold;
                changedOpts();
            });
            const pRepair = makePill(Tx('Repair broken stars'), () => {
                opts.repair = !opts.repair;
                changedOpts();
            });
            pills.append(pStrip, pWrap, pQuotes, pBold, pRepair);

            const row2 = el('div', 'row2');
            const extraWrap = el('label', 'extra');
            const extraLabel = el('span', '', Tx('Remove also:'));
            const extraInput = el('input');
            extraInput.type = 'text';
            extraInput.placeholder = '~ `';
            extraInput.spellcheck = false;
            extraInput.setAttribute('aria-label', Tx('Extra signs to remove'));
            extraInput.addEventListener('input', () => {
                opts.extra = extraInput.value;
                changedOpts();
            });
            extraWrap.append(extraLabel, extraInput);

            const seg = el('div', 'seg');
            seg.setAttribute('role', 'group');
            seg.setAttribute('aria-label', Tx('Scope'));
            const segThis = el('button', '', Tx('This one'));
            segThis.type = 'button';
            segThis.addEventListener('click', () => {
                scope = 'this';
                viewIndex = targetIndex;
                renderDialog();
            });
            const segAll = el('button', '', Tx('All greetings'));
            segAll.type = 'button';
            segAll.addEventListener('click', () => {
                scope = 'all';
                renderDialog();
            });
            seg.append(segThis, segAll);
            row2.append(extraWrap, seg);
            controls.append(pills, row2);

            const picker = el('div', 'picker');
            picker.hidden = true;

            const chatNotice = el('div', 'notice');
            chatNotice.hidden = true;
            chatNotice.textContent = Tx('The open chat only has the greeting — it will be updated too.');

            const summary = el('div', 'summary');
            const summaryText = el('span');
            summary.append(summaryText);

            // Diff panes
            const diff = el('div', 'diff');
            const beforePane = el('div', 'pane');
            const beforeHead = el('div', 'pane-head');
            beforeHead.append(el('span', '', Tx('Before')));
            const beforeBody = el('div', 'pane-body');
            beforePane.append(beforeHead, beforeBody);

            const afterPane = el('div', 'pane');
            const afterHead = el('div', 'pane-head');
            afterHead.append(el('span', '', Tx('After')));
            const afterBody = el('div', 'pane-body');
            afterPane.append(afterHead, afterBody);

            const syncScroll = (src, dst) => () => {
                if (syncLock) return;
                syncLock = true;
                const max = src.scrollHeight - src.clientHeight;
                const ratio = max > 0 ? src.scrollTop / max : 0;
                const dMax = dst.scrollHeight - dst.clientHeight;
                dst.scrollTop = Math.round(ratio * dMax);
                syncLock = false;
            };
            beforeBody.addEventListener('scroll', syncScroll(beforeBody, afterBody));
            afterBody.addEventListener('scroll', syncScroll(afterBody, beforeBody));
            diff.append(beforePane, afterPane);

            // Regex sub-view (45.4)
            const rxBody = el('div', 'rx-body');
            rxBody.hidden = true;

            // Footer
            const foot = el('div', 'foot');
            const rxLink = el('button', 'link', Tx('For new AI replies → Make a regex'));
            rxLink.type = 'button';
            rxLink.addEventListener('click', () => {
                mode = mode === 'clean' ? 'regex' : 'clean';
                renderDialog();
            });
            const spacer = el('span', 'spacer');
            const undoBtn = el('button', 'btn', Tx('Undo last cleanup'));
            undoBtn.type = 'button';
            undoBtn.hidden = true;
            undoBtn.addEventListener('click', () => {
                if (mode === 'regex' && rxUndo) undoRegex();
                else { const s = readCardGreetings(); undo(s.isCreate ? '' : avatarOf(s)); }
            });
            const cancelBtn = el('button', 'btn', Tx('Close'));
            cancelBtn.type = 'button';
            cancelBtn.addEventListener('click', closeDialog);
            const applyBtn = el('button', 'btn main', Tx('Apply'));
            applyBtn.type = 'button';
            applyBtn.addEventListener('click', () => {
                if (mode === 'regex') addRegexes();
                else applyFromDialog();
            });
            foot.append(rxLink, spacer, undoBtn, cancelBtn, applyBtn);

            card.append(head, controls, picker, chatNotice, summary, diff, rxBody, foot);
            backdrop.append(card);

            // Floating toast for Undo after closing or "My style"
            const toast = el('div', 'toast');
            toast.hidden = true;
            const toastMsg = el('span');
            const toastUndo = el('button', '', Tx('Undo'));
            toastUndo.type = 'button';
            toastUndo.addEventListener('click', () => {
                hideToast();
                undo(toastFor);
            });
            toast.append(toastMsg, toastUndo);

            root.append(style, backdrop, toast);
            document.body.appendChild(host);
            ui = {
                backdrop, titleTxt, sub, controls,
                pStrip, pWrap, pQuotes, pBold, pRepair, extraInput,
                segThis, segAll, picker, chatNotice, summary, summaryText,
                diff, beforeBody, afterBody, rxBody,
                rxLink, undoBtn, cancelBtn, applyBtn,
                toast, toastMsg, toastUndo,
            };
        }

        function showPopoverIfNeeded() {
            if (!host?.isConnected) return;
            const want = dialogOpen || !ui?.toast?.hidden;
            if (want) {
                const home = [...document.querySelectorAll('dialog:modal')].pop() || document.body;
                if (host.parentElement !== home) {
                    if ('hidePopover' in host) {
                        try { if (host.matches(':popover-open')) host.hidePopover(); } catch { /* ignore */ }
                    }
                    home.append(host);
                }
                if ('showPopover' in host) {
                    try { if (!host.matches(':popover-open')) host.showPopover(); } catch { /* ignore */ }
                }
            } else {
                if ('hidePopover' in host) {
                    try { if (host.matches(':popover-open')) host.hidePopover(); } catch { /* ignore */ }
                }
                if (host.parentElement !== document.body && document.body) {
                    document.body.append(host);
                }
            }
            host.classList.toggle('light', !!kit.isLightTheme?.());
        }

        // forWhom: the card its Undo is for ('' = the one being made); without it there is no Undo
        let toastFor = null;
        function showToast(msg, forWhom = null) {
            ensureHost();
            toastFor = forWhom;
            ui.toastUndo.hidden = forWhom === null;
            clearTimeout(toastTimer);
            ui.toastMsg.textContent = msg;
            ui.toast.hidden = false;
            showPopoverIfNeeded();
            toastTimer = setTimeout(hideToast, 10000);
        }

        function hideToast() {
            clearTimeout(toastTimer);
            if (ui?.toast) ui.toast.hidden = true;
            showPopoverIfNeeded();
        }

        function changedOpts() {
            saveOpts(opts);
            renderDialog();
            refreshInlineButtons();
        }

        function renderDiffParts(container, parts, tag) {
            container.textContent = '';
            const frag = document.createDocumentFragment();
            for (const p of parts) {
                if (p.kind === tag) {
                    const m = document.createElement(tag);
                    m.textContent = p.text;
                    frag.appendChild(m);
                } else {
                    frag.appendChild(document.createTextNode(p.text));
                }
            }
            container.appendChild(frag);
        }

        function renderRegexView(cardState) {
            const { rxBody } = ui;
            rxBody.textContent = '';
            const scripts = G.buildAiRegexes(opts, () => `stdesk-greet-${Math.random().toString(36).slice(2, 10)}`);

            const note = el('div', 'rx-note', Tx('Creates SillyTavern Regex script(s) for future AI replies using your current cleanup choices. They change how all messages of the AI are shown, old ones too; the saved text stays as it is.'));
            rxBody.append(note);

            const scopeRow = el('div', 'rx-scope');
            scopeRow.append(el('span', '', Tx('Apply to:')));
            const sScoped = el('button', 'pill', cardState.isCreate ? Tx('All characters (global)') : Tx('This character'));
            sScoped.type = 'button';
            sScoped.setAttribute('aria-pressed', String(!cardState.isCreate && rxScope === 'scoped'));
            sScoped.disabled = cardState.isCreate;
            sScoped.addEventListener('click', () => { rxScope = 'scoped'; renderDialog(); });
            const sGlobal = el('button', 'pill', Tx('All characters (global)'));
            sGlobal.type = 'button';
            sGlobal.setAttribute('aria-pressed', String(cardState.isCreate || rxScope === 'global'));
            sGlobal.addEventListener('click', () => { rxScope = 'global'; renderDialog(); });
            if (cardState.isCreate) scopeRow.append(sGlobal);
            else scopeRow.append(sScoped, sGlobal);

            if (kit.parts?.prompteditor?.canOpen?.()) {
                const openPe = el('button', 'link', Tx('Open Regex Maker'));
                openPe.type = 'button';
                openPe.style.marginLeft = 'auto';
                openPe.addEventListener('click', () => {
                    closeDialog();
                    try { kit.parts.prompteditor.open(); } catch { /* ignore */ }
                });
                scopeRow.append(openPe);
            }
            rxBody.append(scopeRow);

            if (!scripts.length) {
                const empty = el('div', 'rx-item', Tx('No regex rules match the current options. Turn on *narration* → plain, plain → *narration*, Remove "quotes", Remove **bold**, or enter extra signs.'));
                rxBody.append(empty);
                ui.applyBtn.disabled = true;
                return;
            }

            if (opts.repair) {
                const warn = el('div', 'rx-note', Tx('Note: repairing broken single stars only runs on existing greetings; the generated regex handles clean paired matches.'));
                rxBody.append(warn);
            }

            for (const s of scripts) {
                const item = el('div', 'rx-item');
                item.append(
                    el('b', '', s.scriptName),
                    el('code', '', Tx('Find: {find}', { find: s.findRegex })),
                    el('code', '', Tx('Replace: {x}', { x: s.replaceString === '' ? '(remove)' : s.replaceString })),
                );
                rxBody.append(item);
            }

            const sample = G.sampleAiReply();
            const afterSample = G.applyRegexScripts(sample, scripts);
            const sampleDiff = G.diffGreeting(sample, afterSample);
            const prevWrap = el('div', 'rx-preview');
            const p1 = el('div', 'pane');
            p1.append(el('div', 'pane-head', Tx('Sample AI reply')));
            const p1b = el('div', 'pane-body');
            renderDiffParts(p1b, sampleDiff.beforeParts, 'del');
            p1.append(p1b);
            const p2 = el('div', 'pane');
            p2.append(el('div', 'pane-head', Tx('After regex')));
            const p2b = el('div', 'pane-body');
            renderDiffParts(p2b, sampleDiff.afterParts, 'ins');
            p2.append(p2b);
            prevWrap.append(p1, p2);
            rxBody.append(prevWrap);

            ui.applyBtn.disabled = false;
        }

        function renderDialog() {
            if (!dialogOpen || !ui) return;
            const state = readCardGreetings();
            const items = makeGreetingItems(state.firstMes, state.alternates);
            const total = items.length;
            if (targetIndex >= state.alternates.length) targetIndex = -1;
            if (viewIndex >= state.alternates.length) viewIndex = targetIndex;

            const isRx = mode === 'regex';
            ui.controls.hidden = isRx;
            ui.diff.hidden = isRx;
            ui.summary.hidden = isRx;
            ui.rxBody.hidden = !isRx;

            if (isRx) {
                ui.picker.hidden = true;
                ui.chatNotice.hidden = true;
                ui.titleTxt.textContent = Tx('Regex for new AI replies');
                ui.sub.textContent = '';
                ui.rxLink.textContent = Tx('← Back to cleanup');
                ui.applyBtn.textContent = Tx('Add regex');
                ui.undoBtn.hidden = !rxUndo || (rxUndo.avatar && rxUndo.avatar !== avatarOf(state));
                ui.undoBtn.textContent = Tx('Undo');
                renderRegexView(state);
                return;
            }

            ui.titleTxt.textContent = Tx('Clean up greetings');
            ui.rxLink.textContent = Tx('For new AI replies → Make a regex');
            ui.undoBtn.hidden = state.isCreate ? !createUndo : !lastOf(avatarOf(state));
            ui.undoBtn.textContent = Tx('Undo last cleanup');

            const activeLabel = targetIndex === -1 ? Tx('First message') : Tx('Alt #{number}', { number: targetIndex + 1 });
            ui.sub.textContent = scope === 'all' ? Tx('All {total} greetings', { total }) : activeLabel;

            ui.pStrip.setAttribute('aria-pressed', String(opts.stars === 'strip'));
            ui.pWrap.setAttribute('aria-pressed', String(opts.stars === 'wrap'));
            ui.pQuotes.setAttribute('aria-pressed', String(opts.quotes));
            ui.pBold.setAttribute('aria-pressed', String(opts.bold));
            ui.pRepair.setAttribute('aria-pressed', String(opts.repair));
            if (ui.extraInput.value !== opts.extra) ui.extraInput.value = opts.extra;

            ui.segThis.setAttribute('aria-pressed', String(scope === 'this'));
            ui.segAll.setAttribute('aria-pressed', String(scope === 'all'));
            ui.segAll.textContent = Tx('All greetings of this card ({total})', { total });

            const targetItems = scope === 'all' ? items : items.filter(it => it.index === targetIndex);
            const preview = G.previewCard(targetItems, opts);

            // Greeting picker when scope === 'all' and card has alternates
            if (scope === 'all' && total > 1) {
                ui.picker.hidden = false;
                ui.picker.textContent = '';
                for (const it of preview.items) {
                    const b = el('button', `pick${it.changed ? ' changed' : ''}`, it.label);
                    b.type = 'button';
                    b.setAttribute('aria-pressed', String(it.index === viewIndex));
                    b.addEventListener('click', () => {
                        viewIndex = it.index;
                        renderDialog();
                    });
                    ui.picker.append(b);
                }
            } else {
                ui.picker.hidden = true;
            }

            const shown = preview.items.find(it => it.index === (scope === 'all' ? viewIndex : targetIndex)) || preview.items[0];
            if (shown) {
                renderDiffParts(ui.beforeBody, shown.diff.beforeParts, 'del');
                renderDiffParts(ui.afterBody, shown.diff.afterParts, 'ins');
            }

            const chatGreetingOnly = !state.isCreate && !state.ctx?.groupId && state.ctx?.characterId != null && String(state.ctx.characterId) === String(state.chid) && G.isGreetingOnlyChat(state.ctx.chat);
            ui.chatNotice.hidden = !chatGreetingOnly || preview.changedCount === 0;

            if (preview.changedCount === 0) {
                ui.summaryText.textContent = Tx('No changes with these options.');
            } else if (scope === 'all') {
                ui.summaryText.textContent = Tx('{count} of {n} greeting will change.|{count} of {n} greetings will change.', { n: preview.total, count: preview.changedCount });
            } else {
                const c = shown?.diff?.changeCount || 0;
                ui.summaryText.textContent = Tx('{n} change in {kind}.|{n} changes in {kind}.', { n: c, kind: activeLabel });
            }

            ui.applyBtn.textContent = scope === 'all' && preview.changedCount > 1 ? Tx('Apply to {count} greetings', { count: preview.changedCount }) : Tx('Apply');
            ui.applyBtn.disabled = preview.changedCount === 0;
        }

        function open(idx = -1) {
            if (!on) return false;
            ensureHost();
            opts = loadOpts();
            mode = 'clean';
            targetIndex = Number.isInteger(idx) && idx >= 0 ? idx : -1;
            viewIndex = targetIndex;
            scope = 'this';
            dialogOpen = true;
            ui.backdrop.hidden = false;
            renderDialog();
            showPopoverIfNeeded();
            kit.esc?.register('greetings-dialog', 96, () => {
                if (dialogOpen) { closeDialog(); return true; }
                return false;
            });
            setTimeout(() => ui?.pStrip?.focus?.({ preventScroll: true }), 0);
            return true;
        }

        function closeDialog() {
            if (!dialogOpen) return;
            dialogOpen = false;
            if (ui?.backdrop) ui.backdrop.hidden = true;
            kit.esc?.unregister('greetings-dialog');
            showPopoverIfNeeded();
        }

        // ---- Saving: into the card it belongs to, whatever is open by then ----
        const avatarOf = state => (state.isCreate ? '' : state.ctx?.characters?.[state.chid]?.avatar || '');
        const openIs = avatar => { const c = ctxOf(); return !!avatar && !c?.groupId && c?.characterId != null && c.characters?.[c.characterId]?.avatar === avatar; };
        const formIs = avatar => { const s = readCardGreetings(); return !s.isCreate && avatarOf(s) === avatar; };

        // The last cleanups, kept on this PC: { avatar, at, items: [{ index (-1: the first message), before, after }] }
        const UNDO_KEY = 'stdesk-greetings.undo', UNDO_MAX = 8, UNDO_CHARS = 400000;
        const readUndo = () => { try { const v = JSON.parse(localStorage.getItem(UNDO_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x?.avatar && Array.isArray(x.items)) : []; } catch { return []; } };
        function writeUndo(list) {
            let keep = list.slice(-UNDO_MAX);
            while (keep.length > 1 && JSON.stringify(keep).length > UNDO_CHARS) keep = keep.slice(1);
            try { if (keep.length) localStorage.setItem(UNDO_KEY, JSON.stringify(keep)); else localStorage.removeItem(UNDO_KEY); } catch { /* full: this one can't be undone after a restart */ }
        }
        const lastOf = avatar => (avatar ? readUndo().filter(x => x.avatar === avatar).at(-1) || null : null);

        async function readCard(avatar) {
            const r = await fetch('/api/characters/get', { method: 'POST', headers: ctxOf().getRequestHeaders(), body: JSON.stringify({ avatar_url: avatar }) });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const c = await r.json();
            return { first: String(c.data?.first_mes ?? c.first_mes ?? ''), alts: Array.isArray(c.data?.alternate_greetings) ? c.data.alternate_greetings.map(String) : [] };
        }
        // What the page shows of this card: its form, the open list of alternates (they save themselves with what stands in them)
        function show(first, alts, create) {
            const ta = document.querySelector('#firstmessage_textarea');
            if (ta && ta.value !== first) { ta.value = first; if (create) ta.dispatchEvent(new Event('input', { bubbles: true })); } // (for a saved card the event would save it a second time and take the chat back to the first greeting)
            for (const block of document.querySelectorAll('.alternate_greeting')) {
                if (block.closest('.template_element, #alternate_greeting_form_template')) continue;
                const idx = Number(block.dataset.index), t = block.querySelector('.alternate_greeting_text');
                if (Number.isInteger(idx) && idx >= 0 && idx < alts.length && t && t.value !== alts[idx]) { t.value = alts[idx]; t.dispatchEvent(new Event('input', { bubbles: true })); }
            }
        }
        async function saveCard(avatar, first, alts) {
            const c = ctxOf(), ch = c?.characters?.find(x => x.avatar === avatar);
            if (!ch) throw new Error(Tx("The character isn't there any more."));
            ch.first_mes = first;
            if (ch.data && typeof ch.data === 'object') { ch.data.first_mes = first; ch.data.alternate_greetings = [...alts]; }
            if (formIs(avatar)) show(first, alts, false);
            const r = await fetch('/api/characters/merge-attributes', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ avatar, first_mes: first, data: { first_mes: first, alternate_greetings: alts } }) });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const st = await loadSt();
            try { await st?.getOneCharacter?.(avatar); } catch { /* the list shows it at the next load */ }
            const now = ctxOf(), id = now?.characters?.findIndex(x => x.avatar === avatar), type = (now?.eventTypes || now?.event_types)?.CHARACTER_EDITED;
            if (id >= 0 && type) try { await now.eventSource?.emit?.(type, { detail: { id, character: now.characters[id] } }); } catch { /* a listener's fault */ }
        }
        const greetingChat = avatar => { const c = ctxOf(); return openIs(avatar) && G.isGreetingOnlyChat(c.chat) ? { id: String(c.getCurrentChatId?.() ?? c.chatId ?? ''), m: c.chat[0] } : null; };
        const pictureOf = m => ({ mes: String(m.mes ?? ''), swipes: Array.isArray(m.swipes) ? [...m.swipes] : undefined, swipe_id: m.swipe_id });
        const samePicture = (a, b) => JSON.stringify([a.mes, a.swipes, a.swipe_id ?? 0]) === JSON.stringify([b.mes, b.swipes, b.swipe_id ?? 0]);
        // The open chat, when it is still the one it was and holds only the greeting. next: what it becomes.
        async function writeChat(avatar, chatId, was, next) {
            const at = greetingChat(avatar);
            if (!at || at.id !== chatId || !samePicture(pictureOf(at.m), was)) return false;
            at.m.mes = next.mes;
            if (next.swipes !== undefined) at.m.swipes = [...next.swipes];
            const st = await loadSt();
            try { st?.updateMessageBlock?.(0, at.m, { rerenderMessage: true }); } catch { /* drawn at the next load */ }
            try { await ctxOf().saveChat?.(); } catch { /* SillyTavern says it */ }
            return true;
        }
        // The Card Tracker is told, so an update doesn't undo a cleanup. Nobody there: the parts are noted until it is turned on.
        const EDITS_KEY = 'stdesk-greetings.edits';
        const readEdits = () => { try { const v = JSON.parse(localStorage.getItem(EDITS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
        const writeEdits = v => { try { if (v.length) localStorage.setItem(EDITS_KEY, JSON.stringify(v.slice(-400))); else localStorage.removeItem(EDITS_KEY); } catch { /* full */ } };
        function tellTracker(avatar, fields, undone) {
            const detail = { avatar, source: 'greetings-cleanup', fields }, e = new CustomEvent(undone ? 'stdesk:card-edit-undone' : 'stdesk:card-edited', { detail, cancelable: true });
            let heard = false;
            try { heard = !window.dispatchEvent(e); } catch { /* a listener's fault */ }
            const rest = readEdits().map(x => (x.avatar === avatar ? { ...x, fields: (x.fields || []).filter(f => !fields.includes(f)) } : x)).filter(x => x.fields?.length);
            writeEdits(heard || undone ? rest : [...rest, detail]);
        }
        const fieldsOf = items => [...new Set(items.map(x => (x.index < 0 ? 'first_mes' : 'alternate_greetings')))];

        async function executeApply(runOpts, scopeMode, idx) {
            const state = readCardGreetings(), cleanRunOpts = G.cleanOpts(runOpts), avatar = avatarOf(state);
            saveOpts(cleanRunOpts);
            refreshInlineButtons();
            let first = state.firstMes;
            const alts = [...state.alternates], items = [];
            for (let i = -1; i < alts.length; i++) {
                if (scopeMode !== 'all' && i !== idx) continue;
                const before = i < 0 ? first : alts[i], after = G.cleanGreeting(before, cleanRunOpts);
                if (after === before) continue;
                items.push({ index: i, before, after });
                if (i < 0) first = after; else alts[i] = after;
            }
            if (!items.length) return 0;
            if (state.isCreate) {
                setCreateAlternates(alts);
                show(first, alts, true);
                createUndo = { items };
                return items.length;
            }
            if (!avatar) throw new Error('no card');
            const at = greetingChat(avatar), was = at && pictureOf(at.m);
            await saveCard(avatar, first, alts);
            const past = readUndo();
            writeUndo([...past, { avatar, at: Math.max(Date.now(), ...past.map(x => (Number(x.at) || 0) + 1)), items }]); // (each its own)
            if (at) {
                const res = G.applyToGreetingChat(was, { scope: scopeMode, targetIndex: idx, opts: cleanRunOpts, noFirst: !state.firstMes }), next = { ...was, mes: res.mes, swipes: res.swipes };
                if (await writeChat(avatar, at.id, was, next)) chatUndo.set(avatar, { chatId: at.id, before: was, after: next }); else chatUndo.delete(avatar);
            } else chatUndo.delete(avatar);
            tellTracker(avatar, fieldsOf(items), false);
            return items.length;
        }

        // Only what the cleanup changed, and only where nothing was written since
        function takeBack(items, first, alts) {
            let left = 0;
            for (const x of [...items].reverse()) {
                if (x.index < 0) { if (first === x.after) first = x.before; else left++; continue; }
                const i = alts[x.index] === x.after ? x.index : alts.indexOf(x.after);
                if (i >= 0) alts[i] = x.before; else left++;
            }
            return { first, alts, left };
        }
        async function undo(avatar) {
            if (avatar === undefined || avatar === null) { const s = readCardGreetings(); avatar = s.isCreate ? '' : avatarOf(s); }
            const said = left => (left ? Tx('Undid the cleanup. {n} greeting was changed since and stays.|Undid the cleanup. {n} greetings were changed since and stay.', { n: left }) : Tx('Undid the cleanup.'));
            if (!avatar) {
                const s = readCardGreetings();
                if (!createUndo || !s.isCreate) { createUndo = null; return false; }
                const r = takeBack(createUndo.items, s.firstMes, [...s.alternates]);
                createUndo = null;
                setCreateAlternates(r.alts);
                show(r.first, r.alts, true);
                if (dialogOpen) renderDialog();
                showToast(said(r.left));
                return true;
            }
            const entry = lastOf(avatar);
            if (!entry) return false;
            try {
                // (typed a moment ago and not saved yet: the form knows better than the disk)
                const s = formIs(avatar) ? readCardGreetings() : null, now = s ? { first: s.firstMes, alts: [...s.alternates] } : await readCard(avatar), r = takeBack(entry.items, now.first, now.alts);
                if (r.left < entry.items.length) await saveCard(avatar, r.first, r.alts);
                writeUndo(readUndo().filter(x => !(x.avatar === entry.avatar && x.at === entry.at)));
                const chat = chatUndo.get(avatar);
                chatUndo.delete(avatar);
                if (chat) await writeChat(avatar, chat.chatId, chat.after, chat.before);
                const still = readUndo().filter(x => x.avatar === avatar).flatMap(x => fieldsOf(x.items)), free = fieldsOf(entry.items).filter(f => !still.includes(f)); // (cleaned another time too: still the user's)
                if (free.length) tellTracker(avatar, free, true);
                if (dialogOpen) renderDialog();
                showToast(said(r.left));
                return true;
            } catch (e) {
                console.warn('[stdesk-greetings] undo failed:', e);
                showToast(Tx("Could not undo: the card can't be saved."));
                return false;
            }
        }

        async function applyFromDialog() {
            ui.applyBtn.disabled = true;
            try {
                const s = readCardGreetings(), whose = s.isCreate ? '' : avatarOf(s), count = await executeApply(opts, scope, targetIndex);
                renderDialog();
                if (count > 0) showToast(count === 1 ? Tx('Greeting cleaned up.') : Tx('{count} greetings cleaned up.', { count }), whose);
            } catch (e) {
                console.warn('[stdesk-greetings] apply failed:', e);
                showToast(Tx('Could not save greeting.'));
            }
        }

        async function applyMyStyle(idx = -1) {
            if (!hasSavedStyle()) return open(idx);
            const saved = loadOpts();
            try {
                const s = readCardGreetings(), whose = s.isCreate ? '' : avatarOf(s), count = await executeApply(saved, 'this', idx);
                if (count > 0) showToast(Tx('Applied My style.'), whose);
                else showToast(Tx('Already matches My style.'));
                if (dialogOpen) renderDialog();
                return count;
            } catch (e) {
                console.warn('[stdesk-greetings] my style failed:', e);
                showToast(Tx('Could not save greeting.'));
                return 0;
            }
        }

        async function addRegexes() {
            const engine = await loadRx();
            if (!engine) {
                showToast(Tx('Regex extension is not available.'));
                return;
            }
            const state = readCardGreetings();
            const type = state.isCreate || rxScope === 'global' ? engine.SCRIPT_TYPES.GLOBAL : engine.SCRIPT_TYPES.SCOPED;
            const newScripts = G.buildAiRegexes(opts, () => (crypto.randomUUID ? crypto.randomUUID() : `stdesk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
            if (!newScripts.length) return;
            const existing = [...(engine.getScriptsByType(type) || [])];
            // (SillyTavern's regexes of a character are those of the open one)
            const scoped = type === engine.SCRIPT_TYPES.SCOPED;
            if (scoped && (!openIs(avatarOf(state)))) { showToast(Tx('Open this character first, then add the regex for it.')); return; }
            rxUndo = { type, avatar: scoped ? avatarOf(state) : '', addedIds: newScripts.map(s => s.id) };
            await engine.saveScriptsByType([...existing, ...newScripts], type);
            if (type === engine.SCRIPT_TYPES.SCOPED && state.ctx?.characters?.[state.chid]) {
                engine.allowScopedScripts(state.ctx.characters[state.chid]);
            }
            renderDialog();
            showToast(newScripts.length === 1 ? Tx('Added AI reply regex.') : Tx('Added {count} AI reply regexes.', { count: newScripts.length }));
        }

        async function undoRegex() {
            if (!rxUndo) return false;
            const engine = await loadRx();
            if (!engine) return false;
            const snap = rxUndo;
            if (snap.avatar && !openIs(snap.avatar)) { showToast(Tx('That regex belongs to another character. Open it, then undo.')); return false; }
            rxUndo = null;
            const cur = engine.getScriptsByType(snap.type) || [];
            const idSet = new Set(snap.addedIds);
            await engine.saveScriptsByType(cur.filter(s => !idSet.has(s?.id)), snap.type);
            if (dialogOpen) renderDialog();
            showToast(Tx('Removed added regex.'));
            return true;
        }

        return {
            enable() {
                if (on) return;
                on = true;
                opts = loadOpts();
                loadSt();
                refreshInlineButtons();
                obs = new MutationObserver(scheduleRefresh);
                obs.observe(document.body, { childList: true, subtree: true });
            },
            disable() {
                if (!on) return;
                on = false;
                closeDialog();
                hideToast();
                clearTimeout(mountTimer);
                mountTimer = 0;
                obs?.disconnect();
                obs = null;
                for (const el_ of document.querySelectorAll(`[${PART_ATTR}="${PART}"], [${PART_ATTR}="greetings-dialog"]`)) el_.remove();
                host = null;
                root = null;
                ui = null;
                createUndo = null;
                chatUndo.clear();
                rxUndo = null;
            },
            open,
            close: closeDialog,
            applyMyStyle,
            undo,
            undoRegex,
            getState: () => ({
                on,
                dialogOpen,
                mode,
                opts: { ...opts },
                scope,
                targetIndex,
                viewIndex,
                hasSavedStyle: hasSavedStyle(),
                hasUndo: (s => (s.isCreate ? !!createUndo : !!lastOf(avatarOf(s))))(readCardGreetings()),
                hasRegexUndo: !!rxUndo,
            }),
        };
    };
})();
