(function () {
    'use strict';
    if (window.__stSceneAtmosphere) return;

    const STYLE_ID = 'st-scene-atmosphere-style';
    const AMBIENT_ID = 'st-scene-ambient';
    const PAGE = Math.random().toString(36).slice(2);

    function base64ToBytes(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function applyTheme(payload) {
        if (!payload || !payload.id || !payload.css) {
            clearTheme();
            return;
        }
        let styleEl = document.getElementById(STYLE_ID);
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = STYLE_ID;
            document.head.appendChild(styleEl);
        }
        styleEl.textContent = String(payload.css);
        document.documentElement.setAttribute('data-scene-theme', String(payload.id));

        if (payload.ambient) {
            let amb = document.getElementById(AMBIENT_ID);
            if (!amb && document.body) {
                amb = document.createElement('div');
                amb.id = AMBIENT_ID;
                amb.setAttribute('aria-hidden', 'true');
                document.body.appendChild(amb);
            }
        } else {
            const amb = document.getElementById(AMBIENT_ID);
            if (amb && amb.parentNode) amb.parentNode.removeChild(amb);
        }
    }

    function clearTheme() {
        document.documentElement.removeAttribute('data-scene-theme');
        const styleEl = document.getElementById(STYLE_ID);
        if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
        const amb = document.getElementById(AMBIENT_ID);
        if (amb && amb.parentNode) amb.parentNode.removeChild(amb);
    }

    async function syncTheme() {
        if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') return;
        try {
            const res = await window.SillyTavernDesktop.invoke('scene-atmosphere', 'current-theme');
            if (res && res.active && res.id && res.css) {
                applyTheme(res);
            } else {
                clearTheme();
            }
        } catch {
            // Non-fatal
        }
    }

    function getContext() {
        return window.SillyTavern && typeof window.SillyTavern.getContext === 'function'
            ? window.SillyTavern.getContext()
            : null;
    }

    async function getCurrentGlobalBg() {
        const ctx = getContext();
        if (ctx && typeof ctx.executeSlashCommandsWithOptions === 'function') {
            try {
                const res = await ctx.executeSlashCommandsWithOptions('/bg', { showOutput: false });
                if (typeof res === 'string' && res.trim()) return res.trim();
                if (res && typeof res.pipe === 'string' && res.pipe.trim()) return res.pipe.trim();
            } catch {
                // fallback below
            }
        }
        const sel = document.querySelector('.bg_example.selected-background');
        return (sel && sel.getAttribute('bgfile')) || '';
    }

    async function refreshBgList() {
        try {
            const mod = await import('/scripts/backgrounds.js');
            if (mod && typeof mod.getBackgrounds === 'function') {
                await mod.getBackgrounds();
            }
        } catch {
            // Non-fatal
        }
    }

    function findBgElement(bgFile) {
        const selectors = [
            '#bg_menu_content .bg_example[bgfile]',
            '.bg_example[bgfile]:not([custom="true"])',
        ];
        for (const sel of selectors) {
            const list = document.querySelectorAll(sel);
            for (let i = 0; i < list.length; i++) {
                if (list[i].getAttribute('bgfile') === bgFile) return list[i];
            }
        }
        return null;
    }

    function waitMs(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // SillyTavern loads the picture first; on a busy PC that takes a moment.
    async function isApplied(target, ms) {
        for (const end = Date.now() + ms; ;) {
            if (await getCurrentGlobalBg() === target) return true;
            if (Date.now() > end) return false;
            await waitMs(100);
        }
    }

    const settingsRead = () => import('/script.js').then(m => Boolean(getContext()) && m.settingsReady !== false, () => true);

    // The chat has a background of its own (locked): the global one is set, but not seen here.
    const chatHasOwnBg = () => Boolean(getContext()?.chatMetadata?.custom_background);

    // A click with Shift on its tile sets the global background, also in a chat
    // with one of its own. SillyTavern only draws the tiles of the folder that is
    // open in its list, so a tile that isn't there is lent for the click.
    async function selectGlobalBg(bgFile) {
        const target = String(bgFile || '').trim();
        if (!target) return { ok: false, error: 'Missing background filename.' };
        const jq = window.jQuery;
        if (typeof jq !== 'function') return { ok: false, error: 'SillyTavern is still loading.' };
        const prevBg = await getCurrentGlobalBg();
        if (document.querySelector('#bg_selection_mode_button.active')) return { ok: false, error: 'SillyTavern\'s list of backgrounds is in selection mode. Close that first.' };

        // While SillyTavern starts nobody hears the click yet, and its saved
        // background would replace this one: so it is tried until it holds.
        let done = false;
        for (const end = Date.now() + 15000; !done && Date.now() < end;) {
            if (!await settingsRead()) { await waitMs(300); continue; }
            let el = findBgElement(target), lent = null;
            if (!el) {
                lent = jq('<div class="bg_example" custom="false" hidden></div>').attr('bgfile', target).data('url', 'url("backgrounds/' + encodeURIComponent(target) + '")').appendTo(document.body);
                el = lent[0];
            }
            jq(el).trigger(jq.Event('click', { shiftKey: true }));
            done = await isApplied(target, 1000);
            lent?.remove();
        }
        return done
            ? { ok: true, bg: target, prevBg, chatLocked: chatHasOwnBg() }
            : { ok: false, error: 'SillyTavern did not apply the background.' };
    }

    async function uploadAndSetGlobalBg(args) {
        const ctx = getContext();
        if (!ctx || typeof ctx.getRequestHeaders !== 'function') {
            return { ok: false, error: 'SillyTavern is still loading.' };
        }
        const prevBg = await getCurrentGlobalBg();
        const bytes = base64ToBytes(args.imageBase64);
        const blob = new Blob([bytes], { type: args.contentType || 'image/jpeg' });
        const fd = new FormData();
        fd.append('avatar', blob, args.filename || 'scene-background.jpg');

        const res = await fetch('/api/backgrounds/upload', {
            method: 'POST',
            headers: ctx.getRequestHeaders({ omitContentType: true }),
            body: fd,
            cache: 'no-cache',
        });
        if (!res.ok) {
            const txt = await res.text().catch(function () { return ''; });
            return { ok: false, error: txt || ('HTTP ' + res.status) };
        }
        const savedName = (await res.text()).trim();
        await refreshBgList();
        const setRes = await selectGlobalBg(savedName);
        if (!setRes.ok) return { ok: false, error: setRes.error };
        return { ok: true, bg: savedName, prevBg, chatLocked: setRes.chatLocked };
    }

    function readSceneContext() {
        const ctx = getContext();
        let card = null;
        if (ctx && Array.isArray(ctx.characters) && ctx.characterId !== undefined && ctx.characterId !== null) {
            const ch = ctx.characters[ctx.characterId];
            if (ch) {
                const d = ch.data && typeof ch.data === 'object' ? ch.data : ch;
                card = {
                    name: String(ch.name || d.name || ''),
                    tags: Array.isArray(d.tags) ? d.tags.map(String) : (Array.isArray(ch.tags) ? ch.tags.map(String) : []),
                    scenario: String(d.scenario || ch.scenario || ''),
                    description: String(d.description || ch.description || ''),
                    first_mes: String(d.first_mes || ch.first_mes || ''),
                };
            }
        }
        const messages = [];
        if (ctx && Array.isArray(ctx.chat)) {
            for (let i = ctx.chat.length - 1; i >= 0 && messages.length < 3; i--) {
                const m = ctx.chat[i];
                if (!m || m.is_system) continue;
                const txt = String(m.mes || '').slice(0, 1200);
                if (!txt.trim()) continue;
                messages.unshift({ text: txt, isUser: Boolean(m.is_user) });
            }
        }
        return { card, messages };
    }

    // Whether this page may do the work: not a hidden page that is kept ready, not
    // a read-only copy (there a POST that leads nowhere is answered with "OK").
    let readOnly = null;
    async function mayWork() {
        if (window.__stDesktopKeptReadyHidden === true) return false;
        readOnly ??= fetch('/api/desktop-is-this-read-only', { method: 'POST' }).then(r => r.ok, () => false);
        if (await readOnly) return false;
        if (document.hidden) await waitMs(250); // the tab in front goes first
        return true;
    }

    async function runJob(jobId) {
        if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function' || !await mayWork()) return;
        let job;
        try {
            job = await window.SillyTavernDesktop.invoke('scene-atmosphere', 'job-pull', jobId, PAGE);
        } catch {
            return;
        }
        if (!job || !job.claimed) return;

        let result;
        try {
            if (job.kind === 'read-scene') {
                const scene = readSceneContext();
                const currentBg = await getCurrentGlobalBg();
                result = { ok: true, scene, currentBg };
            } else if (job.kind === 'set-local-bg') {
                result = await selectGlobalBg(job.file);
            } else if (job.kind === 'upload-global-bg') {
                result = await uploadAndSetGlobalBg(job);
            } else {
                result = { ok: false, error: 'Unknown job kind: ' + String(job.kind) };
            }
        } catch (err) {
            result = { ok: false, error: err && err.message ? err.message : String(err) };
        }

        try {
            await window.SillyTavernDesktop.invoke('scene-atmosphere', 'job-done', jobId, result, PAGE);
        } catch {
            // Timed out or deactivated
        }
    }

    // Watch local chat events strictly on-device for Suggest / Auto modes (never triggers network searches)
    let pingTimer = null;
    function scheduleScenePing() {
        if (pingTimer) clearTimeout(pingTimer);
        pingTimer = setTimeout(async function () {
            pingTimer = null;
            if (window.__stDesktopKeptReadyHidden === true) { setTimeout(scheduleScenePing, 1000); return; } // told when the window is shown
            if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function' || !await mayWork()) return;
            window.SillyTavernDesktop.invoke('scene-atmosphere', 'scene-ping', readSceneContext()).catch(function () {});
        }, 900);
    }

    // Turned off or updated: nothing of it stays, and the next version can start.
    const hooked = [];
    let stopped = false;
    function stop() {
        stopped = true;
        clearTimeout(pingTimer);
        for (const [source, type] of hooked) source.removeListener(type, scheduleScenePing);
        clearTheme();
        delete window.__stSceneAtmosphere;
    }

    function hookEvents() {
        if (stopped) return;
        const ctx = getContext();
        if (!ctx || !ctx.eventSource || !ctx.event_types) {
            setTimeout(hookEvents, 1200);
            return;
        }
        const et = ctx.event_types;
        for (const key of ['CHAT_CHANGED', 'MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_SWIPED']) {
            if (et[key]) {
                try { ctx.eventSource.on(et[key], scheduleScenePing); hooked.push([ctx.eventSource, et[key]]); } catch {}
            }
        }
    }

    window.__stSceneAtmosphere = {
        applyTheme,
        clearTheme,
        stop,
        syncTheme,
        runJob,
        readSceneContext,
        getCurrentGlobalBg,
    };

    syncTheme();
    hookEvents();
})();
