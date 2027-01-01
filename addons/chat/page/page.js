// The page of the add-on Chat (addons/chat/main.cjs answers its calls). Everything from a service or a file is shown as text.
import { writer } from './md.js';
import { readFile } from './files.js';
import { tr, learn } from './words.js';

const P = window.desktopPage, $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('class', 'i'); u.setAttribute('href', `#i-${name}`); s.append(u); return s; };
const tool = (name, label, fn) => { const b = el('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.append(icon(name)); b.addEventListener('click', fn); return b; };
let conns = { list: [], id: null }, chats = [], busy = new Set();
let open = null;    // id of the chat that is shown, null: a new one
let live = null;    // the answer that is coming in: { chat, text, think, started, thinkMs, ui }
let opening = 0;
let instr = { all: '', one: '' }, files = []; // of the chat that is shown

const conn = () => conns.list.find(c => c.id === conns.id) || null;
function problem(e) { $('problem').textContent = e ? String(e.message || e) : ''; $('problem').hidden = !e; }
const tryIt = async fn => { problem(null); try { return await fn(); } catch (e) { problem(e); } };

// ---- the list of chats ----
function dayOf(at) {
    const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), now = new Date(), d = new Date(at), ago = Math.round((day(now) - day(d)) / 86400000);
    return ago <= 0 ? tr('Today') : ago === 1 ? tr('Yesterday') : ago < 7 ? tr('Last 7 days') : d.toLocaleDateString(document.documentElement.lang || 'en', { month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
function drawList() {
    if ($('list').querySelector('input')) return; // (a name is being typed)
    if ($('search').value.trim()) { drawFound(); return; }
    const out = []; let last = '';
    for (const c of chats) {
        const day = dayOf(c.changed); if (day !== last) { out.push(el('h3', null, day)); last = day; }
        const row = el('div', `chat${c.id === open ? ' on' : ''}${busy.has(c.id) ? ' busy' : ''}`), name = el('button', 'name', c.title), tools = el('span', 'tools');
        row.dataset.id = c.id; name.type = 'button'; name.title = c.title; if (c.id === open) name.setAttribute('aria-current', 'true');
        name.addEventListener('click', () => show(c.id)); name.addEventListener('dblclick', () => rename(row, c));
        name.addEventListener('keydown', e => { if (e.key === 'F2') rename(row, c); if (e.key === tr('Delete')) remove(c); });
        tools.append(tool('pencil', tr('Rename'), () => rename(row, c)), ...(canSave ? [tool('save', tr('Save as a file'), () => tryIt(async () => { const f = await P.invoke('save', c.id); if (f) toast(tr('Saved as {name}', { name: f })); }))] : []), tool('trash', tr('Delete'), () => remove(c)));
        row.append(name, tools); out.push(row);
    }
    const at = $('list').scrollTop; $('list').replaceChildren(...out); $('list').scrollTop = at;
}
let found = null, searching = 0, searchTimer = 0;
function drawFound() {
    if (!found) return;
    const out = found.map(c => {
        const row = el('div', `chat found${c.id === open ? ' on' : ''}`), name = el('button', 'name', c.title), go = () => show(c.id, { at: c.message, mark: $('search').value, focus: false });
        row.dataset.id = c.id; name.type = 'button'; name.title = c.title; name.addEventListener('click', go); row.append(name);
        if (c.near) { const n = el('div', 'near'); n.append(c.near[0], el('mark', null, c.near[1]), c.near[2]); n.addEventListener('click', go); row.append(n); }
        return row;
    });
    $('list').replaceChildren(...(out.length ? out : [el('p', 'none', tr('Nothing found.'))]));
}
async function search() {
    const q = $('search').value.trim(), job = ++searching;
    if (!q) { found = null; drawList(); return; }
    const l = await tryIt(() => P.invoke('search', q)); if (!l || job !== searching) return;
    found = l; drawFound();
}
$('search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, $('search').value.trim() ? 150 : 0); });
$('search').addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('search').value) { e.preventDefault(); $('search').value = ''; search(); }
    if ((e.key === 'Enter' && !e.isComposing) || e.key === 'ArrowDown') { e.preventDefault(); const b = $('list').querySelector('.name'); if (e.key === 'Enter') b?.click(); else b?.focus(); }
});
$('list').addEventListener('keydown', e => { if (!/^Arrow(Up|Down)$/.test(e.key) || !e.target.matches('.name')) return; e.preventDefault(); const l = [...$('list').querySelectorAll('.name')], i = l.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1); (l[i] || (i < 0 ? $('search') : null))?.focus(); });
addEventListener('keydown', e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.code === 'KeyF') { e.preventDefault(); $('search').focus(); $('search').select(); } });
// The words that were looked for, marked in a message (no change to its elements).
function markWords(box, words) {
    CSS.highlights.delete('found'); if (!box || !words) return;
    const w = words.trim().split(/\s+/).filter(Boolean).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (!w.length) return;
    const re = new RegExp(w.join('|'), 'giu'), l = [], walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) for (const m of walk.currentNode.data.matchAll(re)) { const r = new Range(); r.setStart(walk.currentNode, m.index); r.setEnd(walk.currentNode, m.index + m[0].length); l.push(r); }
    CSS.highlights.set('found', new Highlight(...l)); return l[0];
}
function rename(row, c) {
    const box = el('input'); box.type = 'text'; box.value = c.title; box.maxLength = 120; box.setAttribute('aria-label', tr('Name of the chat'));
    row.replaceChildren(box); box.focus(); box.select();
    let done = false;
    const end = async keep => { if (done) return; done = true; const t = box.value.trim(); box.remove(); if (keep && t && t !== c.title) await tryIt(async () => { chats = await P.invoke('rename', c.id, t); }); drawList(); };
    box.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); });
    box.addEventListener('blur', () => end(true));
}
let toastTimer = 0, canSave = false;
function toast(text, undo = null) { $('toastText').textContent = text; $('btnUndo').hidden = !undo; $('btnUndo').onclick = undo; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 12000 : 4000); }
async function remove(c) {
    await tryIt(async () => {
        chats = await P.invoke('remove', c.id); busy.delete(c.id);
        if (open === c.id) await show(null); else drawList();
        toast(tr('Chat deleted.'), () => tryIt(async () => { $('toast').hidden = true; chats = await P.invoke('bringBack', c.id); await show(c.id); }));
    });
}

