// Keys. One typed here is encrypted by Windows for this user (safeStorage) before it is stored. One that is saved in SillyTavern
// stays there: only its id is stored, and it is read when a request needs it. No key ever goes to the page, a chat file or the log.
'use strict';
const { tr } = require('./words.cjs');
const fs = require('fs');
const path = require('path');

const end = v => (String(v).length >= 10 ? String(v).slice(-3) : '');

// SillyTavern's own key file. dataRoot in config.yaml may put the data elsewhere (read only, never changed).
function fileOf(folder) {
    let root = './data';
    try { root = (/^dataRoot:\s*(.+?)\s*(?:#.*)?$/m.exec(fs.readFileSync(path.join(folder, 'config.yaml'), 'utf8')) || [])[1]?.replace(/^(['"])(.*)\1$/, '$2') || root; } catch { /* no config yet */ }
    return path.join(path.resolve(folder, root), 'default-user', 'secrets.json');
}
function entries(folder, name) {
    let all; try { all = JSON.parse(fs.readFileSync(fileOf(folder), 'utf8')); } catch { return []; }
    const v = all?.[name];
    // (an older file has the key itself there)
    return typeof v === 'string' && v ? [{ id: '', value: v, label: '', active: true }] : Array.isArray(v) ? v.filter(x => x && typeof x.value === 'string' && x.value) : [];
}

module.exports = safeStorage => ({
    // What can be picked for one service: never the keys themselves.
    saved: (folder, name) => (folder && name ? entries(folder, name) : []).map(x => ({ id: String(x.id ?? ''), label: String(x.label || ''), end: end(x.value), active: !!x.active })),
    seal(text) {
        const v = String(text || '').trim();
        if (!v) throw new Error(tr('The key is empty.'));
        // (it goes into a header: a line break or a letter outside ASCII is a slip of the clipboard)
        if (/[^\x21-\x7e]/.test(v)) throw new Error(tr('There is a space or an unusual character in the key. Copy it again.'));
        if (!safeStorage.isEncryptionAvailable()) throw new Error(tr('Windows can\'t encrypt the key right now, so it wasn\'t saved.'));
        return { enc: safeStorage.encryptString(v).toString('base64'), end: end(v) };
    },
    // The key of a connection, for one request. name: this service's key in SillyTavern, no other is looked at.
    open(key, name) {
        if (!key) return '';
        if (key.enc) { try { return safeStorage.decryptString(Buffer.from(key.enc, 'base64')); } catch { throw new Error(tr('The saved key can\'t be read on this PC any more. Paste it again in the connection.')); } }
        const found = name && entries(key.st.folder, name).find(x => String(x.id ?? '') === key.st.id);
        if (!found) throw new Error(tr('This key isn\'t in SillyTavern any more. Pick another one in the connection.'));
        return found.value.trim();
    },
});
