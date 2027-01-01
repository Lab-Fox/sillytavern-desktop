// The chats, one file each in user/chats/. A deleted one lies in user/deleted/ for as long as it can be brought back.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ID = /^[0-9a-z]{6,40}$/;
// (a virus scanner may hold a file for a moment)
const patiently = fn => { for (let i = 0; ; i++) { try { return fn(); } catch (e) { if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); } } };
const titleOf = text => { const l = String(text).split('\n').map(x => x.replace(/^[#>\s*`-]+/, '').trim()).find(Boolean) || 'New chat'; return l.length > 60 ? `${l.slice(0, 59).trimEnd()}…` : l; };

function open(userDir, { broken = () => {} } = {}) {
    const dir = path.join(userDir, 'chats'), gone = path.join(userDir, 'deleted');
    fs.mkdirSync(dir, { recursive: true });
    fs.rmSync(gone, { recursive: true, force: true }); // (of last time: its "Undo" is gone)
    const file = (id, where = dir) => { if (!ID.test(String(id))) throw new Error('That chat isn\'t there.'); return path.join(where, `${id}.json`); };
    let heads = null;
    const head = c => ({ id: c.id, title: c.title, changed: c.changed });
    const read = id => { let t; try { t = patiently(() => fs.readFileSync(file(id), 'utf8')); } catch { throw new Error('That chat isn\'t there any more.'); } const c = JSON.parse(t); if (!Array.isArray(c?.messages)) throw new Error('not a chat'); return { ...c, id }; };
    const load = () => {
        if (heads) return heads;
        heads = new Map();
        for (const f of fs.readdirSync(dir)) { const id = f.replace(/\.json$/, ''); if (!f.endsWith('.json') || !ID.test(id)) continue; try { heads.set(id, head(read(id))); } catch { broken(f); } } // (left where it is)
        return heads;
    };
    const save = c => { load(); const f = file(c.id), tmp = `${f}.tmp`; fs.writeFileSync(tmp, JSON.stringify(c, null, 1)); patiently(() => fs.renameSync(tmp, f)); heads.set(c.id, head(c)); return c; };
    return {
        list: () => [...load().values()].sort((a, b) => b.changed - a.changed),
        get: read, save, has: id => load().has(id),
        create(text, now = Date.now()) { return { id: now.toString(36) + crypto.randomBytes(3).toString('hex'), title: titleOf(text), made: now, changed: now, messages: [] }; },
        rename(id, title) { const t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!t) throw new Error('It needs a name.'); return save({ ...read(id), title: t }); },
        remove(id) { load(); fs.mkdirSync(gone, { recursive: true }); patiently(() => fs.renameSync(file(id), file(id, gone))); heads.delete(id); },
        bringBack(id) { load(); patiently(() => fs.renameSync(file(id, gone), file(id))); heads.set(id, head(read(id))); },
        forget(id) { fs.rmSync(file(id, gone), { force: true }); },
    };
}
module.exports = { open, titleOf };
