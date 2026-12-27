// capture-page.js — the F8 window (capture.html; Batch 44, new in Batch 50): choose an area, draw on it, write a note, look at the
// notes again. Everything drawn stays an object until the picture is made: it can be moved, pulled, written anew and taken back.
// Coordinates are those of the window that was frozen; shared/capture.js has the geometry and the drawing.
import { COLORS, MAX_AREAS, normalizeRect, drawAnnotation, translateStroke, renderAreaToCanvas, compositeAreaCanvases, boundsOf, hits, handlesOf, movedBy, pulled, straight } from './shared/capture.js';

const $ = id => document.getElementById(id), api = window.desktopCapture;
const WORDS = 4000, STORE = 'f8';
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const button = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', run); return b; };
// (kept until the app is closed, never on the disk: the tool, the colour and words that were not noted yet)
const kept = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const keep = more => { Object.assign(kept, more); try { localStorage.setItem(STORE, JSON.stringify(kept)); } catch { /* only for now */ } };

const state = {
    cw: 1, ch: 1, scaleX: 1, scaleY: 1, canNote: false, base: canvasOf(1, 1),
    areas: [],              // [{ rect, strokes: [], tokens? }]
    hides: [],              // covered for good, in every area
    active: 0, adding: false,
    tool: kept.tool || 'pen', color: COLORS.includes(kept.color) ? kept.color : COLORS[0],
    picked: null,           // what "Move" holds: an object of strokes or hides
    drag: null, sel: null, text: null,
    undo: [], redo: [],
    kind: '', before: null, notes: 0,
    found: [], level: 0,    // what stands under the mouse, from the inside out
};
const area = () => state.areas[state.active] || null;

let statusTimer = 0;
function say(text, bad = false) {
    clearTimeout(statusTimer); const e = $('status'); e.textContent = text; e.classList.toggle('bad', bad);
    if (text) statusTimer = setTimeout(() => { e.textContent = ''; }, bad ? 5000 : 2400);
}

// ---- Undo: how everything was, before each step ----
const snapshot = () => JSON.stringify({ areas: state.areas, hides: state.hides, active: state.active });
function remember(was = snapshot()) { if (state.undo.at(-1) !== was) state.undo.push(was); if (state.undo.length > 200) state.undo.shift(); state.redo = []; }
function goTo(from, to) { finishText(); if (!from.length) return; to.push(snapshot()); Object.assign(state, JSON.parse(from.pop())); state.picked = null; draw(); drawAreas(); }
const undo = () => goTo(state.undo, state.redo), redo = () => goTo(state.redo, state.undo);

