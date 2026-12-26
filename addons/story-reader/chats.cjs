'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const crypto = require('crypto');

function resolveChatDirs(stFolder) {
    if (!stFolder) return { userDir: null, charChatsDir: null, groupChatsDir: null, allowed: [] };
    const userDir = path.join(stFolder, 'data', 'default-user');
    const charChatsDir = path.join(userDir, 'chats');
    const groupChatsDir = path.join(userDir, 'group chats');
    const allowed = [];
    if (fs.existsSync(charChatsDir)) allowed.push(path.resolve(charChatsDir));
    if (fs.existsSync(groupChatsDir)) allowed.push(path.resolve(groupChatsDir));
    return { userDir, charChatsDir, groupChatsDir, allowed };
}

function isPathInsideDirs(targetPath, allowedDirs) {
    if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) return null;
    const full = path.resolve(targetPath);
    for (const baseRaw of Array.isArray(allowedDirs) ? allowedDirs : []) {
        if (!baseRaw) continue;
        const base = path.resolve(baseRaw);
        const prefix = base.endsWith(path.sep) ? base : base + path.sep;
        if (full.toLowerCase().startsWith(prefix.toLowerCase())) return full;
    }
    return null;
}

// SillyTavern writes "unused" as the character's name into every chat it saves.
function nameOf(header, charDir, groupName) {
    const said = String(header?.character_name || '').trim();
    return groupName || (said && said !== 'unused' ? said : '') || charDir || 'Group Chat';
}

// chat name -> name of its group
function groupNames(stFolder) {
    const out = new Map();
    const dir = path.join(stFolder || '', 'data', 'default-user', 'groups');
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch { /* no groups */ }
    for (const f of files) {
        try {
            const g = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            for (const c of Array.isArray(g.chats) ? g.chats : []) out.set(String(c), String(g.name || ''));
        } catch { /* damaged: without a name */ }
    }
    return out;
}

// What a message is known by when its number has changed: when it was written, and its text.
function markOf(msg) {
    return `${msg.sendDate}|${crypto.createHash('sha1').update(msg.text).digest('hex').slice(0, 10)}`;
}

// The message a bookmark or search result means, in the chat as it is now.
// sure: false when it can only be guessed by the number.
function locate(messages, mesId, mark) {
    const at = messages[mesId];
    if (!mark) return at ? { mesId, sure: true } : null;
    if (at && markOf(at) === mark) return { mesId, sure: true };
    const exact = messages.findIndex(m => markOf(m) === mark);
    if (exact >= 0) return { mesId: exact, sure: true };
    // Edited since: the same time, other words.
    const time = mark.slice(0, mark.lastIndexOf('|'));
    const same = time ? messages.filter(m => m.sendDate === time) : [];
    if (same.length === 1) return { mesId: same[0].mesId, sure: true };
    return at ? { mesId, sure: false } : null;
}

function listAllChatFiles(stFolder) {
    const { charChatsDir, groupChatsDir } = resolveChatDirs(stFolder);
    const out = [];

    if (charChatsDir && fs.existsSync(charChatsDir)) {
        for (const charEntry of fs.readdirSync(charChatsDir, { withFileTypes: true })) {
            if (!charEntry.isDirectory()) continue;
            const dirPath = path.join(charChatsDir, charEntry.name);
            let files;
            try {
                files = fs.readdirSync(dirPath, { withFileTypes: true });
            } catch {
                continue;
            }
            for (const f of files) {
                if (!f.isFile() || path.extname(f.name).toLowerCase() !== '.jsonl') continue;
                const fullPath = path.join(dirPath, f.name);
                let stat;
                try {
                    stat = fs.statSync(fullPath);
                } catch {
                    continue;
                }
                const chatName = f.name.replace(/\.jsonl$/i, '');
                out.push({
                    kind: 'character',
                    charDir: charEntry.name,
                    chatFile: f.name,
                    chatName,
                    relPath: `chats/${charEntry.name}/${f.name}`,
                    fullPath,
                    size: stat.size,
                    mtimeMs: stat.mtimeMs,
                });
            }
        }
    }

    if (groupChatsDir && fs.existsSync(groupChatsDir)) {
        const names = groupNames(stFolder);
        let files = [];
        try {
            files = fs.readdirSync(groupChatsDir, { withFileTypes: true });
        } catch {
            files = [];
        }
        for (const f of files) {
            if (!f.isFile() || path.extname(f.name).toLowerCase() !== '.jsonl') continue;
            const fullPath = path.join(groupChatsDir, f.name);
            let stat;
            try {
                stat = fs.statSync(fullPath);
            } catch {
                continue;
            }
            const chatName = f.name.replace(/\.jsonl$/i, '');
            out.push({
                kind: 'group',
                groupName: names.get(chatName) || '',
                charDir: '',
                chatFile: f.name,
                chatName,
                relPath: `group chats/${f.name}`,
                fullPath,
                size: stat.size,
                mtimeMs: stat.mtimeMs,
            });
        }
    }

    out.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return out;
}

