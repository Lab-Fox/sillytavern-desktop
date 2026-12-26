'use strict';

const { listAllChatFiles, streamChatJsonl, nameOf, markOf } = require('./chats.cjs');

const MAX_QUERY_LEN = 300;

function compileMatcher(query, opts = {}) {
    const q = String(query ?? '');
    if (!q.trim()) return { ok: false, error: 'Enter a search query.' };
    if (q.length > MAX_QUERY_LEN) return { ok: false, error: `Query exceeds ${MAX_QUERY_LEN} characters.` };

    const caseSensitive = Boolean(opts.caseSensitive);
    if (opts.regex) {
        let re;
        try {
            re = new RegExp(q, caseSensitive ? '' : 'i');
        } catch (err) {
            return { ok: false, error: `Invalid regex: ${err && err.message ? err.message : String(err)}` };
        }
        return {
            ok: true,
            find(text) {
                if (!text) return null;
                const m = re.exec(text);
                if (!m) return null;
                return { index: m.index, length: Math.max(1, m[0].length) };
            },
        };
    }

    const needle = caseSensitive ? q : q.toLowerCase();
    return {
        ok: true,
        find(text) {
            if (!text) return null;
            const hay = caseSensitive ? text : text.toLowerCase();
            const index = hay.indexOf(needle);
            if (index === -1) return null;
            return { index, length: q.length };
        },
    };
}

function makeSnippet(text, index, matchLen, radius = 90) {
    const src = String(text || '').replace(/\s+/g, ' ');
    // Map cleanly on raw text collapsed view
    const raw = String(text || '');
    const start = Math.max(0, index - radius);
    const end = Math.min(raw.length, index + matchLen + radius);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < raw.length ? '…' : '';
    const clean = s => s.replace(/[\r\n]+/g, ' ');
    return {
        before: prefix + clean(raw.slice(start, index)),
        match: clean(raw.slice(index, index + matchLen)),
        after: clean(raw.slice(index + matchLen, end)) + suffix,
        _len: src.length,
    };
}

async function searchAllChats(stFolder, opts = {}) {
    const t0 = Date.now();
    const compiled = compileMatcher(opts.query, {
        regex: opts.regex,
        caseSensitive: opts.caseSensitive,
    });
    if (!compiled.ok) return { ok: false, error: compiled.error, matches: [], stats: null };

    const speaker = opts.speaker === 'user' || opts.speaker === 'char' ? opts.speaker : 'all';
    const charFilter = String(opts.characterFilter || '').trim().toLowerCase();
    const includeSwipes = Boolean(opts.includeSwipes);
    const includeSystem = Boolean(opts.includeSystem);
    const maxResults = Math.max(1, Math.min(500, Number(opts.maxResults) || 100));

    let files = listAllChatFiles(stFolder);
    if (charFilter) {
        files = files.filter(f =>
            f.charDir.toLowerCase().includes(charFilter) ||
            f.chatName.toLowerCase().includes(charFilter)
        );
    }

    const totalChats = files.length;
    const matches = [];
    let scannedChats = 0;
    let scannedMessages = 0;
    let truncated = false;
    let cancelled = false;

    for (const file of files) {
        if (opts.signal && opts.signal.aborted) {
            cancelled = true;
            break;
        }
        if (matches.length >= maxResults) {
            truncated = true;
            break;
        }

        let headerCharName = nameOf(null, file.charDir, file.groupName);
        await streamChatJsonl(file.fullPath, (msg, header) => {
            if (header) headerCharName = nameOf(header, file.charDir, file.groupName);
            scannedMessages++;
            if (msg.isSystem && !includeSystem) return true;
            if (speaker === 'user' && !msg.isUser) return true;
            if (speaker === 'char' && msg.isUser) return true;

            const hit = compiled.find(msg.text);
            if (hit) {
                const sn = makeSnippet(msg.text, hit.index, hit.length);
                matches.push({
                    chatRelPath: file.relPath,
                    chatKind: file.kind,
                    charDir: file.charDir,
                    characterName: headerCharName,
                    chatName: file.chatName,
                    mesId: msg.mesId,
                    mark: markOf(msg),
                    speakerName: msg.name || (msg.isUser ? 'You' : headerCharName),
                    isUser: msg.isUser,
                    isHidden: msg.isHidden,
                    sendDate: msg.sendDate,
                    swipeIndex: null,
                    snippet: { before: sn.before, match: sn.match, after: sn.after },
                });
                if (matches.length >= maxResults) {
                    truncated = true;
                    return false;
                }
            }

            if (includeSwipes && Array.isArray(msg.swipes) && msg.swipes.length > 0) {
                for (let si = 0; si < msg.swipes.length; si++) {
                    const sw = msg.swipes[si];
                    if (sw === msg.text) continue;
                    const sh = compiled.find(sw);
                    if (!sh) continue;
                    const sn = makeSnippet(sw, sh.index, sh.length);
                    matches.push({
                        chatRelPath: file.relPath,
                        chatKind: file.kind,
                        charDir: file.charDir,
                        characterName: headerCharName,
                        chatName: file.chatName,
                        mesId: msg.mesId,
                        mark: markOf(msg),
                        speakerName: msg.name || (msg.isUser ? 'You' : headerCharName),
                        isUser: msg.isUser,
                        isHidden: msg.isHidden,
                        sendDate: msg.sendDate,
                        swipeIndex: si,
                        snippet: { before: sn.before, match: sn.match, after: sn.after },
                    });
                    if (matches.length >= maxResults) {
                        truncated = true;
                        return false;
                    }
                }
            }

            return true;
        }, { signal: opts.signal });

        scannedChats++;
        if (typeof opts.onProgress === 'function') {
            opts.onProgress({ scannedChats, totalChats, matchCount: matches.length });
        }
    }

    if (opts.signal && opts.signal.aborted) cancelled = true;

    return {
        ok: true,
        matches,
        stats: {
            scannedChats,
            totalChats,
            scannedMessages,
            matchCount: matches.length,
            truncated,
            cancelled,
            durationMs: Date.now() - t0,
        },
    };
}

module.exports = {
    compileMatcher,
    makeSnippet,
    searchAllChats,
};
