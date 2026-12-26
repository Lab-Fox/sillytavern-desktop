// The order things are sent in (Batch 41), without a page: where a prompt stands in the finished prompt, and which numbers of
// SillyTavern's put it somewhere else. Used by page/prompteditor.js ("What is sent") and page/lore.js, and by the unit tests.
//
// SillyTavern (populationInjectionPrompts): prompts "in the chat" stand by depth, then by Order (the higher number lower down),
// then by who says it (AI, You, System), only then as in the list. Notes, extensions and lorebook entries in the chat always
// stand at 100, behind the prompts of the same speaker. Lorebook entries among themselves: by their own Order.
//
// A thing at one spot: { id, role, order, at, fixed }. at: its place in the list; fixed: at 100, nobody can move it.

const RANK = { assistant: 0, user: 1, system: 2 }, ROLES = ['system', 'user', 'assistant'], FIXED = 100;
const orderOf = p => (Number.isFinite(Number(p?.injection_order ?? 100)) ? Number(p?.injection_order ?? 100) : 100), depthOf = p => Number(p?.injection_depth ?? 4);
export const inChat = p => Number(p?.injection_position) === 1;
// Of two with the same number: which one stands first
const inTie = (a, b) => RANK[a.role] - RANK[b.role] || Number(a.fixed) - Number(b.fixed) || a.at - b.at;
const asSent = (a, b) => a.order - b.order || inTie(a, b);

// All that stands at one depth, from top to bottom.
// prompts: those that are on, as in the list; ext: [{ id, depth, role: 0 | 1 | 2 }], what isn't a prompt
export function spot(prompts, ext, depth) {
    const mine = prompts.map((p, at) => ({ p, at })).filter(x => inChat(x.p) && depthOf(x.p) === depth).map(({ p, at }) => ({ id: p.identifier, role: RANK[p.role] === undefined ? 'system' : p.role, order: orderOf(p), at, fixed: false }));
    const others = (ext || []).filter(e => Number(e.depth) === depth).map((e, at) => ({ id: e.id, role: ROLES[Number(e.role) || 0], order: FIXED, at, fixed: true }));
    return [...mine, ...others].sort(asSent);
}

// ---- Numbers for a wanted order ----
// Numbers to choose from: those there are, some between them, some before and behind
function choices(had, n) {
    const now = [...new Set(had)].sort((a, b) => a - b), out = new Map(now.map(v => [v, v === FIXED ? 0 : 1])), least = Math.min(0, now[0]);
    const between = (a, b) => { const from = Math.floor(a) + 1, room = Math.ceil(b) - from, k = Math.min(n, room); for (let i = 1; i <= k; i++) { const v = k === room ? from + i - 1 : Math.min(from + room - 1, Math.round(a + i * (b - a) / (k + 1))); if (!out.has(v)) out.set(v, 2 + Math.abs(i - (k + 1) / 2) / 1000); } };
    for (let i = 1; i < now.length; i++) between(now[i - 1], now[i]);
    for (let i = 1; i <= n; i++) out.set(Math.floor(now.at(-1)) + 10 * i, 2 + i / 1000);
    if (now[0] - 10 * n >= least) for (let i = 1; i <= n; i++) out.set(Math.ceil(now[0]) - 10 * i, 2 + i / 1000); else if (now[0] > least) { out.set(least, 2.9); between(least, now[0]); }
    return [...out].sort((a, b) => a[0] - b[0]);
}
// wanted: things from top to bottom. Gives Map(id → its new number) with as few changes as there can be, best of all only of
// what was moved; null when no numbers give this order. tie(a, b): whether a may stand before b with the same number
export function solve(wanted, moved = new Set(), tie = (a, b) => inTie(a, b) < 0) {
    if (!wanted.length) return new Map();
    const all = choices([...wanted.map(w => w.order), FIXED], Math.min(99, wanted.length)), own = (w, [v, soft]) => (w.fixed ? (v === FIXED ? 0 : Infinity) : v === w.order ? 0 : (moved.has(w.id) ? 1000 : 1001) + soft / 100);
    const came = []; let cost = all.map(c => own(wanted[0], c));
    for (let i = 1; i < wanted.length; i++) {
        const same = tie(wanted[i - 1], wanted[i]), from = []; let best = Infinity, at = -1;
        const next = all.map((c, k) => {
            const stay = same && cost[k] < best; from[k] = stay ? k : at; const sum = (stay ? cost[k] : best) + own(wanted[i], c);
            if (cost[k] < best) { best = cost[k]; at = k; }
            return sum;
        });
        came.push(from); cost = next;
    }
    let k = cost.indexOf(Math.min(...cost)); if (!Number.isFinite(cost[k])) return null;
    const out = new Map();
    for (let i = wanted.length - 1; i >= 0; i--) { if (!wanted[i].fixed && all[k][0] !== wanted[i].order) out.set(wanted[i].id, all[k][0]); if (i) k = came[i - 1][k]; }
    return out;
}