function isHeaderRecord(obj) {
    if (!obj || typeof obj !== 'object') return false;
    if (typeof obj.mes === 'string') return false;
    return (
        Object.prototype.hasOwnProperty.call(obj, 'user_name') ||
        Object.prototype.hasOwnProperty.call(obj, 'character_name') ||
        Object.prototype.hasOwnProperty.call(obj, 'chat_metadata') ||
        Object.prototype.hasOwnProperty.call(obj, 'create_date')
    );
}

// SillyTavern marks its own messages (help, comments) and those taken out of the
// AI's sight with /hide the same way; only its own ones have a type.
const TYPES_OF_THE_STORY = new Set(['', 'narrator', 'assistant_message']);
function kindOf(obj) {
    if (!obj.is_system) return { isSystem: false, isHidden: false };
    const own = obj.name === 'SillyTavern System' || !TYPES_OF_THE_STORY.has(String(obj.extra?.type || ''));
    return { isSystem: own, isHidden: !own };
}

async function streamChatJsonl(filePath, onMessage, opts = {}) {
    if (!filePath || !fs.existsSync(filePath)) {
        return { ok: false, error: 'Chat file not found.', header: null, count: 0, skippedLines: 0 };
    }

    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

    let lineIndex = 0;
    let mesId = 0;
    let header = null;
    let skippedLines = 0;
    let stopped = false;

    try {
        for await (const line of rl) {
            if (opts.signal && opts.signal.aborted) {
                stopped = true;
                break;
            }
            const trimmed = line.trim();
            if (!trimmed) {
                lineIndex++;
                continue;
            }
            let obj;
            try {
                obj = JSON.parse(trimmed);
            } catch {
                skippedLines++;
                lineIndex++;
                continue;
            }

            if (lineIndex === 0 && isHeaderRecord(obj)) {
                header = obj;
                lineIndex++;
                continue;
            }

            const msg = {
                mesId,
                name: String(obj.name || ''),
                isUser: Boolean(obj.is_user),
                ...kindOf(obj),
                sendDate: String(obj.send_date || ''),
                text: typeof obj.mes === 'string' ? obj.mes : '',
                swipes: Array.isArray(obj.swipes) ? obj.swipes.map(s => (typeof s === 'string' ? s : '')) : [],
            };
            mesId++;
            lineIndex++;

            if (typeof onMessage === 'function') {
                const keepGoing = onMessage(msg, header);
                if (keepGoing === false) {
                    stopped = true;
                    break;
                }
            }
        }
    } finally {
        rl.close();
        stream.destroy();
    }

    return { ok: true, header, count: mesId, skippedLines, stopped };
}

async function readChatJsonl(filePath, opts = {}) {
    const messages = [];
    const maxMessages = Number.isFinite(Number(opts.maxMessages)) && Number(opts.maxMessages) > 0
        ? Number(opts.maxMessages)
        : Infinity;

    const res = await streamChatJsonl(filePath, msg => {
        messages.push(msg);
        if (messages.length >= maxMessages) return false;
        return true;
    }, opts);

    if (!res.ok) return { ...res, messages: [] };
    return {
        ok: true,
        header: res.header,
        messages,
        count: res.count,
        skippedLines: res.skippedLines,
        truncated: res.stopped && messages.length >= maxMessages,
    };
}

module.exports = {
    nameOf,
    groupNames,
    markOf,
    locate,
    resolveChatDirs,
    isPathInsideDirs,
    listAllChatFiles,
    streamChatJsonl,
    readChatJsonl,
};