// ---- Choosing the area ----
function choose(adding = false) {
    finishText(); state.adding = adding; state.found = []; state.level = 0;
    $('editPhase').hidden = true; $('selectPhase').hidden = false; $('selectBox').hidden = $('selectSize').hidden = true; $('selectScrim').hidden = false;
    const c = $('selectCanvas'); c.width = state.base.width; c.height = state.base.height; c.getContext('2d').drawImage(state.base, 0, 0);
}
function showBox(rect, words, found = false) {
    const box = $('selectBox'), size = $('selectSize'); $('selectScrim').hidden = !!rect; box.hidden = size.hidden = !rect; if (!rect) return;
    box.classList.toggle('found', found); Object.assign(box.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    size.textContent = `${words ? `${words} · ` : ''}${rect.width} × ${rect.height}`;
    const y = rect.y > 26 ? rect.y - 24 : Math.min(innerHeight - 24, rect.y + rect.height + 6); Object.assign(size.style, { left: `${Math.max(0, Math.min(innerWidth - size.offsetWidth - 6, rect.x))}px`, top: `${y}px` });
}
const wholeWindow = () => ({ x: 0, y: 0, width: state.cw, height: state.ch });
function take(rect, tokens) {
    if (!rect) return;
    if (state.areas.length) remember();
    if (state.adding && state.areas.length < MAX_AREAS) { state.areas.push({ rect, strokes: [], tokens }); state.active = state.areas.length - 1; } else { state.areas = [{ rect, strokes: [], tokens }]; state.active = 0; }
    state.adding = false; edit();
}
let asking = false, askNext = null;
async function look(x, y) {
    if (asking) { askNext = [x, y]; return; }
    asking = true; let got = []; try { got = await api.at(x, y); } catch { /* the page is gone */ } asking = false;
    if (askNext) { const n = askNext; askNext = null; look(...n); return; }
    if (state.sel || $('selectPhase').hidden) return;
    const key = JSON.stringify(got[0]?.rect); if (key !== JSON.stringify(state.found[0]?.rect)) state.level = 0;
    state.found = got; showFound();
}
const foundNow = () => { const f = state.found[state.level]; return f ? { rect: normalizeRect(f.rect[0], f.rect[1], f.rect[0] + f.rect[2], f.rect[1] + f.rect[3], state.cw, state.ch), tokens: f.tokens, name: f.name } : null; };
function showFound() { const f = foundNow(); showBox(f?.rect || null, f?.name, true); }

const sel = $('selectPhase');
sel.addEventListener('pointerdown', e => { if (e.button !== 0 || e.target.closest?.('button')) return; state.sel = { x: e.clientX, y: e.clientY, far: false }; sel.setPointerCapture(e.pointerId); });
sel.addEventListener('pointermove', e => {
    if (!state.sel) { if (e.target.closest?.('.select-hint')) { state.found = []; showBox(null); } else look(e.clientX, e.clientY); return; }
    if (Math.hypot(e.clientX - state.sel.x, e.clientY - state.sel.y) > 5) state.sel.far = true;
    if (state.sel.far) showBox(normalizeRect(state.sel.x, state.sel.y, e.clientX, e.clientY, state.cw, state.ch));
});
sel.addEventListener('pointerup', async e => {
    const s = state.sel; if (!s) return;
    if (s.far) { state.sel = null; take(normalizeRect(s.x, s.y, e.clientX, e.clientY, state.cw, state.ch)); return; }
    // (a click without the mouse having moved before: asked now)
    let f = foundNow(); if (!f) { try { state.found = await api.at(e.clientX, e.clientY); } catch { /* nothing there */ } f = foundNow(); }
    state.sel = null; if (f?.rect) take(f.rect, f.tokens);
});
sel.addEventListener('pointercancel', () => { state.sel = null; showBox(null); });
// The wheel: the part around it, and back
sel.addEventListener('wheel', e => { if (!state.found.length || state.sel) return; state.level = Math.max(0, Math.min(state.found.length - 1, state.level + (e.deltaY < 0 ? 1 : -1))); showFound(); }, { passive: true });
$('btnSelectWhole').addEventListener('click', () => take(wholeWindow()));

// ---- Drawing ----
const measure = (() => { const c = canvasOf(1, 1).getContext('2d'); c.font = '700 15px "Segoe UI", system-ui, sans-serif'; return t => c.measureText(t).width; })();
const paint = (a, without) => renderAreaToCanvas(state.base, without ? { ...a, strokes: a.strokes.filter(s => s !== without) } : a, state.scaleX, state.scaleY, canvasOf, state.hides.filter(h => h !== without));
let under = null; // the picture without what is just being drawn or moved
function edit() {
    $('selectPhase').hidden = true; $('editPhase').hidden = false; draw(); drawAreas();
    if (state.canNote) $('noteText').focus({ preventScroll: true }); else document.querySelector('[data-tool].active')?.focus({ preventScroll: true });
}
function draw() {
    const a = area(); if (!a) return;
    const c = $('editCanvas'), base = state.drag && under ? under : paint(a), avg = (state.scaleX + state.scaleY) / 2, ctx = c.getContext('2d');
    if (c.width !== base.width) c.width = base.width; if (c.height !== base.height) c.height = base.height;
    ctx.drawImage(base, 0, 0);
    const stage = $('stage').getBoundingClientRect(), maxW = Math.max(120, (stage.width || innerWidth - 360) - 36), maxH = Math.max(120, (stage.height || innerHeight) - 100), k = Math.min(1.6, maxW / a.rect.width, maxH / a.rect.height); // (a small area is shown larger: easier to draw on)
    c.style.width = `${Math.round(a.rect.width * k)}px`; c.style.height = `${Math.round(a.rect.height * k)}px`;
    if (state.drag?.item) drawAnnotation(ctx, translateStroke(state.drag.item, a.rect.x, a.rect.y, state.scaleX, state.scaleY), avg);
    const held = state.drag?.pull ? state.drag.item : state.picked; if (held) drawHeld(ctx, held, a, avg);
    $('btnUndo').disabled = !state.undo.length; $('btnRedo').disabled = !state.redo.length;
}
function drawHeld(ctx, item, a, s) {
    const b = boundsOf(item, measure), at = (x, y) => [(x - a.rect.x) * state.scaleX, (y - a.rect.y) * state.scaleY], [x, y] = at(b.x - 5, b.y - 5);
    ctx.save(); ctx.strokeStyle = '#f0a93a'; ctx.lineWidth = 1.5 * s; ctx.setLineDash([5 * s, 4 * s]); if (item.tool !== 'arrow') ctx.strokeRect(x, y, (b.width + 10) * state.scaleX, (b.height + 10) * state.scaleY); ctx.setLineDash([]);
    for (const [, hx, hy] of handlesOf(item)) { const [px, py] = at(hx, hy); ctx.fillStyle = '#f0a93a'; ctx.strokeStyle = '#14161c'; ctx.beginPath(); ctx.arc(px, py, 5.5 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.restore();
}
function drawAreas() {
    const list = state.areas.map((a, i) => {
        const b = button(`area-thumb${i === state.active ? ' active' : ''}`, undefined, () => { finishText(); state.active = i; state.picked = null; draw(); drawAreas(); }); b.setAttribute('aria-label', `Area ${i + 1}`);
        const full = paint(a), k = Math.min(1, 116 / full.width, 88 / full.height), small = canvasOf(Math.max(1, Math.round(full.width * k)), Math.max(1, Math.round(full.height * k)));
        small.getContext('2d').drawImage(full, 0, 0, small.width, small.height); b.append(small);
        if (state.areas.length > 1) { const x = el('span', 'area-del', '×'); x.setAttribute('role', 'button'); x.tabIndex = 0; x.setAttribute('aria-label', `Remove area ${i + 1}`); const go = e => { e.stopPropagation(); remember(); state.areas.splice(i, 1); state.active = Math.min(state.active, state.areas.length - 1); state.picked = null; draw(); drawAreas(); }; x.addEventListener('click', go); x.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } }); b.append(x); }
        return b;
    });
    if (state.areas.length < MAX_AREAS) { const add = button('add-area-btn', '+ area', () => choose(true)); add.id = 'btnAddArea'; add.title = 'Several areas in one note'; list.push(add); }
    $('areasRow').replaceChildren(...list);
}

