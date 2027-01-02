// What the recorder of the Developer app may write down (Batch D1; recorder.js writes, page/recorder.js looks).
// Nothing is taken over because it looks harmless: a note is put together anew from what is known. Places are names from our own
// map of controls or SillyTavern's own ids, files are SillyTavern's and ours, the words of an error are one of the browser's
// fixed sentences without what stood in quotes. Everything else is dropped. The one text that stays is what the user writes
// into the box of F8. Without a page and without files, so the unit tests can ask it.

const num = (v, max = 1e7) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : undefined);
const some = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));

// ---- Places ----
// map: guide/map.json, defaults: ST_DEFAULTS (SillyTavern's own ids). token: 'g:<data-guide>', '#<id>' or '.<class>'
export const REGIONS = ['chat', 'send_form', 'left-nav-panel', 'rm_api_block', 'AdvancedFormatting', 'WorldInfo', 'user-settings-block', 'Backgrounds', 'rm_extensions_block', 'PersonaManagement', 'right-nav-panel', 'options', 'extensionsMenu', 'character_popup', 'dialogue_popup', 'top-settings-holder'];
export function vocabulary(map, defaults) {
    const names = new Set(), by = new Map();
    for (const e of [...(map?.page || []), ...(map?.bar || [])]) {
        names.add(e.id); by.set(`g:${e.id}`, e.id);
        for (const s of e.sel || []) if (/^[#.][\w-]+$/.test(s) && !by.has(s)) by.set(s, e.id);
    }
    for (const id of [...Object.keys(defaults || {}), ...REGIONS]) { if (!/^[\w-]{1,80}$/.test(id)) continue; names.add(id); if (!by.has(`#${id}`)) by.set(`#${id}`, id); }
    return { names, by };
}
// (A list with a search field of its own, like that of the models, is made by select2: named after the list it stands for.)
// tokens: from the thing itself outwards. The first that is known; '' when none is.
export function place(tokens, voc) {
    for (const t of Array.isArray(tokens) ? tokens.slice(0, 80) : []) { const known = typeof t === 'string' && (voc.by.get(t) || voc.by.get(t.replace(/^#select2-(.+)-(?:container|results)$/, '#$1'))); if (known) return known; }
    return '';
}

// ---- Code ----
// SillyTavern's scripts, those of its extensions, ours. Anything else (a script of a card, a page address) is "other".
export function fileOf(url) {
    const s = String(url || '');
    if (/^stdesk\/[a-z]{2,20}\.js$/.test(s)) return s;
    if (/^node:/.test(s)) return 'node';
    const app = /(?:^|[\\/])(?:app\.asar|ST-Desktop)[\\/]((?:shared|page|guide|addons[\\/](?:copilot|writing-helper))[\\/])?([\w.-]{1,60}\.(?:c|m)?js)$/.exec(s);
    if (/^file:|^[A-Za-z]:[\\/]/.test(s)) return app ? `app/${(app[1] || '').replace(/\\/g, '/')}${app[2]}` : 'other';
    let path = ''; try { const u = new URL(s); if (/^https?:$/.test(u.protocol)) path = u.pathname; } catch { return 'other'; }
    return /^\/(script\.js|lib\.js|lib\/[\w./@-]{1,120}\.m?js|scripts\/[\w./@-]{1,160}\.m?js)$/.test(path) && !path.includes('..') ? path.slice(1) : 'other';
}
// Names of functions only from our own code: elsewhere one can be made of data ({ [character.name]: () => {} }). File and line say it too.
const nameOf = (fn, file) => (/^(app|stdesk)\//.test(file) && /^[\w$.#<>]{1,60}$/.test(String(fn || '')) ? String(fn) : undefined);
export function stackOf(stack) {
    const out = [];
    for (const line of String(stack || '').split('\n').slice(0, 40)) {
        const m = /^\s*at (?:async )?(?:(.{0,200}?) \()?(.{1,400}?):(\d{1,7}):(\d{1,7})\)?\s*$/.exec(line);
        if (!m) continue;
        const file = fileOf(m[2]);
        out.push(some({ fn: nameOf(String(m[1] || '').replace(/^new /, ''), file), file, line: num(+m[3]), col: num(+m[4]) }));
        if (out.length === 6) break;
    }
    return out;
}
// The browser's own sentences. What they name (a property, a function, a text) is left out: the line in the code says it.
const SAYS = [
    [/^(?:Uncaught )?(?:\w+Error: )?Cannot read propert(?:y|ies) .*?of (undefined|null)/, m => `Cannot read properties of ${m[1]}`],
    [/Cannot set propert(?:y|ies) .*?of (undefined|null)/, m => `Cannot set properties of ${m[1]}`],
    [/is not a function/, () => '… is not a function'], [/is not defined/, () => '… is not defined'], [/is not iterable/, () => '… is not iterable'], [/is not a constructor/, () => '… is not a constructor'],
    [/before initialization/, () => 'Cannot access … before initialization'], [/Assignment to constant variable/, () => 'Assignment to constant variable'], [/Maximum call stack size exceeded/, () => 'Maximum call stack size exceeded'],
    [/Unexpected end of JSON input/, () => 'Unexpected end of JSON input'], [/is not valid JSON|in JSON at position/, () => 'not valid JSON'], [/^(?:Uncaught )?(?:SyntaxError: )?Unexpected /, () => 'Unexpected token'], [/Invalid regular expression/, () => 'Invalid regular expression'],
    [/Failed to fetch dynamically imported module/, () => 'Failed to fetch dynamically imported module'], [/Failed to fetch|NetworkError|Load failed/, () => 'Failed to fetch'], [/ResizeObserver loop/, () => 'ResizeObserver loop'], [/The play\(\) request was interrupted/, () => 'play() was interrupted'], [/aborted/i, () => 'aborted'], [/timed? ?out/i, () => 'timed out'],
    [/^(?:Uncaught )?(?:\w+Error: )?Failed to execute '([A-Za-z]{2,40})' on '([A-Za-z0-9]{2,40})'/, m => `Failed to execute ${m[1]} on ${m[2]}`], [/quota/i, () => 'over the quota'],
    [/\b(?:status|HTTP|code)\D{0,12}([45]\d\d)\b/i, m => `status ${m[1]}`],
];
export function errorText(message) {
    const s = String(message ?? '');
    for (const [re, say] of SAYS) { const m = re.exec(s); if (m) return say(m); }
    return s ? `other, ${s.length} letters` : '';
}
const ERRORS = new Set(['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'URIError', 'EvalError', 'AggregateError', 'DOMException', 'AbortError', 'NotFoundError', 'InvalidStateError', 'NotAllowedError', 'SecurityError', 'NetworkError', 'TimeoutError', 'QuotaExceededError', 'DataCloneError', 'NotSupportedError', 'HierarchyRequestError', 'IndexSizeError', 'InvalidCharacterError']);

// ---- Notes ----
const scripts = list => (Array.isArray(list) ? list : []).slice(0, 5).map(s => { const file = fileOf(s?.file); return some({ file, fn: nameOf(s?.fn, file), pos: num(s?.pos), ms: num(s?.ms), layout: num(s?.layout) }); });
const COUNTS = ['messages', 'shown', 'prompts', 'entries', 'characters', 'personas', 'elements'];
const counts = c => some(Object.fromEntries(COUNTS.map(k => [k, num(c?.[k])])));
const size = s => (Array.isArray(s) ? s.slice(0, 2).map(v => num(v, 20000)) : undefined);
const NOTICES = new Set(['success', 'info', 'warning', 'error']), KINDS = { narrow: 1, cut: 1, outside: 1, squeezed: 1 };
const version = v => (/^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[\w.]{1,40})?$/.test(String(v)) ? String(v) : undefined);
const folder = v => (/^[\w .()+-]{1,70}$/.test(String(v)) ? String(v) : 'other');
const press = (p, voc) => some({ at: place(p?.tokens, voc) || 'unknown', by: p?.by === 'key' ? 'key' : undefined, ms: num(p?.ms), late: num(p?.late), ago: num(p?.ago) });

export const WORDS = 4000; // letters of a note
export const wordOf = w => String(w ?? '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, WORDS);
const MARKS = new Set(['pen', 'arrow', 'box', 'text', 'hide', 'number']), timeOf = v => (Number.isFinite(v) && v > 1.6e12 && v < 4e12 ? Math.round(v) : undefined);
const NOTE = {
    start: (n, voc) => ({ app: version(n.app), st: version(n.st), plus: n.plus === true, motion: n.motion === true, size: size(n.size), zoom: Number.isFinite(n.zoom) ? Math.round(n.zoom * 100) / 100 : undefined, extensions: Array.isArray(n.extensions) ? n.extensions.slice(0, 80).map(folder) : undefined, counts: counts(n.counts) }),
    click: (n, voc) => ({ ...press(n, voc), style: num(n.style), scripts: scripts(n.scripts), counts: counts(n.counts) }),
    block: n => ({ ms: num(n.ms), style: num(n.style), scripts: scripts(n.scripts) }),
    sum: (n, voc) => { const all = {}; for (const c of (Array.isArray(n.clicks) ? n.clicks : []).slice(0, 400)) { const at = place(c?.tokens, voc) || 'unknown', had = all[at]; const x = [num(c?.n) || 0, num(c?.mid) || 0, num(c?.worst) || 0]; all[at] = had ? [had[0] + x[0], had[0] >= x[0] ? had[1] : x[1], Math.max(had[2], x[2])] : x; } return { clicks: all, minutes: num(n.minutes) }; },
    error: n => ({ from: n.from === 'app' ? 'app' : undefined, name: ERRORS.has(n.name) ? n.name : 'Error', says: errorText(n.message), stack: stackOf(n.stack), times: num(n.times) }),
    console: n => ({ file: fileOf(n.file), line: num(n.line), times: num(n.times) }),
    notice: (n, voc) => ({ type: NOTICES.has(n.type) ? n.type : undefined, id: voc.notices?.has(n.id) ? n.id : 'other' }),
    gone: (n, voc) => press(n, voc),
    cut: (n, voc) => ({ in: place(n.tokens, voc) || 'unknown', size: size(n.size), what: (Array.isArray(n.what) ? n.what : []).slice(0, 12).map(w => some({ at: place(w?.tokens, voc) || 'unknown', how: Object.hasOwn(KINDS, String(w?.how)) ? w.how : undefined, px: num(w?.px, 20000) })) }),
    // The wheel turned over the chat and it didn't move (page/chatwheel.js): where the mouse was, where the chat stood, what lies in between
    stuck: (n, voc) => ({
        at: place(n.tokens, voc) || 'unknown', way: n.way === 'up' ? 'up' : 'down', top: num(n.top), max: num(n.max), view: num(n.view), turns: num(n.turns), bounced: n.bounced === true || undefined, helped: n.helped === true,
        back: n.back === true || undefined, by: (Array.isArray(n.by) ? n.by : []).slice(0, 4).map(x => String(x)).filter(x => /^(unknown|[\w.-]{1,60}\.js:\d{1,7})$/.test(x)), rebuilt: n.rebuilt === true || undefined, own: n.own === true || undefined, resized: num(n.resized), tops: Array.isArray(n.tops) ? n.tops.slice(0, 6).map(x => num(x) ?? 0) : undefined, held: typeof n.held === 'boolean' ? n.held : undefined, seen: n.seen === false ? false : undefined, focus: n.focus === false ? false : undefined,
        last: num(n.last), under: num(n.under), code: n.code === true || undefined, thoughts: num(n.thoughts), inThoughts: n.inThoughts === true || undefined, boxes: (Array.isArray(n.boxes) ? n.boxes : []).slice(0, 6).map(b => some({ at: place(b?.tokens, voc) || 'unknown', room: num(b?.room), holds: b?.holds === true || undefined })),
        reply: num(n.reply), changed: num(n.changed), frame: num(n.frame), counts: counts(n.counts),
    }),
    crash: n => ({ why: /^(clean-exit|abnormal-exit|killed|crashed|oom|launch-failed|integrity-failure|memory-eviction|hang)$/.test(n.why) ? n.why : 'other' }),
    mark: (n, voc) => ({
        word: wordOf(n.word), kind: n.kind === 'fault' || n.kind === 'wish' ? n.kind : undefined, follows: timeOf(n.follows),
        from: n.from === 'st' || n.from === 'sidepanel' || n.from === 'launcher' ? n.from : undefined,
        picture: /^[\d-]{1,40}\.png$/.test(String(n.picture)) ? n.picture : undefined,
        areas: Array.isArray(n.areas)
            ? n.areas.slice(0, 8).map(a => some({
                picture: /^[\d-]{1,40}\.png$/.test(String(a?.picture)) ? a.picture : undefined,
                rect: Array.isArray(a?.rect) && a.rect.length === 4 ? a.rect.map(v => num(v, 20000)) : undefined,
                at: place(a?.tokens, voc) || undefined,
                marks: (Array.isArray(a?.marks) ? a.marks : []).slice(0, 40).map(m => some({ tool: MARKS.has(m?.tool) ? m.tool : undefined, n: num(m?.n, 99), at: place(m?.tokens, voc) || undefined, text: String(m?.text ?? '').trim().slice(0, 200) || undefined })).filter(m => m.tool),
            })).filter(a => a.picture || a.rect)
            : undefined,
        open: (Array.isArray(n.open) ? n.open : []).slice(0, 6).map(t => place(t, voc)).filter(Boolean),
        size: size(n.size),
        counts: counts(n.counts),
        before: (Array.isArray(n.before) ? n.before : []).slice(-60).map(p => press(p, voc)),
    }),
};
// null: not a kind of note there is
export function clean(note, voc) {
    if (!note || typeof note !== 'object' || !Object.hasOwn(NOTE, String(note.k))) return null;
    return { k: note.k, ...some(NOTE[note.k](note, voc)) };
}
