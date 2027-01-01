// Co-pilot: helpers every kind of change uses (cards, lorebooks, chats,
// personas, presets).
'use strict';
const R = require('./replace.cjs');
const fs = require('fs');
const crypto = require('crypto');

const MAX_TEXT = 100000, MAX_LIST = 200, MAX_ITEM = 2000;
// SillyTavern's merge route deletes a field given this value.
const UNSET = '__@@UNSET@@__';
// Windows device names, with or without an extension.
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
// Characters a file name can't have, and invisible ones (control and format
// characters: SillyTavern's file name cleaning drops some of them, and they
// let a name look like another one).
const BAD_NAME = /[\p{Cc}\p{Cf}\\/:*?"<>|]/u;

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const hashNow = file => (fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null);
const fold = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const copy = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function checkValue(kind, v) {
    if (kind === 'text') return typeof v === 'string' && v.length <= MAX_TEXT && v !== UNSET ? null : `must be text (at most ${MAX_TEXT} characters)`;
    if (kind === 'list') return Array.isArray(v) && v.length <= MAX_LIST && v.every(x => typeof x === 'string' && x.length <= MAX_ITEM && x !== UNSET) ? null : `must be a list of short texts (at most ${MAX_LIST})`;
    if (kind === 'bool') return typeof v === 'boolean' ? null : 'must be true or false';
    if (kind === 'int') return Number.isInteger(v) && v >= 0 && v <= 100000 ? null : 'must be a whole number, 0 or more';
    return 'has an unknown kind';
}

// find/replace (find must appear exactly once, as typed) or set.
function edited(current, p, kind) {
    if ('set' in p) {
        const bad = checkValue(kind, p.set);
        return bad ? { error: `The new value ${bad}.` } : { value: p.set };
    }
    if (kind !== 'text') return { error: 'That field can only be changed with "set".' };
    const hay = String(current ?? '');
    // (every whole word of it: a name in a card)
    if (p.every) {
        const { text, hits } = R.swap(hay, p), bad = checkValue('text', text);
        return !hits.length ? { error: 'Can\'t apply: the text to replace isn\'t there (it changed, or was quoted wrong).' } : bad ? { error: `The result ${bad}.` } : { value: text };
    }
    const n = p.find ? hay.split(p.find).length - 1 : 0;
    if (n === 0) return { error: 'Can\'t apply: the text to replace isn\'t there (it changed, or was quoted wrong).' };
    if (n > 1) return { error: `Can't apply: the text to replace appears ${n} times, so it's not clear which one is meant.` };
    const value = hay.replace(p.find, () => p.replace);
    const bad = checkValue('text', value);
    return bad ? { error: `The result ${bad}.` } : { value };
}

// "find" checked when the reply arrives, against the text it is about. The
// same passage as the model was shown it is put right, and "replace" with it:
// with escapes it added (\" and \n written out), with the two spaces our
// message list puts in front of a message's later lines, with our broken tags
// ("<\data>"), with plain line breaks where the text has Windows ones.
// → { p } or { p, problem }.
const unescape = t => t.replace(/\\n/g, '\n').replace(/\\(["\\])/g, '$1');
const deindent = t => t.replace(/\n {2}/g, '\n');
function fitFind(current, p) {
    // A list: the found items are replaced where they stand (none named: added).
    if (Array.isArray(p.find) && Array.isArray(current)) {
        const { find, replace, ...rest } = p;
        // (the list itself isn't quoted: this text goes back outside any block)
        if (!find.every(x => current.includes(x))) return { p, problem: 'what it wants to replace is not all in the list as it is now: look it up, or give the whole new list as "set"' };
        if (same(find, replace)) return { p, problem: 'its "find" and "replace" are the same, so nothing would change' };
        const at = find.length ? Math.min(...find.map(x => current.indexOf(x))) : current.length;
        const kept = current.map((x, i) => (find.includes(x) ? null : { x, i })).filter(Boolean);
        return { p: { ...rest, set: [...kept.filter(k => k.i < at).map(k => k.x), ...replace, ...kept.filter(k => k.i > at).map(k => k.x)] } };
    }
    if (!('find' in p) || typeof current !== 'string') return { p };
    if (p.every) return R.count(current, p) ? { p } : { p, problem: 'its "find" isn\'t in the text as a whole word: copy it as it is written there' };
    const times = f => (f ? current.split(f).length - 1 : 0);
    const n = times(p.find);
    if (n === 1) return { p };
    if (n === 0) {
        const unbreak = t => t.replace(/<\\(?=[/a-z])/gi, '<');
        const crlf = t => t.replace(/\r?\n/g, '\r\n');
        const ways = [unescape, deindent, unbreak, t => deindent(unescape(t))];
        for (const way of [...ways, ...(current.includes('\r\n') ? [crlf, ...ways.map(w => t => crlf(w(t)))] : [])]) {
            const find = way(p.find);
            if (times(find) === 1) return { p: { ...p, find, replace: way(p.replace) } };
        }
    }
    return { p, problem: n ? `its "find" appears ${n} times in the text: quote a longer passage that appears only once, or add "every": true to change them all` : 'its "find" isn\'t in the text as it is now: copy an exact passage, or use "set" for the whole new text' };
}

// A change to something that isn't there (a guessed id): what to say to the
// model. null: it is there, or it couldn't be read just now (then its card
// stays, and Apply says why). shown: what was read for the change's card;
// names: what SillyTavern lists (null: unknown); making: lorebooks and presets
// proposed but not made yet.
function missingTarget(p, shown, { names = null, making = [], others = [] } = {}) {
    const no = (list, has) => Array.isArray(list) && !has;
    const { op } = p;
    if (op === 'change_look') return shown ? shown.problem || null : 'SillyTavern\'s look couldn\'t be read';
    if (op === 'switch_extension') return shown?.problem || null;
    if (['switch_to', 'save_connection_profile', 'edit_authors_note'].includes(op)) return shown ? shown.problem || null : 'it couldn\'t be read';
    if (op === 'change_setting') return shown ? shown.problem || null : 'SillyTavern\'s settings couldn\'t be read';
    if (op === 'install_plugin') return shown ? shown.problem || null : 'what you tried last couldn\'t be read';
    if (op === 'install_extension') return shown ? shown.problem || null : 'what you tried last couldn\'t be read';
    const link = op === 'edit_card' && p.field === 'lorebook' ? p.set : op === 'create_card' ? p.fields?.lorebook : null;
    if (link && !making.includes(link) && no(names?.lorebooks, names?.lorebooks?.includes(link))) return `there is no lorebook "${link}": look it up with list_lorebooks, or propose create_lorebook first`;
    if (op === 'edit_card' && p.field === 'lorebook' && p.set && shown?.embedded) return `this card carries a lorebook of its own (${shown.embedded} entries) that the user hasn't imported yet: linking another one would replace it. Tell them to import it first (the globe button in the character panel)`;
    if (op === 'edit_card') return no(names?.characters, names?.characters?.some(c => c.avatar === p.avatar)) ? `there is no character ${p.avatar}: look it up with list_characters` : null;
    if (/_lorebook_entry$/.test(op)) {
        if (making.includes(p.book)) return null;
        if (no(names?.lorebooks, names?.lorebooks?.includes(p.book))) return `there is no lorebook "${p.book}": look it up with list_lorebooks, or propose create_lorebook first`;
        if (shown?.absent) return `the lorebook "${p.book}" has no entry ${p.uid}: look it up with read_lorebook or search_lorebook`;
        // Position 7: the text goes only where its outlet is named.
        const named = others.some(x => x.op === op && x.book === p.book && x.uid === p.uid && x.field === 'outletName' && String(x.set ?? '').trim());
        return p.field === 'position' && p.set === 7 && shown?.outlet === '' && !named ? 'position 7 (an outlet) needs an outlet name: set "outletName" too' : null;
    }
    if (op === 'replace_in_chat' && shown?.hits && !shown.hits.length && shown.total) return `${JSON.stringify(p.find.slice(0, 80))} isn't in ${p.from != null || p.to != null ? 'those messages' : 'the chat'}${p.who ? ` of the ${p.who}` : ''}${p.whole === false ? '' : ' as a whole word'}${p.case === false || p.find === p.find.toLowerCase() ? '' : ', written like that'}: search_messages shows how it is written`;
    if (/^(un)?hide_messages$/.test(op) && shown?.hits && !shown.hits.length && shown.total) return `the open chat has no such messages (the last one is ${shown.total - 1})`;
    if (op === 'delete_messages' && p.from != null && p.to - p.from + 1 > 200) return 'one change can delete at most 200 messages: split it, or hide them';
    if (op === 'edit_message') return shown?.absent ? `the open chat has no message ${p.index}: look it up with read_messages` : null;
    if (/_preset_(setting|prompt|prompts|prompt_option|regex)$/.test(op)) {
        if (making.includes(p.name)) return null;
        if (no(names?.presets, names?.presets?.includes(p.name))) return `there is no preset "${p.name}": look it up with list_presets`;
        if (shown?.problem) return shown.problem;
        if (op === 'edit_preset_regex') return shown?.absent ? `the preset "${p.name}" has no regex "${p.regex}": look it up with read_preset ("regexes": "all")` : null;
        // (its prompt may come with the same reply)
        if (op === 'add_preset_regex') return shown?.noPrompt && !others.some(x => x.op === 'add_preset_prompt' && x.name === p.name && x.prompt?.identifier === p.identifier) ? `the preset "${p.name}" has no prompt "${p.identifier}": look it up with read_preset, or leave "identifier" out` : null;
        return shown?.absent ? `the preset "${p.name}" has no prompt "${p.identifier}": look it up with read_preset` : null;
    }
    return null;
}

// Two changes that are the same one, sent twice (perhaps reworded).
function sameChange(a, b) {
    if (a.op !== b.op) return false;
    const eq = k => same(a[k], b[k]);
    switch (a.op) {
        case 'change_look': case 'install_extension': case 'install_plugin': return true; // (one look at a time, and what was tried last)
        case 'switch_extension': return eq('folder');
        case 'change_setting': return eq('setting');
        case 'switch_to': return eq('what');
        case 'save_connection_profile': case 'edit_authors_note': return true;
        case 'create_card': case 'create_lorebook': case 'create_persona': case 'create_preset': return fold(a.name) === fold(b.name);
        case 'add_lorebook_entry': return eq('book') && (same(a.entry?.content, b.entry?.content) || (!!a.entry?.comment && same(a.entry.comment, b.entry?.comment)) || (!!a.entry?.keys?.length && same(a.entry.keys, b.entry?.keys)));
        case 'add_preset_prompt': return eq('name') && same(a.prompt?.name, b.prompt?.name);
        case 'add_preset_regex': return eq('name') && eq('pattern') && eq('where');
        case 'edit_preset_regex': return eq('name') && eq('regex');
        case 'add_message': return eq('after') && eq('isUser');
        case 'reorder_preset_prompts': return eq('name');
        // (a list change was turned into "set" before it was shown)
        default: return ['avatar', 'field', 'book', 'uid', 'index', 'indexes', 'from', 'to', 'who', 'name', 'key', 'identifier', ...(Array.isArray(a.find) || Array.isArray(b.find) ? [] : ['find'])].every(eq);
    }
}

async function handleOf(api) {
    // (an old SillyTavern has no such route: one account. Any other refusal, like a
    // login that is needed, stops here: a copy of the wrong account's file helps nobody)
    let me = null;
    try { me = await api.sillytavern.request('GET', '/api/users/me'); } catch (e) { if (!/404|not found/i.test(e.message)) throw e; }
    return me?.handle && /^[a-z0-9_-]+$/i.test(me.handle) ? me.handle : 'default-user';
}

// From the journal copy on: write, then finish and check whatever happens,
// so the change (and its Undo) is never lost. verify(): null or a problem.
async function written(api, journal, change, write, verify) {
    let problem = null;
    try { await write(); } catch (e) { problem = e.message || String(e); }
    try { await api.changes.finish(journal); } catch { /* the journal still has the copy */ }
    if (!problem) { try { problem = await verify(); } catch (e) { problem = e.message || String(e); } }
    return problem ? fail(problem, { change }) : { ok: true, change };
}

const CHANGED = 'It changed since the card was shown: nothing was written. Ask the co-pilot again.';

// Apply all: an outlet gets its name before an entry is put there, and loses it
// after the entry left (each change is checked on its own). The rest stays in order.
// (a regex comes after the prompt it goes with, a word everywhere after the changes to single messages: those quote the old text)
const rank = p => (p.op === 'replace_in_chat' ? 2 : p.op === 'edit_lorebook_entry' && p.field === 'outletName' ? (String(p.set ?? '').trim() ? -1 : 1) : p.op === 'add_preset_regex' ? 1 : 0);
const inOrder = list => [...list].sort((a, b) => rank(a) - rank(b));

module.exports = { inOrder, MAX_TEXT, MAX_LIST, MAX_ITEM, UNSET, RESERVED, BAD_NAME, CHANGED, fail, same, hashNow, fold, copy, checkValue, edited, fitFind, missingTarget, sameChange, handleOf, written };
