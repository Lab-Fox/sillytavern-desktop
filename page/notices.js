// page/notices.js — SillyTavern's notices, calmer (Batch 27): good news is one small line above the text box, the same text twice is one
// notice with ×2, and an error about the connection says in plain words what is wrong and what helps next (its own text behind
// "Details"). Goes into the page with page/plus.js, which calls kit.notices(). The rules are in shared/notices.js. SillyTavern's toastr
// still makes every one of them, so whoever asked for it gets back what it expects; off puts its functions back.
(() => {
    const kit = window.__stDesktopPageKit, N = window.__stDesktopNotices;
    if (!kit || kit.notices || !N) return;

    const TYPES = ['success', 'info', 'warning', 'error'], LINE = 'stdesk-line', PLAIN = 'stdesk-plain';
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    kit.notices = () => {
        let own = null, line = null, tr = s => s, offs = [];
        let run = null;               // the reply SillyTavern asked for last: { type, chat }, until it came
        const there = new Map();      // what stands there now: text → { $t, n, at }
        // (one that is fading out is gone: toastr would take away what is changed on it)
        const alive = e => !!e?.$t?.[0]?.isConnected && !e.$t[0].dataset.stdeskGone && !(Date.now() - (e.at || 0) > 450 && e.$t.is(':animated'));
        const chatNow = () => String(ctxOf()?.getCurrentChatId?.() || '');

        // ---- What helps next ----
        const openPanel = sel => { if (kit.parts.layout?.openDrawer?.(sel)) return; const d = document.querySelector(sel); if (d && !d.classList.contains('openDrawer')) d.closest('.drawer')?.querySelector('.drawer-toggle')?.click(); };
        const shown = sel => { const e = document.querySelector(sel); return e && e.getClientRects().length ? e : null; };
        const busy = () => document.body.dataset.generating === 'true';
        // The same again, as SillyTavern does it. A new reply never takes the place of one that is there: that would be a swipe.
        function againButton() {
            const last = ctxOf()?.chat?.at?.(-1), type = run?.type;
            if (!run || !last || run.chat !== chatNow() || !['', 'normal', 'regenerate', 'swipe', 'continue', 'impersonate'].includes(type)) return null;
            if (type === 'continue') return document.querySelector('#option_continue');
            if (type === 'impersonate') return document.querySelector('#option_impersonate');
            return last.is_user ? document.querySelector('#option_regenerate') : shown('.last_mes .swipe_right');
        }
        const ACTS = {
            connection: () => openPanel('#rm_api_block'),
            presets: () => openPanel('#left-nav-panel'),
            again: () => { if (!busy()) againButton()?.click(); },
            // (once without the extra parameters, page/params.js)
            bare: () => { if (busy()) return; const b = againButton(); if (b) { kit.extras?.once(); b.click(); } },
            // (this setting not any more for this model, page/modelfit.js)
            leave: k => { if (busy()) return; const b = againButton(); if (b) { kit.fit?.leave(k.about); b.click(); } },
            save: () => ctxOf()?.saveChat?.(),
            saveSettings: async () => (await import('/script.js')).saveSettings?.(),
        };
        const can = act => !['again', 'bare', 'leave'].includes(act) || !!againButton();

        // An error in plain words, in SillyTavern's own notice
        function plainly($t, k, title, message) {
            const box = $t[0], step = k.step && can(k.step.act) ? k.step : null;
            box.classList.add(PLAIN);
            box.removeAttribute('title');
            const says = el('div', 'toast-title', tr(k.says)), hint = k.hint ? el('div', 'toast-message', k.hint) : null, row = el('div', 'stdesk-steps'), said = el('div', 'stdesk-said', [title, message].filter(Boolean).join('\n'));
            const button = (text, cls, run) => { const b = el('button', cls, text); b.type = 'button'; b.dataset.guide = 'ui-plus-notice'; b.addEventListener('click', e => { e.stopPropagation(); run(b); }); row.append(b); return b; };
            const close = () => { box.dataset.stdeskGone = '1'; own?.clear?.call(window.toastr, $t, { force: true }); };
            if (step) button(step.label, 'main', () => { close(); Promise.resolve(ACTS[step.act](k)).catch(() => {}); }).dataset.act = step.act;
            button(Tx('Details'), '', b => { said.hidden = !said.hidden; b.setAttribute('aria-expanded', String(!said.hidden)); }).setAttribute('aria-expanded', 'false');
            said.hidden = true;
            said.addEventListener('click', e => e.stopPropagation());
            box.replaceChildren(says, ...(hint ? [hint] : []), row, said);
        }
        function again(e) {
            e.n++;
            let b = e.$t[0].querySelector('.stdesk-times');
            if (!b) { b = el('span', 'stdesk-times'); e.$t[0].append(b); }
            b.textContent = `×${e.n}`;
            // (its time starts anew, as if the mouse had been on it)
            e.at = Date.now();
            e.$t.trigger('mouseenter').trigger('mouseleave');
        }
        // Where the line stands: above the text box. In a dialog SillyTavern moves its notices into it: there it stays at the top.
        function place($t) {
            const box = $t[0], form = document.querySelector('#form_sheld')?.getBoundingClientRect();
            if (!box || box.closest('dialog')) return;
            box.style.setProperty('--stdesk-x', `${Math.round(form?.width ? form.left + form.width / 2 : innerWidth / 2)}px`);
            box.style.setProperty('--stdesk-y', `${Math.round((form?.width ? form.top : innerHeight - 24) - 10)}px`);
        }
        function show(type, message, title, options) {
            const t = window.toastr, make = own[type];
            const key = typeof message === 'string' ? `${type}\n${title || ''}\n${message}` : '', plain = type === 'error' ? N.explain({ title, message }, tr, { extras: !!kit.extras?.had() && can('bare'), about: can('leave') ? kit.fit?.about(`${title || ''} ${message}`) : null }) : null, id = plain ? `error\n${plain.id}` : key, was = id && there.get(id);
            if (type === 'error' || type === 'warning') window.dispatchEvent(new CustomEvent('stdesk:notice', { detail: { type, id: plain?.id } })); // (for the recorder of the Developer app: its kind, not its words)
            // (one failure can be told twice at once, by two parts of SillyTavern: that isn't ×2)
            if (alive(was)) { if (Date.now() - was.at > 1200 || !plain) again(was); return was.$t; }
            let $t;
            if (plain) {
                $t = make.call(t, message, title, { ...options, timeOut: 20000, extendedTimeOut: 12000, preventDuplicates: false });
                if ($t?.[0]) plainly($t, plain, title, message);
            } else if (N.isLine({ type, message, title, options })) {
                if (line?.[0]?.isConnected) own.clear.call(t, line, { force: true });
                const time = N.lineTime(`${title || ''}${message}`);
                line = $t = make.call(t, message, title, { ...options, timeOut: time, extendedTimeOut: time, toastClass: `toast ${LINE}`, preventDuplicates: false });
                if ($t?.[0]) place($t);
            } else $t = make.call(t, message, title, options);
            for (const [k, e] of there) if (!alive(e)) there.delete(k);
            if (id && $t?.[0]) there.set(id, { $t, n: 1, at: Date.now() });
            return $t;
        }
        return {
            enable() {
                const t = window.toastr;
                if (own || !t || typeof t.success !== 'function') return;
                own = Object.fromEntries([...TYPES, 'clear'].map(k => [k, t[k]]));
                for (const type of TYPES) {
                    // (whatever goes wrong here, the notice comes)
                    const mine = (message, title, options) => { try { return show(type, message, title, options); } catch (e) { console.warn('[SillyTavern+] a notice:', e); return own ? own[type].call(t, message, title, options) : t[type](message, title, options); } };
                    mine.stdesk = true;
                    t[type] = mine;
                }
                import('/scripts/i18n.js').then(m => { if (typeof m.translate === 'function') tr = s => m.translate(s); }, () => {});
                const c = ctxOf(), T = c?.eventTypes || c?.event_types;
                if (c?.eventSource && T) {
                    const add = (name, fn) => { if (!name) return; c.eventSource.on(name, fn); offs.push(() => c.eventSource.removeListener(name, fn)); };
                    add(T.GENERATION_STARTED, (type, _o, dry) => { if (!dry) run = { type: String(type || ''), chat: chatNow() }; });
                    for (const name of [T.MESSAGE_RECEIVED, T.IMPERSONATE_READY, T.GENERATION_STOPPED]) add(name, () => { run = null; });
                    // (the reply that failed was for the chat before)
                    add(T.CHAT_CHANGED, () => { if (run && run.chat !== chatNow()) { run = null; for (const b of document.querySelectorAll(`.${PLAIN} button:is([data-act="again"], [data-act="bare"], [data-act="leave"])`)) b.remove(); } });
                }
            },
            disable() {
                for (const f of offs.splice(0)) f();
                // (somebody who came after us keeps theirs; ours only passes on then)
                if (own) for (const type of TYPES) if (window.toastr?.[type]?.stdesk) window.toastr[type] = own[type];
                for (const e of document.querySelectorAll(`.${LINE}, .${PLAIN}`)) e.remove();
                own = null; line = null; run = null; there.clear();
            },
            isOn: () => !!own,
        };
    };
})();
