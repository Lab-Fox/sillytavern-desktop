'use strict';

const crypto = require('crypto');
const formatter = require('./formatter.cjs');
const zip = require('./zip.cjs');

const RESERVED_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function safeExportFilename(title, ext) {
    const cleanExt = String(ext || '.md').startsWith('.') ? String(ext || '.md') : `.${ext}`;
    let base = String(title || 'story')
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/\.+$/g, '')
        .slice(0, 80)
        .trim();
    if (!base || RESERVED_WIN.test(base)) base = 'story';
    return `${base}${cleanExt}`;
}

function buildTitle(meta) {
    const t = String(meta?.title || meta?.chatName || meta?.characterName || 'Story').trim();
    return t || 'Story';
}

function buildAuthor(meta) {
    const a = String(meta?.author || meta?.characterName || 'SillyTavern').trim();
    return a || 'SillyTavern';
}

function exportMarkdown(meta, formattedMessages, opts = {}) {
    const title = buildTitle(meta);
    const author = buildAuthor(meta);
    const showSpeakers = opts.showSpeakers !== false;
    const showDates = Boolean(opts.showDates);
    const chapters = formatter.splitIntoChapters(formattedMessages, opts);

    const lines = [
        `# ${title}`,
        '',
        `*${author} · ${formattedMessages.length} messages · ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}*`,
        '',
    ];

    for (const ch of chapters) {
        lines.push(`## ${ch.title}`, '');
        for (const m of ch.messages) {
            if (showSpeakers) {
                const stamp = showDates && m.sendDate ? ` (${m.sendDate})` : '';
                lines.push(`### ${m.name}${stamp}`, '');
            }
            lines.push(m.text, '', '---', '');
        }
    }

    return {
        ok: true,
        content: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n',
        filename: safeExportFilename(title, '.md'),
        chapterCount: chapters.length,
        messageCount: formattedMessages.length,
    };
}

function exportHtml(meta, formattedMessages, opts = {}) {
    const title = buildTitle(meta);
    const author = buildAuthor(meta);
    const showSpeakers = opts.showSpeakers !== false;
    const showDates = Boolean(opts.showDates);
    const chapters = formatter.splitIntoChapters(formattedMessages, opts);

    const tocHtml = chapters.length > 1
        ? `<nav class="toc"><h2>Chapters</h2><ol>${chapters.map(ch => `<li><a href="#ch-${ch.index}">${formatter.escapeHtml(ch.title)}</a></li>`).join('')}</ol></nav>`
        : '';

    const chaptersHtml = chapters.map(ch => {
        const msgsHtml = ch.messages.map(m => {
            const cls = m.isUser ? 'msg user' : 'msg char';
            const dateHtml = showDates && m.sendDate ? `<span class="date">${formatter.escapeHtml(m.sendDate)}</span>` : '';
            const headHtml = showSpeakers ? `<div class="speaker">${formatter.escapeHtml(m.name)}${dateHtml}</div>` : '';
            return `<article class="${cls}">${headHtml}<div class="body">${m.html}</div></article>`;
        }).join('\n');
        return `<section class="chapter" id="ch-${ch.index}"><h2>${formatter.escapeHtml(ch.title)}</h2>\n${msgsHtml}\n</section>`;
    }).join('\n');

    const content = `<!DOCTYPE html>
<html lang="en" data-theme="sepia">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${formatter.escapeHtml(title)}</title>
<style>
  :root { --bg:#f4efe4; --fg:#2b2620; --muted:#74695c; --card:#faf6ee; --border:#ddd3c3; --accent:#7c4d25; }
  html[data-theme="light"] { --bg:#ffffff; --fg:#1e2024; --muted:#666d78; --card:#f6f7f9; --border:#e0e3e8; --accent:#2d5aa0; }
  html[data-theme="dark"] { --bg:#16171b; --fg:#e4e6ed; --muted:#959cb0; --card:#1f2128; --border:#303442; --accent:#7aaef9; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 17px/1.7 Georgia, "Times New Roman", serif; }
  .wrap { max-width: 740px; margin: 0 auto; padding: 32px 20px 64px; }
  header { border-bottom: 1px solid var(--border); padding-bottom: 18px; margin-bottom: 24px; }
  h1 { margin: 0 0 6px; font-size: 30px; line-height: 1.2; }
  .meta { color: var(--muted); font: 13px/1.4 system-ui, sans-serif; }
  .themes { margin-top: 12px; display: flex; gap: 8px; }
  .themes button { font: 12px system-ui, sans-serif; padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border); background: var(--card); color: var(--fg); cursor: pointer; }
  .themes button:hover { border-color: var(--accent); }
  .toc { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 12px 18px; margin-bottom: 28px; font-family: system-ui, sans-serif; font-size: 14px; }
  .toc h2 { margin: 0 0 8px; font-size: 14px; }
  .toc a { color: var(--accent); text-decoration: none; }
  .chapter h2 { margin: 36px 0 16px; padding-bottom: 6px; border-bottom: 1px solid var(--border); font-size: 22px; }
  .msg { margin: 0 0 22px; }
  .msg.user { border-left: 3px solid var(--accent); padding-left: 14px; }
  .speaker { font: 600 13px/1.3 system-ui, sans-serif; color: var(--accent); margin-bottom: 4px; display: flex; gap: 10px; align-items: baseline; }
  .date { font-weight: 400; font-size: 11px; color: var(--muted); }
  .body p { margin: 0 0 12px; }
  .body p:last-child { margin-bottom: 0; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>${formatter.escapeHtml(title)}</h1>
    <div class="meta">${formatter.escapeHtml(author)} · ${formattedMessages.length} messages · ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}</div>
    <div class="themes">
      <button type="button" onclick="document.documentElement.dataset.theme='light'">Light</button>
      <button type="button" onclick="document.documentElement.dataset.theme='sepia'">Sepia</button>
      <button type="button" onclick="document.documentElement.dataset.theme='dark'">Dark</button>
    </div>
  </header>
  ${tocHtml}
  ${chaptersHtml}
</div>
</body>
</html>
`;

    return {
        ok: true,
        content,
        filename: safeExportFilename(title, '.html'),
        chapterCount: chapters.length,
        messageCount: formattedMessages.length,
    };
}