const page = $('editCanvas');
function pointOf(e) { const a = area(), r = page.getBoundingClientRect(), fx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))), fy = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height))); return { x: a.rect.x + fx * a.rect.width, y: a.rect.y + fy * a.rect.height, left: fx * r.width, top: fy * r.height, k: r.width / a.rect.width }; }
const all = () => [...state.hides, ...(area()?.strokes || [])];
const itemAt = p => all().reverse().find(i => hits(i, p, 7, measure)) || null;
const handleAt = p => (state.picked ? handlesOf(state.picked).find(([, x, y]) => Math.hypot(x - p.x, y - p.y) <= 9)?.[0] : null);
const nextNumber = () => Math.max(0, ...state.areas.flatMap(a => a.strokes).filter(s => s.tool === 'number').map(s => s.n)) + 1;
function put(item) { if (item.tool === 'hide') state.hides.push(item); else area().strokes.push(item); }
function swap(was, now) { for (const l of [state.hides, ...state.areas.map(a => a.strokes)]) { const i = l.indexOf(was); if (i >= 0) { if (now) l[i] = now; else l.splice(i, 1); return; } } }

page.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !area()) return;
    const p = pointOf(e), a = area(); e.preventDefault();
    if (state.text) { finishText(); if (state.tool !== 'text') { draw(); } }
    if (document.activeElement !== document.body) document.activeElement?.blur?.(); // (now the letters choose tools)
    if (state.tool === 'text') { writeText(p); return; }
    if (state.tool === 'number') { remember(); const n = nextNumber(); put({ tool: 'number', color: state.color, n, x: p.x, y: p.y }); numberLine(n); draw(); drawAreas(); return; }
    page.setPointerCapture(e.pointerId);
    if (state.tool === 'take') {
        const handle = handleAt(p), item = handle ? state.picked : itemAt(p); state.picked = item;
        if (item) { state.drag = { pull: handle || 'all', from: p, first: item, item, was: snapshot() }; under = paint(a, item); }
        draw(); return;
    }
    under = paint(a);
    state.drag = { from: p, item: state.tool === 'pen' ? { tool: 'pen', color: state.color, points: [{ x: p.x, y: p.y }] } : state.tool === 'arrow' ? { tool: 'arrow', color: state.color, x0: p.x, y0: p.y, x1: p.x, y1: p.y } : { tool: state.tool, color: state.color, x: p.x, y: p.y, width: 0, height: 0 } };
    draw();
});
let frame = 0; const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); };
page.addEventListener('pointermove', e => {
    if (!area()) return; const d = state.drag, q = pointOf(e);
    if (!d) { if (state.tool === 'take') page.classList.toggle('over', !!(handleAt(q) || itemAt(q))); return; }
    const p = e.shiftKey && d.item.tool !== 'pen' && d.pull !== 'all' ? straight(d.item.tool, d.from, q) : q;
    if (d.pull) d.item = d.pull === 'all' ? movedBy(d.first, p.x - d.from.x, p.y - d.from.y) : pulled(d.first, d.pull, q);
    else if (d.item.tool === 'pen') d.item.points.push({ x: q.x, y: q.y });
    else if (d.item.tool === 'arrow') { d.item.x1 = p.x; d.item.y1 = p.y; } else Object.assign(d.item, { x: Math.min(d.from.x, p.x), y: Math.min(d.from.y, p.y), width: Math.abs(p.x - d.from.x), height: Math.abs(p.y - d.from.y) });
    soon();
});
function endDrag() {
    const d = state.drag; if (!d || !area()) return; state.drag = null; under = null; cancelAnimationFrame(frame); frame = 0;
    if (d.pull) { if (d.item !== d.first) { remember(d.was); swap(d.first, d.item); } state.picked = d.item; } else {
        const i = d.item, real = i.tool === 'pen' ? i.points.length > 0 : i.tool === 'arrow' ? Math.hypot(i.x1 - i.x0, i.y1 - i.y0) >= 4 : i.width >= 3 && i.height >= 3;
        if (real) { remember(); put(i); }
    }
    draw(); drawAreas();
}
page.addEventListener('pointerup', endDrag); page.addEventListener('pointercancel', endDrag);
page.addEventListener('dblclick', e => { const i = area() && itemAt(pointOf(e)); if (i?.tool === 'text') { const a = area(), k = pointOf(e).k; writeText({ x: i.x, y: i.y, left: (i.x - a.rect.x) * k, top: (i.y - a.rect.y) * k }, i); } });

