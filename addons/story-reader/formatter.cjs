'use strict';

// XML 1.0 forbids these, and one of them makes a whole EPUB unreadable.
function plain(str) {
    return String(str ?? '').toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '');
}

function escapeHtml(str) {
    return plain(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeXml(str) {
    return escapeHtml(str).replace(/&#39;/g, '&apos;');
}

// HTML that cards and presets put into messages. Only real tag names: "<3" and
// "<Name>" are part of the story.
const TAGS = 'a|abbr|address|article|aside|audio|b|big|blockquote|body|br|button|center|cite|code|dd|del|details|dfn|div|dl|dt|em|figcaption|figure|font|footer|form|h[1-6]|head|header|hr|html|i|iframe|img|input|ins|kbd|label|li|link|main|mark|meta|nav|ol|option|p|pre|q|rp|rt|ruby|s|samp|section|select|small|source|span|strike|strong|sub|summary|sup|svg|path|table|tbody|td|textarea|tfoot|th|thead|title|tr|tt|u|ul|video|wbr';
const ATTRS = '(?:\\s+(?:"[^"]*"|\'[^\']*\'|[^"\'<>])*)?';
const tag = (names, close = '/?') => new RegExp(`<${close}(?:${names})${ATTRS}\\s*/?>`, 'gi');
const LINE_TAG = tag('br|hr');
const ITEM_TAG = tag('li', '');
const BLOCK_TAG = tag('address|article|aside|blockquote|body|center|dd|details|div|dl|dt|figcaption|figure|footer|form|h[1-6]|header|html|li|main|nav|ol|p|pre|section|summary|table|tbody|tfoot|thead|title|tr|ul');
const CELL_TAG = tag('td|th', '');
const BOLD_TAG = /<(b|strong)>([^<>*\n]+)<\/\1>/gi;
const ITALIC_TAG = /<(i|em)>([^<>*\n]+)<\/\1>/gi;
const ANY_TAG = tag(TAGS);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', times: '×', shy: '' };

function decodeEntities(str) {
    return str.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (all, dec, hex, name) => {
        if (name) return Object.hasOwn(ENTITIES, name.toLowerCase()) ? ENTITIES[name.toLowerCase()] : all;
        const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    });
}

// The words of a message without the page around them.
function htmlToText(text) {
    if (!/[<&]/.test(text)) return text;
    return decodeEntities(text
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
        .replace(BOLD_TAG, '**$2**')
        .replace(ITALIC_TAG, '*$2*')
        .replace(LINE_TAG, '\n')
        .replace(ITEM_TAG, '\n• ')
        .replace(CELL_TAG, ' ')
        .replace(BLOCK_TAG, '\n')
        .replace(ANY_TAG, ''));
}

function cleanMessageText(text, opts = {}) {
    let out = String(text ?? '').replace(/\r\n?/g, '\n');

    if (opts.stripThinking !== false) {
        out = out.replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '');
        out = out.replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '');
    }

    out = htmlToText(out)
        .replace(/!\[[^\][\n]{0,400}\]\([^()\n]{0,2000}\)/g, '') // pictures
        .replace(/\[([^\][\n]{1,400})\]\(https?:[^()\s]{0,2000}\)/g, '$1') // links
        .replace(/^[ \t]*(?:`{3,}|~{3,})[ \t]*[\w+#.-]{0,20}[ \t]*$/gm, '') // the marks around code
        .replace(/`{3,}/g, ''); // (a status line in them is part of the message)

    if (opts.stripOoc) {
        // ((…)), (OOC: …), [OOC: …], also over several lines of one paragraph, and OOC: … to the end of the line.
        const rest = '(?:(?!\\n[ \\t]*\\n)[\\s\\S]){0,4000}?';
        out = out
            .replace(new RegExp(`^[ \\t]*\\(\\(${rest}\\)\\)[ \\t]*$`, 'gm'), '')
            .replace(new RegExp(`^[ \\t]*\\(OOC\\b${rest}\\)[ \\t]*$`, 'gim'), '')
            .replace(new RegExp(`^[ \\t]*\\[OOC\\b${rest}\\][ \\t]*$`, 'gim'), '')
            .replace(/^[ \t]*OOC[ \t]*:.*$/gim, '');
    }

    return out.split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// **bold** and *italic*. What is opened last is closed first, so the tags always
// nest (an EPUB with <em><strong></em></strong> can't be opened); stars without a
// partner stay stars.
function renderInlineMarkup(rawLine) {
    const parts = escapeHtml(rawLine).split(/(\*+)/); // escaped FIRST: no raw HTML gets through
    const out = [parts[0]];
    const open = []; // { at, stars }: marks without a partner so far, and their place in out
    for (let i = 1; i < parts.length; i += 2) {
        const before = parts[i - 1], after = parts[i + 1];
        const canClose = before !== '' && !/\s$/.test(before);
        const canOpen = after !== '' && !/^\s/.test(after);
        let stars = parts[i].length;
        while (stars && canClose && open.length && open[open.length - 1].stars <= stars) {
            const { at, stars: n } = open.pop();
            out[at] = n === 2 ? '<strong>' : '<em>';
            out.push(n === 2 ? '</strong>' : '</em>');
            stars -= n;
        }
        while (stars && canOpen && stars <= 3) {
            const n = stars >= 2 ? 2 : 1;
            open.push({ at: out.push('*'.repeat(n)) - 1, stars: n });
            stars -= n;
        }
        out.push('*'.repeat(stars), after);
    }
    return out.join('');
}

function textToHtmlParagraphs(cleanText) {
    if (!cleanText) return '';
    // Headings are lines of their own; the lines between them belong together (*over two lines*).
    const paragraph = block => {
        const parts = [];
        for (const raw of block.split('\n')) {
            const head = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(raw);
            if (head) parts.push({ html: `<strong>${renderInlineMarkup(head[1].replace(/\*\*/g, ''))}</strong>` });
            else if (parts.at(-1)?.lines) parts.at(-1).lines.push(raw);
            else parts.push({ lines: [raw] });
        }
        return parts.map(p => p.html || renderInlineMarkup(p.lines.join('\n')).replace(/\n/g, '<br />')).join('<br />');
    };
    return cleanText
        .split(/\n{2,}/)
        .map(block => block.trim())
        .filter(Boolean)
        .map(block => (/^(?:[-*_][ \t]*){3,}$/.test(block) ? '<hr />' : `<p>${paragraph(block)}</p>`))
        .join('\n');
}

// includeHidden: messages taken out of the AI's sight with /hide. They are part
// of the story, so they are in unless told otherwise.
function formatStoryMessages(messages, opts = {}) {
    const includeSystem = Boolean(opts.includeSystem);
    const includeHidden = opts.includeHidden !== false;
    const out = [];
    for (const m of Array.isArray(messages) ? messages : []) {
        if (!m) continue;
        if (m.isSystem && !includeSystem) continue;
        if (m.isHidden && !includeHidden) continue;
        const cleaned = cleanMessageText(m.text, opts);
        if (!cleaned) continue;
        out.push({
            mesId: Number(m.mesId) || 0,
            name: String(m.name || (m.isUser ? 'You' : 'Character')),
            isUser: Boolean(m.isUser),
            isSystem: Boolean(m.isSystem),
            isHidden: Boolean(m.isHidden),
            mark: m.mark || '',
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

    const marks = [...new Set(Array.isArray(opts.bookmarkMesIds) ? opts.bookmarkMesIds.map(Number) : [])].sort((a, b) => a - b);
    const bookmarkTitles = opts.bookmarkTitles && typeof opts.bookmarkTitles === 'object'
        ? opts.bookmarkTitles
        : {};

    if (opts.splitByBookmarks && marks.length > 0) {
        const chapters = [];
        let next = 0;
        for (const m of msgs) {
            // The bookmarked message itself can be left out (hidden, only thoughts):
            // then its chapter starts at the message after it.
            let mark = null;
            while (next < marks.length && marks[next] <= m.mesId) mark = marks[next++];
            if (mark !== null || chapters.length === 0) {
                const note = mark === null ? '' : String(bookmarkTitles[mark] || '').trim();
                chapters.push({ index: chapters.length + 1, title: note || `Chapter ${chapters.length + 1}`, messages: [] });
            }
            chapters[chapters.length - 1].messages.push(m);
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
