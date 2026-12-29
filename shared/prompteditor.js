// The rules of the prompt editor (page/prompteditor.js): what stands in its list and how it is called,
// moving, sections, what is sent. Without a page, so the unit tests can ask them.
// Put into SillyTavern's page by pagekit.js as window.__stDesktopPromptEditor.

// SillyTavern's own entries: its name for them -> what they are. A name somebody gave stays.
import { Tx } from './say.js';
const PLAIN = {
    main: ['Main Prompt', Tx('Main prompt')], nsfw: ['Auxiliary Prompt', Tx('Extra prompt')], jailbreak: ['Post-History Instructions', Tx('After the chat')],
    enhanceDefinitions: ['Enhance Definitions', Tx('More detail')], dialogueExamples: ['Chat Examples', Tx('Example chats')], chatHistory: ['Chat History', Tx('Chat')],
    worldInfoBefore: ['World Info (before)', Tx('Lorebooks, before')], worldInfoAfter: ['World Info (after)', Tx('Lorebooks, after')],
    charDescription: ['Char Description', Tx('Character')], charPersonality: ['Char Personality', Tx('Personality')], scenario: ['Scenario', Tx('Scenario')], personaDescription: ['Persona Description', Tx('You')],
};

export function plainName(prompt) {
    const name = String(prompt?.name ?? '').trim(), own = Object.hasOwn(PLAIN, prompt?.identifier) ? PLAIN[prompt.identifier] : null;
    return own && (!name || name === own[0]) ? own[1] : name || Tx('No name');
}

export function sizeText(n) {
    n = Number(n);
    if (!(n > 0)) return '0';
    if (n < 1000) return String(Math.round(n));
    const [v, unit] = n < 999500 ? [n / 1000, 'k'] : [n / 1e6, 'M'];
    return (v < 9.95 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v))) + unit;
}

const guess = text => Math.ceil(String(text ?? '').length / 4);

// can: { toggle, edit, remove }(prompt) as SillyTavern allows it; text(prompt): its text, where it isn't in .content
export function listRows({ prompts, order, counts, can = {}, text = p => p.content } = {}) {
    const byId = new Map((prompts || []).filter(p => p?.identifier).map(p => [p.identifier, p])), seen = new Set(), rows = [];
    const counted = Object.values(counts || {}).some(n => n > 0);
    for (const entry of order || []) {
        const p = byId.get(entry?.identifier);
        if (!p || seen.has(p.identifier)) continue;
        seen.add(p.identifier);
        const on = entry.enabled !== false, inChat = Number(p.injection_position) === 1, body = p.marker ? '' : String(text(p) ?? ''), exact = Number(counts?.[p.identifier]) || 0;
        // (What stands between the messages is counted as part of the chat: SillyTavern has no number for it.)
        const about = on && !exact && !!body && (inChat || !counted);
        rows.push({
            id: p.identifier, name: plainName(p), stName: String(p.name ?? ''), text: body, on, role: p.role || 'system', filled: !!p.marker,
            depth: inChat ? Number(p.injection_depth ?? 4) : null, tokens: !on ? 0 : about ? guess(body) : exact, about,
            canToggle: can.toggle?.(p) !== false, canEdit: can.edit?.(p) !== false, canRemove: can.remove ? can.remove(p) === true : p.system_prompt === false,
        });
    }
    const most = Math.max(1, ...rows.map(r => r.tokens));
    for (const r of rows) r.share = r.tokens / most;
    return rows;
}

// Where a prompt stands that goes between the messages of the chat
export const placeWords = row => (row.depth === null || row.depth === undefined ? Tx('in this order') : row.depth === 0 ? Tx('in the chat, after the last message') : row.depth === 1 ? Tx('in the chat, before the last message') : Tx('in the chat, before the last {depth} messages', { depth: row.depth }));

export function notInList(prompts, order) {
    const there = new Set((order || []).map(o => o?.identifier));
    return (prompts || []).filter(p => p?.identifier && !there.has(p.identifier));
}

export function matches(row, query) {
    const q = String(query ?? '').trim().toLowerCase();
    return !q || [row.name, row.stName, row.text].some(s => String(s).toLowerCase().includes(q));
}

