// page/rename.js — renaming a card that has an absurd name (Batch 42). SillyTavern makes a new file and moves the chats; when that
// fails it says "Something went wrong", loads the page anew, and the old name stays. Here: under its question stands a tidy name to
// take, a name Windows can't have is said before, and when the renaming fails the name is changed inside the card, the file stays as
// it is. A second card left behind is taken away only when each of its chats is, word for word, in the first; chats of the card in use
// are never deleted. Goes into the page with page/plus.js, which
// calls kit.rename(). The rules are in shared/cardname.js.
(() => {
    const kit = window.__stDesktopPageKit, N = window.__stDesktopCardName;
    if (!kit || kit.rename || !N) return;

    const URL_ = '/api/characters/rename', MENU = '#char-management-dropdown', BUTTON = 'renameCharButton';
    const CSS = `:host { display: block; font-size: .92em; text-align: start; margin: 4px 0; }
        p { margin: 4px 0; } p.bad { color: #ff9c8f; font-weight: 600; }
        button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 12%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 6px; padding: 4px 10px; cursor: pointer; max-width: 100%; overflow-wrap: anywhere; }
        button:hover, button:focus-visible { background: color-mix(in srgb, currentColor 24%, transparent); } [hidden] { display: none; }`;
    const SAYS = { long: Tx("This name is too long for a file: SillyTavern couldn't save its chats. Please shorten it."), empty: Tx("Windows can't have a file with this name. It needs a letter or a number.") };
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const tell = (kind, text, title = Tx('Rename Character')) => window.toastr?.[kind]?.(text, title, { timeOut: 12000, extendedTimeOut: 6000 });

    kit.rename = () => {
        let on = false, asked = false, look = 0;
        const offs = [];

        // ---- SillyTavern's question ----
        function onMenu(e) {
            if (!e.target?.matches?.(MENU) || e.target.selectedOptions?.[0]?.id !== BUTTON) return;
            const had = new Set(document.querySelectorAll('dialog[open]')), until = Date.now() + 3000;
            clearInterval(look);
            look = setInterval(() => {
                const dlg = [...document.querySelectorAll('dialog[open]')].find(d => !had.has(d) && d.querySelector('.popup-input')?.getClientRects().length);
                if (dlg) dress(dlg);
                if (dlg || Date.now() > until) clearInterval(look);
            }, 25);
        }
        function dress(dlg) {
            const input = dlg.querySelector('.popup-input'), host = el('div'), root = (host.setAttribute('data-stdesk-part', 'rename'), kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' }));
            const warn = el('p', 'bad'), take = el('button'), style = el('style', '', CSS);
            asked = true;
            warn.setAttribute('role', 'alert'); take.type = 'button'; take.dataset.guide = 'ui-plus-rename';
            root.append(style, warn, take);
            input.after(host);
            const show = () => {
                const bad = input.value.trim() ? N.problem(input.value) : '', better = N.tidy(input.value);
                warn.hidden = !bad; warn.textContent = SAYS[bad] || '';
                take.hidden = !better || better === input.value.trim(); take.textContent = Tx('Use "{better}"', { better }); take.value = better;
                return bad;
            };
            take.addEventListener('click', () => { input.value = take.value; input.dispatchEvent(new Event('input', { bubbles: true })); show(); input.focus(); });
            input.addEventListener('input', show);
            const stop = e => { if (!show()) return; e.preventDefault(); e.stopImmediatePropagation(); input.focus(); };
            dlg.addEventListener('click', e => { if (e.target.closest?.('.popup-button-ok')) stop(e); }, true);
            dlg.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && (e.target === input || e.target.closest?.('.popup-button-ok'))) stop(e); }, true);
            dlg.addEventListener('close', () => setTimeout(() => { asked = false; }, 1500), { once: true });
            show();
        }

        // ---- When it fails ----
        const json = async r => { try { return await r.json(); } catch { return null; } };
        async function mend(next, avatar, name, before, since) {
            const S = await import('/script.js');
            const post = (path, body) => next.call(window, path, { method: 'POST', headers: S.getRequestHeaders(), body: JSON.stringify(body) });
            // The server may have ended over it; the app starts it again.
            let list = null;
            for (let i = 0; i < 60 && !list; i++) {
                try { const r = await post('/api/characters/all', {}); if (r.ok) list = await json(r); else if (r.status === 403) break; } catch { /* not there yet */ }
                if (!list) await wait(1500);
            }
            if (!Array.isArray(list)) throw new Error(Tx("SillyTavern doesn't answer. Look at the name when it runs again."));
            const old = list.find(c => c.avatar === avatar), second = N.leftover(before, list, avatar, name, since);
            if (second && !old) return second.avatar;                      // it was done, only the answer got lost
            if (!old) throw new Error(Tx('The card isn\'t in SillyTavern\'s list any more. Look into the folders "characters" and "chats".'));

            // The files of a card's chats, or null: not known, then nothing is deleted.
            const chatsOf = async who => {
                for (let i = 0; i < 2; i++) {
                    const r = await post('/api/characters/chats', { avatar_url: who, simple: true }), v = r.ok ? await json(r) : null;
                    if (Array.isArray(v)) return v.map(x => x.file_name);
                    await post('/api/chats/get', { avatar_url: who }); // (no folder is an error too; SillyTavern makes it when it is asked this)
                }
                return null;
            };
            const text = async (who, file) => { const r = await post('/api/chats/get', { avatar_url: who, file_name: file.replace(/\.jsonl$/, '') }), t = r.ok ? await r.text() : ''; return /^\[\s*\{/.test(t) ? t : null; };
            const allIn = async (some, who, all, other) => { for (const f of some) { if (!all.includes(f)) return false; const a = await text(who, f); if (a === null || a !== await text(other, f)) return false; } return true; };
            const remove = async (who, chats) => { try { return (await post('/api/characters/delete', { avatar_url: who, delete_chats: chats })).ok; } catch { return false; } };
            let left = '';
            if (second) {
                const a = await chatsOf(avatar).catch(() => null), b = await chatsOf(second.avatar).catch(() => null), known = !!a && !!b;
                left = (' ' + Tx('A second card, {avatar}, was left behind. Look at its chats before you delete it.', { avatar: second.avatar }));
                if (N.sameFolder(avatar, second.avatar)) { if (await remove(second.avatar, false)) left = ''; }
                else if (known && await allIn(b, second.avatar, a, avatar).catch(() => false)) { if (await remove(second.avatar, true)) left = ''; }
                else if (known && await allIn(a, avatar, b, second.avatar).catch(() => false)) {
                    // The new card has them all, the old one lost some or all: SillyTavern was nearly through.
                    if (a.length || !await remove(avatar, false)) tell('warning', (a.length ? Tx('The card has its new name and all of its chats. Something is using its old files, so the old card ({avatar}) is still in the list. Its chats are in the new one too: you can delete it.', { avatar }) : Tx('The card has its new name and all of its chats. Something is using its old files, so the old card ({avatar}) is still in the list. It has no chats any more: you can delete it.', { avatar })));
                    return second.avatar;
                }
            }
            const wanted = N.fileName(name).trim() || name, r = await post('/api/characters/merge-attributes', { avatar, name: wanted, data: { name: wanted } });
            if (!r.ok) throw new Error(Tx("The name couldn't be changed.{left}", { left: left || (' ' + Tx('The card and its chats are as they were.')) }));
            await S.getCharacters();
            const id = S.characters.findIndex(c => c.avatar === avatar);
            if (id >= 0 && String(S.this_chid) === String(id) && document.body.dataset.generating !== 'true') await S.reloadCurrentChat();
            tell('success', Tx('It is called "{wanted}" now. SillyTavern couldn\'t rename its file, so that keeps the old name.{left}', { wanted, left: left || (' ' + Tx('Its chats are all there.')) }));
            return '';
        }
        // next: the fetch there was before ours
        async function onRename(next, input, init) {
            let body = null;
            try { body = JSON.parse(init?.body); } catch { /* not ours */ }
            if (!asked || !body?.avatar_url || !body.new_name) return next.call(window, input, init);
            asked = false;
            const before = (window.SillyTavern?.getContext?.()?.characters || []).map(c => c.avatar);
            const since = Date.now();
            let answer = null;
            try { answer = await next.call(window, input, init); } catch { /* the server ended */ }
            if (answer?.ok) return answer;
            try {
                const avatar = await mend(next, body.avatar_url, body.new_name, before, since);
                if (avatar) return new Response(JSON.stringify({ avatar }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            } catch (e) {
                console.warn('[SillyTavern+] rename:', e);
                tell('error', e.message);
            }
            document.querySelector(MENU).selectedIndex = 0; // (SillyTavern does it when it is through; else the same entry can't be chosen again)
            return new Promise(() => {}); // SillyTavern would say that something went wrong and load the page anew
        }

        return {
            enable() {
                if (on) return;
                on = true;
                // (Each wrapper keeps the one before it: another extension may have wrapped ours, then it can't be taken out again.)
                const next = window.fetch, mine = function (input, init) { return on && input === URL_ ? onRename(next, input, init) : next.apply(this === undefined ? window : this, arguments); };
                window.fetch = mine;
                offs.push(() => { if (window.fetch === mine) window.fetch = next; });
                document.addEventListener('change', onMenu, true);
                offs.push(() => document.removeEventListener('change', onMenu, true));
            },
            disable() {
                if (!on) return;
                on = asked = false;
                clearInterval(look);
                for (const f of offs.splice(0)) f();
                for (const h of document.querySelectorAll('[data-stdesk-part="rename"]')) h.remove();
            },
        };
    };
})();
