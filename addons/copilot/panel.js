// Co-pilot: the side panel. Everything from the model or from SillyTavern is
// shown as text (textContent), never as HTML.
'use strict';
const $ = s => document.querySelector(s);
const P = window.desktopPanel;
let st = null;          // the main part's state
let tab = null;         // the SillyTavern tab beside the panel
let profiles = null;    // { available, profiles, selected, error }
let retry = null;       // a failed profile list is asked again
let target = null;      // the session Rename / Delete were opened for

const REASONS = {
    'other-tab': 'The co-pilot works on this PC\'s SillyTavern, the one the launcher uses. Switch to its tab.',
    'server-stopped': 'SillyTavern isn\'t running. Start it from the launcher.',
};

// Several at once (a click, a push, another window): only the newest answer is
// drawn, an older one that comes in late never goes over it. Everyone waits
// for the newest.
let newest = null;
function refresh() {
    const job = (async () => {
        const t = await P.tab(), s = await P.invoke('state', t);
        if (newest !== job) return newest; // (null: an action's own answer was drawn meanwhile)
        tab = t;
        st = s;
        return drawAll();
    })();
    newest = job;
    return job;
}
function drawAll() {
    render();
    if (st.available && (!profiles || profiles.error || profileLost())) loadProfiles();
    loadTray();
    if ($('#input').value.trim()) lookForBook(); // (another session, or a reply came in)
}

// Asked again whenever it failed (SillyTavern's page still loading after a
// server start) and when the picker gets focus (profiles edited meanwhile).
// The picked profile wasn't in the list last time (deleted, or SillyTavern was
// still loading): looked for again now and then, so the panel doesn't go on
// saying so when it is back.
let looked = 0;
const profileLost = () => !!st.profileId && !profiles?.profiles?.some(p => p.id === st.profileId) && !ownOf(st.profileId) && Date.now() - looked > 3000;
async function loadProfiles() {
    clearTimeout(retry);
    looked = Date.now();
    try { profiles = await P.invoke('profiles'); } catch (e) { profiles = { available: false, profiles: [], selected: null, error: String(e.message || e) }; }
    if (st && 'profileId' in profiles) st.profileId = profiles.profileId;
    renderProfiles();
    if (profiles.error && st?.available) retry = setTimeout(loadProfiles, 2000);
}

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

function render() {
    const typing = document.activeElement?.closest?.('.remembered');
    if (lineEditing && typing) { lineEditing.focus = true; lineEditing.at = document.activeElement.selectionStart ?? undefined; }
    // (a change being edited keeps its cursor, and the list its place)
    const box = document.activeElement?.closest?.('.edit') ? document.activeElement : null;
    const writing = box && { part: box.dataset.part, n: box.dataset.n, a: box.selectionStart, b: box.selectionEnd };
    // (so do the wish for another version, and the arrows between the versions)
    const wished = document.activeElement?.closest?.('.versionbox input') && { a: document.activeElement.selectionStart, b: document.activeElement.selectionEnd }, arrow = document.activeElement?.dataset?.focus;
    const s = $('#state');
    s.dataset.state = st.available ? 'ok' : st.reason;
    s.hidden = st.available;
    s.textContent = st.available ? '' : REASONS[st.reason] || '';
    $('#title').textContent = $('#btnFind').title = st.current?.name || 'New session';
    { const n = changesOf().filter(({ p }) => ['applied', 'failed'].includes(p.state)).length; $('#btnChanges .n').textContent = n ? String(n) : ''; }
    $('#btnRename').disabled = $('#btnDelete').disabled = !st.current;
    // Conversation
    const log = $('#log');
    const msgs = st.current?.messages || [], top = log.scrollTop, atEnd = log.scrollHeight - top - log.clientHeight < 60;
    // The question of the latest reply can be answered with a click.
    const lastAsk = !st.busy && msgs.length && msgs.at(-1).role === 'assistant' && msgs.at(-1).ask ? msgs.length - 1 : -1;
    const busyHere = !!st.busy && st.busy.sessionId === st.current?.id;
    const items = msgs.map((m, i) => withDots(m, i, msgs, message(m, false, i === lastAsk, leftOut(msgs, i, busyHere), (!msgs[i + 1] || msgs[i + 1].role === 'user') && !(busyHere && i === msgs.length - 1))));
    if (!st.busy && msgs.length && st.available) items.push(turnActions(msgs));
    const upTo = st.current?.summary?.upTo;
    if (upTo > 0 && upTo <= msgs.length) items.splice(upTo, 0, divider());
    if (busyHere) items.push(message({ role: 'assistant', content: st.busy.text || st.busy.hint || (st.busy.what === 'summary' ? 'Summarizing the older messages…' : st.busy.what === 'version' ? 'Writing another version…' : st.busy.what === 'wait' ? 'The provider is busy. Trying again in a moment…' : st.busy.what === 'reply' ? 'Waiting for a test reply…' : st.busy.what === 'try' ? 'Trying it in the test SillyTavern…' : st.busy.what === 'check' ? 'Checking your extensions in the test SillyTavern. This takes a minute or two…' : st.busy.asks ? 'May I use the internet?' : st.busy.what === 'web' ? 'Looking on the internet…' : '') }, true));
    if (busyHere) { showThinking(items.at(-1), st.busy.thinking); showAbout(items.at(-1), st.busy.note); }
    if (busyHere && st.busy.asks) items.push(askInternet(st.busy.asks));
    // Another session is answering: say which; Stop is only offered there.
    if (st.busy && !busyHere) {
        const other = (st.sessions || []).find(x => x.id === st.busy.sessionId);
        items.push(el('div', 'note', `Answering in "${other?.name || 'another session'}"…`));
    }
    if (talkNote && talkNote.sid !== st.current?.id) talkNote = null;
    if (talkNote) items.push(talkNote.draw());
    if (!items.length) items.push(welcome());
    // (what was opened in a message stays open when the list is drawn again)
    const opened = drawn.id === st.current?.id ? [...log.children].map(c => [...c.querySelectorAll('details:not(.live)')].map(d => d.open)) : [];
    log.replaceChildren(...items);
    opened.forEach((l, i) => { const all = l.some(Boolean) ? [...(log.children[i]?.querySelectorAll('details:not(.live)') || [])] : []; if (all.length >= l.length) l.forEach((o, k) => { if (o) all[k].open = true; }); });
    if (sticky && (sticky.sid !== st.current?.id || sticky.n !== msgs.length)) sticky = null;
    if (sticky) log.append(el('div', 'msg err', sticky.text));
    // Down for something new, or when it was there already; else the place stays
    // (a click on a change in a long reply doesn't lose it).
    const fresh = drawn.id !== st.current?.id || drawn.n !== msgs.length || !!sticky && !sticky.seen;
    log.scrollTop = !cardEditing && (fresh || atEnd || busyHere && atEnd) ? log.scrollHeight : top;
    drawn = { id: st.current?.id, n: msgs.length };
    if (sticky) sticky.seen = true;
    if (wished) { const i = log.querySelector('.versionbox input'); if (i) { i.focus(); i.setSelectionRange(wished.a, wished.b); } }
    if (arrow) { const all = [...log.querySelectorAll('[data-focus]')], b = all.find(x => x.dataset.focus === arrow); (b?.disabled ? all.find(x => !x.disabled && x.parentNode === b.parentNode) : b)?.focus(); }
    if (writing) { const i = log.querySelector(`.edit [data-part="${writing.part}"][data-n="${writing.n}"]`); if (i) { i.focus(); i.setSelectionRange(writing.a, writing.b); } }
    renderSteps(busyHere, lastAsk >= 0);
    $('#askOnly').checked = !!st.current?.askOnly;
    if (replacing && replacing.id !== st.current?.id) stopReplacing({ back: true });
    if (!$('#memoryBox').hidden) renderMemory(); // (a reply may have saved a line)
    // Send / Stop
    if (st.available && !optionsRead) { optionsRead = true; loadOptions(); }
    const b = $('#btnSend');
    b.dataset.mode = busyHere ? 'stop' : 'send';
    b.title = busyHere ? 'Stop' : 'Send'; b.setAttribute('aria-label', b.title);
    b.disabled = st.busy ? !busyHere : !st.available;
    $('#input').disabled = !st.available;
    $('#trayPrivate').hidden = !st.current?.private;
}

let optionsRead = false;
let drawn = { id: null, n: 0 }; // what the list showed last
let sticky = null;              // an error under the conversation: it stays when the list is drawn again
// ---- the plan of a big job ----
const MARK = { todo: '○', doing: '◐', waiting: '◐', done: '✓', dropped: '–' };
let stepsShut = true; // only the one it is at is shown
function renderSteps(busy, asking) {
    const list = st.steps || [], left = list.filter(x => !['done', 'dropped'].includes(x.state));
    const done = list.length - left.length;
    $('#steps').hidden = $('#stepsHead').hidden = $('#progress').hidden = !list.length;
    if (!list.length) return;
    $('#stepsHead').textContent = left.length ? `Step ${done + 1} of ${list.length}` : `All ${list.length} steps done`;
    $('#stepsHead').setAttribute('aria-expanded', String(!stepsShut));
    $('#progress i').style.width = `${Math.round(done / list.length * 100)}%`;
    $('#stepsList').classList.toggle('short', stepsShut);
    const now = left.find(x => x.state !== 'todo') || left[0];
    $('#stepsList').replaceChildren(...list.map(x => {
        const li = el('li', x.state); if (x === now) li.dataset.now = '';
        li.append(el('span', 'mark', MARK[x.state]), el('span', 'text', x.text));
        if (x.state === 'waiting') li.append(el('span', 'hint', 'apply or reject'));
        return li;
    }));
    // (a question is answered first, open changes are decided first)
    $('#btnGoOn').hidden = busy || !!st.busy || asking || !left.length || left.some(x => x.state === 'waiting') || !st.available;
    $('#btnStepsClose').hidden = stepsShut;
    $('#btnStepsKeep').hidden = !!left.length || list.filter(x => x.state === 'done').length < 3;
}
const sid = () => st?.current?.id ?? null; // (a second window may open another session: the main part refuses then)
const goOn = () => { stopReplacing({ back: true }); return P.invoke('goOn', sid()).then(refresh, showError); };
$('#stepsHead').addEventListener('click', () => { stepsShut = !stepsShut; render(); });
$('#btnGoOn').addEventListener('click', goOn);
// (only written into the message box: the user sends it)
$('#btnStepsKeep').addEventListener('click', () => { const i = $('#input'); i.value = 'Save how we did this job as a skill, with what I corrected, so that you can do the next one the same way.'; i.dispatchEvent(new Event('input')); i.focus(); });
$('#btnStepsClose').addEventListener('click', () => P.invoke('stepsDismiss').then(refresh, showError));

// ---- the last turn once more ----
let replacing = null; // the last message being changed: { id: its session, at: when it was sent, draft: what was in the box }
// Copies a text, and says so for a moment on the button itself (its sign is in panel.css: it is no word of the message)
function copyButton(name, text, words = '') {
    const b = el('button', 'copy', words); b.title = name; if (!words) b.setAttribute('aria-label', name);
    b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(text()); } catch (e) { showError(e); return; }
        b.classList.add('done'); if (words) b.textContent = 'Copied'; setTimeout(() => { b.classList.remove('done'); b.textContent = words; }, 1400);
    });
    return b;
}
// The whole conversation, as somebody would paste it somewhere: who said what, without the look-ups
const allText = msgs => msgs.filter(m => !['lookup', 'note'].includes(m.role) && m.content).map(m => `**${m.role === 'user' ? 'You' : 'Co-pilot'}:**\n${m.content}`).join('\n\n');
function turnActions(msgs) {
    const at = msgs.findLastIndex(m => m.role === 'user'), row = el('div', 'turnacts');
    // (the message of the last answer was deleted: nothing to ask again)
    { const l = msgs.slice(at + 1).filter(m => !m.gone); if (l.filter((m, i) => m.role === 'assistant' && ((!m.lookups && !m.again) || i === l.length - 1)).length > 1) return row; }
    // It broke off after finished steps: on from there. (The same rule as brokeOff in main.cjs)
    const rest = at < 0 ? [] : msgs.slice(at + 1), end = rest.at(-1), broke = end?.role === 'assistant' && (end.error || end.stopped) && !end.lookups && !end.proposals;
    if (broke) rest.pop();
    if (rest.at(-1)?.lookups && !rest.at(-1).proposals) rest.pop();
    if ((rest.length || (broke && end.failedBy === 'broke')) && (broke || ['lookup', 'note'].includes(rest.at(-1).role) || rest.at(-1).lookups)) {
        const c = el('button', 'goon', 'Continue');
        c.title = 'Goes on from the step that failed. What it looked up stays';
        c.addEventListener('click', () => { c.disabled = true; stopReplacing({ back: true }); P.invoke('carryOn', { at: msgs[at].at, sid: sid() }).then(refresh, e => { c.disabled = false; showError(e); }); });
        row.append(c);
    }
    // (an applied change keeps its reply: its Undo is there)
    if (at < 0 || msgs.slice(at + 1).some(m => (m.proposals || []).some(p => p.change && p.state !== 'undone'))) return row;
    const b = el('button', 'again', 'Try again');
    b.title = row.childElementCount ? 'Starts over from your message: what it looked up is lost' : 'Ask the same once more: the last reply is replaced';
    b.addEventListener('click', () => { b.disabled = true; stopReplacing({ back: true }); P.invoke('again', null, { at: msgs[at].at, sid: sid() }).then(refresh, e => { b.disabled = false; showError(e); }); });
    row.append(b);
    if (!msgs[at].answer) {
        const e = el('button', 'change', 'Edit my message');
        e.addEventListener('click', () => { const i = $('#input'); if (replacing?.at === msgs[at].at && replacing.id === st.current.id) { i.focus(); return; } replacing = { id: st.current.id, at: msgs[at].at, draft: replacing ? replacing.draft : i.value }; $('#trayEdit').hidden = false; i.value = msgs[at].content; i.focus(); lookForBook(); });
        b.after(e);
    }
    return row;
}
// ---- the menu of a message ----
let talkNote = null; // what is asked or said about it, under the conversation: { sid, draw() }
let menuOf = null;   // the message it was opened for: { i, at, end: is it the newest }
function withDots(m, i, msgs, d) {
    // (the user's messages, and the last part of an answer: it stands for all of it)
    if (m.role === 'lookup' || m.role === 'note' || m.gone || st.busy || (m.role !== 'user' && (m.lookups || m.again) && msgs[i + 1] && msgs[i + 1].role !== 'user')) return d;
    const b = el('button', 'dots'); b.title = 'More'; b.setAttribute('aria-label', 'More for this message'); b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => {
        menuOf = { i, at: m.at, b }; const x = $('#msgMenu'), r = b.getBoundingClientRect();
        $('#btnMsgGoBack').hidden = i === msgs.length - 1;
        x.hidden = false; b.setAttribute('aria-expanded', 'true');
        x.style.left = `${Math.max(6, Math.min(r.right - x.offsetWidth, innerWidth - x.offsetWidth - 6))}px`; x.style.top = `${r.bottom + x.offsetHeight > innerHeight - 6 ? Math.max(6, r.top - x.offsetHeight) : r.bottom}px`;
        x.querySelector('button').focus();
    });
    d.prepend(b); return d;
}
const closeMsgMenu = focus => { if ($('#msgMenu').hidden) return; $('#msgMenu').hidden = true; menuOf?.b.setAttribute('aria-expanded', 'false'); if (focus) menuOf?.b.focus(); };
document.addEventListener('pointerdown', e => { if (!e.target.closest('#msgMenu, .dots')) closeMsgMenu(); });
$('#log').addEventListener('scroll', () => closeMsgMenu());
$('#msgMenu').addEventListener('keydown', e => { const l = [...$('#msgMenu').children].filter(x => !x.hidden), i = l.indexOf(document.activeElement); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMsgMenu(true); } if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus(); } });
const noteWith = (draw) => { talkNote = { sid: sid(), draw }; render(); $('#log').scrollTop = $('#log').scrollHeight; };
const textButton = (label, cls, fn) => { const b = el('button', cls, label); b.addEventListener('click', async () => { b.disabled = true; try { await fn(); } catch (e) { b.disabled = false; showError(e); } }); return b; };
// What was done, with the way back (as long as nothing new was said)
const doneNote = (text, { reload = false } = {}) => noteWith(() => { const n = st.current?.messages.length, d = el('div', 'msg goback'), row = el('div', 'row'); d.append(el('span', 'note', text));
    row.append(textButton('Bring back', '', async () => { await P.invoke('messageBack', sid()); talkNote = null; await refresh(); })); if (reload) row.append(textButton('Reload SillyTavern', 'primary', async () => { const r = await P.invoke('repairReload'); if (!r.ok) throw new Error(r.error); talkNote = null; render(); }));
    d.append(row); talkNote.n ??= n; if (talkNote.n !== n) { talkNote = null; d.hidden = true; } return d; });
$('#btnMsgDelete').addEventListener('click', async () => { const { i, at } = menuOf; closeMsgMenu(); stopReplacing({ back: true }); try { await P.invoke('messageDelete', i, at, sid()); await refresh(); doneNote('Deleted from this conversation.'); } catch (e) { showError(e); } });
$('#btnMsgBranch').addEventListener('click', async () => { const { i, at } = menuOf; closeMsgMenu(); stopReplacing({ back: true }); try { await P.invoke('messageBranch', i, at, sid()); talkNote = null; await refresh(); loadTray(); } catch (e) { showError(e); } });
const cardOf = id => (st.current?.messages || []).flatMap(m => m.proposals || []).find(p => p.id === id);
$('#btnMsgGoBack').addEventListener('click', async () => {
    const { i, at } = menuOf; closeMsgMenu(); stopReplacing({ back: true });
    let r; try { r = await P.invoke('messageSince', i, at, sid()); } catch (e) { showError(e); return; }
    const gone = async (x, words) => { await refresh(); doneNote(words + (x.reload ? ' It counts when SillyTavern\'s page is loaded anew.' : ''), x); };
    const list = ids => { const u = el('ul'); for (const id of ids) u.append(el('li', null, cardOf(id) ? targetOf(cardOf(id)) : id)); return u; };
    const go = anyway => async () => {
        const x = await P.invoke('goBack', i, at, { sid: sid(), anyway });
        if (x.ok) { await gone(x, `Back to that message. ${x.undone ? `${num(x.undone, 'change')} taken back.` : x.kept ? `${num(x.kept, 'change')} left as ${x.kept === 1 ? 'it is' : 'they are'}.` : ''}`.trim()); return; }
        await refresh();
        const mine = x.stays.filter(y => y.why === 'changed'), other = x.stays.filter(y => y.why !== 'changed');
        noteWith(() => { const d = el('div', 'msg goback'), row = el('div', 'row');
            if (x.undone) d.append(el('span', 'note', `${num(x.undone, 'change')} taken back.`));
            if (mine.length) d.append(el('span', 'note', `You changed ${mine.length === 1 ? 'this' : 'these'} yourself since, so ${mine.length === 1 ? 'it was' : 'they were'} left alone. The card shows both versions: choose there, then go back again.`), list(mine.map(y => y.id)));
            for (const y of other) d.append(el('span', 'note', `${cardOf(y.id) ? targetOf(cardOf(y.id)) : 'A change'}: ${y.why}`));
            if (mine.length) row.append(textButton('Show it', 'primary', async () => { document.querySelector(`#log .proposal[data-id="${mine[0].id}"]`)?.scrollIntoView({ block: 'center' }); }));
            row.append(textButton(`Leave ${x.stays.length === 1 ? 'it' : 'them'} and go back`, '', go(true)), textButton('Cancel', '', async () => { talkNote = null; render(); })); d.append(row); return d; });
    };
    noteWith(() => { const d = el('div', 'msg goback'), row = el('div', 'row'); d.append(el('span', null, `Go back to that message? ${num(r.messages, 'message')} after it ${r.messages === 1 ? 'goes' : 'go'}${r.changes.length ? `, and ${num(r.changes.length, 'change')} made since then ${r.changes.length === 1 ? 'is' : 'are'} taken back:` : '. Nothing was changed since then.'}`));
        if (r.changes.length) d.append(list(r.changes)); row.append(textButton('Go back', 'primary', go(false)), textButton('Cancel', '', async () => { talkNote = null; render(); })); d.append(row); return d; });
});
// back: what was being written before comes back.
function stopReplacing({ back = false } = {}) {
    if (back && replacing) { $('#input').value = replacing.draft; lookForBook(); }
    replacing = null;
    $('#trayEdit').hidden = true;
}
$('#trayEdit .rm').addEventListener('click', () => stopReplacing({ back: true }));
$('#askOnly').addEventListener('change', e => P.invoke('setAskOnly', e.target.checked).then(() => { if (st.current) st.current.askOnly = e.target.checked; loadTray(); }, showError));

// The first time the co-pilot wants to go online.
function askInternet(what) {
    if (st.busy.asksKind === 'reply') { const d = el('div', 'ask net'), b = (t, yes, cls = '') => { const x = el('button', cls, t); x.addEventListener('click', () => { for (const y of d.querySelectorAll('button')) y.disabled = true; P.invoke('allowTest', yes).then(refresh, showError); }); return x; }; d.append(el('div', 'where', `It wants to ${what}, to see what its changes do.`), el('div', 'where', 'It costs as much as one reply in your chat. Nothing is added to the chat. Allowed until the end of this session.'), b('Allow', true, 'primary'), b('No', false)); return d; }
    const d = el('div', 'ask net'), b = (text, on, cls = '') => { const x = el('button', cls, text); x.addEventListener('click', () => { for (const y of d.querySelectorAll('button')) y.disabled = true; setOption('internet', on).then(refresh); }); return x; };
    d.append(el('div', 'where', `It wants to ${what}.`), el('div', 'where', 'It uses a hidden browser without your logins. It\'s free, and what it searches for leaves your PC. You can switch it off below the message box.'), b('Allow', true, 'primary'), b('No', false));
    return d;
}
// Where the part starts that the AI still gets word for word.
function divider() {
    const d = el('details', 'divider');
    d.append(el('summary', null, 'The messages above go to the AI as a summary'), el('pre'));
    d.addEventListener('toggle', async () => { if (d.open) d.querySelector('pre').textContent = await P.invoke('record').catch(e => String(e.message || e)); });
    return d;
}

