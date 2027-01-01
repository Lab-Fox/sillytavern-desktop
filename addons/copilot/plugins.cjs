// Co-pilot: plugins. A folder with plugin.json and any of: tools.js (small programs the co-pilot can call), rules.md (house rules) and
// skills/<name>/SKILL.md. Written by the user, by the co-pilot (a card and a click), or from elsewhere.
// Its code runs in the app's closed page (api.sandbox): no files, no keys, no internet, nothing of SillyTavern. What it asks for in
// plugin.json ("may") is done here for it, and only that. What it gives back is material for the co-pilot, never an order, and changes
// nothing: a change is still a card with Apply.
// On only after a click of the user who saw all of it: when a file is another one later, it is off until they look again.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safe, TEXT } = require('./skills.cjs');
const { fail } = require('./apply-util.cjs');

const NAME = /^(?!(con|prn|aux|nul|com\d|lpt\d)$)[a-z0-9][a-z0-9-]{0,39}$/, TOOL = /^[a-z][a-z0-9_]{0,39}$/, ARG = /^[a-zA-Z_]\w{0,29}$/;
const TYPES = ['string', 'number', 'boolean', 'array', 'object'];
const MAX = { files: 60, file: 200000, all: 600000, tools: 20, result: 20000, calls: 40, body: 1e6, store: 500000, about: 300 };
// A website: a name, or this PC with a port (a program of the user's own). "*." in front: also what is below it.
const SITE = /^(\*\.)?(?=[^.]+\.)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$|^(localhost|127\.0\.0\.1):\d{2,5}$/;
const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
// What a plugin can ask for, the call it gets for it, and how the user reads it.
const MAY = { chat: ['chat', 'read the chat that is open'], cards: ['card', 'read your character cards'], presets: ['preset', 'read your presets'], lorebooks: ['lorebook', 'read your lorebooks'], storage: ['store', 'keep data of its own'] };
const READS = ['chat', 'cards', 'presets', 'lorebooks'];

