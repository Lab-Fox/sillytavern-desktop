// page/pluspage.js — the one page of SillyTavern+ (Batch 26): a tab in SillyTavern's Settings, in the same panel. Goes into the page
// with page/plus.js, which calls kit.plusPage(api). The host stands at the end of #user-settings-block; while the page shows, a
// mark on that block hides SillyTavern's own settings (page/plus.css). What belongs to the app is saved by the app
// (__stDesktopPlus.parts), what belongs to this page's look by page/layout.js and page/panels.js.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.plusPage) return;

    const BLOCK = '#user-settings-block', VIEW = 'data-stdesk-view';
    // (switched off in an older version; there are no switches for them any more)
    const PIECES = [['strip', Tx('Icons and panels')], ['quickBar', Tx('Header')], ['picker', Tx('Preset list')], ['chatSearch', Tx('Search in the chat')], ['promptPro', Tx('Prompt editor')]];
    const CSS = `
        :host { display: block; }
        * { box-sizing: border-box; }
        [hidden] { display: none !important; }
        .page { padding: 10px 6px 16px; color: var(--SmartThemeBodyColor, #e8ebf0); font-size: 14px; line-height: 1.4; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
        .head { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 16px; font-weight: 600; }
        .row { display: flex; align-items: center; gap: 10px; min-height: 42px; }
        label { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 42px; cursor: pointer; }
        label > span { flex: 1 1 auto; min-width: 0; }
        .tip { flex: 0 0 auto; width: 17px; height: 17px; border: 1px solid currentColor; border-radius: 50%; font: italic 600 11px/15px Georgia, serif; text-align: center; opacity: 0.8; cursor: help; }
        .tip:hover { opacity: 1; }
        input { appearance: none; flex: 0 0 auto; position: relative; width: 34px; height: 20px; margin: 0; border-radius: 10px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 22%, transparent); cursor: pointer; }
        input::after { content: ''; position: absolute; left: 3px; top: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--SmartThemeBodyColor, #e8ebf0); transition: transform 120ms ease; }
        input:checked { background: var(--SmartThemeQuoteColor, #e18a24); }
        input:checked::after { transform: translateX(14px); background: #fff; }
        @media (prefers-reduced-motion: reduce) { input::after { transition: none; } }
        .btn { flex: 0 0 auto; height: 32px; padding: 0 14px; border-radius: 9px; background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 9%, transparent); }
        .btn:hover { background: color-mix(in srgb, var(--SmartThemeBodyColor, #e8ebf0) 17%, transparent); }
        .btn.main { background: var(--SmartThemeQuoteColor, #e18a24); color: oklch(from var(--SmartThemeQuoteColor, #e18a24) clamp(0, (0.62 - l) * 1000, 1) 0 0); font-weight: 600; }
        .more { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; padding-top: 16px; border-top: 1px solid var(--SmartThemeBorderColor, #444); }
        .off, .ask { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 10px; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 14%, transparent); }
        .ask { margin: 14px 0 0; }
        .off span, .ask span { flex: 1 1 160px; }
    `;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    // api: { parts(): the app's switches, translate(): page/translate.js, keys(): shows the list of keys, reset(): the looks of this page as on the first day }
    kit.plusPage = api => {
        let host = null, root = null, asking = false, obs = null, rec = null; // rec: the recorder, only in the Developer app
        const block = () => document.querySelector(BLOCK), layout = () => kit.parts.layout, isOpen = () => !!host && block()?.getAttribute(VIEW) === 'plus';
        const save = patch => window.__stDesktopPlus?.parts?.('set', patch);

        const button = (id, text, run, main) => { const b = el('button', main ? 'btn main' : 'btn', text); b.type = 'button'; b.dataset.id = id; b.dataset.guide = 'ui-plus-page'; b.addEventListener('click', run); return b; };
        function choice(id, text, now, run, tip) {
            const r = el('div', 'row'), l = el('label'), i = el('input');
            i.type = 'checkbox'; i.checked = !!now; i.dataset.id = id; i.dataset.guide = 'ui-plus-page'; i.setAttribute('role', 'switch'); i.addEventListener('change', () => run(i.checked));
            i.id = l.htmlFor = `now-${id}`; l.append(el('span', '', text)); if (tip) { const t = el('i', 'tip', 'i'); t.title = tip; l.append(t); } r.append(l, i);
            return r;
        }
        function draw() {
            if (!root) return;
            const p = api.parts(), looks = layout()?.getPrefs?.(), box = el('div', 'page'), at = root.activeElement?.dataset.id;
            const strip = !!document.body.classList.contains('stdesk-plus-strip');
            if (!strip) { const h = el('div', 'head'); h.append(button('back', Tx('← Settings'), close), el('span', '', 'SillyTavern+')); box.append(h); }
            const gone = PIECES.filter(([k]) => p[k] === false);
            if (gone.length) { const o = el('div', 'off'); o.append(el('span', '', Tx('Switched off: {gone}', { gone: gone.map(([, n]) => n).join(', ') })), button('partsOn', Tx('Turn on'), () => save(Object.fromEntries(gone.map(([k]) => [k, true]))), true)); box.append(o); }
            if (looks && strip) {
                const set = key => v => { layout()?.setPrefs({ [key]: v }); draw(); };
                box.append(choice('names', Tx('Names beside the icons'), looks.names, set('names')), choice('focusStart', Tx('Start in Focus'), looks.focusStart, set('focusStart'), Tx('Focus: only the chat. Alt+Z switches it at any time.')));
            }
            box.append(
                choice('resume', Tx('Open where I stopped'), p.resume, v => save({ resume: v }), Tx('SillyTavern starts with your last chat.')),
                choice('wheel', Tx('Right-click wheel'), p.wheel, v => save({ wheel: v }), Tx('Hold the right mouse button for quick actions. A short click gives the normal menu.')));
            if (p.wheel) box.lastChild.lastChild.before(button('wheelEdit', Tx('Edit'), () => kit.parts.wheel?.openCustomizer?.()));
            box.append(choice('allowCustomCss', Tx('Keep this look with my own CSS'), p.allowCustomCss, v => save({ allowCustomCss: v }), Tx("SillyTavern's Custom CSS is made for its own layout. Off: with Custom CSS in use, icons and header step back.")));
            const tr = api.translate?.();
            if (tr) box.append(choice('translate', Tx('Translate marked words'), tr.prefs().button, v => tr.setButton(v), Tx('A button at words you mark in a message. Without it, Translate is still in the right-click menu.')));
            if (rec?.there) {
                box.append(choice('recorder', Tx('Recorder'), rec.on, async v => { rec = await window.__stDesktopPlus?.recorder?.('set', v) || rec; draw(); }, Tx('Notes slow clicks and errors in a file on this PC, never what is in chats, cards or prompts. F8 when something is wrong. Only in the Developer app.')));
                box.lastChild.lastChild.before(button('recorderFolder', Tx('Open'), () => window.__stDesktopPlus?.recorder?.('folder')));
            }
            const more = el('div', 'more');
            if (kit.parts.chatfind?.isOn?.()) more.append(button('words', Tx('Word list'), () => { kit.parts.chatfind.open({ replace: true }); kit.parts.chatfind.setScopeExpanded(true); }));
            more.append(button('keys', Tx('Keys'), () => api.keys()), button('tutorial', Tx('Tutorial'), () => kit.parts.tutorial?.open?.({ restart: true })), button('reset', Tx('Reset'), () => { asking = !asking; draw(); (root.querySelector('[data-id="resetNo"]') || root.querySelector('[data-id="reset"]')).focus(); }));
            box.append(more);
            if (asking) {
                const a = el('div', 'ask');
                a.append(el('span', '', Tx('Put this page and the panels back as on the first day? Chats, characters and presets stay.')), button('resetYes', Tx('Reset'), async () => { asking = false; api.reset(); layout()?.reset?.(); await window.__stDesktopPlus?.parts?.('reset'); draw(); }, true), button('resetNo', Tx('Cancel'), () => { asking = false; draw(); }));
                box.append(a);
            }
            root.querySelector('.page')?.remove(); root.append(box);
            if (at) root.querySelector(`[data-id="${at}"]`)?.focus();
        }
        function build() {
            if (host?.isConnected) return true;
            const b = block(); if (!b) return false;
            host = el('div'); host.setAttribute('data-stdesk-part', 'plus-page'); root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }); root.append(el('style', '', CSS));
            b.append(host);
            // Closed, the panel shows the settings the next time.
            obs?.disconnect(); obs = new MutationObserver(() => { if (isOpen() && !b.classList.contains('openDrawer')) close(); }); obs.observe(b, { attributes: true, attributeFilter: ['class'] });
            return true;
        }
        function open() {
            if (!build()) return false;
            const b = block();
            if (!b.classList.contains('openDrawer')) { if (!layout()?.openDrawer?.(BLOCK)) b.closest('.drawer')?.querySelector('.drawer-toggle')?.click(); }
            // (SillyTavern opens it a moment later when another one closes first)
            const show = n => { if (!host) return; if (!b.classList.contains('openDrawer') && n < 20) { setTimeout(show, 40, n + 1); return; } if (isOpen()) return; asking = false; draw(); window.__stDesktopPlus?.recorder?.('state')?.then?.(r => { if (r?.there && isOpen()) { rec = r; draw(); } }, () => {}); b.setAttribute(VIEW, 'plus'); b.scrollTop = 0; layout()?.titles?.(); };
            show(0);
            return true;
        }
        function close() { if (block()?.getAttribute(VIEW) !== 'plus') return; block().removeAttribute(VIEW); asking = false; layout()?.titles?.(); }
        return { open, close, isOpen, draw: () => { if (isOpen()) draw(); }, remove() { obs?.disconnect(); obs = null; close(); host?.remove(); host = null; root = null; } };
    };
})();