// Nothing asked yet: a few things to try.
const TRIES = ['Review the character card that is open', 'Why did the last reply come out like that?', 'Make a lorebook from this chat', 'What can you do?'];
function welcome() {
    const d = el('div', 'empty');
    if (profiles?.available && profiles.profiles.length && !$('#profileSel').value) d.append(el('p', 'tip', 'Pick the connection that answers under "What it sees". Models that follow instructions well work best.'));
    d.append(el('h2', null, 'What should I do?'), el('p', null, 'I can work on cards, lorebooks, presets, personas and the open chat. Nothing changes until you apply it.'));
    const t = el('div', 'tries');
    for (const x of TRIES) { const b = el('button', 'try', x); b.addEventListener('click', () => putText(x)); t.append(b); }
    d.append(t);
    return d;
}

// How many of a reply's changes never made it to a card. When the model was
// asked to send them again, the ones that came back in the same turn count
// (and while it is still at it, nothing is said yet).
function leftOut(msgs, i, busy) {
    const m = msgs[i];
    if (!m.dropped?.length) return 0;
    if (!m.again) return m.dropped.length;
    let end = i + 1, back = 0;
    while (end < msgs.length && msgs[end].role !== 'user') end++;
    if (busy && end === msgs.length) return 0;
    for (const x of msgs.slice(i + 1, end)) back += (x.proposals?.length || 0) + (x.again ? 0 : x.dropped?.length || 0);
    return Math.max(0, m.dropped.length - back);
}

// Models write some Markdown out of habit: bold, code, headings and list dots.
// Built as text in elements, never as HTML.
function rich(text) {
    const out = el('span', 'text');
    String(text || '').split('\n').forEach((line, i) => {
        if (i) out.append('\n');
        const h = /^#{1,4}\s+(.*)$/.exec(line), t = h ? h[1] : line.replace(/^(\s*)[*-]\s+(?=\S)/, '$1• ');
        const into = h ? el('b') : out;
        for (const p of t.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/)) {
            if (/^\*\*[^*]+\*\*$/.test(p)) into.append(el('b', null, p.slice(2, -2)));
            else if (/^`[^`]+`$/.test(p)) into.append(el('code', null, p.slice(1, -1)));
            else if (p) into.append(p);
        }
        if (h) out.append(into);
    });
    return out;
}

// "3 requests · about 18,400 tokens": all requests of a turn, with a word on a big one.
const COST = { instructions: 'the co-pilot\'s instructions, your house rules and its memory', material: 'what is ticked under "What it sees" and what is open', lookups: 'what it looked up', conversation: 'this conversation' };
function costLine(c) {
    const all = (c.sent || 0) + (c.written || 0), [what, n] = Object.entries(c.parts || {}).sort((a, b) => b[1] - a[1])[0] || [];
    const d = el('details', 'cost'), most = what ? `Most of it: ${COST[what]} (${fmt(n)})` : '';
    d.append(el('summary', null, `${num(c.requests, 'request')} · about ${fmt(all)} tokens`));
    d.append(el('div', null, `Sent: ${fmt(c.sent)}. Written by the AI: ${fmt(c.written)}. ${most}.`));
    if (what === 'material') d.append(el('div', null, 'Untick what it doesn\'t need to make it smaller.'));
    else if (what === 'conversation') d.append(el('div', null, 'A new session, or /compact, makes it smaller.'));
    if (c.again) d.append(el('div', null, `${c.again === 1 ? 'One request was' : `${c.again} requests were`} sent because a reply broke off or came in a wrong format.`));
    if (c.requests > 1) d.append(el('div', null, 'Each lookup takes one more request, with everything sent again.'));
    return d;
}

// Why it is asked a second time, while it is
function showAbout(msg, text) { let n = msg.querySelector('.about'); if (!text) { n?.remove(); return; } if (!n) { n = el('span', 'note about'); msg.append(n); } n.textContent = text; }
// The model's thinking while it goes on: how much there is, and its last lines.
let thinkOpen = true;
function showThinking(msg, t) {
    let d = msg.querySelector('details.live');
    if (!t) { d?.remove(); return; }
    if (!d) {
        d = el('details', 'think live');
        d.open = thinkOpen;
        d.append(el('summary'), el('div'));
        d.addEventListener('toggle', () => { if (d.isConnected) thinkOpen = d.open; });
        msg.prepend(d);
    }
    d.firstChild.textContent = `Thinking… (about ${fmt(Math.max(1, Math.round(t.length / 5)))} words)`;
    const box = d.lastChild, down = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    box.textContent = (t.length > t.text.length ? '… ' : '') + t.text;
    if (down) box.scrollTop = box.scrollHeight; // (not while the user reads further up)
}

function toldLine(show, text) {
    if (!text) return el('span', 'note told', show);
    const d = el('details', 'read told'); d.title = 'The app told the AI this by itself'; d.append(el('summary', null, show), el('pre', null, text)); return d;
}
function message(m, pending = false, askable = false, lost = 0, end = false) {
    // What the co-pilot looked up: one quiet line per lookup.
    if (m.role === 'lookup') {
        const d = el('div', 'step');
        d.dataset.role = 'lookup';
        for (const line of m.summary || []) d.append(el('div', null, cut(line, 160)));
        // Exactly what went back to the model.
        if (m.content) { const r = el('details', 'read'); r.append(el('summary', null, 'Show what it read'), el('pre', null, m.content)); d.append(r); }
        return d;
    }
    // What the app told the AI by itself, word for word when opened.
    if (m.role === 'note') { const d = el('div', 'step sys'); d.dataset.role = 'note'; d.append(toldLine(m.show, m.content)); return d; }
    // (deleted, with changes that are still in SillyTavern: their Undo is under Changes)
    if (m.gone) { const d = el('div', 'msg gone'), n = (m.proposals || []).filter(p => ['applied', 'failed'].includes(p.state)); d.dataset.role = 'assistant'; if (n.length) d.append(el('span', 'note', `Deleted here. ${n.length === 1 ? 'A change' : `${n.length} changes`} from it ${n.length === 1 ? 'stays' : 'stay'} in SillyTavern: Undo is under Changes.`)); for (const p of n.filter(x => x.conflict)) d.append(proposal(p)); if (!n.length) d.hidden = true; return d; }
    const d = el('div', `msg${pending ? ' pending' : ''}${m.stopped ? ' stopped' : ''}${m.invalid ? ' invalid' : ''}`);
    d.dataset.role = m.role;
    if (m.think) { const t = el('details', 'think'); t.append(el('summary', null, 'Thinking'), el('div', null, m.think)); d.append(t); }
    d.append(!pending && m.role === 'assistant' ? rich(m.content) : el('span', 'text', m.content || ''));
    if (m.lookups?.length && !m.content) d.querySelector('.text').textContent = 'Looking things up…';
    else if (m.again && !m.content) d.querySelector('.text').textContent = 'Checking a change again…';
    for (const p of m.proposals || []) d.append(proposal(p));
    if ((m.proposals || []).length > 1) applyAllRow(d, m.proposals);
    for (const r of m.remembered || []) d.append(remembered(r));
    if (m.unsaved) d.append(el('span', 'note unsaved', 'Nothing was saved to memory. To save something yourself, type /remember and what to remember.'));
    if (m.ask) {
        const a = el('div', 'ask');
        a.append(el('div', 'q', m.ask.question));
        for (const c of m.ask.choices || []) {
            const b = el('button', 'choice', c);
            b.disabled = !askable;
            // Sent as an answer to the question; what is typed in the box stays.
            b.addEventListener('click', () => { stopReplacing({ back: true }); P.invoke('answer', m.ask.question, c, sid()).then(refresh, showError); });
            a.append(b);
        }
        d.append(a);
    }
    for (const t of m.told || []) d.append(toldLine(t.show, t.text));
    if (m.invalid && m.raw) { const r = el('details', 'raw'); r.append(el('summary', null, 'What the model wrote'), el('pre', null, m.raw)); d.append(r); }
    if (m.playbooks?.length) d.append(el('span', 'guide', `Skill: ${m.playbooks.map(p => p.title || p.name).join(', ')}`));
    if (m.note) d.append(el('span', 'note', m.note));
    if (m.limit && !st.busy && st.current?.messages.at(-1) === m) { const b = el('button', 'goon', 'Continue'); b.addEventListener('click', goOn); d.append(b); }
    if (m.plain) d.append(el('span', 'note plain', 'This model answered in plain text instead of the co-pilot\'s format: it can talk here, but not look things up or suggest changes. Another model can.'));
    if (m.unasked) d.append(el('span', 'note', `Ask only is on: ${m.unasked === 1 ? 'a change was' : `${m.unasked} changes were`} left out.`));
    if (lost) d.append(el('span', 'note', `${lost === 1 ? 'One change was' : `${lost} changes were`} left out: ${lost === 1 ? 'it' : 'they'} didn't fit what is in SillyTavern, or the co-pilot's format.`));
    if (m.stopped) d.append(el('span', 'note', 'Stopped.'));
    if (m.fallback) d.append(el('span', 'note', 'Sent through SillyTavern\'s current connection (no Connection Profile).'));
    if (m.error) d.append(el('span', 'err', m.error));
    if (end && m.role === 'assistant' && m.cost?.requests) d.append(costLine(m.cost));
    if (!pending && m.content) d.prepend(copyButton('Copy', () => m.content));
    if (askable || (m.proposals || []).some(p => p.id && isOpen(p)) || (m.remembered || []).some(r => r.state === 'held')) d.classList.add('wants'); // (it waits for the user)
    return d;
}

// A line the co-pilot keeps (or wants to keep) in its memory.
let lineEditing = null; // { key, text, focus }: kept while a reply comes in and the list is drawn again
const FOR = r => (String(r.avatar || '').startsWith('preset:') ? ` (about the preset ${r.name})` : r.about === 'card' ? ` (about ${r.name || r.avatar})` : r.about === 'setup' ? ' (about this SillyTavern)' : '');
function remembered(r) {
    const d = el('div', `remembered ${r.state}`);
    d.dataset.key = r.key;
    const held = r.state === 'held', saved = r.state === 'saved';
    const title = held ? (r.forget ? 'Forget this?' : r.id ? 'Change this in memory?' : 'Remember this?')
        : saved ? (r.forget ? 'Forgotten' : r.id ? 'Changed in memory' : 'Remembered')
            : { refused: 'Not remembered', undone: 'Taken back', dismissed: 'Not saved' }[r.state] || r.state;
    d.append(el('div', 'title', `${title}${FOR(r)}`));
    if (r.was && !r.forget) d.append(el('div', 'was', r.was));
    if (lineEditing?.key === r.key) {
        const i = el('input');
        i.value = lineEditing.text;
        i.maxLength = 300;
        i.addEventListener('input', () => { lineEditing.text = i.value; });
        const done = () => lineAct(r.key, 'rememberEdit', i.value);
        i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(); } if (e.key === 'Escape') { lineEditing = null; render(); } });
        const row = el('div', 'actions'), ok = el('button', 'primary', 'Save'), no = el('button', null, 'Cancel');
        ok.addEventListener('click', done);
        no.addEventListener('click', () => { lineEditing = null; render(); });
        row.append(ok, no);
        d.append(i, row);
        // The cursor goes there when Edit is clicked, or was there before the list was drawn again;
        // never away from where the user types by now.
        if (lineEditing.focus) { const at = lineEditing.at ?? i.value.length; lineEditing.focus = false; setTimeout(() => { i.focus(); i.setSelectionRange(at, at); }, 0); }
        return d;
    }
    d.append(el('div', 'line', r.forget ? r.was || '' : r.now ?? (r.text || r.was || '')));
    if (r.more && !r.forget) d.append(detailsBox(r.more, held));
    if (r.gone) d.append(el('div', 'why', 'Deleted from memory since.'));
    if (held) d.append(el('div', 'why', r.from === 'ask' ? 'Asked because you chose to confirm every note.' : r.from === 'link' ? 'Asked because there is an address in it that you didn\'t write. What is kept can be opened later.' : r.from === 'read' ? 'Asked because it looks like something the co-pilot read, not like your own words.' : r.was ? 'Asked because it changes what is remembered.' : 'Asked because these aren\'t quite your own words.'));
    if (r.state === 'refused') d.append(el('div', 'why', `Why: ${r.error}.`));
    if (saved && r.like) d.append(el('div', 'why', `It also remembers: ${r.like.text}`));
    const row = el('div', 'actions');
    const button = (label, fn, cls = '') => { const b = el('button', cls, label); b.addEventListener('click', () => { b.disabled = true; fn(); }); row.append(b); };
    if (saved && r.like) button('Forget that one', () => lineAct(r.key, 'rememberForgetLike'), 'primary');
    const edit = () => { lineEditing = { key: r.key, text: r.now ?? r.text, focus: true }; render(); };
    if (held) {
        button(r.forget ? 'Forget it' : 'Save', () => lineAct(r.key, 'rememberSave'), 'primary');
        button(r.forget ? 'Keep it' : 'Don\'t', () => lineAct(r.key, 'rememberDismiss'));
        if (!r.forget) button('Edit', edit);
    }
    if (r.gone) return d;
    if (saved) { if (r.change) button('Undo', () => lineAct(r.key, 'rememberUndo')); if (!r.forget) button('Edit', edit); }
    if (row.childNodes.length) d.append(row);
    return d;
}
// The long part of a line: folded, but open when it waits for a click.
const detailsOpen = new Map();
function detailsBox(text, open) {
    const d = el('details', 'more'), id = text.slice(0, 200);
    d.append(el('summary', null, `Details (${fmt(text.length)} characters, only read when needed)`), el('div', 'text', text));
    d.open = detailsOpen.get(id) ?? open;
    d.addEventListener('toggle', () => detailsOpen.set(id, d.open));
    return d;
}
async function lineAct(key, what, text) {
    let bad = '';
    try { const r = await P.invoke(what, key, text); if (r?.ok === false) bad = r.error; } catch (e) { bad = String(e.message || e); }
    if (!bad) lineEditing = null;
    await refresh();
    if (bad) showError(`That didn't work: ${bad}.`);
}

// The messages a change is about, and what the app found in them.
const num = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
const onCard = p => (p.shown?.hits || []).filter(h => !p.skip?.includes(h.index));
const rangeText = p => (p.indexes?.length ? `messages ${p.indexes.join(', ')}` : `messages ${p.from}-${p.to} (${(p.shown?.hits ? onCard(p).length : p.to - p.from + 1).toLocaleString('en-US')})`);
const foundText = p => (p.shown?.hits ? `${num(onCard(p).reduce((n, h) => n + (h.n || 0), 0), 'place')} in ${num(onCard(p).length, 'message')}` : 'in the open chat');

// A proposed change.
const OPTION = { enabled: 'on or off', role: 'role', injection_position: 'place', injection_depth: 'depth' };
const TARGET = {
    save_playbook: p => (p.shown?.current !== undefined ? `Skill "${p.name}"` : `New skill "${p.name}"`),
    edit_card: p => `Card ${p.avatar}: ${p.field}`, create_card: p => `New card "${p.name}"`,
    create_lorebook: p => `New lorebook "${p.name}"`, add_lorebook_entry: p => `Lorebook ${p.book}: new entry`,
    edit_lorebook_entry: p => `Lorebook ${p.book}, entry ${p.uid}: ${p.field}`, delete_lorebook_entry: p => `Lorebook ${p.book}: delete entry ${p.uid}`,
    edit_message: p => `Message #${p.index}`, add_message: p => `New message after #${p.after}`,
    delete_messages: p => `Delete ${rangeText(p)}`, hide_messages: p => `Hide ${rangeText(p)}`, unhide_messages: p => `Unhide ${rangeText(p)}`,
    replace_in_chat: p => `Replace in the chat: ${foundText(p)}`,
    update_story: p => `Story so far, up to message #${p.to}`,
    change_setting: p => `${p.shown?.place ? `${p.shown.place}: ` : ''}${p.shown?.name || p.setting}`,
    switch_to: p => `Switch the ${{ preset: 'preset', persona: 'persona', connection_profile: 'Connection Profile' }[p.shown?.what] || p.what}`, save_connection_profile: p => `Save the Connection Profile "${p.shown?.name || ''}"`, edit_authors_note: () => 'Author\'s Note of this chat',
    switch_extension: p => `Switch ${p.on ? 'on' : 'off'} "${p.shown?.name || p.folder}"`,
    install_plugin: p => `Plugin "${p.shown?.plugin?.title || 'new'}"${p.shown?.before ? ' (a new version)' : ''}`,
    install_extension: p => `Extension "${p.shown?.name || 'new'}"${p.shown?.before ? ' (a new version)' : ''}`,
    change_look: p => (p.name ? `Look "${p.name}"` : 'The look of SillyTavern'),
    create_persona: p => `New persona "${p.name}"`, edit_persona: p => `Persona ${p.avatar ?? (p.shown?.avatar ? p.shown.avatar + ' (in use)' : 'in use')}`,
    create_preset: p => `New preset "${p.name}"`, edit_preset_setting: p => `Preset ${p.name}: ${p.key}`,
    edit_preset_prompt: p => `Preset ${p.name}, prompt ${p.shown?.label || p.identifier}`, set_preset_prompt_option: p => `Preset ${p.name}, prompt ${p.shown?.label || p.identifier}: ${OPTION[p.key] || p.key}`, add_preset_prompt: p => `Preset ${p.name}: new prompt`,
    add_preset_regex: p => `Preset ${p.name}: new regex "${p.title}"${p.shown?.label ? ` for the prompt "${p.shown.label}"` : ''}`, edit_preset_regex: p => `Preset ${p.name}, regex "${p.shown?.current?.scriptName || p.regex}"`,
    remove_preset_prompt: p => `Preset ${p.name}: remove prompt ${p.shown?.label || p.identifier}`, reorder_preset_prompts: p => `Preset ${p.name}: prompt order`,
};
// A value as a person reads it. What an entry's empty value means is said.
const show = v => (typeof v === 'string' ? v : v === null ? '(as in World Info\'s settings)' : v === true ? 'on' : v === false ? 'off' : Array.isArray(v) && v.length && v.every(x => typeof x === 'string' && x.length < 60 && !/[,\n]/.test(x)) ? v.join(', ') : JSON.stringify(v, null, 1));
// Numbers that stand for something, in words.
const POSITION = ['before the character', 'after the character', 'top of the Author\'s Note', 'bottom of the Author\'s Note', 'in the chat, at a depth', 'before the example messages', 'after the example messages', 'in an outlet'];
const inWords = (key, v) => (key === 'position' && POSITION[v] ? `${v} (${POSITION[v]})` : key === 'injection_position' && (v === 0 || v === 1) ? (v ? 'in the chat, at a depth' : 'where it stands in the list')
    : /^(depth|injection_depth|character_note_depth)$/.test(key) && Number.isInteger(v) ? `${v} message${v === 1 ? '' : 's'} from the end` : key === 'probability' ? `${v} %` : v === 'default' ? 'default (not sent)' : show(v));
// A new card, entry or prompt: one line per field instead of JSON.
const fieldsText = o => Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? (v.some(x => String(x).length > 40) ? v.map((x, i) => `\n${i + 1}. ${x}`).join('') : v.join(', ')) : inWords(k, v)}`).join('\n');
const cut = (t, n) => (String(t).length > n ? `${String(t).slice(0, n)}…` : String(t));
const targetOf = p => cut((TARGET[p.op] || (() => p.op))(p), 100);
const isOpen = p => p.state === 'pending' || (p.state === 'failed' && !p.change);

// Apply all: the reply's open cards that are not deletes and were part of
// what the user asked; it lists them (and what is left out) and asks once.
// What a change touches (as the main part counts it): a second change to the
// same thing would find it changed since its card was shown.
const passage = p => (typeof p.find === 'string' ? `:${p.find}` : '');
const keyOf = p => ({ update_story: 'story', edit_card: `card:${p.avatar}:${p.field}${passage(p)}`, edit_lorebook_entry: `entry:${p.book}:${p.uid}:${p.field}${passage(p)}`, delete_lorebook_entry: `entry:${p.book}:${p.uid}`,
    edit_message: `message:${p.index}${passage(p)}`, edit_persona: `persona:${p.avatar ?? p.shown?.avatar}${passage(p)}`, edit_preset_setting: `preset:${p.name}:${p.key}`,
    edit_preset_regex: `regex:${p.name}:${p.regex}`,
    edit_preset_prompt: `prompt:${p.name}:${p.identifier}${passage(p)}`, set_preset_prompt_option: `option:${p.name}:${p.identifier}:${p.key}`, add_preset_prompt: `order:${p.name}`, remove_preset_prompt: `order:${p.name}`, reorder_preset_prompts: `order:${p.name}` }[p.op] || null);
function applyAllRow(d, proposals) {
    const open = proposals.filter(p => p.id && isOpen(p) && APPLIES.has(p.op));
    const seen = new Set();
    const why = new Map();
    for (const p of open) {
        const k = keyOf(p);
        if (DELETES.has(p.op)) why.set(p, 'a delete');
        else if (p.op === 'save_playbook') why.set(p, 'a skill (read it first)');
        else if (p.outside) why.set(p, 'not part of what you asked');
        else if (p.shown?.lasting) why.set(p, 'changes messages for good');
        else if (k && seen.has(k)) why.set(p, 'changes the same thing as an earlier one');
        if (k && !why.has(p)) seen.add(k);
    }
    { const p = open.find(x => x.id === cardEditing?.id); if (p && !why.has(p)) why.set(p, 'you are editing it'); } // (what is typed there would be lost)
    const take = open.filter(p => !why.has(p));
    if (take.length < 2) return;
    const row = el('div', 'applyall');
    const b = el('button', 'primary', `Apply all (${take.length})…`);
    row.append(b);
    b.addEventListener('click', () => {
        const box = el('div', 'confirm');
        box.append(el('div', 'q', `Apply these ${take.length} changes?`));
        for (const p of take) box.append(el('div', 'item', targetOf(p)));
        const left = open.filter(p => !take.includes(p));
        if (left.length) {
            box.append(el('div', 'label', 'Left out (each needs its own click):'));
            for (const p of left) box.append(el('div', 'item left', `${targetOf(p)}: ${why.get(p)}`));
        }
        const go = el('button', 'primary', `Apply these ${take.length}`), no = el('button', null, 'Cancel');
        const r = el('div', 'actions');
        r.append(go, no);
        box.append(r);
        row.replaceChildren(box);
        no.addEventListener('click', () => refresh());
        go.addEventListener('click', async () => {
            go.disabled = no.disabled = true;
            go.textContent = `Applying ${take.length} changes…`;
            try {
                const res = await P.invoke('applyAll', take.map(p => p.id));
                const bad = res.filter(x => !x.ok);
                await refresh();
                if (bad.length) showError(`Applied ${res.length - bad.length} of ${res.length}. ${bad.map(x => x.error).join(' ')}`);
            } catch (e) { await refresh(); showError(e); }
        });
    });
    d.append(row);
}
// The messages of one change over many: each with its own tick, the first ones
// until "Show all" (a long list only counts the rest).
const FIRST_HITS = 30;
const wide = new Set(); // cards whose whole list is shown
const hitScroll = new Map(); // how far each list is scrolled (kept when it is drawn again)
function hitList(c, p, title) {
    const { hits } = p.shown, ticks = isOpen(p) && !!p.id && hits.length > 1;
    const box = el('div', 'hits'), rows = [];
    const tick = (on, label, fn) => { const i = el('input'); i.type = 'checkbox'; i.checked = on; i.setAttribute('aria-label', label); i.addEventListener('change', () => fn(i.checked)); return i; };
    const save = skip => {
        if (skip.length) p.skip = skip; else delete p.skip;
        title.textContent = targetOf(p);
        for (const [i, h] of rows) i.checked = !p.skip?.includes(h.index);
        if (all) all.checked = !p.skip;
        P.invoke('proposalSkip', p.id, skip).catch(async e => { await refresh(); showError(e); });
    };
    let all = null;
    if (ticks) {
        const head = el('label', 'hit all');
        all = tick(!p.skip, 'All messages', on => save(on ? [] : hits.map(h => h.index)));
        head.append(all, el('span', null, 'All'));
        box.append(head);
    }
    const listed = hits.filter(h => h.line !== undefined);
    const show = wide.has(p.id) ? listed : listed.slice(0, isOpen(p) ? FIRST_HITS : 5);
    for (const h of show) {
        const row = el('label', 'hit'), text = el('span', 'line');
        if (ticks) { const i = tick(!p.skip?.includes(h.index), `Message ${h.index}`, on => save(on ? (p.skip || []).filter(x => x !== h.index) : [...(p.skip || []), h.index])); rows.push([i, h]); row.append(i); }
        text.append(el('span', 'who', `#${h.index} ${h.name ?? ''}${h.n > 1 ? ` (${h.n}×)` : ''}: `));
        if (Array.isArray(h.line)) text.append(h.line[0], el('mark', null, h.line[1]), h.line[2]); else text.append(h.line);
        row.append(text);
        box.append(row);
    }
    if (listed.length > show.length) {
        const more = el('button', 'morehits', `Show ${hits.length > listed.length ? `${listed.length} of ${hits.length.toLocaleString('en-US')}` : `all ${listed.length}`}`);
        more.addEventListener('click', () => { wide.add(p.id); render(); });
        box.append(more);
    } else if (hits.length > listed.length) box.append(el('div', 'msgline', `And ${num(hits.length - listed.length, 'more message')}, up to #${hits.at(-1).index}.`));
    box.addEventListener('scroll', () => hitScroll.set(p.id, box.scrollTop));
    if (hitScroll.get(p.id)) requestAnimationFrame(() => { box.scrollTop = hitScroll.get(p.id); });
    c.append(box);
}
// Changing what a proposal writes: every text of it that is the co-pilot's.
let cardEditing = null; // { id, drafts: { part: text or list } }
function partsOf(p) {
    const out = [], field = p.field || '', add = (part, v, label) => { if (typeof v === 'string' || typeof v === 'number' || (Array.isArray(v) && v.length && v.every(x => typeof x === 'string'))) out.push({ part, v, label, field }); };
    if ('find' in p) { if (typeof p.find === 'string') add('replace', p.replace, ''); }
    else for (const k of ['set', 'value', 'description', 'add', 'text']) if (k in p) add(k, p[k], k === 'description' && p.op === 'save_playbook' ? 'When to use it' : '');
    for (const k of ['entry', 'fields', 'prompt']) for (const [f, v] of Object.entries(p[k] || {})) if (f !== 'identifier') add(`${k}.${f}`, v, f);
    return out;
}
// Keys and tags in one line; greetings, and words with a comma in them, one box each.
const short = ({ part, v, field }) => Array.isArray(v) && !/greeting/.test(`${part} ${field}`) && v.every(x => x.length <= 40 && !/[,、，\n]/.test(x));
const draftOf = x => (short(x) ? x.v.join(', ') : structuredClone(x.v));
function editBox(p) {
    const d = el('div', 'edit');
    const put = (part, n, v, label, save) => {
        // (one line for short fields and numbers, a box for texts)
        const line = typeof v === 'number' || (label && label !== 'content' && String(v).length <= 60 && !/\n/.test(v));
        const i = el(line ? 'input' : 'textarea');
        if (!line) i.rows = Math.min(14, Math.max(3, String(v).split('\n').length + Math.floor(String(v).length / 45)));
        i.value = String(v);
        Object.assign(i.dataset, { part, n });
        i.addEventListener('input', () => save(i.value));
        if (label) { const l = el('label', null, label); l.append(i); d.append(l); } else d.append(i);
    };
    for (const { part, label } of partsOf(p)) {
        const v = cardEditing.drafts[part];
        if (Array.isArray(v)) v.forEach((x, n) => put(part, n, x, `${label || 'Text'} ${n + 1}`, t => { v[n] = t; }));
        else put(part, 0, v, label, t => { cardEditing.drafts[part] = t; });
    }
    const row = el('div', 'actions'), ok = el('button', 'primary', 'Save'), no = el('button', null, 'Cancel');
    no.addEventListener('click', () => { cardEditing = null; render(); });
    ok.addEventListener('click', async () => {
        ok.disabled = no.disabled = true;
        let bad = '';
        try {
            const parts = {};
            for (const x of partsOf(p)) {
                const { part, v } = x, t = cardEditing.drafts[part];
                // (not touched since the box was opened; the co-pilot may have written it again meanwhile)
                if (JSON.stringify(t) === cardEditing.from[part] || JSON.stringify(t) === JSON.stringify(draftOf(x))) continue;
                const now = Array.isArray(v) && !Array.isArray(t) ? t.split(/[,、，]/).map(x => x.trim()).filter(Boolean) : t;
                parts[part] = now;
            }
            if (Object.keys(parts).length) await P.invoke('proposalEdit', p.id, parts); // (all of it or nothing)
            cardEditing = null;
        } catch (e) { bad = e; }
        await refresh();
        if (bad) showError(bad);
    });
    row.append(ok, no);
    d.append(row);
    return d;
}
// The kinds of change this version can apply; the others are shown only.
const APPLIES = new Set(['edit_card', 'create_card', 'create_lorebook', 'add_lorebook_entry', 'edit_lorebook_entry', 'delete_lorebook_entry',
    'edit_message', 'add_message', 'replace_in_chat', 'update_story', 'delete_messages', 'hide_messages', 'unhide_messages', 'create_persona', 'edit_persona',
    'create_preset', 'edit_preset_setting', 'edit_preset_prompt', 'set_preset_prompt_option', 'add_preset_prompt', 'remove_preset_prompt', 'reorder_preset_prompts', 'add_preset_regex', 'edit_preset_regex', 'save_playbook', 'change_look', 'install_extension', 'install_plugin', 'switch_extension', 'change_setting', 'switch_to', 'save_connection_profile', 'edit_authors_note']);
