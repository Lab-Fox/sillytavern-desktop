(function () {
    'use strict';
    if (window.__stStoryReader) return;
    const PAGE = Math.random().toString(36).slice(2);

    function getContext() {
        return window.SillyTavern && typeof window.SillyTavern.getContext === 'function'
            ? window.SillyTavern.getContext()
            : null;
    }

    function waitMs(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function readActiveChat() {
        const ctx = getContext();
        if (!ctx) return null;
        let avatar = '';
        let characterName = '';
        if (Array.isArray(ctx.characters) && ctx.characterId !== undefined && ctx.characterId !== null) {
            const ch = ctx.characters[ctx.characterId];
            if (ch) {
                avatar = String(ch.avatar || '');
                characterName = String(ch.name || '');
            }
        }
        const chatId = typeof ctx.getCurrentChatId === 'function'
            ? String(ctx.getCurrentChatId() || '')
            : String(ctx.chatId || '');
        const messageCount = Array.isArray(ctx.chat) ? ctx.chat.length : 0;
        return { avatar, characterName, chatId, messageCount };
    }

    async function jumpToMessage(args) {
        let ctx = getContext();
        if (!ctx) return { ok: false, error: 'SillyTavern is still loading.' };

        const chatKind = args.chatKind === 'group' ? 'group' : 'character';
        const charDir = String(args.charDir || '').trim();
        const chatName = String(args.chatName || '').trim();
        const mesId = Number(args.mesId);

        if (chatKind === 'character' && charDir) {
            for (let w = 0; w < 15 && (!Array.isArray(ctx.characters) || ctx.characters.length === 0); w++) {
                await waitMs(200);
                ctx = getContext() || ctx;
            }
            const chars = Array.isArray(ctx.characters) ? ctx.characters : [];
            const targetIdx = chars.findIndex(c => {
                if (!c || !c.avatar) return false;
                const stem = String(c.avatar).replace(/\.png$/i, '').toLowerCase();
                return stem === charDir.toLowerCase();
            });
            if (targetIdx < 0) {
                return { ok: false, error: `Character "${charDir}" not found in SillyTavern.` };
            }
            const needCharSwitch = ctx.characterId === undefined || ctx.characterId === null || Number(ctx.characterId) !== targetIdx;
            if (needCharSwitch && typeof ctx.selectCharacterById === 'function') {
                await Promise.resolve(ctx.selectCharacterById(targetIdx));
                for (let w = 0; w < 20; w++) {
                    await waitMs(150);
                    ctx = getContext() || ctx;
                    if (ctx.characterId !== undefined && Number(ctx.characterId) === targetIdx) break;
                }
            }
            ctx = getContext() || ctx;
            const curChat = typeof ctx.getCurrentChatId === 'function' ? String(ctx.getCurrentChatId() || '') : '';
            if (chatName && curChat !== chatName && typeof ctx.openCharacterChat === 'function') {
                await Promise.resolve(ctx.openCharacterChat(chatName));
                await waitMs(500);
            }
        }

        const findEl = () => document.querySelector(`.mes[mesid="${mesId}"]`);
        let el = findEl();
        let moreTries = 0;
        while (!el && moreTries < 5) {
            const moreBtn = document.getElementById('show_more_messages');
            if (!moreBtn || moreBtn.offsetParent === null) break;
            moreBtn.click();
            moreTries++;
            await waitMs(300);
            el = findEl();
        }
        if (!el) {
            for (let i = 0; i < 6 && !el; i++) {
                await waitMs(200);
                el = findEl();
            }
        }

        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const prevOutline = el.style.outline;
            const prevOffset = el.style.outlineOffset;
            el.style.outline = '2px solid #6ea8fe';
            el.style.outlineOffset = '2px';
            setTimeout(function () {
                el.style.outline = prevOutline;
                el.style.outlineOffset = prevOffset;
            }, 2200);
            return { ok: true, scrolled: true, mesId };
        }

        return { ok: true, scrolled: false, mesId, error: 'Chat opened, but message element is not visible in DOM.' };
    }

    async function runJob(jobId) {
        if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') return;
        let job;
        try {
            job = await window.SillyTavernDesktop.invoke('story-reader', 'job-pull', jobId, PAGE);
        } catch {
            return;
        }
        if (!job || !job.claimed) return;

        let result;
        try {
            if (job.kind === 'active-chat') {
                const info = readActiveChat();
                result = info ? { ok: true, active: info } : { ok: false, error: 'SillyTavern is still loading.' };
            } else if (job.kind === 'jump-to-message') {
                result = await jumpToMessage(job);
            } else {
                result = { ok: false, error: 'Unknown job kind: ' + String(job.kind) };
            }
        } catch (err) {
            result = { ok: false, error: err && err.message ? err.message : String(err) };
        }

        try {
            await window.SillyTavernDesktop.invoke('story-reader', 'job-done', jobId, result, PAGE);
        } catch {
            // Timed out or deactivated
        }
    }

    window.__stStoryReader = { runJob, readActiveChat };
})();
