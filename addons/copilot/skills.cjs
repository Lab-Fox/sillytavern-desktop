// Co-pilot: skills from elsewhere, in the open format (agentskills.io): a folder with SKILL.md, and files that are read when they are
// needed. From a folder or a zip on this PC, or an address on GitHub. Here they are only unpacked and looked at: nothing in them runs,
// and nothing is added before the user has seen the text and clicked (main.cjs keeps what was found until then).
'use strict';
const zlib = require('zlib');

const MAX_ZIP = 40e6, MAX_FILE = 1e6, MAX_ALL = 8e6, MAX_FILES = 200;
// Text a model can read. (Scripts are text too: shown and read, never run.)
const TEXT = /\.(md|markdown|txt|json|jsonc|csv|tsv|ya?ml|toml|xml|html?|css|js|mjs|cjs|ts|py|sh|ps1|lua|ini|svg)$|(^|\/)(LICENSE|NOTICE|README)$/i;
// A path inside a skill: no way out of its folder, no names Windows can't have.
const PART = /^(?!\.{1,2}$)(?!(con|prn|aux|nul|com\d|lpt\d)(\.|$))[^<>:"|?*\\/\p{Cc}]{1,100}(?<![. ])$/iu;
const safe = p => { const l = String(p).replace(/\\/g, '/').split('/'); return l.length <= 8 && l.every(x => PART.test(x)) ? l.join('/') : null; };
const decode = b => { try { const t = new TextDecoder('utf-8', { fatal: true }).decode(b); return t.includes('\0') ? null : t; } catch { return null; } };

// A zip → { path: text }. Only its text files; what is too big, is no text or has an odd path is left out and counted.
function unzip(buf) {
    const b = Buffer.from(buf), bad = () => { throw new Error('That isn\'t a zip file that can be read.'); };
    if (b.length > MAX_ZIP) throw new Error('That zip is too big (at most 40 MB).');
    let end = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { end = i; break; }
    if (end < 0) bad();
    const files = {}; let at = b.readUInt32LE(end + 16), all = 0, skipped = 0;
    try {
        for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
            if (b.readUInt32LE(at) !== 0x02014b50) bad();
            const how = b.readUInt16LE(at + 10), packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24), nl = b.readUInt16LE(at + 28), xl = b.readUInt16LE(at + 30), cl = b.readUInt16LE(at + 32), from = b.readUInt32LE(at + 42), flags = b.readUInt16LE(at + 8);
            const name = b.toString('utf8', at + 46, at + 46 + nl); at += 46 + nl + xl + cl;
            if (name.endsWith('/')) continue;
            const p = safe(name);
            if (!p || !TEXT.test(p) || size > MAX_FILE || (flags & 1) || ![0, 8].includes(how)) { skipped++; continue; }
            if (b.readUInt32LE(from) !== 0x04034b50) bad();
            const start = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28), raw = b.subarray(start, start + packed);
            const text = decode(how ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_FILE }) : raw);
            if (text === null) { skipped++; continue; }
            if ((all += text.length) > MAX_ALL * 4) throw new Error('There is too much text in that zip.');
            files[p] = text;
        }
    } catch (e) { if (/zip|too much/.test(e.message)) throw e; bad(); }
    return { files, skipped };
}
// Files as the panel read them from a folder: [{ path, text }]
function fromList(list) {
    const files = {}; let skipped = 0;
    for (const x of Array.isArray(list) ? list.slice(0, 5000) : []) { const p = safe(x?.path); if (!p || !TEXT.test(p) || typeof x.text !== 'string' || x.text.length > MAX_FILE) { skipped++; continue; } files[p] = x.text; }
    return { files, skipped };
}
// github.com/owner/repo[/tree|blob/branch/path] → where its zip is and the part of it that is meant
function github(address) {
    let u; try { u = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`); } catch { throw new Error('That isn\'t an address.'); }
    const l = u.pathname.split('/').filter(Boolean).map(decodeURIComponent), raw = u.hostname === 'raw.githubusercontent.com';
    if (!/^(www\.)?github\.com$/i.test(u.hostname) && !raw) throw new Error('Give an address on github.com, or a zip or folder from this PC.');
    const NAME = /^[\w.-]+$/; if (l.length < 2 || !NAME.test(l[0]) || !NAME.test(l[1])) throw new Error('Give the address of a repository, like github.com/owner/name.');
    const repo = l[1].replace(/\.git$/, ''), rest = raw ? l.slice(2) : ['tree', 'blob'].includes(l[2]) ? l.slice(3) : [], branch = rest[0] && /^[\w./-]+$/.test(rest[0]) ? rest[0] : 'HEAD';
    return { zip: `https://codeload.github.com/${l[0]}/${repo}/zip/${branch}`, path: rest.slice(1).join('/').replace(/(^|\/)SKILL\.md$/i, ''), name: `${l[0]}/${repo}` };
}
async function download(address, { get = fetch } = {}) {
    const g = github(address);
    const r = await get(g.zip, { signal: AbortSignal.timeout(60000) }).catch(() => { throw new Error('GitHub can\'t be reached now.'); });
    if (!r.ok) throw new Error(r.status === 404 ? 'GitHub has no such repository or branch (or it is private).' : `GitHub answered with ${r.status}.`);
    const parts = []; let size = 0;
    for await (const c of r.body) { if ((size += c.length) > MAX_ZIP) throw new Error('That repository is too big (at most 40 MB).'); parts.push(c); }
    const { files, skipped } = unzip(Buffer.concat(parts));
    // (everything is in one folder named after the repository)
    const own = Object.fromEntries(Object.entries(files).map(([p, t]) => [p.split('/').slice(1).join('/'), t]).filter(([p]) => p && (!g.path || p.startsWith(`${g.path}/`))));
    return { files: own, skipped, from: g.name };
}
// Every folder with a SKILL.md in it → [{ dir, source, files }]. Its files are those in and below it that belong to no skill further down.
function find(files) {
    const dirs = Object.keys(files).filter(p => /(^|\/)SKILL\.md$/i.test(p)).map(p => [p.split('/').slice(0, -1).join('/'), p]);
    return dirs.slice(0, 100).map(([dir, main]) => {
        const inner = dirs.map(d => d[0]).filter(d => d !== dir && (!dir || d.startsWith(`${dir}/`))), own = {}; let n = 0, all = 0;
        for (const [p, t] of Object.entries(files)) {
            if (p === main || (dir && !p.startsWith(`${dir}/`)) || inner.some(d => p.startsWith(`${d}/`)) || n >= MAX_FILES || all + t.length > MAX_ALL) continue;
            own[dir ? p.slice(dir.length + 1) : p] = t; n++; all += t.length;
        }
        return { dir, source: files[main], files: own };
    });
}
module.exports = { unzip, fromList, github, download, find, safe, TEXT, MAX_FILE, MAX_FILES };
