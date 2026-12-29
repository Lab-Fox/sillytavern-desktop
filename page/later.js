// page/later.js — the prompt tools come when they are needed, not with every page: the list of prompts (page/promptmgr.js),
// the prompt editor (page/prompteditor.js) and the graph (page/nodestudio.js). Goes into the page with page/layout.js.
//
//   kit.later.hold(id, cfg)  a stand-in for this part: the others see kit.parts[id] as always. What needs the real one waits for it
//   kit.later.drop(id)       the part was turned off, or the real one comes now
//   kit.later.state()        { held, asked }
//
// First use is: SillyTavern's panel "Presets" opens (also when it is pinned open), or somebody calls open(), revealInPanel(), … of a
// stand-in. The graph has its own: the view "Graph". The app puts the real part in (window.__stDesktopPlus.need, pagekit.need).
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.later) return;
    const PANEL = '#left-nav-panel', LIST = ['promptmgr', 'prompteditor'], SOON = 'stdesk-pe-soon';
    const held = new Map(), asked = new Map(); // id → stand-in; what is asked for → promise
    let watcher = null, soonTimer = 0, opens = 0;

    const ctx = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };
    const isChat = () => { const api = ctx()?.mainApi; return !api || api === 'openai'; };
    const isPanelOpen = () => !!document.querySelector(PANEL)?.classList.contains('openDrawer');
    const real = id => { const p = kit.parts[id]; return p && p !== held.get(id) && !p.later ? p : null; };

    // SillyTavern's own list would be seen for a moment before ours takes its place.
    function cover() {
        if (!isChat() || !held.has('prompteditor')) return;
        if (!document.getElementById(SOON)) { const s = document.createElement('style'); s.id = SOON; s.textContent = `body.${SOON} #completion_prompt_manager { visibility: hidden; }`; document.head.append(s); }
        document.body.classList.add(SOON);
        clearTimeout(soonTimer); soonTimer = setTimeout(uncover, 3000); // (whatever happens, there is a list)
    }
    function uncover() { clearTimeout(soonTimer); soonTimer = 0; document.body.classList.remove(SOON); }

    // Gives the real part, or null when it can't be had.
    async function need(id) {
        if (real(id)) return real(id);
        if (!held.has(id)) return null;
        const what = LIST.includes(id) ? 'prompteditor' : id;
        if (!asked.has(what)) {
            asked.set(what, (async () => {
                try { await window.__stDesktopPlus?.need?.(what); } catch (e) { console.warn('[SillyTavern+] later:', e); }
                asked.delete(what);
            })());
        }
        await asked.get(what);
        return real(id);
    }
    function panelOpened() {
        if (!isPanelOpen() || !held.has('prompteditor')) return;
        cover();
        need('prompteditor').then(uncover, uncover);
    }
    function watch() {
        const panel = document.querySelector(PANEL);
        if (!watcher && panel) { watcher = new MutationObserver(panelOpened); watcher.observe(panel, { attributes: true, attributeFilter: ['class'] }); }
        panelOpened();
    }
    function unwatch() { watcher?.disconnect(); watcher = null; uncover(); }

    // A click that opens it while it is on its way: only the last one counts, and none after close().
    const opener = id => async (...args) => { const n = ++opens, p = await need(id); return p && n === opens ? p.open(...args) : false; };
    const closer = id => () => { opens++; return real(id)?.close(); };

    const STAND_INS = {
        promptmgr: () => ({
            // (nothing is drawn yet that could be old: the real one reads it all when it comes)
            sync: async () => real('promptmgr')?.sync(), reloadGroups: async (...a) => real('promptmgr')?.reloadGroups(...a),
            getState: () => real('promptmgr')?.getState() || { on: true, readOnly: false, selectedCount: 0, selectedIds: [], ctxOpen: false, migrateOpen: false, compact: false, showCheckboxes: false, sectionCount: 0, later: true },
        }),
        nodestudio: () => ({
            open: opener('nodestudio'), close: closer('nodestudio'), tools: () => real('nodestudio')?.tools() || [], isSuggesting: () => !!real('nodestudio')?.isSuggesting(),
            getState: () => real('nodestudio')?.getState() || { on: true, open: false, mode: 'calm', domMounted: false, inspectedId: null, later: true },
        }),
        prompteditor: () => ({
            canOpen: () => (real('prompteditor') ? real('prompteditor').canOpen() : isChat()),
            panelListOn: () => !!real('prompteditor')?.panelListOn(),
            open: opener('prompteditor'), close: closer('prompteditor'),
            // (its list is drawn a moment after it came)
            revealInPanel: (id, flash) => {
                if (!isChat()) return false;
                (async () => { const p = await need('prompteditor'); for (let i = 0; p && i < 30 && !p.revealInPanel(id, flash); i++) await new Promise(r => setTimeout(r, 50)); })();
                return true;
            },
            // (without the list there are no steps to undo yet)
            edited: run => (real('prompteditor') ? real('prompteditor').edited(run) : run()),
            rivals: async (...a) => (await need('prompteditor'))?.rivals(...a) ?? (real('prompteditor') ? null : { off: [], skip: [] }),
            alike: async ids => (await need('prompteditor'))?.alike(ids),
            inList: { choose: async (...a) => (await need('prompteditor'))?.inList.choose(...a), back: async () => (await need('prompteditor'))?.inList.back() },
            getState: () => real('prompteditor')?.getState() || { on: true, built: false, open: false, panelOn: false, view: 'list', current: '', preset: '', picked: [], panelPicked: [], undo: 0, regex: null, moving: null, later: true },
        }),
    };

    kit.later = {
        hold(id) {
            if (!STAND_INS[id]) return 'not possible: nothing stands in for this part';
            if (kit.parts[id]) return 'on';
            let on = true;
            const p = { ...STAND_INS[id](), later: true, isOn: () => (real(id) ? real(id).isOn() : on), enable: () => { on = true; return 'on'; }, configure: () => 'on', disable: () => { on = false; } };
            held.set(id, p); kit.parts[id] = p;
            if (id === 'prompteditor') {
                // What it keeps an eye on from the start: how the presets came, and what was sent.
                kit.came?.use('prompteditor', true); kit.sent?.use('prompteditor', true);
                watch();
            }
            return 'on';
        },
        // (whoever kept the stand-in reaches the real part through it)
        drop(id, comes = false) {
            const p = held.get(id);
            if (!p) return;
            held.delete(id);
            if (kit.parts[id] === p) delete kit.parts[id];
            if (!comes) p.disable();
            if (id !== 'prompteditor') return;
            if (comes) { watcher?.disconnect(); watcher = null; return; }
            unwatch(); kit.came?.use('prompteditor', false); kit.sent?.use('prompteditor', false);
        },
        state: () => ({ held: [...held.keys()], asked: [...asked.keys()] }),
    };
})();