// ---- One piece of "What is sent" somewhere else ----
// pieces: from top to bottom, as page/sent.js gives them: { id, kind, depth, from }. depth: put into the chat there; from: a
// message of the chat, so many from the end. gap: between which two (0: before the first)
// state: { prompts, order: the whole list [{ identifier, enabled }], ext, fills: ids SillyTavern fills in }
// Gives { patch: Map(id → fields), before: id | null, to: 'chat' | 'list', depth } (before: only with 'list'), { same } or { no: why }
const isSpot = p => p.depth !== undefined, isChat = p => p.kind === 'chat', CHAT = 'chatHistory';
export function drop(pieces, id, gap, state) {
    const p = state.prompts.find(x => x.identifier === id), mine = x => x.id === id && canMove(x, state); if (!p || !pieces.some(mine)) return { no: 'piece' };
    // (example chats are several pieces of one prompt)
    const rest = pieces.filter(x => !mine(x)), g = gap - pieces.slice(0, gap).filter(mine).length, first = rest.findIndex(x => isChat(x) || isSpot(x)), last = rest.findLastIndex(x => isChat(x) || isSpot(x)), chatty = inChat(p);
    const inside = first >= 0 && ((g > first && g <= last) || (chatty && g === last + 1) || (chatty && g === first && isSpot(rest[g])));
    if (inside) {
        if (state.fills?.has(id)) return { no: 'fills' };
        const up = rest[g - 1], down = rest[g], depth = up && isSpot(up) ? up.depth : down && isSpot(down) ? down.depth : up && isChat(up) ? up.from : 0;
        const here = spot(state.prompts.filter(x => x !== p), state.ext, depth), me = { id, role: RANK[p.role] === undefined ? 'system' : p.role, order: orderOf(p), at: state.prompts.indexOf(p), fixed: false };
        const a = up && isSpot(up) ? here.findIndex(x => x.id === up.id) : -1, b = down && isSpot(down) && down.depth === depth ? here.findIndex(x => x.id === down.id) : here.length;
        // (between the two there can be some that aren't sent this time)
        for (let i = a + 1; i <= Math.max(a + 1, b < 0 ? here.length : b); i++) {
            const nums = solve([...here.slice(0, i), me, ...here.slice(i)], new Set([id])); if (!nums) continue;
            const patch = new Map([...nums].map(([k, v]) => [k, { injection_order: v }])), was = chatty && depthOf(p) === depth;
            if (was && !patch.size) return { same: true };
            if (!was) patch.set(id, { injection_position: 1, injection_depth: depth, injection_order: nums.get(id) ?? me.order });
            return { to: 'chat', depth, patch };
        }
        return { no: 'between' };
    }
    // In the order of the list: behind the one above, or before the one below
    const place = x => (isChat(x) || isSpot(x) ? CHAT : state.order.some(o => o.identifier === x.id) ? x.id : ''), ids = state.order.map(o => o.identifier), others = ids.filter(x => x !== id);
    let before; const up = rest.slice(0, g).reverse().map(place).find(Boolean), down = rest.slice(g).map(place).find(Boolean);
    if (up) before = others[others.indexOf(up) + 1] ?? null; else if (down) before = down; else return { no: 'piece' };
    const next = before === null ? [...others, id] : others.flatMap(x => (x === before ? [id, x] : [x])), patch = new Map(chatty ? [[id, { injection_position: 0 }]] : []);
    if (!patch.size) { // (past ones that are off or in the chat: nothing one would see)
        const seen = new Set(pieces.filter(x => !isSpot(x)).map(place)), line = l => l.filter(x => seen.has(x)).join('\n');
        if (line(next) === line(ids)) return { same: true };
    }
    return { to: 'list', before, patch };
}
export const canMove = (piece, state) => !!piece?.id && !isChat(piece) && piece.kind !== 'help' && piece.id !== CHAT && state.prompts.some(p => p.identifier === piece.id && (isSpot(piece) ? inChat(p) : !inChat(p)));
// One step up or down: the next place where it can stand
export function step(pieces, id, by, state) {
    const mine = x => x.id === id && canMove(x, state), at = pieces.findIndex(mine); if (at < 0) return { no: 'piece' };
    let why = 'end';
    for (let g = by < 0 ? at - 1 : pieces.findLastIndex(mine) + 2; g >= 0 && g <= pieces.length; g += by < 0 ? -1 : 1) { const r = drop(pieces, id, g, state); if (r.no) why = r.no; else if (!r.same) return r; }
    return { no: why };
}