const DELETES = new Set(['delete_lorebook_entry', 'delete_messages', 'remove_preset_prompt']);
// Another version of one part of a card, and back to the ones there were.
let againOn = null; // { id, i: which part, wish }
const PART_NAME = { set: '', text: 'text', add: 'text', replace: 'new text', value: 'value', description: 'description' };
function againParts(p) {
    if (['save_playbook', 'change_setting', 'switch_to', 'edit_authors_note'].includes(p.op)) return [];
    const out = [], nice = k => k.replace('first_mes', 'greeting').replace('mes_example', 'example dialogue').replace(/_/g, ' ');
    const add = (part, v, label) => { if (typeof v === 'string' && v.trim()) out.push({ part, n: null, label, size: v.length }); else if (Array.isArray(v) && /greeting/.test(part + (p.field || ''))) v.forEach((x, n) => { if (String(x).trim()) out.push({ part, n, label: `other greeting ${n + 1}`, size: x.length }); }); };
    for (const k of Object.keys(PART_NAME)) if (k in p && !(k === 'replace' && (p.every || p.op === 'replace_in_chat'))) add(k, p[k], PART_NAME[k] || nice(p.field || 'text'));
    for (const k of ['entry', 'fields', 'prompt']) for (const [f, v] of Object.entries(p[k] || {})) if (!['identifier', 'role', 'position', 'automationId'].includes(f)) add(`${k}.${f}`, v, nice(f));
    return out.sort((a, b) => (b.size > 40) - (a.size > 40));
}
function againBox(p) {
    const d = el('div', 'versionbox'), parts = againParts(p), sel = el('select'), wish = el('input'), go = el('button', 'primary', 'Write it');
    parts.forEach((x, i) => { const o = el('option', null, x.label); o.value = String(i); sel.append(o); });
    sel.value = String(Math.min(againOn.i, parts.length - 1));
    sel.setAttribute('aria-label', 'Which part');
    sel.addEventListener('change', () => { againOn.i = Number(sel.value); });
    wish.placeholder = 'What should be different? (optional)';
    wish.setAttribute('aria-label', 'What should be different');
    wish.maxLength = 1000;
    wish.value = againOn.wish;
    wish.addEventListener('input', () => { againOn.wish = wish.value; });
    const run = async () => {
        if (go.disabled) return; // (Enter twice)
        const x = parts[Number(sel.value)], text = wish.value;
        go.disabled = true;
        sticky = null;
        let bad = '';
        try { await P.invoke('proposalAgain', p.id, x.part, x.n, text); againOn = null; } catch (e) { bad = e; }
        await refresh();
        if (bad) showError(bad);
    };
    go.addEventListener('click', run);
    wish.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } if (e.key === 'Escape') { againOn = null; render(); } });
    if (parts.length > 1) d.append(sel);
    d.append(wish, go);
    return d;
}
function versionRow(p, key, v) {
    const [part, n] = key.split('#'), at = n === undefined ? null : Number(n), name = againParts(p).find(x => x.part === part && (x.n ?? null) === at)?.label || part;
    const d = el('div', 'versions'), go = (label, to, title) => { const b = el('button', 'icon', label); b.title = title; b.setAttribute('aria-label', title); b.dataset.focus = `${p.id} ${key} ${label}`; b.disabled = to < 0 || to >= v.list.length || !!st.busy; b.addEventListener('click', async () => { let bad = ''; try { await P.invoke('proposalVersion', p.id, part, at, to); } catch (e) { bad = e; } await refresh(); if (bad) showError(bad); }); return b; };
    d.append(el('span', null, `${name}: `), go('‹', v.at - 1, 'The version before'), el('span', 'count', `${v.at + 1} of ${v.list.length}`), go('›', v.at + 1, 'The next version'));
    return d;
}
// A regex: what it does to a reply of this chat, in what one reads; the code only when asked for.
const RX_WHERE = { screen: 'Changes only what you see. The AI still gets the text as it was written.', ai: 'Changes only what the AI gets. You still see it.', both: 'Changes what you see and what the AI gets. The chat itself stays as it is.', chat: 'Changes the messages for good.' };
const rxWhere = s => (s.markdownOnly ? (s.promptOnly ? 'both' : 'screen') : s.promptOnly ? 'ai' : 'chat');
// What the replacement looks like. Drawn anew from a list of harmless tags and looks: what a model
// wrote never comes into this panel itself (no links, pictures, scripts, classes or positions).
const RX_TAGS = new Set('div p span b strong i em u s small br hr ul ol li details summary table thead tbody tr td th blockquote h1 h2 h3 h4 h5 h6 code pre center sub sup'.split(' '));
const RX_LOOKS = /^(color|background-color|(border|padding|margin)(-[a-z-]+)?|font-(size|weight|style|variant)|text-(align|transform|decoration|indent)|line-height|letter-spacing|opacity|display|gap|flex-(direction|wrap)|justify-content|align-items)$/;
function rxDrawn(html) {
    const box = el('div', 'add drawn');
    (function walk(from, to) {
        for (const n of from.childNodes) {
            if (n.nodeType === 3) { to.append(n.data); continue; }
            if (n.nodeType !== 1 || /^(script|style|template|noscript|iframe|object)$/i.test(n.localName)) continue;
            let into = to;
            if (RX_TAGS.has(n.localName)) {
                into = document.createElement(n.localName);
                for (const rule of String(n.getAttribute('style') || '').split(';')) {
                    const [, name, value] = rule.match(/^\s*([a-z-]+)\s*:\s*(.+?)\s*$/i) || [];
                    if (name && RX_LOOKS.test(name.toLowerCase()) && !/url|image|attr|expression|[\\@]/i.test(value) && value.length < 200) into.style.setProperty(name.toLowerCase(), value);
                }
                to.append(into);
            }
            walk(n, into);
        }
    })(new DOMParser().parseFromString(String(html).trim(), 'text/html').body, box);
    if (!box.textContent.trim()) box.textContent = '(nothing)';
    return box;
}
function regexBody(c, p) {
    const s = p.shown || {}, old = s.current, where = p.where ?? (old ? rxWhere(old) : 'screen');
    // (HTML as the text in it: nothing of it is drawn or loaded here)
    const read = t => (where === 'ai' ? String(t) : new DOMParser().parseFromString(String(t), 'text/html').body.textContent).replace(/\n{3,}/g, '\n\n').trim() || '(nothing)';
    const line = t => c.append(el('div', 'msgline', t));
    if (old && p.title !== undefined) line(`New name: ${p.title}`);
    if (old && p.enabled !== undefined) line(p.enabled ? 'It is switched on.' : 'It is switched off.');
    if (!old || p.where !== undefined || p.last !== undefined) line(`${RX_WHERE[where]}${p.last ? ` The newest ${p.last === 1 ? 'reply keeps' : `${p.last} replies keep`} it.` : ''}`);
    if (s.lasting) c.append(el('div', 'outside', 'This regex changes the messages themselves, for good: Undo gives the regex back, not messages it has changed by then.'));
    if (s.before !== undefined) {
        line(s.from === 'chat' ? `Found in ${s.found} of the last ${num(s.of, 'reply').replace(/ys$/, 'ies')}. For example:` : 'No reply of this chat has it yet. In a made-up one:');
        c.append(el('div', 'del', cut(s.before, 600)));
        if (s.was !== undefined && s.was !== s.before) line(`Until now it became: ${cut(read(s.was), 300)}`);
        c.append(where === 'ai' ? el('div', 'add', cut(read(s.after), 600)) : rxDrawn(cut(s.after, 6000)));
    } else if (s.untried) line('It couldn\'t be tried here: look at the chat after applying it.');
    if (s.wide) c.append(el('div', 'outside', 'It takes away nearly a whole reply.'));
    if (s.blocked) c.append(el('div', 'outside', `The regex "${s.blocked}" runs before it and changes this first, so this one may do nothing.`));
    if (!old || p.pattern !== undefined || p.replacement !== undefined) {
        const d = el('details', 'code');
        d.append(el('summary', 'msgline', 'Code'), el('pre', null, `${p.pattern ?? old?.findRegex ?? ''}\n\n→ ${(p.replacement ?? old?.replaceString) || '(nothing)'}`));
        c.append(d);
    }
}
const STATE_TEXT = { applied: 'Applied.', rejected: 'Rejected.', undone: 'Undone.', failed: 'Not applied.', kept: 'Applied, kept as it is now.', expired: 'Applied; its backup is gone.' };
// A look: its colors as they are, its sizes, and the CSS for who wants to read it.
const LOOK_NAMES = { main_text_color: 'Text', italics_text_color: 'Actions', underline_text_color: 'Underline', quote_text_color: 'Speech', blur_tint_color: 'Panels', chat_tint_color: 'Chat', user_mes_blur_tint_color: 'Your messages', bot_mes_blur_tint_color: 'AI messages', shadow_color: 'Shadow', border_color: 'Lines', blur_strength: 'Blur', shadow_width: 'Shadow width', font_scale: 'Letters', chat_width: 'Chat width' };
// An extension: a picture of it in the test SillyTavern, what it can do, and its files (what is new in them, when there was one before).
function extBody(c, p) {
    const s = p.shown || {}, pic = el('img', 'extpic'), files = Object.entries(s.files || {}), old = s.before || {};
    pic.hidden = true; pic.alt = 'The test SillyTavern with it'; c.append(pic);
    if (p.id) P.invoke('buildPicture', p.id).then(u => { if (u) { pic.src = u; pic.hidden = false; } }).catch(() => {});
    c.append(el('div', 'label', 'What it can do'));
    const ul = el('ul', 'powers'); for (const x of s.powers || []) ul.append(el('li', x.hot ? 'hot' : '', x.text)); if (!ul.childElementCount) ul.append(el('li', '', 'Only changes how the page looks and works')); c.append(ul);
    c.append(el('div', 'msgline', `Read from its code by the app, so it may miss something. An extension can do everything SillyTavern can.`));
    if (s.result) { const d = el('details', 'code'); d.append(el('summary', 'msgline', 'Its test passed'), el('pre', null, s.result)); c.append(d); }
    for (const [f, text] of files) {
        const was = old[f], d = el('details', 'code'), n = num(text.split('\n').length, 'line');
        d.append(el('summary', 'msgline', `${f} (${n}${was === undefined ? (s.before ? ', new' : '') : was === text ? ', as before' : ', changed'})`));
        if (was !== undefined && was !== text) { const box = el('pre'); for (const [k, l] of lineDiff(was, text)) box.append(el('span', k, `${l}\n`)); d.append(box); } else d.append(el('pre', null, text));
        c.append(d);
    }
    for (const f of Object.keys(old)) if (!(f in (s.files || {}))) c.append(el('div', 'msgline', `${f}: taken out`));
}
// A plugin, for its card and in the list: what it is for, its tools, what it may do, and every file.
function pluginBody(c, p, { before = null, tried = null } = {}) {
    c.append(el('div', 'msgline', p.description));
    if (p.tools?.length) { c.append(el('div', 'label', 'Tools')); const ul = el('ul', 'may'); for (const t of p.tools) ul.append(el('li', null, `${t.name}: ${t.about}`)); c.append(ul); }
    c.append(el('div', 'label', 'It may'));
    const ul = el('ul', 'may'); for (const m of p.may?.length ? p.may : ['only compute: it reads nothing of yours and has no internet']) ul.append(el('li', null, m)); c.append(ul);
    if (p.warning) c.append(el('div', 'maywarn', p.warning));
    if (tried?.length) { const d = el('details', 'more'); d.append(el('summary', null, `Tried with made-up data: ${num(tried.length, 'test')} passed`), el('div', 'text', tried.map(t => `${t.tool}: ${t.got}`).join('\n\n'))); c.append(d); }
    for (const f of p.files || []) { const was = before?.[f.path], d = el('details', 'more'), box = el('div', 'text code'); if (was !== undefined && was !== f.text) for (const [k, l] of lineDiff(was, f.text)) box.append(el('span', k, `${l}\n`)); else box.textContent = f.text; d.append(el('summary', null, `${f.path} (${fmt(f.chars)}${before ? was === undefined ? ', new' : was === f.text ? ', as before' : ', changed' : ''})`), box); c.append(d); }
}
// Lines that stayed ('') came ('plus') or went ('minus'); long same parts are cut to a few lines around.
function lineDiff(a, b) {
    const x = a.split('\n'), y = b.split('\n'); let i = 0, j = x.length, k = y.length; while (i < j && i < k && x[i] === y[i]) i++; while (j > i && k > i && x[j - 1] === y[k - 1]) { j--; k--; }
    const m = x.slice(i, j), n = y.slice(i, k), out = x.slice(Math.max(0, i - 3), i).map(l => ['', l]);
    if (m.length * n.length > 4e6) return [...out, ...m.map(l => ['minus', l]), ...n.map(l => ['plus', l])];
    const t = Array.from({ length: m.length + 1 }, () => new Uint16Array(n.length + 1));
    for (let p = m.length - 1; p >= 0; p--) for (let q = n.length - 1; q >= 0; q--) t[p][q] = m[p] === n[q] ? t[p + 1][q + 1] + 1 : Math.max(t[p + 1][q], t[p][q + 1]);
    let p = 0, q = 0; while (p < m.length || q < n.length) { if (p < m.length && q < n.length && m[p] === n[q]) { out.push(['', m[p]]); p++; q++; } else if (p < m.length && (q >= n.length || t[p + 1][q] >= t[p][q + 1])) out.push(['minus', m[p++]]); else out.push(['plus', n[q++]]); }
    out.push(...x.slice(j, j + 3).map(l => ['', l]));
    return out.filter(([w], z) => w || out.slice(Math.max(0, z - 3), z + 4).some(o => o[0]));
}
function lookBody(c, p) {
    const box = el('div', 'look'), v = p.shown?.values || {}, css = p.shown?.css || '';
    for (const [k, x] of Object.entries(v)) {
        const d = el('span', 'tone');
        if (typeof x === 'string') { const s = el('i'); s.style.setProperty('--tone', x); d.append(s); d.title = x; }
        d.append(LOOK_NAMES[k] || k); if (typeof x === 'number') d.append(` ${k === 'font_scale' ? `${Math.round(x * 100)} %` : k === 'chat_width' ? `${x} %` : x}`); box.append(d);
    }
    if (box.childElementCount) c.append(box);
    if (css) { const d = el('details', 'code'); d.append(el('summary', 'msgline', `CSS (${num(css.split('\n').length, 'line')})`), el('pre', null, css)); c.append(d); }
    if (isOpen(p) && st.trying === p.id) c.append(el('div', 'msgline', 'On your page now. Nothing is saved until you keep it.'));
}
function proposal(p) {
    const c = el('div', `proposal ${p.state || 'pending'}${DELETES.has(p.op) ? ' delete' : ''}`);
    c.dataset.id = p.id || '';
    const title = el('div', 'target', targetOf(p));
    c.append(title);
    // Not pointed at by the user's message (perhaps an instruction in what it read).
    if (p.outside && isOpen(p)) c.append(el('div', 'outside', `${p.outside} Check it before you apply it.`));
    if (p.id && cardEditing?.id === p.id && isOpen(p)) {
        if (typeof p.find === 'string') c.append(el('div', 'del', show(p.find)));
        c.append(editBox(p));
        return c;
    }
    // What goes (as read when the reply came) and what comes.
    const now = p.shown && 'current' in p.shown ? p.shown.current : undefined;
    if (/_preset_regex$/.test(p.op)) regexBody(c, p);
    else if (p.op === 'change_look') lookBody(c, p);
    else if (p.op === 'install_extension') extBody(c, p);
    else if (p.op === 'install_plugin') { const s = p.shown || {}; if (s.plugin) pluginBody(c, { ...s.plugin, may: s.may, warning: s.warning, files: Object.entries(s.files).map(([path, text]) => ({ path, text, chars: text.length })) }, { before: s.before, tried: s.tried }); }
    else if ('find' in p) {
        c.append(el('div', 'del', show(p.find)), el('div', 'add', p.replace === '' ? '(nothing)' : show(p.replace)));
        if (p.every) c.append(el('div', 'msgline', `Every place in this text${p.shown?.places ? ` (${p.shown.places})` : ''}.`));
        if (p.op === 'replace_in_chat') {
            const limits = [p.from != null || p.to != null ? `messages ${p.from ?? 0}${p.to != null ? `-${p.to}` : ' to the end'}` : '', p.who ? `only the ${p.who}'s` : '', p.whole === false ? 'inside words too' : ''].filter(Boolean).join(', ');
            if (limits) c.append(el('div', 'msgline', `${limits[0].toUpperCase()}${limits.slice(1)}.`));
            if (p.shown?.hits) hitList(c, p, title); else c.append(el('div', 'later', 'The chat couldn\'t be read when the reply came.'));
        }
    }
    else if ('set' in p) { if (now !== undefined && now !== '' && !(Array.isArray(now) && !now.length)) c.append(el('div', 'del', inWords(p.field, now))); c.append(el('div', 'add', inWords(p.field, p.set))); }
    else if (p.op === 'delete_lorebook_entry' && now) c.append(el('div', 'del', [now.comment, now.content].filter(Boolean).join('\n')));
    else if (p.op === 'save_connection_profile') c.append(el('div', 'msgline', 'It keeps the service, model, preset and post-processing that are set now.'));
    else if (['switch_to', 'edit_authors_note'].includes(p.op)) {
        c.append(el('div', 'del', cut(p.shown?.current ?? '', 2000)), el('div', 'add', cut(p.shown?.will ?? p.name ?? '', 2000)));
        if (p.shown?.about) c.append(el('div', 'msgline', p.shown.about));
        if (p.shown?.unsaved && isOpen(p)) c.append(el('div', 'outside', 'The preset in use has changes that aren\'t saved. Switching loses them: save it first if you want to keep them.'));
    }
    else if (p.op === 'change_setting') {
        c.append(el('div', 'del', cut(p.shown?.current ?? '', 2000)), el('div', 'add', cut(p.shown?.will || show(p.value), 2000) || '(empty)'));
        if (p.shown?.off && isOpen(p)) c.append(el('div', 'outside', 'SillyTavern hides this setting for the connection in use, so it may do nothing.'));
        if (p.shown?.note) c.append(el('div', 'msgline', p.shown.note));
    }
    else if ('value' in p) { if (now !== undefined && now !== null) c.append(el('div', 'del', inWords(p.key, now))); c.append(el('div', 'add', inWords(p.key, p.value))); }
    else if (p.op === 'remove_preset_prompt' && now) c.append(el('div', 'del', show(now)));
    else if (['delete_messages', 'hide_messages', 'unhide_messages'].includes(p.op)) {
        if (p.shown?.hits) hitList(c, p, title);
        // The messages it touches, as they were when the reply came (cut short).
        const cut = t => (t.length > 300 ? `${t.slice(0, 300)}…` : t);
        for (const m of p.shown?.messages || []) c.append(el('div', p.op === 'delete_messages' ? 'del' : 'msgline', `#${m.index} ${m.message?.name ?? ''}: ${cut(String(m.message?.mes ?? ''))}`));
        if (!p.shown?.hits && !(p.shown?.messages || []).length) c.append(el('div', 'later', 'The messages couldn\'t be read when the reply came.'));
    }
    else if (p.op === 'update_story') {
        const s = p.shown || {}, was = s.current || '', from = 'add' in p && s.covered >= 0 ? s.covered + 1 : s.from ?? 0;
        c.append(el('div', 'msgline', `${was ? ('add' in p ? 'Goes on' : 'Written anew') : 'New'}: messages ${from} to ${p.to}. ${s.make ? 'Kept in a new lorebook of this chat' : s.copyOf ? 'Kept in this chat\'s own copy of its lorebook' : `Kept in the lorebook "${s.book ?? '?'}"`}, always sent.`));
        if (s.copyOf) c.append(el('div', 'msgline', `This chat shares its lorebook "${s.book}" with "${s.copyOf}", whose story is in it. It gets a copy of its own, so the two stories don't mix. Later changes to "${s.book}" don't reach it any more.`));
        if (s.off) c.append(el('div', 'outside', 'The story is switched off at the moment, so the AI doesn\'t get it. Apply switches it on again.'));
        if (was && 'text' in p) c.append(el('div', 'del', was));
        if (was && 'add' in p) { const d = el('details'); d.append(el('summary', 'msgline', 'What it says already'), el('div', 'msgline', was)); c.append(d); }
        c.append(el('div', 'add', p.add ?? p.text));
    }
    else if (p.op === 'save_playbook') {
        // An instruction the co-pilot will follow later: shown whole.
        c.append(el('div', 'msgline', p.description));
        const on = p.triggers?.length ? p.triggers : p.shown?.triggers || [];
        if (on.length) c.append(el('div', 'msgline', `Added by itself for: ${on.join(', ')}`));
        if (p.shown?.builtin) c.append(el('div', 'msgline', 'It will be used instead of the built-in one.'));
        if (now !== undefined) c.append(el('div', 'del', show(now)));
        c.append(el('div', 'add', p.text));
        for (const [f, t] of Object.entries(p.files || {})) { const d = el('details', 'more'); d.append(el('summary', null, t === null ? `${f}: deleted` : `${f} (${fmt(t.length)} characters)`), el('div', 'text', t ?? '')); c.append(d); }
    }
    else if (p.text != null) c.append(el('div', 'add', `${p.isUser ? 'You' : (p.name || 'Character')}: ${p.text}`));
    else if (p.entry || p.fields || p.prompt) c.append(el('div', 'add', fieldsText(p.entry || p.fields || p.prompt)));
    else if (p.description != null) c.append(el('div', 'add', show(p.description)));
    else if (p.order) { if (Array.isArray(now)) c.append(el('div', 'del', now.join(' → '))); c.append(el('div', 'add', p.order.join(' → '))); }
    if (p.invented?.length) { const i = el('div', 'invented'); i.append(el('b', null, `Made up, not in your text${Object.values(p.versions || {}).some(v => v.at > 0) ? ' (in the first version)' : ''}: `), p.invented.join('; ')); c.append(i); }
    if (p.shown?.replaces && isOpen(p)) c.append(el('div', 'outside', `An entry has one such filter: this replaces the one there is (${p.shown.replaces}).`));
    if (p.shown?.moves && isOpen(p)) c.append(el('div', 'outside', `Until now it was the other way round for ${p.shown.moves}.`));
    if (p.shown?.keeps && isOpen(p)) c.append(el('div', 'msgline', `Also in this filter, and it stays: ${p.shown.keeps}.`));
    if (p.edited) c.append(el('div', 'note', 'Changed by you.'));
    c.append(el('div', 'why', p.why));
    if (!p.id) return c;
    if (isOpen(p)) for (const [key, v] of Object.entries(p.versions || {})) c.append(versionRow(p, key, v));
    if (!APPLIES.has(p.op)) { c.append(el('div', 'later', 'Applying this kind of change comes in the next version.')); return c; }
    const BUSY = { Apply: 'Applying…', Keep: 'Keeping it…', Install: 'Installing…', 'Try it yourself': 'Opening it…', 'Reload SillyTavern': 'Reloading…', 'As a new version': 'Applying…', Delete: 'Deleting…', Undo: 'Undoing…' };
    const act = (label, cls, fn) => {
        const b = el('button', cls, label);
        b.addEventListener('click', async () => {
            b.disabled = true;
            if (BUSY[label]) b.textContent = BUSY[label];
            let bad = '';
            sticky = null;
            try { const r = await fn(); if (r && r.ok === false && r.error) bad = r.error; } catch (e) { bad = e; }
            await refresh();
            if (bad) showError(bad);
        });
        return b;
    };
    const row = el('div', 'actions');
    if (STATE_TEXT[p.state]) row.append(el('span', 'state', STATE_TEXT[p.state]));
    // (a failure after writing has a change: that one is undone, not applied again)
    if (p.state === 'pending' || (p.state === 'failed' && !p.change)) {
        const on = p.op === 'change_look' && st.trying === p.id;
        if (p.op === 'change_look' && !on) row.append(act('Show it', 'primary', () => P.invoke('lookTry', p.id, true)));
        row.append(act(p.op === 'install_plugin' ? 'Add and turn on' : p.op === 'install_extension' ? 'Install' : p.op === 'change_look' ? 'Keep' : DELETES.has(p.op) ? 'Delete' : 'Apply', DELETES.has(p.op) ? 'danger' : p.op === 'change_look' && !on ? '' : 'primary', () => P.invoke('apply', p.id)));
        if (p.op === 'install_extension') { const b = act('Try it yourself', '', () => P.invoke('buildOpen', p.id)); b.title = 'Opens the test SillyTavern with it, in a window of its own'; row.append(b); }
        if (on) row.append(act('Take back', '', () => P.invoke('lookTry', p.id, false)));
        if (p.op === 'edit_preset_prompt') { const v = act('As a new version', '', () => P.invoke('apply', p.id, 'version')); v.title = 'The text there is now stays, as another version of this prompt. You can switch between them.'; row.append(v); }
        if (!on) row.append(act('Reject', '', () => P.invoke('reject', p.id)));
        if (partsOf(p).length && !['change_setting', 'switch_to', 'save_connection_profile', 'edit_authors_note'].includes(p.op)) { // (its value was checked against the setting: another one is set in SillyTavern)
            const e = el('button', 'edits', 'Edit');
            e.title = 'Change the text before it is applied';
            e.addEventListener('click', () => { cardEditing = { id: p.id, drafts: Object.fromEntries(partsOf(p).map(x => [x.part, draftOf(x)])), from: Object.fromEntries(partsOf(p).map(x => [x.part, JSON.stringify(draftOf(x))])) }; render(); $(`.proposal[data-id="${p.id}"] .edit textarea, .proposal[data-id="${p.id}"] .edit input`)?.focus(); });
            row.append(e);
        }
    }
    if (isOpen(p) && againParts(p).length) {
        const b = el('button', 'edits', 'Another version…');
        b.title = 'Have the co-pilot write one part of this again; the rest stays';
        b.disabled = !!st.busy;
        b.addEventListener('click', () => { againOn = againOn?.id === p.id ? null : { id: p.id, i: 0, wish: '' }; render(); $(`.proposal[data-id="${p.id}"] .versionbox input`)?.focus(); });
        row.append(b);
    }
    if (p.change && (p.state === 'applied' || p.state === 'failed') && !p.conflict) row.append(act('Undo', '', () => P.invoke('undo', p.id)));
    // (messages an Undo had to leave, because another change had touched them since)
    if (p.change && p.state === 'undone' && p.undoRest) row.append(act('Undo the rest', '', () => P.invoke('undo', p.id)));
    if (p.reload && ['applied', 'undone'].includes(p.state)) row.prepend(act('Reload SillyTavern', 'primary', () => P.invoke('buildReload', p.id)));
    c.append(row);
    if (p.reload && ['applied', 'undone'].includes(p.state)) c.append(el('div', 'note', p.op === 'switch_extension' ? 'It counts when SillyTavern\'s page is loaded anew.' : p.state === 'applied' ? 'It starts when SillyTavern\'s page is loaded anew.' : 'It is gone when SillyTavern\'s page is loaded anew.'));
    if (isOpen(p) && againOn?.id === p.id && !st.busy) c.append(againBox(p));
    if (p.note && p.state === 'applied') c.append(el('div', 'note', p.note));
    if (p.error && p.state === 'failed') c.append(el('div', 'err', p.error));
    if (p.undoError) c.append(el('div', 'err', p.undoError));
    if (p.undoNote && p.state === 'undone') c.append(el('div', 'note', p.undoNote));
    // Undo found the item changed since: both versions, and the user picks.
    if (p.conflict) {
        const MADE = { create_card: 'Delete the card anyway', create_lorebook: 'Delete the lorebook anyway', create_persona: 'Delete the persona anyway', create_preset: 'Delete the preset anyway' };
        const made = Object.hasOwn(MADE, p.op);
        // SillyTavern holds these and saves them whole: only the item can go back.
        const pageHeld = /_message|_in_chat$|_story$|persona|preset|playbook|_extension/.test(p.op);
        const box = el('div', 'conflict');
        box.append(el('div', 'q', 'This changed after the co-pilot\'s change. What should Undo do?'));
        box.append(el('div', 'label', 'Now:'), el('div', 'now', show(p.conflict.current)));
        if (!made) box.append(el('div', 'label', 'Before the co-pilot\'s change:'), el('div', 'before', show(p.conflict.before)));
        const r = el('div', 'actions');
        r.append(act('Keep it as it is now', '', () => P.invoke('undo', p.id, 'keep')));
        if (made) r.append(act(MADE[p.op], 'danger', () => P.invoke('undo', p.id, 'mine')));
        else {
            if (!p.conflict.noMine) r.append(act('Put back what it was before', '', () => P.invoke('undo', p.id, 'mine')));
            if (!pageHeld) {
                const w = act('Put the whole file back', '', () => P.invoke('undo', p.id, 'file'));
                w.title = 'The file as it was before the co-pilot\'s change: later changes to it are lost too.';
                r.append(w);
            }
        }
        box.append(r);
        c.append(box);
    }
    return c;
}