// ---- Text in the picture ----
const line = $('inlineText');
function writeText(p, old = null) {
    state.text = { x: p.x, y: p.y, old }; state.picked = null; line.value = old?.text || ''; line.style.color = old?.color || state.color; line.hidden = false;
    line.style.left = `${Math.max(4, Math.min($('canvasFrame').clientWidth - 120, p.left))}px`; line.style.top = `${Math.max(4, Math.min($('canvasFrame').clientHeight - 32, p.top))}px`;
    line.focus(); requestAnimationFrame(() => { if (!line.hidden) line.focus(); });
}
function finishText(drop = false) {
    const t = state.text; line.hidden = true; if (!t) return; state.text = null; const text = line.value.trim(); line.value = '';
    if (drop || !area() || text === (t.old?.text || '')) return;
    remember(); if (t.old) swap(t.old, text ? { ...t.old, text } : null); else put({ tool: 'text', color: state.color, x: t.x, y: t.y, text });
    draw(); drawAreas();
}
line.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finishText(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finishText(true); } });
line.addEventListener('blur', () => finishText());

// ---- Tools and colours ----
function setTool(tool) {
    finishText(); state.tool = tool; if (tool !== 'take') { state.picked = null; keep({ tool }); }
    for (const b of document.querySelectorAll('[data-tool]')) { b.classList.toggle('active', b.dataset.tool === tool); b.setAttribute('aria-pressed', String(b.dataset.tool === tool)); }
    page.className = `tool-${tool}`; if (area() && !$('editPhase').hidden) draw();
}
const NAMES = ['Red', 'Orange', 'Green', 'Blue', 'White'];
function setColor(c) {
    state.color = c; keep({ color: c }); for (const b of $('colors').children) { b.classList.toggle('active', b.dataset.c === c); b.setAttribute('aria-pressed', String(b.dataset.c === c)); }
    if (state.picked && state.picked.tool !== 'hide') { remember(); const now = { ...state.picked, color: c }; swap(state.picked, now); state.picked = now; draw(); drawAreas(); }
}
$('colors').append(...COLORS.map((c, i) => { const b = button('swatch', undefined, () => setColor(c)); b.dataset.c = c; b.style.background = c; b.title = `${NAMES[i]} (${i + 1})`; b.setAttribute('aria-label', NAMES[i]); return b; }));
for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
$('btnUndo').addEventListener('click', undo); $('btnRedo').addEventListener('click', redo);
$('btnWholeArea').addEventListener('click', () => { if (!area()) return; remember(); Object.assign(area(), { rect: wholeWindow(), tokens: undefined }); draw(); drawAreas(); });
function remove() { if (!state.picked) return; remember(); swap(state.picked, null); state.picked = null; draw(); drawAreas(); }
function nudge(dx, dy) { remember(); const now = movedBy(state.picked, dx, dy); swap(state.picked, now); state.picked = now; draw(); drawAreas(); }

