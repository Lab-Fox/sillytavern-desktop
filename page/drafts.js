// page/drafts.js — what is typed and not sent stays with its chat (Batch 27): it is there again after another chat or a restart, and the
// list says "Draft". Goes into the page with page/plus.js, which calls kit.drafts(). The rules are in shared/drafts.js. SillyTavern keeps
// one text for all chats; its switch "Restore User Input" decides here too whether it outlives the page.
// The text in the box always belongs to somebody: to the open chat, or (typed with no chat open) to nobody yet: then it travels along
// until somebody writes on. While it is being sent it is never touched: SillyTavern opens a chat for it on the way.
(() => {
    const kit = window.__stDesktopPageKit, D = window.__stDesktopDrafts;
    if (!kit || kit.drafts || !D) return;

    const KEY = 'stdesk-drafts', BOX = '#send_textarea', TRAVEL = 4000, SEND = 30000;
    const ctxOf = () => { try { return window.SillyTavern?.getContext?.() || null; } catch { return null; } };

    kit.drafts = () => {
        let on = false, store = {}, now = null, mine = false, timer = 0, heard = false, waiting = 0, said = '', travels = 0, sending = 0;
        const lost = new Map(), offs = [], touched = new Set();      // lost: of chats deleted here; they can come back. touched: not on the disk yet
        const box = () => document.querySelector(BOX);
        const person = c => (c?.groupId ? `group:${c.groupId}` : c?.characterId != null && c.characters?.[c.characterId]?.avatar ? `char:${c.characters[c.characterId].avatar}` : '');
        const keyNow = () => { const c = ctxOf(); return D.keyOf(person(c), String(c?.getCurrentChatId?.() || '').replace(/\.jsonl$/i, '')); };
        const onDisk = () => { try { return D.clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return {}; } };

        function save() {
            clearTimeout(timer); timer = 0;
            const stays = ctxOf()?.powerUserSettings?.restore_user_input !== false;
            try {
                if (stays) { store = D.merge(onDisk(), store, touched); touched.clear(); }
                if (stays && Object.keys(store).length) localStorage.setItem(KEY, JSON.stringify(store)); else localStorage.removeItem(KEY);
            } catch { /* storage off or full: they last as long as the page */ }
        }
        function tell() { const s = Object.keys(store).join('\n'); if (s !== said) { said = s; window.dispatchEvent(new CustomEvent('stdesk:drafts')); } }
        function changed(...keys) { for (const k of keys) if (k) touched.add(k); timer ||= setTimeout(save, 400); tell(); }
        const put = (key, text) => { if (!key || D.read(store, key) === text) return; store = D.put(store, key, text); changed(key); };
        function fill(text) {
            const b = box();
            if (!b || b.value === text) return;
            mine = true;
            try { b.value = text; b.dispatchEvent(new Event('input', { bubbles: true })); } finally { mine = false; }
        }
        const isTravelling = () => !!travels && Date.now() - travels < TRAVEL, isSending = () => !!sending && Date.now() - sending < SEND;
        // It has arrived: from now on it is this chat's
        function settle() { if (!travels) return; travels = 0; if (now && !isSending()) put(now, box()?.value ?? ''); }

        function arrive(key) {
            const b = box(), first = now === null, from = first || isTravelling() ? '' : now;
            if (!b) { now = key; return; }
            // (being sent: SillyTavern reads the box when its chat is there)
            if (isSending()) { now = key; return; }
            // (the start page, just begun: SillyTavern's own text stands there and may stay)
            if (first && !key) { now = key; return; }
            // (put there by somebody who doesn't say so, like a translation)
            if (from && b.value !== D.read(store, from)) put(from, b.value);
            const r = D.arrive(store, { from, to: key, box: b.value, first }), text = r.text || lost.get(key) || '';
            lost.delete(key);
            now = key;
            fill(text);
            if (r.travels) { travels ||= Date.now(); setTimeout(() => { if (on && travels && !isTravelling()) settle(); }, TRAVEL + 50); } else { travels = 0; put(key, text); }
        }
        function onInput(e) {
            if (!on || mine || !e.target.matches?.(BOX)) return;
            const key = keyNow(), text = e.target.value;
            if (now === null) now = key;
            // Sent: SillyTavern has emptied the box. What waited in that chat is there again.
            if (isSending() && text && e.isTrusted) sending = 0; // (it wasn't sent, and somebody writes on)
            if (isSending()) { if (text) return; sending = 0; travels = 0; now = key; fill(D.read(store, key)); return; }
            travels = 0;
            // (typed while the chat is still being read: only what is new belongs to it, the rest stays with the last one)
            if (key && key !== now) { const old = D.read(store, now); if (text.startsWith(old)) { const own = D.read(store, key); now = key; fill(own + text.slice(old.length)); put(key, own + text.slice(old.length)); return; } }
            put(now, text);
        }
        // Somebody sends with no chat open
        const maySend = () => { if (on && !now && box()?.value.trim()) sending = Date.now(); };
        function hear() {
            const c = ctxOf(), T = c?.eventTypes || c?.event_types, src = c?.eventSource;
            if (heard || !src || !T) { if (!heard && on) waiting = setTimeout(hear, 250); return; }
            heard = true;
            const add = (name, fn) => { if (!name) return; const safe = (...a) => { try { fn(...a); } catch (e) { console.warn('[SillyTavern+] drafts:', e); } }; src.on(name, safe); offs.push(() => src.removeListener(name, safe)); };
            add(T.CHAT_CHANGED, () => { const key = keyNow(); if (key !== now) arrive(key); });
            // (the open chat was read again under its new name before SillyTavern says so)
            add(T.CHAT_RENAMED, e => {
                const c2 = ctxOf(), who = e?.groupId ? `group:${e.groupId}` : e?.avatarId ? `char:${e.avatarId}` : person(c2), from = D.keyOf(who, D.fileName(e?.oldFileName)), to = D.keyOf(who, D.fileName(e?.newFileName)), text = D.read(store, from);
                if (!text) { if (now === from) now = to; return; }
                const there = D.read(store, to);
                store = D.move(store, from, to);
                if (there && there !== text) store = D.put(store, to, there.startsWith(text) ? there : text + there);
                if (now === from) now = to;
                if (now === to) fill(D.read(store, to));
                changed(from, to);
            });
            add(T.CHARACTER_RENAMED, (from, to) => {
                const was = Object.keys(store); store = D.moveOwner(store, `char:${from}`, `char:${to}`);
                if (now?.startsWith(`char:${from}|`)) now = `char:${to}|${now.slice(`char:${from}|`.length)}`;
                changed(...was, ...Object.keys(store));
            });
            for (const t of [T.CHAT_DELETED, T.GROUP_CHAT_DELETED]) add(t, name => { const key = D.keyOf(person(ctxOf()), String(name || '').replace(/\.jsonl$/i, '')), text = D.read(store, key); if (!text || key === now) return; lost.set(key, text); store = D.put(store, key, ''); changed(key); });
            // (a chat is open already, or none: SillyTavern has put its one text there)
            arrive(keyNow());
        }
        return {
            enable() {
                if (on) return;
                on = true;
                store = onDisk();
                const listen = (target, type, fn, how) => { target.addEventListener(type, fn, how); offs.push(() => target.removeEventListener(type, fn, how)); };
                listen(document, 'input', onInput, true);
                listen(document, 'pointerdown', e => { if (e.target?.closest?.('#send_but')) maySend(); }, true);
                listen(document, 'click', e => { if (e.target?.closest?.('#send_but')) maySend(); }, true);
                listen(document, 'keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target?.matches?.(BOX)) maySend(); }, true);
                listen(window, 'pagehide', () => { settle(); save(); });
                // (another tab with the same SillyTavern)
                listen(window, 'storage', e => { if (e.key !== KEY) return; store = D.merge(onDisk(), store, new Set([...touched, now].filter(Boolean))); tell(); });
                hear();
            },
            disable() {
                if (!on) return;
                settle(); save();
                on = false; clearTimeout(waiting);
                for (const f of offs.splice(0)) f();
                heard = false; now = null; travels = sending = 0; lost.clear();
                window.dispatchEvent(new CustomEvent('stdesk:drafts'));
            },
            // For the list: the text waiting in a chat, or in any chat of somebody (not in the open one: there it stands in the box)
            of: (who, file) => { const k = D.keyOf(who, file); return on && k !== now ? D.read(store, k) : ''; },
            ofPerson: who => { if (!on) return ''; const k = Object.keys(store).find(x => x.startsWith(`${who}|`) && x !== now); return k ? D.read(store, k) : ''; },
        };
    };
})();
