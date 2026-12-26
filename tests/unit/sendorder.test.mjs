// The order things are sent in (Batch 41): every move compared with the steps SillyTavern takes itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spot, solve, drop, step, differs, asListed, inChat, loreSpot, loreSent, loreMove, loreNumber, loreTies } from '../../shared/sendorder.js';

const P = (identifier, role, at = null, more = {}) => ({ identifier, role, content: identifier, injection_position: at ? 1 : 0, injection_depth: at?.[0] ?? 4, injection_order: at?.[1] ?? 100, ...more });
// populationInjectionPrompts() of SillyTavern 1.20.1, each text on its own: from top to bottom, "#n" the n-th message from the end
function sillytavern(prompts, ext, chat) {
    const messages = Array.from({ length: chat }, (_, i) => [`#${i}`]); let put = 0;
    for (let i = 0; i <= 50; i++) {
        const here = prompts.filter(p => p.injection_position === 1 && p.injection_depth === i && p.content), groups = { 100: [] }, out = [];
        for (const p of here) (groups[p.injection_order ?? 100] ||= []).push(p);
        for (const order of Object.keys(groups).sort((a, b) => +b - +a)) for (const [n, role] of ['system', 'user', 'assistant'].entries()) {
            const texts = [...groups[order].filter(p => p.role === role).map(p => p.identifier), ...(order === '100' ? ext.filter(e => e.depth === i && e.role === n).map(e => e.id) : [])];
            if (texts.length) out.push(texts);
        }
        if (out.length) { messages.splice(i + put, 0, ...out); put += out.length; }
    }
    return messages.reverse().flat();
}
// The pieces of the whole prompt, as page/sent.js gives them
function pieces(prompts, ext, chat) {
    const line = [], chatAt = prompts.findIndex(p => p.identifier === 'chatHistory');
    prompts.forEach((p, i) => {
        if (i === chatAt) for (const id of sillytavern(prompts, ext, chat)) line.push(id[0] === '#' ? { id: `chatHistory-${id}`, kind: 'chat', from: Number(id.slice(1)) } : { id, kind: ext.some(e => e.id === id) ? 'lore' : 'prompt', depth: (ext.find(e => e.id === id) || { depth: prompts.find(x => x.identifier === id).injection_depth }).depth });
        else if (!inChat(p)) line.push({ id: p.identifier, kind: 'prompt' });
    });
    return line;
}
const stateOf = (prompts, ext, fills = new Set()) => ({ prompts, order: prompts.map(p => ({ identifier: p.identifier, enabled: true })), ext, fills });
function after(prompts, id, r) {
    let next = prompts.map(p => ({ ...p, ...(r.patch.get(p.identifier) || {}) }));
    if (r.to === 'list') { const me = next.find(p => p.identifier === id), rest = next.filter(p => p !== me), i = r.before === null ? rest.length : rest.findIndex(p => p.identifier === r.before); next = [...rest.slice(0, i), me, ...rest.slice(i)]; }
    return next;
}
const ids = l => l.map(x => x.id), CHAT = P('chatHistory', 'system', null, { marker: true });

test('a spot is read as SillyTavern reads it', () => {
    const l = [P('A', 'system', [1]), P('B', 'assistant', [1]), P('C', 'user', [1]), P('D', 'system', [1]), P('E', 'system', [1, 50]), P('F', 'assistant', [1, 200])], ext = [{ id: 'lore', depth: 1, role: 0 }];
    assert.deepEqual(ids(spot(l, ext, 1)), ['E', 'B', 'C', 'A', 'D', 'lore', 'F']);
    assert.deepEqual(sillytavern(l, ext, 1), ['E', 'B', 'C', 'A', 'D', 'lore', 'F', '#0']);
});

