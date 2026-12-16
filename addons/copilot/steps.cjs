// Co-pilot: the plan of a big job. The model sends it as "steps" (the whole
// list each time); the app keeps it with the session, shows it in the panel
// and gives it back at the end of every request. A step with changes is done
// when the user applied them: the model can't say so itself.
'use strict';
const { fence } = require('./context.cjs');

const key = t => String(t).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const isOpen = p => p.state === 'pending' || (p.state === 'failed' && !p.change);
const isDone = p => ['applied', 'kept', 'expired'].includes(p.state);
const of = (step, proposals) => proposals.filter(p => p.stepId === step.id);

// old: the session's list or null; given: what a reply sent (protocol.parse).
// A step that is there already keeps its id (same words, else the same place
// in a list of the same length that has other steps in common), so its changes
// stay with it. An id is never given twice: closed plans may have open changes.
// counted: its decided changes the model knew about when it sent the list.
function merge(old, given, proposals = []) {
    const left = [...(old || [])];
    const take = i => left.splice(i, 1)[0];
    const same = given.map(g => { const i = left.findIndex(x => key(x.text) === key(g.text)); return i < 0 ? null : take(i); });
    const number = id => Number(String(id ?? '').slice(1)) || 0, inPlace = old?.length === given.length && same.some(Boolean);
    let next = Math.max(0, ...(old || []).map(x => number(x.id)), ...proposals.map(p => number(p.stepId))) + 1, doing = false;
    return given.map((g, i) => {
        const was = same[i] || (inPlace && left.includes(old[i]) ? take(left.indexOf(old[i])) : null);
        // (sent again without a state: as it was)
        if (!g.state && was) { if (was.said === 'doing') doing = true; return { ...was, text: g.text }; }
        const said = g.state === 'doing' && doing ? 'todo' : g.state || 'todo';
        if (said === 'doing') doing = true;
        const id = was?.id || `s${next++}`;
        return { id, text: g.text, said, counted: of({ id }, proposals).filter(p => !isOpen(p)).map(p => p.id) };
    });
}

// The steps with the state the user sees.
function view(list, proposals = []) {
    return (list || []).map(step => {
        const mine = of(step, proposals), fresh = mine.filter(p => !step.counted?.includes(p.id));
        const state = mine.some(isOpen) ? 'waiting'
            : fresh.some(isDone) ? 'done'
                : fresh.length ? 'todo'
                    : step.said === 'done' && mine.length && !mine.some(isDone) ? 'todo' : step.said;
        return { id: step.id, text: step.text, state };
    });
}
const finished = shown => shown.length > 0 && shown.every(x => x.state === 'done' || x.state === 'dropped');

// The step a change belongs to: the one it names, else the one in work, else the next.
function idFor(list, proposals, number) {
    if (!list?.length) return null;
    if (Number.isInteger(number) && list[number - 1]) return list[number - 1].id;
    const shown = view(list, proposals);
    return (shown.find(x => x.state === 'doing') || shown.find(x => x.state === 'todo'))?.id ?? null;
}

const SAID = { todo: 'to do', doing: 'in work', waiting: 'waiting for the user\'s click', done: 'done', dropped: 'dropped' };
const block = shown => (shown.length ? `<steps>\nYour plan for this job as it stands (a step with changes is done once the user applied them). The user's message comes first.\n${shown.map((x, i) => `${i + 1}. [${SAID[x.state]}] ${fence(x.text)}`).join('\n')}\n</steps>` : '');

module.exports = { merge, view, finished, idFor, block };