function htmlToXhtml(html) {
    // Convert HTML entity &#39; to XML-safe &apos;
    return String(html || '').replace(/&#39;/g, '&apos;');
}

function exportEpub(meta, formattedMessages, opts = {}) {
    const title = buildTitle(meta);
    const author = buildAuthor(meta);
    const showSpeakers = opts.showSpeakers !== false;
    const showDates = Boolean(opts.showDates);
    const chapters = formatter.splitIntoChapters(formattedMessages, opts);
    const bookUuid = `urn:uuid:${crypto.randomUUID()}`;
    const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    const pad = n => String(n).padStart(3, '0');

    const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

    const styleCss = `body { font-family: Georgia, serif; line-height: 1.65; margin: 1.2em; }
h1, h2 { line-height: 1.25; }
.msg { margin: 0 0 1.2em 0; }
.msg.user { border-left: 3px solid #7c4d25; padding-left: 0.8em; }
.speaker { font-family: sans-serif; font-weight: bold; font-size: 0.85em; margin-bottom: 0.25em; }
.date { font-weight: normal; font-size: 0.85em; color: #666; margin-left: 0.5em; }
p { margin: 0 0 0.7em 0; }`;

    const chapterEntries = chapters.map(ch => {
        const href = `chapter-${pad(ch.index)}.xhtml`;
        const id = `ch${pad(ch.index)}`;
        const bodyHtml = ch.messages.map(m => {
            const cls = m.isUser ? 'msg user' : 'msg char';
            const dateXml = showDates && m.sendDate ? `<span class="date">${formatter.escapeXml(m.sendDate)}</span>` : '';
            const headXml = showSpeakers ? `<div class="speaker">${formatter.escapeXml(m.name)}${dateXml}</div>` : '';
            return `<div class="${cls}">${headXml}<div class="body">${htmlToXhtml(m.html)}</div></div>`;
        }).join('\n');

        const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${formatter.escapeXml(ch.title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1>${formatter.escapeXml(ch.title)}</h1>
  ${bodyHtml}
</body>
</html>`;
        return { id, href, title: ch.title, index: ch.index, xhtml };
    });

    const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      ${chapterEntries.map(c => `<li><a href="${c.href}">${formatter.escapeXml(c.title)}</a></li>`).join('\n      ')}
    </ol>
  </nav>
</body>
</html>`;

    const tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookUuid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${formatter.escapeXml(title)}</text></docTitle>
  <navMap>
    ${chapterEntries.map(c => `<navPoint id="np-${c.index}" playOrder="${c.index}"><navLabel><text>${formatter.escapeXml(c.title)}</text></navLabel><content src="${c.href}"/></navPoint>`).join('\n    ')}
  </navMap>
</ncx>`;

    const contentOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${bookUuid}</dc:identifier>
    <dc:title>${formatter.escapeXml(title)}</dc:title>
    <dc:creator>${formatter.escapeXml(author)}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
    ${chapterEntries.map(c => `<item id="${c.id}" href="${c.href}" media-type="application/xhtml+xml"/>`).join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${chapterEntries.map(c => `<itemref idref="${c.id}"/>`).join('\n    ')}
  </spine>
</package>`;

    // Per EPUB 3 spec: mimetype MUST be entry 0, uncompressed (STORE), with zero extra field
    const entries = [
        { name: 'mimetype', data: 'application/epub+zip', store: true },
        { name: 'META-INF/container.xml', data: containerXml },
        { name: 'OEBPS/content.opf', data: contentOpf },
        { name: 'OEBPS/nav.xhtml', data: navXhtml },
        { name: 'OEBPS/toc.ncx', data: tocNcx },
        { name: 'OEBPS/style.css', data: styleCss },
        ...chapterEntries.map(c => ({ name: `OEBPS/${c.href}`, data: c.xhtml })),
    ];

    const buffer = zip.buildZipBuffer(entries);
    return {
        ok: true,
        buffer,
        bytes: buffer.length,
        filename: safeExportFilename(title, '.epub'),
        chapterCount: chapters.length,
        messageCount: formattedMessages.length,
    };
}

module.exports = {
    safeExportFilename,
    exportMarkdown,
    exportHtml,
    exportEpub,
};
