// page/macroguide.js — the guide "Macros" (Batch 61): beside the text one writes, above it where there is little room. Short
// examples with what the AI gets, a click puts one into the text; and a list of every macro SillyTavern has right now.
// A part of page/ide.js, which puts it into its editor. What it says: shared/macroguide.js.
(() => {
    const kit = window.__stDesktopPageKit, G = window.__stDesktopMacroGuide, LANG = window.__stDesktopIdeLang;
    if (!kit || !G || kit.macroGuide) return;
    const PAGE_KEY = 'stdesk-macros-page';
    const ENGINE_OFF = Tx('This needs SillyTavern\'s "Experimental Macro Engine", which is off (User Settings).');

    const LOOK = `
        .ide-body { container: ide / inline-size; }
        .mg { flex: 0 0 44%; min-width: 0; display: flex; flex-direction: column; border-left: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, transparent); font-size: 13.5px; line-height: 1.4; }
        .mg-top { flex: 0 0 auto; display: flex; align-items: flex-start; gap: 4px; padding: 4px 8px 6px 12px; }
        .mg-tabs { flex: 1 1 auto; display: flex; flex-wrap: wrap; gap: 2px; }
        .mg-tabs button { height: 28px; padding: 0 10px; border-radius: 7px; opacity: 0.82; }
        .mg-tabs button:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); }
        .mg-tabs button[aria-pressed="true"] { opacity: 1; font-weight: 600; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 16%, transparent); }
        .mg-x { flex: 0 0 28px; height: 28px; border-radius: 7px; opacity: 0.72; } .mg-x:hover { opacity: 1; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); }
        .mg-list { flex: 1 1 0; min-height: 0; overflow-y: auto; padding: 2px 12px 14px; }
        .mg-lead { margin: 0 0 10px; }
        .mg-item { padding: 9px 0 11px; border-top: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 12%, transparent); } .mg-item:first-child { border-top: 0; }
        .mg-h { display: flex; align-items: center; gap: 10px; min-height: 26px; font-weight: 600; } .mg-h span { flex: 1 1 auto; min-width: 0; }
        .mg-put { flex: 0 0 auto; height: 26px; padding: 0 10px; border-radius: 7px; font-weight: 600; color: var(--SmartThemeQuoteColor, #e18a24); border: 1px solid color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 45%, transparent); }
        .mg-put:hover:not(:disabled) { background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 18%, transparent); } .mg-put:disabled { opacity: 0.4; cursor: default; }
        .mg pre { margin: 5px 0; padding: 7px 10px; border-radius: 7px; background: rgba(0, 0, 0, 0.28); white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.5 'Cascadia Code', Consolas, monospace; user-select: text; } .mg pre b { font-weight: 400; color: var(--SmartThemeQuoteColor, #f59e0b); }
        .mg-gets { overflow-wrap: anywhere; } .mg-gets small { font-size: inherit; opacity: 0.72; } .mg-note { margin-top: 3px; opacity: 0.82; } .mg-off { margin-top: 3px; color: var(--SmartThemeQuoteColor, #f59e0b); }
        .mg-find { width: 100%; height: 32px; margin-bottom: 4px; padding: 0 11px; border: 1px solid transparent; border-radius: 8px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); outline: none; } .mg-find:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); } .mg-find::placeholder { color: inherit; opacity: 0.75; }
        .mg-group { margin: 12px 0 2px; font-weight: 600; opacity: 0.8; }
        .mg-row { display: block; width: 100%; padding: 6px 8px; margin: 0 -8px; box-sizing: content-box; max-width: 100%; border-radius: 7px; text-align: left; } .mg-row:is(:hover, :focus-visible) { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 8%, transparent); }
        .mg-row code { font: 12.5px 'Cascadia Code', Consolas, monospace; color: var(--SmartThemeQuoteColor, #f59e0b); overflow-wrap: anywhere; } .mg-row span { display: block; opacity: 0.82; }
        .mg-row[aria-expanded="false"] span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .mg-more { padding: 0 0 8px; }
        .mg button:focus-visible { outline: 2px solid var(--SmartThemeQuoteColor, #e18a24); outline-offset: -2px; }
        @container ide (max-width: 760px) {
            .ide-main.guided { flex-direction: column; } .ide-main.guided .cm-host { flex: 1 1 0; height: auto; min-height: 90px; } .ide-main.guided .preview-pane { flex: 0 0 30%; border-left: 0; }
            .ide-main.guided .mg { order: -1; flex: 0 0 56%; border-left: 0; border-bottom: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 14%, transparent); }
        }
    `;

    const el = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const btn = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.setAttribute('data-guide', 'ui-plus-ide-macros'); b.addEventListener('click', run); return b; };
    const ctx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    // The macros in an example have the colour they have in the text.
    function codeBox(text) {
        const pre = el('pre');
        let at = 0;
        for (const m of LANG?.extractMacros(text) || []) { pre.append(text.slice(at, m.from), el('b', '', text.slice(m.from, m.to))); at = m.to; }
        pre.append(text.slice(at));
        return pre;
    }

    // main: the box with the text (the guide goes beside it); view(): the editor; own(example): puts in one of our settings, given for the
// prompts of a preset only (they work nowhere else);
    // onOpen(open): for the button that shows it, which stands at the top of the window around the editor.
    kit.macroGuide = ({ main, view, readOnly = false, own = null, onOpen = null }) => {
        const preset = !!own;
        const pages = G.pages().filter(p => !p.preset || preset);
        let box = null, list = null, tabs = null, page = '', query = '', shown = '';
        try { page = localStorage.getItem(PAGE_KEY) || ''; } catch { /* the first one */ }

        const engineOff = () => ctx()?.powerUserSettings?.experimental_macro_engine === false;
        // (where the cursor stands, or behind what is selected; one step for Undo)
        function put(text) {
            const v = view(), at = v.state.selection.main.to;
            v.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, scrollIntoView: true, userEvent: 'input' });
            v.focus();
        }
        const putButton = (code, off, mine) => { const b = btn('mg-put', Tx('Insert'), () => (mine ? own(mine) : put(code))); b.disabled = !!off; return b; };
        const filled = text => text.replace(/\{(char|user)\}/g, (_, who) => ctx()?.[who === 'char' ? 'name2' : 'name1'] || (who === 'char' ? Tx('Character') : Tx('User')));
        const live = code => { try { return ctx()?.substituteParams?.(code) || ''; } catch { return ''; } };

        function card(x) {
            const n = el('div', 'mg-item'), h = el('div', 'mg-h'), off = x.engine && engineOff();
            h.append(el('span', '', x.title)); if (!readOnly) h.append(putButton(x.code, off, x.own));
            n.dataset.item = x.id; n.append(h, codeBox(x.code));
            const gets = el('div', 'mg-gets'), text = x.live ? live(x.code) : x.gets ? filled(x.gets) : x.about;
            gets.append(el('small', '', `${Tx('The AI gets:')} `), text); n.append(gets);
            if (x.note) n.append(el('div', 'mg-note', x.note));
            if (off) n.append(el('div', 'mg-off', ENGINE_OFF));
            return n;
        }
        function row(m) {
            const n = el('div'), b = btn('mg-row', undefined, () => { shown = shown === m.name ? '' : m.name; drawAll(); }), open = shown === m.name;
            b.dataset.macro = m.name; b.append(el('code', '', G.signature(m)), el('span', '', String(m.description || ''))); b.setAttribute('aria-expanded', String(open)); n.append(b);
            if (open) {
                const more = el('div', 'mg-more'), code = G.example(m), h = el('div', 'mg-h');
                h.append(el('span', '', Tx('Example'))); if (!readOnly) h.append(putButton(code)); more.append(h, codeBox(code)); n.append(more);
            }
            return n;
        }
        let found = null;
        function drawAll() {
            const had = list.getRootNode().activeElement?.dataset?.macro, all = ctx()?.macros?.registry?.getAllMacros?.({ excludeHiddenAliases: true }), groups = G.groups(all, query);
            found.replaceChildren(...groups.flatMap(g => [el('div', 'mg-group', g.label), ...g.macros.map(row)]));
            if (!groups.length) found.append(el('p', 'mg-lead', Tx('Nothing found.')));
            if (had) found.querySelector(`[data-macro="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
        }
        function draw() {
            const now = pages.find(p => p.id === page) || pages[0];
            page = now.id;
            for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.page === page));
            list.scrollTop = 0;
            if (now.id !== 'all') { found = null; const lead = now.lead || (preset && now.presetLead); list.replaceChildren(...(lead ? [el('p', 'mg-lead', lead)] : []), ...now.items.map(card)); return; }
            const find = el('input', 'mg-find');
            Object.assign(find, { type: 'text', value: query, placeholder: Tx('Find a macro'), autocomplete: 'off', spellcheck: false });
            find.setAttribute('aria-label', Tx('Find a macro')); find.setAttribute('data-guide', 'ui-plus-ide-macros');
            find.addEventListener('input', () => { query = find.value; shown = ''; drawAll(); });
            found = el('div'); list.replaceChildren(find, found); drawAll();
        }
        const go = id => { page = id; try { localStorage.setItem(PAGE_KEY, id); } catch { /* until the page is loaded again */ } draw(); };

        function build() {
            box = el('div', 'mg'); box.setAttribute('role', 'region'); box.setAttribute('aria-label', Tx('Macros'));
            const top = el('div', 'mg-top'), x = btn('mg-x', '✕', () => { close(); view().focus(); });
            x.title = Tx('Close'); x.setAttribute('aria-label', Tx('Close'));
            tabs = el('div', 'mg-tabs');
            for (const p of pages) { const b = btn('', p.label, () => go(p.id)); b.dataset.page = p.id; tabs.append(b); }
            list = el('div', 'mg-list'); top.append(tabs, x); box.append(top, list);
        }
        function open() {
            if (!box) build();
            // The cursor stands in a macro: that one is explained.
            const { head } = view().state.selection.main, at = (LANG?.extractMacros(view().state.doc.toString()) || []).find(m => m.from < head && head < m.to), place = at?.inner && G.placeOf(at.inner);
            if (place && pages.some(p => p.id === place.page)) { page = place.page; if (place.name) { query = ''; shown = (ctx()?.macros?.registry?.getPrimaryMacro?.(place.name) || {}).name || place.name; } }
            main.classList.add('guided'); main.append(box); draw();
            if (place?.name) kit.intoView?.(found?.querySelector(`[data-macro="${CSS.escape(shown)}"]`), { block: 'center' });
            onOpen?.(true);
        }
        function close() {
            if (!box?.isConnected) return false;
            box.remove(); main.classList.remove('guided'); onOpen?.(false);
            return true;
        }
        const isOpen = () => !!box?.isConnected;
        return { toggle: () => { if (isOpen()) { close(); view().focus(); } else open(); }, close, isOpen };
    };
    kit.macroGuide.LOOK = LOOK;
})();