function renderProfiles() {
    const sel = $('#profileSel');
    const list = profiles?.available ? profiles.profiles : [];
    const opts = [el('option', null, 'SillyTavern\'s current connection')];
    opts[0].value = '';
    const own = profiles?.own || [], group = (label, l) => { const g = el('optgroup'); g.label = label; g.append(...l.map(p => { const o = el('option', null, p.name); o.value = p.id; return o; })); return g; };
    opts.push(group('Co-pilot\'s own', [...own, { id: '+', name: 'New connection…' }]));
    if (list.length) opts.push(group('Connection Profiles', list));
    sel.replaceChildren(...opts);
    // The picked one isn't there: shown, so nobody thinks another connection is used.
    if (st?.profileId && !list.some(p => p.id === st.profileId) && !ownOf(st.profileId)) { const o = el('option', null, '(the profile you picked is missing)'); o.value = st.profileId; sel.append(o); }
    sel.value = st?.profileId || '';
    renderWhere();
    $('#log .empty')?.replaceWith(welcome()); // (its tip depends on the profiles)
}

function renderWhere() {
    const p = profiles?.profiles?.find(x => x.id === $('#profileSel').value);
    setTimeout(drawUnder, 0); drawOwn();
    const mine = ownNow();
    if (mine) { $('#profileWhere').textContent = mine.model ? `Only the co-pilot uses it. Your chat stays as it is.${mine.facts.sub === false ? ' This model isn\'t in your subscription: it is paid.' : ''}` : 'Pick a model: nothing is sent before that.'; return; }
    const picked = $('#profileSel').value, other = profiles?.mainApi && profiles.mainApi !== 'openai';
    $('#profileWhere').textContent = profiles?.error ? profiles.error
        : picked && !p ? 'Nothing is sent until you pick another one (it was deleted, or Connection Manager is off).'
        : !picked && profiles && other ? (profiles.available ? 'SillyTavern isn\'t set to Chat Completion: pick a Connection Profile here (Chat or Text Completion).' : 'SillyTavern isn\'t set to Chat Completion: turn on Connection Manager under Extensions and make a Connection Profile for the co-pilot.')
        : p ? `Sends to: ${[p.api, p.model].filter(Boolean).join(' · ')}${p.preset ? ` (sampler settings of "${p.preset}")` : ''}`
        : profiles && !profiles.available ? 'Connection Manager is off: SillyTavern\'s current Chat Completion connection is used.'
        : 'Sends through SillyTavern\'s current Chat Completion connection.';
}

// ---- actions ----
async function act(fn) {
    try { const s = await fn(); newest = null; st = s; drawAll(); } catch (e) { showError(e); } // (newer than any refresh still on its way; another session has its own list)
}
function showNote(text) {
    const log = $('#log');
    log.append(el('div', 'msg info', text));
    log.scrollTop = log.scrollHeight;
}
function showError(e) {
    const log = $('#log'), text = String(e.message || e).replace(/^Error: /, '');
    if (sticky) log.querySelector(':scope > .msg.err')?.remove();
    sticky = { sid: st?.current?.id, n: st?.current?.messages.length ?? 0, text, seen: true };
    log.append(el('div', 'msg err', text));
    log.scrollTop = log.scrollHeight;
}

$('#btnNew').addEventListener('click', () => { goJob(); act(() => P.invoke('sessionNew', tab)); });
$('#btnRename').addEventListener('click', () => {
    target = st.current?.id || null;
    $('#deleteBox').hidden = true;
    $('#renameBox').hidden = false;
    $('#renameInput').value = st.current?.name || '';
    $('#renameInput').focus();
    $('#renameInput').select();
});
const rename = () => {
    const name = $('#renameInput').value;
    $('#renameBox').hidden = true;
    if (target) act(() => P.invoke('sessionRename', target, name, tab));
};
$('#btnRenameOk').addEventListener('click', rename);
$('#renameInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); rename(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); $('#renameBox').hidden = true; }
});
$('#btnDelete').addEventListener('click', () => {
    const n = (st.current?.messages || []).flatMap(m => m.proposals || []).filter(p => p.change && (['applied', 'failed'].includes(p.state) || p.undoRest)).length;
    $('#deleteQ').textContent = n ? `Delete this session? ${n === 1 ? 'The change' : `The ${n} changes`} made in it can't be undone any more then.` : 'Delete this session?';
    target = st.current?.id || null; $('#renameBox').hidden = true; $('#deleteBox').hidden = false; });
