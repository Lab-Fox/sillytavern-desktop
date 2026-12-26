(function () {
    'use strict';
    if (window.__stSceneAtmosphere) return;

    const STYLE_ID = 'st-scene-atmosphere-style';
    const AMBIENT_ID = 'st-scene-ambient';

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

    function bg1Matches(target) {
        const bg1 = document.getElementById('bg1');
        const img = (bg1 && bg1.style && bg1.style.backgroundImage) || '';
        if (!img) return false;
        return img.includes(target) || img.includes(encodeURIComponent(target));
    }

    function waitMs(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    async function selectGlobalBg(bgFile) {
        const target = String(bgFile || '').trim();
        if (!target) return { ok: false, error: 'Missing background filename.' };
        const prevBg = await getCurrentGlobalBg();
        const jq = window.jQuery || window.$ || null;

        let el = findBgElement(target);
        if (!el) {
            await refreshBgList();
            el = findBgElement(target);
        }

        let via = 'none';
        if (el) {
            if (jq && typeof jq.Event === 'function') {
                via = 'jq-tile';
                jq(el).trigger(jq.Event('click', { shiftKey: true }));
            } else {
                via = 'mouse-tile';
                el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
            }
            await waitMs(50);
        }

        let nowBg = await getCurrentGlobalBg();
        let locked = Boolean(document.querySelector('.bg_example.locked-background'));
        if (nowBg === target || bg1Matches(target)) {
            return { ok: true, bg: target, prevBg, via, chatLocked: locked };
        }

        if (el) {
            via = 'el-click';
            el.click();
            await waitMs(50);
            nowBg = await getCurrentGlobalBg();
            locked = Boolean(document.querySelector('.bg_example.locked-background'));
            if (nowBg === target || bg1Matches(target)) {
                return { ok: true, bg: target, prevBg, via, chatLocked: locked };
            }
        }

        const ctx = getContext();
        if (ctx && typeof ctx.executeSlashCommandsWithOptions === 'function') {
            try {
                via = 'slash';
                await ctx.executeSlashCommandsWithOptions('/bg ' + target, { showOutput: false });
                await waitMs(50);
                nowBg = await getCurrentGlobalBg();
                locked = Boolean(document.querySelector('.bg_example.locked-background'));
                if (nowBg === target || bg1Matches(target)) {
                    return { ok: true, bg: target, prevBg, via, chatLocked: locked };
                }
            } catch (err) {
                return { ok: false, error: err && err.message ? err.message : String(err) };
            }
        }

        const bg1Now = (document.getElementById('bg1')?.style?.backgroundImage) || '';
        const dataUrl = (el && jq) ? (jq(el).data('url') ?? null) : null;
        return {
            ok: false,
            error: 'SillyTavern did not apply the background.',
            diag: { via, prevBg, nowBg, bg1Now, hasEl: Boolean(el), dataUrl, locked },
        };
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
        return { ok: true, bg: savedName, prevBg };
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

    async function runJob(jobId) {
        if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') return;
        let job;
        try {
            job = await window.SillyTavernDesktop.invoke('scene-atmosphere', 'job-pull', jobId);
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
            await window.SillyTavernDesktop.invoke('scene-atmosphere', 'job-done', jobId, result);
        } catch {
            // Timed out or deactivated
        }
    }

    // Watch local chat events strictly on-device for Suggest / Auto modes (never triggers network searches)
    let pingTimer = null;
    function scheduleScenePing() {
        if (pingTimer) clearTimeout(pingTimer);
        pingTimer = setTimeout(function () {
            pingTimer = null;
            if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') return;
            window.SillyTavernDesktop.invoke('scene-atmosphere', 'scene-ping', readSceneContext()).catch(function () {});
        }, 900);
    }

    function hookEvents() {
        const ctx = getContext();
        if (!ctx || !ctx.eventSource || !ctx.event_types) {
            setTimeout(hookEvents, 1200);
            return;
        }
        const et = ctx.event_types;
        for (const key of ['CHAT_CHANGED', 'MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_SWIPED']) {
            if (et[key]) {
                try { ctx.eventSource.on(et[key], scheduleScenePing); } catch {}
            }
        }
    }

    window.__stSceneAtmosphere = {
        applyTheme,
        clearTheme,
        syncTheme,
        runJob,
        readSceneContext,
        getCurrentGlobalBg,
    };

    syncTheme();
    hookEvents();
})();
