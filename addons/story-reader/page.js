(function () {
    'use strict';
    if (window.__stStoryReader) return;
    const PAGE = Math.random().toString(36).slice(2);

    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const getContext = () => window.SillyTavern?.getContext?.() || null;
    const until = async (fn, ms) => {
        const end = Date.now() + ms;
        for (;;) {
            const got = fn();
            if (got) return got;
            if (Date.now() > end) return null;
            await wait(100);
        }
    };

    // Whether this page may do the work: not a hidden page that is kept ready, not
    // a read-only copy (there a POST that leads nowhere is answered with "OK").
    let readOnly = null;
    async function mayWork() {
        if (window.__stDesktopKeptReadyHidden === true) return false;
        readOnly ??= fetch('/api/desktop-is-this-read-only', { method: 'POST' }).then(r => r.ok, () => false);
        if (await readOnly) return false;
        if (document.hidden) await wait(250); // the tab in front goes first
        return true;
    }

    // Every step is checked: SillyTavern refuses to switch while it saves or
    // writes, and opening a chat by name would then make one under the wrong character.
    async function openChat({ chatKind, charDir, chatName }) {
        if (!await until(() => getContext()?.characters?.length > 0, 5000)) return 'SillyTavern is still loading. Try again in a moment.';
        const busy = () => Boolean(getContext()?.isGenerating?.());
        if (busy()) return 'SillyTavern is writing an answer. Wait until it is done, then jump.';
        const chatNow = () => String(getContext()?.getCurrentChatId?.() || '');

        if (chatKind === 'group') {
            const group = (getContext().groups || []).find(g => (g.chats || []).map(String).includes(chatName));
            if (!group) return 'The group of this chat isn\'t there any more.';
            const here = () => String(getContext()?.groupId ?? '') === String(group.id);
            if (!here()) {
                const mod = await import('/scripts/group-chats.js');
                if (busy()) return 'SillyTavern is writing an answer. Wait until it is done, then jump.';
                await mod.openGroupById(group.id);
                if (!await until(here, 5000)) return 'SillyTavern didn\'t open the group. Try again in a moment.';
            }
            if (chatNow() !== chatName) await getContext().openGroupChat(group.id, chatName);
            if (!here() || !await until(() => chatNow() === chatName, 5000)) return 'SillyTavern didn\'t open this chat. Try again in a moment.';
            return '';
        }

        const stem = c => String(c?.avatar || '').replace(/\.png$/i, '').toLowerCase();
        const find = () => getContext().characters.findIndex(c => stem(c) === charDir.toLowerCase());
        if (!charDir || find() < 0) return `The character of this chat (${charDir || '?'}) isn't there any more.`;
        const here = () => {
            const c = getContext();
            return !c.groupId && c.characterId !== undefined && c.characterId !== null && stem(c.characters[c.characterId]) === charDir.toLowerCase();
        };
        if (!here()) {
            await getContext().selectCharacterById(find());
            if (!await until(here, 5000)) return 'SillyTavern didn\'t switch to this character. Try again in a moment.';
        }
        if (busy()) return 'SillyTavern is writing an answer. Wait until it is done, then jump.';
        if (chatNow() !== chatName) await getContext().openCharacterChat(chatName);
        if (!here() || !await until(() => chatNow() === chatName, 5000)) return 'SillyTavern didn\'t open this chat. Try again in a moment.';
        return '';
    }

    // SillyTavern scrolls to the end after opening a chat, and again when its
    // pictures are there. The user's own scrolling goes first.
    function stayAt(el) {
        // (only the chat: scrollIntoView moves the page itself too, and nobody can scroll that back)
        const box = el.closest('#chat');
        const to = () => { const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(); box.scrollTop += r.top - b.top - Math.max(0, (box.clientHeight - r.height) / 2); };
        const end = Date.now() + 1800;
        const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
        const timer = setInterval(() => { if (Date.now() < end && el.isConnected) to(); else stop(); }, 100);
        const stop = () => { clearInterval(timer); for (const e of events) removeEventListener(e, stop, true); };
        for (const e of events) addEventListener(e, stop, { capture: true, passive: true });
        to();
    }

    async function jumpToMessage(args) {
        const chatName = String(args.chatName || '');
        const mesId = Number(args.mesId);
        const problem = await openChat({ chatKind: args.chatKind === 'group' ? 'group' : 'character', charDir: String(args.charDir || ''), chatName });
        if (problem) return { ok: false, error: problem };

        const count = await until(() => getContext()?.chat?.length, 3000) || 0;
        if (!(mesId >= 0 && mesId < count)) return { ok: false, opened: true, error: `The chat is open, but it has no message #${mesId} any more.` };

        const find = () => document.querySelector(`#chat .mes[mesid="${mesId}"]`);
        const first = () => document.querySelector('#chat .mes')?.getAttribute('mesid') ?? null;
        await until(() => first() !== null, 5000);
        // Long chats show their end only: "Show more messages" brings the rest.
        for (let i = 0; i < 500 && !find(); i++) {
            const more = document.getElementById('show_more_messages');
            const before = first();
            if (!more) break;
            more.click();
            if (!await until(() => first() !== before, 5000)) break;
        }
        const el = await until(find, 1500);
        if (!el) return { ok: false, opened: true, error: 'The chat is open, but the message can\'t be shown.' };

        stayAt(el);
        const outline = [el.style.outline, el.style.outlineOffset];
        el.style.outline = '2px solid #6ea8fe';
        el.style.outlineOffset = '2px';
        setTimeout(() => { [el.style.outline, el.style.outlineOffset] = outline; }, 2600);
        return { ok: true, scrolled: true, mesId };
    }

    async function runJob(jobId) {
        const app = window.SillyTavernDesktop;
        if (!app?.invoke || !await mayWork()) return;
        const job = await app.invoke('story-reader', 'job-pull', jobId, PAGE).catch(() => null);
        if (!job?.claimed) return;
        let result;
        try {
            result = job.kind === 'jump-to-message' ? await jumpToMessage(job) : { ok: false, error: `Unknown job kind: ${job.kind}` };
        } catch (err) {
            result = { ok: false, error: err?.message || String(err) };
        }
        await app.invoke('story-reader', 'job-done', jobId, result, PAGE).catch(() => { /* too late, or turned off */ });
    }

    window.__stStoryReader = { runJob };
})();
