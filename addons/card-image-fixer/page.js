(function () {
    'use strict';
    if (window.__stCardImageFixer) return;
    const PAGE = Math.random().toString(36).slice(2);

    function base64ToBytes(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    async function refreshAvatarInDom(avatarKey) {
        const ctx = window.SillyTavern && window.SillyTavern.getContext ? window.SillyTavern.getContext() : null;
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

        if (ctx && typeof ctx.getCharacters === 'function') {
            await Promise.resolve(ctx.getCharacters()).catch(function () {});
        }
    }

    function toast(msg) {
        const text = String(msg || '');
        if (!text) return;
        if (window.toastr && typeof window.toastr.info === 'function') {
            window.toastr.info(text, 'Card Image Fixer');
            return;
        }
        const el = document.createElement('div');
        el.textContent = text;
        el.style.cssText = [
            'position:fixed',
            'right:16px',
            'bottom:16px',
            'z-index:99999',
            'max-width:340px',
            'padding:10px 14px',
            'border-radius:6px',
            'background:#202026',
            'color:#dcdce2',
            'border:1px solid #d8a24a',
            'font:13px/1.4 system-ui,"Segoe UI",sans-serif',
            'box-shadow:0 6px 20px rgba(0,0,0,0.45)',
        ].join(';');
        document.body.appendChild(el);
        setTimeout(function () {
            if (el.parentNode) el.parentNode.removeChild(el);
        }, 3500);
    }

    async function runJob(jobId) {
        if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') {
            return;
        }
        let job;
        try {
            job = await window.SillyTavernDesktop.invoke('card-image-fixer', 'job-pull', jobId, PAGE);
        } catch {
            return;
        }
        if (!job || !job.claimed) return;

        let result;
        let after = null; // what may take long comes after the answer
        try {
            if (job.kind === 'upload-avatar') {
                const ctx = window.SillyTavern && window.SillyTavern.getContext ? window.SillyTavern.getContext() : null;
                if (!ctx || typeof ctx.getRequestHeaders !== 'function') {
                    throw new Error('SillyTavern is still loading — try again in a moment.');
                }
                const bytes = base64ToBytes(job.pngBase64);
                const blob = new Blob([bytes], { type: 'image/png' });
                const fd = new FormData();
                fd.append('avatar', blob, 'avatar.png');
                fd.append('avatar_url', job.avatarKey);
                const res = await fetch('/api/characters/edit-avatar', {
                    method: 'POST',
                    headers: ctx.getRequestHeaders({ omitContentType: true }),
                    body: fd,
                });
                if (!res.ok) {
                    const errText = await res.text().catch(function () { return ''; });
                    throw new Error(errText || ('HTTP ' + res.status));
                }
                after = function () { return refreshAvatarInDom(job.avatarKey); };
                result = { ok: true };
            } else if (job.kind === 'refresh-avatar') {
                await refreshAvatarInDom(job.avatarKey);
                result = { ok: true };
            } else {
                result = { ok: false, error: 'Unknown job kind: ' + String(job.kind) };
            }
        } catch (err) {
            result = { ok: false, error: err && err.message ? err.message : String(err) };
        }

        try {
            await window.SillyTavernDesktop.invoke('card-image-fixer', 'job-done', jobId, result, PAGE);
        } catch {
            // Main process may have already timed out or deactivated.
        }
        if (after) await after().catch(function () {});
    }

    window.__stCardImageFixer = {
        runJob,
        refreshAvatarInDom,
        toast,
    };
})();
