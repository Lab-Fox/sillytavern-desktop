// Prompts in the clipboard (page/prompteditor.js): names and texts for other programs, and for another preset or tab of the same
// SillyTavern all that belongs to them: settings, on or off, versions, regexes. That part has a mark only this SillyTavern knows:
// any website can put something into the clipboard, and a regex decides what is shown in a chat. Without it, it is only text.
// bring: also for the copy dialog (page/promptmgr.js). Without a page, so the unit tests can ask it.
// Put into SillyTavern's page by pagekit.js as window.__stDesktopPromptClip.
import { Tx } from './say.js';
import { asMeant, copyLinks, copyRegexes, linksIn, placeFor, sameRegex, ties, tiesOfEach, withLinks } from './promptregex.js';
import { versionsIn } from './promptversions.js';
import { arrive, regexesOf } from './versionregex.js';

export const TYPE = 'application/x-stdesk-prompts';
const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
const copy = x => JSON.parse(JSON.stringify(x));
const listIn = ext => (Array.isArray(ext?.regex_scripts) ? ext.regex_scripts : []);
const label = p => String(p?.name ?? '').trim() || Tx('No name');

// { text, data: for our own type, n: how many }, or null: nothing to copy (what SillyTavern fills in has no text).
// text(prompt): its text, where that isn't in .content
export function toClip({ prompts, order, extensions }, ids, { mark, text = p => p.content, nameOf = label, allowed = true } = {}) {
    const listed = (order || []).filter(o => ids.includes(o.identifier)), rest = ids.filter(id => !listed.some(o => o.identifier === id)).map(identifier => ({ identifier, enabled: false })); // (rest: in the preset, not in its list)
    const all = [...listed, ...rest].map(o => ({ on: o.enabled !== false, p: prompts.find(p => p?.identifier === o.identifier) })).filter(x => x.p && !x.p.marker);
    if (!all.length) return null;
    const mine = new Set(all.map(x => x.p.identifier)), scripts = listIn(extensions), meant = asMeant(scripts, extensions), links = linksIn(extensions, scripts, prompts), seen = prompts.filter(Boolean).map(p => ({ identifier: p.identifier, marker: p.marker, content: text(p) }));
    const of = tiesOfEach(scripts, ties(scripts, seen, { links }), seen), take = scripts.map((s, i) => [meant[i], of.get(s)]).filter(([, to]) => to?.some(id => mine.has(id))).map(([s]) => s), recs = versionsIn(extensions, all.map(x => x.p));
    return {
        n: all.length, text: all.map(x => `${nameOf(x.p)}\n\n${String(text(x.p) ?? '').trim()}`).join('\n\n\n'),
        data: JSON.stringify({ v: 1, mark, allowed, prompts: all.map(x => ({ on: x.on, prompt: { ...x.p, content: String(text(x.p) ?? '') } })), versions: recs, regexes: take, links: Object.fromEntries(take.filter(s => links[s.id]).map(s => [s.id, links[s.id].filter(id => mine.has(id))])) }),
    };
}
export function readClip(data, mark) {
    let d = null;
    try { d = JSON.parse(data); } catch { return null; }
    if (!mark || !isObject(d) || d.v !== 1 || d.mark !== mark || !Array.isArray(d.prompts)) return null;
    const prompts = d.prompts.filter(x => isObject(x?.prompt) && typeof x.prompt.identifier === 'string' && x.prompt.identifier && typeof x.prompt.content === 'string' && !x.prompt.marker);
    return prompts.length ? { prompts, allowed: d.allowed === true, versions: isObject(d.versions) ? d.versions : {}, regexes: Array.isArray(d.regexes) ? d.regexes.filter(isObject) : [], links: isObject(d.links) ? d.links : {} } : null;
}