// ---- Where the list says something else ----
// Prompts at one spot that aren't sent as they stand in the list. why: 'speaker' (the same number: SillyTavern sorts by who says
// it), 'number' (their numbers say so). ids: those it is about, as in the list
const together = (a, b) => { const x = a.injection_trigger, y = b.injection_trigger; return !Array.isArray(x) || !x.length || !Array.isArray(y) || !y.length || x.some(t => y.includes(t)); };
export function differs(prompts) {
    const out = [];
    for (const depth of new Set(prompts.filter(inChat).map(depthOf))) {
        const sent = spot(prompts, [], depth), ids = new Set(); let why = '';
        for (let i = 0; i < sent.length; i++) for (let k = i + 1; k < sent.length; k++) {
            if (sent[i].at < sent[k].at || !together(prompts[sent[i].at], prompts[sent[k].at])) continue;
            ids.add(sent[i].id).add(sent[k].id); if (sent[i].order === sent[k].order) why = 'speaker';
        }
        if (ids.size) out.push({ depth, why: why || 'number', ids: prompts.map(p => p.identifier).filter(x => ids.has(x)) });
    }
    return out.sort((a, b) => b.depth - a.depth);
}
// The numbers that send a spot as it stands in the list
export function asListed(prompts, depth) {
    const line = spot(prompts, [], depth).sort((a, b) => a.at - b.at), nums = solve(line);
    return nums && new Map([...nums].map(([id, v]) => [id, { injection_order: v }]));
}

// ---- Lorebook entries that go to the same place ----
// Their Order is a number of its own: the higher one stands lower, at the same number the one that was found first.
export const loreSpot = e => { const position = Number(e?.position) || 0; return JSON.stringify(position === 4 ? [4, Number(e.depth ?? 4), Number(e.role) || 0] : position === 7 ? [7, String(e.outletName || '')] : [position]); };
// entries: [{ id, order }] as SillyTavern finds them. Gives them from top to bottom
export const loreSent = entries => entries.map((e, i) => ({ ...e, order: Number(e.order) || 0, at: -i })).sort((a, b) => a.order - b.order || a.at - b.at);
// Several that stand at one number: their order isn't sure
export const loreTies = sent => new Set(sent.filter((e, i) => sent[i - 1]?.order === e.order || sent[i + 1]?.order === e.order).map(e => e.id));
// ids moved before another one (null: to the end). Gives Map(id → its new number)
export function loreMove(sent, ids, before) {
    const go = new Set(ids), mine = sent.filter(e => go.has(e.id)), rest = sent.filter(e => !go.has(e.id)), i = before === null ? rest.length : rest.findIndex(e => e.id === before); if (!mine.length || i < 0) return null;
    const next = [...rest.slice(0, i), ...mine, ...rest.slice(i)]; if (next.every((e, k) => e === sent[k])) return new Map();
    return solve(next, go, (a, b) => !go.has(a.id) && !go.has(b.id) && a.order === b.order);
}
// Every one gets a number of its own, in the order it stands now
export const loreNumber = sent => solve(sent, new Set(), () => false);