$('#btnDeleteNo').addEventListener('click', () => { $('#deleteBox').hidden = true; });
$('#btnDeleteYes').addEventListener('click', () => {
    $('#deleteBox').hidden = true;
    if (target) act(() => P.invoke('sessionDelete', target, tab));
});
$('#profileSel').addEventListener('focus', () => loadProfiles());
// ---- the pages: the job, and one other at a time over it ----
const PAGES = { sees: '#seesBox', changes: '#changesBox', books: '#booksBox', memory: '#memoryBox', sent: '#sentBox', sessions: '#sessionsBox', options: '#optBox', bench: '#benchBox', repair: '#repairBox', made: '#madeBox', request: '#previewBox' };
const TABS = { job: '#btnJob', sees: '#btnSees', changes: '#btnChanges', books: '#btnBooks' };
const pageOpen = () => Object.keys(PAGES).find(k => !$(PAGES[k]).hidden) || 'job';
function goJob() { for (const s of Object.values(PAGES)) $(s).hidden = true; }
function drawPages(list = []) {
    // (the one that was opened last stays)
    const last = list.map(m => m.target).filter(t => !t.hidden).at(-1);
    if (last) for (const s of Object.values(PAGES)) if ($(s) !== last) $(s).hidden = true;
    const now = pageOpen(), shown = now === 'request' ? 'sees' : now;
    document.body.dataset.page = now;
    $('#log').inert = now !== 'job'; // (it keeps its place below the page)
    for (const [k, s] of Object.entries(TABS)) if (k === shown) $(s).setAttribute('aria-current', 'page'); else $(s).removeAttribute('aria-current');
}
{ const o = new MutationObserver(drawPages); for (const s of Object.values(PAGES)) o.observe($(s), { attributes: true, attributeFilter: ['hidden'] }); }
$('#btnJob').addEventListener('click', goJob);
for (const s of ['#btnSees', '#btnWhere']) $(s).addEventListener('click', () => { $('#seesBox').hidden = false; loadTray(); });
const menu = open => { $('#menu').hidden = !open; $('#btnMore').setAttribute('aria-expanded', String(open)); if (open) $('#menu button').focus(); };
$('#btnMore').addEventListener('click', () => menu($('#menu').hidden));
$('#menu').addEventListener('click', () => menu(false));
$('#menu').addEventListener('keydown', e => { const l = [...$('#menu').children], i = l.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus(); } });
document.addEventListener('pointerdown', e => { if (!$('#menu').hidden && !e.target.closest('#menu, #btnMore')) menu(false); });
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (!$('#menu').hidden) { menu(false); $('#btnMore').focus(); } else if (pageOpen() === 'memory') $('#btnMemoryClose').click(); else if (pageOpen() === 'request') $('#btnPreviewClose').click(); else if (!e.target.closest('.edit, .memline, #bookForm')) goJob();
});
// ---- the test SillyTavern ----
let benchNow = null, benchPic = 0;
const BENCH = { stopped: b => (b.made ? 'It isn\'t running.' : 'It isn\'t made yet. The first start takes a little longer.'), starting: b => b.step || 'Starting it…', running: b => `It runs: SillyTavern ${b.version}.`, broken: b => `It didn't work: ${b.problem}` };
function drawBench(v) {
    benchNow = v; const b = v.info, on = b.state === 'running', busy = b.state === 'starting';
    $('#benchState').textContent = b.old ? 'This needs a newer SillyTavern Desktop.' : BENCH[b.state](b); $('#benchState').className = b.state;
    $('#btnBenchStart').hidden = on; $('#btnBenchStart').disabled = busy || !!b.old; $('#btnBenchStart').textContent = busy ? 'Starting…' : b.state === 'broken' ? 'Try again' : 'Start it';
    for (const s of ['#btnBenchStop', '#btnBenchShow', '#btnBenchLook']) $(s).hidden = !on;
    $('#btnBenchReset').hidden = $('#btnBenchRemove').hidden = !b.made || busy;
    if (!on) $('#benchPicture').hidden = true;
    const list = v.errors || [];
    $('#benchErrors').replaceChildren(...(!on && !list.length ? [] : [el('h3', null, list.length ? 'What went wrong in it' : 'No errors in it.')]), ...list.map(e => { const d = el('div', `bencherr ${e.level}`); d.append(el('span', 'where', `${e.from === 'server' ? 'Server' : e.level === 'blocked' ? 'Held back' : e.level === 'warning' ? 'Warning' : 'Page'}${e.count > 1 ? ` (${e.count} times)` : ''}${e.where ? `, ${e.where}` : ''}`), el('div', 'line', e.text)); return d; }));
}
async function loadBench({ picture = false } = {}) {
    try { drawBench(await P.invoke('bench')); } catch (e) { $('#benchState').textContent = String(e.message || e); return; }
    if (benchNow.info.state !== 'running' || (!picture && !$('#benchPicture').hidden)) return;
    const job = ++benchPic, src = await P.invoke('benchPicture').catch(() => null);
    if (job === benchPic && src) { $('#benchPicture').src = src; $('#benchPicture').hidden = false; }
}
const benchDo = what => { P.invoke('benchDo', what).then(() => loadBench({ picture: true }), async e => { await loadBench(); if (benchNow?.info.state !== 'broken') $('#benchState').textContent = String(e.message || e); }); setTimeout(loadBench, 150); };
// ---- creations: a look and extensions as one, for others and from others ----
let madeNow = null, madeRev = null, madeReload = false, madeTried = null;
const madeSay = (text, bad = false) => { $('#madeSays').textContent = text; $('#madeSays').className = bad ? 'bad' : 'good'; };
const reloadNow = () => { const b = el('button', 'primary', 'Reload SillyTavern'); b.addEventListener('click', async () => { const a = await P.invoke('repairReload').catch(e => ({ ok: false, error: String(e.message || e) })); if (a.ok) { madeReload = false; madeSay(''); } else madeSay(a.error, true); }); return b; };
async function loadMade() { try { madeNow = await P.invoke('made'); } catch (e) { madeSay(String(e.message || e), true); return; } drawMade(); }
function drawMade() {
    const v = madeNow, n = v.looks.length + v.extensions.length, was = new Map([...$('#madeList').querySelectorAll('input')].map(i => [i.value, i.checked])), any = v.session.look || v.session.extensions.length;
    $('#madeNone').hidden = n > 0; $('#madeForm').hidden = !n || v.old;
    const tick = (value, label, on, only) => { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = value; i.checked = was.has(value) ? was.get(value) : on; i.addEventListener('change', () => { if (only && i.checked) for (const o of $('#madeList').querySelectorAll('input[value^="look:"]')) if (o !== i) o.checked = false; madeButtons(); }); l.append(i, ` ${label}`); return l; };
    $('#madeList').replaceChildren(...v.looks.map(x => tick(`look:${x}`, `Look "${x}"`, x === v.session.look, true)), ...v.extensions.map(x => tick(`ext:${x.folder}`, `Extension "${x.name}"`, any ? v.session.extensions.includes(x.folder) : false)));
    if (!$('#madeBy').value) $('#madeBy').value = v.by || '';
    madeButtons();
    $('#madeInstalled').replaceChildren(...(v.installed.length ? [el('h3', null, 'Installed from others')] : []), ...v.installed.map(x => {
        const d = el('div', 'extrow'), top = el('div', 'row'), b = el('button', '', 'Take out'); let sure = false;
        b.setAttribute('aria-label', `Take out: ${x.name}`); b.addEventListener('click', async () => { b.disabled = true; const r = await P.invoke('madeTakeOut', x.id, sure).catch(e => ({ ok: false, error: String(e.message || e) })); b.disabled = false; if (r.changed) { sure = true; b.textContent = 'Take out anyway'; madeSay(`${r.changed} was changed since it was installed. "Take out anyway" loses those changes.`, true); return; } if (r.reload) madeReload = true; madeSay(r.ok ? `"${x.name}" is taken out.` : r.error, !r.ok); await loadMade(); if (madeReload) $('#madeSays').append(' ', reloadNow()); if (!r.ok) forget(x); });
        top.append(el('b', null, x.name), b); d.append(top, el('div', 'msgline', `${x.by ? `By ${x.by}. ` : ''}${x.parts.join(', ')}. Installed ${new Date(x.at).toLocaleDateString()}.`)); return d;
    }));
}
// (what can't be taken out any more, because its backup is gone, can at least leave the list)
function forget(x) { const b = el('button', '', 'Take it off this list'); b.addEventListener('click', async () => { await P.invoke('madeForget', x.id); madeSay(''); loadMade(); }); $('#madeSays').append(' ', b); }
const madeTicked = k => [...$('#madeList').querySelectorAll('input:checked')].map(i => i.value).filter(x => x.startsWith(`${k}:`)).map(x => x.slice(k.length + 1));
function madeButtons() { const ok = $('#madeName').value.trim() && madeTicked('look').length + madeTicked('ext').length; $('#btnMadeFile').disabled = $('#btnMadeFolder').disabled = !ok; }
$('#madeName').addEventListener('input', madeButtons);
for (const kind of ['File', 'Folder']) $(`#btnMade${kind}`).addEventListener('click', async () => {
    try { const to = await P.invoke('madeSave', { kind: kind.toLowerCase(), name: $('#madeName').value, about: $('#madeAbout').value, by: $('#madeBy').value, look: madeTicked('look')[0] || '', extensions: madeTicked('ext') }); if (to) madeSay(`Saved: ${to}`); } catch (e) { madeSay(String(e.message || e), true); }
});
$('#btnMadeOpen').addEventListener('click', () => $('#madeFile').click());
$('#madeFile').addEventListener('change', async () => {
    const f = $('#madeFile').files[0]; $('#madeFile').value = ''; if (!f) return; madeRev = null; madeTried = null; madeSay('');
    try { if (f.size > 2000000) throw new Error('This file is too big for a creation.'); madeRev = await P.invoke('madeOpen', await f.text()); } catch (e) { madeSay(String(e.message || e), true); }
    drawReview();
});
const STATE_OF = { new: '', replaces: 'It replaces the one you have. "Take out" puts yours back.', same: 'You have exactly this one already.', taken: 'You have another extension in a folder of this name.' };
function drawReview() {
    const r = madeRev, box = $('#madeReview'); box.hidden = !r; if (!r) return; const taken = r.extensions.some(x => x.state === 'taken');
    box.replaceChildren(el('div', 'target', r.name), ...(r.by ? [el('div', 'msgline', `By ${r.by} (as the file says)`)] : []), ...(r.about ? [el('div', '', r.about)] : []));
    if (r.extensions.length) box.append(el('div', 'outside', 'It has code from somebody else. An extension can do everything SillyTavern can, also read your chats. Install it only if you trust who gave it to you.'));
    if (madeTried) { const t = el('div', madeTried.ok ? 'good' : 'bad', madeTried.ok ? 'It works in the test SillyTavern.' : 'Something went wrong in the test SillyTavern.'); box.append(t); if (madeTried.picture) { const p = el('img', 'extpic'); p.src = madeTried.picture; p.alt = 'The test SillyTavern with it'; box.append(p); } if (!madeTried.ok) { const d = el('details', 'code'); d.append(el('summary', 'msgline', 'What went wrong'), el('pre', null, madeTried.text)); box.append(d); } }
    if (r.look) { const c = el('div', 'part'); c.append(el('b', null, `Look "${r.look.name}"`)); lookBody(c, { state: 'applied', shown: r.look }); box.append(c); }
    for (const x of r.extensions) { const c = el('div', 'part'); c.append(el('b', null, `Extension "${x.name}"`)); if (STATE_OF[x.state]) c.append(el('div', x.state === 'taken' ? 'bad' : 'msgline', STATE_OF[x.state])); extBody(c, { shown: { files: x.files, before: x.before, powers: x.powers } }); box.append(c); }
    const row = el('div', 'row wrap'), button = (label, cls, wait, fn) => { const b = el('button', cls, label); b.addEventListener('click', async () => { for (const o of row.children) o.disabled = true; b.textContent = wait; try { await fn(); } catch (e) { madeSay(String(e.message || e), true); } drawReview(); }); row.append(b); return b; };
    button('Install', 'primary', 'Installing…', async () => { const a = await P.invoke('madeInstall'); if (!a.ok) { madeSay(a.error, true); return; } madeRev = null; madeReload ||= a.reload; madeSay(a.nothing ? 'You have all of it already.' : `"${r.name}" is installed.`); await loadMade(); if (madeReload && !a.nothing) $('#madeSays').append(' ', reloadNow()); }).disabled = taken;
    button(madeTried ? 'Try it again' : 'Try it first', '', 'Trying it…', async () => { madeSay(''); madeTried = await P.invoke('madeTry'); });
    if (madeTried) button('Open its window', '', 'Opening…', () => P.invoke('madeShow'));
    button('Close', '', 'Close', async () => { madeRev = null; madeTried = null; }); box.append(row);
}
$('#btnMade').addEventListener('click', () => { $('#madeBox').hidden = false; loadMade(); });
$('#btnMadeClose').addEventListener('click', () => { $('#madeBox').hidden = true; });
// ---- which extension breaks or slows SillyTavern ----
const STEP = { start: () => 'Starting the test SillyTavern…', copy: x => `Copying ${num(x.n, 'extension')}…`, none: () => 'Trying it without extensions…', all: x => `Trying it with ${x.n === 1 ? 'the one' : `all ${x.n}`}…`, halves: x => `Looking for the one: ${x.n} of them switched on…`, rest: x => `Trying it with the other ${x.n}…` };
const VERDICT = { stops: ['bad', 'SillyTavern doesn\'t come up with it'], breaks: ['bad', 'Writing or changing chats stops working with it'], together: ['bad', 'SillyTavern doesn\'t come up when these are on together'], errors: ['warn', 'Has errors'], slow: ['warn', 'Slow'], unknown: ['', 'Couldn\'t be checked'], cut: ['', 'Only errors that may come from the test: it has no internet and no server plugins'], fine: ['good', 'Fine'], off: ['', 'Switched off, not checked'] };
const secs = ms => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);
let repairNow = null, repairError = '', repairTurned = false;
async function loadRepair() { try { repairNow = await P.invoke('repair'); if (/^Stopped/.test(repairError) && !repairNow.running) repairError = ''; } catch (e) { repairError = String(e.message || e); } drawRepair(); }
function drawRepair() {
    const v = repairNow; if (!v) return; const r = v.result, run = v.running, worst = r?.list.filter(x => ['stops', 'breaks', 'together', 'errors', 'slow'].includes(x.verdict)) || [];
    $('#btnRepairRun').hidden = !!run; $('#btnRepairRun').disabled = !!v.old || !v.count; $('#btnRepairRun').textContent = r ? 'Check again' : 'Check them'; $('#btnRepairStop').hidden = !run; $('#repairMine').disabled = !!run;
    $('#repairState').className = run ? '' : repairError ? 'bad' : r ? (worst.length ? 'warn' : 'good') : '';
    $('#repairState').textContent = v.old ? 'This needs a newer SillyTavern Desktop.' : run ? STEP[run.what](run) : repairError || (r?.none ? `${worst.length ? `${num(worst.length, 'extension')} to look at.` : 'Nothing found: they all work here.'} SillyTavern's page was ready after ${secs(r.none.ms)} without extensions${r.all ? `, ${secs(r.all.ms)} with ${r.without ? 'the others' : 'all of them'}` : ''}.` : v.count ? `${num(v.count, 'extension')} switched on.` : 'You have no extensions that are switched on.');
    $('#repairList').hidden = !!run; $('#repairList').replaceChildren(...(r?.list || []).map(x => {
        const [cls, says] = VERDICT[x.verdict], d = el('div', `extrow ${cls}`), top = el('div', 'row'), b = el('button', '', x.on ? 'Turn off' : 'Turn on');
        b.setAttribute('aria-label', `${b.textContent}: ${x.name}`); b.addEventListener('click', async () => { b.disabled = true; repairError = ''; const a = await P.invoke('repairSwitch', x.folder, !x.on).catch(e => ({ ok: false, error: String(e.message || e) })); if (a.ok) repairTurned = true; else repairError = a.error; await loadRepair(); });
        top.append(el('b', null, x.name), b); d.append(top, el('div', 'says', says));
        if (!['off', 'stops', 'together', 'unknown'].includes(x.verdict)) d.append(el('div', 'msgline', `Loading ${secs(x.start)}, at work ${secs(x.use)}${x.draw ? `, drawing the page ${secs(x.draw)} more` : ''}`));
        if (x.errors.length) { const e = el('details', 'code'); e.append(el('summary', 'msgline', num(x.errors.length, 'error')), el('pre', null, x.errors.map(y => y.text + (y.count > 1 ? ` (${y.count} times)` : '')).join('\n\n'))); d.append(e); }
        return d;
    }));
    $('#btnRepairReload').hidden = !repairTurned || !!run; $('#btnRepairAsk').hidden = !r?.none || !!run || !st?.available;
}
$('#btnRepair').addEventListener('click', () => { $('#repairBox').hidden = false; loadRepair(); });
$('#btnRepairClose').addEventListener('click', () => { $('#repairBox').hidden = true; });
$('#btnRepairRun').addEventListener('click', async () => { repairError = ''; const p = P.invoke('repairRun', { mine: $('#repairMine').checked }).catch(e => { repairError = String(e.message || e).replace(/^Stopped\.$/, 'Stopped.'); }); await loadRepair(); await p; await loadRepair(); });
$('#btnRepairStop').addEventListener('click', () => { $('#btnRepairStop').disabled = true; P.invoke('repairStop').finally(() => { $('#btnRepairStop').disabled = false; }); });
$('#btnRepairReload').addEventListener('click', async () => { const a = await P.invoke('repairReload').catch(e => ({ ok: false, error: String(e.message || e) })); if (a.ok) repairTurned = false; repairError = a.ok ? '' : a.error; drawRepair(); });
$('#btnRepairAsk').addEventListener('click', () => { goJob(); putText('/find-fault What did the check of my extensions find, and what should I do?'); });
$('#btnBench').addEventListener('click', () => { $('#benchBox').hidden = false; loadBench({ picture: true }); });
$('#btnBenchClose').addEventListener('click', () => { $('#benchBox').hidden = true; });
for (const [s, what] of [['Start', 'start'], ['Stop', 'stop'], ['Show', 'show']]) $(`#btnBench${s}`).addEventListener('click', () => benchDo(what));
$('#btnBenchLook').addEventListener('click', () => loadBench({ picture: true }));
for (const [s, what, ask] of [['Reset', 'reset', 'Start anew: sure?'], ['Remove', 'remove', 'Remove it: sure?']]) $(`#btnBench${s}`).addEventListener('click', e => {
    const b = e.currentTarget, was = b.dataset.was ||= b.textContent;
    if (b.textContent === was) { b.textContent = ask; setTimeout(() => { b.textContent = was; }, 4000); return; }
    b.textContent = was; benchDo(what);
});
$('#btnCopyAll').addEventListener('click', async () => { const l = st?.current?.messages || []; if (!l.length) return; try { await navigator.clipboard.writeText(allText(l)); showNote('The conversation is copied.'); } catch (e) { showError(e); } });
// The line below the box: who answers, and how much goes along.
const kilo = n => (n >= 1000 ? `${(n / 1000).toFixed(n < 10000 ? 1 : 0).replace(/\.0$/, '')}k` : String(n || 0));
function drawUnder() {
    const p = ownNow() || profiles?.profiles?.find(x => x.id === $('#profileSel').value), lost = !!$('#profileSel').value && !!profiles && !p, v = trayNow;
    const who = lost ? 'Pick a connection' : p && ownNow() && !p.model ? 'Pick a model' : p ? String(p.model || p.name).split('/').at(-1) : 'SillyTavern\'s connection';
    const size = v ? `${kilo(v.total)}${v.maxContext ? ` of ${kilo(v.maxContext)}` : ''}` : '';
    $('#btnWhere').textContent = v?.over && !lost ? `Too much for it: ${size}` : `${who}${v ? `, ${size} tokens` : ''}`;
    $('#btnWhere').classList.toggle('bad', lost || !!v?.over);
}
// ---- the colors of SillyTavern's theme ----
// Taken over only when one can read with them: a theme can be made for a picture behind the page.
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), light = c => { const [r, g, b] = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
let themeWas = '';
async function loadTheme() {
    const t = await P.invoke('theme').catch(() => null), key = JSON.stringify(t);
    if (key === themeWas) return;
    themeWas = key;
    const root = document.documentElement, set = (k, c) => (c ? root.style.setProperty(k, `rgb(${c.map(Math.round).join(' ')})`) : root.style.removeProperty(k));
    for (const k of ['--bg', '--text', '--accent', '--on']) set(k, null);
    root.style.removeProperty('color-scheme');
    if (!t?.text || !t.back) return;
    const text = t.text.slice(0, 3), dark = light(text) > 0.35, back = mix(dark ? [26, 25, 24] : [245, 245, 245], t.back.slice(0, 3), t.back[3]);
    if (contrast(text, back) < 5) return;
    let accent = (t.accent || text).slice(0, 3); for (let i = 0; i < 6 && contrast(accent, back) < 3.2; i++) accent = mix(accent, text, 0.25);
    set('--bg', back); set('--text', text); set('--accent', accent); set('--on', contrast([20, 18, 16], accent) > contrast([255, 255, 255], accent) ? [20, 18, 16] : [255, 255, 255]);
    root.style.setProperty('color-scheme', dark ? 'dark' : 'light');
}
loadTheme();
// Options: steady and the instructions are kept per profile.
function renderOptions(o) {
    $('#steadyBox').checked = !!o.steady; $('#streamBox').checked = !!o.stream; $('#toolsBox').checked = !!o.tools; $('#goingBox').checked = o.keepGoing !== false; $('#autoBox').checked = !!o.autoApply;
    $('#inventoryBox').checked = !!o.inventory;
    $('#internetRow').hidden = !o.hasInternet; $('#internet').checked = o.internet === true;
    $('#storyBox').checked = !!o.storyLine;
    $('#toolsWhy').textContent = o.toolsWhy || ''; $('#toolsWhy').hidden = !o.toolsWhy;
    $('#tierSel').value = o.tier;
    $('#tierSel').options[0].textContent = `Automatic (now: ${o.auto})`;
}
const loadOptions = () => P.invoke('options').then(renderOptions).catch(() => {});
const setOption = (key, value) => P.invoke('setOption', key, value).then(o => { renderOptions(o); loadTray(); }, showError);
$('#btnOptions').addEventListener('click', () => { $('#optBox').hidden = false; loadOptions(); });
$('#btnOptionsClose').addEventListener('click', () => { $('#optBox').hidden = true; });
$('#profileSel').addEventListener('change', async e => {
    if (e.target.value === '+') { e.target.value = st.profileId || ''; openForm(); return; }
    shutForm(); shutModels();
    renderWhere();
    try { await P.invoke('setProfile', e.target.value || null); st.profileId = e.target.value || null; loadOptions(); loadTray(); } catch (err) { showError(err); }
});
$('#steadyBox').addEventListener('change', e => setOption('steady', e.target.checked));
$('#streamBox').addEventListener('change', e => setOption('stream', e.target.checked));
$('#toolsBox').addEventListener('change', e => setOption('tools', e.target.checked));
$('#goingBox').addEventListener('change', e => setOption('keepGoing', e.target.checked));
$('#autoBox').addEventListener('change', e => setOption('autoApply', e.target.checked));
$('#tierSel').addEventListener('change', e => setOption('tier', e.target.value));
$('#storyBox').addEventListener('change', async e => { await setOption('storyLine', e.target.checked); checkStory(); });
$('#internet').addEventListener('change', e => setOption('internet', e.target.checked));
$('#inventoryBox').addEventListener('change', e => setOption('inventory', e.target.checked));
$('#btnSetupRefresh').addEventListener('click', async () => {
    try { await P.invoke('setupRefresh'); loadTray(); $('#btnSetupRefresh').textContent = 'Done'; setTimeout(() => { $('#btnSetupRefresh').textContent = 'Refresh'; }, 1500); } catch (e) { showError(e); }
});

// What is typed and not sent outlives the panel (it is closed with its page) and a restart.
const keepDraft = () => { P.invoke('draftSet', $('#input').value).catch(() => {}); };
$('#input').addEventListener('input', keepDraft);
P.invoke('draft').then(t => { if (t && !$('#input').value) { $('#input').value = t; lookForBook(); } }).catch(() => {});
// A text put into the box for the user: what they typed there stays, behind it. (One put there before, and not changed, goes.)
let lastPut = '';
function putText(text) {
    const i = $('#input'), old = i.value.trim();
    i.value = old && old !== lastPut && old !== text ? `${text}\n\n${i.value}` : text;
    lastPut = text; i.focus(); i.dispatchEvent(new Event('input', { bubbles: true })); lookForBook();
}
let sending = false; // a second Send while the first is on its way does nothing
async function sendOrStop({ fromKey = false } = {}) {
    if (st?.busy) {
        // Enter never stops a reply, and Stop only stops this session's.
        if (!fromKey && st.busy.sessionId === st.current?.id) await P.invoke('stop', st.busy.sessionId).catch(showError);
        return;
    }
    const input = $('#input');
    const text = input.value.trim();
    if (!text || sending) return;
    if (await command(text)) return;
    goJob();
    sending = true;
    input.value = ''; // taken now: what is typed from here on stays
    keepDraft();
    const playbook = !noBook;
    noBook = false;
    hideSlash();
    showBook(null);
    const instead = replacing?.id === st.current?.id ? replacing : null;
    stopReplacing();
    try {
        await P.invoke(instead ? 'again' : 'send', text, { playbook, sid: sid(), ...(instead ? { at: instead.at } : {}) });
        await refresh().catch(showError);
    } catch (e) {
        if (!playbook) noBook = true;
        // (something else was typed meanwhile: both stay)
        input.value = input.value.trim() && input.value.trim() !== text ? `${text}\n\n${input.value}` : text; keepDraft(); lookForBook();
        if (instead) { replacing = instead; $('#trayEdit').hidden = false; }
        showError(e);
    } finally { sending = false; }
}
$('#btnSend').addEventListener('click', sendOrStop);
$('#input').addEventListener('keydown', e => {
    if (slashKey(e)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendOrStop({ fromKey: true }); }
});

// Pushed by the main part: a reply streaming in, or a state change.
P.onMessage(m => {
    if (m?.type === 'ask') {
        // Ask mode (Batch 16): a question from the guide, put in the box but
        // never sent until the user presses send.
        if (!$('#input')) return;
        putText(String(m.text ?? ''));
        lookForBook();
        return;
    }
    if (m?.type === 'state') { profiles = null; loadTheme(); refresh(); return; }
    if (m?.type === 'step' || m?.type === 'sessions') { refresh(); return; }
    if (m?.type === 'repair') { if (!$('#repairBox').hidden) loadRepair(); return; }
    if (m?.type === 'bench') { if (!$('#benchBox').hidden) loadBench(); return; }
    if (m?.type !== 'turn' || !st) return;
    if (m.done) { refresh().then(() => { if (m.saveError) showError(m.saveError); }); return; }
    if (m.sessionId !== st.current?.id) return;
    const last = [...document.querySelectorAll('#log .msg.pending .text')].at(-1);
    if (last) { last.textContent = m.text || m.hint; st.busy = { ...st.busy, text: m.text, hint: m.hint, note: m.note, thinking: m.thinking }; showThinking(last.closest('.msg'), m.thinking); showAbout(last.closest('.msg'), m.note); }
    else { st.busy = { sessionId: m.sessionId, text: m.text, hint: m.hint, note: m.note, thinking: m.thinking }; render(); }
    const log = $('#log');
    if (log.scrollHeight - log.scrollTop - log.clientHeight < 120) log.scrollTop = log.scrollHeight; // (not while the user reads further up)
});
P.onTab(() => { loadTheme(); refresh().then(checkStory, () => {}); });
// Another chat was opened meanwhile: the list of what is sent follows when the mouse comes over.
let lookedAt = 0;
document.addEventListener('pointerenter', () => { if (!st || st.busy || Date.now() - lookedAt < 3000) return; lookedAt = Date.now(); loadTheme(); if (st.current?.messages.length) loadTray(); else refresh(); });

// ---- playbooks: the "/" list, the one the message being typed gets, and the view ----
let bookList = [];
let noBook = false;   // the user took it off this message
let slashAt = 0;      // the highlighted line of the "/" list
let bookJob = 0, bookTimer = null;
const loadBooks = () => P.invoke('playbooks').then(list => { bookList = list; return list; }, () => bookList);
function showBook(b) {
    const row = $('#trayBook');
    row.hidden = !b;
    if (b) row.querySelector('.label').textContent = `Skill: ${b.title || b.name}${b.tokens ? ` · ${fmt(b.tokens)}` : ''}`;
}
// Asked a moment after the last key; a late answer for an older text is dropped.
function lookForBook() {
    keepDraft();
    clearTimeout(bookTimer);
    const job = ++bookJob;
    bookTimer = setTimeout(async () => {
        const text = $('#input').value.trim();
        if (!text) noBook = false; // a new message starts over
        const b = !text || (noBook && !text.startsWith('/')) ? null : await P.invoke('playbookFor', text).catch(() => null);
        if (job === bookJob && text === $('#input').value.trim()) showBook(b);
    }, 250);
}
$('#trayBook .rm').addEventListener('click', () => {
    noBook = true;
    const i = $('#input');
    if (/^\/\S+/.test(i.value)) i.value = i.value.replace(/^\/\S+\s*/, '');
    showBook(null);
    i.focus();
});
const slashOf = () => /^\/([\p{L}\p{N}-]*)$/u.exec($('#input').value)?.[1] ?? null;
// Not playbooks: what the panel does itself.
const COMMANDS = [{ name: 'remember', title: 'Save something to memory: /remember I like short greetings', description: '' }, { name: 'forget', title: 'See what is remembered, and delete lines', description: '' },
    { name: 'compact', title: 'Summarize the older messages for the AI (you still see them)', description: 'You can write behind it what must not get lost.' }];
const slashHits = q => [...COMMANDS, ...bookList].filter(b => !q || b.name.includes(q.toLowerCase()) || b.title.toLowerCase().includes(q.toLowerCase()));
function hideSlash() { $('#slashList').hidden = true; }
function renderSlash() {
    const q = slashOf();
    const hits = q === null ? [] : slashHits(q);
    $('#slashList').hidden = !hits.length;
    if (!hits.length) return;
    slashAt = Math.max(0, Math.min(slashAt, hits.length - 1));
    $('#slashList').replaceChildren(...hits.map((b, i) => {
        const x = el('button', i === slashAt ? 'on' : '', `/${b.name}`);
        x.append(el('span', 'about', b.title));
        x.addEventListener('mousedown', e => { e.preventDefault(); takeSlash(b); }); // (the box keeps the focus)
        return x;
    }));
    $('#slashList .on')?.scrollIntoView({ block: 'nearest' });
}
// What is typed already stays, behind the name.
function takeSlash(b) {
    const i = $('#input');
    if (b.name === 'forget' && COMMANDS.includes(b)) { i.value = ''; keepDraft(); hideSlash(); openMemory(); return; }
    if (b.name === 'compact' && COMMANDS.includes(b)) { i.value = ''; keepDraft(); hideSlash(); compact(); return; }
    i.value = `/${b.name} ${i.value.replace(/^\/\S*\s*/, '')}`;
    i.focus();
    i.setSelectionRange(i.value.length, i.value.length);
    hideSlash();
    lookForBook();
}
// Keys while the list is open: true when the key was for it.
function slashKey(e) {
    if ($('#slashList').hidden || e.isComposing) return false;
    const hits = slashHits(slashOf() ?? '');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') slashAt = (slashAt + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    else if (e.key === 'Escape') { e.preventDefault(); hideSlash(); return true; }
    else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); takeSlash(hits[slashAt]); return true; }
    else return false;
    e.preventDefault();
    renderSlash();
    return true;
}
$('#input').addEventListener('input', () => {
    if (slashOf() === null) hideSlash();
    else { slashAt = 0; if (slashOf() === '') loadBooks().then(renderSlash); renderSlash(); }
    lookForBook();
});
$('#input').addEventListener('blur', () => setTimeout(hideSlash, 150));