// ---- The note ----
const note = $('noteText');
function wrote() { const n = note.value.length; $('letters').textContent = n > WORDS - 500 ? `${WORDS - n} letters left` : ''; keep({ word: note.value }); }
// A number in the picture gets its line in the note: what is written there belongs to it
function numberLine(n) { if (!state.canNote || new RegExp(`^${n}\\.`, 'm').test(note.value)) return; note.value = `${note.value}${note.value && !note.value.endsWith('\n') ? '\n' : ''}${n}. `.slice(0, WORDS); wrote(); }
note.maxLength = WORDS; note.addEventListener('input', wrote);
note.addEventListener('focus', () => { const m = /^\d+\. ?$/m.exec(note.value); if (m) note.setSelectionRange(m.index + m[0].length, m.index + m[0].length); });
for (const b of document.querySelectorAll('[data-kind]')) b.addEventListener('click', () => { state.kind = state.kind === b.dataset.kind ? '' : b.dataset.kind; for (const x of document.querySelectorAll('[data-kind]')) x.setAttribute('aria-pressed', String(x.dataset.kind === state.kind)); });
const pictures = () => { finishText(); state.picked = null; return state.areas.map(a => paint(a)); };
const together = () => compositeAreaCanvases(pictures(), canvasOf)?.toDataURL('image/png') || '';
async function copy() { const r = await api.copy(together()); say(r?.ok ? 'Copied.' : r?.error || 'Could not copy.', !r?.ok); }
async function save() { const r = await api.saveAs(together()); if (!r?.canceled) say(r?.ok ? 'Saved.' : r?.error || 'Could not save.', !r?.ok); }
async function noteIt() {
    if ($('btnNote').hidden || $('btnNote').disabled) return;
    const pics = pictures(), mark = s => { const b = boundsOf(s, measure), tip = s.tool === 'arrow' ? { x: s.x1, y: s.y1 } : { x: b.x + b.width / 2, y: b.y + b.height / 2 }; return { tool: s.tool, n: s.n, text: s.tool === 'text' ? s.text : undefined, ...tip }; };
    const areas = state.areas.map((a, i) => ({ pngBase64: pics[i].toDataURL('image/png'), rect: [a.rect.x, a.rect.y, a.rect.width, a.rect.height], tokens: a.tokens, marks: a.strokes.map(mark) }));
    $('btnNote').disabled = true; const r = await api.note({ word: note.value.replace(/^\d+\.\s*$/gm, '').trim(), kind: state.kind, follows: $('follow').checked ? state.before?.t : undefined, areas });
    if (r?.ok) { keep({ word: '' }); say('Noted.'); return; }
    $('btnNote').disabled = false; say(r?.error || 'Could not note it.', true);
}
$('btnCopy').addEventListener('click', copy); $('btnSave').addEventListener('click', save); $('btnNote').addEventListener('click', noteIt);
// Something was drawn: the first Esc only says what goes. (The words are there again at the next F8.)
let sure = 0;
function leave() {
    if (state.undo.length && Date.now() - sure > 4000) { sure = Date.now(); say(note.value.trim() && state.canNote ? 'Esc once more closes it. Your words stay for the next F8, the drawing goes.' : 'Esc once more closes it, the drawing goes.', true); return; }
    api.close();
}
$('btnClose').addEventListener('click', leave);

