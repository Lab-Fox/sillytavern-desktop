// page/prompteditor.js — the one prompt editor (Batch 25).
// One window, three views of the same prompts: List (switch, name, size; the text beside it),
// Graph (page/nodestudio.js, drawn inside this window) and What is sent (SillyTavern's own text of
// its last dry run, no AI call). Changes count at once, as in SillyTavern; Save writes the preset.
// SillyTavern's pencil, its names and its "New prompt" lead here. Rules: shared/prompteditor.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.prompteditor) return;
    const R = window.__stDesktopPromptEditor, OPS = window.__stDesktopPromptOps, PG = window.__stDesktopPromptGraph, LK = window.__stDesktopListKeys, PC = window.__stDesktopPromptClip;
    const PART = 'prompteditor', MAX_UNDO = 40;

    const LOOK = `
        :host { all: initial; position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 5094; pointer-events: none; font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 14px; line-height: 1.35; color: var(--SmartThemeBodyColor, #e8ebf0); --line: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, transparent); --soft: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); --hot: var(--SmartThemeQuoteColor, #e18a24); }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input, select { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        button:disabled { opacity: 0.38; cursor: default; }
        .backdrop { position: absolute; inset: 0; pointer-events: auto; background: rgba(0, 0, 0, 0.5); display: flex; align-items: center; justify-content: center; padding: 26px; }
        .win { position: relative; width: min(1180px, 100%); height: min(860px, 100%); display: flex; flex-direction: column; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 14px; background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000)); box-shadow: 0 14px 38px var(--SmartThemeShadowColor, rgba(0, 0, 0, 0.55)); overflow: hidden; container-type: inline-size; outline: none; }
        .win.graph, .win.big { width: 100%; height: 100%; } .backdrop:has(> .win.big) { padding: 10px; }
        .head { flex: 0 0 auto; display: flex; align-items: center; gap: 14px; height: 54px; padding: 0 12px 0 18px; border-bottom: 1px solid var(--line); }
        .preset { min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .seg { flex: 0 0 auto; display: inline-flex; padding: 3px; border-radius: 9px; background: var(--soft); }
        .seg button { height: 26px; padding: 0 13px; border-radius: 7px; opacity: 0.8; white-space: nowrap; }
        .seg button:hover { opacity: 1; }
        .seg button.on { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 16%, transparent); }
        .gap { flex: 1 1 0; }
        .size { flex: 0 0 auto; opacity: 0.8; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .size.full { opacity: 1; color: var(--hot); }
        .save { flex: 0 0 auto; height: 32px; padding: 0 17px; border-radius: 9px; font-weight: 600; background: var(--hot); color: #17120b; }
        .save:disabled { background: var(--soft); color: inherit; }
        .ico { flex: 0 0 auto; width: 32px; height: 32px; border-radius: 8px; display: grid; place-items: center; opacity: 0.7; }
        .ico:hover { opacity: 1; background: var(--soft); }
        .body { flex: 1 1 auto; min-height: 0; display: flex; }
        .left { flex: 0 0 var(--left, 40%); min-width: 252px; max-width: calc(100% - 330px); display: flex; flex-direction: column; container-type: inline-size; }
        /* (a line to drag, wider for the mouse than it looks) */
        .split { position: relative; z-index: 3; flex: 0 0 9px; touch-action: none; outline: none; } .split::before { content: ''; position: absolute; background: var(--line); } .split:is(:hover, :focus-visible, .on)::before { background: var(--hot); }
        .split.side { margin: 0 -4px; cursor: col-resize; } .split.side::before { inset: 0 4px; } .split.level { margin: -2px 0; cursor: row-resize; } .split.level::before { inset: 4px 0; } .split.level:is(:hover, :focus-visible, .on)::before { inset: 3px 0; }
        .tools { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 4px; padding: 10px 12px 4px 16px; }
        .only { flex: 0 0 auto; height: 28px; padding: 0 10px; border-radius: 8px; font-size: 13px; opacity: 0.82; } .only:hover { opacity: 1; background: var(--soft); } .only[aria-pressed="true"] { opacity: 1; background: color-mix(in srgb, var(--hot) 24%, transparent); }
        .find { flex: 1 1 130px; margin-right: 4px; min-width: 0; height: 32px; padding: 0 11px; border: 1px solid transparent; border-radius: 8px; background: var(--soft); outline: none; }
        .find:focus, .title:focus, .where :is(select, input):focus { border-color: var(--hot); }
        .find::placeholder { color: inherit; opacity: 0.75; }
        .add { flex: 0 0 auto; height: 32px; padding: 0 12px; border-radius: 8px; opacity: 0.8; }
        .add:hover { opacity: 1; background: var(--soft); }
        .list { position: relative; contain: strict; flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 4px 8px 12px; }
        .row { position: relative; display: grid; grid-template-columns: 18px 32px minmax(0, 1fr) 72px 44px; align-items: center; gap: 8px; min-height: 36px; padding: 0 10px 0 4px; border-radius: 9px; }
        .row.in { margin-left: 14px; }
        .row:hover, .row:focus-within { background: var(--soft); }
        .row.cur { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 13%, transparent); }
        .row.sel { background: color-mix(in srgb, var(--hot) 20%, transparent); }
        .row.off .name, .row.off .tok { opacity: 0.72; }
        .grip { height: 28px; display: grid; place-items: center; cursor: grab; opacity: 0; font-size: 12px; touch-action: none; }
        .row:hover .grip, .row.cur .grip { opacity: 0.45; }
        .grip:hover { opacity: 1 !important; }
        .sw { position: relative; width: 30px; height: 17px; border-radius: 9px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 22%, transparent); }
        .sw::after { content: ''; position: absolute; left: 2px; top: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--SmartThemeBodyColor, #e8ebf0); transition: transform 90ms ease; }
        .sw[aria-checked="true"] { background: var(--hot); }
        .sw[aria-checked="true"]::after { transform: translateX(13px); background: #fff; }
        .name { min-width: 0; height: 34px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rowname { flex: 1 1 auto; min-width: 0; height: 28px; margin-left: -9px; padding: 0 8px; border: 1px solid var(--hot); border-radius: 7px; background: var(--soft); outline: none; }
        .bar { height: 5px; border-radius: 3px; overflow: hidden; }
        .bar i { display: block; height: 100%; min-width: 2px; border-radius: 3px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 42%, transparent); }
        .row.cur .bar i { background: var(--hot); }
        .tok { text-align: right; font-size: 12.5px; opacity: 0.8; font-variant-numeric: tabular-nums; }
        .sec { display: flex; align-items: center; gap: 4px; min-height: 34px; margin-top: 5px; padding-right: 10px; font-size: 13px; }
        .sec .fold { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 9px; height: 30px; padding: 0 7px; border-radius: 8px; opacity: 0.75; text-align: left; }
        .sec .fold:hover { opacity: 1; background: var(--soft); }
        .sec .fold span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
        .sec .fold small { opacity: 0.8; font-size: 12px; }
        .sec i.dot { flex: 0 0 8px; height: 8px; border-radius: 50%; }
        .sec i.fa-solid { width: 10px; font-size: 10px; }
        .sec .ico { width: 26px; height: 26px; opacity: 0; }
        .sec:hover .ico, .sec .ico:focus-visible { opacity: 0.7; }
        .sec input { flex: 1 1 auto; min-width: 0; height: 28px; padding: 0 8px; border: 1px solid var(--hot); border-radius: 7px; background: var(--soft); outline: none; }
        .drop { position: absolute; left: 10px; right: 10px; height: 2px; border-radius: 1px; background: var(--hot); pointer-events: none; z-index: 2; }
        .many { flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 2px; padding: 8px 10px; border-top: 1px solid var(--line); }
        .many span { margin-right: auto; padding-left: 6px; opacity: 0.75; }
        .many button { height: 28px; padding: 0 9px; border-radius: 7px; }
        .many button:hover { background: var(--soft); }
        .pane { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; container: pane / inline-size; }
        .ptop { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; padding: 10px 12px 4px 16px; }
        .title { flex: 1 1 auto; min-width: 0; height: 32px; padding: 0 9px; margin-left: -9px; border: 1px solid transparent; border-radius: 8px; background: none; font-weight: 600; outline: none; }
        .title:not(:read-only):hover { background: var(--soft); }
        .who { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 0 12px 6px 16px; font-size: 13px; }
        .who .seg { padding: 2px; } .who .seg button { height: 24px; padding: 0 10px; } .who label { display: inline-flex; align-items: center; gap: 7px; } .who input { width: 40px; height: 28px; padding: 0 7px; appearance: textfield; text-align: center; border: 1px solid var(--line); border-radius: 7px; background: var(--soft); outline: none; } .who input:focus { border-color: var(--hot); } .who input::-webkit-inner-spin-button { appearance: none; margin: 0; }
        .how { flex: 0 1 auto; min-width: 0; height: 28px; padding: 0 10px; border-radius: 8px; opacity: 0.82; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .how:hover, .how.on { opacity: 1; background: var(--soft); }
        .where { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 10px 16px; padding: 8px 16px 12px; font-size: 13px; }
        .where label { display: inline-flex; align-items: center; gap: 8px; }
        .where :is(select, input:not([type=checkbox])) { height: 29px; padding: 0 8px; border: 1px solid var(--line); border-radius: 7px; background: var(--soft); outline: none; }
        .where option { background: var(--SmartThemeBlurTintColor, #1f232c); }
        .where input[type=number] { width: 66px; }
        .where input[type=checkbox] { accent-color: var(--hot); margin: 0; }
        .where .kinds { flex: 1 0 100%; display: flex; flex-wrap: wrap; gap: 6px 14px; }
        .note { flex: 0 0 auto; padding: 4px 16px 8px; opacity: 0.72; font-size: 13px; }
        .note button { color: var(--hot); } .note:has(button) { opacity: 1; } .note div { display: flex; flex-wrap: wrap; gap: 4px 12px; }
        .text { flex: 1 1 0; min-height: 0; padding: 4px 10px 10px; } /* (what is left: its own length must not push the regexes away) */
        .read, .sent, .changes { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px 16px 18px; }
        .read pre, .block pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; user-select: text; }
        .block { padding: 10px 0 14px; border-bottom: 1px solid var(--line); }
        .block:last-child { border-bottom: 0; }
        .block > b { display: flex; gap: 10px; margin-bottom: 6px; font-size: 13px; }
        .block > b small, .block summary small { opacity: 0.8; font-weight: 400; font-size: 12.5px; }
        .block.cur > b { color: var(--hot); } .block.cur > b small { opacity: 1; }
        .block summary { cursor: pointer; opacity: 0.8; }
        .msg { margin-top: 10px; } .msg small { opacity: 0.8; }
        .snt-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 2px 0 12px; font-size: 13px; opacity: 0.92; } .snt-seg { display: inline-flex; padding: 3px; border-radius: 10px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 7%, transparent); } .snt-seg button { padding: 4px 11px; border-radius: 8px; } .snt-seg button[aria-pressed="true"] { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 16%, transparent); }
        .snt-note { margin: 0 0 12px; padding: 8px 12px; border-radius: 9px; background: color-mix(in srgb, var(--hot) 14%, transparent); }
        .snt-m, .snt-chat { margin: 0 0 9px; border: 1px solid var(--line); border-radius: 10px; } .snt-m { --who: #8fa8cf; border-left: 4px solid var(--who); } .snt-m[data-role="user"] { --who: var(--hot); } .snt-m[data-role="assistant"] { --who: #5fb8a4; } .snt-m[data-role="tool"] { --who: #999; }
        .snt-m > b { display: flex; justify-content: space-between; gap: 12px; padding: 7px 13px 2px; color: color-mix(in srgb, var(--who) 38%, var(--SmartThemeBodyColor, #e8ebf0)); font-size: 13px; } .snt-m > b small, .snt-n small { flex: 0 0 auto; margin-left: auto; color: var(--SmartThemeBodyColor, #e8ebf0); font-weight: 400; font-size: 12.5px; opacity: 0.8; }
        .snt-p { padding: 6px 13px 10px; } .snt-p + .snt-p, .snt-p + [data-id="chatHistory"], [data-id="chatHistory"] + .snt-p { border-top: 1px dashed var(--line); } .snt-p.cur { box-shadow: inset 0 0 0 1px var(--hot); border-radius: 7px; } .snt-n { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; margin-bottom: 3px; font-weight: 600; font-size: 13px; } .snt-n em { font-style: normal; font-weight: 400; color: color-mix(in srgb, var(--hot) 62%, var(--SmartThemeBodyColor, #e8ebf0)); } .snt-more { margin-bottom: 4px; font-size: 12.5px; opacity: 0.8; }
        .snt-p pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; user-select: text; } .snt-p pre.cut { max-height: 6em; overflow: hidden; mask-image: linear-gradient(#000 60%, transparent); } .snt-all { margin-top: 3px; font-size: 12.5px; text-decoration: underline; text-underline-offset: 3px; opacity: 0.85; } .snt-chat summary { padding: 9px 13px; cursor: pointer; } .snt-chat summary small { opacity: 0.8; } .snt-chat[open] { padding: 0 10px 4px; } .snt-chat[open] summary { padding: 9px 3px; } .snt-m .snt-chat { margin: 8px 13px; }
        .change { display: flex; gap: 12px; width: 100%; min-height: 34px; align-items: center; padding: 0 10px; border-radius: 8px; text-align: left; }
        .change:not(:disabled):hover { background: var(--soft); }
        .change:disabled { opacity: 1; }
        .change span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .change small { opacity: 0.8; }
        .empty { margin: auto; padding: 24px; text-align: center; opacity: 0.8; }
        .box { position: relative; flex: 1 1 auto; min-width: 0; }
        .menu { position: fixed; z-index: 5; pointer-events: auto; min-width: 216px; max-width: 330px; max-height: min(480px, calc(100vh - 24px)); overflow-y: auto; padding: 6px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 11px; background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000)); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5); }
        .item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 32px; padding: 0 11px; border-radius: 7px; text-align: left; }
        .item:hover:not(:disabled), .item:focus-visible { background: var(--soft); }
        .item span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .item small { opacity: 0.8; } .item i { color: var(--hot); font-size: 12px; }
        .menu hr { border: 0; border-top: 1px solid var(--line); margin: 5px 8px; }
        .menu p { margin: 4px 11px; font-size: 12.5px; opacity: 0.8; }
        .toast { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); max-width: calc(100% - 40px); display: flex; align-items: center; gap: 14px; padding: 9px 16px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 10px; background: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 94%, #fff)); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); z-index: 4; }
        .toast button { color: var(--hot); font-weight: 600; }
        @container (max-width: 760px) {
            .body:not(.graphed) { flex-direction: column; } .left { flex: 0 0 44%; min-width: 0; max-width: none; border-bottom: 1px solid var(--line); } .split.side { display: none; }
            .size { display: none; } .head { gap: 8px; padding-left: 12px; } .seg button { padding: 0 9px; }
        }
        @container (max-width: 350px) { .find { flex-basis: 100%; margin: 0; } .tools .add { margin-left: auto; } .row { grid-template-columns: 18px 32px minmax(0, 1fr) 44px; } .row .bar { display: none; } }
        @media (max-width: 700px) { .backdrop { padding: 0; } .win { border: 0; border-radius: 0; } }
        @media (prefers-reduced-motion: reduce) { .sw::after { transition: none; } }
    `;

    // ---- State ----
    let on = false, readOnly = false;
    let host = null, root = null, ui = null;
    let isOpen = false, view = 'list', current = '', side = 'text';  // side: what is beside the list: text | changes | regex
    let mgr = null, presetName = '', query = '', howOpen = false;
    let sections = [], groupState = null, folded = new Set();       // folded: headings the preset has as empty prompts
    let picked = new Set(), many = false, lastPicked = '';
    let undo = [], redo = [], typedFor = '', graphFrom = null, leftAs = ''; // leftAs: the prompts as the window left them
    let ed = null, edFor = null, edOf = '', edJob = 0; // edFor: null means draw the text anew; edOf: whose text it holds
    let naming = '';                                                // what is being named in the list: a section, or "p:" and the id of a prompt
    let byMenuKey = false;                                          // the menu that comes is asked for with a key
    let copying = null, held = '';                                  // copying: prompts the menu copies; held: what was copied last here (the menu can't read the clipboard)
    let drag = null, menuFrom = null, returnTo = null, pressed = false, drawLater = false, sentMark = '';
    let sm = null, oddNow = new Map();                              // moving things in "What is sent" (page/sentmove.js), and which prompts aren't sent as they stand in the list
    let rx = null, vs = null, versNow = {};                         // the regexes of the preset (page/promptregex.js), the versions of its prompts (page/promptversions.js)
    let peeked = null, menuAt = null, menuBack = null, typedOver = null, outside = false, saidThere = false; // peeked: the text of a version that is only looked at; typedOver: the prompt before it was typed in; outside: SillyTavern's own list asked
    let saveTimer = 0, countTimer = 0, regexTimer = 0, toastTimer = 0, drawTimer = 0, sentTimer = 0, cursorTimer = 0;
    const offs = [];
    const FIT_KEY = 'stdesk-pe';
    let fit = {};                                                   // { big: the whole page, left: how wide the list is, regex: how high the regexes are (0 to 1), texts: the regexes with their texts }
    try { const f = JSON.parse(localStorage.getItem(FIT_KEY) || '{}'); if (f && typeof f === 'object' && !Array.isArray(f)) fit = f; } catch { /* as it comes */ }
    let only = ''; const stays = new Set();                         // only: 'on' | 'changed'; stays: what was in it since (switched off, a prompt doesn't jump away)

    // ---- Panel list (Batch 52: our finished list directly inside SillyTavern's Presets panel) ----
    const PANEL_PART = 'promptlist', HIDE_STYLE_ID = 'stdesk-promptlist-hide';
    const PANEL_LOOK = `
        :host { all: initial; display: block; width: 100%; max-width: 100%; margin: 6px 0; font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 13.5px; line-height: 1.35; color: var(--SmartThemeBodyColor, #e8ebf0); --line: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, transparent); --soft: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); --hot: var(--SmartThemeQuoteColor, #e18a24); --solid: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000)); }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input, select { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        button:disabled { opacity: 0.42; cursor: default; }
        .tb { position: sticky; top: 0; z-index: 12; container-type: scroll-state; display: flex; align-items: center; gap: 4px; padding: 6px 0 6px; background: var(--solid); }
        @container scroll-state(stuck: top) { .tb { box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32), 0 -16px 0 0 var(--solid); } }
        .find { flex: 1 1 90px; min-width: 0; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--soft); outline: none; font-size: 13px; }
        .find:focus { border-color: var(--hot); }
        .find::placeholder { color: inherit; opacity: 0.72; }
        .only { flex: 0 0 auto; height: 28px; padding: 0 8px; border-radius: 7px; font-size: 12.5px; opacity: 0.85; white-space: nowrap; }
        .only:hover { opacity: 1; background: var(--soft); }
        .only[aria-pressed="true"] { opacity: 1; font-weight: 600; background: color-mix(in srgb, var(--hot) 24%, transparent); border: 1px solid color-mix(in srgb, var(--hot) 55%, transparent); }
        .add { flex: 0 0 auto; height: 28px; padding: 0 8px; border-radius: 7px; font-size: 12.5px; opacity: 0.88; white-space: nowrap; }
        .add:hover { opacity: 1; background: var(--soft); }
        .ico { flex: 0 0 auto; width: 28px; height: 28px; border-radius: 7px; display: grid; place-items: center; opacity: 0.78; }
        .ico:hover, .ico:focus-visible, .ico[aria-expanded="true"] { opacity: 1; background: var(--soft); }
        .list { position: relative; contain: layout style; display: flex; flex-direction: column; gap: 1px; padding: 2px 0 6px; min-height: 40px; }
        .row { position: relative; display: flex; align-items: center; gap: 5px; min-height: 34px; padding: 0 6px 0 2px; border-radius: 8px; min-width: 0; scroll-margin-top: 48px; scroll-margin-bottom: 56px; }
        .list.compact .row { min-height: 26px; font-size: 12.5px; }
        .row.in { margin-left: 14px; }
        .row:hover, .row:focus-within, .row.menu-open { background: var(--soft); }
        .row.cur { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 13%, transparent); }
        .row.sel { background: color-mix(in srgb, var(--hot) 20%, transparent); outline: 1px solid color-mix(in srgb, var(--hot) 55%, transparent); outline-offset: -1px; }
        .row.off .name, .row.off .tok { opacity: 0.72; }
        .row.flash { box-shadow: 0 0 0 2px var(--hot); }
        .grip { flex: 0 0 12px; width: 12px; height: 26px; display: grid; place-items: center; cursor: grab; opacity: 0; font-size: 11px; touch-action: none; }
        .row:is(:hover, .cur, :focus-within, .menu-open) .grip { opacity: 0.48; }
        .grip:hover { opacity: 1 !important; }
        .sw { position: relative; flex: 0 0 30px; width: 30px; height: 17px; border-radius: 9px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 24%, transparent); }
        .sw::after { content: ''; position: absolute; left: 2px; top: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--SmartThemeBodyColor, #e8ebf0); transition: transform 90ms ease; }
        .sw[aria-checked="true"] { background: var(--hot); }
        .sw[aria-checked="true"]::after { transform: translateX(13px); background: #fff; }
        .sw.ext-locked { opacity: 0.48; cursor: not-allowed; }
        .name { flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 2px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .list.compact .name { height: 24px; }
        .rowname { flex: 1 1 auto; min-width: 0; height: 26px; padding: 0 6px; border: 1px solid var(--hot); border-radius: 6px; background: var(--soft); outline: none; }
        .acts { display: none; flex: 0 0 auto; align-items: center; gap: 3px; }
        .row:is(:hover, .cur, :focus-within, .menu-open) .acts { display: inline-flex; }
        .act { flex: 0 0 auto; height: 23px; min-width: 24px; padding: 0 5px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; font-size: 11.5px; font-variant-numeric: tabular-nums; white-space: nowrap; background: var(--soft); color: inherit; opacity: 0.88; border: 1px solid transparent; }
        .act:hover, .act:focus-visible, .act[aria-expanded="true"] { opacity: 1; border-color: var(--line); background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 15%, transparent); }
        .act.has { opacity: 1; background: color-mix(in srgb, var(--hot) 24%, transparent); border-color: color-mix(in srgb, var(--hot) 62%, transparent); font-weight: 600; }
        .act i { font-size: 11px; }
        .tok { flex: 0 0 auto; min-width: 34px; text-align: right; font-size: 12.5px; opacity: 0.8; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .odd { flex: 0 0 auto; color: var(--hot); font-size: 11px; padding: 0 3px; }
        .sec { display: flex; align-items: center; gap: 4px; min-height: 32px; margin-top: 4px; padding-right: 4px; font-size: 13px; min-width: 0; }
        .sec .fold { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 6px; border-radius: 7px; opacity: 0.84; text-align: left; white-space: nowrap; }
        .sec .fold:hover, .sec .fold:focus-visible { opacity: 1; background: var(--soft); }
        .sec .fold span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
        .sec .fold small { flex: 0 0 auto; opacity: 0.8; font-size: 12px; }
        .sec i.dot { flex: 0 0 8px; height: 8px; border-radius: 50%; }
        .sec i.fa-solid { flex: 0 0 10px; width: 10px; font-size: 10px; }
        .sec .ico { width: 26px; height: 26px; opacity: 0; }
        .sec:hover .ico, .sec:focus-within .ico, .sec .ico:focus-visible { opacity: 0.8; }
        .sec input { flex: 1 1 auto; min-width: 0; height: 26px; padding: 0 8px; border: 1px solid var(--hot); border-radius: 6px; background: var(--soft); outline: none; }
        .drop { position: absolute; left: 4px; right: 4px; height: 2px; border-radius: 1px; background: var(--hot); pointer-events: none; z-index: 4; }
        .many { position: sticky; bottom: 0; z-index: 12; display: flex; align-items: center; flex-wrap: wrap; gap: 3px; margin-top: 4px; padding: 7px 8px; border: 1px solid var(--line); border-radius: 9px; background: var(--solid); box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.3); }
        .many span { margin-right: auto; font-size: 12.5px; opacity: 0.85; }
        .many button { height: 26px; padding: 0 8px; border-radius: 6px; font-size: 12.5px; }
        .many button:hover { background: var(--soft); }
        .empty { padding: 18px 8px; text-align: center; opacity: 0.78; font-size: 13px; }
        @media (prefers-reduced-motion: reduce) { .sw::after { transition: none; } }
    `;
    let panelHost = null, panelRoot = null, panelUi = null, panelOvHost = null, panelOvRoot = null, hideStyle = null;
    let panelActive = false, panelCur = '', panelOnly = '', panelQuery = '';
    const panelStays = new Set();
    let panelPicked = new Set(), panelMany = false, panelLastPicked = '', panelNaming = '';
    let panelDrag = null, panelPressed = false, panelDrawLater = false;
    let panelRows = [], panelItems = [];
    let panelMenuFrom = null, panelMenuAt = null, panelMenuBack = null, panelMenuRowId = '';
    let panelToastTimer = 0, panelDrawTimer = 0, panelWarmTimer = 0, hiddenRenderTimer = 0, panelInitTimer = 0, panelStEvTimer = 0;
    let panelSwapping = false, panelByMenuKey = false;
    let panelExtLocks = new Map(), panelMountObs = null, panelExtObs = null;
    let origMgrRender = null, origMgrRenderHost = null, inOurCount = false, panelLoading = false, rxRetrying = false;
    const panelOffs = [], panelKept = new WeakMap(), panelLastRow = new Map();
    const panelShown = () => on && panelActive && !isOpen;
    const uiCur = () => (isOpen ? ui : panelUi);
    const curId = () => (isOpen ? current : panelCur);
    const setCurId = id => { if (isOpen) current = id; else panelCur = id; };
    const pickedSet = () => (isOpen ? picked : panelPicked);
    const setPickedSet = s => { if (isOpen) picked = s; else panelPicked = s; };
    const manyOn = () => (isOpen ? many : panelMany);
    const setManyOn = v => { if (isOpen) many = v; else panelMany = v; };
    const namingNow = () => (isOpen ? naming : panelNaming);
    const setNamingNow = v => { if (isOpen) naming = v; else panelNaming = v; };

    const el = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const btn = (cls, text, guide, run, title) => { const b = el('button', cls, text); b.type = 'button'; b.dataset.guide = guide; if (title) { b.title = title; b.setAttribute('aria-label', title); } if (run) b.addEventListener('click', run); return b; };
    const hint = id => LK?.keyHint(id) || '', typer = LK?.makeTyper();
    const icon = name => { const i = el('i', `fa-solid ${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
    const ctx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const presetManager = () => ctx()?.getPresetManager?.('openai');
    const nameNow = () => String(presetManager()?.getSelectedPresetName?.() || '').trim() || 'Default';
    const store = async (op, ...args) => { try { return await window.__stDesktopPlus?.promptmgr?.(op, ...args); } catch { return null; } };
    const clone = x => JSON.parse(JSON.stringify(x ?? null));

    // ---- How the window fits ----
    function keepFit(more) { fit = { ...fit, ...more }; try { localStorage.setItem(FIT_KEY, JSON.stringify(fit)); } catch { /* until the page is loaded again */ } fitNow(); }
    function fitNow() {
        if (!ui) return;
        const share = (node, name, v) => { if (v > 0 && v < 1) node.style.setProperty(name, `${(v * 100).toFixed(2)}%`); else node.style.removeProperty(name); };
        ui.win.classList.toggle('big', !!fit.big); share(ui.body, '--left', fit.left); share(ui.pane, '--rxh', fit.regex);
        ui.full.title = fit.big ? 'Smaller window' : 'The whole page'; ui.full.setAttribute('aria-label', ui.full.title); ui.full.firstChild.className = `fa-solid ${fit.big ? 'fa-compress' : 'fa-expand'}`;
    }
    // A line between two parts (W3C: window splitter): drag it, or the arrow keys; clicked twice it is as it came.
    // part(): the part before it, in(): what both stand in; top(v): what is dragged to
    function splitter(cls, key, words, part, inside, [least, most], top = v => v) {
        const n = el('div', `split ${cls}`), side = cls === 'side', long = r => (side ? r.width : r.height), all = () => long(inside().getBoundingClientRect()) || 1, now = () => long(part().getBoundingClientRect()) / all();
        const to = v => { fit[key] = v === null ? undefined : top(Math.min(most, Math.max(least, v))); fitNow(); tell(); }, tell = () => { n.setAttribute('aria-valuenow', String(Math.round(now() * 100))); }, keep = () => keepFit({});
        let from = null;
        n.tabIndex = 0; n.dataset.guide = 'ui-plus-pe-split'; n.title = `${words}: drag it, double-click for the usual size`;
        for (const [k, v] of [['role', 'separator'], ['aria-label', words], ['aria-orientation', side ? 'vertical' : 'horizontal'], ['aria-valuemin', least * 100], ['aria-valuemax', most * 100]]) n.setAttribute(k, String(v));
        n.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); n.focus({ preventScroll: true }); from = { at: side ? e.clientX : e.clientY, was: now(), all: all(), id: e.pointerId }; n.classList.add('on'); try { n.setPointerCapture(e.pointerId); } catch { /* it goes on without */ } });
        n.addEventListener('pointermove', e => { if (!from || e.pointerId !== from.id) return; const by = (side ? e.clientX : e.clientY) - from.at; if (from.moved || Math.abs(by) > 2) { from.moved = true; to(from.was + by / from.all); } });
        const end = () => { if (!from) return; const moved = from.moved; from = null; n.classList.remove('on'); if (moved) keep(); };
        n.addEventListener('pointerup', end); n.addEventListener('pointercancel', end); n.addEventListener('lostpointercapture', end);
        n.addEventListener('dblclick', () => { to(null); keep(); });
        n.addEventListener('focus', tell);
        n.addEventListener('keydown', e => {
            const step = (e.shiftKey ? 80 : 20) / all(), v = { [side ? 'ArrowLeft' : 'ArrowUp']: now() - step, [side ? 'ArrowRight' : 'ArrowDown']: now() + step, Home: least, End: most }[e.key];
            if (v === undefined || e.ctrlKey || e.altKey || e.metaKey) return;
            e.preventDefault(); e.stopPropagation(); to(v); keep();
        });
        return n;
    }

    // ---- SillyTavern's prompts ----
    async function loadManager() {
        try { mgr = (await import('/scripts/openai.js')).promptManager || null; } catch { mgr = null; }
        return !!mgr?.serviceSettings;
    }
    const prompts = () => (Array.isArray(mgr?.serviceSettings?.prompts) ? mgr.serviceSettings.prompts : []);
    const order = () => { try { return (mgr?.activeCharacter && mgr.getPromptOrderForCharacter(mgr.activeCharacter)) || []; } catch { return []; } };
    const promptOf = id => prompts().find(p => p?.identifier === id) || null;
    const bodyOf = p => { // (an extension can keep long texts somewhere else)
        if (typeof p?.content === 'string' && p.content) return p.content;
        try { const v = window.NemoColdPrompts?.readBody?.(p); return typeof v === 'string' ? v : ''; } catch { return ''; }
    };
    const can = { toggle: p => mgr.isPromptToggleAllowed(p), edit: p => mgr.isPromptEditAllowed(p), remove: p => mgr.isPromptDeletionAllowed(p) };
    const rowsNow = () => { let counts = {}; try { counts = mgr?.tokenHandler?.getCounts?.() || {}; } catch { /* none yet */ } return R.listRows({ prompts: prompts(), order: order(), counts, can, text: bodyOf }); };
    function setOrder(next) { mgr.removePromptOrderForCharacter(mgr.activeCharacter); mgr.addPromptOrderForCharacter(mgr.activeCharacter, next); }

    function flushHiddenList() {
        clearTimeout(hiddenRenderTimer);
        hiddenRenderTimer = 0;
        if (!mgr || window.NemoPromptRendering || !owed) return;
        const run = () => {
            if (!mgr || isOpen || !owed) return;
            freeList();
        };
        if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 600 });
        else setTimeout(run, 80);
    }

    // Something changed: SillyTavern keeps it (as its own list does), counts again and draws its list.
    function changed({ typing = false } = {}) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flush, typing ? 400 : 0);
        clearTimeout(countTimer);
        countTimer = setTimeout(count, typing ? 1500 : 250);
        if (panelShown()) kit.ai?.refresh?.();
    }
    function flush() {
        clearTimeout(saveTimer); saveTimer = 0;
        if (!mgr) return;
        for (const id of ['main', 'nsfw', 'jailbreak']) { const p = promptOf(id); if (p) try { mgr.updateQuickEdit(id, p); } catch { /* it has no such field now */ } }
        try { Promise.resolve(mgr.saveServiceSettings()).catch(() => {}); } catch { /* it tells the user itself */ }
        kit.parts.presets?.check?.();
    }
    async function count() {
        clearTimeout(countTimer); countTimer = 0;
        if (!mgr) return;
        const heldForPanel = !isOpen && panelActive && !window.NemoPromptRendering;
        if (heldForPanel) holdList();
        inOurCount = true;
        try {
            if (window.NemoPromptRendering?.refresh) { await mgr.tryGenerate(); await window.NemoPromptRendering.refresh(); }
            else mgr.render(true);
        } catch { /* the sizes stay as they were */ }
        finally { inOurCount = false; }
        if (heldForPanel) {
            clearTimeout(hiddenRenderTimer);
            hiddenRenderTimer = setTimeout(flushHiddenList, 450);
        }
    }

    function releaseHoldQuietly() {
        clearTimeout(hiddenRenderTimer);
        hiddenRenderTimer = 0;
        if (!resting) return;
        const m = resting.mgr, own = resting.own; resting = null; owed = false;
        DRAWN.forEach((k, i) => { if (own[i]) Object.defineProperty(m, k, own[i]); else delete m[k]; });
    }
    // Wrap mgr.render so external callers (chat-toggle-groups, ST-Copilot, SillyTavern itself)
    // immediately update our panel list without touching SillyTavern's source.
    function wrapMgrRender() {
        if (!mgr || typeof mgr.render !== 'function' || origMgrRenderHost === mgr) return;
        unwrapMgrRender();
        const desc = Object.getOwnPropertyDescriptor(mgr, 'render');
        origMgrRender = { mgr, desc };
        origMgrRenderHost = mgr;
        const base = mgr.render;
        mgr.render = function (...args) {
            if (!inOurCount) releaseHoldQuietly();
            const res = base.apply(this, args);
            if (!inOurCount && panelActive) drawPanelSoon(60);
            return res;
        };
    }
    function unwrapMgrRender() {
        if (!origMgrRender) return;
        const { mgr: m, desc } = origMgrRender;
        origMgrRender = null; origMgrRenderHost = null;
        if (desc) Object.defineProperty(m, 'render', desc); else delete m.render;
    }

    // SillyTavern draws its own list of prompts anew after each count (0.2 s with 170 prompts). Nobody sees
    // it below this window: it waits until the window closes. (Not with NemoPresetExt, which draws its own.)
    const DRAWN = ['renderPromptManager', 'renderPromptManagerListItems', 'makeDraggable'];
    let resting = null, owed = false;
    function holdList() {
        if (resting || !mgr || window.NemoPromptRendering || DRAWN.some(k => typeof mgr[k] !== 'function')) return;
        resting = { mgr, own: DRAWN.map(k => Object.getOwnPropertyDescriptor(mgr, k)) };
        for (const k of DRAWN) mgr[k] = k === 'makeDraggable' ? () => { owed = true; } : async () => { owed = true; };
    }
    function freeList() {
        if (!resting) return;
        const m = resting.mgr, own = resting.own; resting = null;
        DRAWN.forEach((k, i) => { if (own[i]) Object.defineProperty(m, k, own[i]); else delete m[k]; });
        if (!owed) return;
        const run = () => { if (resting || !owed) return; owed = false; try { m.render(false); } catch { /* UI only */ } }; // (open again: it still waits)
        if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 300 }); else setTimeout(run, 50);
    }

    // ---- Undo: the whole list as it was ----
    const shotNow = () => ({ preset: presetName, prompts: clone(prompts()), order: clone(order()), sections: clone(sections), regex: rx?.shot(), versions: vs?.shot(), moves: rx?.pending(), current }); // (the list of regexes is never changed in place)
    const markNow = () => JSON.stringify([prompts(), order(), rx?.shot(), vs?.shot()]);
    function noUndo() { undo = []; redo = []; typedFor = ''; }
    function remember(from = shotNow()) { undo.push(from); if (undo.length > MAX_UNDO) undo.shift(); redo = []; typedFor = ''; hideToast(); }
    async function goBack(from, to) {
        const was = from.pop();
        if (!was || was.preset !== presetName || readOnly) return false;
        to.push(shotNow());
        prompts().splice(0, Infinity, ...was.prompts);
        setOrder(was.order); rx?.restore(was.regex, from === redo ? was.moves : null); vs?.restore(was.versions);
        if (JSON.stringify(was.sections) !== JSON.stringify(sections)) await keepSections(was.sections);
        if (was.gave) { if (from === undo) rx?.disallow(); else rx?.allow(); to.at(-1).gave = true; } // (a paste had its regexes allowed)
        typedFor = ''; edFor = null; if (ui) delete ui.where.dataset.id;
        if (isOpen) current = promptOf(current) ? current : was.current;
        else panelCur = promptOf(panelCur) ? panelCur : was.current;
        changed();
        if (isOpen) draw(); else drawPanel();
        hideToast(); keepCursor();
        return true;
    }
    // Regexes followed these moves: every later step gets them as they were after the moves before it, so that one step
    // back never leaves prompts and regexes in different orders.
    function along(moves) {
        const X = window.__stDesktopPromptRegex;
        undo.forEach((u, k) => {
            const before = moves.filter(m => undo.indexOf(m.step) < k), l = u.regex?.list;
            if (!before.length || !Array.isArray(l)) return;
            const r = X.followAll(l, X.linksIn({ [X.LINKS]: u.regex.ours }, l, u.prompts), before);
            if (r.moved.length) u.regex = { ...u.regex, list: r.scripts };
        });
        changed();
        if (!isOpen) { leftAs = markNow(); return; }
        drawSoon();
        if (!pressed && view === 'list') drawPane();
    }
    const undoLast = () => goBack(undo, redo), redoLast = () => goBack(redo, undo);
    // One change with its own undo step. what: the words of the notice (none: no notice); more: its buttons (none: Undo).
    function act(run, what, more = true) {
        if (readOnly) { say('This SillyTavern can only be read here.'); return false; }
        const was = shotNow();
        if (run() === false) return false;
        remember(was); changed();
        if (isOpen) draw(); else if (panelActive) drawPanel();
        keepCursor();
        if (what) say(what, more);
        return true;
    }

    // ---- Sections (the same as in SillyTavern's list and the frames of the graph) ----
    async function loadSections() {
        const name = presetName, r = await store('loadGroups', name);
        if (name !== presetName) return;
        groupState = r?.state || { compact: false, showCheckboxes: false, sections: [] };
        sections = Array.isArray(groupState.sections) ? groupState.sections : [];
    }
    async function keepSections(next) {
        sections = next;
        groupState = { ...(groupState || {}), sections };
        await store('saveGroups', presetName, groupState);
        kit.parts.promptmgr?.reloadGroups?.(false);
        if (panelActive) drawPanel();
    }
    function autoSections() {
        const taken = new Set(sections.flatMap(s => s.promptIds));
        return (OPS?.detectAutoSections(prompts(), order()) || []).map(s => ({ ...s, promptIds: s.promptIds.filter(id => !taken.has(id)), collapsed: folded.has(s.id) })).filter(s => s.promptIds.length > 1);
    }

    // ---- What one can do with prompts ----
    const idsFor = id => { const pk = pickedSet(); return (pk.size > 1 && pk.has(id) ? order().map(o => o.identifier).filter(x => pk.has(x)) : [id]); };
    // For a key: those that are chosen, else the one with the cursor
    const forKeys = at => { const pk = pickedSet(), all = order().map(o => o.identifier).filter(x => pk.has(x)); return all.length ? all : [at]; };
    const some = ids => (ids.length === 1 ? `“${R.plainName(promptOf(ids[0]))}”` : `${ids.length} prompts`);
    function toggle(ids, to) {
        // Respect extension-owned locks (e.g. SillyTavern-WhiteLotus) in panel list
        if (panelExtLocks.size) {
            const lockedIds = ids.filter(id => panelExtLocks.has(id));
            if (lockedIds.length === ids.length) {
                triggerExtLocked(lockedIds[0]);
                return;
            }
            if (lockedIds.length) ids = ids.filter(id => !panelExtLocks.has(id));
        }
        act(() => {
            const counts = mgr.tokenHandler?.getCounts?.() || {};
            let n = 0;
            for (const o of order()) {
                const p = promptOf(o.identifier);
                if (!ids.includes(o.identifier) || !p || !can.toggle(p)) continue;
                const next = to ?? !o.enabled;
                if (o.enabled !== next) { o.enabled = next; counts[o.identifier] = null; n++; }
            }
            return n > 0;
        });
    }
    function moveTo(ids, before, what = '') {
        const next = R.moveIds(order(), ids, before);
        if (next.map(o => o.identifier).join() === order().map(o => o.identifier).join()) return;
        const secs = R.sectionsAfterMove(sections, next, ids), other = JSON.stringify(secs) !== JSON.stringify(sections), was = clone(order());
        if (act(() => { setOrder(next); if (other) keepSections(secs); }, what)) rx?.follow(ids, was);
    }
    // From "What is sent": in the list, and out of the chat when it stood there
    function putInList(id, before, more) {
        const next = R.moveIds(order(), [id], before), secs = R.sectionsAfterMove(sections, next, [id]), other = JSON.stringify(secs) !== JSON.stringify(sections), was = clone(order());
        const ok = act(() => { if (more) Object.assign(promptOf(id), more); setOrder(next); if (other) keepSections(secs); }); if (ok) rx?.follow([id], was);
        return ok;
    }
    function step(ids, by) {
        const next = R.stepOrder(order(), ids, by, isOpen ? visibleIds() : panelVisibleIds()), was = clone(order());
        if (next && act(() => { setOrder(next); })) rx?.follow(ids, was);
    }
    function newPrompt() {
        const id = mgr.getUuidv4();
        if (!act(() => { mgr.addPrompt({ name: 'New prompt', role: 'system', content: '' }, id); insert(id); })) return;
        if (isOpen) { select(id); ui.title.focus(); ui.title.select(); }
        else { revealPanel(id); panelCur = id; startNaming(id); }
    }
    // (after the chosen one; SillyTavern itself puts it at the top and switches it off)
    function insert(id, after = curId(), enabled = true) {
        const list = order(), i = list.findIndex(o => o.identifier === after);
        list.splice(i < 0 ? list.length : i + 1, 0, { identifier: id, enabled });
    }
    function takeOut(ids, forGood, word = 'deleted') {
        ids = ids.filter(id => promptOf(id) && can.remove(promptOf(id)));
        if (!ids.length) { say('SillyTavern needs these. They can be switched off.'); return; }
        const pk = pickedSet(), cur = curId(), stay = forGood ? rx?.staying(ids) || 0 : 0, its = ids.length === 1 ? 'Its' : 'Their', along = forGood ? rx?.deleting(ids) : null, n = along?.count || 0, theirs = forGood ? vs?.deleted(ids) : null;
        const what = `${some(ids)} ${n ? `and ${its.toLowerCase()} ${n === 1 ? 'regex' : `${n} regexes`} ` : ''}${forGood ? word : 'taken out'}.${stay ? ` ${n ? `${stay} more ${stay === 1 ? 'stays, old messages may need it' : 'stay, old messages may need them'}` : `${its} ${stay === 1 ? 'regex stays, old messages need it' : `${stay} regexes stay, old messages need them`}`}.` : ''}${theirs?.words || ''}`, visible = isOpen ? visibleIds() : panelVisibleIds(), at = visible.indexOf(ids[0]);
        act(() => {
            theirs?.run();
            for (const id of ids) {
                const p = promptOf(id);
                mgr.detachPrompt(p, mgr.activeCharacter);
                if (forGood) prompts().splice(prompts().indexOf(p), 1);
                pk.delete(id);
            }
            if (ids.includes(cur)) setCurId(visible.slice(at).find(id => !ids.includes(id)) || visible.slice(0, at).pop() || 'main');
            along?.run();
        }, what, n ? [['Undo', undoLast], ['Keep regexes', () => { if (along.keep()) { changed(); if (isOpen) draw(); else drawPanel(); say(`${its} ${n === 1 ? 'regex stays' : `${n} regexes stay`}.`, true); } }]] : true);
    }
    // Each below its own, or all of them before another one (dragged with Ctrl)
    function duplicate(which, before) {
        const ids = [].concat(which).filter(id => promptOf(id) && !promptOf(id).marker), made = [];
        if (!ids.length) return;
        if (!act(() => {
            setCurId(ids[0]);
            for (const id of ids) {
                const p = promptOf(id), to = mgr.getUuidv4();
                prompts().push({ ...clone(p), content: bodyOf(p), identifier: to, name: `${R.plainName(p)} (copy)`, system_prompt: false, marker: false }); insert(to, id, order().some(o => o.identifier === id && o.enabled !== false)); rx?.doubled(id, to); made.push(to);
            }
            if (before !== undefined) setOrder(R.moveIds(order(), made, before));
            intoSections(made);
        }, (outside || !isOpen) && (ids.length === 1 ? `“${R.plainName(promptOf(ids[0]))}” duplicated.` : `${ids.length} prompts duplicated.`))) return;
        chosenNow(made);
    }
    // (new ones between two of a section belong to it)
    function intoSections(ids) { const secs = R.sectionsAfterMove(sections, order(), ids); if (JSON.stringify(secs) !== JSON.stringify(sections)) keepSections(secs); }
    // Its row can be seen: the search ends, its section unfolds
    function reveal(id) {
        if (!isOpen) { revealPanel(id); return; }
        if (rowEl(id)) return;
        allRows();
        const inAuto = autoSections().find(s => s.collapsed && s.promptIds.includes(id)), inOwn = sections.find(s => s.collapsed && s.promptIds.includes(id));
        if (inAuto) folded.delete(inAuto.id);
        if (inOwn) keepSections(sections.map(s => (s === inOwn ? { ...s, collapsed: false } : s)));
        drawList();
    }
    function chosenNow(ids) {
        reveal(ids[0]);
        setPickedSet(new Set(ids.length > 1 ? ids : []));
        setManyOn(false);
        if (isOpen) select(ids[0]);
        else { panelCur = ids[0]; drawPanel(); }
        toList();
    }
    // Nothing has the cursor any more (its row is gone): the row that is shown gets it, or the next key goes nowhere
    function keepCursor() {
        clearTimeout(cursorTimer);
        cursorTimer = setTimeout(() => {
            if (isOpen && view !== 'graph' && !naming && !pressed && ui.menu.hidden && !root.activeElement && (document.activeElement === document.body || document.activeElement === host)) toList();
            else if (panelShown() && !panelNaming && !panelPressed && panelUi?.menu.hidden && !panelRoot?.activeElement && document.activeElement === panelHost) toList();
        }, 40);
    }
    // The row that is shown gets the cursor
    function toList() {
        if (isOpen) (rowEl(current)?.querySelector('.name') || ui.win).focus({ preventScroll: true });
        else if (panelShown()) (panelRowEl(panelCur)?.querySelector('.name') || panelUi?.find)?.focus({ preventScroll: true });
    }

    // ---- The clipboard ----
    const clipMark = () => { try { let m = localStorage.getItem('stdesk-clip'); if (!m) localStorage.setItem('stdesk-clip', m = mgr.getUuidv4()); return m; } catch { return ''; } };
    const stateNow = () => ({ prompts: prompts(), order: order(), extensions: mgr.serviceSettings.extensions });
    function clipboardEvent(e) {
        const inModal = isOpen && view === 'list' && (copying || e.composedPath().includes(host) || document.activeElement === document.body);
        const inPanel = panelShown() && (copying || e.composedPath().includes(panelHost));
        if ((!inModal && !inPanel) || !PC || kit.parts.promptmgr?.getState?.().migrateOpen) return;
        const r = inModal ? root : panelRoot, u = inModal ? ui : panelUi;
        const n = r?.activeElement, at = n?.closest?.('.row')?.dataset.id;
        if (!copying && (namingNow() || typing(e) || !u?.menu.hidden)) return;
        if (e.type === 'paste') {
            if (inModal && n && n !== u.win && !u.list.contains(n)) return;
            if (inPanel && n && !u.list.contains(n)) return;
            const clip = PC.readClip(e.clipboardData?.getData(PC.TYPE), clipMark()), text = e.clipboardData?.getData('text/plain');
            if (!clip && !text?.trim()) return;
            e.preventDefault(); e.stopImmediatePropagation(); paste(clip, text);
            return;
        }
        // (marked text is copied as text)
        if (!copying && (!at || !(document.getSelection()?.isCollapsed ?? true))) return;
        const cut = e.type === 'cut' && !readOnly; let ids = copying || forKeys(at);
        if (cut) { ids = ids.filter(id => can.remove(promptOf(id)) && !promptOf(id).marker); if (!ids.length) { e.preventDefault(); say('SillyTavern needs these. They can be switched off.'); return; } }
        e.preventDefault(); e.stopImmediatePropagation();
        if (ids.some(id => promptOf(id)?.nemoPromptBody)) { vs?.withText(ids, () => { copying = ids; try { document.execCommand(cut ? 'cut' : 'copy'); } finally { copying = null; } }); return; } // (its text is fetched first)
        const c = PC.toClip(stateNow(), ids, { mark: clipMark(), text: bodyOf, nameOf: R.plainName, allowed: !!rx?.allowed() });
        if (!c) { say('SillyTavern fills this in: there is nothing to copy.'); return; }
        e.clipboardData.setData('text/plain', c.text); e.clipboardData.setData(PC.TYPE, held = c.data);
        if (cut) { takeOut(ids, true, 'cut'); toList(); } else say(c.n === 1 ? `“${R.plainName(promptOf(ids.find(id => !promptOf(id).marker)))}” copied.` : `${c.n} prompts copied.`);
    }
    function copyFromMenu(ids) { copying = ids; try { document.execCommand('copy'); } finally { copying = null; } }
    function paste(clip, text) {
        const pk = pickedSet(), chosen = order().map(o => o.identifier).filter(id => pk.has(id)), after = pk.size > 1 ? chosen.at(-1) : curId(), more = { after, newId: () => mgr.getUuidv4() };
        const quiet = !!clip && !clip.allowed && !!rx?.allowed(), r = clip ? PC.pastePrompts(stateNow(), clip, { ...more, quiet, fixed: p => !!window.__stDesktopPresetCame?.FIXED.has(p.identifier) }) : PC.pasteText(stateNow(), text, more);
        if (!r) return;
        const n = r.ids.length, says = !clip ? '' : `${n === 1 ? `“${R.plainName(r.prompts.find(p => p?.identifier === r.ids[0]))}” pasted` : `${n} prompts pasted`}${r.regexes ? `, with ${r.regexes === 1 ? 'a regex' : `${r.regexes} regexes`}` : ''}.${quiet && r.regexes ? ` ${r.regexes === 1 ? 'It is' : 'They are'} off, as where ${r.regexes === 1 ? 'it comes' : 'they come'} from.` : ''}`;
        if (!act(() => { prompts().splice(0, Infinity, ...r.prompts); setOrder(r.order); if (r.extensions !== mgr.serviceSettings.extensions) mgr.serviceSettings.extensions = r.extensions; intoSections(r.ids); }, says)) return;
        if (r.first && clip.allowed && rx && !rx.allowed()) { rx.allow(); undo.at(-1).gave = true; } // (it had none, so nobody said no to them: they work here as they did there; Undo takes that back)
        chosenNow(r.ids);
        if (!clip) startNaming(r.ids[0]);
    }
    function startNaming(id) {
        const p = promptOf(id);
        if (readOnly || !p) return;
        if (p.marker || !can.edit(p)) { say('SillyTavern fills this in, so its name stays.'); return; }
        pickedSet().clear(); reveal(id);
        if (isOpen) {
            if (!rowEl(id)) { select(id); ui.title.focus(); ui.title.select(); return; } // (it isn't in the list)
            naming = `p:${id}`; drawList();
        } else if (panelActive) {
            panelNaming = `p:${id}`; drawPanel();
        }
    }
    async function newSection(ids) {
        if (readOnly) return;
        const id = `sec_${Date.now().toString(36)}`, was = shotNow(), first = order().map(o => o.identifier).find(x => ids.includes(x));
        if (!first) return;
        remember(was); const before = was.order;
        // (a section is what stands together: the others come to the first one)
        const at = order().findIndex(o => o.identifier === first), after = order().slice(at).find(o => !ids.includes(o.identifier))?.identifier ?? null;
        setOrder(R.moveIds(order(), ids, after));
        setNamingNow(id); pickedSet().clear(); setManyOn(false);
        await keepSections([...sections.map(s => ({ ...s, promptIds: s.promptIds.filter(x => !ids.includes(x)) })).filter(s => s.promptIds.length), { id, name: 'New section', color: '#2a84c2', collapsed: false, promptIds: order().map(o => o.identifier).filter(x => ids.includes(x)) }]);
        changed();
        if (isOpen) draw(); else drawPanel();
        rx?.follow(ids, before);
    }
    const editSection = (id, more) => keepSections(sections.map(s => (s.id === id ? { ...s, ...more } : s))).then(() => { if (isOpen) draw(); else drawPanel(); });

    // ---- Undo notice ----
    // withUndo: true, what Undo does instead, or its buttons: [words, run][]
    function say(text, withUndo = false) {
        const more = Array.isArray(withUndo) ? withUndo : withUndo ? [['Undo', typeof withUndo === 'function' ? withUndo : undoLast]] : [];
        if (outside && !isOpen && !panelActive) { const step = undo.at(-1); saidThere = true; kit.parts.promptmgr?.say?.(text, more.map(([words, run]) => [words, () => fromOutside(run, step)])); return; }
        const target = uiCur();
        if (!target) return;
        if (!text) { hideToast(); return; }
        if (!isOpen && target === panelUi) {
            target.toast.replaceChildren(el('span', '', text));
            target.toast.append(...more.map(([words, run]) => btn('', words, 'ui-plus-pe-undo', () => { hideToast(); run(); })));
            target.toast.hidden = false;
            clearTimeout(panelToastTimer); panelToastTimer = setTimeout(hideToast, withUndo ? 9000 : 4500);
            return;
        }
        target.toast.replaceChildren(el('span', '', text));
        target.toast.append(...more.map(([words, run]) => btn('', words, 'ui-plus-pe-undo', () => { hideToast(); run(); })));
        target.toast.hidden = false;
        clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, withUndo ? 9000 : 4500);
    }
    function hideToast() { clearTimeout(toastTimer); clearTimeout(panelToastTimer); if (ui) ui.toast.hidden = true; if (panelUi) panelUi.toast.hidden = true; }

    // ---- Menus ----
    // items: [words, run, { small, on, off, more: opens what can be done with it, peek: a text to look at }] | '-' | { note } | { field, done(words or null, whether the menu goes on) }
    function openMenu(items, at, from = null) {
        closeMenu();
        const m = ui.menu;
        m.replaceChildren(...items.filter(Boolean).map(x => {
            if (x === '-') return el('hr');
            if (x.note) return el('p', '', x.note);
            if (x.field !== undefined) {
                const i = el('input'); i.value = x.field; i.dataset.guide = 'ui-plus-pe-versions'; i.setAttribute('aria-label', 'Name');
                const end = (v, on) => { if (!menuBack) return; menuBack = null; closeMenu(); x.done(v, on); };
                i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); end(i.value, true); } }); // (or the same key press clicks the menu that comes)
                menuBack = () => end(null, true); i.keep = () => end(i.value, false);
                return i;
            }
            const [text, run, { small, on: ticked, off, more, peek: look } = {}] = x, b = btn('item', undefined, 'ui-plus-pe-menu', () => { closeMenu(); run(); });
            b.append(el('span', '', text));
            if (small) b.append(el('small', '', small));
            if (ticked) { b.append(icon('fa-check')); b.setAttribute('aria-pressed', 'true'); }
            b.disabled = !!off; b.setAttribute('role', 'menuitem');
            const see = () => peek(look ?? null);
            b.addEventListener('focus', see); b.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') see(); });
            if (!more) return b;
            const line = el('div', 'line'), dots = btn('ico imore', undefined, 'ui-plus-pe-menu', () => { closeMenu(); more(); }, `More for ${text}`);
            dots.append(icon('fa-ellipsis')); line.append(b, dots); b.more = more;
            return line;
        }));
        m.hidden = false; menuFrom = from;
        from?.setAttribute('aria-expanded', 'true');
        const r = from?.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight, [x, y] = menuAt = at || [r.right - w, r.bottom + 5];
        m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, x))}px`; m.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, y))}px`;
        const first = m.querySelector('input') || m.querySelector('.line .item[aria-pressed]') || m.querySelector('.item:not(:disabled)');
        first?.focus({ preventScroll: true }); if (first?.matches('input')) first.select();
    }
    function closeMenu() {
        if (!ui || ui.menu.hidden) return false;
        menuBack = null;
        const inMenu = !!root.activeElement?.closest?.('.menu'); // (hidden it has the cursor no more)
        ui.menu.hidden = true; peek(null);
        menuFrom?.setAttribute('aria-expanded', 'false');
        if (inMenu && menuFrom) { if (menuFrom.isConnected) menuFrom.focus({ preventScroll: true }); else toList(); } // (the list was drawn anew meanwhile)
        keepCursor();
        menuFrom = null;
        return true;
    }
    const menuKeys = e => {
        if (e.key === 'ArrowRight' && !e.altKey && root.activeElement?.more) { const { more } = root.activeElement; e.preventDefault(); e.stopPropagation(); closeMenu(); more(); return; }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault(); e.stopPropagation();
        const all = [...ui.menu.querySelectorAll('.item:not(:disabled)')], i = all.indexOf(root.activeElement);
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
    };
    // A version is looked at (null: no more): its text stands where the editor is.
    function peek(text) {
        if (peeked === text) return;
        peeked = text;
        if (text !== null) { ui.peek.textContent = text.length > 20000 ? `${text.slice(0, 20000)}…` : text || 'Empty.'; ui.peek.scrollTop = 0; }
        const yes = text !== null && view === 'list' && side === 'text' && !!promptOf(current) && !promptOf(current).marker;
        ui.peek.hidden = !yes; if (yes) ui.text.hidden = true; else drawPane();
    }
    // The versions of a prompt. (choosing the prompt draws its row anew: the menu hangs on the new branch)
    function versionsMenu(id, inPane) {
        if (view === 'list' && (id !== current || side !== 'text')) select(id);
        const from = inPane || rowEl(id)?.querySelector('.branch');
        if (from) { const next = items => openMenu(items, menuAt); openMenu(vs.items(id, next), null, from); }
    }
    // Its switch in the panel, where one is quick at it (page/aipanel.js). what: [{ p: id }] or [{ s: section, ids }]
    const PS = window.__stDesktopPresetSettings;
    function quickItem(what) {
        if (!what.length || !kit.ai?.quick?.can() || !PS?.withQuick) return [];
        const s = mgr.serviceSettings, all = what.every(w => PS.inQuick(s.extensions, w));
        return [[all ? 'Take out of Quick settings' : 'Show in Quick settings', () => { if (act(() => { s.extensions = what.reduce((e, w) => (PS.inQuick(e, w) === !all ? e : PS.withQuick(e, w, !all)), s.extensions || {}); }, all ? 'Taken out of the Quick settings.' : 'It is in the Quick settings of the preset panel now.')) kit.ai.refresh(); }, { off: readOnly }]];
    }
    function moveLandmark(ids, where) {
        const sayWords = { top: 'Moved to the top.', 'before:chatHistory': 'Moved before the chat.', 'after:chatHistory': 'Moved after the chat.', bottom: 'Moved to the bottom.' }[where] || '';
        moveTo(ids, R.landmarkTarget(order(), where), sayWords);
    }
    function promptItems(ids, { inPanel = false } = {}) {
        const one = ids.length === 1, p = promptOf(ids[0]), mine = ids.some(id => promptOf(id) && can.remove(promptOf(id))), vis = inPanel ? panelVisibleIds() : visibleIds(), at = vis.indexOf(ids[0]);
        const curOn = one && order().some(o => o.identifier === ids[0] && o.enabled !== false);
        const canTog = ids.some(id => promptOf(id) && can.toggle(promptOf(id)));
        const moveSub = () => [
            ['Move to top', () => moveLandmark(ids, 'top'), { off: readOnly }],
            ['Move before the chat', () => moveLandmark(ids, 'before:chatHistory'), { off: readOnly || !order().some(o => o.identifier === 'chatHistory') }],
            ['Move after the chat', () => moveLandmark(ids, 'after:chatHistory'), { off: readOnly || !order().some(o => o.identifier === 'chatHistory') }],
            ['Move to the bottom', () => moveLandmark(ids, 'bottom'), { off: readOnly }],
        ];
        const openSub = inPanel ? (items => openPanelMenuItems(items, panelMenuAt)) : (items => openMenu(items, menuAt));
        return [
            inPanel && one && ['Edit', () => open({ id: ids[0] }), { off: !p || !can.edit(p) }],
            inPanel && canTog && (one
                ? [curOn ? 'Disable' : 'Enable', () => toggle(ids, !curOn), { off: readOnly }]
                : [`Enable all (${ids.length})`, () => toggle(ids, true), { off: readOnly }]),
            inPanel && canTog && !one && [`Disable all (${ids.length})`, () => toggle(ids, false), { off: readOnly }],
            vs && ids.some(id => !promptOf(id)?.marker) && [one ? 'New version' : 'New versions', () => vs.add(ids), { off: readOnly }],
            vs && !one && ['Make one with versions', () => vs.join(ids), { off: readOnly }],
            one && vs?.cameItem(ids[0]),
            ids.some(id => !promptOf(id)?.marker) && ['Duplicate', () => duplicate(ids), { small: hint('duplicate'), off: readOnly }],
            one && !p?.marker && (inPanel || view === 'list') && ['Rename', () => startNaming(ids[0]), { small: hint('rename'), off: readOnly }],
            PC && ids.some(id => !promptOf(id)?.marker) && ['Copy', () => copyFromMenu(ids), { small: hint('copy') }],
            one && p && ['Copy prompt as JSON', () => {
                try {
                    navigator.clipboard?.writeText?.(JSON.stringify(p, null, 2));
                    say(`Copied JSON for “${R.plainName(p)}”.`);
                } catch { say('Clipboard unavailable.'); }
            }],
            PC && held && ['Paste', () => paste(PC.readClip(held, clipMark())), { small: 'Ctrl+V', off: readOnly }],
            at >= 0 && ['Up', () => step(ids, -1), { small: 'Alt+↑', off: at === 0 || readOnly }],
            at >= 0 && ['Down', () => step(ids, 1), { small: 'Alt+↓', off: readOnly }],
            ['Move to…', () => openSub(moveSub()), { off: readOnly }],
            ['Copy to another preset…', () => { flush(); kit.parts.promptmgr?.openMigrateDialog?.(ids); }],
            ['New section', () => newSection(ids), { off: readOnly }],
            ['Group into a section…', () => kit.parts.promptmgr?.openGroupDialog?.(ids), { off: readOnly }],
            ...quickItem(ids.filter(id => rowsNow().find(r => r.id === id)?.canToggle).map(x => ({ p: x }))),
            mine && '-',
            mine && ['Take out of the list', () => takeOut(ids, false), { off: readOnly }],
            mine && ['Delete', () => takeOut(ids, true), { small: hint('delete'), off: readOnly }],
        ];
    }
    function ownMenu(e) {
        const p = promptOf(current), own = p && !p.marker && mgr.configuration?.defaultPrompts?.[current];
        const text = ed && !p?.marker ? ed.tools() : [];
        openMenu([...text, text.length && '-', own !== undefined && own !== null && own !== false && typeof own === 'string' && ["SillyTavern's own text", () => { act(() => { p.content = own; edFor = null; }, 'The text is as SillyTavern has it.'); }], rx?.canMake(p) && ['New regex', () => rx.make(current)], ...promptItems([current])], null, e.currentTarget);
    }
    function moreMenu(e) {
        const list = view === 'list', graph = view === 'graph' ? kit.parts.nodestudio?.tools?.() || [] : [];
        openMenu([
            ...graph, graph.length && '-',
            !graph.length && ['Choose several', () => { many = true; picked = new Set(); setSide('text'); drawList(); }, { small: 'Ctrl+click' }],
            list && ['What changed since saving', () => { setSide('changes'); drawPane(); }],
            list && rx?.total() > 0 && ['All regexes', () => { rx.show(); setSide('regex'); drawPane(); }, { small: String(rx.total()) }],
            view === 'sent' && ['Copy all of it', () => { navigator.clipboard?.writeText((sentNow()?.final || []).map(m => SN().textOf(m)).join('\n\n')).then(() => say('Copied.'), () => say('Copying did not work.')); }],
            view !== 'graph' && vs?.others().length > 0 && ['All to their original', () => vs.toOriginals(), { small: String(vs.others().length), off: readOnly }], view !== 'graph' && vs?.compared().length > 0 && ['Back to mine', () => vs.toMine(), { small: String(vs.compared().length), off: readOnly }],
            undo.length > 0 && view !== 'graph' && ['Undo', undoLast, { small: 'Ctrl+Z' }], redo.length > 0 && view !== 'graph' && ['Redo', redoLast, { small: 'Ctrl+Y' }],
            kit.parts.presets?.isOn?.() && ['Export the preset…', () => { flush(); kit.parts.presets.openExportDialog(presetName); }],
        ], null, e.currentTarget);
    }
    function addMenu(e) {
        const rest = R.notInList(prompts(), order());
        openMenu([['New prompt', newPrompt], rest.length > 0 && '-', rest.length > 0 && { note: 'In this preset, not in the list:' }, ...rest.map(p => [R.plainName(p), () => { act(() => { insert(p.identifier); }); select(p.identifier); }])], null, e.currentTarget);
    }

    // ---- The list ----
    let rows = [], items = [];
    const visibleIds = () => rows.map(r => r.id);
    const narrowed = () => !!only || !!query.trim();
    const shownRows = () => {
        let all = rowsNow();
        if (only) { const has = only === 'changed' && new Set(changesNow().map(c => c.id)); all = all.filter(r => { if (has ? has.has(r.id) : r.on) stays.add(r.id); return stays.has(r.id); }); }
        return query.trim() ? all.filter(r => R.matches(r, query)) : all;
    };
    function showOnly(what) { only = what; stays.clear(); for (const b of ui.left.querySelectorAll('.only')) b.setAttribute('aria-pressed', String(b.dataset.only === only)); }
    // (gives whether something was hidden)
    function allRows() { const yes = narrowed() || !!query; query = ''; ui.find.value = ''; showOnly(''); return yes; }
    // (while the mouse is down it waits: what is pressed must still be there for its click)
    // (and never inside itself: a field that is taken out of the page while it is being typed in reports that at once)
    let swapping = false;
    function swap(node, ...kids) { swapping = true; try { node.replaceChildren(...kids); } finally { swapping = false; } }
    function draw() { if (!isOpen) return; if (swapping) { setTimeout(draw, 0); return; } if (pressed) { drawLater = true; return; } drawHead(); if (view !== 'graph') { drawList(); drawPane(); } }
    function drawSoon() { clearTimeout(drawTimer); drawTimer = setTimeout(() => { if (isOpen && pressed) { drawLater = true; return; } if (isOpen && !drag && !naming) { drawHead(); if (view !== 'graph') { drawList(); drawSizes(); } } }, 60); }

    function drawHead() {
        ui.preset.textContent = presetName; ui.preset.title = presetName;
        for (const b of ui.seg.children) { const yes = b.dataset.view === view; b.classList.toggle('on', yes); b.setAttribute('aria-pressed', String(yes)); }
        const all = rowsNow(), exact = Number(mgr?.tokenUsage) || 0, used = exact || all.reduce((n, r) => n + r.tokens, 0), max = Number(mgr?.serviceSettings?.openai_max_context) || 0;
        const room = max - (Number(mgr?.serviceSettings?.openai_max_tokens) || 0);
        ui.size.textContent = max ? `${R.sizeText(used)} of ${R.sizeText(max)}` : R.sizeText(used);
        ui.size.title = `${used.toLocaleString()} of ${max.toLocaleString()} tokens`;
        ui.size.classList.toggle('full', max > 0 && used >= room * 0.95);
        const p = promptOf(current), at = root.activeElement, naming = !!p && !p.marker && ((at === ui.title && at.value.trim() !== String(p.name ?? '')) || (at?.matches?.('.vname') && at.value.trim() !== vs?.of(current)?.list.find(v => v.id === vs.of(current).on).name));
        ui.save.disabled = readOnly || !(naming || isDirty());
    }
    function isDirty() {
        const p = kit.parts.presets;
        if (p?.isOn?.()) return p.unsaved().length > 0;
        return changesNow().length > 0 || rx?.changes().length > 0; // (the preset window is switched off: only the prompts are compared)
    }
    function drawList() {
        const top = ui.list.scrollTop, focus = root.activeElement?.closest?.('.row')?.dataset.id, inSwitch = !!root.activeElement?.closest?.('.sw');
        rows = shownRows(); versNow = vs?.all() || {}; oddNow = sm?.odd() || new Map();
        items = R.groupRows(rows, sections, { auto: autoSections(), open: narrowed() });
        // What looks the same stays where it is: 170 rows anew cost 40 ms at each click, one costs nothing.
        const next = items.map(it => (it.section ? sectionRow(it) : keptRow(it.row, it.inside))), was = [...ui.list.children].filter(n => n !== ui.drop);
        if (!items.length) next.push(el('div', 'empty', query.trim() ? 'Nothing found.' : only === 'changed' ? 'Nothing changed since the preset was saved.' : only ? 'All are off.' : 'No prompts here.'));
        const had = root.activeElement, here = new Set(was);
        if (was.length === next.length && next.every((n, i) => n === was[i] || !here.has(n))) {
            swapping = true; try { next.forEach((n, i) => { if (n !== was[i]) was[i].replaceWith(n); }); } finally { swapping = false; }
        } else { swap(ui.list, ...next); ui.list.scrollTop = top; }
        if (focus && !naming && root.activeElement !== had) rowEl(focus)?.querySelector(inSwitch ? '.sw' : '.name')?.focus({ preventScroll: true });
        drawMany();
    }
    // The row of a prompt, the same one as long as it says the same. Chosen and current are only classes.
    const kept = new WeakMap(), lastRow = new Map(); // (R.listRows gives each prompt once)
    function keptRow(r, inside) {
        const sig = naming === `p:${r.id}` ? null : JSON.stringify([r.name, r.stName, r.on, r.canToggle, r.tokens, r.about, Math.round(r.share * 1000), inside, versNow[r.id] || 0, oddNow.get(r.id) || '', readOnly]);
        let row = lastRow.get(r.id);
        if (sig === null || !row || kept.get(row) !== sig) { row = promptRow(r, inside); kept.set(row, sig); lastRow.set(r.id, row); }
        row.classList.toggle('cur', r.id === current); row.classList.toggle('sel', picked.has(r.id));
        return row;
    }
    const rowEl = id => ui.list.querySelector(`.row[data-id="${CSS.escape(id)}"]`);
    function promptRow(r, inside) {
        const row = el('div', `row${r.on ? '' : ' off'}${inside ? ' in' : ''}${r.id === current ? ' cur' : ''}${picked.has(r.id) ? ' sel' : ''}`);
        row.dataset.id = r.id; row.dataset.guide = 'ui-plus-pe-row';
        const grip = el('span', 'grip'); grip.append(icon('fa-grip-vertical')); grip.title = 'Drag to move';
        const sw = btn('sw', undefined, 'ui-plus-pe-switch', () => toggle(picked.size > 1 && picked.has(r.id) ? [...picked] : [r.id], !r.on));
        sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(r.on)); sw.setAttribute('aria-label', r.name); sw.disabled = !r.canToggle || readOnly;
        const name = btn('name', r.name, 'ui-plus-pe-row', e => pick(r.id, e)); name.title = r.stName && r.stName !== r.name ? `${r.name} (${r.stName})` : r.name;
        const bar = el('span', 'bar'), fill = el('i'); fill.style.width = `${r.share * 100}%`; if (r.tokens > 0) bar.append(fill); else { fill.style.width = '0'; fill.style.minWidth = '0'; bar.append(fill); }
        const tok = el('span', 'tok', r.on && r.tokens ? (r.about ? '~' : '') + R.sizeText(r.tokens) : ' '); if (r.tokens) tok.title = `${r.about ? 'about ' : ''}${r.tokens.toLocaleString()} tokens`;
        const nameBox = naming === `p:${r.id}` && rowName(r);
        const nm = el('span', 'nm'), end = el('span', 'end'), more = btn('ico rowmore', undefined, 'ui-plus-pe-own', e => { e.stopPropagation(); if (closeMenu()) return; if (!picked.has(r.id)) { picked.clear(); if (view === 'list') select(r.id); else drawList(); } openMenu(promptItems(idsFor(r.id)), null, rowEl(r.id)?.querySelector('.rowmore') || ui.own); }, `More for ${r.name}`);
        more.append(icon('fa-ellipsis')); nm.append(nameBox || name); end.append(tok, more);
        if (versNow[r.id]) nm.append(vs.branch(versNow[r.id], r.name, () => { if (menuFrom?.closest('.row')?.dataset.id !== r.id || !closeMenu()) versionsMenu(r.id); }));
        if (oddNow.has(r.id)) nm.append(sm.sign(oddNow.get(r.id), async () => { picked.clear(); current = r.id; if (view === 'sent') { drawList(); scrollSent(); } else await setView('sent'); }));
        row.append(grip, sw, nm, bar, end);
        return row;
    }
    function rowName(r) {
        const i = el('input', 'rowname'); let done = false;
        i.value = r.name; i.dataset.guide = 'ui-plus-pe-name'; i.setAttribute('aria-label', 'Name');
        const end = (keep, back) => { if (done) return; done = true; naming = ''; const v = i.value.trim(), p = promptOf(r.id); if (!(keep && v && p && v !== r.name && act(() => { p.name = v; }))) draw(); if (back) toList(); };
        i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); end(true, true); } });
        i.addEventListener('input', () => { ui.save.disabled = readOnly; });
        i.addEventListener('blur', () => end(true)); i.cancel = () => end(false, true);
        requestAnimationFrame(() => { i.focus(); i.select(); });
        return i;
    }
    function drawSizes() { // (the list was drawn anew; beside it only what depends on the sizes or texts)
        if (view === 'sent') drawSent(); else if (promptOf(current)?.marker && side === 'text') drawPane();
    }
    function sectionRow({ section: s, count: n, row }) {
        const line = el('div', 'sec');
        line.dataset.section = s.id;
        if (naming === s.id) {
            const i = el('input'); i.value = s.name; i.dataset.guide = 'ui-plus-pe-section'; i.setAttribute('aria-label', 'Name of the section');
            let done = false;
            const end = keep => { if (done) return; done = true; naming = ''; const v = i.value.trim(); if (keep && v && v !== s.name) editSection(s.id, { name: v }); else draw(); };
            i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) end(true); });
            i.addEventListener('blur', () => end(true));
            i.cancel = () => end(false);
            line.append(i);
            requestAnimationFrame(() => { i.focus(); i.select(); });
            return line;
        }
        const fold = btn('fold', undefined, 'ui-plus-pe-section', () => { if (s.auto) { if (!folded.delete(s.id)) folded.add(s.id); draw(); } else editSection(s.id, { collapsed: !s.collapsed }); });
        const dot = el('i', 'dot'); dot.style.background = s.auto ? 'var(--line)' : s.color;
        fold.setAttribute('aria-expanded', String(!s.collapsed));
        fold.append(icon(s.collapsed ? 'fa-chevron-right' : 'fa-chevron-down'), dot, el('span', '', s.name), el('small', '', String(n)));
        const more = btn('ico', undefined, 'ui-plus-pe-section', e => {
            const ids = s.promptIds.filter(id => id !== s.dividerId);
            openMenu([
                ['All on', () => toggle(ids, true)], ['All off', () => toggle(ids, false)], ['Choose all', () => { picked = new Set(ids); drawList(); }], ...quickItem(ids.length ? [{ s: s.name, ids }] : []),
                !s.auto && '-', !s.auto && ['Rename', () => { naming = s.id; drawList(); }],
                !s.auto && ['Remove the heading', () => { remember(); keepSections(sections.filter(x => x.id !== s.id)).then(draw); say('The heading is gone, the prompts stay.', true); }],
                s.auto && row && '-', s.auto && row && ['Edit this line', () => select(row.id)],
            ], null, e.currentTarget);
        }, 'More for this section');
        more.append(icon('fa-ellipsis'));
        line.append(fold, more);
        return line;
    }
    function drawMany() {
        for (const id of [...picked]) if (!order().some(o => o.identifier === id)) picked.delete(id);
        const yes = many || picked.size > 1;
        ui.many.hidden = !yes;
        if (!yes) return;
        const ids = order().map(o => o.identifier).filter(id => picked.has(id)), b = (text, run) => { const x = btn('', text, 'ui-plus-pe-many', run); x.disabled = !ids.length; return x; };
        const done = btn('ico', undefined, 'ui-plus-pe-many', letGo, 'Choose none (Esc)'); done.append(icon('fa-xmark'));
        ui.many.replaceChildren(el('span', '', `${ids.length} chosen`), b('On', () => toggle(ids, true)), b('Off', () => toggle(ids, false)), b('Section', () => newSection(ids)), b('Copy to…', () => { flush(); kit.parts.promptmgr?.openMigrateDialog?.(ids); }), b('Take out', () => takeOut(ids, false)), b('Delete', () => takeOut(ids, true)), done);
    }
    function letGo() { if (!many && picked.size < 2) return false; many = false; picked.clear(); drawList(); return true; }
    function pick(id, e) {
        if (e?.shiftKey && lastPicked) {
            const all = [...ui.list.querySelectorAll('.row')].map(r => r.dataset.id), [x, y] = [all.indexOf(lastPicked), // (not those in a folded section: nobody sees them)
                all.indexOf(id)].sort((m, n) => m - n);
            if (x >= 0) { picked = new Set(all.slice(x, y + 1)); drawList(); return; }
        }
        if (many || e?.ctrlKey || e?.metaKey) {
            if (!many && !picked.size && current && current !== id && visibleIds().includes(current)) picked.add(current);
            if (!picked.delete(id)) picked.add(id);
            lastPicked = id; drawList(); return;
        }
        picked.clear();
        select(id);
    }
    function select(id) {
        if (!promptOf(id)) return false;
        if (!isOpen) { current = id; return true; }
        const was = current;
        current = id; lastPicked = id; side = 'text';
        if (was !== id) typedFor = '';
        drawList(); drawPane();
        if (view === 'sent') scrollSent();
        else rowEl(id)?.scrollIntoView({ block: 'nearest' });
        return true;
    }

    function release() { pressed = false; if (drawLater) { drawLater = false; setTimeout(draw, 0); } }

    // ---- Dragging ----
    function dragStart(e) {
        const grip = e.target.closest?.('.grip'), row = e.target.closest?.('.row');
        if (!row || e.button !== 0 || readOnly || (!grip && e.pointerType === 'touch') || (!grip && !e.target.closest('.name'))) return;
        drag = { ids: idsFor(row.dataset.id), y: e.clientY, x: e.clientX, moving: false, before: undefined, pointer: e.pointerId };
        if (grip) e.preventDefault();
    }
    function dragMove(e) {
        if (!drag || e.pointerId !== drag.pointer) return;
        if (e.pointerType !== 'touch' && !(e.buttons & 1)) { dragEnd(null, false); return; } // (released somewhere else)
        if (!drag.moving) { if (Math.abs(e.clientY - drag.y) < 5) return; drag.moving = true; try { ui.list.setPointerCapture(e.pointerId); } catch { /* it goes on without */ } }
        ui.list.style.cursor = e.ctrlKey ? 'copy' : 'grabbing';
        const box = ui.list.getBoundingClientRect();
        if (e.clientY < box.top + 28) ui.list.scrollTop -= 12; else if (e.clientY > box.bottom - 28) ui.list.scrollTop += 12;
        // (a folded section is one piece: what is dropped on its heading goes before or behind all of it)
        const lines = [...ui.list.children].filter(n => n.matches('.row, .sec')).map(n => ({ n, r: n.getBoundingClientRect() }));
        const at = lines.findIndex(l => e.clientY < l.r.top + l.r.height / 2), all = order().map(o => o.identifier);
        const firstOf = l => (l.n.matches('.row') ? l.n.dataset.id : (s => all.find(id => s?.promptIds.includes(id)))(items.find(i => i.section?.id === l.n.dataset.section)?.section));
        drag.before = at < 0 ? null : firstOf(lines[at]) ?? null;
        if (at < 0 && narrowed() && rows.length) { const i = all.indexOf(rows[rows.length - 1].id); drag.before = all[i + 1] ?? null; }
        const y = at < 0 ? lines[lines.length - 1]?.r.bottom ?? box.top : lines[at].r.top;
        ui.drop.style.top = `${y - box.top + ui.list.scrollTop - 1}px`;
        if (!ui.drop.isConnected) ui.list.append(ui.drop);
    }
    function dragEnd(e, drop = true) {
        if (!drag || (e && e.pointerId !== drag.pointer)) return;
        const d = drag;
        drag = null; ui.drop.remove(); ui.list.style.cursor = '';
        if (!d.moving) return;
        // (the click that follows must not choose something)
        const eat = c => { c.stopPropagation(); c.preventDefault(); };
        ui.list.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => ui?.list.removeEventListener('click', eat, true), 60);
        if (drop && d.before !== undefined) { if (e?.ctrlKey && !readOnly) duplicate(d.ids, d.before); else moveTo(d.ids, d.before); }
    }

    // ---- Beside the list ----
    function setSide(to) { side = to; }
    function drawPane() {
        const sent = view === 'sent', changes = view === 'list' && side === 'changes', regex = view === 'list' && side === 'regex' && !!rx, p = promptOf(current), text = view === 'list' && !changes && !regex && !!p;
        ui.sent.hidden = !sent; ui.changes.hidden = !changes; ui.ptop.hidden = !text; ui.who.hidden = !text || !can.edit(p); ui.where.hidden = !text || !howOpen || !can.edit(p);
        ui.vers.hidden = !text || !ui.vers.draw(p); const looking = text && !p.marker && peeked !== null; ui.peek.hidden = !looking;
        ui.text.hidden = !text || !!p.marker || looking; ui.read.hidden = !text || !p.marker; ui.none.hidden = sent || changes || regex || !!p; ui.rxall.hidden = !regex;
        ui.note.hidden = !text || !drawNote(p); drawRegexes(text ? p : null);
        if (sent) { drawSent(); return; }
        if (changes) { drawChanges(); return; }
        if (regex) { rx.drawAll(ui.rxall); return; }
        if (!p) return;
        if (root.activeElement !== ui.title) ui.title.value = p.marker ? R.plainName(p) : String(p.name ?? '');
        ui.title.readOnly = readOnly || !!p.marker;
        if (can.edit(p)) drawWho(p);
        if (howOpen && can.edit(p)) drawWhere(p);
        if (p.marker) drawFilled(p); else showText(p);
    }
    const WHO = { system: 'System', user: 'User', assistant: 'Assistant' };
    const inChat = p => Number(p.injection_position) === 1, triggers = p => (Array.isArray(p.injection_trigger) ? p.injection_trigger : []);
    const kindsOf = () => [...document.querySelectorAll('#completion_prompt_manager_popup_entry_form_injection_trigger option')].map(o => [o.value, o.textContent.trim()]);
    // (the prompt of now: Undo puts new ones in place)
    const changeAt = (id, more) => { const now = promptOf(id); if (!now || readOnly) return; remember(); Object.assign(now, typeof more === 'function' ? more(now) : more); changed(); draw(); };
    function drawRegexes(p) { ui.regex.hidden = !p || !rx?.drawAt(ui.regex, p); ui.level.hidden = ui.regex.hidden || !rx.state().atPrompt; }
    // Who says it and where it stands, one click each. What is rare stands behind "More", which says what is set there.
    function drawWho(p) {
        const id = p.identifier, chat = inChat(p), depth = p.injection_depth ?? 4, names = new Map(kindsOf()), set = [chat && Number(p.injection_order ?? 100) !== 100 && `Order ${p.injection_order}`, triggers(p).length && `Only for ${triggers(p).map(t => names.get(t) || t).join(', ')}`].filter(Boolean).join(' · ');
        const sign = JSON.stringify([id, p.role || 'system', chat, depth, set, howOpen, readOnly]);
        if (ui.who.dataset.sign === sign) return;
        ui.who.dataset.sign = sign;
        const had = ui.who.contains(root.activeElement) && root.activeElement.dataset.at;
        const seg = (words, options, now, run) => { const box = el('div', 'seg'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', words); for (const [v, text] of options) { const b = btn(v === now ? 'on' : '', text, 'ui-plus-pe-where', () => { if (v !== now) run(v); }); b.setAttribute('aria-pressed', String(v === now)); b.dataset.at = `${words} ${v}`; b.disabled = readOnly; box.append(b); } return box; };
        const kids = [seg('Sent as', Object.entries(WHO), p.role || 'system', v => changeAt(id, { role: v })),
            seg('Place', [['0', 'In this order'], ['1', 'In the chat']], chat ? '1' : '0', v => changeAt(id, now => ({ injection_position: Number(v), injection_depth: now.injection_depth ?? 4, injection_order: now.injection_order ?? 100 })))];
        // (a picture of where that is: page/settingpics.js)
        for (const [i, b] of [...kids[1].children].entries()) Object.assign(b.dataset, { stdeskPic: 'prompt-place', picAt: String(i), picDepth: String(depth), picRole: p.role || 'system', picName: R.plainName(p) });
        if (chat) kids.push(numberField('messages from the end', depth, v => changeAt(id, { injection_depth: v }), true));
        if (chat) Object.assign(kids.at(-1).dataset, { stdeskPic: 'prompt-place', picAt: '1', picDepth: String(depth), picRole: p.role || 'system', picName: R.plainName(p) });
        const how = btn(`how${howOpen ? ' on' : ''}`, set || 'More', 'ui-plus-pe-where', () => { howOpen = !howOpen; drawPane(); }, set ? `More: ${set}` : 'More: order, only for some replies'); how.dataset.at = 'how'; how.setAttribute('aria-expanded', String(howOpen));
        kids.push(how); swap(ui.who, ...kids); ui.how = how;
        if (had) ui.who.querySelector(`[data-at="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
    }
    function numberField(words, value, set, behind) {
        const l = el('label'), i = el('input'); i.type = 'number'; i.min = 0; i.value = value; i.dataset.guide = 'ui-plus-pe-where'; i.dataset.at = words; i.disabled = readOnly;
        i.addEventListener('change', () => { const n = Number(i.value); if (i.value !== '' && Number.isFinite(n) && n >= 0) set(Math.round(n)); else i.value = value; });
        l.append(...(behind ? [i, el('span', '', words)] : [el('span', '', words), i]));
        return l;
    }
    // (fields SillyTavern has in its own form)
    function drawWhere(p) {
        const mark = JSON.stringify([inChat(p), p.injection_order, triggers(p), !!p.forbid_overrides]);
        if (ui.where.contains(root.activeElement) && ui.where.dataset.id === p.identifier && ui.where.dataset.how === mark) return;
        ui.where.dataset.id = p.identifier; ui.where.dataset.how = mark;
        const id = p.identifier, change = more => changeAt(id, more), only = triggers(p), out = [];
        const tick = (text, value, set) => { const i = el('input'), l = el('label'); i.type = 'checkbox'; i.checked = value; i.dataset.guide = 'ui-plus-pe-where'; i.disabled = readOnly; i.addEventListener('change', () => set(i.checked)); l.append(i, el('span', '', text)); return l; };
        if (inChat(p)) out.push(numberField('Order', p.injection_order ?? 100, v => change({ injection_order: v })));
        if (mgr.overridablePrompts?.includes(p.identifier)) out.push(tick('A character may bring its own', !p.forbid_overrides, v => change({ forbid_overrides: !v })));
        const kinds = kindsOf();
        if (kinds.length) {
            const box = el('div', 'kinds');
            box.append(el('span', '', 'Only for'), ...kinds.map(([value, text]) => tick(text, only.includes(value), v => change(now => { const rest = triggers(now).filter(x => x !== value); return { injection_trigger: v ? [...rest, value] : rest }; }))));
            out.push(box);
        }
        swap(ui.where, ...out);
    }
    function drawNote(p) {
        const says = [];
        if (Array.isArray(mgr?.overriddenPrompts) && mgr.overriddenPrompts.includes(p.identifier)) says.push(el('div', '', 'This character brings its own text for this. Yours is not sent now.'));
        const T = kit.parts.plus?.think?.(), t = !p.marker && order().some(o => o.identifier === p.identifier && o.enabled !== false) ? T?.at({ ...p, content: bodyOf(p) }) : null;
        if (t) {
            const line = el('div', '', t.apart ? `Thoughts come as ${t.words}. They are kept apart from the reply.` : `Thoughts come as ${t.words}. They stand in the reply.`);
            if (!t.apart) { const b = btn('', 'Keep them apart', 'ui-preset-thinking', async () => { b.disabled = true; if (await T.keep(t.format)) say('Kept apart from the next reply on. It is saved in the preset.'); draw(); }); b.disabled = readOnly; line.append(b); }
            says.push(line);
        }
        ui.note.replaceChildren(...says);
        return says.length > 0;
    }
    // An entry SillyTavern fills in: what it became, and where that comes from.
    const FROM = { charDescription: ['characters', '#right-nav-panel', '#rightNavHolder'], charPersonality: ['characters', '#right-nav-panel', '#rightNavHolder'], scenario: ['characters', '#right-nav-panel', '#rightNavHolder'], dialogueExamples: ['characters', '#right-nav-panel', '#rightNavHolder'], personaDescription: ['persona', '#PersonaManagement', '#persona-management-button'], worldInfoBefore: ['lorebooks', '#WorldInfo', '#WI-SP-button'], worldInfoAfter: ['lorebooks', '#WorldInfo', '#WI-SP-button'] };
    const FROM_TEXT = { characters: 'Open the character', persona: 'Open your persona', lorebooks: 'Open the lorebooks' };
    function drawFilled(p) {
        const block = R.readSent(mgr?.messages).find(b => b.id === p.identifier), from = FROM[p.identifier], off = !rowsNow().find(r => r.id === p.identifier)?.on;
        const line = el('div', 'note', p.identifier === 'chatHistory' ? 'The messages of the chat go here. ' : 'SillyTavern fills this in. ');
        line.style.padding = '0 0 12px';
        if (from) line.append(btn('', FROM_TEXT[from[0]], 'ui-plus-pe-from', () => {
            close();
            // Our own strip of panels, or (when that is off) SillyTavern's icon.
            if (!kit.parts.layout?.openDrawer?.(from[1]) && !document.querySelector(from[1])?.classList.contains('openDrawer')) document.querySelector(`${from[2]} .drawer-toggle`)?.click();
        }));
        ui.read.replaceChildren(line, block && !off ? partsOf(block) : el('div', 'empty', off ? 'Switched off: nothing is sent.' : 'Empty now.'));
    }
    const places = new Map(); // where each text was read, while the window is open
    async function showText(p) {
        if (edFor === p.identifier && ed && !ed.host.isConnected) { ed.destroy(); ed = null; }
        const body = bodyOf(p);
        if (ed && edFor === p.identifier) { if (ed.getValue() !== body && !ed.view.hasFocus) ed.setValue(body); return; }
        if (ed && edOf) places.set(edOf, ed.place());
        edFor = edOf = p.identifier;
        if (ed) { ed.resetDocument(body, places.get(edFor)); return; }
        const job = ++edJob;
        const made = await kit.parts.ide?.createEditor?.({
            mountEl: ui.text, initialText: body, quiet: true, readOnly, settings: () => ({ id: current, prompts: prompts(), order: order(), engineOff: ctx()?.powerUserSettings?.experimental_macro_engine === false }),
            onChange: text => typed(text),
        }).catch(() => null);
        if (job !== edJob || !isOpen) { made?.destroy(); return; }
        if (!made) { ui.text.replaceChildren(el('div', 'empty', 'The text editor did not load.')); return; }
        ed = made;
        // (another one was chosen while it loaded)
        const now = promptOf(current);
        if (now && !now.marker && edFor !== p.identifier) { edFor = edOf = current; ed.resetDocument(bodyOf(now)); }
    }
    function typed(text) {
        const p = promptOf(edFor);
        if (!p || p.marker || readOnly) return;
        if (typedFor !== edFor) { typedOver = { ...p, content: bodyOf(p) }; remember(); typedFor = edFor; }
        p.content = text;
        vs?.typing(p, typedOver);
        changed({ typing: true });
        ui.save.disabled = false;
        clearTimeout(regexTimer); regexTimer = setTimeout(() => { const now = promptOf(current); if (isOpen && view === 'list' && side === 'text' && now) drawRegexes(now); }, 500);
    }

    // ---- What is sent ----
    const messagesFit = () => { const c = ctx(); return !!mgr?.messages && !!(c?.groupId || (c?.characterId !== undefined && c?.characterId !== null)); };
    function partsOf(block, open = false) {
        const pre = p => el('pre', '', p.text), text = p => { const m = el('div', 'msg'); m.append(el('small', '', p.name || WHO[p.role] || p.role), pre(p)); return m; };
        if (block.parts.length === 1) return pre(block.parts[0]);
        const many = el('details'), sum = el('summary', '', `${block.parts.length} messages `);
        many.open = open; sum.append(el('small', '', R.sizeText(block.tokens))); sum.dataset.guide = 'ui-plus-pe-sent';
        many.append(sum);
        // (a long chat is only built when it is looked at, the newest first of all)
        const fill = () => { if (!many.open || many.children.length > 1) return; const last = block.parts.slice(-60); if (last.length < block.parts.length) many.append(el('div', 'note', `The last ${last.length}:`)); many.append(...last.map(text)); };
        many.addEventListener('toggle', fill); fill();
        return many;
    }
    // ---- What is sent: as it goes out, after Post-Processing (page/sent.js) ----
    const SN = () => window.__stDesktopSent;
    let sentLast = false, sentAt = 0; // sentLast: the one that was sent last instead of the next one
    const sentNow = () => { const s = kit.sent; if (!s || !messagesFit()) return null; const real = s.real(); if (!real) sentLast = false; return sentLast ? real : s.now(); };
    function sentPart(m, p) {
        const S = SN(), n = el('div', 'snt-p'), h = el('div', 'snt-n'), pre = el('pre', '', (p.pre || '') + p.text), piece = p.piece, long = p.text.length > 420;
        const words = piece.kind === 'chat' && piece.mes >= 0 ? `${piece.name} #${piece.mes}` : piece.name || 'Prompt', nums = sm?.numbers(piece);
        n.dataset.id = piece.id; h.append(sm?.row(n, words, piece) || el('span', '', words));
        if (piece.changed) h.append(el('em', '', 'changed by an extension'));
        if (S.turned(m, p)) h.append(el('em', '', `${WHO[p.was] || p.was}, but goes as ${WHO[m.role] || m.role}`));
        const more = [piece.several?.join(', '), piece.entries?.length && `${piece.entries.length} entr${piece.entries.length > 1 ? 'ies' : 'y'}: ${piece.entries.map(e => e.name).join(', ')}`].filter(Boolean).join('. ');
        if (nums) h.append(nums);
        h.append(el('small', '', R.sizeText(piece.tokens))); n.append(h); if (more) n.append(el('div', 'snt-more', more));
        if (long) { pre.classList.add('cut'); const b = btn('snt-all', 'Show all', 'ui-plus-pe-sent', () => { const open = pre.classList.toggle('cut'); b.textContent = open ? 'Show all' : 'Show less'; }); n.append(pre, b); } else n.append(pre);
        return n;
    }
    // Many messages of the chat in a row are folded: built when they are looked at, the newest first of all
    function sentChat(list, build, count, tokens, ends) {
        const d = el('details', 'snt-chat'), s = el('summary', '', `Chat: ${count} messages `), box = el('div'); box.dataset.id = 'chatHistory'; s.append(el('small', '', R.sizeText(tokens))); s.dataset.guide = 'ui-plus-pe-sent'; d.append(s);
        d.addEventListener('toggle', () => { if (!d.open || d.children.length > 1) return; const last = list.slice(-60); if (last.length < list.length) d.append(el('div', 'note', `The last ${last.length}:`)); d.append(...last.map(build)); });
        box.classList.add('snt-fold'); sm?.mark(box, ...ends.map(p => p.piece)); box.append(d); return box;
    }
    function sentMessage(m) {
        const n = el('div', 'snt-m'), h = el('b', '', WHO[m.role] || m.role), rows = []; n.dataset.role = m.role; h.append(el('small', '', [m.parts.length > 1 && `${m.parts.length} parts go as 1 message`, R.sizeText(m.tokens)].filter(Boolean).join(' · ')));
        for (let i = 0; i < m.parts.length;) {
            let k = i; while (k < m.parts.length && m.parts[k].piece.kind === 'chat') k++;
            if (k - i > 3) { const run = m.parts.slice(i, k); rows.push(sentChat(run, p => sentPart(m, p), run.length, run.reduce((s, p) => s + p.piece.tokens, 0), [run[0], run.at(-1)])); i = k; } else { rows.push(sentPart(m, m.parts[i])); i++; }
        }
        n.append(h, ...rows); return n;
    }
    function drawSent() {
        const S = SN(), w = sentNow(), mark = w ? JSON.stringify([w.at, w.type, w.squashed, sentLast, !!kit.sent.real(), w.final.length, kit.sent.settings?.()?.chat_completion_source, kit.sent.settings?.()?.use_sysprompt]) + presetName : 'none';
        if (sentMark === mark) return;
        const fresh = w?.at !== sentAt; sentMark = mark; sentAt = w?.at || 0; sm?.before();
        const top = ui.sent.scrollTop, out = [];
        if (w) {
            const head = el('div', 'snt-top'), kind = S.kindOf(w.type), joined = w.final.length !== w.messages.length;
            if (kit.sent.real()) { const seg = el('span', 'snt-seg'); for (const [v, t] of [[false, 'Next message'], [true, 'Last sent']]) { const b = btn('', t, 'ui-plus-pe-sent', () => { sentLast = v; drawSent(); }); b.setAttribute('aria-pressed', String(sentLast === v)); seg.append(b); } head.append(seg); }
            head.append(el('span', '', [kind[0] && kind[2], w.squashed && 'System messages squashed', joined ? `${w.messages.length} messages go out as ${w.final.length}` : `${w.final.length} messages`, `about ${R.sizeText(w.meter.used)}`].filter(Boolean).join(' · ')));
            out.push(head);
            if (w.changed || w.gone > 0) out.push(el('div', 'snt-note', 'Extensions changed this at the last moment.'));
            else if (!sentLast && w.meter.cut) out.push(el('div', 'snt-note', `No room for the ${w.meter.cut} oldest messages of the chat.`));
            const own = kit.sent.settings?.() || {}, other = S.renamed?.(own.chat_completion_source, !!own.use_sysprompt, w.final.map(m => m.role)); if (other) out.push(el('div', 'snt-note', other));
            sm?.begin(w); const plain = m => m.parts.every(p => p.piece.kind === 'chat'), notes = sm?.notes() || new Map(), end = w.final.at(-1);
            for (let i = 0; i < w.final.length;) {
                let k = i; while (k < w.final.length && plain(w.final[k])) k++;
                if (k - i > 3) { const run = w.final.slice(i, k); out.push(sentChat(run, sentMessage, run.reduce((s, m) => s + m.parts.length, 0), run.reduce((s, m) => s + m.tokens, 0), [run[0].parts[0], run.at(-1).parts.at(-1)])); i = k; } else { const said = w.final[i].parts.map(p => notes.get(p.piece)).filter(Boolean); out.push(...said, sentMessage(w.final[i])); i++; }
            }
            if (end?.role === 'assistant' && end.parts.at(-1).piece.kind === 'prompt') out.push(el('div', 'snt-note', 'The AI has the last word here. Some models go on writing it, others refuse it.'));
        } else out.push(el('div', 'empty', messagesFit() ? (ctx()?.groupId ? 'In a group this is known after the next reply.' : 'One moment…') : 'Open a chat to see what is sent.'));
        ui.sent.replaceChildren(...out); ui.sent.scrollTop = top; markSent(); sm?.drawn(fresh);
    }
    const markSent = () => { for (const b of ui.sent.querySelectorAll('[data-id]')) b.classList.toggle('cur', b.dataset.id === current); };
    function scrollSent() {
        markSent();
        const b = ui.sent.querySelector(`[data-id="${CSS.escape(current)}"]`);
        if (!b) return;
        // (near the beginning: then with the line that says how it goes out)
        const to = ui.sent.scrollTop + b.getBoundingClientRect().top - ui.sent.getBoundingClientRect().top - 4; ui.sent.scrollTop = to < 140 ? 0 : to;
    }
    const onSent = () => { const signs = m => JSON.stringify([...m]); if (isOpen && view !== 'graph' && sm && signs(sm.odd()) !== signs(oddNow)) drawSoon(); if (isOpen && view === 'sent') { const first = sentMark === 'none'; drawSent(); if (first) requestAnimationFrame(scrollSent); } };

    // ---- What changed since saving ----
    function changesNow() {
        const saved = presetManager()?.getCompletionPresetByName?.(presetName);
        if (!saved || !Array.isArray(saved.prompts) || !PG) return [];
        const base = { prompts: saved.prompts, order: (saved.prompt_order || []).find(x => String(x?.character_id) === String(mgr?.activeCharacter?.id ?? 100001))?.order || [] };
        const now = { prompts: prompts().map(p => (p?.content ? p : { ...p, content: bodyOf(p) })), order: order() };
        const lines = R.changeLines(PG.diffPromptSnapshots(base, now), R.movedIds(base.order, now.order)), others = vs?.changes(saved) || {};
        // (another version is shown: "now My taste" says more than "changed")
        for (const l of lines) if (others[l.id]) { const w = others[l.id]; l.what = w.startsWith('now ') ? [...l.what.split(', ').filter(x => x !== 'changed'), w].join(', ') : `${l.what}, ${w}`; delete others[l.id]; }
        return [...lines, ...Object.entries(others).map(([id, what]) => ({ id, name: R.plainName(promptOf(id)), what }))];
    }
    function drawChanges() {
        const list = changesNow(), regex = rx?.changes() || [], head = el('div', 'note', list.length || regex.length ? 'Not in the saved preset yet:' : 'Nothing changed since the preset was saved.');
        head.style.paddingLeft = '10px';
        ui.changes.replaceChildren(head, ...list.map(c => {
            const p = promptOf(c.id), b = btn('change', undefined, 'ui-plus-pe-change', () => select(c.id));
            b.append(el('span', '', p ? R.plainName(p) : c.name), el('small', '', c.what)); b.disabled = !p;
            return b;
        }), ...(regex.length ? [Object.assign(el('div', 'note', 'Regexes:'), { style: 'padding-left: 10px; padding-top: 12px' })] : []), ...regex.map(c => {
            const b = btn('change', undefined, 'ui-plus-pe-change', () => { rx.show(c.id); setSide('regex'); drawPane(); ui.rxall.querySelector('.rx.open')?.scrollIntoView({ block: 'nearest' }); });
            b.append(el('span', '', c.name), el('small', '', c.what)); b.disabled = c.what === 'removed';
            return b;
        }));
    }

    async function save() {
        // (a name or number that is still being typed counts)
        const at = root.activeElement;
        if (at?.matches?.('.title, .rowname, .vname, .who input, .where input, .rxform [data-f]')) { at.blur(); (at.isConnected ? at : ui.win).focus({ preventScroll: true }); if (saveTimer) flush(); if (!pressed) drawHead(); }
        if (readOnly || ui.save.disabled) return;
        ui.save.disabled = true;
        const name = presetName;
        await rx?.settled();
        if (nameNow() !== name) return; // (another preset was chosen while a move was being looked at)
        flush();
        const p = kit.parts.presets;
        try { if (p?.isOn?.()) await p.save(); else document.querySelector('#update_oai_preset')?.click(); } catch { /* it told the user */ }
        if (isOpen) setTimeout(() => { if (isOpen) { drawHead(); if (side === 'changes') drawPane(); } }, 80);
    }

    // ---- Views ----
    async function setView(next) {
        if (!['list', 'graph', 'sent'].includes(next)) next = 'list';
        const ns = kit.parts.nodestudio;
        if (next === 'graph' && !ns?.isOn?.()) next = 'list';
        if (view === 'graph' && next !== 'graph') await leaveGraph();
        view = next; side = 'text'; closeMenu(); hideToast();
        ui.win.classList.toggle('graph', view === 'graph'); ui.body.classList.toggle('graphed', view === 'graph');
        ui.left.hidden = ui.side.hidden = ui.pane.hidden = ui.full.hidden = view === 'graph'; ui.box.hidden = view !== 'graph';
        if (view === 'graph') {
            picked.clear(); many = false; naming = '';
            flush(); drawHead();
            await rx?.settled();
            graphFrom = shotNow();
            await ns.open({ inside: ui.box, find: current });
            if (view !== 'graph' || !isOpen) ns.close();
            return;
        }
        draw();
        if (view === 'sent') { count(); requestAnimationFrame(scrollSent); } else rowEl(current)?.scrollIntoView({ block: 'nearest' });
    }
    // The graph has its own steps back; for the list all of it is one step.
    async function leaveGraph() {
        const was = graphFrom, at = kit.parts.nodestudio?.getState?.().inspectedId;
        graphFrom = null;
        kit.parts.nodestudio?.close?.();
        await loadSections();
        if (was && was.preset === presetName && JSON.stringify([was.prompts, was.order]) !== JSON.stringify([prompts(), order()])) { remember(was); changed(); rx?.follow(R.movedIds(was.order, order()), was.order); }
        if (at && promptOf(at)) current = at;
        edFor = null;
    }

    // ---- Open, close ----
    // at: { view: 'list' | 'graph' | 'sent', id: a prompt, add: start a new one, side: 'changes' | 'regex', expandRegex: true, makeRegex: true }
    async function open(at = {}) {
        if (!on || (ctx()?.mainApi && ctx().mainApi !== 'openai') || kit.dialogOpen?.()) return false;
        if (!await loadManager() || !on) return false;
        await rx?.load();
        if (!isOpen) await rx?.settled(); // (closed right after a move: it is finished first)
        if (!on) return false;
        if (kit.opening?.('prompteditor') === false) return false;
        build();
        kit.parts.promptmgr?.clearSelection?.();
        const name = nameNow(), other = name !== presetName;
        presetName = name;
        const first = !isOpen;
        if (first) returnTo = document.activeElement;
        isOpen = true;
        if (other || (first && leftAs !== markNow())) noUndo(); // (changed elsewhere since: an old list would take that back too)
        if (other) { folded = new Set(); picked.clear(); allRows(); }
        if (first || other) rx?.start();
        if (first) vs?.opened();
        if (saidThere) { saidThere = false; kit.parts.promptmgr?.say?.(''); } // (its Undo would mean another step soon)
        await loadSections();
        if (!isOpen) return false;
        if (at.id && promptOf(at.id)) { current = at.id; if (narrowed() && !shownRows().some(r => r.id === at.id)) allRows(); }
        else if (!promptOf(current)) current = order().map(o => o.identifier).find(promptOf) || '';
        // (what was chosen stands in a folded section: it unfolds)
        const inAuto = autoSections().find(s => s.collapsed && s.promptIds.includes(at.id)), inOwn = sections.find(s => s.collapsed && s.promptIds.includes(at.id));
        if (inAuto) folded.delete(inAuto.id);
        if (inOwn) keepSections(sections.map(s => (s === inOwn ? { ...s, collapsed: false } : s)));
        edFor = null; holdList();
        host.style.display = ''; ui.backdrop.hidden = false; document.documentElement.classList.add('stdesk-prompteditor-open');
        listen();
        await setView(at.view || 'list');
        if (!isOpen) return true;
        if (!Number(mgr.tokenUsage)) count();
        if (at.side === 'changes' && view === 'list') { setSide('changes'); drawPane(); }
        else if (at.side === 'regex' && view === 'list' && rx) { rx.show(); setSide('regex'); drawPane(); }
        else if (at.expandRegex && view === 'list' && rx) { rx.openAtPrompt?.(); warmSoon(); }
        else if (at.makeRegex && view === 'list' && rx) {
            const p = promptOf(current);
            rx.warm();
            if (p && rx.canMake(p)) rx.make(current);
            else drawPane();
        } else {
            warmSoon();
        }
        if (at.add) newPrompt(); else if (view !== 'graph') (rowEl(current)?.querySelector('.name') || ui.win).focus({ preventScroll: true });
        return true;
    }
    // (which regex goes with which prompt: when the window stands)
    function warmSoon() { clearTimeout(regexTimer); regexTimer = setTimeout(() => { if (!isOpen || !rx) return; rx.warm(); if (view === 'list' && side === 'text') drawPane(); }, 60); }
    function close() {
        if (!isOpen) return;
        if (root.activeElement?.matches?.('.rxform [data-f]')) root.activeElement.blur(); // (a field of a regex counts when it is left)
        vs?.settle();
        const typedOrMoved = saveTimer || countTimer || view === 'graph';
        if (naming) { ui.list.querySelector('.sec input, .row input')?.blur(); naming = ''; }
        if (view === 'graph') { const was = graphFrom; graphFrom = null; kit.parts.nodestudio?.close?.(); noUndo(); if (was?.preset === presetName) rx?.follow(R.movedIds(was.order, order()), was.order); }
        isOpen = false; freeList(); edJob++; pressed = drawLater = false; typedFor = ''; leftAs = markNow();
        if (typedOrMoved) { flush(); count(); }
        clearTimeout(regexTimer); ui.regex.replaceChildren(); ui.rxall.replaceChildren(); rx?.end();
        closeMenu(); hideToast(); dragEnd(null, false);
        picked.clear(); many = false; howOpen = false;
        if (ed) { ed.destroy(); ed = null; }
        edFor = null; edOf = ''; places.clear(); lastRow.clear();
        ui.text.replaceChildren(); ui.sent.replaceChildren(); sentMark = ''; swap(ui.list); ui.read.replaceChildren();
        ui.backdrop.hidden = true; view = 'list'; document.documentElement.classList.remove('stdesk-prompteditor-open');
        for (const off of offs.splice(0)) off();
        if (returnTo?.isConnected && returnTo !== document.body) returnTo.focus?.({ preventScroll: true });
        returnTo = null;
        if (panelActive) { if (current) panelCur = current; drawPanelSoon(30); }
    }

    // While it is open: SillyTavern counted again, another preset was chosen, something was saved.
    function listen() {
        if (offs.length) return;
        const c = ctx(), es = c?.eventSource, types = c?.eventTypes || c?.event_types || {};
        const st = (type, fn) => { if (!es || !type) return; es.on(type, fn); offs.push(() => es.removeListener?.(type, fn)); };
        const win = (type, fn, where = window, more) => { where.addEventListener(type, fn, more); offs.push(() => where.removeEventListener(type, fn, more)); };
        st(types.CHAT_COMPLETION_PROMPT_READY, drawSoon);
        st(types.OAI_PRESET_CHANGED_AFTER, () => { clearTimeout(sentTimer); sentTimer = setTimeout(follow, 120); });
        win('stdesk:preset-unsaved', () => { if (isOpen) drawHead(); });
        win('stdesk:prompts-moved', e => { // (copied or moved to another preset: page/promptmgr.js)
            if (!isOpen) return;
            if (e.detail?.changed) { edFor = null; draw(); }
            if (e.detail?.text) say(e.detail.text, e.detail.undo);
        });
        win('keydown', keys, window, true);
        for (const t of ['copy', 'cut', 'paste']) win(t, clipboardEvent, window, true);
        win('pointerup', e => { dragEnd(e, false); release(); }); win('pointercancel', e => { dragEnd(e, false); release(); });
        win('resize', closeMenu);
    }
    async function follow() {
        const name = nameNow();
        if (!isOpen || !await loadManager()) return;
        presetName = name; noUndo(); rx?.start(); vs?.loadCame(); stays.clear(); edFor = null; edOf = ''; places.clear(); picked.clear(); naming = ''; folded = new Set();
        await loadSections();
        if (!isOpen) return;
        if (!promptOf(current)) current = order().map(o => o.identifier).find(promptOf) || '';
        if (view === 'graph') { graphFrom = shotNow(); drawHead(); } else draw();
        warmSoon();
    }
    const typing = e => { const n = e.composedPath()[0]; return !!n?.closest?.('input:not([type=checkbox]), select, textarea, .cm-editor') || !!n?.isContentEditable; };
    function keys(e) {
        if (!isOpen || kit.parts.promptmgr?.getState?.().migrateOpen || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, k = LK.latin(e);
        if (!e.composedPath().includes(host) && document.activeElement !== document.body) return;
        const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
        if (ctrl && k === 's') { stop(); save(); return; }
        if (e.altKey && !ctrl && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && view === 'list' && side === 'text' && ui.menu.hidden && vs?.of(current)) { stop(); vs.step(e.key === 'ArrowLeft' ? -1 : 1); return; }
        if (view === 'graph' || typing(e)) return; // (the graph has its own)
        if (view === 'sent' && ui.menu.hidden && sm?.keys(e)) { stop(); return; }
        if (e.repeat && ((ctrl && (k === 'x' || k === 'v')) || (e.shiftKey && (e.key === 'Delete' || e.key === 'Insert')))) { stop(); return; } // (held down: once)
        if (ctrl && k === 'z' && !e.shiftKey) { stop(); if (!undoLastSync()) say('Nothing to undo.'); return; }
        if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { stop(); if (redo.length) redoLast(); return; }
        if (ctrl && k === 'f') { stop(); ui.find.focus(); ui.find.select(); return; }
        if (!ui.menu.hidden || view !== 'list' && view !== 'sent') return;
        const at = root.activeElement?.closest?.('.row')?.dataset.id;
        if (!at) return;
        if (e.altKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { stop(); step(forKeys(at), e.key === 'ArrowUp' ? -1 : 1); return; }
        // The keys everybody knows from Windows (shared/listkeys.js)
        const what = LK.listKey(e), now = performance.now(), onName = root.activeElement.matches('.name'), all = [...ui.list.querySelectorAll('.row')], i = all.findIndex(r => r.dataset.id === at);
        const go = k => { const id = all[k]?.dataset.id; if (!id) return; if (e.shiftKey && LK.moves(what)) { if (!all.some(r => r.dataset.id === lastPicked)) lastPicked = at; pick(id, e); } else if (!many) pick(id); rowEl(id)?.querySelector('.name').focus({ preventScroll: true }); rowEl(id)?.scrollIntoView({ block: 'nearest' }); };
        if (what === 'letter' || (e.key === ' ' && onName && what && typer.busy(now))) { stop(); go(typer.type(e.key, all.map(r => r.querySelector('.name').textContent), i, now)); return; }
        if (LK.moves(what)) { stop(); go(LK.jump(what, i, all.length, Math.floor(ui.list.clientHeight / 38) - 1)); return; }
        if (what === 'held') { stop(); return; }
        if (!what || view !== 'list' || ((what === 'toggle' || what === 'open') && !onName)) return; // (a button in the row does its own)
        stop();
        if (what === 'all') { picked = new Set(visibleIds()); lastPicked = at; drawList(); return; }
        if (what === 'open') { pick(at); if (!many) intoText(at); else rowEl(at)?.querySelector('.name').focus({ preventScroll: true }); return; }
        if (readOnly) { say('This SillyTavern can only be read here.'); return; }
        const ids = forKeys(at), first = ids.includes(at) ? at : ids[0];
        if (what === 'toggle') { if (can.toggle(promptOf(first))) toggle(ids, !order().find(o => o.identifier === first)?.enabled); else say('SillyTavern needs this one: it is always on.'); } else if (what === 'delete') { takeOut(ids, true); toList(); } else if (what === 'duplicate') duplicate(ids); else if (what === 'rename') startNaming(at);
    }
    // (the editor can still be loading)
    function intoText(id, tries = 40) { if (!isOpen || current !== id || promptOf(id)?.marker || side !== 'text') return; if (ed && edFor === id && ed.host.isConnected) ed.view.focus(); else if (tries) setTimeout(() => intoText(id, tries - 1), 50); }
    const undoLastSync = () => { if (!undo.length) return false; undoLast(); return true; };

    // ---- Panel list implementation (Batch 52) ----
    const panelRowEl = id => panelUi?.list?.querySelector(`.row[data-id="${CSS.escape(id)}"]`) || null;
    const panelVisibleIds = () => panelRows.map(r => r.id);
    const panelNarrowed = () => !!panelOnly || !!panelQuery.trim();
    const panelShownRows = () => {
        let all = rowsNow();
        if (panelOnly) {
            const has = panelOnly === 'changed' && new Set(changesNow().map(c => c.id));
            all = all.filter(r => { if (has ? has.has(r.id) : r.on) panelStays.add(r.id); return panelStays.has(r.id); });
        }
        return panelQuery.trim() ? all.filter(r => R.matches(r, panelQuery)) : all;
    };
    function showPanelOnly(what) {
        panelOnly = what; panelStays.clear();
        if (!panelUi) return;
        for (const b of panelUi.tb.querySelectorAll('.only')) b.setAttribute('aria-pressed', String(b.dataset.only === panelOnly));
    }
    function panelAllRows() {
        const yes = panelNarrowed() || !!panelQuery;
        panelQuery = '';
        if (panelUi) panelUi.find.value = '';
        showPanelOnly('');
        return yes;
    }
    function readExtLocks() {
        const next = new Map();
        const stList = document.querySelector('#completion_prompt_manager_list');
        if (stList) {
            for (const li of stList.querySelectorAll('li[data-pm-identifier]')) {
                const id = li.dataset.pmIdentifier;
                if (!id) continue;
                const tog = li.querySelector('.prompt-manager-toggle-action');
                const owned = li.classList.contains('wl-prompt-owned') || tog?.getAttribute('aria-disabled') === 'true';
                if (owned) next.set(id, { locked: true, title: tog?.title || 'Controlled by an extension' });
            }
        }
        const changedLocks = next.size !== panelExtLocks.size || [...next].some(([k, v]) => panelExtLocks.get(k)?.title !== v.title);
        panelExtLocks = next;
        return changedLocks;
    }
    function triggerExtLocked(id) {
        const lock = panelExtLocks.get(id);
        const tog = document.querySelector(`#completion_prompt_manager_list li[data-pm-identifier="${CSS.escape(id)}"] .prompt-manager-toggle-action`);
        if (tog) {
            tog.click();
        } else if (lock?.title) {
            say(lock.title);
        }
    }
    function ensureHideStyle() {
        if (hideStyle?.isConnected) return;
        hideStyle = document.createElement('style');
        hideStyle.id = HIDE_STYLE_ID;
        hideStyle.textContent = 'body.stdesk-pe-panel #completion_prompt_manager { display: none !important; }';
        document.head.append(hideStyle);
    }
    function removeHideStyle() {
        document.body.classList.remove('stdesk-pe-panel');
        hideStyle?.remove(); hideStyle = null;
    }
    const PANEL_OV_LOOK = `
        :host { all: initial; position: fixed; left: 0; top: 0; width: 100vw; height: 100dvh; z-index: 5100; pointer-events: none; font-family: var(--mainFontFamily, 'Noto Sans', sans-serif); font-size: 13.5px; line-height: 1.35; color: var(--SmartThemeBodyColor, #e8ebf0); --line: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, transparent); --soft: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); --hot: var(--SmartThemeQuoteColor, #e18a24); --solid: var(--stdesk-solid, color-mix(in srgb, var(--SmartThemeBlurTintColor, #1f232c) 97%, #000)); }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
        button:disabled { opacity: 0.42; cursor: default; }
        .ico { flex: 0 0 auto; width: 28px; height: 28px; border-radius: 7px; display: grid; place-items: center; opacity: 0.78; }
        .ico:hover, .ico:focus-visible { opacity: 1; background: var(--soft); }
        .menu { position: fixed; z-index: 2; pointer-events: auto; min-width: 224px; max-width: 330px; max-height: min(480px, calc(100dvh - 24px)); overflow-y: auto; padding: 6px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 11px; background: var(--solid); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5); }
        .item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 31px; padding: 0 10px; border-radius: 7px; text-align: left; font-size: 13px; }
        .item:hover:not(:disabled), .item:focus-visible { background: var(--soft); }
        .item span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .item small { opacity: 0.8; font-size: 12px; } .item i { color: var(--hot); font-size: 12px; }
        .menu .line { display: flex; align-items: center; } .menu .line .item { flex: 1 1 auto; min-width: 0; width: auto; } .menu .imore { width: 28px; height: 28px; opacity: 0.55; font-size: 12px; } .menu .imore:hover, .menu .imore:focus-visible { opacity: 1; }
        .menu input { width: 100%; height: 30px; padding: 0 9px; border: 1px solid var(--hot); border-radius: 7px; background: var(--soft); color: inherit; font: inherit; outline: none; }
        .menu hr { border: 0; border-top: 1px solid var(--line); margin: 5px 8px; }
        .menu p { margin: 4px 10px; font-size: 12px; opacity: 0.8; }
        .toast { position: fixed; left: 50%; top: max(12px, calc(100dvh - 64px)); transform: translateX(-50%); max-width: calc(100vw - 40px); pointer-events: auto; display: flex; align-items: center; gap: 12px; padding: 9px 15px; border: 1px solid var(--SmartThemeBorderColor, #444); border-radius: 10px; background: var(--solid); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); z-index: 3; font-size: 13px; }
        .toast button { color: var(--hot); font-weight: 600; }
    `;
    function buildPanelHost() {
        if (panelHost) return;
        panelHost = document.createElement('div');
        panelHost.setAttribute('data-stdesk-part', PANEL_PART);
        panelHost.setAttribute('data-stdesk-no-wheel', '1');
        panelRoot = kit.shadow ? kit.shadow(panelHost) : panelHost.attachShadow({ mode: 'open' });
        const link = href => Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
        const tb = el('div', 'tb');
        const find = el('input', 'find');
        find.type = 'text'; find.placeholder = 'Find a prompt'; find.dataset.guide = 'ui-plus-pe-find';
        find.setAttribute('aria-label', 'Find a prompt by its name or text');
        find.addEventListener('input', () => { panelQuery = find.value; drawPanelList(); });
        const chip = (what, text, title) => {
            const b = btn('only', text, 'ui-plus-pe-only', () => {
                showPanelOnly(panelOnly === what ? '' : what);
                panelPicked.clear();
                drawPanelList();
                panelRowEl(panelCur)?.scrollIntoView({ block: 'nearest' });
            }, title);
            b.dataset.only = what; b.setAttribute('aria-label', text); b.setAttribute('aria-pressed', 'false');
            return b;
        };
        const add = btn('add', '+ Add', 'ui-plus-pe-add', e => { if (!closePanelMenu()) openPanelAddMenu(e); });
        add.disabled = readOnly;
        const more = btn('ico more', undefined, 'ui-plus-pe-more', e => { if (!closePanelMenu()) openPanelMoreMenu(e); }, 'More for the prompt list');
        more.append(icon('fa-ellipsis'));
        tb.append(find, chip('on', 'On', 'Only those that are on'), chip('changed', 'Changed', 'Only what changed since the preset was saved'), add, more);

        const list = el('div', 'list');
        list.addEventListener('pointerdown', panelDragStart);
        list.addEventListener('pointermove', panelDragMove);
        list.addEventListener('pointerup', e => panelDragEnd(e));
        list.addEventListener('pointercancel', e => panelDragEnd(e, false));
        list.addEventListener('contextmenu', e => {
            const id = e.target.closest?.('.row')?.dataset.id;
            const byKey = panelByMenuKey; panelByMenuKey = false;
            if (!id || (e.shiftKey && !byKey)) return;
            e.preventDefault();
            if (!panelPicked.has(id)) { panelPicked.clear(); panelCur = id; drawPanelList(); }
            const anchor = byKey ? panelRowEl(id)?.querySelector('.act-more') || panelRowEl(id)?.querySelector('.name') : null;
            openPanelMenu(id, byKey ? null : e.clientX, byKey ? null : e.clientY, anchor);
        });
        const manyBar = el('div', 'many'); manyBar.hidden = true;
        panelRoot.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), Object.assign(el('style'), { textContent: PANEL_LOOK }), tb, list, manyBar);
        panelRoot.addEventListener('pointerdown', e => { panelByMenuKey = false; if (e.button === 0) panelPressed = true; }, true);
        panelRoot.addEventListener('keydown', e => { if (e.key !== 'Shift') panelByMenuKey = LK.menuKey(e); }, true);
        for (const t of ['keydown', 'keyup', 'keypress']) panelHost.addEventListener(t, e => e.stopPropagation());

        // Separate body-mounted overlay for menu & toast so they are never clipped or trapped in #left-nav-panel's stacking context
        panelOvHost = document.createElement('div');
        panelOvHost.setAttribute('data-stdesk-part', 'promptlist-ov');
        panelOvHost.setAttribute('data-stdesk-no-wheel', '1');
        panelOvRoot = kit.shadow ? kit.shadow(panelOvHost) : panelOvHost.attachShadow({ mode: 'open' });
        const menu = el('div', 'menu'); menu.hidden = true; menu.setAttribute('role', 'menu');
        menu.addEventListener('keydown', panelMenuKeys);
        const toast = el('div', 'toast'); toast.hidden = true; toast.setAttribute('role', 'status');
        panelOvRoot.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), Object.assign(el('style'), { textContent: PANEL_OV_LOOK }), menu, toast);
        for (const t of ['keydown', 'keyup', 'keypress', 'mousedown', 'pointerdown', 'click']) panelOvHost.addEventListener(t, e => e.stopPropagation());
        document.body.append(panelOvHost);

        panelUi = { tb, find, add, more, list, many: manyBar, menu, toast, drop: el('div', 'drop') };
    }
    function closePanelMenu() {
        if (!panelUi || panelUi.menu.hidden) return false;
        panelMenuBack = null;
        const inMenu = !!panelOvRoot?.activeElement?.closest?.('.menu');
        panelUi.menu.hidden = true;
        panelMenuFrom?.setAttribute('aria-expanded', 'false');
        if (panelMenuRowId) { panelRowEl(panelMenuRowId)?.classList.remove('menu-open'); panelMenuRowId = ''; }
        if (inMenu && panelMenuFrom) {
            if (panelMenuFrom.isConnected) panelMenuFrom.focus({ preventScroll: true });
            else toList();
        }
        panelMenuFrom = null;
        return true;
    }
    function openPanelMenuItems(items, at, from = null, rowId = '') {
        if (!panelUi) return;
        closePanelMenu();
        const m = panelUi.menu;
        m.replaceChildren(...items.filter(Boolean).map(x => {
            if (x === '-') return el('hr');
            if (x.note) return el('p', '', x.note);
            if (x.field !== undefined) {
                const i = el('input'); i.value = x.field; i.dataset.guide = 'ui-plus-pe-versions'; i.setAttribute('aria-label', 'Name');
                const end = (v, keepOpen) => { if (!panelMenuBack) return; panelMenuBack = null; closePanelMenu(); x.done(v, keepOpen); };
                i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); end(i.value, true); } });
                panelMenuBack = () => end(null, true); i.keep = () => end(i.value, false);
                return i;
            }
            const [text, run, { small, on: ticked, off, more } = {}] = x;
            const b = btn('item', undefined, rowId ? 'ui-plus-pm-ctx' : 'ui-plus-pe-menu', () => { closePanelMenu(); run(); });
            b.append(el('span', '', text));
            if (small) b.append(el('small', '', small));
            if (ticked) { b.append(icon('fa-check')); b.setAttribute('aria-pressed', 'true'); }
            b.disabled = !!off; b.setAttribute('role', 'menuitem');
            if (!more) return b;
            const line = el('div', 'line'), dots = btn('ico imore', undefined, 'ui-plus-pe-menu', () => { closePanelMenu(); more(); }, `More for ${text}`);
            dots.append(icon('fa-ellipsis')); line.append(b, dots); b.more = more;
            return line;
        }));
        m.hidden = false; panelMenuFrom = from; panelMenuRowId = rowId;
        if (rowId) panelRowEl(rowId)?.classList.add('menu-open');
        from?.setAttribute('aria-expanded', 'true');
        const r = from?.getBoundingClientRect();
        const w = m.offsetWidth || 224, h = m.offsetHeight || 200;
        const [x, y] = panelMenuAt = (at && at[0] != null) ? at : r ? [r.right - w, r.bottom + 4] : [160, 160];
        m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, Math.round(x)))}px`;
        m.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, Math.round(y)))}px`;
        const first = m.querySelector('input') || m.querySelector('.line .item[aria-pressed]') || m.querySelector('.item:not(:disabled)');
        first?.focus({ preventScroll: true }); if (first?.matches('input')) first.select();
    }
    const panelMenuKeys = e => {
        if (e.key === 'ArrowRight' && !e.altKey && panelOvRoot?.activeElement?.more) { const { more } = panelOvRoot.activeElement; e.preventDefault(); e.stopPropagation(); closePanelMenu(); more(); return; }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault(); e.stopPropagation();
        const all = [...panelUi.menu.querySelectorAll('.item:not(:disabled)')], i = all.indexOf(panelOvRoot.activeElement);
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
    };
    async function openPanelMenu(id, x, y, from = null) {
        if (!panelActive || !panelUi || !await ensurePanelReady()) return;
        const ids = idsFor(id);
        openPanelMenuItems(promptItems(ids, { inPanel: true }), x != null ? [x, y] : null, from, id);
    }
    function openPanelVersionsMenu(id, from) {
        if (!vs || !panelUi) return;
        const rec = vs.of(id);
        const p = promptOf(id);
        const items = rec
            ? vs.items(id, list => openPanelMenuItems(list, panelMenuAt, from, id))
            : [
                ['New version', () => vs.add([id]), { off: readOnly || !p || !!p.marker }],
                vs.cameItem(id),
            ].filter(Boolean);
        if (!items.length) return;
        openPanelMenuItems(items, null, from, id);
    }
    function openPanelAddMenu(e) {
        const rest = R.notInList(prompts(), order());
        openPanelMenuItems([
            ['New prompt', newPrompt, { off: readOnly }],
            rest.length > 0 && '-',
            rest.length > 0 && { note: 'In this preset, not in the list:' },
            ...rest.map(p => [R.plainName(p), () => { act(() => { insert(p.identifier); }); revealPanel(p.identifier); panelCur = p.identifier; drawPanel(); }, { off: readOnly }]),
        ], null, e.currentTarget);
    }
    function openPanelMoreMenu(e) {
        const secs = [...sections, ...autoSections()];
        const anyOpen = secs.some(s => !s.collapsed);
        const jumpItems = () => {
            const ord = order();
            const out = [
                ['Top', () => { const id = ord[0]?.identifier; if (id) revealPanel(id, true); }],
                ord.some(o => o.identifier === 'chatHistory') && ['Chat History', () => revealPanel('chatHistory', true)],
                ['Bottom', () => { const id = ord.at(-1)?.identifier; if (id) revealPanel(id, true); }],
            ];
            if (secs.length) {
                out.push('-');
                for (const s of secs) {
                    out.push([s.name, () => {
                        const target = panelUi.list.querySelector(`.sec[data-section="${CSS.escape(s.id)}"]`) || panelRowEl(s.promptIds[0]);
                        if (target) { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
                    }, { small: String((s.promptIds || []).filter(x => x !== s.dividerId).length) }]);
                }
            }
            return out;
        };
        const rxTotal = rx?.total?.() || 0;
        openPanelMenuItems([
            ['Choose several', () => { panelMany = true; panelPicked = new Set(); drawPanelList(); }, { small: 'Ctrl+click' }],
            ['Jump to…', () => openPanelMenuItems(jumpItems(), panelMenuAt, e.currentTarget)],
            ['Compact list', async () => {
                groupState = { ...(groupState || { showCheckboxes: false, sections }), compact: !groupState?.compact };
                await store('saveGroups', presetName, groupState);
                drawPanel();
            }, { on: !!groupState?.compact }],
            secs.length > 0 && [anyOpen ? 'Fold all sections' : 'Unfold all sections', async () => {
                const fold = anyOpen;
                for (const s of autoSections()) { if (fold) folded.add(s.id); else folded.delete(s.id); }
                if (sections.length) await keepSections(sections.map(s => ({ ...s, collapsed: fold })));
                drawPanel();
            }],
            '-',
            ['Graph', () => open({ view: 'graph', id: panelCur || current })],
            ['What is sent', () => open({ view: 'sent', id: panelCur || current })],
            ['What changed since saving', () => open({ view: 'list', side: 'changes' })],
            rxTotal > 0 && ['All regexes', () => open({ view: 'list', side: 'regex' }), { small: String(rxTotal) }],
            vs?.others().length > 0 && ['All to their original', () => vs.toOriginals(), { small: String(vs.others().length), off: readOnly }],
            vs?.compared().length > 0 && ['Back to mine', () => vs.toMine(), { small: String(vs.compared().length), off: readOnly }],
            undo.length > 0 && ['Undo', undoLast, { small: 'Ctrl+Z' }],
            redo.length > 0 && ['Redo', redoLast, { small: 'Ctrl+Y' }],
            kit.parts.presets?.isOn?.() && ['Export the preset…', () => { flush(); kit.parts.presets.openExportDialog(presetName); }],
        ], null, e.currentTarget);
    }
    function drawPanelSoon(ms = 60) {
        clearTimeout(panelDrawTimer);
        panelDrawTimer = setTimeout(() => {
            if (!panelActive || isOpen) return;
            if (panelPressed) { panelDrawLater = true; return; }
            if (!panelDrag && !panelNaming) drawPanel();
        }, ms);
    }
    function drawPanel() {
        if (!panelActive || !panelUi || !mgr) return;
        if (rx && !rx.state().works && !rxRetrying) {
            rxRetrying = true;
            rx.load().finally(() => {
                rxRetrying = false;
                if (panelActive && !isOpen && rx?.state().works) drawPanelSoon(20);
            });
        }
        panelUi.list.classList.toggle('compact', !!groupState?.compact);
        panelUi.add.disabled = readOnly;
        drawPanelList();
    }
    function drawPanelList() {
        if (!panelActive || !panelUi || !mgr) return;
        if (panelSwapping) { setTimeout(drawPanelList, 0); return; }
        if (panelPressed) { panelDrawLater = true; return; }
        const focusRow = panelRoot?.activeElement?.closest?.('.row')?.dataset.id;
        const focusSel = panelRoot?.activeElement?.matches?.('.sw') ? '.sw'
            : panelRoot?.activeElement?.matches?.('.act-ver') ? '.act-ver'
            : panelRoot?.activeElement?.matches?.('.act-rx') ? '.act-rx'
            : panelRoot?.activeElement?.matches?.('.act-dup') ? '.act-dup'
            : panelRoot?.activeElement?.matches?.('.act-more') ? '.act-more' : '.name';
        const had = panelRoot?.activeElement;
        panelRows = panelShownRows();
        versNow = vs?.all() || {};
        oddNow = sm?.odd() || new Map();
        const rxCounts = rx?.counts?.() || {};
        panelItems = R.groupRows(panelRows, sections, { auto: autoSections(), open: panelNarrowed() });
        const next = panelItems.map(it => (it.section ? panelSectionRow(it) : keptPanelRow(it.row, it.inside, rxCounts[it.row.id] || 0)));
        if (!panelItems.length) {
            next.push(el('div', 'empty', panelQuery.trim() ? 'Nothing found.' : panelOnly === 'changed' ? 'Nothing changed since the preset was saved.' : panelOnly ? 'All are off.' : 'No prompts here.'));
        }
        const was = [...panelUi.list.children].filter(n => n !== panelUi.drop);
        const here = new Set(was);
        if (was.length === next.length && next.every((n, i) => n === was[i] || !here.has(n))) {
            panelSwapping = true;
            try { next.forEach((n, i) => { if (n !== was[i]) was[i].replaceWith(n); }); }
            finally { panelSwapping = false; }
        } else {
            panelSwapping = true;
            try { panelUi.list.replaceChildren(...next); }
            finally { panelSwapping = false; }
        }
        if (focusRow && !panelNaming && panelRoot.activeElement !== had) {
            panelRowEl(focusRow)?.querySelector(focusSel)?.focus({ preventScroll: true });
        }
        drawPanelMany();
    }
    function keptPanelRow(r, inside, rxCount) {
        const lock = panelExtLocks.get(r.id);
        const ver = versNow[r.id];
        const verSig = ver ? `${ver.on}/${ver.list.length}` : '';
        const sig = panelNaming === `p:${r.id}` ? null : JSON.stringify([r.name, r.stName, r.on, r.canToggle, r.tokens, r.about, inside, verSig, rxCount, oddNow.get(r.id) || '', lock?.title || '', readOnly]);
        let row = panelLastRow.get(r.id);
        if (sig === null || !row || panelKept.get(row) !== sig) {
            row = panelPromptRow(r, inside, rxCount, lock);
            panelKept.set(row, sig);
            panelLastRow.set(r.id, row);
        }
        row.classList.toggle('cur', r.id === panelCur);
        row.classList.toggle('sel', panelPicked.has(r.id));
        return row;
    }
    function panelPromptRow(r, inside, rxCount, lock) {
        const row = el('div', `row${r.on ? '' : ' off'}${inside ? ' in' : ''}${r.id === panelCur ? ' cur' : ''}${panelPicked.has(r.id) ? ' sel' : ''}`);
        row.dataset.id = r.id; row.dataset.guide = 'ui-plus-pe-row';
        const grip = el('span', 'grip'); grip.append(icon('fa-grip-vertical')); grip.title = 'Drag to move';
        const sw = btn('sw', undefined, 'ui-plus-pe-switch', e => {
            e.stopPropagation();
            const liveLock = panelExtLocks.get(r.id);
            if (liveLock) { triggerExtLocked(r.id); return; }
            toggle(panelPicked.size > 1 && panelPicked.has(r.id) ? [...panelPicked] : [r.id], !r.on);
        });
        sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(r.on));
        sw.setAttribute('aria-label', lock ? `${r.name} (${lock.title})` : r.name);
        if (lock) { sw.classList.add('ext-locked'); sw.setAttribute('aria-disabled', 'true'); sw.title = lock.title; }
        else sw.disabled = !r.canToggle || readOnly;

        const name = panelNaming === `p:${r.id}` ? panelRowName(r) : btn('name', r.name, 'ui-plus-pe-row', e => panelPick(r.id, e));
        if (!name.matches('input')) name.title = r.stName && r.stName !== r.name ? `${r.name} (${r.stName})` : r.name;

        const acts = el('span', 'acts');
        if (!r.filled) {
            const verRec = versNow[r.id];
            const verBtn = btn(`act act-ver${verRec ? ' has' : ''}`, undefined, 'ui-plus-pe-versions', e => {
                e.stopPropagation();
                if (panelMenuFrom === verBtn && closePanelMenu()) return;
                panelCur = r.id; drawPanelList();
                openPanelVersionsMenu(r.id, panelRowEl(r.id)?.querySelector('.act-ver') || verBtn);
            }, verRec ? `Versions of ${r.name} (${vs.place(verRec)})` : `Versions of ${r.name}`);
            verBtn.setAttribute('aria-haspopup', 'menu');
            verBtn.append(icon('fa-code-branch'));
            if (verRec) verBtn.append(el('span', '', vs.place(verRec)));
            acts.append(verBtn);
        }
        const rxBtn = btn(`act act-rx${rxCount > 0 ? ' has' : ''}`, undefined, 'ui-plus-pe-regexes', e => {
            e.stopPropagation();
            if (rxCount > 0) open({ id: r.id, expandRegex: true });
            else open({ id: r.id, makeRegex: true });
        }, rxCount > 0 ? `${rxCount} regex${rxCount === 1 ? '' : 'es'} for ${r.name}` : `Regexes for ${r.name}`);
        rxBtn.append(el('span', '', rxCount > 0 ? `.* ${rxCount}` : '.*'));
        acts.append(rxBtn);
        if (!r.filled) {
            const dupBtn = btn('act act-dup', undefined, 'ui-plus-pe-own', e => {
                e.stopPropagation();
                duplicate([r.id]);
            }, `Duplicate ${r.name}`);
            dupBtn.disabled = readOnly;
            dupBtn.append(icon('fa-clone'));
            acts.append(dupBtn);
        }
        const moreBtn = btn('act act-more', undefined, 'ui-plus-pe-own', e => {
            e.stopPropagation();
            if (panelMenuFrom === moreBtn && closePanelMenu()) return;
            if (!panelPicked.has(r.id)) { panelPicked.clear(); panelCur = r.id; drawPanelList(); }
            openPanelMenu(r.id, null, null, panelRowEl(r.id)?.querySelector('.act-more') || moreBtn);
        }, `More for ${r.name}`);
        moreBtn.setAttribute('aria-haspopup', 'menu');
        moreBtn.append(icon('fa-ellipsis'));
        acts.append(moreBtn);

        const tok = el('span', 'tok', r.on && r.tokens ? (r.about ? '~' : '') + R.sizeText(r.tokens) : '—');
        if (r.tokens && r.on) tok.title = `${r.about ? 'about ' : ''}${r.tokens.toLocaleString()} tokens`;

        row.append(grip, sw, name);
        if (oddNow.has(r.id) && sm?.sign) {
            const s = sm.sign(oddNow.get(r.id), () => open({ id: r.id, view: 'sent' }));
            s.classList.add('odd');
            row.append(s);
        }
        row.append(acts, tok);
        return row;
    }
    function panelRowName(r) {
        const i = el('input', 'rowname'); let done = false;
        i.value = r.name; i.dataset.guide = 'ui-plus-pe-name'; i.setAttribute('aria-label', 'Name');
        const end = (keep, back) => {
            if (done) return; done = true; panelNaming = '';
            const v = i.value.trim(), p = promptOf(r.id);
            if (!(keep && v && p && v !== r.name && act(() => { p.name = v; }))) drawPanel();
            if (back) toList();
        };
        i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); end(true, true); } });
        i.addEventListener('blur', () => end(true));
        i.cancel = () => end(false, true);
        requestAnimationFrame(() => { i.focus(); i.select(); });
        return i;
    }
    function panelSectionRow({ section: s, count: n, row }) {
        const line = el('div', 'sec');
        line.dataset.section = s.id;
        if (panelNaming === s.id) {
            const i = el('input'); i.value = s.name; i.dataset.guide = 'ui-plus-pe-section'; i.setAttribute('aria-label', 'Name of the section');
            let done = false;
            const end = keep => { if (done) return; done = true; panelNaming = ''; const v = i.value.trim(); if (keep && v && v !== s.name) editSection(s.id, { name: v }); else drawPanel(); };
            i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) end(true); });
            i.addEventListener('blur', () => end(true));
            i.cancel = () => end(false);
            line.append(i);
            requestAnimationFrame(() => { i.focus(); i.select(); });
            return line;
        }
        const fold = btn('fold', undefined, 'ui-plus-pe-section', () => {
            if (s.auto) { if (!folded.delete(s.id)) folded.add(s.id); drawPanel(); }
            else editSection(s.id, { collapsed: !s.collapsed });
        });
        const dot = el('i', 'dot'); dot.style.background = s.auto ? 'var(--line)' : s.color;
        fold.setAttribute('aria-expanded', String(!s.collapsed));
        fold.append(icon(s.collapsed ? 'fa-chevron-right' : 'fa-chevron-down'), dot, el('span', '', s.name), el('small', '', `(${n})`));
        const more = btn('ico', undefined, 'ui-plus-pe-section', e => {
            const ids = s.promptIds.filter(id => id !== s.dividerId);
            openPanelMenuItems([
                ['All on', () => toggle(ids, true)],
                ['All off', () => toggle(ids, false)],
                ['Choose all', () => { panelPicked = new Set(ids); drawPanelList(); }],
                ...quickItem(ids.length ? [{ s: s.name, ids }] : []),
                !s.auto && '-',
                !s.auto && ['Rename', () => { panelNaming = s.id; drawPanelList(); }],
                !s.auto && ['Remove the heading', () => { remember(); keepSections(sections.filter(x => x.id !== s.id)).then(drawPanel); say('The heading is gone, the prompts stay.', true); }],
                s.auto && row && '-',
                s.auto && row && ['Edit this line', () => open({ id: row.id })],
            ], null, e.currentTarget);
        }, 'More for this section');
        more.append(icon('fa-ellipsis'));
        line.append(fold, more);
        return line;
    }
    function drawPanelMany() {
        for (const id of [...panelPicked]) if (!order().some(o => o.identifier === id)) panelPicked.delete(id);
        const yes = panelMany || panelPicked.size > 1;
        panelUi.many.hidden = !yes;
        if (!yes) return;
        const ids = order().map(o => o.identifier).filter(id => panelPicked.has(id));
        const b = (text, run) => { const x = btn('', text, 'ui-plus-pe-many', run); x.disabled = !ids.length; return x; };
        const done = btn('ico', undefined, 'ui-plus-pe-many', panelLetGo, 'Choose none (Esc)'); done.append(icon('fa-xmark'));
        panelUi.many.replaceChildren(
            el('span', '', `${ids.length} chosen`),
            b('On', () => toggle(ids, true)),
            b('Off', () => toggle(ids, false)),
            b('Section', () => newSection(ids)),
            b('Copy to…', () => { flush(); kit.parts.promptmgr?.openMigrateDialog?.(ids); }),
            b('Take out', () => takeOut(ids, false)),
            b('Delete', () => takeOut(ids, true)),
            done,
        );
    }
    function panelLetGo() {
        if (!panelMany && panelPicked.size < 2) return false;
        panelMany = false; panelPicked.clear(); drawPanelList();
        return true;
    }
    function panelPick(id, e, openEditor = true) {
        if (e?.shiftKey && panelLastPicked) {
            const all = [...panelUi.list.querySelectorAll('.row')].map(r => r.dataset.id);
            const [x, y] = [all.indexOf(panelLastPicked), all.indexOf(id)].sort((m, n) => m - n);
            if (x >= 0) { panelPicked = new Set(all.slice(x, y + 1)); drawPanelList(); return; }
        }
        if (panelMany || e?.ctrlKey || e?.metaKey) {
            if (!panelMany && !panelPicked.size && panelCur && panelCur !== id && panelVisibleIds().includes(panelCur)) panelPicked.add(panelCur);
            if (!panelPicked.delete(id)) panelPicked.add(id);
            panelLastPicked = id; drawPanelList();
            return;
        }
        panelPicked.clear();
        panelCur = id; panelLastPicked = id;
        drawPanelList();
        if (openEditor) open({ id });
    }
    function revealPanel(id, flash = false) {
        if (!panelActive || !panelUi) return false;
        if (!panelRowEl(id)) {
            panelAllRows();
            const inAuto = autoSections().find(s => s.collapsed && s.promptIds.includes(id));
            const inOwn = sections.find(s => s.collapsed && s.promptIds.includes(id));
            if (inAuto) folded.delete(inAuto.id);
            if (inOwn) keepSections(sections.map(s => (s === inOwn ? { ...s, collapsed: false } : s)));
            drawPanelList();
        }
        const row = panelRowEl(id);
        if (!row) return false;
        panelCur = id;
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (flash) {
            row.classList.add('flash');
            setTimeout(() => row.classList.remove('flash'), 1200);
        }
        return true;
    }
    function panelDragStart(e) {
        const grip = e.target.closest?.('.grip'), row = e.target.closest?.('.row');
        if (!row || e.button !== 0 || readOnly || (!grip && e.pointerType === 'touch') || (!grip && !e.target.closest('.name'))) return;
        panelDrag = { ids: idsFor(row.dataset.id), y: e.clientY, x: e.clientX, moving: false, before: undefined, pointer: e.pointerId };
        if (grip) e.preventDefault();
    }
    function panelDragMove(e) {
        if (!panelDrag || e.pointerId !== panelDrag.pointer) return;
        if (e.pointerType !== 'touch' && !(e.buttons & 1)) { panelDragEnd(null, false); return; }
        if (!panelDrag.moving) {
            if (Math.abs(e.clientY - panelDrag.y) < 5) return;
            panelDrag.moving = true;
            try { panelUi.list.setPointerCapture(e.pointerId); } catch { /* continues */ }
        }
        panelUi.list.style.cursor = e.ctrlKey ? 'copy' : 'grabbing';
        const box = panelUi.list.getBoundingClientRect();
        const lines = [...panelUi.list.children].filter(n => n.matches('.row, .sec')).map(n => ({ n, r: n.getBoundingClientRect() }));
        const at = lines.findIndex(l => e.clientY < l.r.top + l.r.height / 2), all = order().map(o => o.identifier);
        const firstOf = l => (l.n.matches('.row') ? l.n.dataset.id : (s => all.find(id => s?.promptIds.includes(id)))(panelItems.find(i => i.section?.id === l.n.dataset.section)?.section));
        panelDrag.before = at < 0 ? null : firstOf(lines[at]) ?? null;
        if (at < 0 && panelNarrowed() && panelRows.length) {
            const i = all.indexOf(panelRows[panelRows.length - 1].id);
            panelDrag.before = all[i + 1] ?? null;
        }
        const y = at < 0 ? (lines[lines.length - 1]?.r.bottom ?? box.top) : lines[at].r.top;
        panelUi.drop.style.top = `${y - box.top - 1}px`;
        if (!panelUi.drop.isConnected) panelUi.list.append(panelUi.drop);
    }
    function panelDragEnd(e, drop = true) {
        if (!panelDrag || (e && e.pointerId !== panelDrag.pointer)) return;
        const d = panelDrag;
        panelDrag = null; panelUi?.drop.remove();
        if (panelUi) panelUi.list.style.cursor = '';
        if (!d.moving) return;
        const eat = c => { c.stopPropagation(); c.preventDefault(); };
        panelUi.list.addEventListener('click', eat, { capture: true, once: true });
        setTimeout(() => panelUi?.list.removeEventListener('click', eat, true), 60);
        if (drop && d.before !== undefined) {
            if (e?.ctrlKey && !readOnly) duplicate(d.ids, d.before);
            else moveTo(d.ids, d.before);
        }
    }
    function panelRelease() {
        panelPressed = false;
        if (panelDrawLater) { panelDrawLater = false; setTimeout(drawPanel, 0); }
    }
    function panelKeys(e) {
        if (!panelShown() || kit.parts.promptmgr?.getState?.().migrateOpen || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        if (!e.composedPath().includes(panelHost)) return;
        const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, k = LK.latin(e);
        const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
        if (ctrl && k === 's') { stop(); flush(); kit.parts.presets?.save?.(); return; }
        if (typing(e)) return;
        if (e.repeat && ((ctrl && (k === 'x' || k === 'v')) || (e.shiftKey && (e.key === 'Delete' || e.key === 'Insert')))) { stop(); return; }
        if (ctrl && k === 'z' && !e.shiftKey) { stop(); if (!undoLastSync()) say('Nothing to undo.'); return; }
        if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { stop(); if (redo.length) redoLast(); return; }
        if (ctrl && k === 'f') { stop(); panelUi.find.focus(); panelUi.find.select(); return; }
        if (!panelUi.menu.hidden) return;
        const at = panelRoot?.activeElement?.closest?.('.row')?.dataset.id;
        if (!at) return;
        if (e.altKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { stop(); step(forKeys(at), e.key === 'ArrowUp' ? -1 : 1); return; }
        const what = LK.listKey(e), now = performance.now(), onName = panelRoot.activeElement.matches('.name');
        const all = [...panelUi.list.querySelectorAll('.row')], i = all.findIndex(r => r.dataset.id === at);
        const go = idx => {
            const id = all[idx]?.dataset.id;
            if (!id) return;
            if (e.shiftKey && LK.moves(what)) {
                if (!all.some(r => r.dataset.id === panelLastPicked)) panelLastPicked = at;
                panelPick(id, e, false);
            } else if (!panelMany) {
                panelPicked.clear(); panelCur = id; panelLastPicked = id; drawPanelList();
            }
            panelRowEl(id)?.querySelector('.name')?.focus({ preventScroll: true });
            panelRowEl(id)?.scrollIntoView({ block: 'nearest' });
        };
        if (what === 'letter' || (e.key === ' ' && onName && what && typer.busy(now))) { stop(); go(typer.type(e.key, all.map(r => r.querySelector('.name').textContent), i, now)); return; }
        if (LK.moves(what)) { stop(); go(LK.jump(what, i, all.length, 10)); return; }
        if (what === 'held') { stop(); return; }
        if (!what || ((what === 'toggle' || what === 'open') && !onName)) return;
        stop();
        if (what === 'all') { panelPicked = new Set(panelVisibleIds()); panelLastPicked = at; drawPanelList(); return; }
        if (what === 'open') { panelPick(at, null, true); return; }
        if (readOnly) { say('This SillyTavern can only be read here.'); return; }
        const ids = forKeys(at), first = ids.includes(at) ? at : ids[0];
        if (what === 'toggle') {
            if (panelExtLocks.has(first)) triggerExtLocked(first);
            else if (can.toggle(promptOf(first))) toggle(ids, !order().find(o => o.identifier === first)?.enabled);
            else say('SillyTavern needs this one: it is always on.');
        } else if (what === 'delete') { takeOut(ids, true); toList(); }
        else if (what === 'duplicate') duplicate(ids);
        else if (what === 'rename') startNaming(at);
    }
    function backPanel() {
        if (!panelShown() || kit.parts.promptmgr?.getState?.().migrateOpen) return false;
        if (panelMenuBack) { panelMenuBack(); return true; }
        if (closePanelMenu()) return true;
        if (panelDrag?.moving) { panelDragEnd(null, false); return true; }
        if (panelNaming) { panelUi.list.querySelector('.sec input, .row input')?.cancel?.(); panelNaming = ''; return true; }
        if (panelLetGo()) return true;
        if (panelAllRows()) { drawPanelList(); return true; }
        return false;
    }
    async function ensurePanelReady() {
        if (!mgr && !await loadManager()) return false;
        wrapMgrRender();
        return true;
    }
    async function syncPanelMount() {
        if (!on) return;
        const isChat = !ctx()?.mainApi || ctx().mainApi === 'openai';
        const stEl = document.querySelector('#completion_prompt_manager');
        if (!isChat || !stEl) {
            panelActive = false;
            closePanelMenu(); hideToast();
            document.body.classList.remove('stdesk-pe-panel');
            if (panelHost) panelHost.hidden = true;
            return;
        }
        ensureHideStyle();
        buildPanelHost();
        if (panelHost.parentNode !== stEl.parentNode || panelHost.nextSibling !== stEl) {
            stEl.parentNode.insertBefore(panelHost, stEl);
        }
        panelHost.hidden = false;
        document.body.classList.add('stdesk-pe-panel');
        const wasActive = panelActive;
        panelActive = true;
        if (!wasActive) {
            panelExtObs?.disconnect();
            panelExtObs = new MutationObserver(() => {
                clearTimeout(panelInitTimer);
                panelInitTimer = setTimeout(() => {
                    if (panelActive && readExtLocks()) drawPanelSoon(20);
                }, 60);
            });
            panelExtObs.observe(stEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-disabled'] });
            await initPanelData();
            kit.parts.promptmgr?.sync?.();
        } else if (readExtLocks()) {
            drawPanelSoon(20);
        }
    }
    async function initPanelData() {
        if (panelLoading) return;
        panelLoading = true;
        try {
            if (!await ensurePanelReady() || !on || !panelActive) return;
            await rx?.load();
            const name = nameNow();
            const other = name !== presetName;
            presetName = name;
            if (other) { noUndo(); folded = new Set(); panelPicked.clear(); panelStays.clear(); }
            if (other || !rx?.state().ready) rx?.start();
            await loadSections();
            if (!on || !panelActive) return;
            if (panelCur && !promptOf(panelCur)) panelCur = '';
            readExtLocks();
            drawPanel();
            vs?.loadCame?.();
            clearTimeout(panelWarmTimer);
            panelWarmTimer = setTimeout(() => {
                if (!on || !panelActive || !rx || rx.isWarmed?.()) return;
                const run = () => {
                    if (!on || !panelActive || !rx || rx.isWarmed?.()) return;
                    rx.warm();
                    if (!isOpen) drawPanelList();
                };
                if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 600 });
                else run();
            }, 150);
        } finally {
            panelLoading = false;
        }
    }
    async function followPanel() {
        if (!on || !panelActive || isOpen) return;
        if (!await ensurePanelReady()) return;
        if (rx && !rx.state().works) await rx.load();
        const name = nameNow();
        if (name !== presetName) {
            presetName = name; noUndo(); rx?.start(); vs?.loadCame?.();
            panelStays.clear(); panelPicked.clear(); panelNaming = ''; folded = new Set();
            panelLastRow.clear();
            await loadSections();
        }
        readExtLocks();
        drawPanel();
        clearTimeout(panelWarmTimer);
        panelWarmTimer = setTimeout(() => {
            if (!on || !panelActive || !rx || rx.isWarmed?.()) return;
            rx.warm();
            if (!isOpen) drawPanelList();
        }, 150);
    }
    function bindPanelGlobal() {
        if (panelOffs.length) return;
        const win = (type, fn, where = window, more) => { where.addEventListener(type, fn, more); panelOffs.push(() => where.removeEventListener(type, fn, more)); };
        win('mousedown', e => {
            if (panelUi && !panelUi.menu.hidden && !e.composedPath().includes(panelUi.menu) && !e.composedPath().includes(panelMenuFrom)) {
                const i = panelUi.menu.querySelector('input');
                if (i?.keep) i.keep(); else closePanelMenu();
            }
        }, window, true);
        win('keydown', panelKeys, window, true);
        for (const t of ['copy', 'cut', 'paste']) win(t, clipboardEvent, window, true);
        win('pointerup', e => { panelDragEnd(e, false); panelRelease(); });
        win('pointercancel', e => { panelDragEnd(e, false); panelRelease(); });
        win('resize', closePanelMenu);
        win('stdesk:prompts-moved', e => {
            if (!panelActive || isOpen) return;
            if (e.detail?.changed) drawPanel();
            if (e.detail?.text) say(e.detail.text, e.detail.undo);
        });
        win('stdesk:sent', () => {
            if (!panelActive || isOpen || !sm) return;
            const signs = m => JSON.stringify([...m]);
            if (signs(sm.odd()) !== signs(oddNow)) drawPanelSoon(80);
        });
        const onApiChange = () => setTimeout(syncPanelMount, 60);
        const apiSel = document.querySelector('#main_api');
        if (apiSel) win('change', onApiChange, apiSel);
        const bindSt = (tries = 60) => {
            if (!on) return;
            const c = ctx(), es = c?.eventSource, types = c?.eventTypes || c?.event_types || {};
            if (es && types) {
                const st = (type, fn) => { if (!type) return; es.on(type, fn); panelOffs.push(() => es.removeListener?.(type, fn)); };
                st(types.CHAT_COMPLETION_PROMPT_READY, () => drawPanelSoon(60));
                st(types.OAI_PRESET_CHANGED_AFTER, () => setTimeout(followPanel, 120));
                st(types.PRESET_CHANGED, () => setTimeout(followPanel, 120));
                st(types.CHARACTER_EDITED, () => drawPanelSoon(120));
                st(types.SETTINGS_LOADED_AFTER, () => { syncPanelMount(); followPanel(); });
                return;
            }
            if (tries > 0) panelStEvTimer = setTimeout(() => { panelStEvTimer = 0; bindSt(tries - 1); }, 250);
        };
        bindSt();
        panelOffs.push(() => { if (panelStEvTimer) { clearTimeout(panelStEvTimer); panelStEvTimer = 0; } });
        panelMountObs = new MutationObserver(() => {
            const stEl = document.querySelector('#completion_prompt_manager');
            if (stEl && (!panelHost || panelHost.parentNode !== stEl.parentNode || panelHost.nextSibling !== stEl)) {
                syncPanelMount();
            }
        });
        const left = document.querySelector('#left-nav-panel') || document.body;
        panelMountObs.observe(left, { childList: true, subtree: true });
    }
    function unbindPanelGlobal() {
        for (const off of panelOffs.splice(0)) { try { off(); } catch { /* ignore */ } }
        panelMountObs?.disconnect(); panelMountObs = null;
        panelExtObs?.disconnect(); panelExtObs = null;
        for (const t of [panelToastTimer, panelDrawTimer, panelWarmTimer, hiddenRenderTimer, panelInitTimer]) clearTimeout(t);
        panelToastTimer = panelDrawTimer = panelWarmTimer = hiddenRenderTimer = panelInitTimer = 0;
    }

    // ---- SillyTavern's own list leads here ----
    // The same change from there, while this window is closed; its notice stands in that list.
    // back: it is a button of a notice, of this step
    async function fromOutside(run, back = null) {
        if (!on || isOpen || !await loadManager()) return false;
        await rx?.load(); await rx?.settled();
        const name = nameNow();
        if (name !== presetName || leftAs !== markNow()) noUndo(); // (changed elsewhere since: an old list would take that back too)
        presetName = name;
        await loadSections();
        if (isOpen) return false;
        outside = true; rx?.start();
        try { if (back && undo.at(-1) !== back) say('Something else was changed since, so this stays.'); else await run(); } finally { outside = false; if (!isOpen) leftAs = markNow(); }
        if (!isOpen) await rx?.end(); // (SillyTavern's list of regexes writes by place: an old one would overwrite another; messages may look different)
        return true;
    }
    // What its menus use. show(items): draws a menu there
    const inList = {
        versions: () => vs?.all() || {}, place: rec => vs.place(rec), ready: loadManager,
        items(id, show) {
            const ours = list => list.map(x => (Array.isArray(x) ? [x[0], () => fromOutside(x[1]), x[2]] : x.done ? { ...x, done: (...a) => fromOutside(() => x.done(...a)) } : x));
            return ours(vs.items(id, list => show(ours(list))));
        },
        // (the preset of its maker is fetched first: it can be large)
        async came(id) { await vs?.loadCame(); const x = vs?.cameItem(id); return x && [x[0], () => fromOutside(x[1]), x[2]]; },
        // (for the Quick settings; gives what another prompt misses now, in words)
        async choose(id, vid) { let lost = ''; await fromOutside(() => vs.choose(id, vid, w => { lost = w; })); return lost; },
        back: () => fromOutside(() => vs.toMine()),
        add: ids => fromOutside(() => vs.add(ids)), join: ids => fromOutside(() => vs.join(ids)), duplicate: id => fromOutside(() => duplicate(id)), remove: ids => fromOutside(() => takeOut(ids, true)),
    };
    function fromList(e) {
        if (!on || readOnly || e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || document.documentElement.classList.contains('stdesk-guide-ask')) return;
        const b = e.target?.closest?.('#completion_prompt_manager_list :is(.prompt-manager-edit-action, .prompt-manager-inspect-action), #completion_prompt_manager .completion_prompt_manager_footer .fa-plus-square');
        if (!b) return;
        const id = b.closest('[data-pm-identifier]')?.dataset.pmIdentifier;
        e.preventDefault(); e.stopImmediatePropagation();
        open(b.matches('.fa-plus-square') ? { add: true } : { id, view: b.matches('.prompt-manager-inspect-action') ? 'sent' : 'list' });
    }

    function build() {
        if (host) return;
        host = document.createElement('div');
        host.setAttribute('data-stdesk-part', PART);
        host.setAttribute('data-stdesk-no-wheel', '1');
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });
        const link = href => Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
        const backdrop = el('div', 'backdrop'), win = el('div', 'win'), head = el('div', 'head'), body = el('div', 'body');
        backdrop.hidden = true;
        win.tabIndex = -1; win.setAttribute('role', 'dialog'); win.setAttribute('aria-modal', 'true'); win.setAttribute('aria-label', 'Prompts');
        const preset = el('span', 'preset'), seg = el('div', 'seg');
        for (const [v, text] of [['list', 'List'], ['graph', 'Graph'], ['sent', 'What is sent']]) { const b = btn('', text, 'ui-plus-pe-view', () => { if (view !== v) setView(v); }); b.dataset.view = v; seg.append(b); }
        const size = el('span', 'size'), saveBtn = btn('save', 'Save', 'ui-plus-pe-save', save, 'Save the preset (Ctrl+S)');
        const more = btn('ico more', undefined, 'ui-plus-pe-more', e => { if (!closeMenu()) moreMenu(e); }, 'More'), x = btn('ico x', undefined, 'ui-plus-pe-close', close, 'Close (Esc)');
        more.append(icon('fa-ellipsis')); x.append(icon('fa-xmark'));
        const full = btn('ico full', undefined, 'ui-plus-pe-full', () => { keepFit({ big: !fit.big }); full.focus({ preventScroll: true }); }, 'The whole page'); full.append(icon('fa-expand'));
        head.append(preset, el('span', 'gap'), seg, el('span', 'gap'), size, saveBtn, more, full, x);

        const left = el('div', 'left'), tools = el('div', 'tools'), find = el('input', 'find'), list = el('div', 'list'), manyBar = el('div', 'many');
        find.type = 'text'; find.placeholder = 'Find'; find.dataset.guide = 'ui-plus-pe-find'; find.setAttribute('aria-label', 'Find a prompt by its name or text');
        find.addEventListener('input', () => { query = find.value; drawList(); });
        const add = btn('add', '+ Add', 'ui-plus-pe-add', e => { if (!closeMenu()) addMenu(e); }); add.disabled = readOnly;
        const chip = (what, text, title) => { const b = btn('only', text, 'ui-plus-pe-only', () => { showOnly(only === what ? '' : what); picked.clear(); drawList(); ui.list.scrollTop = 0; rowEl(current)?.scrollIntoView({ block: 'nearest' }); }, title); b.dataset.only = what; b.setAttribute('aria-label', text); b.setAttribute('aria-pressed', 'false'); return b; };
        tools.append(find, chip('on', 'On', 'Only those that are on'), chip('changed', 'Changed', 'Only what changed since the preset was saved'), add); left.append(tools, list, manyBar); manyBar.hidden = true;
        list.addEventListener('pointerdown', dragStart); list.addEventListener('pointermove', dragMove); list.addEventListener('pointerup', e => dragEnd(e)); list.addEventListener('pointercancel', e => dragEnd(e, false));
        list.addEventListener('contextmenu', e => { const id = e.target.closest?.('.row')?.dataset.id, byKey = byMenuKey; byMenuKey = false; if (!id || (e.shiftKey && !byKey)) return; e.preventDefault(); if (!picked.has(id)) { picked.clear(); if (view === 'list') select(id); else drawList(); } openMenu(promptItems(idsFor(id)), byKey ? null : [e.clientX, e.clientY], byKey ? rowEl(id)?.querySelector('.name') : null); });

        const pane = el('div', 'pane'), ptop = el('div', 'ptop'), title = el('input', 'title'), who = el('div', 'who');
        title.type = 'text'; title.dataset.guide = 'ui-plus-pe-name'; title.setAttribute('aria-label', 'Name');
        title.addEventListener('change', () => { const p = promptOf(current), v = title.value.trim(); if (!p || p.marker || readOnly) return; if (!v) { title.value = p.name ?? ''; return; } if (v !== p.name) act(() => { p.name = v; }); });
        title.addEventListener('input', () => { ui.save.disabled = readOnly; });
        title.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); title.blur(); ed?.view.focus(); } });
        const own = btn('ico own', undefined, 'ui-plus-pe-own', e => { if (!closeMenu()) ownMenu(e); }, 'More for this prompt'); own.append(icon('fa-ellipsis'));
        ptop.append(title, own);
        const vers = vs?.bar(from => { if (menuFrom !== from || !closeMenu()) versionsMenu(current, from); }) || Object.assign(el('div'), { hidden: true, draw: () => false }), peekAt = el('pre', 'peek'); peekAt.hidden = true;
        const where = el('div', 'where'), note = el('div', 'note'), text = el('div', 'text'), regex = el('div', 'regex'), rxall = el('div', 'rxall'), read = el('div', 'read'), sent = el('div', 'sent'), changes = el('div', 'changes'), none = el('div', 'empty', 'Choose a prompt.');
        const side = splitter('side', 'left', 'Width of the list', () => ui.left, () => ui.body, [0.18, 0.72]), level = splitter('level', 'regex', 'Height of the regexes', () => ui.regex, () => ui.pane, [0.08, 0.7], v => (v * ui.pane.clientHeight >= ui.regex.scrollHeight - 1 ? 0.7 : v)); // (all of them can be seen: then there is nothing more to give them)
        level.hidden = true; sm?.listen(sent);
        pane.append(ptop, who, vers, where, note, regex, level, text, peekAt, read, sent, changes, rxall, none);
        regex.addEventListener('keydown', e => rx?.onKeys(e));
        const box = el('div', 'box'); box.hidden = true; box.dataset.slot = 'graph'; box.append(Object.assign(document.createElement('slot'), { name: 'graph' })); // (the graph stands in it as a child of the host)
        body.append(left, side, pane, box);
        const toast = el('div', 'toast'); toast.hidden = true; toast.setAttribute('role', 'status');
        win.append(head, body, toast);
        const menu = el('div', 'menu'); menu.hidden = true; menu.setAttribute('role', 'menu'); menu.addEventListener('keydown', menuKeys);
        // (Tab goes round in the window)
        const edge = last => { const n = el('div', 'edge'); n.tabIndex = 0; n.addEventListener('focus', () => { const all = [...win.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), .split')].filter(x => x.getClientRects().length); (last ? all.at(-1) : all[0])?.focus(); }); return n; };
        backdrop.append(edge(true), win, edge(false));
        win.addEventListener('pointerdown', e => { byMenuKey = false; if (e.button === 0) pressed = true; }, true);
        win.addEventListener('keydown', e => { if (e.key !== 'Shift') byMenuKey = LK.menuKey(e); }, true);
        root.append(link('/css/fontawesome.min.css'), link('/css/solid.min.css'), Object.assign(el('style'), { textContent: LOOK + (rx?.LOOK || '') + (vs?.LOOK || '') + (sm?.LOOK || '') }), backdrop, menu);
        backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
        root.addEventListener('mousedown', e => { if (!ui.menu.hidden && !e.composedPath().includes(ui.menu) && !e.composedPath().includes(menuFrom)) { const i = ui.menu.querySelector('input'); if (i?.keep) i.keep(); else closeMenu(); } }, true);
        // (what is typed here is nobody else's business: SillyTavern has keys of its own on the page)
        for (const t of ['keydown', 'keyup', 'keypress']) host.addEventListener(t, e => e.stopPropagation());
        document.body.append(host);
        ui = { backdrop, win, head, body, preset, seg, size, save: saveBtn, more, left, find, add, list, many: manyBar, pane, ptop, title, who, own, vers, peek: peekAt, where, note, regex, level, side, full, rxall, text, read, sent, changes, none, box, toast, menu, drop: el('div', 'drop') };
        fitNow();
    }

    // One step back: menu, dragging, a name being typed, the form or find bar of the text, several chosen, the window.
    function back(e) {
        if (!on || !isOpen || kit.parts.promptmgr?.getState?.().migrateOpen) return false; // (that dialog is on top)
        if (menuBack) { menuBack(); return true; } // (a name typed in the menu: back to the menu)
        if (closeMenu()) return true;
        if (drag?.moving) { dragEnd(null, false); return true; }
        if (naming) { ui.list.querySelector('.sec input, .row input')?.cancel?.(); naming = ''; return true; }
        if (e && ed?.root.querySelector('.cm-tooltip-autocomplete')) return false;
        if (e && view === 'graph' && kit.parts.nodestudio?.isSuggesting?.()) return false; // (its text closes them)
        if (e && ed?.back?.()) return true;
        if (e && view === 'list' && side === 'text' && ui.pane.contains(root.activeElement) && typing(e)) { toList(); return true; } // (out of a text: back to the list)
        if (letGo()) { if (e) toList(); return true; }
        if (e && allRows()) { drawList(); return true; }
        if (e && side === 'regex' && rx?.back()) return true;
        if (e && side !== 'text') { side = 'text'; drawPane(); return true; }
        close();
        return true;
    }

    kit.parts.prompteditor = {
        enable(cfg) {
            if (!R || !OPS || !LK) return 'not possible: the rules of the prompt editor are missing';
            readOnly = !!cfg?.readOnly;
            if (on) return 'on';
            on = true;
            rx = kit.promptRegex?.({
                el, btn, icon, swap, act, say, select, openMenu, closeMenu, draw, prompts, order, promptOf, body: bodyOf, plainName: R.plainName,
                settings: () => mgr?.serviceSettings, preset: () => presetName, saved: () => presetManager()?.getCompletionPresetByName?.(presetName), readOnly: () => readOnly, isOpen: () => isOpen, at: () => current, newId: () => mgr.getUuidv4(), now: nameNow, versions: id => vs?.of(id) || null, toList, step: () => undo.at(-1), hasStep: s => undo.includes(s), busy: () => !!ui && !ui.toast.hidden && !!ui.toast.querySelector('button'),
                along,
                undo: () => undoLast(), typed: () => { if (ui) ui.save.disabled = readOnly; },
                hold: () => setTimeout(() => { if (countTimer) { clearTimeout(countTimer); countTimer = setTimeout(count, 1500); } }, 0), // (a new pattern is tried before the prompt is counted with it)
                // the side of the regexes: as it is; all of them, one opened; back to the text
                side: () => { setSide('regex'); drawPane(); }, all: id => { rx.show(id); setSide('regex'); drawPane(); ui.rxall.querySelector('.rx.open')?.scrollIntoView({ block: 'nearest' }); }, text: () => { setSide('text'); drawPane(); },
                texts: () => !!fit.texts, showTexts: v => { keepFit({ texts: v }); draw(); },
                chat: () => ctx()?.chat, group: () => !!ctx()?.groupId,
            }) || null;
            sm = kit.sentMove?.({
                el, btn, icon, promptOf, order, act, say, select, put: putInList, sent: () => ui.sent, root: () => root, readOnly: () => readOnly, soon: () => count(),
                now: () => (sentLast || !messagesFit() ? null : kit.sent?.now()), next: () => (messagesFit() ? kit.sent?.now() : null),
            }) || null;
            vs = kit.promptVersions?.({
                el, btn, icon, act, say, select, prompts, promptOf, order, setOrder, body: bodyOf, plainName: R.plainName, canEdit: can.edit, canRemove: can.remove, letGo: () => { picked.clear(); many = false; }, readOnly: () => readOnly,
                settings: () => mgr?.serviceSettings, preset: nameNow, newId: () => mgr.getUuidv4(), at: () => current, closed: () => !isOpen, isOn: id => order().some(o => o.identifier === id && o.enabled !== false),
                fresh: () => { edFor = null; if (ui) delete ui.where.dataset.id; }, typed: () => { if (ui) ui.save.disabled = readOnly; }, write: name => { if (name) { ui.title.focus(); ui.title.select(); } else ed?.view.focus(); }, undo: () => { if (!undoLastSync()) say('Nothing to undo.'); },
            }) || null;
            kit.came?.use('prompteditor', true); kit.sent?.use('prompteditor', true); window.addEventListener('stdesk:sent', onSent);
            window.addEventListener('click', fromList, true);
            kit.esc?.register('prompteditor', 79, back);
            kit.esc?.register('promptlist', 74, backPanel);
            ensureHideStyle();
            bindPanelGlobal();
            syncPanelMount();
            kit.parts.promptmgr?.sync?.(); // (the branches in SillyTavern's own list)
            return 'on';
        },
        configure(cfg) {
            readOnly = !!cfg?.readOnly;
            if (ui) ui.add.disabled = readOnly;
            if (panelUi) { panelUi.add.disabled = readOnly; drawPanel(); }
            return on ? 'on' : 'off';
        },
        disable() {
            if (!on) return;
            close();
            on = false;
            panelActive = false;
            unbindPanelGlobal();
            unwrapMgrRender();
            freeList();
            removeHideStyle();
            panelHost?.remove(); panelHost = panelRoot = panelUi = null; panelLastRow.clear(); panelExtLocks.clear();
            panelOvHost?.remove(); panelOvHost = panelOvRoot = null;
            kit.came?.use('prompteditor', false); kit.sent?.use('prompteditor', false); window.removeEventListener('stdesk:sent', onSent);
            window.removeEventListener('click', fromList, true);
            kit.esc?.unregister('prompteditor');
            kit.esc?.unregister('promptlist');
            for (const t of [toastTimer, drawTimer, sentTimer, regexTimer]) clearTimeout(t);
            host?.remove(); host = root = ui = rx = vs = sm = null; peeked = null; presetName = ''; noUndo(); leftAs = '';
            kit.parts.promptmgr?.sync?.();
        },
        isOn: () => on,
        canOpen: () => on && (!ctx()?.mainApi || ctx().mainApi === 'openai'),
        panelListOn: () => on && panelActive,
        syncPanel: () => syncPanelMount(),
        reloadSections: async () => { if (!presetName) presetName = nameNow(); if (presetName) await loadSections(); if (panelActive && !isOpen) drawPanel(); },
        revealInPanel: (id, flash = true) => revealPanel(id, flash),
        openPanelMenu,
        open, close, select, setView,
        inList,
        // (the graph made a copy of a prompt)
        doubled: (id, copy) => { if (isOpen) rx?.doubled(id, copy); },
        getState: () => ({ on, built: !!host, open: isOpen, panelOn: panelActive, panelCur, view, current, preset: presetName, side, picked: [...picked], panelPicked: [...panelPicked], undo: undo.length, readOnly, regex: rx?.state() || null, moving: sm?.state() || null }),
    };
})();