let editing = null; // { was }: the form is open (was: the name of the one being changed)
function bookForm(b, { was = null } = {}) {
    editing = { was };
    $('#booksList').hidden = true;
    $('#bookForm').hidden = false;
    $('#bookName').value = b?.name || '';
    $('#bookAbout').value = b?.description || '';
    $('#bookTriggers').value = (b?.triggers || []).join(', ');
    $('#bookText').value = b?.text || '';
    $('#bookErr').textContent = '';
    Object.assign($('#bookForm').dataset, { name: b?.name || '', title: b?.title || '' });
    $('#skillGet').hidden = true;
    $('#bookName').focus();
}
function closeBookForm() { editing = null; $('#bookForm').hidden = true; $('#booksList').hidden = false; }
async function renderPlugins() {
    const v = await P.invoke('plugins').catch(() => null), open = new Set([...document.querySelectorAll('#pluginsList > .book[data-open]')].map(x => x.dataset.open));
    $('#pluginsPart').hidden = !v?.can && !v?.list.length;
    $('#pluginsList').replaceChildren(...(v?.list || []).map(p => {
        const d = el('div', 'book'), t = el('div', 'title'), on = el('input'), l = el('label', 'check'), body = el('div'), r = el('div', 'actions');
        d.dataset.name = p.name; on.type = 'checkbox'; on.checked = p.on; on.disabled = !!p.problem; l.append(on, ` ${p.title}`); t.append(l, el('span', 'tag', p.problem ? 'can\'t be used' : p.changed ? 'changed: look again' : p.on ? 'on' : 'off'));
        d.append(t, el('div', 'about', p.problem || p.description));
        const show = yes => { body.replaceChildren(); if (yes) { d.dataset.open = p.hash; pluginBody(body, { ...p, description: `Version ${p.version || '?'}${p.author ? `, by ${p.author}` : ''}${p.rules ? '. Brings house rules' : ''}${p.skills?.length ? `. Skills: ${p.skills.map(s => `/${s}`).join(', ')}` : ''}` }); if (p.log.length) { const x = el('details', 'more'); x.append(el('summary', null, 'What it did lately'), el('div', 'text', p.log.map(y => `${new Date(y.at).toLocaleTimeString()} ${y.tool}, ${y.ms} ms${y.did.length ? `: ${y.did.join('; ')}` : ''}${y.error ? `. Failed: ${y.error}` : ''}`).join('\n'))); body.append(x); } } else delete d.dataset.open; look.textContent = yes ? 'Close' : 'Look'; };
        const button = (label, fn) => { const b = el('button', null, label); b.addEventListener('click', fn); r.append(b); return b; };
        const look = button('Look', () => show(!d.dataset.open));
        on.addEventListener('change', async () => {
            // (one that was never on, or is another one now: seen first)
            if (on.checked && !d.dataset.open) { on.checked = false; show(true); body.prepend(el('div', 'maywarn', 'Look at what it may do, then tick it again to turn it on.')); return; }
            try { await P.invoke('pluginTurn', p.name, on.checked, p.hash); } catch (e) { showError(e); } renderBooks(); loadTray();
        });
        button('Save a copy…', () => P.invoke('pluginSave', p.name).catch(showError));
        const del = button('Delete', async () => { if (del.textContent === 'Delete') { del.textContent = 'Delete it?'; setTimeout(() => { del.textContent = 'Delete'; }, 4000); return; } await P.invoke('pluginRemove', p.name).catch(showError); renderBooks(); loadTray(); });
        d.append(body, r); if (open.has(p.hash)) show(true); // (not when it is another one now: it has to be looked at again)
        return d;
    }));
}
async function renderBooks() {
    await loadBooks(); renderPlugins();
    const order = [...bookList.filter(b => b.own), ...bookList.filter(b => !b.own)];
    $('#booksList').replaceChildren(...order.map(b => {
        const d = el('div', 'book');
        d.dataset.name = b.name;
        const t = el('div', 'title', `${b.title} `);
        if (b.own && !b.plugin) t.append(el('span', 'tag', b.replaces ? 'yours, instead of the built-in one' : 'yours'));
        d.append(t, el('div', 'about', b.description));
        for (const f of b.files || []) {
            const x = el('details', 'more'), body = el('div', 'text');
            x.append(el('summary', null, `${f.path} (${fmt(f.chars)})`), body);
            x.addEventListener('toggle', async () => { if (x.open && !body.textContent) body.textContent = await P.invoke('playbookFile', b.name, f.path).catch(e => String(e.message || e)) ?? ''; });
            d.append(x);
        }
        const r = el('div', 'actions');
        const button = (label, fn, cls = '') => { const x = el('button', cls, label); x.addEventListener('click', fn); r.append(x); return x; };
        button('Use', () => { $('#booksBox').hidden = true; takeSlash(b); });
        const read = button('Read', () => {
            const pre = d.querySelector('pre');
            if (pre) pre.remove(); else d.insertBefore(el('pre', null, b.text), r);
            read.textContent = pre ? 'Read' : 'Close';
        });
        if (b.plugin) t.append(el('span', 'tag', `from the plugin ${b.plugin}`));
        else if (b.own) {
            button('Edit', () => bookForm(b, { was: b.name }));
            const del = button('Delete', async () => {
                if (del.textContent === 'Delete') { del.textContent = 'Delete it?'; del.classList.add('danger'); setTimeout(() => { del.textContent = 'Delete'; del.classList.remove('danger'); }, 4000); return; }
                try { await P.invoke('playbookDelete', b.name); } catch (e) { showError(e); }
                renderBooks();
            });
        } else button('Make my own version', () => bookForm(b));
        d.append(r);
        return d;
    }));
    const broken = await P.invoke('playbooksBroken').catch(() => []);
    for (const x of broken) $('#booksList').append(el('div', 'book err', `${x.file} can't be used: ${x.problem}`));
}
// ---- skills from elsewhere: looked at first, added with a click each ----
const skillNote = (t, bad = false) => { $('#skillNote').textContent = t; $('#skillNote').classList.toggle('warn', bad); };
async function lookForSkills(from) {
    skillNote('Looking…'); $('#skillFound').replaceChildren();
    let r;
    try { r = await P.invoke('skillsFind', from); } catch (e) { skillNote(String(e.message || e), true); return; }
    skillNote(`${r.list.length === 1 ? `One ${r.list[0].kind === 'plugin' ? 'plugin' : 'skill'}` : `${r.list.length} skills and plugins`} found${r.from ? ` in ${r.from}` : ''}${r.skipped ? ` (${r.skipped} files that aren't text were left out)` : ''}. Both tell the co-pilot what to do: read before you add.`);
    $('#skillFound').replaceChildren(...r.list.map(x => {
        const d = el('div', 'book'), t = el('div', 'title', `${x.name || x.dir} `), act = el('div', 'actions'), add = el('button', 'primary', x.there === 'own' ? 'Replace mine' : 'Add');
        if (x.kind === 'plugin') {
            add.textContent = x.there ? 'Replace mine and turn on' : 'Add and turn on';
            d.append(el('div', 'title', `Plugin: ${x.title || x.dir}`));
            if (x.problem) { d.append(el('div', 'err', x.problem)); return d; }
            pluginBody(d, x);
            add.addEventListener('click', async () => { add.disabled = true; try { await P.invoke('skillsAdd', [`plugin:${x.name}`]); add.textContent = 'Added'; renderBooks(); loadTray(); } catch (e) { add.disabled = false; skillNote(String(e.message || e), true); } });
            act.append(add); d.append(act);
            return d;
        }
        if (x.there) t.append(el('span', 'tag', x.there === 'own' ? 'you have one with this name' : 'instead of the built-in one'));
        d.append(t, el('div', 'about', x.description));
        for (const [name, text, chars] of [...(x.text ? [['SKILL.md', x.text, x.text.length]] : []), ...x.files.map(f => [f.path, f.text, f.chars])]) { const m = el('details', 'more'); m.append(el('summary', null, `${name} (${fmt(chars)})`), el('div', 'text', text.length < chars ? `${text}\n…` : text)); d.append(m); }
        if (x.problem) { d.append(el('div', 'err', x.problem)); return d; }
        add.addEventListener('click', async () => { add.disabled = true; try { await P.invoke('skillsAdd', [x.name]); add.textContent = 'Added'; renderBooks(); } catch (e) { add.disabled = false; skillNote(String(e.message || e), true); } });
        act.append(add); d.append(act);
        return d;
    }));
}
$('#btnSkillGet').addEventListener('click', () => { closeBookForm(); $('#skillGet').hidden = false; $('#skillFound').replaceChildren(); skillNote(''); $('#skillUrl').focus(); });
$('#btnSkillClose').addEventListener('click', () => { $('#skillGet').hidden = true; });
$('#skillForm').addEventListener('submit', e => { e.preventDefault(); if ($('#skillUrl').value.trim()) lookForSkills({ github: $('#skillUrl').value.trim() }); });
$('#btnSkillFolder').addEventListener('click', () => $('#skillFolder').click());
$('#btnSkillZip').addEventListener('click', () => $('#skillZip').click());
$('#skillFolder').addEventListener('change', async e => {
    const files = [...e.target.files].filter(f => f.size <= 1e6).slice(0, 2000), list = await Promise.all(files.map(async f => ({ path: f.webkitRelativePath || f.name, text: await f.text() })));
    e.target.value = ''; lookForSkills({ files: list.filter(f => !f.text.includes('\0')) });
});
$('#skillZip').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 40e6) { skillNote('That zip is too big (at most 40 MB).', true); return; }
    const b = new Uint8Array(await f.arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768));
    lookForSkills({ zip: btoa(t) });
});
$('#btnBooks').addEventListener('click', async () => {
    if (!editing) closeBookForm(); // (one being written is still there)
    $('#booksBox').hidden = false;
    P.invoke('options').then(o => { $('#autoBookBox').checked = !!o.autoPlaybook; }).catch(() => {});
    renderBooks();
});
$('#btnBooksClose').addEventListener('click', () => { $('#booksBox').hidden = true; lookForBook(); });
$('#autoBookBox').addEventListener('change', e => P.invoke('setOption', 'autoPlaybook', e.target.checked).catch(showError));
$('#btnBookNew').addEventListener('click', () => bookForm(null));
$('#btnBookCancel').addEventListener('click', closeBookForm);
$('#bookForm').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#bookName').value.trim().toLowerCase().replace(/\s+/g, '-');
    const p = { name, title: name === $('#bookForm').dataset.name ? $('#bookForm').dataset.title : '', description: $('#bookAbout').value, triggers: $('#bookTriggers').value.split(/[,、，]/).map(x => x.trim()).filter(Boolean), text: $('#bookText').value };
    try { await P.invoke('playbookSave', p, editing?.was ?? null); closeBookForm(); renderBooks(); } catch (err) { $('#bookErr').textContent = String(err.message || err); }
});
loadBooks();
refresh();

// ---- memory and house rules ----
// "/remember …" saves the line as it is typed, without asking the AI; "/forget" opens the view.
// "/compact" summarizes the older part of the session now; what is written behind it is kept above all.
async function compact(wish = '') {
    const job = P.invoke('compact', sid(), wish);
    refresh();
    try { await job; } catch (e) { await refresh(); showError(e); }
}
async function command(text) {
    const sum = /^\/compact(?:\s+([\s\S]+))?\s*$/i.exec(text); if (sum) { $('#input').value = ''; keepDraft(); hideSlash(); compact(sum[1] || ''); return true; }
    return memoryCommand(text);
}

// ---- messages that fell out of the context, and stand in no story ----
let storyNow = null, storyBusy = false;
async function checkStory() {
    if (storyBusy || document.hidden || !st?.available || st.busy) return false;
    storyBusy = true;
    // (not while a story waits for its click, nor where nothing can be changed)
    const waits = st.current?.askOnly || (st.current?.messages || []).some(m => (m.proposals || []).some(p => p.op === 'update_story' && isOpen(p)));
    try { storyNow = waits ? null : await P.invoke('storyCheck'); } catch { storyNow = null; } finally { storyBusy = false; }
    $('#storyLine').hidden = !storyNow;
    if (!storyNow) return true;
    $('#storyText').textContent = `The AI no longer gets messages ${storyNow.from} to ${storyNow.to} of this chat${storyNow.has ? ', and they aren\'t in its story so far' : ''}.`;
    $('#btnStoryAdd').textContent = storyNow.has ? 'Add them to the story…' : 'Write a story so far…';
    return true;
}
$('#btnStoryAdd').addEventListener('click', async () => {
    const was = storyNow, i = $('#input');
    // (another chat may be open by now)
    const fresh = await checkStory(), s = storyNow;
    if (!s || s.chatId !== was?.chatId || !fresh) return;
    $('#storyLine').hidden = true;
    // (what is typed already stays: then the request waits in the box)
    const q = `${s.has ? 'Continue' : 'Write'} the story so far with messages ${s.from} to ${s.to}.`, old = i.value.trim();
    i.value = old ? `${q}\n${i.value}` : q;
    if (old) { i.focus(); lookForBook(); } else sendOrStop();
});
$('#btnStoryNo').addEventListener('click', async () => { const s = storyNow; $('#storyLine').hidden = true; if (s) await P.invoke('storyQuiet', s.chatId, s.to).catch(() => {}); });
setInterval(checkStory, 20000);
document.addEventListener('visibilitychange', checkStory);

