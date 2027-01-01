// Co-pilot: the panel's part for connections of its own (own.cjs): the form, and the list of a service's models. Loaded after
// panel.js and uses its helpers. Everything from a service is shown as text.
'use strict';
const ownLists = new Map(); // id → { models, problem } of a service, asked once while the panel is open
let ownForm = null;         // { services, keys } while the form is open
let ownJob = 0;
const ownOf = id => profiles?.own?.find(c => c.id === id) || null;
const ownNow = () => ownOf($('#profileSel').value);
const big = n => (n >= 1000000 ? `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
const ownErr = e => { $('#ownErr').textContent = e ? String(e.message || e) : ''; };

// What belongs to the picked connection, below the picker.
function drawOwn() {
    const c = $('#ownForm').hidden ? ownNow() : null; // (the form stands alone)
    $('#ownRow').hidden = !c; if (!c) { shutModels(); $('#ownTune').hidden = true; return; }
    $('#btnOwnModel').textContent = c.model || 'Pick a model';
    $('#btnOwnModel').classList.toggle('primary', !c.model);
    $('#ownTune').hidden = !c.model;
    const box = $('#ownTune');
    if (box.dataset.of !== `${c.id} ${c.model}`) { box.dataset.of = `${c.id} ${c.model}`; fillTune(c); }
    else tuneHints(c);
}
function shutModels() { $('#ownModels').hidden = true; $('#btnOwnModel').setAttribute('aria-expanded', 'false'); }

// ---- the models ----
async function openModels({ again = false } = {}) {
    const c = ownNow(); if (!c) return;
    $('#ownModels').hidden = false; $('#btnOwnModel').setAttribute('aria-expanded', 'true');
    $('#ownSearch').value = ''; if (!again) $('#ownSearch').focus();
    if (again || !ownLists.get(c.id)?.models.length) {
        const job = ++ownJob; ownLists.delete(c.id); drawModels('Asking for its models…');
        let r; try { r = await P.invoke('ownModels', c.id); } catch (e) { r = { models: [], problem: String(e.message || e) }; }
        ownLists.set(c.id, r);
        if (job !== ownJob || ownNow()?.id !== c.id) return;
    }
    drawModels();
}
function drawModels(note = '') {
    const c = ownNow(); if (!c) return;
    const r = ownLists.get(c.id) || { models: [], problem: '' }, words = $('#ownSearch').value.toLowerCase().split(/\s+/).filter(Boolean), typed = $('#ownSearch').value.trim();
    const paid = r.models.some(m => m.sub === false) && r.models.some(m => m.sub); $('#ownSubRow').hidden = !paid;
    const by = new Map(r.models.map(m => [m.id, m])), fits = m => words.every(w => `${m.id} ${m.name || ''}`.toLowerCase().includes(w)) && !(paid && $('#ownSub').checked && m.sub === false);
    const of = ids => ids.map(id => by.get(id) || { id, name: id }).filter(fits), stars = new Set(c.stars || []), first = of(c.stars || []), used = of((c.recent || []).filter(x => !stars.has(x)));
    const shown = new Set([...first, ...used].map(m => m.id)), rest = r.models.filter(m => !shown.has(m.id) && fits(m)), MOST = 80;
    const line = m => {
        const d = el('div', 'model'), star = el('button', 'star', stars.has(m.id) ? '★' : '☆'), b = el('button', 'pick'), facts = [m.context ? big(m.context) : '', m.sub === false ? 'paid' : ''].filter(Boolean).join(', ');
        star.title = stars.has(m.id) ? 'Take the star off' : 'Keep it at the top'; star.setAttribute('aria-label', `${star.title}: ${m.id}`); star.setAttribute('aria-pressed', String(stars.has(m.id)));
        b.append(el('span', 'id', m.id), el('span', 'facts', facts)); b.title = m.name && m.name !== m.id ? m.name : ''; if (m.id === c.model) b.setAttribute('aria-current', 'true');
        star.addEventListener('click', () => ownDo(() => P.invoke('ownStar', c.id, m.id, !stars.has(m.id)), () => drawModels()));
        b.addEventListener('click', () => pickModel(m.id, by.get(m.id)));
        d.append(star, b); return d;
    };
    const part = (title, list) => (list.length ? [el('h4', null, title), ...list.map(line)] : []);
    const out = [...part('Starred', first), ...part('Used last', used), ...part(first.length || used.length ? 'All' : '', rest.slice(0, MOST))].filter(x => x.tagName !== 'H4' || x.textContent);
    if (rest.length > MOST) out.push(el('div', 'where', `${rest.length - MOST} more: type a part of the name.`));
    if (typed && !by.has(typed) && !/\s/.test(typed)) { const b = el('button', 'pick typed', `Use "${typed}"`); b.addEventListener('click', () => pickModel(typed)); out.push(b); }
    $('#ownList').replaceChildren(...out);
    $('#ownNote').textContent = note || r.problem || (r.models.length && !out.length ? 'None with that name.' : '');
}
async function ownDo(fn, then = () => {}) { try { profiles.own = await fn(); drawOwn(); renderWhere(); then(); } catch (e) { showError(e); } }
const pickModel = (model, facts) => ownDo(() => P.invoke('ownPick', ownNow().id, model, facts || null), () => { shutModels(); $('#btnOwnModel').focus(); loadOptions(); loadTray(); });
$('#btnOwnModel').addEventListener('click', () => ($('#ownModels').hidden ? openModels() : shutModels()));
$('#btnOwnAgain').addEventListener('click', () => openModels({ again: true }));
$('#ownSearch').addEventListener('input', () => drawModels());
$('#ownSub').addEventListener('change', () => { try { localStorage.ownSub = $('#ownSub').checked ? '1' : ''; } catch { /* not kept */ } drawModels(); });
try { $('#ownSub').checked = localStorage.ownSub === '1'; } catch { /* off */ }
$('#ownSearch').addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); shutModels(); $('#btnOwnModel').focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); $('#ownList .pick')?.focus(); }
    if (e.key === 'Enter') { e.preventDefault(); const l = [...$('#ownList').querySelectorAll('.pick')]; (l.find(b => b.querySelector('.id')?.textContent === $('#ownSearch').value.trim()) || l[0])?.click(); }
});
$('#ownList').addEventListener('keydown', e => {
    const l = [...$('#ownList').querySelectorAll('.pick')], i = l.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); shutModels(); $('#btnOwnModel').focus(); }
    if (i >= 0 && /^Arrow(Down|Up)$/.test(e.key)) { e.preventDefault(); (e.key === 'ArrowDown' ? l[i + 1] : l[i - 1] || $('#ownSearch'))?.focus(); }
});

// ---- its numbers: empty is automatic ----
const TUNE = { context: '#tuneContext', reply: '#tuneReply', temperature: '#tuneTemp', effort: '#tuneEffort', post: '#tunePost' };
function tuneHints(c) {
    const s = c.sizes, own = c.models?.[c.model] || {}, auto = c.auto || s;
    $('#tuneContext').placeholder = `Automatic (${fmt(auto.context)})`; $('#tuneReply').placeholder = `Automatic (${fmt(auto.reply)})`; $('#tuneTemp').placeholder = 'Automatic';
    $('#tuneSays').textContent = s.takes && s.context > s.takes ? `The model takes ${fmt(s.takes)} tokens: this context is too large for it.` : !s.known && !own.context ? 'How much this model takes isn\'t known. Set its context if you know it.' : '';
}
function fillTune(c) { const own = c.models?.[c.model] || {}; for (const [k, s] of Object.entries(TUNE)) $(s).value = own[k] ?? (k === 'effort' ? 'auto' : ''); tuneHints(c); }
for (const s of Object.values(TUNE)) $(s).addEventListener('change', () => { const c = ownNow(); if (!c) return; ownDo(() => P.invoke('ownTune', c.id, c.model, Object.fromEntries(Object.entries(TUNE).map(([k, q]) => [k, $(q).value]))), () => { fillTune(ownNow()); loadOptions(); loadTray(); }); });

// ---- the form ----
async function openForm(id = null) {
    shutModels(); ownErr(''); const c = id ? ownOf(id) : null;
    try { ownForm = await P.invoke('ownForm'); } catch (e) { showError(e); goJob(); return; }
    $('#ownForm').hidden = false; drawOwn(); $('#ownForm').dataset.id = id || ''; $('#ownTitle').textContent = c ? 'Change this connection' : 'New connection';
    // (a service with a saved key comes first: it is ready with two clicks)
    const has = s => ownForm.keys[s.key]?.length, opt = s => { const o = el('option', null, s.name); o.value = s.id; return o; }, group = (label, l) => { const g = el('optgroup'); g.label = label; g.append(...l.map(opt)); return g; };
    const ready = ownForm.services.filter(s => has(s) && !s.address), others = ownForm.services.filter(s => !has(s) && !s.address), own = ownForm.services.filter(s => s.address);
    $('#ownSource').replaceChildren(...[['Key saved in SillyTavern', ready], ['Other services', others], ['Your own', own]].filter(x => x[1].length).map(x => group(...x)));
    $('#ownSource').value = c?.source || (ready[0] || others[0]).id;
    $('#ownUrl').value = c?.url || ''; $('#ownName').value = c?.name || ''; $('#ownKeyNew').value = ''; $('#btnOwnRemove').hidden = !c; $('#btnOwnRemove').textContent = 'Remove';
    drawForm(c?.secretId, c?.region); $('#ownSource').focus();
}
function drawForm(keyId = null, region = '') {
    const s = ownForm.services.find(x => x.id === $('#ownSource').value), keys = ownForm.keys[s.key] || [], sel = $('#ownKey'), opt = (v, t) => { const o = el('option', null, t); o.value = v; return o; };
    $('#ownUrlRow').hidden = !s.address; $('#ownRegionRow').hidden = !s.regions; if (s.regions) { $('#ownRegion').replaceChildren(...s.regions.map(r => opt(...r))); $('#ownRegion').value = region || s.regions[0][0]; }
    sel.replaceChildren(...(s.address ? [opt('', 'No key')] : []), ...keys.map(k => opt(k.id, `${k.label || 'Saved key'}${k.end ? ` (…${k.end})` : ''}${k.active ? ', in use in SillyTavern' : ''}`)), opt('+', 'A new key…'));
    sel.value = keyId && keys.some(k => k.id === keyId) ? keyId : s.address ? '' : (keys.find(k => k.active) || keys[0])?.id || '+';
    if (keyId && !keys.some(k => k.id === keyId)) ownErr('Its key isn\'t in SillyTavern any more. Pick another one.');
    drawKey();
}
const drawKey = () => { $('#ownKeyRow').hidden = $('#ownKey').value !== '+'; };
function shutForm() { $('#ownForm').hidden = true; if (profiles) drawOwn(); $('#ownKeyNew').value = ''; ownForm = null; }
$('#ownSource').addEventListener('change', () => { ownErr(''); drawForm(); });
$('#ownKey').addEventListener('change', () => { drawKey(); if ($('#ownKey').value === '+') $('#ownKeyNew').focus(); });
$('#btnOwnEdit').addEventListener('click', () => openForm(ownNow()?.id));
$('#btnOwnCancel').addEventListener('click', shutForm);
$('#ownForm').addEventListener('input', () => ownErr(''));
$('#ownForm').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); shutForm(); $('#profileSel').focus(); } });
$('#ownForm').addEventListener('submit', async e => {
    e.preventDefault(); ownErr('');
    const id = $('#ownForm').dataset.id, was = id ? ownOf(id) : null, fresh = $('#ownKey').value === '+', keyValue = fresh ? $('#ownKeyNew').value.trim() : '', source = $('#ownSource').value;
    if (fresh && !keyValue) { ownErr('Paste the key first.'); $('#ownKeyNew').focus(); return; }
    $('#btnOwnSave').disabled = true;
    try {
        const r = await P.invoke('ownSave', { id: id || null, source, url: $('#ownUrl').value, region: $('#ownRegionRow').hidden ? '' : $('#ownRegion').value, name: $('#ownName').value, secretId: fresh ? null : $('#ownKey').value, keyValue, model: was && was.source === source ? was.model : '' });
        ownLists.delete(r.id); profiles.own = r.own; st.profileId = r.id; shutForm(); renderProfiles(); loadOptions(); loadTray();
        if (!ownNow()?.model) openModels();
    } catch (err) { ownErr(err); } finally { $('#btnOwnSave').disabled = false; }
});
$('#btnOwnRemove').addEventListener('click', async () => {
    const b = $('#btnOwnRemove'); if (b.textContent === 'Remove') { b.textContent = 'Remove it: sure?'; return; }
    try { const id = $('#ownForm').dataset.id, r = await P.invoke('ownRemove', id); ownLists.delete(id); profiles.own = r.own; st.profileId = null; shutForm(); renderProfiles(); loadOptions(); loadTray(); } catch (e) { ownErr(e); }
});
