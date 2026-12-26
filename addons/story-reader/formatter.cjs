'use strict';

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeXml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function cleanMessageText(text, opts = {}) {
    let out = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    if (opts.stripThinking !== false) {
        out = out.replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '');
        out = out.replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '');
    }

    if (opts.stripOoc) {
        out = out
            .split('\n')
            .filter(line => {
                const t = line.trim();
                if (/^\(\([\s\S]*\)\)$/.test(t)) return false;
                if (/^\[OOC\b[\s\S]*\]$/i.test(t)) return false;
                return true;
            })
            .join('\n');
    }

    out = out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return out;
}

function renderInlineMarkup(rawLine) {
    // Escape FIRST so no raw HTML can ever survive into Reader / HTML / EPUB output
    let safe = escapeHtml(rawLine);
    safe = safe.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    safe = safe.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
    return safe;
}

function textToHtmlParagraphs(cleanText) {
    if (!cleanText) return '';
    return cleanText
        .split(/\n{2,}/)
        .map(block => block.trim())
        .filter(Boolean)
        .map(block => `<p>${block.split('\n').map(renderInlineMarkup).join('<br />')}</p>`)
        .join('\n');
}

function formatStoryMessages(messages, opts = {}) {
    const includeSystem = Boolean(opts.includeSystem);
    const out = [];
    for (const m of Array.isArray(messages) ? messages : []) {
        if (!m) continue;
        if (m.isSystem && !includeSystem) continue;
        const cleaned = cleanMessageText(m.text, opts);
        if (!cleaned) continue;
        out.push({
            mesId: Number(m.mesId) || 0,
            name: String(m.name || (m.isUser ? 'You' : 'Character')),
            isUser: Boolean(m.isUser),
            isSystem: Boolean(m.isSystem),
            sendDate: String(m.sendDate || ''),
            text: cleaned,
            html: textToHtmlParagraphs(cleaned),
        });
    }
    return out;
}

function splitIntoChapters(formattedMessages, opts = {}) {
    const msgs = Array.isArray(formattedMessages) ? formattedMessages : [];
    if (msgs.length === 0) return [];

    const bookmarkSet = new Set(
        Array.isArray(opts.bookmarkMesIds) ? opts.bookmarkMesIds.map(Number) : []
    );
    const bookmarkTitles = opts.bookmarkTitles && typeof opts.bookmarkTitles === 'object'
        ? opts.bookmarkTitles
        : {};

    if (opts.splitByBookmarks && bookmarkSet.size > 0) {
        const chapters = [];
        let cur = [];
        let curTitle = 'Chapter 1';
        for (let i = 0; i < msgs.length; i++) {
            const m = msgs[i];
            if (i > 0 && bookmarkSet.has(m.mesId)) {
                if (cur.length > 0) {
                    chapters.push({ index: chapters.length + 1, title: curTitle, messages: cur });
                    cur = [];
                }
                const note = String(bookmarkTitles[m.mesId] || '').trim();
                curTitle = note || `Chapter ${chapters.length + 2}`;
            } else if (i === 0 && bookmarkSet.has(m.mesId)) {
                const note = String(bookmarkTitles[m.mesId] || '').trim();
                if (note) curTitle = note;
            }
            cur.push(m);
        }
        if (cur.length > 0) {
            chapters.push({ index: chapters.length + 1, title: curTitle, messages: cur });
        }
        return chapters;
    }

    const size = Math.max(5, Math.min(500, Number(opts.chapterSize) || 40));
    const chapters = [];
    for (let i = 0; i < msgs.length; i += size) {
        chapters.push({
            index: chapters.length + 1,
            title: `Chapter ${chapters.length + 1}`,
            messages: msgs.slice(i, i + size),
        });
    }
    return chapters;
}

module.exports = {
    escapeHtml,
    escapeXml,
    cleanMessageText,
    renderInlineMarkup,
    textToHtmlParagraphs,
    formatStoryMessages,
    splitIntoChapters,
};