// ---- what a reply was made from (read from SillyTavern's own record, no AI) ----
let sentNow = null, sentJob = 0;
async function showSent(index = null, chatId = null) {
    const job = ++sentJob, body = $('#sentBody');
    $('#sentBox').hidden = false;
    if (!sentNow) body.replaceChildren(el('div', 'where', 'Reading…'));
    let v = null, bad = '';
    try { v = await P.invoke('sentView', index, chatId); } catch (e) { bad = String(e.message || e).replace(/^Error: /, ''); }
    if (job !== sentJob) return;
    sentNow = v;
    const at = v ? v.records.indexOf(v.index) : -1;
    $('#btnSentPrev').disabled = !(at > 0); $('#btnSentNext').disabled = !v || at >= v.records.length - 1;
    $('#sentAskRow').hidden = !v;
    if (!v) { body.replaceChildren(el('div', 'where', bad)); return; }
    const n = x => x.toLocaleString('en-US'), out = [], c = v.chat;
    out.push(el('div', 'sent-head', `Reply #${v.index} (${v.name})`));
    out.push(el('div', 'where', [v.model, v.by && `provider ${v.by}`, v.preset && `preset ${v.preset}`, `${n(v.total)} tokens${v.maxContext ? ` of ${n(v.maxContext)}` : ''}`].filter(Boolean).join(' · ')));
    if (v.swipes.count > 1 && v.swipes.shown !== v.swipes.count - 1) out.push(el('div', 'warnline', `SillyTavern keeps only the newest of its ${v.swipes.count} swipes: the one on screen may have been made from something else.`));
    if (v.fits === false) out.push(el('div', 'warnline', 'SillyTavern\'s record doesn\'t fit the messages before this reply (some were added, deleted or rewritten since), so this may be wrong.'));
    // The messages: what people look for first.
    if (!c.n) out.push(el('div', 'warnline', c.total ? 'No message of the chat was recognised in it.' : 'It is the first message.'));
    else if (!c.notCount) out.push(el('div', 'sent-line', `The whole chat was sent (${num(c.total, 'message')}).`));
    else out.push(el('div', 'warnline', `Not sent: ${c.notSent}. The AI didn't know these messages.${c.hidden ? ` (Hidden: ${c.hidden}.)` : ''}`), el('div', 'sent-line', `Sent: ${c.sent}.`));
    const more = [c.altered ? `Sent in another form (edited since, or changed by a script): ${c.altered}` : '', c.hiddenSince ? `Hidden now, but sent then: ${c.hiddenSince}` : '', v.pictures ? `${num(v.pictures, 'picture')} (not counted)` : ''].filter(Boolean).join(' · ');
    if (more) out.push(el('div', 'where', more));
    for (const p of v.parts) {
        const d = el('details', 'sent-part'), s = el('summary'), share = v.total ? Math.round(p.tokens / v.total * 100) : 0, bar = el('span', 'bar');
        d.dataset.part = p.key;
        s.append(el('span', 'label', `${p.label}${p.of.length ? ` (${p.of.join(', ')})` : ''}`), el('span', 'tokens', `${n(p.tokens)} · ${share || !p.tokens ? share : '<1'} %`));
        bar.style.setProperty('--w', `${Math.min(100, share)}%`);
        s.append(bar);
        d.append(s);
        d.addEventListener('toggle', () => { if (d.open && !d.querySelector('pre')) d.append(el('pre', null, p.text)); });
        out.push(d);
    }
    out.push(el('h3', null, 'Lorebook entries'));
    if (!v.entries.length) out.push(el('div', 'where', 'No entry of the lorebooks active now was recognised in it.'));
    const row = (e, cls, mark) => { const d = el('div', `sent-entry ${cls}`); d.append(el('span', 'label', `${e.comment || `Entry ${e.uid}`}${mark ? ` (${mark})` : ''}`), el('span', 'where', cls === 'gone' ? e.book : `${e.book} · ${e.why}`)); return d; };
    for (const e of v.entries) out.push(row(e, e.fresh ? 'fresh' : '', e.fresh ? 'new' : ''));
    if (v.gone.length) { out.push(el('h3', null, `In the reply before (#${v.before}), not in this one`)); for (const e of v.gone) out.push(row(e, 'gone', '')); }
    body.replaceChildren(...out);
    body.scrollTop = 0;
}
$('#btnSent').addEventListener('click', () => { sentNow = null; showSent(); $('#btnSentClose').focus(); });
const closeSent = () => { sentJob++; $('#sentBox').hidden = true; $('#btnMore').focus(); };
$('#btnSentClose').addEventListener('click', closeSent);
$('#sentBox').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeSent(); } });
$('#btnSentPrev').addEventListener('click', () => { if (sentNow) showSent(sentNow.records[sentNow.records.indexOf(sentNow.index) - 1], sentNow.chatId); });
$('#btnSentNext').addEventListener('click', () => { if (sentNow) showSent(sentNow.records[sentNow.records.indexOf(sentNow.index) + 1], sentNow.chatId); });
$('#btnSentAsk').addEventListener('click', () => { const i = $('#input'); $('#sentBox').hidden = true; const q = `Why is reply ${sentNow.index} like that? `; i.value = i.value.trim() ? `${q}\n${i.value}` : q; i.focus(); lookForBook(); });

// ---- all sessions ----
let findJob = 0;
async function findSessions() {
    const job = ++findJob, list = await P.invoke('sessionSearch', $('#sessionSearch').value).catch(() => []);
    if (job !== findJob) return;
    $('#sessionsList').replaceChildren(...list.map(x => {
        const b = el('button', x.id === st?.current?.id ? 'on' : '', x.name);
        b.dataset.id = x.id;
        const when = new Date(x.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        b.append(el('span', 'about', [x.about, `${x.count} message${x.count === 1 ? '' : 's'}`, when].filter(Boolean).join(' · ')));
        if (x.hit) b.append(el('span', 'hit', x.hit));
        b.addEventListener('click', () => { $('#sessionsBox').hidden = true; act(() => P.invoke('sessionOpen', x.id, tab)).then(loadTray); });
        return b;
    }), ...(list.length ? [] : [el('div', 'where', 'No session has that.')]));
}
$('#btnFind').addEventListener('click', () => { $('#sessionsBox').hidden = false; $('#sessionSearch').value = ''; $('#sessionSearch').focus(); findSessions(); });
$('#btnSessionsClose').addEventListener('click', () => { $('#sessionsBox').hidden = true; });
let findTimer = null;
$('#sessionSearch').addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(findSessions, 200); });

async function memoryCommand(text) {
    const m = /^\/(remember|forget)(?:\s+([\s\S]*))?$/i.exec(text);
    if (!m) return false;
    const input = $('#input');
    if (m[1].toLowerCase() === 'forget') { input.value = ''; keepDraft(); hideSlash(); openMemory(); return true; }
    if (!m[2]?.trim()) { showError('Write what to remember after it: /remember I like short greetings'); return true; }
    let r;
    try { r = await P.invoke('memoryAdd', { about: 'user', text: m[2] }); } catch (e) { r = { ok: false, error: String(e.message || e) }; }
    if (!r.ok) { showError(`Not remembered: ${r.error}.`); return true; }
    input.value = '';
    hideSlash();
    showNote(r.same ? `It remembers that already: ${r.item.text}` : `Remembered${st?.current?.private ? ' (you asked for it, also in this private session)' : ''}: ${r.item.text}`);
    loadTray();
    return true;
}
const drafts = new Map(); // lines being written in the view (kept when it is drawn again)
const memoryNote = (text, bad = false) => { const n = $('#memoryNote'); n.textContent = text; n.classList.toggle('err', bad); };
// (house rules being written stay when another page was opened in between)
async function openMemory() { const writing = !$('#btnRulesSave').disabled && !!$('#rulesText').dataset.max; drafts.clear(); $('#memoryBox').hidden = false; $('#tidyBox').hidden = true; memoryNote(''); await renderMemory({ rules: !writing }); }
// rules: also put the saved house rules in the box (not while the user is writing there).
async function renderMemory({ rules = false } = {}) {
    let v;
    try { v = await P.invoke('memory'); } catch (e) { memoryNote(String(e.message || e), true); return; }
    if (rules) { $('#rulesText').value = v.rules; $('#rulesNote').textContent = ''; $('#btnRulesSave').disabled = true; }
    $('#rulesText').maxLength = v.rulesMax;
    Object.assign($('#rulesText').dataset, { max: v.rulesMax, saved: v.rules });
    rulesSize();
    $('#memoryOn').checked = v.on;
    $('#memoryPrivate').checked = v.private;
    $('#memoryPrivate').disabled = !v.on;
    const own = !v.sizes[v.size];
    $('#memorySize').value = own ? 'own' : v.size;
    for (const o of $('#memorySize').options) if (v.sizes[o.value]) o.title = `Up to ${fmt(v.sizes[o.value])} characters`;
    $('#memoryOwn').hidden = !own;
    if (document.activeElement !== $('#memoryChars')) $('#memoryChars').value = own ? v.size : v.sizes[v.size];
    $('#memorySave').value = v.save;
    const always = v.rules.length + v.ruleList.filter(r => r.on && !r.where.length).reduce((n, r) => n + r.text.length + r.title.length, 0), notes = v.on ? v.user.used + v.setup.used : 0;
    const big = v.maxContext && (always + notes) / 4 > v.maxContext * 0.15;
    $('#memoryCost').textContent = `With every message go ${tokensOf(always + notes)}: rules ${fmt(Math.ceil(always / 4))}, notes ${fmt(Math.ceil(notes / 4))}. Details, and older notes there is no room for, go only when they are looked up.${big ? ' That is a big part of what your model can read at once.' : ''}`;
    $('#memoryCost').classList.toggle('warn', !!big);
    rulesView(v);
    const o = v.others || { skills: 0, plugins: 0 };
    $('#keepsCost').textContent = `With every message go ${tokensOf(always + notes + o.skills + o.plugins)} of yours: rules ${fmt(Math.ceil(always / 4))}, notes ${fmt(Math.ceil(notes / 4))}, lines about your skills ${fmt(Math.ceil(o.skills / 4))}, plugins ${fmt(Math.ceil(o.plugins / 4))}.`;
    // The open character's notes come first, also when there are none yet.
    const cards = [...(v.open && !v.cards.some(c => c.avatar === v.open.avatar) ? [{ ...v.open, lines: [], used: 0, max: 600 }] : []), ...(v.preset && !v.cards.some(c => c.avatar === `preset:${v.preset}`) ? [{ avatar: `preset:${v.preset}`, name: v.preset, lines: [], used: 0, max: 600 }] : []), ...v.cards].sort((a, b) => (b.avatar === v.open?.avatar) - (a.avatar === v.open?.avatar) || (b.avatar === `preset:${v.preset}`) - (a.avatar === `preset:${v.preset}`));
    const typing = document.activeElement?.dataset?.draft, at = document.activeElement?.selectionStart ?? 0;
    $('#memoryShelves').classList.toggle('off', !v.on);
    $('#memoryShelves').replaceChildren(
        shelf('About you', { about: 'user' }, v.user, 'I like short greetings', v),
        shelf('About this SillyTavern', { about: 'setup' }, v.setup, 'House is the preset for the big model', v),
        ...cards.map(c => shelf(c.avatar.startsWith('preset:') ? `About the preset ${c.name}` : `About ${c.name || c.avatar}`, { about: 'card', avatar: c.avatar, name: c.name }, c, c.avatar.startsWith('preset:') ? 'Keep its replies short' : 'Never change the greeting', v, c.avatar.startsWith('preset:') ? 'Goes along only while this preset is selected' : `Goes along only while this card is in play (${c.avatar})`)));
    // (the cursor stays in the line being written)
    const back = typing && [...document.querySelectorAll('#memoryShelves input, #memoryShelves textarea')].find(x => x.dataset.draft === typing);
    if (back) { back.focus(); back.setSelectionRange(at, at); }
    $('#btnTidy').disabled = !v.on || v.user.lines.length + v.setup.lines.length < 2;
}
const v8today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// More rules: each with a title, a switch and what it is for.
const RULE_KINDS = { preset: 'presets', card: 'cards', lorebook: 'lorebooks', chat: 'the chat', persona: 'personas', setting: 'settings', build: 'building extensions and themes' };
let ruleEdit = null; // { id, title, text, where } while one is written
function rulesView(v) {
    const list = $('#ruleList'), act = async (name, ...a) => { try { await P.invoke(name, ...a); $('#rulesNote').textContent = ''; } catch (e) { $('#rulesNote').textContent = String(e.message || e); return false; } await renderMemory(); loadTray(); return true; };
    if (ruleEdit && list.contains(document.activeElement)) return; // (being written)
    const form = r => {
        const d = el('div', 'rule'), t = el('input'), x = el('textarea'), f = el('div', 'for', 'Only for:'), ok = el('button', 'primary', 'Save'), no = el('button', null, 'Cancel'), size = el('span', 'badge');
        t.type = 'text'; t.value = r.title || ''; t.placeholder = 'Title, like "Presets: my style"'; t.maxLength = 80;
        x.rows = 6; x.value = r.text || ''; x.placeholder = 'The rule, as long as you like';
        const count = () => { size.textContent = tokensOf(x.value.trim().length); };
        t.addEventListener('input', () => { ruleEdit.title = t.value; }); x.addEventListener('input', () => { ruleEdit.text = x.value; count(); }); count();
        for (const [k, name] of Object.entries(RULE_KINDS)) { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = (r.where || []).includes(k); c.dataset.kind = k; c.addEventListener('change', () => { ruleEdit.where = [...f.querySelectorAll('input:checked')].map(y => y.dataset.kind); }); l.append(c, name); f.append(l); }
        f.append(el('span', null, '(none ticked: always)'));
        ok.addEventListener('click', async () => { const r1 = { ...ruleEdit }; if (!r1.text?.trim()) { $('#rulesNote').textContent = 'Write the rule first.'; return; } const was = ruleEdit; ruleEdit = null; ok.blur(); if (!await act('ruleSave', r1)) { ruleEdit = was; renderMemory(); } });
        no.addEventListener('click', () => { ruleEdit = null; renderMemory(); });
        d.append(t, x, f, ok, no, size);
        return d;
    };
    list.replaceChildren(...v.ruleList.map(r => {
        if (ruleEdit?.id === r.id) return form(ruleEdit);
        const d = el('div', `rule${r.on ? '' : ' off'}`), on = el('input'), edit = el('button', null, 'Edit'), del = el('button', null, 'Delete');
        d.dataset.id = r.id; on.type = 'checkbox'; on.checked = r.on; on.title = 'On or off'; on.setAttribute('aria-label', `${r.title}: on or off`);
        on.addEventListener('change', () => act('ruleSave', { ...r, on: on.checked }));
        edit.addEventListener('click', () => { ruleEdit = { ...r }; renderMemory(); });
        del.addEventListener('click', () => { if (del.textContent === 'Delete') { del.textContent = 'Delete it?'; setTimeout(() => { del.textContent = 'Delete'; }, 4000); return; } act('ruleRemove', r.id); });
        const line = el('span', 'line', r.title); line.title = r.text.slice(0, 600);
        d.append(on, line, el('span', 'badge', `${r.where.length ? `for ${r.where.map(k => RULE_KINDS[k]).join(', ')}` : 'always'}, ${tokensOf(r.text.length)}`), edit, del);
        return d;
    }), ...(ruleEdit && !ruleEdit.id ? [form(ruleEdit)] : []));
}
function shelf(title, where, s, hint, { lineMax: max, moreMax }, about = '') {
    const d = el('div', 'shelf');
    Object.assign(d.dataset, { about: where.about, avatar: where.avatar || '' });
    const h = el('h4', null, `${title} `);
    h.append(el('span', 'size', `${fmt(s.used)} of ${fmt(s.max)} characters${s.sent && s.sent.length < s.lines.length ? `, ${s.sent.length} of ${s.lines.length} lines sent` : ''}`));
    if (about) h.title = about;
    d.append(h);
    const addKey = `add:${where.about}:${where.avatar || ''}`;
    const call = async (draft, name, ...args) => {
        let r;
        try { r = await P.invoke(name, ...args); } catch (e) { r = { ok: false, error: String(e.message || e) }; }
        memoryNote(r.ok ? (r.same ? 'That is there already.' : '') : `Not saved: ${r.error}.`, !r.ok);
        if (r.ok) { drafts.delete(draft); renderMemory(); loadTray(); }
        return r.ok;
    };
    for (const x of s.lines) {
        const row = el('div', 'memline');
        row.dataset.id = x.id;
        const line = el('span', 'line', x.text);
        const edit = el('button', null, 'Edit'), del = el('button', null, 'Delete');
        del.addEventListener('click', () => {
            if (del.textContent === 'Delete') { del.textContent = 'Delete it?'; setTimeout(() => { del.textContent = 'Delete'; }, 4000); return; }
            call(x.id, 'memoryForget', x.id);
        });
        const open = focus => {
            const i = el('input'), ok = el('button', null, 'Save'), t = el('textarea'), tKey = `${x.id}:more`, until = el('label', 'badge', 'Until '), day = el('input');
            day.type = 'date'; day.value = x.until || ''; day.title = 'The last day it counts. Empty: for good'; until.append(day);
            t.value = drafts.get(tKey) ?? x.more ?? '';
            t.rows = x.more ? 8 : 2;
            t.maxLength = moreMax;
            t.placeholder = 'Details: anything long, like a list of links. Only read when needed.';
            t.dataset.draft = tKey;
            t.addEventListener('input', () => drafts.set(tKey, t.value));
            t.addEventListener('keydown', e => { if (e.key === 'Escape') { drafts.delete(x.id); drafts.delete(tKey); renderMemory(); } });
            i.value = drafts.get(x.id) ?? x.text;
            i.maxLength = max;
            drafts.set(x.id, i.value);
            i.addEventListener('input', () => drafts.set(x.id, i.value));
            const save = async () => { if (await call(x.id, 'memoryEdit', x.id, i.value, t.value)) { drafts.delete(tKey); if (day.value !== (x.until || '')) await call(x.id, 'memoryMark', x.id, { until: day.value }); } };
            ok.addEventListener('click', save);
            i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(); } if (e.key === 'Escape') { drafts.delete(x.id); drafts.delete(tKey); renderMemory(); } });
            row.replaceChildren(i, ok, t, until);
            i.dataset.draft = x.id;
            if (focus) i.focus();
        };
        edit.addEventListener('click', () => open(true));
        const pin = el('button', null, x.pin ? 'Unpin' : 'Pin');
        pin.title = 'A pinned note is always sent, also when there is no room for all';
        pin.addEventListener('click', () => call(x.id, 'memoryMark', x.id, { pin: !x.pin }));
        const out = s.sent && !s.sent.includes(x.id);
        row.classList.toggle('unsent', !!out);
        row.append(line);
        if (x.pin || x.until || out) row.append(el('span', 'badge', [x.pin ? 'pinned' : '', x.until ? `until ${x.until}` : '', out ? (x.until && x.until < v8today() ? 'over' : 'looked up only') : ''].filter(Boolean).join(', ')));
        row.append(pin, edit, del);
        if (x.more) row.append(detailsBox(x.more, false));
        if (drafts.has(x.id)) open(false);
        d.append(row);
    }
    const add = el('form', 'row'), i = el('input'), b = el('button', null, 'Add');
    i.placeholder = hint; // (longer than a line: the app puts all of it into the details)
    i.value = drafts.get(addKey) ?? '';
    i.dataset.draft = addKey;
    i.addEventListener('input', () => drafts.set(addKey, i.value));
    add.append(i, b);
    add.addEventListener('submit', e => { e.preventDefault(); if (i.value.trim()) call(addKey, 'memoryAdd', { ...where, text: i.value }); });
    d.append(add);
    return d;
}
// (about: the exact number stands under "What it sees")
const tokensOf = chars => `about ${fmt(Math.ceil(chars / 4))} tokens`;
const rulesSize = () => { const r = $('#rulesText'); $('#rulesSize').textContent = r.value.trim() ? tokensOf(r.value.trim().length) : ''; $('#btnRulesSave').disabled = r.value.trim() === r.dataset.saved; };
$('#btnMemory').addEventListener('click', openMemory);
$('#rulesText').addEventListener('input', () => { $('#rulesNote').textContent = ''; delete $('#rulesNote').dataset.asked; rulesSize(); });
$('#btnRulesSave').addEventListener('click', async () => {
    delete $('#rulesNote').dataset.asked;
    try { await P.invoke('rulesSave', $('#rulesText').value); await renderMemory({ rules: true }); $('#rulesNote').textContent = 'Saved. Followed from your next message on.'; loadTray(); } catch (e) { $('#rulesNote').textContent = String(e.message || e); }
});
$('#btnMemoryClose').addEventListener('click', () => {
    // House rules written but not saved: said once, closed at the second click.
    if (!$('#btnRulesSave').disabled && $('#rulesNote').dataset.asked !== 'yes') { $('#rulesNote').textContent = 'Not saved yet. Close again to drop the change.'; $('#rulesNote').dataset.asked = 'yes'; return; }
    delete $('#rulesNote').dataset.asked;
    $('#rulesText').value = $('#rulesText').dataset.saved ?? ''; $('#rulesNote').textContent = ''; rulesSize();
    $('#memoryBox').hidden = true;
});
$('#btnKeepsSkills').addEventListener('click', () => { $('#btnMemoryClose').click(); if ($('#memoryBox').hidden) $('#btnBooks').click(); });
$('#btnKeepsSave').addEventListener('click', async () => { try { const f = await P.invoke('keepsSave'); $('#keepsNote').textContent = f ? `Saved: ${f}` : ''; } catch (e) { $('#keepsNote').textContent = String(e.message || e); } });
$('#btnKeepsLoad').addEventListener('click', () => $('#keepsFile').click());
$('#keepsFile').addEventListener('change', async e => {
    const f = e.target.files[0], note = $('#keepsNote'); e.target.value = ''; if (!f) return;
    try {
        const text = await f.text(), x = await P.invoke('keepsLook', text), b = el('button', 'danger', 'Replace'), no = el('button', null, 'Cancel');
        note.replaceChildren(`From ${x.at.slice(0, 10) || 'an unknown day'}: ${num(x.notes, 'note')}, ${num(x.rules, 'rule')}, ${num(x.skills, 'skill')}, ${num(x.plugins, 'plugin')}. Your notes and rules now are replaced by these (a copy of them is kept), skills and plugins with the same name too. Plugins come back switched off. `, b, ' ', no);
        no.addEventListener('click', () => note.replaceChildren());
        b.addEventListener('click', async () => { try { const r = await P.invoke('keepsLoad', text); await renderMemory({ rules: true }); loadBooks(); loadTray(); note.textContent = r.failed.length ? `Brought back, but for: ${r.failed.join('; ')}` : 'Brought back.'; } catch (err) { note.textContent = String(err.message || err); } });
    } catch (err) { note.textContent = String(err.message || err); }
});
$('#btnRuleAdd').addEventListener('click', () => { ruleEdit = { title: '', text: '', where: [], on: true }; renderMemory().then(() => $('#ruleList .rule:last-child input[type="text"]')?.focus()); });
const memoryOption = async (key, value) => { try { await P.invoke('setOption', key, value); } catch (err) { memoryNote(String(err.message || err), true); } await renderMemory(); loadTray(); };
$('#memorySize').addEventListener('change', e => { if (e.target.value === 'own') { $('#memoryOwn').hidden = false; $('#memoryChars').focus(); $('#memoryChars').select(); } else memoryOption('memorySize', e.target.value); });
$('#memoryChars').addEventListener('change', e => { const n = Math.min(100000, Math.max(300, Number(e.target.value) || 3500)); memoryOption('memorySize', n); });
$('#memorySave').addEventListener('change', e => memoryOption('memorySave', e.target.value));
$('#memoryOn').addEventListener('change', async e => { try { await P.invoke('setOption', 'memory', e.target.checked); } catch (err) { memoryNote(String(err.message || err), true); } renderMemory(); loadTray(); });
const setPrivate = async on => { try { await P.invoke('setPrivate', on); } catch (e) { showError(e); } await refresh(); };
$('#memoryPrivate').addEventListener('change', async e => { await setPrivate(e.target.checked); renderMemory(); });
$('#trayPrivate .rm').addEventListener('click', () => setPrivate(false));
$('#btnTidy').addEventListener('click', async () => {
    const b = $('#btnTidy'), box = $('#tidyBox');
    b.disabled = true;
    box.hidden = true;
    memoryNote('Asking the AI…');
    let plan = null;
    try { plan = await P.invoke('memoryTidy'); memoryNote(plan.changes.length ? '' : 'Nothing to tidy.'); } catch (e) { memoryNote(String(e.message || e), true); }
    b.disabled = false;
    if (!plan?.changes.length) return;
    const go = el('button', 'primary', 'Make these changes'), no = el('button', null, 'Leave it as it is'), row = el('div', 'row');
    row.append(go, no);
    box.replaceChildren(el('div', 'q', 'Tidy it like this?'), ...plan.changes.map(c => { const x = el('div', 'tidy'); x.append(el('div', 'del', c.was)); if (!c.forget) x.append(el('div', 'add', c.text)); return x; }), row);
    box.hidden = false;
    no.addEventListener('click', () => { box.hidden = true; });
    go.addEventListener('click', async () => {
        go.disabled = true;
        try {
            const r = await P.invoke('memoryTidyApply', plan.changes);
            memoryNote(r.ok ? 'Done. ' : `Nothing was changed: ${r.error}.`, !r.ok);
            if (r.ok) {
                const u = el('button', null, 'Undo');
                u.addEventListener('click', async () => { const b = await P.invoke('memoryTidyUndo').catch(e => ({ ok: false, error: String(e.message || e) })); memoryNote(b.ok ? 'As it was before.' : `Not undone: ${b.error}.`, !b.ok); renderMemory(); loadTray(); });
                $('#memoryNote').append(u);
            }
        } catch (e) { memoryNote(String(e.message || e), true); }
        box.hidden = true;
        renderMemory();
        loadTray();
    });
});