test('30,000 random moves: exactly there afterwards, everything else as it was', () => {
    let seed = 11; const rnd = k => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % k, pick = l => l[rnd(l.length)], count = { chat: 0, list: 0, no: 0, same: 0, changed: 0 };
    for (let i = 0; i < 30000; i++) {
        const chat = 1 + rnd(5), n = 2 + rnd(7), prompts = Array.from({ length: n }, (_, k) => P(`p${k}`, pick(['system', 'user', 'assistant']), rnd(3) ? [rnd(chat + 1), pick([100, 100, 100, 100, 99, 101, 0, 50, 200, 1])] : null));
        prompts.splice(rnd(n + 1), 0, CHAT);
        const ext = ['system', 'user', 'assistant'].flatMap((_, role) => (rnd(3) ? [] : [{ id: `x${role}`, depth: rnd(chat + 1), role }])), was = pieces(prompts, ext, chat), state = stateOf(prompts, ext);
        const mine = pick(prompts.filter(p => p !== CHAT)).identifier, at = was.findIndex(x => x.id === mine), gap = rnd(was.length + 1), r = drop(was, mine, gap, state);
        if (r.no) { count.no++; assert.equal(r.no, 'between'); continue; }
        const now = r.same ? ids(was) : ids(pieces(after(prompts, mine, r), ext, chat)), want = ids(was).filter(x => x !== mine); want.splice(gap > at ? gap - 1 : gap, 0, mine);
        assert.deepEqual(now, want, JSON.stringify({ prompts: prompts.map(p => [p.identifier, p.role, p.injection_position, p.injection_depth, p.injection_order]), ext, mine, gap, r: [...(r.patch || [])] }));
        if (r.same) { count.same++; continue; }
        count[r.to]++; count.changed += r.patch.size;
        for (const f of r.patch.values()) if ('injection_order' in f) assert.ok(Number.isInteger(f.injection_order) && f.injection_order >= 0);
    }
    assert.ok(count.chat > 8000 && count.list > 3000 && count.no > 100, JSON.stringify(count));
});

test('a "same" really is the same, and "between" really can not be', () => {
    const l = [CHAT, P('A', 'assistant', [0]), P('S', 'system', [0])], ext = [{ id: 'you', depth: 0, role: 1 }, { id: 'sys', depth: 0, role: 0 }], was = pieces(l, ext, 1), s = stateOf(l, ext);
    assert.deepEqual(ids(was), ['chatHistory-#0', 'A', 'you', 'S', 'sys']);
    assert.deepEqual(drop(was, 'A', 3, s), { no: 'between' }, 'the AI between two that stay at 100');
    assert.equal(drop(was, 'A', 5, s).patch.get('A').injection_order > 100, true, 'behind both');
    assert.deepEqual(drop(was, 'A', 1, s), { same: true });
    assert.deepEqual(drop(was, 'A', 2, s), { same: true });
});

test('few numbers change, and the moved one first', () => {
    const l = [CHAT, P('A', 'system', [1]), P('B', 'system', [1]), P('C', 'system', [1]), P('D', 'system', [1])], was = pieces(l, [], 2), s = stateOf(l, []);
    assert.deepEqual([...drop(was, 'D', 1, s).patch], [['D', { injection_order: 90 }]]);
    assert.deepEqual([...drop(was, 'A', 5, s).patch], [['A', { injection_order: 110 }]]);
    assert.equal(drop(was, 'D', 2, s).patch.size, 2, 'between two with the same number: one of them too');
});

test('into the chat, out of it, and what SillyTavern fills in', () => {
    const l = [P('main', 'system'), P('card', 'system', null, { marker: true }), CHAT, P('end', 'system'), P('N', 'user', [1])], was = pieces(l, [], 3), s = stateOf(l, [], new Set(['card']));
    assert.deepEqual(ids(was), ['main', 'card', 'chatHistory-#2', 'chatHistory-#1', 'N', 'chatHistory-#0', 'end']);
    assert.deepEqual(drop(was, 'main', 3, s).patch.get('main'), { injection_position: 1, injection_depth: 2, injection_order: 100 });
    assert.deepEqual(drop(was, 'card', 3, s), { no: 'fills' });
    assert.deepEqual(drop(was, 'card', 7, s), { to: 'list', before: 'N', patch: new Map() });
    const out = drop(was, 'N', 0, s); assert.deepEqual([out.to, out.before, out.patch.get('N')], ['list', 'main', { injection_position: 0 }]);
    assert.equal(drop(was, 'N', 6, s).depth, 0);
    assert.deepEqual(drop(was, 'end', 6, s), { same: true });
    assert.deepEqual(drop(was, 'chatHistory-#1', 0, s), { no: 'piece' });
});

test('example chats are several pieces: they go together', () => {
    const l = [P('main', 'system'), P('ex', 'system', null, { marker: true }), P('b', 'system'), CHAT], was = [{ id: 'main', kind: 'prompt' }, { id: 'ex', kind: 'card' }, { id: 'ex', kind: 'card' }, { id: 'b', kind: 'prompt' }, { id: 'chatHistory-1', kind: 'chat', from: 0 }], s = stateOf(l, [], new Set(['ex']));
    for (const g of [1, 2, 3]) assert.deepEqual(drop(was, 'ex', g, s), { same: true });
    assert.equal(drop(was, 'ex', 4, s).before, 'chatHistory'); assert.equal(drop(was, 'ex', 0, s).before, 'main'); assert.equal(step(was, 'ex', 1, s).before, 'chatHistory'); assert.equal(step(was, 'b', -1, s).before, 'ex');
});