// ---- My notes ----
const when = t => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return `${today ? 'Today' : d.toLocaleDateString()}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`; };
async function showNotes() {
    finishText(); $('writeView').hidden = true; $('notesView').hidden = false; $('btnBack').focus();
    const list = await api.notes(), box = $('notesList'); counted(list.length); if (!list.length) { box.replaceChildren(el('div', 'side-sub', 'None yet.')); return; }
    box.replaceChildren(...list.map(n => {
        const card = el('div', 'note'), top = el('div', 'note-top'), word = el('div', 'note-word', n.word || 'Without words'), pics = el('div', 'pics'), row = el('div', 'row');
        top.append(el('span', '', [when(n.t), { fault: 'Fault', wish: 'Wish' }[n.kind], n.follows && 'goes with another one'].filter(Boolean).join(' · ')));
        n.pictures.forEach((p, i) => { const b = button('', undefined, async () => { const big = await api.picture(p, false); if (!big) return; const img = el('img'); img.src = big; img.alt = ''; $('big').replaceChildren(img); $('big').hidden = false; }); b.setAttribute('aria-label', `Picture ${i + 1}`); pics.append(b); api.picture(p, true).then(src => { if (!src) { b.remove(); return; } const img = el('img'); img.src = src; img.alt = ''; b.append(img); }); });
        const change = button('link', 'Change', () => { const t = el('textarea'); t.value = n.word; t.maxLength = WORDS; t.setAttribute('aria-label', 'Note'); word.replaceWith(t); t.focus(); const done = button('link', 'Save', async () => { const r = await api.change(n.t, t.value); if (r?.ok) showNotes(); else done.textContent = 'It could not be saved'; }); change.replaceWith(done); });
        let ready = 0; const del = button('link', 'Delete', async () => { if (Date.now() - ready > 4000) { ready = Date.now(); del.textContent = 'Delete it for good?'; setTimeout(() => { if (del.isConnected) del.textContent = 'Delete'; }, 4000); return; } const r = await api.change(n.t, null); if (r?.ok) { if (state.before?.t === n.t) { state.before = null; $('follow').checked = false; $('followRow').hidden = true; } showNotes(); } });
        row.append(change, del); card.append(top, word); if (n.pictures.length) card.append(pics); card.append(row); return card;
    }));
}
const hideNotes = () => { $('big').hidden = true; $('notesView').hidden = true; $('writeView').hidden = false; $('btnNotes').focus(); };
const counted = n => { state.notes = n; $('btnNotes').hidden = !state.canNote || !n; $('btnNotes').textContent = `My notes (${n})`; };
$('btnNotes').addEventListener('click', showNotes); $('btnBack').addEventListener('click', hideNotes); $('btnFolder').addEventListener('click', () => api.folder()); $('big').addEventListener('click', () => { $('big').hidden = true; });

