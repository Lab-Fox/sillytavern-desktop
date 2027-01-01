// Files and pictures of the chats: user/files/<chat>/<file>. What they are called and what they are stands in the message.
'use strict';
const { tr } = require('./words.cjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tokens } = require('./send.cjs');

const TYPES = { 'image/png': 1, 'image/jpeg': 1, 'image/webp': 1, 'image/gif': 1 }, MOST_TEXT = 3000000, MOST_PICTURE = 12000000;
const KEY = /^(new|[0-9a-z]{6,40})$/, ID = /^[0-9a-f]{12}$/;

function open(userDir) {
    const root = path.join(userDir, 'files'), gone = path.join(userDir, 'deleted');
    const dir = key => { if (!KEY.test(String(key))) throw new Error(tr('That chat isn\'t there.')); return path.join(root, key); };
    const file = (key, id) => { if (!ID.test(String(id))) throw new Error(tr('That file isn\'t there.')); return path.join(dir(key), id); };
    const parked = id => path.join(gone, `files-${path.basename(dir(id))}`);
    const move = (a, b) => { if (!fs.existsSync(a)) return; fs.mkdirSync(path.dirname(b), { recursive: true }); fs.cpSync(a, b, { recursive: true }); fs.rmSync(a, { recursive: true, force: true }); };
    return {
        // x: { name, kind: 'text', text } or { name, kind: 'picture', type, data (base64) }
        add(key, x) {
            const name = path.basename(String(x?.name || 'file').replace(/\\/g, '/')).slice(0, 200), id = crypto.randomBytes(6).toString('hex'); let meta, body;
            if (x?.kind === 'picture') {
                if (!TYPES[x.type] || typeof x.data !== 'string') throw new Error(tr('"{name}" can\'t be read as a picture.', { name }));
                body = Buffer.from(x.data, 'base64'); if (body.length > MOST_PICTURE) throw new Error(tr('"{name}" is too big.', { name }));
                meta = { id, name, kind: 'picture', type: x.type, size: body.length, ...(x.w > 0 && x.h > 0 ? { w: Math.round(x.w), h: Math.round(x.h) } : {}) };
            } else {
                const t = String(x?.text ?? ''); if (!t.trim()) throw new Error(tr('"{name}" is empty.', { name })); if (t.length > MOST_TEXT) throw new Error(tr('"{name}" is too long for any model.', { name }));
                body = Buffer.from(t, 'utf8'); meta = { id, name, kind: 'text', size: body.length, tokens: tokens(t) };
            }
            fs.mkdirSync(dir(key), { recursive: true }); fs.writeFileSync(file(key, id), body); return meta;
        },
        // A text, or a picture as a data address.
        read(key, f) { let b; try { b = fs.readFileSync(file(key, f.id)); } catch { throw new Error(tr('The file "{name}" isn\'t there any more.', { name: f.name })); } return f.kind === 'picture' ? `data:${f.type};base64,${b.toString('base64')}` : b.toString('utf8'); },
        has: (key, f) => fs.existsSync(file(key, f.id)),
        drop(key, id) { fs.rmSync(file(key, id), { force: true }); },
        // (from the new chat, which has no name yet, to the chat it became)
        take(key, list) { for (const f of list) { fs.mkdirSync(dir(key), { recursive: true }); fs.renameSync(file('new', f.id), file(key, f.id)); } },
        park: id => move(dir(id), parked(id)), bringBack: id => move(parked(id), dir(id)), forget: id => fs.rmSync(parked(id), { recursive: true, force: true }),
    };
}
module.exports = { open };
