// Co-pilot: the regexes of a preset. SillyTavern keeps them in the preset
// (extensions.regex_scripts) and runs them from top to bottom over the replies.
// The co-pilot proposes one or changes one; what it writes is checked here, and
// tried on the open chat, so that the card can show a bit of a reply before and
// after. Never a new one that changes the messages for good. Pure: texts come from the page.
'use strict';
const vm = require('vm');

const WHERE = ['screen', 'ai', 'both'];
const LOOK = 50;    // the newest replies it is tried on
const LIMIT = 400;  // ms for all of them: a pattern can take forever on the wrong text
const MAX = { title: 100, pattern: 5000, replacement: 20000, example: 5000 };

// screen: only what is shown; ai: only what is sent; both; chat: the message itself, for good.
const kindOf = s => (s?.markdownOnly ? (s.promptOnly ? 'both' : 'screen') : s?.promptOnly ? 'ai' : 'chat');
// (JSON makes a backspace of \b, and SillyTavern reads the pattern as one line)
const written = pattern => { const s = String(pattern ?? '').replace(/\u0008/g, '\\b').replace(/\r?\n/g, '\\n').replace(/\t/g, '\\t').trim(); return !s || /^\/.+\/[a-z]*$/i.test(s) ? s : `/${s}/g`; };
// As SillyTavern reads the field (its regexFromString). null: not a regex.
function readFind(find) {
    try {
        const m = String(find).match(/(\/?)(.+)\1([a-z]*)/i);
        return m[3] && !/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(m[3]) ? new RegExp(String(find)) : new RegExp(m[2], m[3]);
    } catch { return null; }
}

function set(s, p) {
    const n = { ...s };
    if (p.title !== undefined) n.scriptName = p.title.trim();
    if (p.pattern !== undefined) n.findRegex = written(p.pattern);
    if (p.replacement !== undefined) n.replaceString = p.replacement;
    if (p.enabled !== undefined) n.disabled = !p.enabled;
    if (p.where !== undefined) {
        n.markdownOnly = p.where !== 'ai';
        n.promptOnly = p.where !== 'screen';
        // ("only in the last replies" is for what is sent)
        if (p.where !== 'ai' && kindOf(s) === 'ai') n.minDepth = null;
    }
    // (SillyTavern counts messages, the user's too: a reply and what stands before it are two)
    if (p.last !== undefined) n.minDepth = p.last * 2;
    return n;
}
const make = (p, id) => set({ id, scriptName: '', findRegex: '', replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: false, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null }, p);
const change = (old, p) => set(old, p);

// What would load something from outside or run something. A card or a chat can
// ask the model for it, and such a picture's address could carry the chat away.
const decoded = t => t.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff))).replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Math.min(Number(d), 0x10ffff)))
    .replace(/&colon;/gi, ':').replace(/&sol;/gi, '/').replace(/&bsol;/gi, '\\').replace(/&(tab|newline);/gi, '').replace(/&lpar;/gi, '(').replace(/\s{2,}/g, ' ');