test('steps: always the next place, until the end', () => {
    let l = [P('main', 'system'), CHAT, P('N', 'user', [0]), P('S', 'system', [1])]; const seen = [];
    for (let i = 0; i < 12; i++) { const s = stateOf(l, []), r = step(pieces(l, [], 3), 'N', -1, s); if (r.no) { seen.push(r.no); break; } l = after(l, 'N', r); seen.push(ids(pieces(l, [], 3)).indexOf('N')); }
    assert.deepEqual(seen, [4, 3, 2, 1, 0, 'end']);
    assert.deepEqual(step(pieces(l, [], 3), 'main', 1, stateOf(l, [])).to, 'chat');
});

test('where the list says something else, and "in my order"', () => {
    const l = [P('A', 'system', [1]), P('B', 'assistant', [1]), P('C', 'user', [1]), P('D', 'system', [1]), P('X', 'system', [0, 10]), P('Y', 'system', [0, 5]), P('Z', 'user', [3])];
    assert.deepEqual(differs(l), [{ depth: 1, why: 'speaker', ids: ['A', 'B', 'C'] }, { depth: 0, why: 'number', ids: ['X', 'Y'] }]);
    assert.deepEqual([...asListed(l, 1)], [['A', { injection_order: 90 }]], 'one number is enough');
    assert.deepEqual(differs([P('A', 'system', [1, 100], { injection_trigger: ['normal'] }), P('B', 'assistant', [1, 100], { injection_trigger: ['swipe'] })]), [], 'never sent together');
    let seed = 5; const rnd = k => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % k;
    for (let i = 0; i < 3000; i++) {
        const r = Array.from({ length: 2 + rnd(9) }, (_, k) => P(`p${k}`, ['system', 'user', 'assistant'][rnd(3)], [0, [100, 100, 100, 3, 200, 0][rnd(6)]])), fix = asListed(r, 0), now = r.map(p => ({ ...p, ...(fix.get(p.identifier) || {}) }));
        assert.deepEqual(sillytavern(now, [], 0), r.map(p => p.identifier)); assert.deepEqual(differs(now), []); if (!differs(r).length) assert.equal(fix.size, 0);
    }
});

test('lorebook entries: by their own number, the one found first last', () => {
    assert.equal(loreSpot({ position: 4, depth: 2, role: 1 }), loreSpot({ position: 4, depth: 2, role: 1, uid: 9 })); assert.notEqual(loreSpot({ position: 4, depth: 2 }), loreSpot({ position: 4, depth: 3 })); assert.equal(loreSpot({ position: 0, depth: 3 }), loreSpot({ position: 0, depth: 7 }));
    // (SillyTavern: sort by order downwards, then unshift)
    const theirs = l => { const out = []; for (const e of [...l].sort((a, b) => b.order - a.order)) out.unshift(e.id); return out; };
    const l = [{ id: 'a', order: 100 }, { id: 'b', order: 100 }, { id: 'c', order: 20 }, { id: 'd', order: 100 }], sent = loreSent(l);
    assert.deepEqual(ids(sent), theirs(l)); assert.deepEqual(ids(sent), ['c', 'd', 'b', 'a']); assert.deepEqual([...loreTies(sent)], ['d', 'b', 'a']);
    let seed = 3; const rnd = k => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % k;
    for (let i = 0; i < 5000; i++) {
        const some = Array.from({ length: 2 + rnd(8) }, (_, k) => ({ id: k, order: [100, 100, 100, 0, 1, 2, 99, 250][rnd(8)] })), s = loreSent(some), go = s[rnd(s.length)].id, rest = ids(s).filter(x => x !== go), k = rnd(rest.length + 1), nums = loreMove(s, [go], rest[k] ?? null), now = some.map(e => ({ ...e, order: nums.get(e.id) ?? e.order }));
        assert.deepEqual(theirs(now), [...rest.slice(0, k), go, ...rest.slice(k)]); if (nums.size) assert.ok(!loreTies(loreSent(now)).has(go), 'where it stands now is sure');
        const all = loreNumber(s), sure = some.map(e => ({ ...e, order: all.get(e.id) ?? e.order })); assert.deepEqual(theirs(sure), ids(s)); assert.equal(loreTies(loreSent(sure)).size, 0);
    }
});

test('a hundred at one spot: quick', () => {
    const l = [CHAT, ...Array.from({ length: 100 }, (_, i) => P(`p${i}`, ['system', 'user', 'assistant'][i % 3], [1, i % 7 ? 100 : i]))], t0 = performance.now(), fix = asListed(l, 1), was = pieces(l, [], 3);
    assert.ok(fix); for (let g = 0; g < 20; g++) drop(was, 'p50', g * 5, stateOf(l, [])); assert.ok(performance.now() - t0 < 1500, `${performance.now() - t0} ms`);
    assert.equal(solve([]).size, 0);
});
