// The page of the add-on Chat (addons/chat/main.cjs answers its calls). Everything from a service or a file is shown as text.
import { writer } from './md.js';

const P = window.desktopPage, $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('class', 'i'); u.setAttribute('href', `#i-${name}`); s.append(u); return s; };
const tool = (name, label, fn) => { const b = el('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.append(icon(name)); b.addEventListener('click', fn); return b; };
let conns = { list: [], id: null }, chats = [], busy = new Set();
let open = null;    // id of the chat that is shown, null: a new one
let live = null;    // the answer that is coming in: { chat, text, think, started, thinkMs, ui }
let opening = 0;

const conn = () => conns.list.find(c => c.id === conns.id) || null;
function problem(e) { $('problem').textContent = e ? String(e.message || e) : ''; $('problem').hidden = !e; }
const tryIt = async fn => { problem(null); try { return await fn(); } catch (e) { problem(e); } };

// ---- the list of chats ----
function dayOf(at) {
    const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), now = new Date(), d = new Date(at), ago = Math.round((day(now) - day(d)) / 86400000);
    return ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago < 7 ? 'Last 7 days' : d.toLocaleDateString(document.documentElement.lang || 'en', { month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
function drawList() {
    if ($('list').querySelector('input')) return; // (a name is being typed)
    const out = []; let last = '';
    for (const c of chats) {
        const day = dayOf(c.changed); if (day !== last) { out.push(el('h3', null, day)); last = day; }
        const row = el('div', `chat${c.id === open ? ' on' : ''}${busy.has(c.id) ? ' busy' : ''}`), name = el('button', 'name', c.title), tools = el('span', 'tools');
        row.dataset.id = c.id; name.type = 'button'; name.title = c.title; if (c.id === open) name.setAttribute('aria-current', 'true');
        name.addEventListener('click', () => show(c.id)); name.addEventListener('dblclick', () => rename(row, c));
        name.addEventListener('keydown', e => { if (e.key === 'F2') rename(row, c); if (e.key === 'Delete') remove(c); });
        tools.append(tool('pencil', 'Rename', () => rename(row, c)), tool('trash', 'Delete', () => remove(c)));
        row.append(name, tools); out.push(row);
    }
    const at = $('list').scrollTop; $('list').replaceChildren(...out); $('list').scrollTop = at;
}
function rename(row, c) {
    const box = el('input'); box.type = 'text'; box.value = c.title; box.maxLength = 120; box.setAttribute('aria-label', 'Name of the chat');
    row.replaceChildren(box); box.focus(); box.select();
    let done = false;
    const end = async keep => { if (done) return; done = true; const t = box.value.trim(); box.remove(); if (keep && t && t !== c.title) await tryIt(async () => { chats = await P.invoke('rename', c.id, t); }); drawList(); };
    box.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); });
    box.addEventListener('blur', () => end(true));
}
let toastTimer = 0;
async function remove(c) {
    await tryIt(async () => {
        chats = await P.invoke('remove', c.id); busy.delete(c.id);
        if (open === c.id) await show(null); else drawList();
        $('toastText').textContent = 'Chat deleted.'; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 12000);
        $('btnUndo').onclick = () => tryIt(async () => { $('toast').hidden = true; chats = await P.invoke('bringBack', c.id); await show(c.id); });
    });
}

// ---- the chat ----
const nearEnd = () => $('scroll').scrollHeight - $('scroll').scrollTop - $('scroll').clientHeight < 60;
const toEnd = () => { $('scroll').scrollTop = $('scroll').scrollHeight; $('btnDown').hidden = true; };
const seconds = ms => { const s = Math.max(1, Math.round(ms / 1000)); return s === 1 ? '1 second' : s < 90 ? `${s} seconds` : `${Math.round(s / 60)} minutes`; };

