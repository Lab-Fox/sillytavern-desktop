// deletedchats.js — chats deleted in the list of SillyTavern+ (Batch 27): the app copies the file before SillyTavern deletes it and
// can put it back for 30 days. The copies are a journal of changes.js in <userData>/plus/deleted-chats, never in SillyTavern.
import fs from 'fs';
import path from 'path';
import { openJournal } from './changes.js';
import { t } from './i18n.js';
import { resolveChatFile } from './pluschatfind.js';

const DAYS = 30, KIND = 'plus-chat-deleted';
let journal = null, clock = () => Date.now(), logLine = () => {};

export function init(opts = {}) {
    if (opts.userData) journal = openJournal(path.join(opts.userData, 'plus', 'deleted-chats'));
    if (typeof opts.clock === 'function') clock = opts.clock;
    if (typeof opts.logLine === 'function') logLine = opts.logLine;
}
export const moved = (from, to) => journal?.moved(from, to) ?? 0;

const fail = (what, e) => { logLine(`ERROR: deleted chats, ${what}: ${e?.message || e}`); return { error: String(e?.message || e).slice(0, 200) }; };
const text = (v, max = 300) => String(v ?? '').slice(0, max);
// SillyTavern's data can be elsewhere (dataRoot in its config.yaml): a file under <folder>/data is an old one then
function dataIsHere(folder) {
    // (SillyTavern asks its environment first)
    let said = process.env.SILLYTAVERN_DATAROOT || '';
    if (!said) try { said = /^dataRoot:[ \t]*(.*)$/m.exec(fs.readFileSync(path.join(folder, 'config.yaml'), 'utf8'))?.[1] || ''; } catch { /* no config yet: its default */ }
    said = said.trim().replace(/^(["'])(.*?)\1.*$/, '$2').replace(/\s+#.*$/, '').trim();
    return !said || path.resolve(folder, said).toLowerCase() === path.resolve(folder, 'data').toLowerCase();
}
const fresh = e => e.kind === KIND && clock() - e.at < DAYS * 864e5;

// Before it is deleted. Resolves once the copy is on the disk.
export async function keep({ folder, chatRel, person, file, label, userHandle } = {}) {
    if (!journal || !folder) return { error: 'no folder' };
    if (!dataIsHere(folder)) return { error: 'the data is elsewhere' };
    const rel = resolveChatFile(folder, chatRel, userHandle);
    // (another user of SillyTavern can have a chat of the same name)
    if (!rel || !rel.startsWith(`data/${userHandle || 'default-user'}/`)) return { error: 'file not found' };
    try {
        const time = fs.statSync(path.resolve(folder, rel)).mtimeMs;
        const id = await journal.record({ folder, kind: KIND, target: { person: text(person), file: text(file), label: text(label), time }, files: [rel] });
        try { journal.prune({ days: DAYS, keep: 0 }); } catch (e) { fail('tidying up', e); }
        return { id };
    } catch (e) { return fail('copy', e); }
}
// SillyTavern should have deleted it. gone: it has
export async function done({ id } = {}) {
    try { await journal.finish(String(id)); return { ok: true, gone: !fs.existsSync(journal.get(String(id)).files[0].path) }; } catch (e) { return fail('finish', e); }
}
// A character got another file name, and its folder of chats with it.
export async function renamed({ folder, from, to } = {}) {
    const dir = f => String(f || '').replace(/\.png$/i, ''), a = dir(from), b = dir(to);
    if (!journal || !folder || !a || !b || /[\\/]|\.\./.test(a + b)) return { error: 'name' };
    let count = 0;
    try {
        for (const e of journal.list({ folder })) {
            const f = e.files[0];
            if (!fresh(e) || e.target?.person !== `char:${from}`) continue;
            await journal.retarget(e.id, { target: { ...e.target, person: `char:${to}` }, file: path.join(path.dirname(path.dirname(f.path)), b, path.basename(f.path)) });
            count++;
        }
        return { ok: true, count };
    } catch (e) { return fail('new name', e); }
}
// What can be put back for one character or group, the last deleted first: [{ id, file, label, at }]
export function list({ folder, person } = {}) {
    if (!journal || !folder) return { items: [] };
    const seen = new Set(), items = [];
    for (const e of journal.list({ folder })) {
        const t = e.target || {}, f = e.files[0];
        if (!fresh(e) || t.person !== person || seen.has(t.file)) continue;
        seen.add(t.file);
        if (f?.path && !fs.existsSync(f.path)) items.push({ id: e.id, file: t.file, label: t.label, at: e.at });
    }
    return { items };
}
export async function back({ folder, id } = {}) {
    try {
        const e = journal?.get(id), f = e?.files[0];
        if (!e || !fresh(e) || !folder || path.resolve(e.folder).toLowerCase() !== path.resolve(folder).toLowerCase()) return { error: t('That copy is gone.') };
        if (fs.existsSync(f.path)) return { error: t('There is a chat with this name again.') };
        await journal.restoreFile(id, f.path, { force: true });
        if (Number(e.target?.time) > 0) { const at = new Date(e.target.time); try { fs.utimesSync(f.path, at, at); } catch { /* it only stands higher in the list then */ } }
        return { ok: true, file: e.target.file };
    } catch (e) { return fail('put back', e); }
}
