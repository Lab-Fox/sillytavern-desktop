// A chat as a Markdown file: what is shown, without the thinking.
'use strict';
const { tr } = require('./words.cjs');
const day = at => new Date(at).toLocaleString('sv-SE').slice(0, 16);
const nameOf = title => `${String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || tr('Chat')}.md`;
function markdown(c) {
    const out = [`# ${c.title}`, `${day(c.made)}`];
    if (c.instructions) out.push(`> ${tr('Instructions')}: ${c.instructions.replace(/\n/g, '\n> ')}`);
    for (const m of c.messages) {
        if (!m.text && !m.files?.length) continue;
        out.push(m.role === 'user' ? `## ${tr('You')}` : `## ${m.model || 'AI'}`);
        if (m.files?.length) out.push(m.files.map(f => `*${f.kind === 'picture' ? tr('Picture') : tr('File')}: ${f.name}*`).join('  \n'));
        if (m.text) out.push(m.text.trim());
        if (m.sources?.length) out.push(m.sources.map((s, i) => `${i + 1}. [${s.title.replace(/[[\]]/g, '')}](${s.url})`).join('\n'));
    }
    return `${out.join('\n\n')}\n`;
}
module.exports = { markdown, nameOf };
