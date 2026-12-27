'use strict';

// What Chub last said about each card, one small file per card: a check that
// takes hours isn't lost when the app closes.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 20);

function createRemoteStore(dir) {
    const home = folder => path.join(dir, hash(path.resolve(folder || '.').toLowerCase())); // each SillyTavern has its own
    const fileOf = (folder, avatar) => path.join(home(folder), `${hash(avatar)}.json`);
    return {
        save(folder, avatar, entry) {
            const file = fileOf(folder, avatar), tmp = `${file}.tmp`;
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(tmp, JSON.stringify({ ...entry, avatar }));
            fs.renameSync(tmp, file);
        },
        async load(folder, avatars) {
            const out = new Map();
            await Promise.all(avatars.map(async avatar => {
                try {
                    const e = JSON.parse(await fs.promises.readFile(fileOf(folder, avatar), 'utf8'));
                    if (e?.avatar === avatar) out.set(avatar, e);
                } catch { /* never asked */ }
            }));
            // What Chub said about cards that are gone goes too.
            if (avatars.length) {
                const wanted = new Set(avatars.map(a => `${hash(a)}.json`));
                for (const f of await fs.promises.readdir(home(folder)).catch(() => [])) if (/^[0-9a-f]{20}\.json$/.test(f) && !wanted.has(f)) await fs.promises.rm(path.join(home(folder), f), { force: true }).catch(() => {});
            }
            return out;
        },
        remove(folder, avatar) { try { fs.rmSync(fileOf(folder, avatar), { force: true }); } catch { /* in use */ } },
    };
}

module.exports = { createRemoteStore };