const OUTSIDE = [/https?\s*:[^\s"'<>)]*/gi, /[\\/]\s*[\\/][^\s"'<>)]*/g, /(?:^|[\s"'/])(?:src|srcset|href|xlink:href|poster|background|action|formaction|data)\s*=\s*(?!["']?\s*(?:data:image\/|#))["']?[^"'>]*/gi, /url\s*\(\s*["']?(?!\s*data:image\/)[^)]*/gi, /@import[^;<]*/gi, /\]\s*\((?!\s*#)[^)]*/g];
const CODE = [/<\s*\/?\s*(?:script|iframe|object|embed|link|meta|base|form|frame|applet)\b[^>]*/gi, /(?:^|[\s"'/])on[a-z]+\s*=[^>]*/gi, /(?:java|vb)script\s*:[^"'>]*/gi];
const RUNS = [...CODE, /\\[0-9a-f]{1,6}/gi];
// (SillyTavern puts in the groups, then the macros: each may come to nothing, and the pieces around it join)
const GROUP = /\$(?:\d+|<[^>]+>)/g, MACRO = /{{\s*(?:match|user|char)\s*}}/gi;
const joined = t => t.replace(GROUP, '').replace(MACRO, '').replace(/<(?:USER|BOT|CHAR|GROUP|CHARIFNOTGROUP)>/gi, '');
// (a group as the name of a tag or of an attribute, not inside quotes)
const NAMES = [/<\s*\/?\s*\$(?:\d|<)[^>]*/g, /<[a-z][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*?\$(?:\d|<)[^>]*/gi];
function brings(text, old = '') {
    text = String(text); old = String(old);
    const pairs = [[decoded(text), decoded(old)], [decoded(joined(text)), decoded(joined(old))]], any = (list, l = pairs) => l.some(([t, was]) => list.some(re => (t.match(re) || []).some(m => !was.includes(m))));
    if (any(RUNS)) return 'run something';
    if (any(OUTSIDE)) return 'load something from the internet or link to it';
    if (any(NAMES, pairs.slice(0, 1))) return 'make the name of a tag or attribute from a group: only text and quoted values';
    const other = text.replace(GROUP, '').replace(MACRO, '').match(/{{[\s\S]*?(?:}}|$)/g)?.find(m => !old.includes(m));
    return other ? `use other macros than {{user}}, {{char}} and {{match}} (${other.slice(0, 60)})` : '';
}

// What is wrong with it (null: nothing), before it is tried. old: the regex an edit
// changes ('unseen': not looked up yet, so only what can be told without it).
const SLOW = 'its "pattern" takes too long on some texts (nested repeats like (a+)+ do that): write a simpler one';
const noRegex = s => `its "pattern" isn't a regex JavaScript understands: ${JSON.stringify(s.findRegex.slice(0, 200))}`;
function problem(p, old = null) {
    for (const k of Object.keys(MAX)) if (p[k] !== undefined && (typeof p[k] !== 'string' || p[k].length > MAX[k])) return `"${k}" must be text of at most ${MAX[k]} characters`;
    if (!old || p.title !== undefined) if (!String(p.title ?? '').trim()) return 'it needs a short "title"';
    if ((!old || p.where !== undefined) && !WHERE.includes(p.where)) return `"where" must be one of ${WHERE.join(', ')}`;
    if ((!old || p.pattern !== undefined) && !String(p.pattern ?? '').trim()) return 'it needs a "pattern"';
    if (old && !['title', 'pattern', 'replacement', 'where', 'last', 'enabled'].some(k => p[k] !== undefined)) return 'it changes nothing: give what should be different ("title", "pattern", "replacement", "where", "last" or "enabled")';
    if (p.last !== undefined && !(Number.isInteger(p.last) && p.last >= 1 && p.last <= 500)) return '"last" must be a whole number, 1 or more';
    const s = old && old !== 'unseen' ? change(old, p) : make(p, '');
    if (old === 'unseen') return p.pattern !== undefined && !readFind(s.findRegex) ? noRegex(s) : null;
    if (p.last !== undefined && kindOf(s) !== 'ai') return '"last" works only with "where": "ai"';
    if (old && JSON.stringify(s) === JSON.stringify(old)) return 'it is already like that, so nothing would change';
    if ((p.pattern !== undefined || p.replacement !== undefined) && !s.substituteRegex) {
        const re = readFind(s.findRegex);
        if (!re) return noRegex(s);
        const seen = within(LIMIT, () => ({ between: re.global && [...'\u0001\u0002'.matchAll(re)].some(x => !x[0] && x.index === 1), groups: new RegExp(`${re.source}|`, re.flags).exec('').length - 1 }));
        if (!seen) return SLOW;
        if (seen.value.between) return 'its "pattern" also fits between any two letters, so the replacement would come everywhere';
        const most = Math.max(0, ...[...s.replaceString.matchAll(/\$(\d+)/g)].map(m => Number(m[1])));
        const { groups } = seen.value;
        if (most > groups) return `its "replacement" uses $${most}, but the pattern has ${groups} group${groups === 1 ? '' : 's'} in ( )`;
    }
    if (p.replacement !== undefined && old && p.replacement !== old.replaceString && CODE.some(re => decoded(joined(String(old.replaceString ?? ''))).match(re) || decoded(String(old.replaceString ?? '')).match(re))) return 'its replacement runs code, so only the user can change it (in the prompt editor, "All regexes")';
    const bad = p.replacement === undefined ? '' : brings(p.replacement, old?.replaceString);
    return bad ? `its "replacement" may not ${bad}: use plain HTML and CSS only` : null;
}

// One regex on a text, as SillyTavern's runRegexScript does it (macros stay as they are).
function runOne(s, text, hit = null) {
    const re = s.findRegex && readFind(s.findRegex);
    if (!re || !text) return text;
    return text.replace(re, (...args) => {
        const out = String(s.replaceString ?? '').replace(/{{match}}/gi, '$0').replace(/\$(\d+)|\$<([^>]+)>/g, (_, num, name) => {
            const groups = args[args.length - 1];
            let got = num ? args[Number(num)] : groups && typeof groups === 'object' && groups[name];
            if (!got) return '';
            for (const t of s.trimStrings || []) got = got.replaceAll(t, '');
            return got;
        });
        hit?.(args[0], out);
        return out;
    });
}
// Work with patterns somebody wrote, given up after ms. → { value } or null.
const box = { run: null };
let context = null, script = null;
function within(ms, run) {
    context ??= vm.createContext(box);
    script ??= new vm.Script('run()');
    box.run = run;
    try { return { value: script.runInContext(context, { timeout: Math.max(1, Math.round(ms)) }) }; } catch (e) { if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return null; throw e; } finally { box.run = null; }
}

// What it does to the open chat. messages: { text, isUser, isSystem }, oldest first;
// example: a made-up reply for when none has it yet; earlier: the regexes that run
// before it; old: the regex as it was. → { before, after, found, of, from, was?,
// wide?, blocked? }, { untried } or { problem }.
function tryOut(s, messages, { example = '', earlier = [], old = null, ms = LIMIT } = {}) {
    const untried = s.substituteRegex || !(s.placement || []).includes(2);
    const texts = messages.filter(m => !m.isSystem && (untried || !m.isUser)).slice(-LOOK).reverse().map(m => String(m.text ?? ''));
    const start = Date.now(), left = () => ms - (Date.now() - start);
    const first = (r, text) => { let it = null, n = 0; const out = runOne(r, text, (a, b) => { n++; if (!it && (a || b)) it = [a, b]; }); return n && it ? { before: it[0], after: it[1], out, text } : null; };
    const got = within(ms, () => {
        const hits = texts.map(t => first(s, t)), chat = hits.find(Boolean), it = chat || (example ? first(s, String(example)) : null);
        // (a reply that was cut off: the pattern must come to an end there too)
        if (it) for (const t of [it.before.slice(0, -1), it.before.slice(0, -1).repeat(3)]) first(s, t);
        return { it, chat: !!chat, found: hits.filter(Boolean).length, wide: hits.some(h => h && h.text.length > 80 && h.out.trim().length < h.text.length * 0.1) };
    });
    if (!got) return { problem: SLOW };
    if (untried) return { untried: true };
    const { it, chat, found, wide } = got.value;
    if (!it) return { problem: `its "pattern" finds nothing in the newest replies${example ? ' and nothing in your "example"' : ''}: look at how they write it (read_messages), or, when no reply has it yet, give as "example" a short made-up reply that has it` };
    const out = { before: it.before, after: it.after, found, of: texts.length, from: chat ? 'chat' : 'example' };
    const bad = brings(it.after, `${it.before}\n${old?.replaceString ?? ''}`);
    if (bad && (!old || s.replaceString !== old.replaceString)) return { problem: `what it makes of a reply may not ${bad}` };
    if (wide) out.wide = true;
    if (old) { const was = within(left(), () => runOne({ ...old, disabled: false }, it.before)); if (was) out.was = was.value; }
    // An earlier one of the same kind that takes it away first.
    const same = r => r && !r.disabled && (r.placement || []).includes(2) && !r.substituteRegex && ((s.markdownOnly && r.markdownOnly) || (s.promptOnly && r.promptOnly));
    if (!s.disabled) {
        const eaten = within(left(), () => { let t = it.text; for (const r of earlier.filter(same)) { const next = runOne(r, t); if (next !== t && !first(s, next)) return String(r.scriptName || 'without a name'); t = next; } return ''; });
        if (eaten?.value) out.blocked = eaten.value;
    }
    return out;
}

// The prompt that asks for the format a pattern starts with (<status>, [Weather:), when just one does. Models often
// forget to name it, and then the regex would stay behind when the prompt is moved or deleted.
function goesWith(pattern, prompts) {
    const s = written(pattern).replace(/^\/|\/[a-z]*$/gi, '').replace(/^(?:\\[snrtb][*+?]*)+/, ''), literal = /(?:\\([^a-z0-9])|([^\\^$.*+?()[\]{}|]))(?![*+?{])/iy;
    let start = '';
    for (let m; (m = literal.exec(s));) start += m[1] ?? m[2];
    if (start.length < 4 || !/[^\w\s]/.test(start)) return null;
    const named = (prompts || []).filter(p => p && !p.marker && String(p.content ?? '').toLowerCase().includes(start.toLowerCase()));
    return named.length === 1 ? named[0].identifier ?? null : null;
}

// For the model: their names, or whole the ones a word is in.
function lines(scripts, links, word) {
    const all = /^(all|\*)?$/i.test(String(word ?? '').trim()), q = String(word ?? '').trim().toLowerCase();
    return (scripts || []).filter(s => s && (all || [s.id, s.scriptName, s.findRegex, s.replaceString].some(v => String(v ?? '').toLowerCase().includes(q)))).map(s => {
        const kind = kindOf(s), to = Object.hasOwn(links || {}, s.id) ? links[s.id] : [];
        const head = `id ${s.id} ${JSON.stringify(String(s.scriptName ?? ''))} ${s.disabled ? 'off' : 'on'}, ${kind}${kind === 'chat' ? ' (changes the messages for good)' : ''}${Number(s.minDepth) > 0 ? `, leaves the newest ${s.minDepth} messages alone` : ''}${to?.length ? `, goes with prompt ${to.join(', ')}` : ''}`;
        return all ? head : `${head}\npattern: ${s.findRegex ?? ''}\nreplacement: ${s.replaceString ?? ''}`;
    });
}

module.exports = { WHERE, LOOK, kindOf, make, change, problem, tryOut, goesWith, lines };
