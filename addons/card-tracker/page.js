(function () {
    'use strict';
    if (window.__stCardTracker) return;
    const PAGE = Math.random().toString(36).slice(2);

    function base64ToBytes(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function getContext() {
        return window.SillyTavern && typeof window.SillyTavern.getContext === 'function'
            ? window.SillyTavern.getContext()
            : null;
    }

    async function refreshAvatarInDom(avatarKey) {
        const ctx = getContext();
        const encoded = encodeURIComponent(avatarKey);
        const thumbUrl = (ctx && typeof ctx.getThumbnailUrl === 'function')
            ? ctx.getThumbnailUrl('avatar', avatarKey)
            : '/thumbnail?type=avatar&file=' + encoded;

        await fetch(thumbUrl, { method: 'GET', cache: 'reload' }).catch(function () {});
        await fetch('/characters/' + encoded, { method: 'GET', cache: 'reload' }).catch(function () {});

        const imgs = document.querySelectorAll('img');
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            const src = img.getAttribute('src') || '';
            if (!src) continue;
            if (src.startsWith(thumbUrl) || src.includes(encoded) || src.includes(avatarKey)) {
                const orig = img.src;
                img.src = '';
                img.src = orig;
            }
        }
    }

    async function refreshCharacters() {
        const ctx = getContext();
        if (ctx && typeof ctx.getCharacters === 'function') {
            await Promise.resolve(ctx.getCharacters()).catch(function () {});
        }
    }

    async function runJob(jobId) {
        if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') return;
        let job;
        try {
            job = await window.SillyTavernDesktop.invoke('card-tracker', 'job-pull', jobId, PAGE);
        } catch {
            return;
        }
        if (!job || !job.claimed) return;

        let result;
        let after = null;
        try {
            const ctx = getContext();
            if (job.kind === 'ping') {
                result = { ok: Boolean(ctx && typeof ctx.getRequestHeaders === 'function') };
            } else if (!ctx || typeof ctx.getRequestHeaders !== 'function') {
                throw new Error('SillyTavern is still loading — try again in a moment.');
            } else if (job.kind === 'merge-attributes') {
                const res = await fetch('/api/characters/merge-attributes', {
                    method: 'POST',
                    headers: Object.assign({ 'Content-Type': 'application/json' }, ctx.getRequestHeaders()),
                    body: JSON.stringify(job.payload),
                });
                if (!res.ok) {
                    const txt = await res.text().catch(function () { return ''; });
                    throw new Error(txt || ('HTTP ' + res.status));
                }
                result = { ok: true };
                after = refreshCharacters;
            } else if (job.kind === 'edit-avatar') {
                const bytes = base64ToBytes(job.imageBase64);
                const blob = new Blob([bytes], { type: job.contentType || 'image/png' });
                const fd = new FormData();
                fd.append('avatar', blob, 'avatar.png');
                fd.append('avatar_url', job.avatarKey);
                const res = await fetch('/api/characters/edit-avatar', {
                    method: 'POST',
                    headers: ctx.getRequestHeaders({ omitContentType: true }),
                    body: fd,
                });
                if (!res.ok) {
                    const txt = await res.text().catch(function () { return ''; });
                    throw new Error(txt || ('HTTP ' + res.status));
                }
                result = { ok: true };
                after = async function () {
                    await refreshAvatarInDom(job.avatarKey);
                    await refreshCharacters();
                };
            } else {
                result = { ok: false, error: 'Unknown job kind: ' + String(job.kind) };
            }
        } catch (err) {
            result = { ok: false, error: err && err.message ? err.message : String(err) };
        }

        try {
            await window.SillyTavernDesktop.invoke('card-tracker', 'job-done', jobId, result, PAGE);
        } catch {
            // Timed out or deactivated
        }
        if (after) await after().catch(function () {});
    }

    window.__stCardTracker = { runJob };
})();