function thinkBox() { const d = el('details', 'think'), s = el('summary', null, 'Thinking…'), t = el('div'); d.append(s, t); d.hidden = true; return { d, s, t }; }
function aiShell() { const box = el('div', 'ai'), think = thinkBox(), body = el('div', 'body'); box.append(think.d, body); return { box, think, body }; }
function endOf(box, m, last) {
    if (m.error) box.append(el('p', 'note err', m.error));
    else if (m.stopped) box.append(el('p', 'note', 'Stopped.'));
    else if (m.cut) box.append(el('p', 'note', 'The answer stopped here because it reached the model\'s limit.'));
    const acts = el('div', 'acts');
    if (m.text) { const b = tool('copy', 'Copy the answer', async () => { await tryIt(() => P.invoke('copy', m.text)); b.replaceChildren(icon('check')); setTimeout(() => b.replaceChildren(icon('copy')), 1200); }); acts.append(b); }
    if (last && (m.error || (m.stopped && !m.text))) { const b = el('button', 'again'); b.type = 'button'; b.append(icon('refresh'), 'Try again'); b.addEventListener('click', () => tryIt(() => P.invoke('again', open))); acts.append(b); }
    if (m.model) acts.append(el('span', null, m.model));
    box.append(acts);
}
function drawMessage(m, last) {
    if (m.role === 'user') return el('div', 'me', m.text);
    const { box, think, body } = aiShell(); box.dataset.id = m.id;
    if (m.think?.trim()) { think.d.hidden = false; think.t.textContent = m.think.trim(); think.s.textContent = m.thinkMs ? `Thought for ${seconds(m.thinkMs)}` : 'Thoughts'; }
    if (m.text) { const w = writer(body); w.write(m.text); w.end(); }
    endOf(box, m, last);
    return box;
}
function drawEmpty() {
    const box = el('div', 'empty');
    if (!conns.list.length) { const b = el('button', 'btn primary', 'Connect to an AI'); b.type = 'button'; b.id = 'btnFirst'; b.addEventListener('click', () => openForm()); box.append(el('p', null, 'Pick a service and a key, and you can write.'), b); } else if (!conn()?.model) { const b = el('button', 'btn primary', 'Pick a model'); b.type = 'button'; b.addEventListener('click', e => { e.stopPropagation(); openModels(); }); box.append(b); } else box.append(el('p', null, 'What would you like to know?'));
    $('log').replaceChildren(box);
}
async function show(id, { focus = true } = {}) {
    keepDraft(); problem(null); shutModels();
    const job = ++opening; let c = null;
    if (id) { c = await tryIt(() => P.invoke('chat', id)); if (!c || job !== opening) return; } else { const s = await tryIt(() => P.invoke('state')); if (!s || job !== opening) return; c = { messages: [], draft: s.draft }; }
    open = id; live = null;
    if (c.messages.length || c.answer) { const end = c.answer ? -1 : c.messages.length - 1; $('log').replaceChildren(...c.messages.map((m, i) => drawMessage(m, i === end))); } else drawEmpty();
    if (c.answer) startLive(id, c.answer);
    $('text').value = c.draft || ''; fit(); drawList(); drawSend(); toEnd();
    if (focus) $('text').focus();
}

// ---- an answer that is coming in ----
function startLive(chat, a) {
    const ui = aiShell(), wait = el('p', 'wait', 'Waiting for the answer…');
    $('log').querySelectorAll('.again').forEach(b => b.remove()); $('log').querySelector('.empty')?.remove();
    ui.box.append(wait); $('log').append(ui.box);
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
    if (p.thinkMs) ui.think.s.textContent = `Thought for ${seconds(p.thinkMs)}`;
    if (at) toEnd(); else $('btnDown').hidden = false;
}
P.onMessage(m => {
    if (m.type === 'start') {
        busy.add(m.chat); drawList();
        // (after "Try again" the failed answer goes)
        if (m.chat === open) { const l = $('log').lastElementChild; if (l?.classList.contains('ai') && l.querySelector('.again')) l.remove(); startLive(m.chat, m.answer); drawSend(); toEnd(); }
    } else if (m.type === 'piece') { if (live && live.chat === m.chat) piece(m); } else if (m.type === 'end') {
        busy.delete(m.chat); chats = m.chats;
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
    b.textContent = on ? 'Stop' : 'Send'; b.classList.toggle('primary', !on); b.disabled = !on && !$('text').value.trim();
}
let draftTimer = 0, draftOf;
function keepDraft() { if (!draftTimer) return; clearTimeout(draftTimer); draftTimer = 0; P.invoke('draft', draftOf, $('text').value).catch(() => {}); }
let sending = false;
async function sendIt() {
    if (sending) return;
    if (open && busy.has(open)) { await tryIt(() => P.invoke('stop', open)); return; }
    const text = $('text').value; if (!text.trim()) return;
    if (!conns.list.length) { openForm(); return; }
    if (!conn()?.model) { openModels(); return; }
    sending = true; clearTimeout(draftTimer); draftTimer = 0;
    const was = open;
    try {
        problem(null);
        const r = await P.invoke('send', was, text);
        chats = r.chats;
        if (open === was) { open = r.id; $('text').value = ''; fit(); await show(r.id); } else drawList();
    } catch (e) { problem(e); } finally { sending = false; drawSend(); } // (what was typed is still in the box)
}
$('text').addEventListener('input', () => { fit(); drawSend(); draftOf = open; clearTimeout(draftTimer); draftTimer = setTimeout(keepDraft, 500); });
$('text').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!(open && busy.has(open))) sendIt(); } });
$('btnSend').addEventListener('click', sendIt);
$('btnNew').addEventListener('click', () => show(null));
$('btnDown').addEventListener('click', toEnd);
$('scroll').addEventListener('scroll', () => { if (nearEnd()) $('btnDown').hidden = true; });
$('box').addEventListener('click', e => { if (e.target === $('box')) $('text').focus(); });
addEventListener('blur', keepDraft);
$('log').addEventListener('click', async e => {
    const a = e.target.closest('a'); if (a) { e.preventDefault(); const h = a.getAttribute('href'); if (h) P.invoke('link', h); return; }
    const b = e.target.closest('.code .copy'); if (!b) return;
    await tryIt(() => P.invoke('copy', b.closest('.code').querySelector('pre').textContent.replace(/\n$/, ''))); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1200);
});

