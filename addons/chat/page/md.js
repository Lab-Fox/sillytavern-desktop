// Markdown of an answer while it comes in. The parser is streaming-markdown (MIT, smd.js). It makes a fixed set of elements and
// puts words in as text, never as HTML. Here: no pictures from outside (they become links), only web and mail links, and code
// blocks with a Copy button.
import * as smd from './smd.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const fine = url => { try { return /^(https?|mailto):$/.test(new URL(url).protocol); } catch { return false; } };

export function writer(root) {
    const r = smd.default_renderer(root), { add_token, set_attr } = r;
    r.add_token = (data, type) => {
        add_token(data, type === smd.IMAGE ? smd.LINK : type);
        if (type === smd.CODE_FENCE || type === smd.CODE_BLOCK) {
            const pre = data.nodes[data.index].parentElement, box = el('div', 'code'), head = el('div', 'head'), copy = el('button', 'copy', 'Copy');
            copy.type = 'button'; head.append(el('span'), copy); pre.before(box); box.append(head, pre);
        }
    };
    r.set_attr = (data, type, value) => {
        const node = data.nodes[data.index];
        if (type === smd.HREF || type === smd.SRC) { if (fine(value)) { node.setAttribute('href', value); node.title = value; } return; }
        if (type === smd.LANG) { const s = node.closest('.code')?.querySelector('.head span'); if (s) s.textContent = String(value).split(/\s/)[0].slice(0, 30); return; }
        set_attr(data, type, value);
    };
    const p = smd.parser(r, { math: false });
    return { write: text => smd.parser_write(p, text), end: () => smd.parser_end(p) };
}
