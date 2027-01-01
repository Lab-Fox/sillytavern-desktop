// The page's texts in the launcher's language: main.cjs sends them (lang/<id>.json). English text is the key.
let dict = {};
export const tr = (key, vars) => String(dict[key] || key).replace(/\{(\w+)\}/g, (all, k) => (vars && k in vars ? String(vars[k]) : all));
// Takes the texts, and puts them into the page as it was written.
export function learn(d) {
    dict = d || {};
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walk.nextNode()) { const n = walk.currentNode, k = n.data.trim(); if (dict[k] && !n.parentElement.closest('script')) n.data = n.data.replace(k, () => dict[k]); }
    for (const a of ['placeholder', 'title', 'aria-label']) for (const e of document.querySelectorAll(`[${a}]`)) { const v = dict[e.getAttribute(a)]; if (v) e.setAttribute(a, v); }
}