// ---- the model ----
const lists = new Map(); // connection → { models, problem }
const big = n => (n >= 1000000 ? `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
function drawConn() {
    const c = conn();
    $('modelName').textContent = !c ? 'Connect to an AI' : c.model || 'Pick a model'; $('btnModel').title = c?.model || '';
    $('serviceName').textContent = c ? c.name : '';
    const opts = conns.list.map(x => { const o = el('option', null, x.name); o.value = x.id; return o; }), more = el('option', null, 'New connection…'); more.value = '+';
    $('conn').replaceChildren(...opts, more); $('conn').value = c?.id || '+';
    if ($('log').querySelector('.empty')) drawEmpty();
}
function setConns(x) { conns = x; drawConn(); }
function shutModels() { $('pop').hidden = true; $('btnModel').setAttribute('aria-expanded', 'false'); }
async function openModels(fresh = false) {
    const c = conn(); if (!c) { openForm(); return; }
    $('pop').hidden = false; $('btnModel').setAttribute('aria-expanded', 'true'); if (!fresh) $('find').value = ''; $('find').focus();
    if (fresh || !lists.get(c.id)?.models.length) {
        lists.delete(c.id); drawModels('Asking for its models…');
        let r; try { r = { models: await P.invoke('models', c.id), problem: '' }; } catch (e) { r = { models: [], problem: String(e.message) }; }
        lists.set(c.id, r);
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
        const on = c.stars.includes(m.id), d = el('div', 'model'), star = el('button', 'star', on ? '★' : '☆'), b = el('button', 'pick'), facts = [m.context ? big(m.context) : '', m.sub === false ? 'paid' : ''].filter(Boolean).join(', ');
        star.type = b.type = 'button'; star.title = on ? 'Take the star off' : 'Keep it at the top'; star.setAttribute('aria-label', `${star.title}: ${m.id}`); star.setAttribute('aria-pressed', String(on));
        b.append(el('span', 'id', m.id), el('span', 'facts', facts)); if (m.name && m.name !== m.id) b.title = m.name; if (m.id === c.model) b.setAttribute('aria-current', 'true');
        star.addEventListener('click', e => { e.stopPropagation(); tryIt(async () => { setConns(await P.invoke('star', c.id, m.id, !on)); drawModels(); }); });
        b.addEventListener('click', () => pick(m.id, by.get(m.id)));
        d.append(star, b); return d;
    };
    const part = (title, l) => (l.length ? [...(title ? [el('h4', null, title)] : []), ...l.map(line)] : []);
    const out = [...part('Starred', first), ...part('Used last', used), ...part(first.length || used.length ? 'All' : '', rest.slice(0, MOST))];
    if (rest.length > MOST) out.push(el('p', 'small muted', `${rest.length - MOST} more: type a part of the name.`));
    if (typed && !by.has(typed) && !/\s/.test(typed)) { const b = el('button', 'typed link', `Use "${typed}"`); b.type = 'button'; b.addEventListener('click', () => pick(typed)); out.push(b); }
    $('models').replaceChildren(...out);
    $('modelsNote').textContent = note || r.problem || (r.models.length && !out.length ? 'None with that name.' : ''); $('modelsNote').classList.toggle('err', !note && !!r.problem);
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
document.addEventListener('pointerdown', e => { if (!$('pop').hidden && !$('pop').contains(e.target) && !$('btnModel').contains(e.target)) shutModels(); });

// ---- the form ----
let form = null; // { services, was } while it is open
async function openForm(was = null) {
    shutModels(); const list = await tryIt(() => P.invoke('form')); if (!list) return;
    form = { services: list, was };
    const group = (label, l) => { const g = el('optgroup'); g.label = label; g.append(...l.map(s => { const o = el('option', null, s.name); o.value = s.id; return o; })); return g; };
    const has = s => s.saved.length && !s.address, ready = list.filter(has), rest = list.filter(s => !has(s) && !s.address);
    $('fService').replaceChildren(...[['Key saved in SillyTavern', ready], ['Other services', rest], ['Your own', list.filter(s => s.address)]].filter(x => x[1].length).map(x => group(...x)));
    $('fService').value = was?.source || (ready[0] || rest[0]).id;
    $('formTitle').textContent = was ? 'Change this connection' : 'Connect to an AI'; $('fUrl').value = was?.url || ''; $('fName').value = was?.name || ''; $('fNameRow').hidden = !was;
    $('btnRemove').hidden = !was; $('btnRemove').textContent = 'Remove'; $('fErr').textContent = ''; $('fNew').value = '';
    drawForm(); $('formBack').hidden = false; $('fService').focus();
}
function drawForm() {
    const s = form.services.find(x => x.id === $('fService').value), same = form.was?.source === s.id ? form.was : null, opt = (v, t) => { const o = el('option', null, t); o.value = v; return o; };
    $('fUrlRow').hidden = !s.address; $('fRegionRow').hidden = !s.regions; if (s.regions) { $('fRegion').replaceChildren(...s.regions.map(r => opt(...r))); $('fRegion').value = same?.region || s.regions[0][0]; }
    const keep = same?.key && same.key.st === undefined ? [opt('keep', `The one I pasted${same.key.end ? ` (…${same.key.end})` : ''}`)] : [];
    $('fKey').replaceChildren(...keep, ...(s.address ? [opt('none', 'No key')] : []), ...s.saved.map(k => opt(`st:${k.id}`, `Saved in SillyTavern: ${k.label || 'key'}${k.end ? ` (…${k.end})` : ''}`)), opt('new', 'A new key…'));
    const saved = same?.key?.st !== undefined ? s.saved.find(k => k.id === same.key.st) : s.saved.find(k => k.active) || s.saved[0];
    $('fKey').value = keep.length ? 'keep' : saved ? `st:${saved.id}` : s.address ? 'none' : 'new';
    if (same?.key?.st !== undefined && !saved) $('fErr').textContent = 'Its key isn\'t in SillyTavern any more. Pick another one.';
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
    if (k === 'new' && !$('fNew').value.trim()) { $('fErr').textContent = 'Paste the key first.'; $('fNew').focus(); return; }
    const key = k === 'keep' ? null : k === 'none' ? { none: true } : k === 'new' ? { text: $('fNew').value } : { st: k.slice(3) };
    $('btnSave').disabled = true;
    try {
        const now = await P.invoke('connect', { id: form.was?.id || null, source: $('fService').value, url: $('fUrl').value, region: $('fRegion').value, name: $('fName').value, key });
        lists.delete(now.id); setConns(now); shutForm(); if (conn().model) $('text').focus(); else openModels();
    } catch (err) { $('fErr').textContent = String(err.message); } finally { $('btnSave').disabled = false; }
});
$('btnRemove').addEventListener('click', async () => {
    if ($('btnRemove').textContent === 'Remove') { $('btnRemove').textContent = 'Remove it: sure?'; return; }
    try { setConns(await P.invoke('disconnect', form.was.id)); shutForm(); } catch (e) { $('fErr').textContent = String(e.message); }
});

// ---- start ----
tryIt(async () => { const s = await P.invoke('state'); chats = s.chats; busy = new Set(s.running); setConns(s.connections); await show(s.running[0] || null); });
