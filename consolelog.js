// consolelog.js — the rules of the console (Batch 60), without a page: what belongs together, how serious it is, what it
// means, how to find it. consoleview.js draws it, in the launcher and in the console of the SillyTavern window.
// A plain script (globalThis.StConsoleLog), so both pages can load it from a file and the unit tests can import it.
//
// A line: { at: milliseconds, src: 'app' | 'out' | 'err', text }. out and err are what SillyTavern's server prints
// (console.log and console.warn/error), app is this app. Lines of an AI app are texts "[12:00:01] …".
// An entry: { id, at, src, lines, kind: '' | 'req' | 'res' | 'dump', level: '' | 'err' | 'warn' | 'ok', count, … }.
// SillyTavern prints every request with the whole chat in it, over hundreds of lines: that is one entry.
(() => {
    const T_ = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m) : s);
    const MAX_LINES = 6000, MAX_TEXT = 20000; // (what is kept; one line can be a picture of several MB)
    const GAP = 3000;                          // ms: what comes later than that belongs to nothing before it

    // ---- What belongs together ----
    const OPENS = /[[{(]\s*$/, INSIDE = /^\s+\S/, CLOSES = /^[\]})]+[\s,;)]*$|^[\]}]\s*[,)]?\s*\S{0,40}$/;
    const REQ = /^(?:(.{0,40}?)\s+)?(?:request(?: body)?|payload)\s*:?\s*[[{]?\s*$/i, RES = /^(?:(.{0,40}?)\s+)?(?:response|output)\s*:?\s*[[{]?\s*$/i;
    const HAS_CHAT = /^\s{1,6}['"]?(?:messages|contents|prompt|input|max_context_length|sampler_order)['"]?\s*:/;

    // ---- How serious ----
    const NONE = /\b(?:0|no|without) (?:errors?|vulnerabilities|warnings?|problems)\b/gi;
    const BAD = /\b(?:error|errors|exception|failed|fails|failure|cannot|can't|could not|couldn't|refused|denied|unauthorized|forbidden|not found|crashed|E(?:ACCES|PERM|NOENT|BUSY|ADDRINUSE|CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|NOSPC|AI_AGAIN|INVAL|MFILE|PIPE))\b/, BAD_ANY = /\b(?:\w*error|exception|failed|refused|cannot|could not|unauthorized|forbidden)\b/i;
    const WARN = /\bwarn(?:ing)?\b|deprecat/i, OK = /\b(?:complete|completed|finished|listening|up to date|loaded|restored|ready|installed)\b/i;
    function levelOf(src, text) {
        if (text.includes('/api/desktop-is-this-read-only')) return ''; // (this app asks that on purpose, and the refusal is the answer)
        const t = text.slice(0, 400).replace(NONE, '');
        if (/^\s*(?:ERROR|ERR!|npm error)\b/.test(t)) return 'err';
        if (/^\s*WARN(?:ING)?\b|^npm warn\b/i.test(t)) return 'warn';
        if (BAD.test(t) || BAD_ANY.test(t)) return 'err';
        if (WARN.test(t) || src === 'err') return 'warn'; // (console.warn: the server says so itself)
        return OK.test(t) ? 'ok' : '';
    }

    // ---- What a request says ----
    const first = (lines, re) => { for (const l of lines) { const m = re.exec(l); if (m) return m[1]; } return ''; };
    const value = (lines, ...names) => first(lines, new RegExp(`^\\s{1,4}['"]?(?:${names.join('|')})['"]?:\\s*['"]?([^'",]+?)['"]?,?\\s*$`));
    const anywhere = (lines, ...names) => first(lines, new RegExp(`\\b['"]?(?:${names.join('|')})['"]?:\\s*['"]?([\\w.:/@-]+)`));
    function factsOf(e) {
        const l = e.lines, num = s => (s && Number.isFinite(Number(s)) ? Number(s) : null);
        if (e.kind === 'req') {
            let messages = 0;
            for (const x of l) { messages += (x.match(/\brole['"]?:\s*['"]/g) || []).length; const more = /^\s{4,}\.\.\. (\d+) more items?/.exec(x); if (more) messages += Number(more[1]); }
            return { model: value(l, 'model', 'model_id') || first(l, /^\s{1,4}['"]?model['"]?:\s*['"]([^'"]+)['"]/), messages, temperature: num(value(l, 'temperature', 'temp')), most: num(value(l, 'max_tokens', 'max_completion_tokens', 'max_output_tokens', 'maxOutputTokens', 'max_length', 'n_predict')), stream: value(l, 'stream') === 'true' };
        }
        return { sent: num(anywhere(l, 'prompt_tokens', 'input_tokens', 'promptTokenCount')), got: num(anywhere(l, 'completion_tokens', 'output_tokens', 'candidatesTokenCount')), end: anywhere(l, 'finish_reason', 'stop_reason', 'finishReason') };
    }

    // The entries, filled line by line. add() gives { added, changed }: what has to be drawn, and dropped: what went.
    function createLog() {
        let entries = [], total = 0, ids = 0, waiting = null; // waiting: the request whose answer has not come yet
        const open = new Map(); // src → the entry its next line may belong to
        const kindOf = e => {
            const head = e.lines[0].trim(), dump = OPENS.test(head) || e.lines.length > 1;
            if (!dump) return '';
            if (REQ.test(head) || (e.lines.length > 1 && /^\S/.test(e.lines[0]) && e.lines.slice(0, 60).some(x => HAS_CHAT.test(x)))) return 'req';
            return RES.test(head) ? 'res' : OPENS.test(head) ? 'dump' : '';
        };
        function add(more) {
            const added = [], changed = new Set();
            for (const raw of [].concat(more)) {
                const line = read(raw), text = line.text.length > MAX_TEXT ? `${line.text.slice(0, MAX_TEXT)} …` : line.text, was = open.get(line.src);
                total++;
                const near = was && line.at - was.last < GAP;
                if (near && (INSIDE.test(text) || (was.deep && CLOSES.test(text)))) {
                    was.lines.push(text); was.last = line.at; was.low = null; was.facts = null;
                    if (was.deep && !INSIDE.test(text)) was.deep = false; // (its last bracket)
                    const kind = was.kind; was.kind = kind === 'req' || kind === 'res' ? kind : kindOf(was);
                    if (was.kind === 'req' && kind !== 'req') waiting = was;
                    if (was.kind && was.src !== 'err') was.level = '';
                    changed.add(was); continue;
                }
                const last = entries.at(-1);
                if (last && last.src === line.src && last.lines.length === 1 && last.lines[0] === text && !last.deep) { last.count++; last.at = last.last = line.at; changed.add(last); continue; }
                const e = { id: ++ids, at: line.at, time: line.time, last: line.at, src: line.src, lines: [text], count: 1, deep: OPENS.test(text), kind: '', level: '', took: null, low: null, facts: null };
                e.kind = kindOf(e); e.level = (e.kind && e.src !== 'err') ? '' : levelOf(line.src, text);
                if (e.kind === 'req') waiting = e;
                // The answer is there: how long it took is worth knowing.
                if (waiting && waiting !== e && (e.kind === 'res' || /^(?:Streaming request (?:finished|aborted)|Generation failed)/i.test(text.trim()))) { waiting.took = Math.max(0, e.at - waiting.at); changed.add(waiting); waiting = null; }
                open.set(line.src, e); entries.push(e); added.push(e);
            }
            let dropped = [];
            if (total > MAX_LINES) { let n = 0; while (total > MAX_LINES * 0.9 && n < entries.length - 1) { total -= Math.max(entries[n].lines.length, 1) + entries[n].count - 1; n++; } dropped = entries.splice(0, n); }
            for (const e of added) changed.delete(e);
            return { added, changed: [...changed], dropped };
        }
        return {
            add, all: () => entries, get: id => entries.find(e => e.id === id),
            clear() { entries = []; total = 0; open.clear(); waiting = null; },
            counts() { const n = { all: entries.length, problems: 0, ai: 0, app: 0 }; for (const e of entries) for (const k of ['problems', 'ai', 'app']) if (fits(e, k)) n[k]++; return n; },
        };
    }
    // A line as main.js sends it, or a text "[12:00:01] …" (an AI app's log).
    function read(raw) {
        if (typeof raw !== 'string') return { at: Number(raw.at) || Date.now(), src: ['app', 'out', 'err'].includes(raw.src) ? raw.src : 'app', text: String(raw.text ?? '') };
        const m = /^\[([^\]]{4,14})\] ?([\s\S]*)$/.exec(raw);
        return { at: Date.now(), time: m && /\d:\d\d/.test(m[1]) ? m[1] : undefined, src: 'app', text: m && /\d:\d\d/.test(m[1]) ? m[2] : raw };
    }

    // ---- Which are shown ----
    const fits = (e, filter) => (filter === 'problems' ? e.level === 'err' || e.level === 'warn' : filter === 'ai' ? e.kind === 'req' || e.kind === 'res' || /^(?:Streaming request|Generation|Sending request to)\b/i.test(e.lines[0].trim()) : filter === 'app' ? e.src === 'app' : true);
    const lower = e => (e.low ??= e.lines.join('\n').toLowerCase());
    // Where an arrow leads: list = the requests that are shown, oldest first, [{ id, top }] with top counted from the upper edge
    // of the view; by: -1 up, 1 down. stop: the one it led to last, as long as it can be seen. null: no more that way.
    function nextStop(list, by, { stop = 0, end = false, height = 0 } = {}) {
        const i = list.findIndex(r => r.id === stop && r.top > -4 && r.top < height);
        if (i >= 0) return list[i + by] || null;
        if (by < 0) return (end ? list.at(-1) : list.findLast(r => r.top < -3)) || null;
        return end ? null : list.find(r => r.top > 3) || null;
    }
    // Every word somewhere in it; "in quotes" as it stands.
    const wordsOf = q => [...String(q ?? '').toLowerCase().matchAll(/"([^"]+)"|(\S+)/g)].map(m => m[1] || m[2]).filter(Boolean);
    const has = (e, words) => !words.length || words.every(w => lower(e).includes(w));
    // [from, to][] of the words in a text, in their order, none over another
    function hits(text, words) {
        const low = text.toLowerCase(), out = [];
        for (const w of words) for (let i = low.indexOf(w); i >= 0 && out.length < 2000; i = low.indexOf(w, i + w.length)) out.push([i, i + w.length]);
        out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
        const clean = []; for (const h of out) if (!clean.length || h[0] >= clean.at(-1)[1]) clean.push(h);
        return clean;
    }

    // ---- One line for an entry ----
    const strip = s => s.replace(/^\s*\[stderr\]\s?/, '');
    function title(e, t = T_, lang) {
        const head = strip(e.lines[0]), n = x => Number(x).toLocaleString(lang), facts = [];
        if (e.kind === 'req') {
            const f = (e.facts ??= factsOf(e)), who = (REQ.exec(head.trim())?.[1] || '').trim();
            if (f.model) facts.push(f.model);
            if (f.messages) facts.push(t('{n} message|{n} messages', { n: f.messages }));
            if (f.temperature !== null) facts.push(t('temperature {value}', { value: f.temperature }));
            if (f.most) facts.push(t('at most {count} tokens', { count: n(f.most) }));
            if (e.took !== null) facts.push(t('took {seconds} s', { seconds: n(Math.round(e.took / 100) / 10) }));
            return { text: who && !/^chat completion$/i.test(who) ? t('Request to the AI ({name})', { name: who }) : t('Request to the AI'), facts };
        }
        if (e.kind === 'res') {
            const f = (e.facts ??= factsOf(e));
            if (f.sent) facts.push(t('{count} tokens sent', { count: n(f.sent) }));
            if (f.got) facts.push(t('{count} tokens received', { count: n(f.got) }));
            if (f.end) facts.push(t('ended with: {reason}', { reason: f.end }));
            return { text: t('Reply of the AI'), facts };
        }
        return { text: e.kind === 'dump' ? head.replace(/(\S)\s*[[{(]\s*$/, '$1') : head, facts };
    }

    // ---- In plain words: what it means and what helps ----
    // Only for problems. The first that fits; the surest ones come first.
    const N = s => s; // (marks a text for the translations)
    const MEANS = [
        [/EADDRINUSE|address already in use/i, N('Another program already uses this port, often a second SillyTavern. Close it, or choose another port in Settings → Server.')],
        [/CONSUMER_SUSPENDED|account.{0,20}(?:suspended|disabled|banned)/i, N('The provider has closed or paused this account. Its website says why.')],
        [/insufficient.{0,12}(?:quota|balance|credit|funds)|(?<![:\d.])402(?![:\d])|payment required|exceeded your current quota/i, N('Your credit at this AI provider is used up. Add some there, or choose another connection.')],
        [/API key is missing|key is missing|No API key/i, N('No API key is saved for this connection. Enter it in SillyTavern under AI → Connection.')],
        [/(?<![:\d.])401(?![:\d])|unauthorized|invalid.{0,12}api.?key|incorrect api key|authentication (?:failed|error)/i, N('The AI provider does not accept your API key. Check it in SillyTavern under AI → Connection, or make a new one on the provider\'s website.')],
        [/context.{0,20}(?:length|window|size).{0,30}(?:exceed|too|maximum)|maximum context|prompt is too long|too many (?:input )?tokens|(?<![:\d.])413(?![:\d])/i, N('The chat is longer than this model can read. Lower Context Size in the preset, or choose a model with a larger context.')],
        [/(?<![:\d.])429(?![:\d])|too many requests|rate.?limit/i, N('Too many requests in a short time, or the model is busy. Wait a minute and try again.')],
        [/(?:model|deployment).{0,60}(?:not found|does not exist|not available|no longer)|no endpoints found/i, N('The provider does not have this model (any more). Choose another one in SillyTavern under AI → Connection.')],
        [/content.?(?:filter|policy)|safety|PROHIBITED_CONTENT|flagged|moderation/i, N('The provider\'s filter stopped this. Another model or provider may allow it.')],
        [/(?:returned error|status(?: code)?|HTTP)[ :]*(?:400)\b|\b400 Bad Request|bad request/i, N('The provider did not understand the request, often because this model does not know one of the settings. The lines below usually name it.')],
        [/(?:error|status|HTTP|returned)[^\n]{0,24}(?<![:\d.])5(?:0[0-4]|2[0-9])(?![:\d])|overloaded|bad gateway|service unavailable|internal server error/i, N('The provider has a problem right now, not you. Try again in a while.')],
        [/Forbidden: Connection attempt from/i, N('Another device tried to open SillyTavern and was refused. If it is yours, turn on phone access in Settings.')],
        [/ENOTFOUND|EAI_AGAIN|getaddrinfo/i, N('The address was not found. Check your internet connection, or the address of the API.')],
        [/ECONNREFUSED/i, N('Nothing answers at that address. If the AI runs on your PC (KoboldCpp, Ollama, …), start it first.')],
        [/ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|timed? ?out/i, N('The other side did not answer in time. Try again, and check your internet connection.')],
        [/ECONNRESET|socket hang up|other side closed|UND_ERR_SOCKET|fetch failed/i, N('The connection broke off. Usually trying again helps.')],
        [/CERT_|self.signed certificate|unable to verify the first certificate/i, N('The secure connection could not be checked. An antivirus or proxy that looks into connections is a common cause.')],
        [/ENOSPC|no space left/i, N('The drive is full. Free some space: SillyTavern cannot save until then.')],
        [/EBUSY|resource busy or locked/i, N('Another program holds this file, often an antivirus or a cloud backup. Close it and try again.')],
        [/EPERM|EACCES|operation not permitted|permission denied/i, N('Windows does not let the app write there. Check that the folder is not read-only and that no antivirus protects it.')],
        [/heap out of memory|Allocation failed/i, N('The server ran out of memory, often because of a very long chat or too many extensions.')],
        [/Cannot find (?:package|module)|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND/i, N('Some of SillyTavern\'s files are missing. Tools → Install missing dependencies brings them back.')],
        [/Invalid CSRF token/i, N('The page is older than the server. Reload SillyTavern with F5.')],
        [/Unexpected token.{0,60}JSON|Unexpected end of JSON input|is not valid JSON/i, N('A file or an answer was cut off or damaged. If it happens at every start, restore a backup.')],
        [/DeprecationWarning|deprecated/i, N('Only a note for developers. You can ignore it.')],
    ];
    function meaning(e, t = T_) {
        if (e.level !== 'err' && e.level !== 'warn') return '';
        const text = e.lines.slice(0, 40).join('\n').slice(0, 6000), hit = MEANS.find(([re]) => re.test(text));
        return hit ? t(hit[1]) : '';
    }

    // ---- As text (copying) ----
    const timeOf = e => e.time ?? new Date(e.at).toLocaleTimeString('en-GB'); // (always as wide, like the AI apps' lines)
    const asText = (e, lang) => `[${timeOf(e, lang)}] ${e.lines.join('\n')}${e.count > 1 ? ` (×${e.count})` : ''}`;

    // ---- The colours ----
    // What can be coloured → the token of the theme it has by itself
    const COLOURS = { err: 'var(--bad)', warn: 'var(--warn)', ok: 'var(--good)', ai: 'color-mix(in srgb, #5fa0ff 65%, var(--text))', app: 'var(--title)', text: 'var(--text)', time: 'var(--muted)', found: 'var(--warn)' };
    const SETS = {
        theme: {},
        classic: { err: '#ff6b6b', warn: '#ffd866', ok: '#7bd88f', ai: '#5fd7ff', app: '#ffffff', text: '#cccccc', time: '#8a8a8a', found: '#ffd866' },
        soft: { err: '#e8a0a0', warn: '#e6cf9c', ok: '#a9cfa4', ai: '#a7bfe8', app: '#d9d3e8', text: '#c9c7d1', time: '#8d8b99', found: '#f0c674' },
        green: { err: '#ff8f6b', warn: '#e8ff6b', ok: '#8fff8f', ai: '#6bffd0', app: '#d6ffd6', text: '#4ee44e', time: '#2f9e2f', found: '#e8ff6b' },
        contrast: { err: '#ff5c5c', warn: '#ffe14d', ok: '#5cff7a', ai: '#5cc8ff', app: '#ffffff', text: '#ffffff', time: '#c8c8c8', found: '#ffe14d' },
    };
    const HEX = /^#[0-9a-f]{6}$/i;
    const cleanColours = c => Object.fromEntries(Object.keys(COLOURS).filter(k => HEX.test(c?.[k] || '')).map(k => [k, c[k].toLowerCase()]));
    const setOf = c => { const j = JSON.stringify(cleanColours(c)); return Object.keys(SETS).find(k => JSON.stringify(cleanColours(SETS[k])) === j) || 'own'; };
    const cssOf = c => { const own = cleanColours(c); return Object.fromEntries(Object.keys(COLOURS).map(k => [`--log-${k}`, own[k] || COLOURS[k]])); };

    globalThis.StConsoleLog = { createLog, read, fits, wordsOf, has, hits, nextStop, title, meaning, timeOf, asText, COLOURS, SETS, cleanColours, setOf, cssOf, MEANS, MAX_LINES };
})();