// The regexes and versions of prompts that came. went: prompt id there -> id here.
// { extensions, added: how many regexes, first: the preset had none }
export function bring({ prompts, order, extensions }, { regexes = [], links = {}, versions = {} }, went, { newId, replace = false }) {
    const was = extensions?.regex_scripts, here = asMeant(listIn(extensions), extensions), records = [...went].filter(([id]) => Object.hasOwn(versions, id)).map(([id, to]) => [to, versions[id]]);
    if (!regexes.length) return { extensions: records.length ? arrive(extensions, prompts, { records }) : extensions, added: 0, first: false };
    // (one that is only for a version here belongs to a single prompt: a second one gets its own)
    const held = new Set(records.flatMap(([, r]) => (Array.isArray(r?.list) ? r.list : []).flatMap(regexesOf))), own = replace ? [] : regexes.filter(s => held.has(s.id) && here.some(t => t && sameRegex(t, s))), c = copyRegexes(regexes.filter(s => !own.includes(s)), { prompts, order, scripts: here }, { newId, promptIds: [...went.values()], replace });
    for (const s of own) {
        const twin = { ...copy(s), id: newId() }, at = placeFor(c.scripts, ties(c.scripts, prompts, { links: linksIn(extensions, c.scripts, prompts) }), [...went.values()], order);
        c.scripts = [...c.scripts.slice(0, at), twin, ...c.scripts.slice(at)]; c.at.set(s, twin.id); c.fresh.add(twin.id); c.added++;
    }
    const had = linksIn(extensions, was, prompts), to = copyLinks(regexes, links, c, went, { prompts, scripts: c.scripts }, had), ext = c.added || JSON.stringify(to) !== JSON.stringify(had) ? withLinks({ ...(extensions || {}), regex_scripts: c.scripts }, to) : extensions;
    return { extensions: arrive(ext, prompts, { was, copied: c, records }), added: c.added, first: c.added > 0 && !was?.length };
}

const put = (order, after, more) => { const i = order.findIndex(o => o.identifier === after), at = i < 0 ? order.length : i + 1; return [...order.slice(0, at), ...more, ...order.slice(at)]; };
// { prompts, order, extensions, ids: of the new ones, regexes: how many came, first }. fixed(prompt): one SillyTavern itself has.
// quiet: the regexes come switched off (nobody allowed them where they were, and here they would run at once)
export function pastePrompts({ prompts, order, extensions }, clip, { after, newId, fixed = () => false, quiet = false }) {
    const taken = new Set(prompts.map(p => p?.identifier)), names = new Set(prompts.map(p => String(p?.name ?? '').trim())), went = new Map(), fresh = [], places = [];
    for (const { prompt: p, on } of clip.prompts) {
        const id = taken.has(p.identifier) || fixed(p) ? newId() : p.identifier;
        let name = label(p);
        if (names.has(name)) { name = `${name} (copy)`; for (let i = 2; names.has(name); i++) name = `${label(p)} (copy ${i})`; }
        taken.add(id); names.add(name); went.set(p.identifier, id); places.push({ identifier: id, enabled: on !== false });
        fresh.push({ ...copy(p), identifier: id, name, system_prompt: false, marker: false });
    }
    const all = [...prompts, ...fresh], list = put(order, after, places), r = bring({ prompts: all, order: list, extensions }, quiet ? { ...clip, regexes: clip.regexes.map(s => ({ ...s, disabled: true })) } : clip, went, { newId });
    return { prompts: all, order: list, extensions: r.extensions, ids: fresh.map(p => p.identifier), regexes: r.added, first: r.first };
}
export function pasteText({ prompts, order, extensions }, text, { after, newId }) {
    const content = String(text ?? '').replace(/\r\n?/g, '\n').trim(), id = content && newId();
    return content ? { prompts: [...prompts, { identifier: id, name: 'New prompt', role: 'system', content, system_prompt: false, marker: false }], order: put(order, after, [{ identifier: id, enabled: true }]), extensions, ids: [id], regexes: 0, first: false } : null;
}