// ---- the chat ----
const nearEnd = () => $('scroll').scrollHeight - $('scroll').scrollTop - $('scroll').clientHeight < 60;
const toEnd = () => { $('scroll').scrollTop = $('scroll').scrollHeight; $('btnDown').hidden = true; };
const seconds = ms => { const s = Math.max(1, Math.round(ms / 1000)); return s === 1 ? tr('1 second') : s < 90 ? tr('{n} seconds', { n: s }) : tr('{n} minutes', { n: Math.round(s / 60) }); };

function thinkBox() { const d = el('details', 'think'), s = el('summary', null, tr('Thinking…')), t = el('div'); d.append(s, t); d.hidden = true; return { d, s, t }; }
function aiShell() { const box = el('div', 'ai'), think = thinkBox(), body = el('div', 'body'); box.append(think.d, body); return { box, think, body }; }
// [1] in an answer with sources: a link to the first one. Not in code.
function cite(body, sources) {
    const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), l = []; while (walk.nextNode()) if (/[[【]\d/.test(walk.currentNode.data) && !walk.currentNode.parentElement.closest('pre, code, a')) l.push(walk.currentNode);
    for (const n of l) {
        const out = [];
        for (const part of n.data.split(/([[【]\d{1,2}(?:\s*,\s*\d{1,2})*[\]】])/)) {
            const nums = /^[[【][\d\s,]+[\]】]$/.test(part) ? part.match(/\d+/g).map(Number) : []; if (!nums.length || nums.some(x => !sources[x - 1])) { out.push(part); continue; }
            for (const x of nums) { const a = el('a', 'cite', `[${x}]`); a.setAttribute('href', sources[x - 1].url); a.title = sources[x - 1].title; out.push(a); }
        }
        n.replaceWith(...out);
    }
}
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
function sourceList(list) { const box = el('div', 'sources'); box.append(...list.map((s, i) => { const a = el('a', null, `${i + 1} ${hostOf(s.url)}`); a.setAttribute('href', s.url); a.title = `${s.title}\n${s.url}`; return a; })); return box; }
const count = n => n.toLocaleString(document.documentElement.lang || 'en'), money = n => `$${n >= 1 ? n.toFixed(2) : n >= 0.001 ? n.toFixed(3) : n.toFixed(5)}`;
function drawUsed(u) {
    const on = u && u.in + u.out > 0, cost = on && u.cost > 0 ? `, ${money(u.cost)}` : '';
    $('used').textContent = on ? tr('{n} tokens', { n: count(u.in + u.out) }) + cost : ''; $('used').title = on ? tr('This chat so far: {in} tokens sent, {out} written by the AI', { in: count(u.in), out: count(u.out) }) + cost : '';
}
function endOf(box, m, last) {
    if (m.sources?.length && m.text) box.append(sourceList(m.sources));
    if (m.error) box.append(el('p', 'note err', m.error));
    else if (m.stopped) box.append(el('p', 'note', tr('Stopped.')));
    else if (m.cut) box.append(el('p', 'note', tr('The answer stopped here because it reached the model\'s limit.')));
    const acts = el('div', 'acts');
    if (m.text) acts.append(copyTool(tr('Copy the answer'), m.text), tool('refresh', tr('Answer again'), () => again(m.id)));
    if (m.v) acts.append(versions(m));
    if (last && !m.text) acts.append(word('refresh', tr('Try again'), 'again', () => again(m.id)));
    else if (last && (m.cut || m.stopped || m.error)) acts.append(word('right', tr('Continue'), 'more', () => tryIt(() => P.invoke('more', open))));
    if (m.model) { const s = el('span', null, m.model); if (m.usage) s.title = tr('{in} tokens sent, {out} written', { in: count(m.usage.in), out: count(m.usage.out) }) + (m.usage.cost > 0 ? `, ${money(m.usage.cost)}` : ''); acts.append(s); }
    box.append(acts);
}
const word = (name, text, cls, fn) => { const b = el('button', cls); b.type = 'button'; b.append(icon(name), text); b.addEventListener('click', fn); return b; };
const copyTool = (label, text) => { const b = tool('copy', label, async () => { await tryIt(() => P.invoke('copy', text)); b.replaceChildren(icon('check')); setTimeout(() => b.replaceChildren(icon('copy')), 1200); }); return b; };
const again = id => tryIt(() => P.invoke('again', open, id));
function versions(m) {
    const box = el('span', 'versions'), to = id => tryIt(async () => { await P.invoke('version', open, id); await show(open, { at: id, keep: true, focus: false }); });
    const a = tool('left', tr('The version before'), () => to(m.v.prev)), b = tool('right', tr('The next version'), () => to(m.v.next)); a.disabled = !m.v.prev; b.disabled = !m.v.next;
    box.append(a, el('span', null, `${m.v.n} / ${m.v.of}`), b); return box;
}
// A file or a picture, in a message or above the box. off: what takes it away again.
function fileChip(f, chat, off) {
    const c = el('div', `file${f.kind === 'picture' ? ' pic' : ''}`); c.title = f.name;
    if (f.kind === 'picture') { const i = el('img'); i.alt = f.name; if (!off && f.w) { const part = Math.min(1, 220 / f.h, 400 / f.w); i.style.width = `${Math.max(16, Math.round(f.w * part))}px`; i.style.aspectRatio = `${f.w} / ${f.h}`; } c.append(i); P.invoke('picture', chat, f).then(u => { i.src = u; }, () => { i.replaceWith(el('span', null, f.name)); }); } else c.append(icon('file'), el('span', null, f.name));
    if (off) c.append(tool('x', tr('Take out {name}', { name: f.name }), off));
    return c;
}
function drawMine(m, last) {
    const box = el('div', 'mine'); box.dataset.id = m.id;
    if (m.files?.length) { const l = el('div', 'files'); l.append(...m.files.map(f => fileChip(f, open))); box.append(l); }
    if (m.text) box.append(el('div', 'me', m.text));
    const acts = el('div', 'acts');
    if (m.text) acts.append(copyTool(tr('Copy'), m.text));
    const edit = tool('pencil', tr('Edit'), () => editMine(box, m, last)); edit.className = 'edit'; acts.append(edit);
    if (m.v) acts.append(versions(m));
    if (last) acts.append(word('refresh', tr('Answer'), 'again', () => again(m.id)));
    acts.classList.toggle('keep', !!m.v || last); box.append(acts);
    return box;
}
function editMine(box, m, last) {
    const t = el('textarea'), row = el('div', 'row'), ok = el('button', 'btn sm primary', tr('Send')), no = el('button', 'btn sm ghost', tr('Cancel')), size = () => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 4}px`; };
    t.value = m.text; t.setAttribute('aria-label', tr('Your message')); ok.type = no.type = 'button'; row.append(el('span', 'gap'), no, ok);
    box.classList.add('editing'); box.querySelector('.me')?.remove(); box.querySelector('.acts').remove(); box.append(t, row); size(); t.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' });
    const back = () => box.replaceWith(drawMine(m, last));
    const send = () => { if (t.value.trim() === m.text) { back(); return; } tryIt(async () => { const id = open; await P.invoke('edit', id, m.id, t.value); if (open === id) await show(id); }); };
    t.addEventListener('input', size); no.addEventListener('click', back); ok.addEventListener('click', send);
    t.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Escape') { back(); $('text').focus(); } if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
}
// Where the part begins that the AI still gets.
function drawLine(from) {
    $('log').querySelector('.line')?.remove();
    const m = from && $('log').querySelector(`[data-id="${CSS.escape(from)}"]`); if (m) m.before(el('p', 'line', tr('The AI no longer gets what is above: the chat is longer than this model can read.')));
}
function drawMessage(m, last) {
    if (m.role === 'user') return drawMine(m, last);
    const { box, think, body } = aiShell(); box.dataset.id = m.id;
    if (m.think?.trim()) { think.d.hidden = false; think.t.textContent = m.think.trim(); think.s.textContent = m.thinkMs ? tr('Thought for {time}', { time: seconds(m.thinkMs) }) : tr('Thoughts'); }
    if (m.text) { const w = writer(body); w.write(m.text); w.end(); body.normalize(); if (m.sources?.length) cite(body, m.sources); } // (the parser leaves the text in crumbs: words couldn't be marked)
    endOf(box, m, last);
    return box;
}
function drawEmpty() {
    const box = el('div', 'empty');
    if (!conns.list.length) { const b = el('button', 'btn primary', tr('Connect to an AI')); b.type = 'button'; b.id = 'btnFirst'; b.addEventListener('click', () => openForm()); box.append(el('p', null, tr('Pick a service and a key, and you can write.')), b); } else if (!conn()?.model) { const b = el('button', 'btn primary', tr('Pick a model')); b.type = 'button'; b.addEventListener('click', e => { e.stopPropagation(); openModels(); }); box.append(b); } else box.append(el('p', null, tr('What would you like to know?')));
    $('log').replaceChildren(box);
}
// at: the message to go to (keep: it stays where it is on the screen), mark: words to mark in it.
async function show(id, { focus = true, at = null, keep = false, mark = '' } = {}) {
    keepDraft(); problem(null); shutModels(); shutInstr(); if (id !== open) setWeb(false);
    const job = ++opening; let c = null;
    if (id) { c = await tryIt(() => P.invoke('chat', id)); if (!c || job !== opening) return; if (at && !c.answer && !c.messages.some(m => m.id === at)) { await tryIt(() => P.invoke('version', id, at)); c = await tryIt(() => P.invoke('chat', id)); if (!c || job !== opening) return; } } else { const s = await tryIt(() => P.invoke('state')); if (!s || job !== opening) return; c = { messages: [], draft: s.draft, files: s.files, instructions: s.instructions.fresh }; instr.all = s.instructions.all; }
    const stay = keep && open === id ? $('scroll').scrollTop : null;
    open = id; live = null; files = c.files || []; instr.one = c.instructions || ''; drawFiles(); drawInstr(); drawUsed(c.used);
    if (c.messages.length || c.answer) { const end = c.answer ? -1 : c.messages.length - 1; $('log').replaceChildren(...c.messages.map((m, i) => drawMessage(m, i === end))); } else drawEmpty();
    if (c.answer) startLive(id, c.answer); else drawLine(c.messages.findLast(m => m.role === 'assistant')?.from);
    $('text').value = c.draft || ''; fit(); drawList(); drawSend(); CSS.highlights.delete('found');
    const to = at && $('log').querySelector(`[data-id="${CSS.escape(at)}"]`);
    if (stay !== null) { $('scroll').scrollTop = stay; $('btnDown').hidden = nearEnd(); } else if (to) { const first = markWords(to, mark); $('scroll').scrollTop += (first || to).getBoundingClientRect().top - $('scroll').getBoundingClientRect().top - 80; $('btnDown').hidden = nearEnd(); } else toEnd();
    if (focus) $('text').focus();
}

// ---- an answer that is coming in ----
function startLive(chat, a) {
    const ui = aiShell(), wait = el('p', 'wait', a.step || tr('Waiting for the answer…'));
    $('log').querySelector('.empty')?.remove(); ui.box.dataset.id = a.id;
    ui.box.append(wait); $('log').append(ui.box); drawLine(a.from);
    live = { chat, text: '', think: '', thinkMs: a.thinkMs, started: a.started, ui, wait, out: writer(ui.body) };
    piece({ text: a.text, think: a.think, thinkMs: a.thinkMs, at: { text: 0, think: 0 } });
}
function piece(p) {
    // (one that overlaps with what is there already, or comes after a gap)
    if (p.at.text > live.text.length || p.at.think > live.think.length) { show(live.chat, { focus: false }); return; }
    p = { ...p, text: p.text.slice(live.text.length - p.at.text), think: p.think.slice(live.think.length - p.at.think) };
    const at = nearEnd(), { ui } = live;
    if (p.think) { live.think += p.think; if (live.think.trim()) { ui.think.d.hidden = false; ui.think.t.append(live.think === p.think ? p.think.trimStart() : p.think); live.wait.remove(); } }
    if (p.text) { live.text += p.text; live.out.write(p.text); live.wait.remove(); }
    if (p.thinkMs) ui.think.s.textContent = tr('Thought for {time}', { time: seconds(p.thinkMs) });
    if (at) toEnd(); else $('btnDown').hidden = false;
}
P.onMessage(m => {
    if (m.type === 'start') {
        busy.add(m.chat); drawList();
        // (what stood after the message that is answered goes; if that message isn't drawn yet, show() is on its way)
        if (m.chat === open) {
            const l = [...$('log').children], i = l.findIndex(x => x.dataset.id === m.after); if (i < 0) return;
            l.slice(i + 1).forEach(x => x.remove()); if (l[i].matches('.mine') && !l[i].matches('.editing')) l[i].querySelector('.again')?.remove();
            startLive(m.chat, m.answer); drawSend(); toEnd();
        }
    } else if (m.type === 'connections') setConns(m.connections); else if (m.type === 'step') { if (live && live.chat === m.chat) live.wait.textContent = m.text; } else if (m.type === 'piece') { if (live && live.chat === m.chat) piece(m); } else if (m.type === 'end') {
        busy.delete(m.chat); chats = m.chats; if (m.chat === open) drawUsed(m.used);
        if (live && live.chat === m.chat) {
            const at = nearEnd(), { ui } = live, shown = ui.think.d.open; live = null;
            if (m.message) { const now = drawMessage(m.message, true); if (shown) now.querySelector('.think').open = true; ui.box.replaceWith(now); } else { ui.box.remove(); show(open, { focus: false }); }
            if (at) toEnd();
        }
        drawList(); drawSend();
    }
});

// ---- writing ----
const fit = () => { const t = $('text'); t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; };
function drawSend() {
    const b = $('btnSend'), on = open && busy.has(open);
    b.textContent = on ? tr('Stop') : tr('Send'); b.classList.toggle('primary', !on); b.disabled = !on && !$('text').value.trim() && !files.length; $('log').classList.toggle('busy', !!on);
}
let draftTimer = 0, draftOf;
function keepDraft() { if (!draftTimer) return; clearTimeout(draftTimer); draftTimer = 0; P.invoke('draft', draftOf, $('text').value).catch(() => {}); }
let sending = false;
async function sendIt() {
    if (sending) return;
    if (open && busy.has(open)) { await tryIt(() => P.invoke('stop', open)); return; }
    const text = $('text').value; if (reading) { problem(tr('A file is still being read.')); return; } if (!text.trim() && !files.length) return;
    if (!conns.list.length) { openForm(); return; }
    if (!conn()?.model) { openModels(); return; }
    sending = true; keepInstr(); clearTimeout(draftTimer); draftTimer = 0;
    const was = open;
    try {
        problem(null);
        const r = await P.invoke('send', was, text, { web: webOn });
        chats = r.chats;
        if (open === was) { open = r.id; $('text').value = ''; files = []; setWeb(false); fit(); await show(r.id); } else drawList();
    } catch (e) { problem(e); } finally { sending = false; drawSend(); } // (what was typed is still in the box)
}
$('text').addEventListener('input', () => { fit(); drawSend(); draftOf = open; clearTimeout(draftTimer); draftTimer = setTimeout(keepDraft, 500); });
$('text').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!(open && busy.has(open))) sendIt(); } if (e.key === 'ArrowUp' && !$('text').value && !(open && busy.has(open))) { const l = [...$('log').querySelectorAll('.mine')].at(-1)?.querySelector('.edit'); if (l) { e.preventDefault(); l.click(); } } });
$('btnSend').addEventListener('click', sendIt);
$('btnNew').addEventListener('click', () => show(null));
$('btnDown').addEventListener('click', toEnd);
$('scroll').addEventListener('scroll', () => { if (nearEnd()) $('btnDown').hidden = true; });
$('box').addEventListener('click', e => { if (e.target === $('box')) $('text').focus(); });
addEventListener('blur', keepDraft);
$('log').addEventListener('click', async e => {
    const a = e.target.closest('a'); if (a) { e.preventDefault(); const h = a.getAttribute('href'); if (h) P.invoke('link', h); return; }
    const b = e.target.closest('.code .copy'); if (!b) return;
    await tryIt(() => P.invoke('copy', b.closest('.code').querySelector('pre').textContent.replace(/\n$/, ''))); b.textContent = tr('Copied'); setTimeout(() => { b.textContent = tr('Copy'); }, 1200);
});

// ---- files and pictures ----
let reading = 0;
function drawFiles() {
    const chat = open; $('files').hidden = !files.length;
    $('files').replaceChildren(...files.map(f => fileChip(f, chat, () => tryIt(async () => { const l = await P.invoke('detach', chat, f.id); if (open === chat) { files = l; drawFiles(); drawSend(); $('text').focus(); } }))));
    const c = conn(); $('filesNote').textContent = reading ? tr('Reading…') : files.some(f => f.kind === 'picture') && c?.facts[c.model]?.pictures === false ? tr('This model takes no pictures.') : '';
}
async function addFiles(list) {
    const chat = open, l = [...list]; if (!l.length) return; problem(null); const bad = [];
    reading++; drawFiles();
    for (const f of l) { try { const now = await P.invoke('attach', chat, await readFile(f)); if (open === chat) { files = now; drawFiles(); } } catch (e) { bad.push(e.message); } }
    reading--; drawFiles(); drawSend(); if (bad.length) problem(bad.join(' ')); $('text').focus();
}
$('btnFile').addEventListener('click', () => $('pickFile').click());
$('pickFile').addEventListener('change', () => { const l = [...$('pickFile').files]; $('pickFile').value = ''; addFiles(l); });
$('text').addEventListener('paste', e => { const l = [...(e.clipboardData?.files || [])]; if (l.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); addFiles(l); } });
const main = document.querySelector('main'), withFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragover', e => { if (!withFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; main.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) main.classList.remove('drop'); });
addEventListener('drop', e => { main.classList.remove('drop'); if (!withFiles(e)) return; e.preventDefault(); addFiles(e.dataTransfer.files); });

// ---- the web, for the next message ----
let web = { there: false, ok: false }, webOn = false;
function setWeb(on) { webOn = on; $('btnWeb').setAttribute('aria-pressed', String(on)); $('webAsk').hidden = true; }
$('btnWeb').addEventListener('click', () => { if (webOn || web.ok) { setWeb(!webOn); $('text').focus(); } else { $('webAsk').hidden = !$('webAsk').hidden; if (!$('webAsk').hidden) $('webYes').focus(); } });
$('webYes').addEventListener('click', () => tryIt(async () => { await P.invoke('webOk'); web.ok = true; setWeb(true); $('text').focus(); }));
$('webNo').addEventListener('click', () => { setWeb(false); $('text').focus(); });

// ---- instructions ----
let instrTimer = 0, instrJob = null;
const drawInstr = () => { const b = $('btnInstr'), on = !!(instr.all.trim() || instr.one.trim()); b.classList.toggle('set', on); b.title = on ? tr('The AI gets instructions with every message') : ''; };
function keepInstr() { clearTimeout(instrTimer); const j = instrJob; instrJob = null; if (j) P.invoke('instructions', j.chat, j.x).catch(problem); }
function shutInstr() { keepInstr(); $('instr').hidden = true; $('btnInstr').setAttribute('aria-expanded', 'false'); }
$('btnInstr').addEventListener('click', () => { if (!$('instr').hidden) { shutInstr(); return; } shutModels(); $('iAll').value = instr.all; $('iOne').value = instr.one; $('instr').hidden = false; $('btnInstr').setAttribute('aria-expanded', 'true'); (instr.all && !instr.one ? $('iOne') : $('iAll')).focus(); });
for (const [box, name] of [['iAll', 'all'], ['iOne', 'one']]) $(box).addEventListener('input', () => { instr[name] = $(box).value; instrJob = { chat: open, x: { ...instrJob?.x, [name]: $(box).value } }; clearTimeout(instrTimer); instrTimer = setTimeout(keepInstr, 400); drawInstr(); });
$('instr').addEventListener('keydown', e => { if (e.key === 'Escape') { shutInstr(); $('btnInstr').focus(); } });
addEventListener('blur', keepInstr);

// ---- the model ----
const lists = new Map(); // connection → { models, problem }
const big = n => (n >= 1000000 ? `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
function drawConn() {
    const c = conn();
    $('modelName').textContent = !c ? tr('Connect to an AI') : c.model || tr('Pick a model'); $('btnModel').title = [c?.model, c?.name].filter(Boolean).join(', ');
    $('serviceName').textContent = c ? c.name + (c.off ? ` (${tr('not running')})` : '') : ''; $('btnConnEdit').hidden = !!c?.app;
    const opts = conns.list.map(x => { const o = el('option', null, x.name + (x.off ? ` (${tr('not running')})` : x.app ? ` (${tr('this PC')})` : '')); o.value = x.id; return o; }), more = el('option', null, tr('New connection…')); more.value = '+';
    $('conn').replaceChildren(...opts, more); $('conn').value = c?.id || '+';
    if ($('log').querySelector('.empty')) drawEmpty();
    drawFiles();
}
function setConns(x) { conns = x; drawConn(); }
function shutModels() { $('pop').hidden = true; $('btnModel').setAttribute('aria-expanded', 'false'); }
async function openModels(fresh = false) {
    if (!fresh) P.invoke('connections').then(setConns).catch(() => {}); // (an AI app may have been started since)
    const c = conn(); if (!c) { openForm(); return; }
    shutInstr(); $('pop').hidden = false; $('btnModel').setAttribute('aria-expanded', 'true'); if (!fresh) $('find').value = ''; $('find').focus();
    if (fresh || !lists.get(c.id)?.models.length) {
        lists.delete(c.id); drawModels(tr('Asking for its models…'));
        let r; try { r = { models: await P.invoke('models', c.id), problem: '' }; } catch (e) { r = { models: [], problem: String(e.message) }; }
        lists.set(c.id, r); if (c.app) setConns(await P.invoke('connections'));
        if (conn()?.id !== c.id) return;
    }
    drawModels();
}
function drawModels(note = '') {
    const c = conn(); if (!c) return;
    const r = lists.get(c.id) || { models: [], problem: '' }, typed = $('find').value.trim(), words = typed.toLowerCase().split(/\s+/).filter(Boolean);
    const paid = r.models.some(m => m.sub === false) && r.models.some(m => m.sub); $('subRow').hidden = !paid;
    const by = new Map(r.models.map(m => [m.id, m])), fits = m => words.every(w => `${m.id} ${m.name || ''}`.toLowerCase().includes(w)) && !(paid && $('sub').checked && m.sub === false);
    const of = ids => ids.map(id => by.get(id) || { id, ...c.facts[id] }).filter(fits), first = of(c.stars), used = of(c.recent.filter(x => !c.stars.includes(x)));
    const shown = new Set([...first, ...used].map(m => m.id)), rest = r.models.filter(m => !shown.has(m.id) && fits(m)), MOST = 100;
    const line = m => {
        const on = c.stars.includes(m.id), d = el('div', 'model'), star = el('button', 'star', on ? '★' : '☆'), b = el('button', 'pick'), facts = [m.pictures ? tr('pictures') : '', m.context ? big(m.context) : '', m.sub === false ? tr('paid') : '', m.price && !m.sub && m.price[0] + m.price[1] > 0 ? `$${m.price[0]} / $${m.price[1]}` : ''].filter(Boolean).join(', ');
        star.type = b.type = 'button'; star.title = on ? tr('Take the star off') : tr('Keep it at the top'); star.setAttribute('aria-label', `${star.title}: ${m.id}`); star.setAttribute('aria-pressed', String(on));
        b.append(el('span', 'id', m.id), el('span', 'facts', facts)); if (m.price) b.querySelector('.facts').title = tr('Price of a million tokens: sent / written'); if (m.name && m.name !== m.id) b.title = m.name; if (m.id === c.model) b.setAttribute('aria-current', 'true');
        star.addEventListener('click', e => { e.stopPropagation(); tryIt(async () => { setConns(await P.invoke('star', c.id, m.id, !on)); drawModels(); }); });
        b.addEventListener('click', () => pick(m.id, by.get(m.id)));
        d.append(star, b); return d;
    };
    const part = (title, l) => (l.length ? [...(title ? [el('h4', null, title)] : []), ...l.map(line)] : []);
    const out = [...part(tr('Starred'), first), ...part(tr('Used last'), used), ...part(first.length || used.length ? tr('All') : '', rest.slice(0, MOST))];
    if (rest.length > MOST) out.push(el('p', 'small muted', tr('{n} more: type a part of the name.', { n: rest.length - MOST })));
    if (typed && !by.has(typed) && !/\s/.test(typed)) { const b = el('button', 'typed link', tr('Use "{name}"', { name: typed })); b.type = 'button'; b.addEventListener('click', () => pick(typed)); out.push(b); }
    $('models').replaceChildren(...out);
    $('modelsNote').textContent = note || r.problem || (r.models.length && !out.length ? tr('None with that name.') : ''); $('modelsNote').classList.toggle('err', !note && !!r.problem);
}
const pick = (model, facts) => tryIt(async () => { setConns(await P.invoke('pick', conns.id, model, facts || null)); shutModels(); drawSend(); $('text').focus(); });
$('btnModel').addEventListener('click', () => ($('pop').hidden ? openModels() : shutModels()));
$('btnAgain').addEventListener('click', () => openModels(true));
$('btnConnEdit').addEventListener('click', () => openForm(conn()));
$('conn').addEventListener('change', async () => { if ($('conn').value === '+') { drawConn(); openForm(); return; } await tryIt(async () => setConns(await P.invoke('use', $('conn').value))); openModels(); });
$('find').addEventListener('input', () => drawModels()); $('sub').addEventListener('change', () => drawModels());
$('pop').addEventListener('keydown', e => {
    const l = [...$('models').querySelectorAll('.pick, .typed')], i = l.indexOf(document.activeElement);
    if (e.key === 'Escape') { shutModels(); $('btnModel').focus(); }
    if (e.target === $('find') && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (l.find(b => b.querySelector('.id')?.textContent === $('find').value.trim()) || l[0])?.click(); }
    if (e.key === 'ArrowDown' && (i >= 0 || e.target === $('find'))) { e.preventDefault(); l[i + 1]?.focus(); }
    if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); (l[i - 1] || $('find')).focus(); }
});
document.addEventListener('pointerdown', e => { if (!$('pop').hidden && !$('pop').contains(e.target) && !$('btnModel').contains(e.target)) shutModels(); if (!$('instr').hidden && !$('instr').contains(e.target) && !$('btnInstr').contains(e.target)) shutInstr(); });