// ---- the context tray: what the co-pilot sees ----
const fmt = n => Number(n || 0).toLocaleString('en-US');
// One look at a time; asks that come in meanwhile become one more look after it.
let trayNow = null; // what it showed last
let trayBusy = false, trayAgain = false;
async function loadTray() {
    const tray = $('#tray');
    tray.hidden = !st?.available;
    if (tray.hidden) return;
    if (trayBusy) { trayAgain = true; return; }
    trayBusy = true;
    try {
        do {
            trayAgain = false;
            try {
                const v = await P.invoke('context');
                for (const id of [...partsOpen.keys()]) if (!v.items.some(i => i.id === id)) partsOpen.delete(id);
                await Promise.all([...partsOpen.keys()].map(async id => { try { partsOpen.set(id, await P.invoke('contextParts', id)); } catch (e) { partsOpen.set(id, { error: String(e.message || e) }); } }));
                renderTray(v);
            } catch (e) { $('#trayTotal').textContent = String(e.message || e); }
        } while (trayAgain);
    } finally { trayBusy = false; }
}
// What is sent of an item: open under its line. id → its parts as the add-on gave them (null: on their way)
const partsOpen = new Map(), partsFind = new Map(), HAS_PARTS = ['messages', 'card', 'preset', 'lorebook'];
const RULE = { on: ['Only what is on', 'Only what is switched on in SillyTavern. What is off is named to the co-pilot, not sent'], all: ['All', 'Everything, also what is off'], none: ['None', 'Nothing of it, to tick only a few'] };
// A choice of how many: buttons, and a number beside "Last" while that counts
function howMany(name, id, key, now, choices, run, title = '') {
    const row = el('div', 'row many'), rule = el('span', 'rule'), is = now === 'all' ? 'all' : now ? 'last' : 'none'; if (title) row.title = title;
    rule.setAttribute('role', 'group'); rule.setAttribute('aria-label', name); row.append(el('span', 'what', name), rule);
    for (const [k, text, n] of choices) {
        const b = el('button', is === k ? 'on' : null, text); b.dataset.at = `${id}/${key}:${k}`; b.setAttribute('aria-pressed', String(is === k)); b.addEventListener('click', () => run(k === 'last' ? n : k === 'none' ? null : 'all')); rule.append(b);
        if (k !== 'last' || is !== 'last') continue;
        const i = el('input'); i.type = 'number'; i.min = '1'; i.value = String(n); i.dataset.at = `${id}/${key}`; i.setAttribute('aria-label', `${name}: how many`); i.addEventListener('change', () => run(i.value)); row.append(i);
    }
    return row;
}
function partsBox(it, look) {
    const v = partsOpen.get(it.id), box = el('div', 'parts'); box.dataset.of = it.id;
    if (!v) { box.append(el('div', 'where', 'Reading…')); return box; }
    if (v.error) { box.append(el('div', 'err', v.error)); return box; }
    const pick = change => P.invoke('contextPick', it.id, change).then(loadTray, showError);
    const tick = (key, text, on, run, title) => { const l = el('label', 'part'), c = el('input'); c.type = 'checkbox'; c.checked = on; c.dataset.at = `${it.id}/${key}`; c.addEventListener('change', () => run(c.checked)); l.append(c, el('span', 'name', text)); if (title) l.title = title; return l; };
    if (v.kind === 'messages') {
        if (v.last != null) {
            box.append(howMany('Messages', it.id, 'last', v.last, [['last', 'Last', v.last === 'all' ? 20 : v.last], ['all', v.count ? `All ${fmt(v.count)}` : 'All']], n => pick({ last: n })));
        }
        if (v.thinks || v.think) box.append(howMany('AI thinking', it.id, 'think', v.think, [['none', 'None'], ['last', 'Last', v.think && v.think !== 'all' ? v.think : 3], ['all', `All ${fmt(v.thinks)}`]], n => pick({ think: n }), 'What the AI thought before it wrote its messages. Often longer than the messages themselves'));
        if (v.hidden || v.noHidden) box.append(tick('hidden', `Messages hidden from the AI too (${fmt(v.hidden)})`, !v.noHidden, on => pick({ hidden: on }), 'Messages with the ghost icon in SillyTavern'));
        if (!box.childElementCount) box.append(el('div', 'where', 'Nothing to choose here.'));
        return box;
    }
    const head = el('div', 'row'), rule = el('span', 'rule'); rule.setAttribute('role', 'group'); rule.setAttribute('aria-label', 'What is sent');
    for (const m of v.modes) { const b = el('button', v.mode === m && !v.own ? 'on' : null, RULE[m][0]); b.title = RULE[m][1]; b.dataset.at = `${it.id}/mode:${m}`; b.setAttribute('aria-pressed', String(v.mode === m && !v.own)); b.addEventListener('click', () => pick({ mode: m })); rule.append(b); }
    head.append(rule); box.append(head);
    const list = el('div', 'part-list'), draw = () => {
        const q = (partsFind.get(it.id) || '').trim().toLowerCase();
        list.replaceChildren(...v.parts.filter(p => !q || p.label.toLowerCase().includes(q)).map(p => {
            const l = tick(p.key, p.label, p.on, on => pick({ key: p.key, on, off: p.off }), p.label);
            if (p.off) l.append(el('span', 'is-off', 'off'));
            l.classList.toggle('left', !p.on); l.append(el('span', 'tokens', fmt(p.tokens))); return l;
        }));
        if (!list.childElementCount) list.append(el('div', 'where', q ? 'Nothing found.' : 'It has no text yet.'));
    };
    if (v.parts.length > 12) { const f = el('input', 'find'); f.type = 'search'; f.placeholder = 'Find'; f.setAttribute('aria-label', 'Find a part'); f.value = partsFind.get(it.id) || ''; f.dataset.at = `${it.id}/find`; f.addEventListener('input', () => { partsFind.set(it.id, f.value); draw(); }); head.append(f); }
    draw(); box.append(list);
    if (v.parts.some(p => !p.on)) box.append(tick('look', 'It may look up what I left out', look !== false, on => P.invoke('contextLook', on).then(loadTray, showError), 'On: when it needs a part, it reads it, which takes one more request. Off: it has to ask you'));
    return box;
}
// Drawn anew, with the cursor and the lists where they were. Not when it would look the same: a click between pressing and
// letting go would meet a line that is gone. (What somebody touched is always drawn again: it may not have been taken.)
let trayKey = '';
for (const t of ['click', 'change']) $('#trayList').addEventListener(t, () => { trayKey = ''; }, true);
function renderTray(v) {
    const key = JSON.stringify([v, [...partsOpen]]);
    if (key === trayKey) return;
    trayKey = key;
    const at = document.activeElement?.dataset?.at, sel = at && document.activeElement.type === 'search' ? document.activeElement.selectionStart : null, tops = new Map([...document.querySelectorAll('#trayList .parts')].map(b => [b.dataset.of, b.querySelector('.part-list')?.scrollTop || 0])), top = $('#tray').scrollTop;
    drawTray(v);
    for (const b of document.querySelectorAll('#trayList .parts')) { const l = b.querySelector('.part-list'); if (l) l.scrollTop = tops.get(b.dataset.of) || 0; }
    $('#tray').scrollTop = top;
    const back = at && [...document.querySelectorAll('#trayList [data-at]')].find(n => n.dataset.at === at);
    if (back) { back.focus({ preventScroll: true }); if (sel !== null) back.setSelectionRange(sel, sel); }
}
// How full the context may get before the older messages become a summary.
function drawCompact(v) {
    const s = $('#compactAt'), key = `${v.maxContext}|${v.compactAt}`; $('#compactRow').hidden = !v.maxContext || !v.compactAt;
    if (s.dataset.key === key) return;
    s.dataset.key = key; s.replaceChildren(...[30, 40, 50, 60, 70, 80, 90].map(n => { const o = el('option', null, `${n}% of the context (${kilo(Math.round(v.maxContext * n / 100))} tokens)`); o.value = String(n); return o; })); s.value = String(v.compactAt);
}
$('#compactAt').addEventListener('change', e => setOption('compactAt', Number(e.target.value)).then(loadTray, showError));
function drawTray(v) {
    const total = $('#trayTotal');
    trayNow = v; drawUnder(); drawCompact(v);
    total.dataset.total = String(v.total);
    total.classList.toggle('over', !!v.over);
    total.textContent = `${fmt(v.total)} tokens${v.maxContext ? ` of ${fmt(v.maxContext)}` : ''}${v.over ? ': too much for this connection, untick something' : v.noMemory ? ': what it remembers will be left out to fit' : v.shortened ? ': the oldest messages will be left out to fit' : v.soon ? ': the older messages are summarized with your next one' : ''}`;
    $('#trayList').replaceChildren(...v.items.flatMap(it => {
        const row = el('div', `ctx${it.on ? '' : ' off'}`);
        row.dataset.id = it.id;
        const box = el('input');
        box.type = 'checkbox';
        box.checked = !!it.on;
        box.dataset.at = `${it.id}/on`;
        const has = HAS_PARTS.includes(it.kind), isOpen = partsOpen.has(it.id), more = el('button', 'more', has ? (isOpen ? '▾' : '▸') : '');
        more.disabled = !has;
        if (has) {
            more.title = 'Choose what is sent of it'; more.setAttribute('aria-label', `${more.title}: ${it.label}`); more.setAttribute('aria-expanded', String(isOpen)); more.dataset.at = `${it.id}/more`;
            more.addEventListener('click', () => { if (partsOpen.has(it.id)) partsOpen.delete(it.id); else partsOpen.set(it.id, null); renderTray(v); if (partsOpen.has(it.id)) loadTray(); });
        }
        box.addEventListener('change', () => P.invoke('contextToggle', it.id, box.checked).then(loadTray, showError));
        const tokens = el('span', 'tokens', it.error ? '' : fmt(it.tokens));
        tokens.dataset.tokens = String(it.tokens || 0);
        const rm = el('button', 'rm', '×');
        rm.title = 'Remove';
        rm.addEventListener('click', () => P.invoke('contextRemove', it.id).then(loadTray, showError));
        row.append(more, box, el('span', 'label', it.label));
        if (it.of && it.of[0] < it.of[1]) { const n = el('span', 'of', `${it.of[0]} of ${it.of[1]}`); n.title = `${it.of[0]} of its ${it.of[1]} parts are sent`; row.append(n); }
        row.append(tokens);
        if (it.error) row.append(el('span', 'err', it.error));
        row.append(rm);
        return isOpen ? [row, partsBox(it, v.look)] : [row];
    }));
}

// Adding: a kind, then "last N" / a range for messages, or a pick from a list.
let addItems = [];
let addJob = 0; // a late answer for a kind no longer chosen is dropped
const ACTIVE = '__in-use__';
$('#btnAdd').addEventListener('click', () => {
    $('#addBox').hidden = false;
    $('#addKind').value = '';
    $('#addRange').hidden = $('#addPick').hidden = $('#addText').hidden = true;
    $('#btnAddOk').disabled = true;
});
$('#btnAddCancel').addEventListener('click', () => { $('#addBox').hidden = true; });
$('#addKind').addEventListener('change', async () => {
    const kind = $('#addKind').value;
    $('#addRange').hidden = kind !== 'messages';
    $('#addPick').hidden = !kind || kind === 'messages' || kind === 'text';
    $('#addText').hidden = kind !== 'text';
    $('#btnAddOk').disabled = true;
    addItems = [];
    $('#addList').replaceChildren();
    if (kind === 'text') { addJob++; sizeText(); return; }
    if (!kind) return;
    const job = ++addJob;
    try {
        const c = await P.invoke('contextChoices', kind);
        if (job !== addJob) return;
        if (kind === 'messages') {
            $('#addTotal').textContent = c.chatId ? `This chat has ${fmt(c.total)} messages (0 is the first).` : 'Open a chat first.';
            $('#addTo').value = String(Math.max(0, (c.total || 1) - 1));
            $('#btnAddOk').disabled = !c.chatId;
            return;
        }
        addItems = c.items;
        $('#addSearch').value = '';
        fillList();
    } catch (e) { showError(e); }
});
// A text: pasted, or a file of the user's (read here, and only its text goes on).
function sizeText() {
    const n = $('#addTextBody').value.trim().length;
    $('#addTextSize').textContent = n ? `${fmt(n)} characters, about ${fmt(Math.ceil(n / 4))} tokens.${n > 60000 ? ' Long texts aren\'t sent whole: the co-pilot looks up the parts it needs.' : ''}` : '';
    $('#btnAddOk').disabled = !n;
}
function decodeFile(buffer) {
    const b = new Uint8Array(buffer);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
async function takeFile(file) {
    if (!file) return;
    if (!/\.(txt|md|markdown|text)$/i.test(file.name) && !/^text\//.test(file.type)) { showError('Only text files work here (.txt, .md). From Word, a PDF or a web page: copy the text and paste it.'); return; }
    if (file.size > 4000000) { showError('That file is too big. Copy the part you need and paste it.'); return; }
    try { $('#addTextBody').value = decodeFile(await file.arrayBuffer()); $('#addTextName').value = file.name.slice(0, 80); sizeText(); } catch (e) { showError(e); }
}
$('#addTextBody').addEventListener('input', sizeText);
$('#btnAddFile').addEventListener('click', () => $('#addFile').click());
$('#addFile').addEventListener('change', e => { takeFile(e.target.files[0]); e.target.value = ''; });
$('#addText').addEventListener('dragover', e => e.preventDefault());
$('#addText').addEventListener('drop', e => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); });
function fillList() {
    const q = $('#addSearch').value.trim().toLowerCase();
    // Characters with the same name are told apart by their file name.
    const seen = {};
    for (const x of addItems) seen[x.label] = (seen[x.label] || 0) + 1;
    $('#addList').replaceChildren(...addItems.filter(x => !q || x.label.toLowerCase().includes(q)).slice(0, 500).map(x => {
        const o = el('option', null, seen[x.label] > 1 && x.value ? `${x.label} (${x.value})` : x.label);
        o.value = x.value ?? ACTIVE;
        return o;
    }));
    $('#btnAddOk').disabled = !$('#addList').value;
}
$('#addSearch').addEventListener('input', fillList);
$('#addList').addEventListener('change', () => { $('#btnAddOk').disabled = !$('#addList').value; });
$('#btnAddOk').addEventListener('click', async () => {
    const kind = $('#addKind').value;
    const v = $('#addList').value;
    const spec = kind === 'messages'
        ? ($('#addModeRange').checked ? { kind, from: $('#addFrom').value, to: $('#addTo').value } : { kind, last: $('#addLast').value })
        : kind === 'text' ? { kind, name: $('#addTextName').value, text: $('#addTextBody').value }
        : kind === 'card' ? { kind, avatar: v }
        : kind === 'persona' ? { kind, avatar: v === ACTIVE ? null : v }
        : { kind, name: v };
    try {
        await P.invoke('contextAdd', spec);
        $('#addBox').hidden = true;
        $('#addTextName').value = $('#addTextBody').value = '';
        loadTray();
    } catch (e) { showError(e); }
});

// The exact request the next message would send, as text.
$('#btnPreview').addEventListener('click', async () => {
    try {
        const msgs = await P.invoke('preview', $('#input').value, { playbook: !noBook });
        $('#previewText').textContent = msgs.map(m => `[${m.role}]\n${m.content}`).join('\n\n');
        $('#previewBox').hidden = false;
    } catch (e) { showError(e); }
});
$('#btnPreviewClose').addEventListener('click', () => { $('#seesBox').hidden = false; });

// ---- Changes in this session: newest first, Undo each or all, how long backups are kept ----
function changesOf() {
    const out = [];
    for (const m of st?.current?.messages || []) for (const p of m.proposals || []) if (p.change) out.push({ p, at: parseInt(String(p.change.journal).split('-')[0], 36) || m.at });
    return out.sort((a, b) => b.at - a.at);
}
const STATE_LIST = { applied: 'Applied', failed: 'Partly applied', undone: 'Undone', kept: 'Kept as it is now', expired: 'Backup gone' };
const changesNote = (text, bad = false) => { const n = $('#changesNote'); n.textContent = text; n.classList.toggle('err', bad); n.hidden = !text; };
function renderChanges() {
    const list = changesOf();
    $('#changesList').replaceChildren(...(list.length ? list.map(({ p, at }) => {
        const row = el('div', `change ${p.state}`);
        row.dataset.id = p.id;
        row.append(el('span', 'label', targetOf(p)), el('span', 'when', at ? new Date(at).toLocaleString() : ''));
        if (p.conflict) {
            const b = el('button', null, 'Needs your choice');
            b.addEventListener('click', () => { $('#changesBox').hidden = true; document.querySelector(`#log .proposal[data-id="${p.id}"]`)?.scrollIntoView({ block: 'center' }); });
            row.append(b);
        } else if (['applied', 'failed'].includes(p.state)) {
            const b = el('button', null, 'Undo');
            b.addEventListener('click', async () => {
                b.disabled = true; b.textContent = 'Undoing…';
                let r = null;
                try { r = await P.invoke('undo', p.id); } catch (e) { r = { ok: false, error: String(e.message || e) }; }
                await refresh(); renderChanges();
                if (r?.conflict) changesNote('It changed after the co-pilot\'s change: its card shows both versions.', true);
                else if (r && r.ok === false) changesNote(r.error, true);
            });
            row.append(b);
        } else row.append(el('span', 'state', STATE_LIST[p.state] || p.state));
        if (p.undoError && p.state !== 'undone') row.append(el('span', 'err', p.undoError));
        return row;
    }) : [el('div', 'empty', 'Nothing has been changed in this session.')]));
    const undoable = list.filter(({ p }) => p.change && ['applied', 'failed'].includes(p.state) && !p.conflict).length;
    $('#btnUndoAll').disabled = !undoable;
    $('#undoAllAsk').hidden = true;
    $('#undoAllRow').hidden = false;
    $('#undoAllQ').textContent = `Undo ${undoable} change${undoable === 1 ? '' : 's'}, newest first?`;
    changesNote('');
}
async function loadKeep() {
    try {
        const b = await P.invoke('backups');
        $('#keepDays').value = String(b.days);
        $('#keepCount').value = String(b.keep);
        $('#keepSize').textContent = `Backups of changes use ${(b.size / 1048576).toFixed(1)} MB.`;
    } catch (e) { $('#keepSize').textContent = String(e.message || e); }
}
$('#btnChanges').addEventListener('click', () => { renderChanges(); loadKeep(); $('#changesBox').hidden = false; });
$('#btnChangesClose').addEventListener('click', () => { $('#changesBox').hidden = true; });
$('#btnUndoAll').addEventListener('click', () => { $('#undoAllRow').hidden = true; $('#undoAllAsk').hidden = false; });
$('#btnUndoAllNo').addEventListener('click', () => renderChanges());
$('#btnUndoAllYes').addEventListener('click', async () => {
    $('#btnUndoAllYes').disabled = $('#btnUndoAllNo').disabled = true;
    try {
        const r = await P.invoke('undoAll');
        await refresh();
        renderChanges();
        const said = [`Undid ${r.undone} change${r.undone === 1 ? '' : 's'}.`];
        if (r.stopped) said.push('One changed after the co-pilot\'s change: its card shows both versions. Undo stopped there.');
        if (r.waiting) said.push(`${r.waiting} already wait for your choice on their cards.`);
        for (const f of r.failed || []) said.push(f.error);
        changesNote(said.join(' '), !!(r.stopped || (r.failed || []).length));
    } catch (e) { showError(e); }
    $('#btnUndoAllYes').disabled = $('#btnUndoAllNo').disabled = false;
});
$('#btnKeepSave').addEventListener('click', async () => {
    try {
        await P.invoke('retentionSet', Number($('#keepDays').value), Number($('#keepCount').value));
        await loadKeep();
    } catch (e) { $('#keepSize').textContent = String(e.message || e); }
});
