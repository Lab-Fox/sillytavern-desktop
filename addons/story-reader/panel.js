(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    // A call that fails is an answer too, so no button stays as it was.
    const call = (channel, args) => window.desktopPanel.invoke(channel, args).catch(err => ({ ok: false, error: String(err?.message || err).replace(/^.*?Error: /, '') }));
    const el = {
        chatCountBadge: $('chatCountBadge'),
        noticeBar: $('noticeBar'),
        tabSearch: $('tabSearch'),
        tabReader: $('tabReader'),
        tabBookmarks: $('tabBookmarks'),
        cntBookmarks: $('cntBookmarks'),
        viewSearch: $('viewSearch'),
        viewReader: $('viewReader'),
        viewBookmarks: $('viewBookmarks'),
        searchInput: $('searchInput'),
        btnSearch: $('btnSearch'),
        btnCancelSearch: $('btnCancelSearch'),
        selSpeaker: $('selSpeaker'),
        charFilterInput: $('charFilterInput'),
        chkCase: $('chkCase'),
        chkRegex: $('chkRegex'),
        chkSwipes: $('chkSwipes'),
        searchStats: $('searchStats'),
        searchList: $('searchList'),
        selChat: $('selChat'),
        btnFont: $('btnFont'),
        btnFontDown: $('btnFontDown'),
        btnFontUp: $('btnFontUp'),
        chkThink: $('chkThink'),
        chkOoc: $('chkOoc'),
        chkSpeakers: $('chkSpeakers'),
        chkHidden: $('chkHidden'),
        chkChapters: $('chkChapters'),
        btnExpEpub: $('btnExpEpub'),
        btnExpHtml: $('btnExpHtml'),
        btnExpMd: $('btnExpMd'),
        readerBody: $('readerBody'),
        bmFilter: $('bmFilter'),
        bmList: $('bmList'),
    };

    const state = {
        tab: 'search',
        chats: [],
        bookmarks: [],
        prefs: {
            paper: 'dark',
            font: 'serif',
            fontSize: 14,
            stripThinking: true,
            stripOoc: false,
            showSpeakers: true,
            showHidden: true,
            splitByBookmarks: false,
        },
        searching: false,
        searchMatches: [],
        reader: null, // { meta, messages, focusMesId }
    };

    function makeEl(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function showNotice(text, kind = '') {
        if (!text) {
            el.noticeBar.hidden = true;
            el.noticeBar.textContent = '';
            return;
        }
        el.noticeBar.hidden = false;
        el.noticeBar.className = 'notice' + (kind ? ' ' + kind : '');
        el.noticeBar.textContent = text;
    }

    function switchTab(tab) {
        state.tab = tab;
        for (const [btn, view, name] of [
            [el.tabSearch, el.viewSearch, 'search'],
            [el.tabReader, el.viewReader, 'reader'],
            [el.tabBookmarks, el.viewBookmarks, 'bookmarks'],
        ]) {
            btn.classList.toggle('active', tab === name);
            view.hidden = tab !== name;
        }
        if (tab === 'bookmarks') renderBookmarks();
        if (tab === 'reader') refreshChats();
    }

    function applyPrefsUi() {
        el.readerBody.dataset.paper = state.prefs.paper || 'dark';
        el.readerBody.dataset.font = state.prefs.font || 'serif';
        el.readerBody.style.setProperty('--reader-fs', (state.prefs.fontSize || 14) + 'px');
        el.btnFont.textContent = state.prefs.font === 'sans' ? 'Sans' : 'Serif';
        el.chkThink.checked = Boolean(state.prefs.stripThinking);
        el.chkOoc.checked = Boolean(state.prefs.stripOoc);
        el.chkSpeakers.checked = Boolean(state.prefs.showSpeakers);
        el.chkHidden.checked = Boolean(state.prefs.showHidden);
        el.chkChapters.checked = Boolean(state.prefs.splitByBookmarks);
        for (const btn of document.querySelectorAll('.paper-btn')) {
            btn.classList.toggle('active', btn.dataset.paper === state.prefs.paper);
        }
    }

    function populateChatSelect() {
        el.selChat.textContent = '';
        const ph = document.createElement('option');
        ph.value = '';
        ph.textContent = state.chats.length > 0 ? 'Select a chat to read...' : 'No chats found';
        el.selChat.appendChild(ph);
        for (const c of state.chats) {
            const opt = document.createElement('option');
            opt.value = c.relPath;
            opt.textContent = c.kind === 'group' ? `${c.groupName || 'Group'} — ${c.chatName}` : `${c.charDir} — ${c.chatName}`;
            el.selChat.appendChild(opt);
        }
        if (state.reader?.meta?.relPath) el.selChat.value = state.reader.meta.relPath;
    }

    // Chats begun since are in the list too.
    async function refreshChats() {
        const res = await call('list-chats');
        if (!res?.ok || JSON.stringify(res.chats) === JSON.stringify(state.chats)) return;
        state.chats = res.chats;
        populateChatSelect();
        renderCounts();
    }

    function isBookmarked(relPath, m) {
        return state.bookmarks.some(b => b.chatRelPath === relPath && (b.mark && m.mark ? b.mark === m.mark : Number(b.mesId) === Number(m.mesId)));
    }

    function renderCounts() {
        el.chatCountBadge.textContent = `${state.chats.length} chat${state.chats.length === 1 ? '' : 's'}`;
        el.cntBookmarks.textContent = String(state.bookmarks.length);
    }

    function renderSearchResults() {
        el.searchList.textContent = '';
        if (state.searchMatches.length === 0) {
            if (!el.searchStats.hidden) {
                el.searchList.appendChild(makeEl('div', 'empty', 'No matching messages found.'));
            }
            return;
        }
        for (const m of state.searchMatches) {
            const item = makeEl('div', 'item');
            item.dataset.mesId = String(m.mesId);

            const top = makeEl('div', 'item-top');
            top.appendChild(makeEl('div', 'item-title', `${m.characterName || m.charDir || 'Group'} · ${m.chatName}`));
            const tag = m.swipeIndex !== null ? `#${m.mesId} (swipe ${m.swipeIndex})` : `#${m.mesId}`;
            const marks = makeEl('span', 'marks');
            if (m.isHidden) marks.appendChild(makeEl('span', 'pill', 'hidden'));
            marks.appendChild(makeEl('span', 'pill', tag));
            top.appendChild(marks);
            item.appendChild(top);

            item.appendChild(makeEl('div', 'sub', m.speakerName));

            const snip = makeEl('div', 'snippet');
            snip.appendChild(document.createTextNode(m.snippet.before || ''));
            const mark = makeEl('mark', '', m.snippet.match || '');
            snip.appendChild(mark);
            snip.appendChild(document.createTextNode(m.snippet.after || ''));
            item.appendChild(snip);

            const acts = makeEl('div', 'actions');
            const btnRead = makeEl('button', 'sm primary', 'Read');
            btnRead.type = 'button';
            btnRead.addEventListener('click', () => openInReader(m.chatRelPath, m.mesId, m.mark));

            const btnJump = makeEl('button', 'sm', 'Jump');
            btnJump.type = 'button';
            btnJump.addEventListener('click', () => jumpTo(m.chatKind, m.charDir, m.chatName, m.mesId, m.mark));

            const btnBm = makeEl('button', 'sm', isBookmarked(m.chatRelPath, m) ? 'Bookmarked' : 'Bookmark');
            btnBm.type = 'button';
            btnBm.addEventListener('click', async () => {
                const res = await call('save-bookmark', {
                    chatRelPath: m.chatRelPath,
                    chatKind: m.chatKind,
                    charDir: m.charDir,
                    characterName: m.characterName,
                    chatName: m.chatName,
                    mesId: m.mesId,
                    mark: m.mark,
                    speakerName: m.speakerName,
                    excerpt: `${m.snippet.before}${m.snippet.match}${m.snippet.after}`,
                });
                if (res?.ok) {
                    state.bookmarks = res.bookmarks || state.bookmarks;
                    renderCounts();
                    btnBm.textContent = 'Bookmarked';
                    showNotice('Saved bookmark.', 'good');
                } else showNotice(res?.error || 'Could not save the bookmark.', 'bad');
            });

            acts.appendChild(btnRead);
            acts.appendChild(btnJump);
            acts.appendChild(btnBm);
            item.appendChild(acts);
            el.searchList.appendChild(item);
        }
    }

    function renderReader() {
        applyPrefsUi();
        const hasChat = Boolean(state.reader && state.reader.meta);
        el.btnExpEpub.disabled = !hasChat;
        el.btnExpHtml.disabled = !hasChat;
        el.btnExpMd.disabled = !hasChat;
        el.readerBody.textContent = '';

        if (!hasChat) {
            el.readerBody.appendChild(makeEl('div', 'empty', 'Pick a chat above or click Read on any search result.'));
            return;
        }

        const { meta, messages, focusMesId } = state.reader;
        for (const b of [el.btnExpEpub, el.btnExpHtml, el.btnExpMd]) b.disabled = !messages?.length;
        if (!messages || messages.length === 0) {
            el.readerBody.appendChild(makeEl('div', 'empty', 'This chat has no readable messages after filtering.'));
            return;
        }

        let focusEl = null;
        for (const m of messages) {
            const box = makeEl('article', 'r-msg' + (m.isUser ? ' user' : '') + (focusMesId === m.mesId ? ' focused' : ''));
            box.dataset.mesId = String(m.mesId);

            const head = makeEl('div', 'r-head');
            const label = state.prefs.showSpeakers ? `${m.name} (#${m.mesId})` : `#${m.mesId}`;
            head.appendChild(makeEl('span', 'r-speaker', label));

            const acts = makeEl('div', 'r-acts');
            const saved = isBookmarked(meta.relPath, m);
            const btnBm = makeEl('button', 'sm', saved ? 'Saved' : 'Bookmark');
            btnBm.type = 'button';
            btnBm.addEventListener('click', async () => {
                const res = await call('save-bookmark', {
                    chatRelPath: meta.relPath,
                    chatKind: meta.kind,
                    charDir: meta.charDir,
                    characterName: meta.characterName,
                    chatName: meta.chatName,
                    mesId: m.mesId,
                    mark: m.mark,
                    speakerName: m.name,
                    excerpt: m.text.slice(0, 200),
                });
                if (res?.ok) {
                    state.bookmarks = res.bookmarks || state.bookmarks;
                    renderCounts();
                    btnBm.textContent = 'Saved';
                    showNotice('Bookmarked message #' + m.mesId + '.', 'good');
                } else showNotice(res?.error || 'Could not save the bookmark.', 'bad');
            });

            const btnJump = makeEl('button', 'sm', 'Jump');
            btnJump.type = 'button';
            btnJump.addEventListener('click', () => jumpTo(meta.kind, meta.charDir, meta.chatName, m.mesId, m.mark));

            acts.appendChild(btnBm);
            acts.appendChild(btnJump);
            head.appendChild(acts);
            box.appendChild(head);

            const body = makeEl('div', 'r-text');
            // Safe: formatter.cjs escapes all HTML entities before rendering bold/italic/paragraphs
            body.innerHTML = m.html;
            box.appendChild(body);
            el.readerBody.appendChild(box);
            if (focusMesId === m.mesId) focusEl = box;
        }

        if (focusEl) {
            setTimeout(() => focusEl.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
        }
    }

    function renderBookmarks() {
        el.bmList.textContent = '';
        const q = el.bmFilter.value.trim().toLowerCase();
        const list = state.bookmarks.filter(b => {
            if (!q) return true;
            return `${b.characterName} ${b.chatName} ${b.speakerName} ${b.note} ${b.excerpt}`.toLowerCase().includes(q);
        });
        if (list.length === 0) {
            el.bmList.appendChild(makeEl('div', 'empty', 'No bookmarks saved yet.'));
            return;
        }
        for (const b of list) {
            const item = makeEl('div', 'item');
            item.dataset.bmId = b.id;
            const top = makeEl('div', 'item-top');
            top.appendChild(makeEl('div', 'item-title', `${b.characterName || b.charDir || 'Group'} · ${b.chatName}`));
            top.appendChild(makeEl('span', 'pill warn', `#${b.mesId}`));
            item.appendChild(top);
            item.appendChild(makeEl('div', 'snippet', b.excerpt || ''));
            const note = makeEl('input');
            note.type = 'text';
            note.maxLength = 200;
            note.value = b.note || '';
            note.placeholder = 'Note, also the name of its chapter';
            note.setAttribute('aria-label', 'Note');
            note.addEventListener('change', async () => {
                const res = await call('note-bookmark', { id: b.id, note: note.value });
                if (res?.ok) state.bookmarks = res.bookmarks || state.bookmarks;
                else showNotice(res?.error || 'Could not save the note.', 'bad');
            });
            item.appendChild(note);

            const acts = makeEl('div', 'actions');
            const btnRead = makeEl('button', 'sm primary', 'Read');
            btnRead.type = 'button';
            btnRead.addEventListener('click', () => openInReader(b.chatRelPath, b.mesId, b.mark));
            const btnJump = makeEl('button', 'sm', 'Jump');
            btnJump.type = 'button';
            btnJump.addEventListener('click', () => jumpTo(b.chatKind, b.charDir, b.chatName, b.mesId, b.mark));
            const btnDel = makeEl('button', 'sm danger', 'Delete');
            btnDel.type = 'button';
            btnDel.addEventListener('click', async () => {
                const res = await call('delete-bookmark', { id: b.id });
                if (res?.ok) {
                    state.bookmarks = res.bookmarks || [];
                    renderCounts();
                    renderBookmarks();
                }
            });
            acts.appendChild(btnRead);
            acts.appendChild(btnJump);
            acts.appendChild(btnDel);
            item.appendChild(acts);
            el.bmList.appendChild(item);
        }
    }

    async function doSearch() {
        const query = el.searchInput.value.trim();
        if (!query) return;
        state.searching = true;
        el.btnSearch.hidden = true;
        el.btnCancelSearch.hidden = false;
        el.searchStats.hidden = false;
        el.searchStats.textContent = 'Searching...';
        showNotice('');

        const res = await call('search', {
            query,
            speaker: el.selSpeaker.value,
            characterFilter: el.charFilterInput.value.trim(),
            caseSensitive: el.chkCase.checked,
            regex: el.chkRegex.checked,
            includeSwipes: el.chkSwipes.checked,
        });

        state.searching = false;
        el.btnSearch.hidden = false;
        el.btnCancelSearch.hidden = true;

        if (!res?.ok) {
            el.searchStats.hidden = true;
            showNotice(res?.error || 'Search failed.', 'bad');
            return;
        }
        state.searchMatches = res.matches || [];
        const s = res.stats || {};
        el.searchStats.textContent = `${s.matchCount} match${s.matchCount === 1 ? '' : 'es'} across ${s.scannedChats}/${s.totalChats} chats (${s.scannedMessages} msgs, ${s.durationMs} ms)${s.truncated ? ' · limit reached' : ''}${s.cancelled ? ' · cancelled' : ''}`;
        renderSearchResults();
    }

    async function openInReader(chatRelPath, focusMesId = null, mark = '') {
        if (!chatRelPath) return;
        const res = await call('open-reader', { chatRelPath, focusMesId, mark });
        if (!res?.ok) {
            showNotice(res?.error || 'Could not open chat.', 'bad');
            return;
        }
        state.reader = { meta: res.meta, messages: res.messages, focusMesId: res.focusMesId };
        if (res.prefs) state.prefs = res.prefs;
        el.selChat.value = chatRelPath;
        switchTab('reader');
        renderReader();
        const broken = res.meta.skippedLines;
        const says = [res.focusLost, broken ? `${broken} line${broken === 1 ? ' of this chat\'s file is' : 's of this chat\'s file are'} damaged and left out.` : ''].filter(Boolean).join(' ');
        showNotice(says, 'bad');
    }

    async function jumpTo(chatKind, charDir, chatName, mesId, mark) {
        const res = await call('jump-message', { chatKind, charDir, chatName, mesId, mark });
        if (res?.ok) showNotice(res.changed ? `The message was changed since. This is #${res.mesId}, the one with its number.` : `Jumped to message #${res.mesId}.`, res.changed ? '' : 'good');
        else showNotice(res?.error || 'Could not scroll to message.', 'bad');
    }

    async function updatePrefs(patch, reloadReader = false) {
        const res = await call('save-prefs', patch);
        if (res?.ok && res.prefs) {
            state.prefs = res.prefs;
            applyPrefsUi();
            if (reloadReader && state.reader?.meta?.relPath) {
                await openInReader(state.reader.meta.relPath, null);
            }
        }
    }

    async function doExport(format) {
        const rel = state.reader?.meta?.relPath;
        if (!rel) return;
        showNotice('');
        const res = await call('export-chat', { chatRelPath: rel, format });
        if (res?.cancelled) return;
        if (!res?.ok) {
            showNotice(res?.error || 'Export failed.', 'bad');
            return;
        }
        showNotice(`Exported ${res.filename}: ${res.messageCount} messages, ${res.chapterCount} chapter${res.chapterCount === 1 ? '' : 's'}.${res.skippedLines ? ` ${res.skippedLines} damaged line${res.skippedLines === 1 ? ' is' : 's are'} left out.` : ''}`, res.skippedLines ? '' : 'good');
    }

    // Bind events
    el.tabSearch.addEventListener('click', () => switchTab('search'));
    el.tabReader.addEventListener('click', () => switchTab('reader'));
    el.tabBookmarks.addEventListener('click', () => switchTab('bookmarks'));

    el.btnSearch.addEventListener('click', doSearch);
    el.searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
    el.btnCancelSearch.addEventListener('click', () => call('cancel-search'));

    el.selChat.addEventListener('change', () => {
        if (el.selChat.value) openInReader(el.selChat.value, null);
    });
    for (const btn of document.querySelectorAll('.paper-btn')) {
        btn.addEventListener('click', () => updatePrefs({ paper: btn.dataset.paper }, false));
    }
    el.btnFont.addEventListener('click', () => updatePrefs({ font: state.prefs.font === 'sans' ? 'serif' : 'sans' }, false));
    el.btnFontDown.addEventListener('click', () => updatePrefs({ fontSize: (state.prefs.fontSize || 14) - 1 }, false));
    el.btnFontUp.addEventListener('click', () => updatePrefs({ fontSize: (state.prefs.fontSize || 14) + 1 }, false));
    el.chkThink.addEventListener('change', () => updatePrefs({ stripThinking: el.chkThink.checked }, true));
    el.chkOoc.addEventListener('change', () => updatePrefs({ stripOoc: el.chkOoc.checked }, true));
    el.chkSpeakers.addEventListener('change', () => {
        state.prefs.showSpeakers = el.chkSpeakers.checked;
        call('save-prefs', { showSpeakers: el.chkSpeakers.checked });
        renderReader();
    });
    el.chkHidden.addEventListener('change', () => updatePrefs({ showHidden: el.chkHidden.checked }, true));
    el.chkChapters.addEventListener('change', () => updatePrefs({ splitByBookmarks: el.chkChapters.checked }, false));

    el.btnExpEpub.addEventListener('click', () => doExport('epub'));
    el.btnExpHtml.addEventListener('click', () => doExport('html'));
    el.btnExpMd.addEventListener('click', () => doExport('md'));

    el.bmFilter.addEventListener('input', renderBookmarks);

    if (window.desktopPanel && typeof window.desktopPanel.onMessage === 'function') {
        window.desktopPanel.onMessage(msg => {
            if (msg && msg.type === 'search-progress' && state.searching) {
                el.searchStats.textContent = `Scanning ${msg.scannedChats}/${msg.totalChats} chats (${msg.matchCount} match${msg.matchCount === 1 ? '' : 'es'})...`;
            }
        });
    }

    call('init').then(res => {
        if (!res?.ok) {
            showNotice(res?.error || 'Failed to load Story Reader.', 'bad');
            return;
        }
        state.chats = res.chats || [];
        state.bookmarks = res.bookmarks || [];
        if (res.prefs) state.prefs = res.prefs;
        renderCounts();
        populateChatSelect();
        applyPrefsUi();
    });
})();