// ---- the form ----
let form = null; // { services, was } while it is open
async function openForm(was = null) {
    shutModels(); const list = await tryIt(() => P.invoke('form')); if (!list) return;
    form = { services: list, was };
    const group = (label, l) => { const g = el('optgroup'); g.label = label; g.append(...l.map(s => { const o = el('option', null, s.name); o.value = s.id; return o; })); return g; };
    const has = s => s.saved.length && !s.address, ready = list.filter(has), rest = list.filter(s => !has(s) && !s.address);
    $('fService').replaceChildren(...[['Key saved in SillyTavern', ready], ['Other services', rest], ['Your own', list.filter(s => s.address)]].filter(x => x[1].length).map(x => group(...x)));
    $('fService').value = was?.source || (ready[0] || rest[0]).id;
    $('formTitle').textContent = was ? tr('Change this connection') : tr('Connect to an AI'); $('fUrl').value = was?.url || ''; $('fName').value = was?.name || ''; $('fNameRow').hidden = !was;
    $('btnRemove').hidden = !was; $('btnRemove').textContent = tr('Remove'); $('fErr').textContent = ''; $('fNew').value = '';
    drawForm(); $('formBack').hidden = false; $('fService').focus();
}
function drawForm() {
    const s = form.services.find(x => x.id === $('fService').value), same = form.was?.source === s.id ? form.was : null, opt = (v, t) => { const o = el('option', null, t); o.value = v; return o; };
    $('fUrlRow').hidden = !s.address; $('fRegionRow').hidden = !s.regions; if (s.regions) { $('fRegion').replaceChildren(...s.regions.map(r => opt(...r))); $('fRegion').value = same?.region || s.regions[0][0]; }
    const keep = same?.key && same.key.st === undefined ? [opt('keep', tr('The one I pasted') + (same.key.end ? ` (…${same.key.end})` : ''))] : [];
    $('fKey').replaceChildren(...keep, ...(s.address ? [opt('none', tr('No key'))] : []), ...s.saved.map(k => opt(`st:${k.id}`, tr('Saved in SillyTavern: {name}', { name: k.label || tr('Key') }) + (k.end ? ` (…${k.end})` : ''))), opt('new', tr('A new key…')));
    const saved = same?.key?.st !== undefined ? s.saved.find(k => k.id === same.key.st) : s.saved.find(k => k.active) || s.saved[0];
    $('fKey').value = keep.length ? 'keep' : saved ? `st:${saved.id}` : s.address ? 'none' : 'new';
    if (same?.key?.st !== undefined && !saved) $('fErr').textContent = tr('Its key isn\'t in SillyTavern any more. Pick another one.');
    drawKey();
}
const drawKey = () => { $('fKeyRow').hidden = $('fKey').options.length === 1; $('fNewRow').hidden = $('fKey').value !== 'new'; };
function shutForm() { $('formBack').hidden = true; $('fNew').value = ''; form = null; }
$('fService').addEventListener('change', () => { $('fErr').textContent = ''; drawForm(); });
$('fKey').addEventListener('change', () => { drawKey(); if ($('fKey').value === 'new') $('fNew').focus(); });
$('btnCancel').addEventListener('click', () => { shutForm(); $('text').focus(); });
$('formBack').addEventListener('keydown', e => { if (e.key === 'Escape') { shutForm(); $('text').focus(); } });
$('form').addEventListener('submit', async e => {
    e.preventDefault(); $('fErr').textContent = ''; const k = $('fKey').value;
    if (k === 'new' && !$('fNew').value.trim()) { $('fErr').textContent = tr('Paste the key first.'); $('fNew').focus(); return; }
    const key = k === 'keep' ? null : k === 'none' ? { none: true } : k === 'new' ? { text: $('fNew').value } : { st: k.slice(3) };
    $('btnSave').disabled = true;
    try {
        const now = await P.invoke('connect', { id: form.was?.id || null, source: $('fService').value, url: $('fUrl').value, region: $('fRegion').value, name: $('fName').value, key });
        lists.delete(now.id); setConns(now); shutForm(); if (conn().model) $('text').focus(); else openModels();
    } catch (err) { $('fErr').textContent = String(err.message); } finally { $('btnSave').disabled = false; }
});
$('btnRemove').addEventListener('click', async () => {
    if ($('btnRemove').textContent === tr('Remove')) { $('btnRemove').textContent = tr('Remove it: sure?'); return; }
    try { setConns(await P.invoke('disconnect', form.was.id)); shutForm(); } catch (e) { $('fErr').textContent = String(e.message); }
});

// ---- start ----
// The texts first, then the page shows (page.css hides it until then).
async function start() {
    try { learn(await P.invoke('words', document.documentElement.lang)); } catch { /* English */ }
    document.body.classList.add('ready');
    await tryIt(async () => { const s = await P.invoke('state'); chats = s.chats; busy = new Set(s.running); instr.all = s.instructions.all; web = s.web; canSave = s.canSave; $('btnWeb').hidden = !web.there; P.invoke('connections').then(setConns).catch(() => {}); setConns(s.connections); await show(s.running[0] || null); });
}
const look = () => { if (document.documentElement.dataset.ready === undefined) requestAnimationFrame(look); else start(); };
look();
