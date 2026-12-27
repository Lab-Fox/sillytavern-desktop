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

    // Only this card. (Reading all of them again would leave an open group chat.)
    async function refreshCard(avatar) {
        const ctx = getContext();
        if (typeof ctx?.getOneCharacter !== 'function') return;
        const at = ctx.characters.findIndex(c => c?.avatar === avatar);
        if (at < 0) return;
        await ctx.getOneCharacter(avatar);
        // Its form, when it is the open one: SillyTavern saves what stands there.
        if (!ctx.groupId && String(ctx.characterId) === String(at)) await ctx.selectCharacterById(at, { switchMenu: false });
        const row = document.querySelector(`#rm_print_characters_block .character_select[data-chid="${at}"] .ch_name`);
        if (row) row.textContent = getContext().characters[at]?.name || row.textContent;
    }

    // A World Info as it is in its file. SillyTavern keeps a copy per tab that can
    // be older (changed in another tab) or newer (saved a second later).
    async function readWorld(ctx, name) {
        const read = async () => {
            const res = await fetch('/api/worldinfo/get', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, ctx.getRequestHeaders()), body: JSON.stringify({ name }), cache: 'no-cache' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            return data && data.entries ? data : null;
        };
        const mine = await ctx.loadWorldInfo(name);
        let data = await read();
        if (data && mine && JSON.stringify(mine.entries) !== JSON.stringify(data.entries)) {
            await new Promise(resolve => setTimeout(resolve, 1500));
            data = await read();
        }
        return data;
    }

    // Whether this page may do the work: not a hidden page that is kept ready, not
    // a read-only copy (there a POST that leads nowhere is answered with "OK").
    let readOnly = null;
    async function mayWork() {
        if (window.__stDesktopKeptReadyHidden === true) return false;
        readOnly ??= fetch('/api/desktop-is-this-read-only', { method: 'POST' }).then(r => r.ok, () => false);
        if (await readOnly) return false;
        if (document.hidden) await new Promise(resolve => setTimeout(resolve, 250)); // the tab in front goes first
        return true;
    }

    async function send(url, options) {
        const res = await fetch(url, options);
        if (res.ok) return;
        const txt = await res.text().catch(() => '');
        let said = txt;
        try { const j = JSON.parse(txt); said = [j.message, j.error].filter(Boolean).join(' '); } catch { /* plain text */ }
        throw new Error(said || ('HTTP ' + res.status));
    }

    const JOBS = {
        'merge-attributes': async (job, ctx) => {
            await send('/api/characters/merge-attributes', {
                method: 'POST',
                headers: Object.assign({ 'Content-Type': 'application/json' }, ctx.getRequestHeaders()),
                body: JSON.stringify(job.payload),
            });
            return { after: () => refreshCard(job.payload.avatar) };
        },
        'edit-avatar': async (job, ctx) => {
            const fd = new FormData();
            fd.append('avatar', new Blob([base64ToBytes(job.imageBase64)], { type: job.contentType || 'image/png' }), 'avatar.png');
            fd.append('avatar_url', job.avatarKey);
            await send('/api/characters/edit-avatar', { method: 'POST', headers: ctx.getRequestHeaders({ omitContentType: true }), body: fd });
            return { after: async () => { await refreshAvatarInDom(job.avatarKey); await refreshCard(job.avatarKey); } };
        },
        'read-world': async (job, ctx) => ({ data: await readWorld(ctx, job.name) }),
        'save-world': async (job, ctx) => {
            const data = job.data || ctx.convertCharacterBook(JSON.parse(JSON.stringify(job.book)));
            await ctx.saveWorldInfo(job.name, data, true);
            // It says nothing when the server couldn't write it.
            const saved = await readWorld(ctx, job.name);
            if (!saved || JSON.stringify(saved.entries) !== JSON.stringify(JSON.parse(JSON.stringify(data.entries)))) throw new Error('SillyTavern couldn\'t save it.');
            try { ctx.reloadWorldInfoEditor?.(job.name); } catch { /* not open */ }
            return {};
        },
    };

    async function runJob(jobId) {
        const app = window.SillyTavernDesktop;
        if (!app?.invoke || !await mayWork()) return;
        const job = await app.invoke('card-tracker', 'job-pull', jobId, PAGE).catch(() => null);
        if (!job?.claimed) return;

        let result, after = null;
        try {
            const ctx = getContext();
            if (typeof ctx?.getRequestHeaders !== 'function') throw new Error('SillyTavern is still loading. Try again in a moment.');
            if (!Object.hasOwn(JOBS, job.kind)) throw new Error('Unknown job kind: ' + String(job.kind));
            ({ after = null, ...result } = await JOBS[job.kind](job, ctx));
            result.ok = true;
        } catch (err) {
            result = { ok: false, error: err?.message || String(err) };
        }
        await app.invoke('card-tracker', 'job-done', jobId, result, PAGE).catch(() => { /* too late, or turned off */ });
        if (after) await after().catch(() => {});
    }

    // 46.4: Forward user edits (e.g. Batch 45 greeting cleanup) to Card Tracker so updates never undo them.
    const EDITS_KEY = 'stdesk-greetings.edits';
    const noteEdit = detail => {
        const app = window.SillyTavernDesktop;
        if (!app?.invoke || !detail?.avatar) return Promise.resolve(false);
        return app.invoke('card-tracker', 'note-user-edit', detail).then(r => r?.ok === true, () => false);
    };
    // (whoever sends it is told that somebody listens: then it needn't be kept)
    const onCardEdited = e => { e?.preventDefault?.(); noteEdit(e?.detail); };
    const onCardEditUndone = e => { e?.preventDefault?.(); noteEdit({ ...(e?.detail || {}), undo: true }); };
    window.addEventListener('stdesk:card-edited', onCardEdited);
    window.addEventListener('stdesk:card-edit-undone', onCardEditUndone);
    (async () => {
        if (!await mayWork()) return;
        let queued = [];
        try { queued = JSON.parse(localStorage.getItem(EDITS_KEY) || '[]'); } catch { queued = []; }
        if (Array.isArray(queued) && queued.length) {
            // One card, one note; what couldn't be noted waits for the next time
            const byCard = new Map();
            for (const q of queued) if (q?.avatar) byCard.set(q.avatar, { avatar: q.avatar, source: q.source, fields: [...new Set([...(byCard.get(q.avatar)?.fields || []), ...(q.fields || [])])] });
            const left = [];
            for (const item of byCard.values()) if (!await noteEdit(item)) left.push(item);
            try { if (left.length) localStorage.setItem(EDITS_KEY, JSON.stringify(left)); else localStorage.removeItem(EDITS_KEY); } catch { /* ignore */ }
        }
    })();

    window.__stCardTracker = { runJob };
})();