// The list with its headings. A section's members that stand apart from the others show without one.
// auto: headings the preset has as empty prompts ("━━ Style ━━"): the heading takes that row's place.
export function groupRows(rows, sections, { auto = [], open = false } = {}) {
    const of = new Map(), done = new Set(), out = [];
    for (const s of [...(sections || []), ...auto]) for (const id of s.promptIds || []) if (!of.has(id)) of.set(id, s);
    for (let i = 0; i < rows.length; i++) {
        const s = of.get(rows[i].id);
        if (!s || done.has(s.id)) { out.push({ row: rows[i] }); continue; }
        done.add(s.id);
        const run = [rows[i]];
        while (i + 1 < rows.length && of.get(rows[i + 1].id) === s) run.push(rows[++i]);
        const head = run[0].id === s.dividerId ? run.shift() : null;
        out.push({ section: s, count: run.length, row: head });
        if (open || !s.collapsed) for (const row of run) out.push({ row, inside: s.id });
    }
    return out;
}

// The order with these entries before another one (null: at the end).
export function moveIds(order, ids, before) {
    const move = new Set(ids), rest = order.filter(o => !move.has(o.identifier)), block = order.filter(o => move.has(o.identifier));
    // (dropped on one of themselves: before the next that stays)
    let to = before;
    if (move.has(to)) { const i = order.findIndex(o => o.identifier === to); to = order.slice(i).find(o => !move.has(o.identifier))?.identifier ?? null; }
    const at = to == null ? rest.length : rest.findIndex(o => o.identifier === to);
    return at < 0 ? order.slice() : [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

// One place up or down among those in sight. null: it is at the end already.
export function stepOrder(order, ids, by, visible) {
    const move = new Set(ids), seen = visible.filter(id => order.some(o => o.identifier === id));
    const at = seen.map((id, i) => (move.has(id) ? i : -1)).filter(i => i >= 0);
    if (!at.length) return null;
    if (by < 0) { const to = seen.slice(0, at[0]).pop(); return to === undefined ? null : moveIds(order, ids, to); }
    const last = at[at.length - 1], next = seen[last + 1];
    if (next === undefined) return null;
    const i = order.findIndex(o => o.identifier === next);
    return moveIds(order, ids, order.slice(i + 1).find(o => !move.has(o.identifier))?.identifier ?? null);
}

export function sectionsAfterMove(sections, order, ids) {
    const all = order.map(o => o.identifier), moved = new Set(ids);
    const near = (id, step) => { let i = all.indexOf(id) + step; while (moved.has(all[i])) i += step; return all[i]; };
    const has = (s, id) => id !== undefined && s.promptIds.includes(id);
    const into = new Map();
    for (const id of ids) for (const s of sections) if (has(s, near(id, -1)) && has(s, near(id, 1))) { into.set(id, s.id); break; }
    return sections.map(s => {
        const whole = s.promptIds.every(id => moved.has(id));
        const mine = id => {
            if (into.has(id)) return into.get(id) === s.id;
            if (!s.promptIds.includes(id)) return false;
            return !moved.has(id) || whole || has(s, near(id, -1)) || has(s, near(id, 1));
        };
        return { ...s, promptIds: [...all.filter(mine), ...s.promptIds.filter(id => !all.includes(id))] };
    });
}

const words = c => (Array.isArray(c) ? c.map(x => (x?.type === 'text' ? x.text : `[${String(x?.type || 'file').replace(/_url$/, '')}]`)).join('\n') : String(c ?? ''));

// SillyTavern's own messages, as it put them together last (promptManager.messages).
export function readSent(messages) {
    const list = m => (typeof m?.getCollection === 'function' ? m.getCollection() || [] : null);
    const parts = m => { const inside = list(m); return inside ? inside.flatMap(parts) : m && (m.content || m.tool_calls) ? [{ role: m.role || 'system', name: m.name || '', text: words(m.content), tokens: Number(m.getTokens?.()) || 0 }] : []; };
    return (list(messages) || []).filter(Boolean).map(m => {
        const p = parts(m), roles = new Set(p.map(x => x.role));
        return { id: String(m.identifier ?? ''), role: roles.size === 1 ? p[0].role : '', tokens: Number(m.getTokens?.()) || 0, parts: p };
    }).filter(b => b.parts.length);
}

// The entries that changed their place: those outside the longest run that kept its order.
export function movedIds(before, now) {
    const at = new Map((before || []).map((o, i) => [o.identifier, i])), seq = (now || []).filter(o => at.has(o.identifier)).map(o => o.identifier);
    const best = seq.map(() => 1), from = seq.map(() => -1);
    let end = -1;
    for (let i = 0; i < seq.length; i++) {
        for (let j = 0; j < i; j++) if (at.get(seq[j]) < at.get(seq[i]) && best[j] + 1 > best[i]) { best[i] = best[j] + 1; from[i] = j; }
        if (end < 0 || best[i] > best[end]) end = i;
    }
    const stay = new Set();
    for (let i = end; i >= 0; i = from[i]) stay.add(seq[i]);
    return seq.filter(id => !stay.has(id));
}

// diff: of diffPromptSnapshots (shared/promptgraph.js); moved: of movedIds
export function changeLines(diff, moved = []) {
    const out = [];
    for (const x of Object.values(diff?.byId || {})) {
        const what = x.kind === 'added' ? ['added'] : x.kind === 'removed' ? ['removed'] : [
            x.tags?.includes('toggled') && (x.toEnabled ? 'on' : 'off'), x.tags?.includes('edited') && 'changed', moved.includes(x.id) && 'moved'].filter(Boolean);
        if (what.length) out.push({ id: x.id, name: x.name, what: what.join(', ') });
    }
    return out;
}

// Target `before` identifier for moveIds(order, ids, before) from a named landmark.
export function landmarkTarget(order, where) {
    const list = Array.isArray(order) ? order : [];
    if (where === 'top') return list[0]?.identifier ?? null;
    if (where === 'bottom') return null;
    if (where === 'before:chatHistory') return list.some(o => o?.identifier === 'chatHistory') ? 'chatHistory' : null;
    if (where === 'after:chatHistory') {
        const i = list.findIndex(o => o?.identifier === 'chatHistory');
        return i >= 0 && i + 1 < list.length ? (list[i + 1]?.identifier ?? null) : null;
    }
    return null;
}

// Where the text of a prompt stands (Batches 53 and 54): beside the panel with the list, on its other side when that is pinned on the
// right. chatRoom: the chat beside it stays wide enough to read, so it moves over; else the text lies on it. As wide as it gets
// (big) the list stays, too. Only the graph takes the whole page: it has columns of its own.
// roomLeft, roomRight: what open panels take from the chat. → { mode, left, top, width, height, minW, maxW, showSplit, modal, onRight, chatRoom }
export function panePlacement({ innerWidth = 1280, innerHeight = 860, panelLeft = 0, panelRight = 0, roomLeft = 0, roomRight = 0, panelOpen = true, panelBig = false, stripRight = 0, savedW = null, big = false, graph = false } = {}) {
    const vw = Math.max(1, Math.round(innerWidth)), height = Math.max(1, Math.round(innerHeight)), minW = 340, READ = 480, strip = Math.max(0, Math.round(stripRight || 0));
    if (graph) return { mode: 'full', left: 0, top: 0, width: vw, height, minW, maxW: vw, showSplit: false, modal: true, onRight: false, chatRoom: false };
    const onRight = panelOpen && panelRight >= vw - 2 && panelLeft > strip + 1, from = onRight ? strip + roomLeft : panelRight, to = onRight ? panelLeft : vw - roomRight, all = Math.round(to - from);
    if (!panelOpen || panelBig || vw < 900 || all < minW) { const left = vw - strip >= 300 ? strip : 0; return { mode: 'narrow', left, top: 0, width: vw - left, height, minW, maxW: vw - left, showSplit: false, modal: false, onRight: false, chatRoom: false }; }
    const usual = Math.min(640, Math.max(420, Math.round(all * 0.65))), width = big ? all : Math.max(minW, Math.min(all, Number.isFinite(savedW) && savedW > 0 ? Math.round(savedW) : usual));
    return { mode: 'docked', left: Math.round(onRight ? to - width : from), top: 0, width, height, minW, maxW: all, showSplit: !big, modal: false, onRight, chatRoom: all - width >= READ };
}