// ---- Keys ----
const TOOLS = { v: 'take', p: 'pen', a: 'arrow', b: 'box', n: 'number', t: 'text', h: 'hide' }, WAYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', e => {
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), stop = run => { e.preventDefault(); run(); };
    if (!$('selectPhase').hidden) {
        if (e.key === 'Escape') stop(() => { if (state.adding && state.areas.length) { state.adding = false; edit(); } else api.close(); });
        else if (e.key === 'Enter') stop(() => take(wholeWindow()));
        return;
    }
    if (!$('notesView').hidden) { if (e.key === 'Escape') stop(() => { if (!$('big').hidden) $('big').hidden = true; else hideNotes(); }); return; }
    const writing = e.target.matches?.('textarea, input:not([type=checkbox])'), chosen = writing && e.target.selectionStart !== e.target.selectionEnd;
    if (e.key === 'Escape') return stop(() => { if (state.picked) { state.picked = null; draw(); } else leave(); });
    if (ctrl && e.key === 'Enter') return stop(() => { if (state.canNote) noteIt(); else copy(); });
    if (ctrl && k === 's') return stop(save);
    if (ctrl && k === 'c' && !chosen && !writing) return stop(copy);
    if (writing || e.altKey) return undefined;
    if (ctrl && k === 'z') return stop(e.shiftKey ? redo : undo);
    if (ctrl && k === 'y') return stop(redo);
    if (ctrl) return undefined;
    if (state.picked && (e.key === 'Delete' || e.key === 'Backspace')) return stop(remove);
    if (state.picked && WAYS[e.key]) return stop(() => nudge(...WAYS[e.key].map(v => v * (e.shiftKey ? 10 : 1))));
    if (TOOLS[k]) return stop(() => setTool(TOOLS[k]));
    if (/^[1-5]$/.test(k)) return stop(() => setColor(COLORS[Number(k) - 1]));
    return undefined;
});
addEventListener('resize', () => { if (!$('editPhase').hidden) draw(); });

// (for the tests)
window.__stCaptureState = () => ({ phase: $('selectPhase').hidden ? 'edit' : 'select', areas: state.areas.length, activeIdx: state.active, strokes: (area()?.strokes.length || 0) + state.hides.length, tool: state.tool, canNote: state.canNote, size: [state.cw, state.ch], scale: [state.scaleX, state.scaleY], picked: state.picked, items: all(), rect: area()?.rect, found: foundNow(), undo: state.undo.length, redo: state.redo.length });

(async () => {
    const data = await api.init(), k = data.scaleFactor || 1; [state.cw, state.ch] = data.contentSize || [1280, 720]; state.canNote = !!data.canNote; state.before = data.before;
    // Without the recorder (every released version) there is nobody to write to: it is a screenshot.
    $('btnNote').hidden = note.hidden = $('kindRow').hidden = !state.canNote; counted(data.notes || 0);
    if (!state.canNote) { document.querySelector('#writeView h1').textContent = 'Screenshot'; $('sideSub').textContent = 'Draw on it, cover what is private, then copy or save it.'; $('sideSub').hidden = false; $('btnCopy').classList.add('primary'); }
    if (state.before) { $('followText').textContent = state.before.word || 'without words'; $('followRow').hidden = false; }
    if (state.canNote && kept.word) { note.value = kept.word; say('Your words from before are still here.'); }
    const b = state.base; b.width = Math.max(1, Math.round(state.cw * k)); b.height = Math.max(1, Math.round(state.ch * k)); state.scaleX = b.width / Math.max(1, state.cw); state.scaleY = b.height / Math.max(1, state.ch);
    const ctx = b.getContext('2d'); ctx.fillStyle = '#0f1116'; ctx.fillRect(0, 0, b.width, b.height);
    for (const v of data.views || []) try { const img = new Image(); img.src = v.dataUrl; await img.decode(); ctx.drawImage(img, Math.round(v.bounds.x * state.scaleX), Math.round(v.bounds.y * state.scaleY), Math.round(v.bounds.width * state.scaleX), Math.round(v.bounds.height * state.scaleY)); } catch { /* that part stays empty */ }
    setTool(state.tool); setColor(state.color); choose(false);
})();