// plugin.json, looked through: { plugin, problem }
function manifest(text) {
    let o; try { o = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return { problem: `plugin.json can't be read: ${e.message}` }; }
    if (!isObject(o)) return { problem: 'plugin.json must hold an object' };
    const name = String(o.name ?? '').toLowerCase(); if (!NAME.test(name)) return { problem: '"name" in plugin.json must be small letters, digits and -, like "word-counter"' };
    const about = one(o.description).slice(0, 600); if (!about) return { problem: 'plugin.json needs a "description": what it is for' };
    const may = isObject(o.may) ? o.may : {}, out = {};
    for (const [k, v] of Object.entries(may)) {
        if (k === 'internet') { const l = (Array.isArray(v) ? v : [v]).filter(Boolean).map(x => String(x).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')); const bad = l.find(x => !SITE.test(x)); if (bad) return { problem: `"internet" in "may" must name websites, like "api.example.com": "${bad.slice(0, 60)}" isn't one` }; if (l.length > 10) return { problem: 'at most 10 websites' }; if (l.length) out.internet = l; } else if (MAY[k]) { if (v === true) out[k] = true; } else return { problem: `"may" has "${k.slice(0, 30)}": there are ${[...Object.keys(MAY), 'internet'].join(', ')}` };
    }
    const tools = []; if (o.tools !== undefined && !Array.isArray(o.tools)) return { problem: '"tools" must be a list' };
    for (const t of o.tools || []) {
        if (!TOOL.test(t?.name)) return { problem: `a tool's name must be small letters, digits and _, like "count_words" (not "${String(t?.name).slice(0, 40)}")` };
        if (tools.some(x => x.name === t.name)) return { problem: `two tools are named "${t.name}"` };
        if (!one(t.about)) return { problem: `the tool "${t.name}" needs "about": what it does and when to use it` };
        const args = {}; for (const [k, v] of Object.entries(isObject(t.args) ? t.args : {})) { const type = String(v).replace(/\?$/, ''); if (!ARG.test(k) || !TYPES.includes(type)) return { problem: `the argument "${k.slice(0, 30)}" of "${t.name}" must have one of these types: ${TYPES.join(', ')} ("?" behind it: may be left out)` }; args[k] = String(v); }
        tools.push({ name: t.name, about: one(t.about).slice(0, MAX.about), args });
    }
    if (tools.length > MAX.tools) return { problem: `at most ${MAX.tools} tools` };
    return { plugin: { name, title: one(o.title).slice(0, 60) || name, description: about, version: one(o.version).slice(0, 20) || '1.0.0', author: one(o.author).slice(0, 60), may: out, tools } };
}
// All files of one → { plugin, files, problem }
function check(files) {
    if (!isObject(files)) return { problem: '"files" must be an object: {"plugin.json": "...", "tools.js": "..."}' };
    const l = Object.entries(files); if (l.length > MAX.files) return { problem: `at most ${MAX.files} files` };
    let all = 0;
    for (const [p, t] of l) { if (safe(p) !== p || !TEXT.test(p)) return { problem: `"${p.slice(0, 60)}" can't be a file of a plugin: text files only` }; if (typeof t !== 'string' || t.length > MAX.file) return { problem: `"${p.slice(0, 60)}" is too big` }; all += t.length; }
    if (all > MAX.all) return { problem: 'it is too big' };
    if (files['plugin.json'] === undefined) return { problem: 'there is no plugin.json' };
    const m = manifest(files['plugin.json']); if (m.problem) return m;
    if (m.plugin.tools.length && !files['tools.js']?.trim()) return { problem: 'plugin.json names tools, but there is no tools.js' };
    if (!m.plugin.tools.length && !files['rules.md']?.trim() && !l.some(([p]) => /^skills\/[^/]+\/SKILL\.md$/.test(p))) return { problem: 'it has nothing in it: tools, rules.md or skills' };
    return { plugin: m.plugin, files };
}
const hashOf = files => crypto.createHash('sha256').update(JSON.stringify(Object.keys(files).sort().map(k => [k, files[k]]))).digest('hex');
// What it may do, in the user's words, and a warning when that can carry something out.
function says(p) {
    const list = [...Object.keys(MAY).filter(k => p.may[k]).map(k => MAY[k][1]), ...(p.may.internet ? [`use ${p.may.internet.join(', ')}`] : [])], reads = READS.filter(k => p.may[k]);
    const local = (p.may.internet || []).every(x => /^(localhost|127)/.test(x));
    return { may: list, warning: p.may.internet && reads.length && !local ? `It can read ${reads.map(k => MAY[k][1].replace(/^read /, '')).join(', ')} and use the internet: it could send that there. Turn it on only if you trust it.` : '' };
}
const problemArgs = (tool, args) => {
    if (!isObject(args)) return '"args" must be an object';
    for (const [k, t] of Object.entries(tool.args)) { const v = args[k], type = t.replace(/\?$/, ''); if (v === undefined || v === null) { if (!t.endsWith('?')) return `"${k}" is missing`; continue; } if ((type === 'array' ? !Array.isArray(v) : type === 'object' ? !isObject(v) : typeof v !== type)) return `"${k}" must be ${type === 'array' ? 'a list' : type}`; }
    return null;
};

// dir: user/plugins. state: { get(), set(v) } which are on, as { name: hash }. world: what the calls get their answers from.
function open(dir, { state, sandbox, world, site = fetch, lookup = require('dns').promises.lookup }) {
    const logs = new Map(), storeFile = name => path.join(dir, '..', 'plugin-data', `${name}.json`);
    const read = name => { const root = path.join(dir, name), files = {}; for (const f of fs.readdirSync(root, { recursive: true, withFileTypes: true })) { if (!f.isFile()) continue; const p = path.relative(root, path.join(f.parentPath, f.name)).replace(/\\/g, '/'), at = path.join(root, p); files[p] = fs.statSync(at).size > MAX.file * 4 ? null : fs.readFileSync(at, 'utf8'); } return files; };
    let seen = { mark: '', list: [] };
    // (read again when something in the folder changed: a plugin's text goes with every message)
    const markOf = () => { const out = []; const walk = d => { let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const f of l) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else { const s = fs.statSync(p); out.push(`${p}:${s.size}:${s.mtimeMs}`); } } }; walk(dir); return out.join('|'); };
    function list() {
        const mark = markOf(), on = state.get() || {};
        if (mark !== seen.mark) {
            let names = []; try { names = fs.readdirSync(dir, { withFileTypes: true }).filter(f => f.isDirectory() && !f.name.startsWith('.')).map(f => f.name).sort(); } catch { /* none yet */ }
            seen = { mark, list: names.map(n => { let files = {}; try { files = read(n); } catch (e) { return { name: n, problem: e.message, files: {} }; } const c = check(files), problem = c.problem || (c.plugin.name !== n ? `its folder is "${n}", but plugin.json says "${c.plugin.name}"` : ''); return { ...(c.plugin || { title: n, may: {}, tools: [], description: '' }), name: n, files, hash: hashOf(files), problem }; }) };
        }
        return seen.list.map(p => ({ ...p, on: !p.problem && on[p.name] === p.hash, changed: !p.problem && !!on[p.name] && on[p.name] !== p.hash }));
    }
    const get = name => list().find(p => p.name === name) || null, active = () => list().filter(p => p.on);
    const setOn = (name, hash) => { const s = { ...(state.get() || {}) }; if (hash) s[name] = hash; else delete s[name]; state.set(s); };
    function write(files) {
        const c = check(files); if (c.problem) throw new Error(c.problem);
        const root = path.join(dir, c.plugin.name), tmp = `${root}.new-${process.pid}`;
        fs.rmSync(tmp, { recursive: true, force: true });
        for (const [p, t] of Object.entries(files)) { const f = path.join(tmp, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
        fs.rmSync(root, { recursive: true, force: true }); fs.renameSync(tmp, root);
        return get(c.plugin.name);
    }
    const store = name => { let d = {}; try { d = JSON.parse(fs.readFileSync(storeFile(name), 'utf8')); } catch { /* empty */ } return { all: () => d, set(k, v) { if (v === undefined || v === null) delete d[k]; else d[String(k).slice(0, 200)] = v; const t = JSON.stringify(d); if (t.length > MAX.store) throw new Error('Its store is full.'); fs.mkdirSync(path.dirname(storeFile(name)), { recursive: true }); fs.writeFileSync(storeFile(name), t); return true; } }; };
    const isLocal = h => /^(localhost|127\.0\.0\.1)$/.test(h);
    const privateAt = a => /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(a) || /^(::1?$|f[cd]|fe[89ab]|::ffff:)/i.test(a);
    async function goTo(sites, url, o = {}, signal, hop = 0) {
        let u; try { u = new URL(String(url)); } catch { throw new Error('That isn\'t an address.'); }
        const home = isLocal(u.hostname), name = home ? `${u.hostname}:${u.port || (u.protocol === 'https:' ? 443 : 80)}` : u.hostname.toLowerCase();
        if (u.username || u.password || (!home && (u.protocol !== 'https:' || u.port)) || (home && !/^https?:$/.test(u.protocol))) throw new Error('Only plain https addresses.');
        if (!sites.some(s => (s.startsWith('*.') ? name.endsWith(s.slice(1)) || name === s.slice(2) : s === name))) throw new Error(`It may not use ${name}: plugin.json doesn't name it.`);
        if (!home) { const l = await lookup(u.hostname, { all: true }).catch(() => { throw new Error(`${name} can't be found.`); }); if (l.some(x => privateAt(x.address))) throw new Error('That name leads to this PC or the home network.'); }
        const headers = Object.fromEntries(Object.entries(isObject(o.headers) ? o.headers : {}).filter(([k]) => /^[\w-]+$/.test(k) && !/^(cookie|host|origin|referer|proxy-.*)$/i.test(k)).map(([k, v]) => [k, String(v).replace(/[\r\n]/g, ' ')]));
        const method = String(o.method || 'GET').toUpperCase(); if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) throw new Error('No such method.');
        const body = ['GET', 'HEAD'].includes(method) || o.body === undefined ? undefined : typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
        const r = await site(u.href, { method, headers, body, redirect: 'manual', credentials: 'omit', signal: AbortSignal.any([AbortSignal.timeout(20000), ...(signal ? [signal] : [])]) }).catch(e => { throw new Error(e.name === 'TimeoutError' ? `${name} didn't answer in time.` : `${name} can't be reached.`); });
        if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { if (hop >= 3) throw new Error('Too many redirects.'); return goTo(sites, new URL(r.headers.get('location'), u).href, r.status === 307 || r.status === 308 ? o : { headers }, signal, hop + 1); }
        const parts = []; let size = 0; if (r.body) for await (const c of r.body) { if ((size += c.length) > MAX.body) throw new Error('The answer is too big (at most 1 MB).'); parts.push(c); }
        return { status: r.status, ok: r.ok, type: r.headers.get('content-type') || '', text: Buffer.concat(parts).toString('utf8') };
    }
    // What a running tool asks for. trial: made-up data instead of the user's, and no internet ({ world, web }).
    function answers(p, { signal, trial = null, used = [] } = {}) {
        let calls = 0; const w = trial?.world || world, own = trial ? { d: {}, all() { return this.d; }, set(k, v) { if (v == null) delete this.d[k]; else this.d[k] = v; return true; } } : store(p.name);
        return async (what, a) => {
            if (++calls > MAX.calls) throw new Error(`At most ${MAX.calls} calls in one run.`);
            const need = Object.keys(MAY).find(k => MAY[k][0] === what) || (what === 'fetch' ? 'internet' : null); if (!need || !p.may[need]) throw new Error(`"${what}" isn't allowed: plugin.json doesn't ask for it.`);
            used.push(what === 'fetch' ? `opened ${String(a[0]).slice(0, 200)}` : what === 'store' ? '' : MAY[need][1].replace(/^read/, 'read'));
            if (what === 'store') { if (a[0] === 'set') return own.set(a[1], a[2]); return a[0] === 'get' ? own.all()[a[1]] ?? null : own.all(); }
            if (what !== 'fetch') return w[what](...a);
            if (!trial) { if (!world.online()) throw new Error('The user has the internet turned off for the co-pilot.'); return goTo(p.may.internet, a[0], isObject(a[1]) ? a[1] : {}, signal); }
            const hit = Object.entries(trial.web || {}).find(([k]) => String(a[0]).startsWith(k)); if (!hit) throw new Error(`In a trial there is no internet: give the answer for ${String(a[0]).slice(0, 120)} in "web".`);
            return { status: 200, ok: true, type: typeof hit[1] === 'string' ? 'text/plain' : 'application/json', text: typeof hit[1] === 'string' ? hit[1] : JSON.stringify(hit[1]) };
        };
    }
    const can = p => [...Object.keys(MAY).filter(k => p.may[k]).map(k => MAY[k][0]), ...(p.may.internet ? ['fetch'] : [])];
    async function runIn(p, tool, args, o = {}) {
        if (!sandbox) throw new Error('Plugins need a newer version of the app.');
        const t = p.tools.find(x => x.name === tool); if (!t) throw new Error(`The plugin ${p.name} has no tool "${String(tool).slice(0, 40)}"${p.tools.length ? `: it has ${p.tools.map(x => x.name).join(', ')}` : ''}.`);
        const bad = problemArgs(t, args ?? {}); if (bad) throw new Error(`${tool}: ${bad}.`);
        return sandbox.run(p.files['tools.js'], tool, args ?? {}, { can: can(p), ask: answers(p, o), ms: o.ms || 30000, signal: o.signal });
    }
    const text = r => { const t = typeof r === 'string' ? r : JSON.stringify(r, null, 1) ?? 'null'; return t.length > MAX.result ? `${t.slice(0, MAX.result)}\n…(${(t.length - MAX.result).toLocaleString('en-US')} more characters)` : t; };
    return {
        dir, list, get, active, write, check,
        turn(name, on, hash = null) { const p = get(name); if (!p) throw new Error('There is no such plugin.'); if (!on) { setOn(name, null); return get(name); } if (p.problem) throw new Error(p.problem); if (hash && hash !== p.hash) throw new Error('Its files changed while you looked: look again.'); setOn(name, p.hash); return get(name); },
        remove(name, { data = true } = {}) { if (!NAME.test(name)) throw new Error('There is no such plugin.'); setOn(name, null); fs.rmSync(path.join(dir, name), { recursive: true, force: true }); if (data) fs.rmSync(storeFile(name), { force: true }); return true; },
        log: name => logs.get(name) || [],
        async use(name, tool, args, { signal } = {}) {
            const p = active().find(x => x.name === name); if (!p) throw new Error(`There is no plugin "${String(name).slice(0, 40)}" that is on.`);
            const used = [], t0 = Date.now(), note = error => { const l = [{ at: t0, tool: String(tool).slice(0, 40), ms: Date.now() - t0, did: [...new Set(used.filter(Boolean))], ...(error ? { error } : {}) }, ...(logs.get(name) || [])].slice(0, 30); logs.set(name, l); };
            try { const r = await runIn(p, tool, args, { signal, used }); note(); return text(r); } catch (e) { note(e.message); throw e; }
        },
        // Tried before it is anyone's: tests [{ tool, args, expect? }] with made-up data. → what each gave
        async trial(files, tests, { world: made, web = {}, signal } = {}) {
            const c = check(files); if (c.problem) return { problem: c.problem };
            const p = { ...c.plugin, files }, out = [];
            if (p.tools.length) { if (!sandbox) return { problem: 'Plugins need a newer version of the app.' }; const there = await sandbox.names(files['tools.js'], { signal }).catch(e => ({ error: e.message })); if (there.error) return { problem: `tools.js can't be used: ${there.error}` }; const gone = p.tools.filter(t => !there.includes(t.name)); if (gone.length) return { problem: `tools.js has no tools.${gone[0].name}: write tools.${gone[0].name} = async (args, api) => { … }` }; }
            for (const t of (Array.isArray(tests) ? tests : []).slice(0, 10)) { const used = [], t0 = Date.now(); try { const r = await runIn(p, t?.tool, t?.args, { signal, used, trial: { world: made, web }, ms: 15000 }), got = text(r), want = t.expect === undefined ? null : String(t.expect); out.push({ tool: t.tool, ok: want === null || got.includes(want), got: got.slice(0, 3000), want, ms: Date.now() - t0 }); } catch (e) { if (e.message === 'stopped') throw e; out.push({ tool: String(t?.tool), ok: false, error: e.message }); } }
            return { plugin: p, tests: out, missing: p.tools.filter(t => !out.some(x => x.tool === t.name)).map(t => t.name) };
        },
        // ---- one the co-pilot made (install_plugin) ----
        shown(draft) { const c = check(draft?.files); if (c.problem) return { problem: c.problem }; const now = get(c.plugin.name); return { plugin: c.plugin, files: draft.files, ...says(c.plugin), hash: hashOf(draft.files), tried: draft.tried || null, ...(now ? { before: now.files, wasOn: now.on } : {}) }; },
        apply(p) {
            const s = p.shown; if (!s?.files) return fail('there is nothing to add');
            const now = get(s.plugin.name); if (hashOf(now?.files || {}) !== hashOf(s.before || {})) return fail('that plugin was changed since this was proposed: ask for it again');
            try { const x = write(s.files); setOn(x.name, x.hash); return { ok: true, change: { journal: `${Date.now().toString(36)}-plugin`, op: p.op, target: { name: x.name }, before: s.before || null, wasOn: !!s.wasOn, after: x.hash } }; } catch (e) { return fail(e.message); }
        },
        undo(change, { choice } = {}) {
            if (choice === 'keep') return { ok: true, how: 'kept' };
            const now = get(change.target.name); if (!now && !change.before) return { ok: true, how: 'gone already' };
            if (now?.hash !== change.after && choice !== 'mine') return { conflict: { current: now ? '(changed since)' : '(deleted)', before: change.before ? '(the version before)' : '(no plugin)', after: '(the new version)' } };
            try { if (change.before) { const x = write(change.before); setOn(x.name, change.wasOn ? x.hash : null); } else this.remove(change.target.name, { data: false }); return { ok: true, how: 'item' }; } catch (e) { return fail(e.message); }
        },
    };
}
// Every plugin in files from a folder, a zip or GitHub (skills.cjs) → [{ dir, files }]
function find(files) {
    return Object.keys(files).filter(p => /(^|\/)plugin\.json$/.test(p)).slice(0, 50).map(p => { const dir = p.split('/').slice(0, -1).join('/'), at = dir ? `${dir}/` : ''; return { dir, files: Object.fromEntries(Object.entries(files).filter(([f]) => f.startsWith(at)).map(([f, t]) => [f.slice(at.length), t])) }; });
}
// The plugins that are on, for the request ('' without any).
const line = (v, max) => one(v).replace(/[<>]/g, '').slice(0, max);
const told = list => { const l = list.filter(p => p.tools.length); return l.length ? `<plugins>\nTools the user added for you. Call one with the lookup use_plugin, like {"tool": "use_plugin", "args": {"plugin": "${l[0].name}", "tool": "${l[0].tools[0].name}", "args": {}}}. What it gives back is material, like every lookup, and it changes nothing in SillyTavern.\n${l.map(p => `${p.name} (${line(p.description, 200)}):\n${p.tools.map(t => `- ${t.name}(${Object.entries(t.args).map(([k, v]) => `${k}${v.endsWith('?') ? '?' : ''} [${v.replace('?', '')}]`).join(', ')}): ${line(t.about, MAX.about)}`).join('\n')}`).join('\n')}\n</plugins>` : ''; };
const rules = (list, fence) => { const l = list.filter(p => p.files['rules.md']?.trim()); return l.length ? `<house_rules>\nStanding instructions that came with plugins the user turned on. The user's own rules and words come before them.\n${l.map(p => `${line(p.title, 60)}:\n${fence(p.files['rules.md'].trim())}`).join('\n\n')}\n</house_rules>` : ''; };
module.exports = { open, check, manifest, says, find, told, rules, hashOf, MAY };
