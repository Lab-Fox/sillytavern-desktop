// Map coverage (Batch 16.2): opens every drawer of a throwaway SillyTavern,
// expands its groups, and checks guide/map.json against what is really there:
// every drawer, every group and the main buttons need an entry, and at least
// 90% of the visible controls of the big drawers. Prints the controls without
// an entry and the entries without a control: after a SillyTavern update that
// list is the work. Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, RUNS, CLONE, ROOT, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const NAME = 'mapcoverage';
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide', 'map.json'), 'utf8'));
let version = '?';
try { version = JSON.parse(fs.readFileSync(path.join(CLONE, 'package.json'), 'utf8')).version || '?'; } catch { /* none */ }
skipWelcome(CLONE);

const DRAWERS = [
    ['characters', '#right-nav-panel', 'card'],
    ['character list', '#right-nav-panel', 'own'],     // (SillyTavern's own; ours is tagged with data-guide)
    ['persona', '#PersonaManagement'],
    ['connection', '#rm_api_block'],
    ['presets', '#left-nav-panel'],
    ['formatting', '#AdvancedFormatting'],
    ['lorebooks', '#WorldInfo'],
    ['extensions', '#rm_extensions_block'],
    ['background', '#Backgrounds'],
    ['settings', '#user-settings-block'],
];
const BIG = new Set(['characters', 'connection', 'presets', 'formatting', 'lorebooks', 'extensions', 'background', 'settings']);

const until = async (fn, ms = 20000, step = 100) => {
    const end = Date.now() + ms;
    let r = null;
    while (Date.now() < end) {
        r = await Promise.resolve().then(fn).catch(() => null);
        if (r) return r;
        await sleep(step);
    }
    return r;
};

let a;
const keep = keepClone(CLONE); // (also when it stops early)
try {
    a = await launch({
        name: NAME,
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    const evA = async e => {
        const r = await P.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true, includeCommandLineAPI: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };
    await until(() => evA(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot`), 90000, 250);
    await sleep(2000);
    await openTestChat(P, 6);
    await sleep(1500);
    await evA(`window.__mapCoverage = ${JSON.stringify({ page: MAP.page })}; 'ok'`);

    const HELPERS = `
        const MAP = window.__mapCoverage;
        const byId = new Map(MAP.page.map(e => [e.id, e]));
        const rules = [];
        for (const e of MAP.page) for (const sel of (e.sel || [])) {
            const m = /^#([\\w-]+)$/.exec(sel);
            rules.push({ e, sel, id: m ? m[1] : null });
        }
        const norm = s => String(s || '').replace(/\\s+/g, ' ').trim();
        const text = el => norm(el.innerText || el.textContent || '').slice(0, 80);
        const vis = el => {
            if (!el || !el.isConnected || el.hidden || el.disabled) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) return false;
            const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return false;
            if (el.closest('[hidden]')) return false;
            return true;
        };
        const CONTROL = 'button, input:not([type="hidden"]), select, textarea, a[href], [role="button"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="tab"], [contenteditable="true"], .menu_button, .drawer-icon, .inline-drawer-toggle, .checkbox_label, label[for], .swipe_left, .swipe_right, .mes_button, [tabindex]:not([tabindex="-1"])';
        const roots = () => {
            const out = [document];
            for (let i = 0; i < out.length; i++) {
                for (const e of out[i].querySelectorAll('*')) if (e.shadowRoot) out.push(e.shadowRoot);
            }
            return out;
        };
        const labelControl = el => {
            if (!el || el.nodeType !== 1 || el.tagName !== 'LABEL') return null;
            let c = null;
            try { c = el.control || null; } catch { c = null; }
            if (!c) {
                const f = el.getAttribute && el.getAttribute('for');
                if (f) {
                    const root = el.getRootNode ? el.getRootNode() : document;
                    try { c = root.getElementById ? root.getElementById(f) : document.getElementById(f); } catch { c = null; }
                }
            }
            if (!c) { try { c = el.querySelector('input, select, textarea, button'); } catch { c = null; } }
            return c && c !== el && c.nodeType === 1 ? c : null;
        };
        const resolveEl = el => {
            const seen = new Set();
            const check = node => {
                if (!node || node.nodeType !== 1 || seen.has(node)) return null;
                seen.add(node);
                const gid = node.getAttribute && node.getAttribute('data-guide');
                if (gid && byId.has(gid)) return byId.get(gid);
                for (const r of rules) {
                    if (r.id) { if (node.id === r.id) return r.e; continue; }
                    try { if (node.matches && node.matches(r.sel)) return r.e; } catch { /* bad sel */ }
                }
                return null;
            };
            let node = el;
            while (node && node.nodeType !== 9) {
                const hit = check(node);
                if (hit) return hit;
                if (node.nodeType === 1 && node.tagName === 'LABEL') {
                    const c = labelControl(node);
                    if (c) {
                        const via = check(c);
                        if (via) return via;
                        let up = c.parentElement;
                        for (let d = 0; up && d < 4; d++, up = up.parentElement) {
                            if (up === node) break;
                            const h = check(up);
                            if (h) return h;
                        }
                    }
                }
                node = node.parentElement || (node.parentNode && node.parentNode.host) || null;
            }
            return null;
        };
        const describe = el => {
            const r = el.getBoundingClientRect();
            let s = el.tagName.toLowerCase();
            if (el.id) s += '#' + el.id;
            if (el.classList.length) s += '.' + [...el.classList].slice(0, 3).join('.');
            const label = el.getAttribute('aria-label') || el.title || el.getAttribute('placeholder') || text(el);
            return { s: s.slice(0, 120), label: String(label || '').slice(0, 80), at: Math.round(r.x) + ',' + Math.round(r.y) };
        };
        window.__seen = new Set();
        const note = () => {
            const found = [];
            const rs = roots();
            for (const e of MAP.page) {
                if (window.__seen.has(e.id)) continue;
                let ok = false;
                for (const root of rs) {
                    if (root.querySelector('[data-guide="' + e.id + '"]')) { ok = true; break; }
                    for (const sel of (e.sel || [])) {
                        try { if (root.querySelector(sel)) { ok = true; break; } } catch { /* bad selector */ }
                    }
                    if (ok) break;
                }
                if (ok) { window.__seen.add(e.id); found.push(e.id); }
            }
            return found;
        };
        window.__cov = { roots, resolveEl, describe, vis, CONTROL, note };
    `;
    await evA(`(() => { ${HELPERS} })(); 'ok'`);

    const scanBase = () => evA(`(() => {
        const { resolveEl, describe, vis, CONTROL } = window.__cov;
        const out = { mapped: [], unmapped: [] };
        for (const el of document.querySelectorAll(CONTROL)) {
            if (!vis(el)) continue;
            if (el.closest('#stdesk-guide-host, #stdesk-guide-live')) continue;
            const hit = resolveEl(el);
            if (hit) out.mapped.push({ id: hit.id, at: describe(el) });
            else out.unmapped.push(describe(el));
        }
        return out;
    })()`);

    check('map.json has a page entry for about 300+ controls', Array.isArray(MAP.page) && MAP.page.length >= 300, `${MAP.page.length} entries, SillyTavern ${version}`);
    await evA(`window.__cov.note()`);
    const base = await scanBase();
    check('the page chrome starts with entries for the visible main controls',
        base.unmapped.length <= 2 && base.mapped.length >= 4,
        `${base.mapped.length} mapped, ${base.unmapped.length} without an entry: ${base.unmapped.map(x => x.s).slice(0, 8).join(', ')}`);

    const report = {};
    let totalBig = 0, totalBigMapped = 0, groupsAll = 0, groupsMapped = 0;
    const unmappedAll = [], groupsMissing = [];
    await P.ev(`await (async () => { localStorage.setItem('stdesk-lore.native', '1'); const l = window.__stDesktopPageKit.parts.plus.lore(); l.disable(); l.enable(); await new Promise(r => setTimeout(r, 700)); return 'ok'; })()`); // (SillyTavern's own controls: ours for lorebooks is tried in lore32)
    for (const [key, sel, view] of DRAWERS) {
        const r = await evA(`(async () => {
            const { roots, resolveEl, describe, vis, CONTROL, note } = window.__cov;
            const wait = ms => new Promise(r => setTimeout(r, ms));
            const box = document.querySelector(${JSON.stringify(sel)});
            if (!box) return { error: 'missing' };
            const drawerOf = () => { let d = box; while (d && !d.classList.contains('drawer')) d = d.parentElement; return d; };
            const toggleOf = () => {
                if (box.classList.contains('openDrawer')) return true;
                const d = drawerOf();
                const t = d ? d.querySelector(':scope > .drawer-toggle, .drawer-toggle') : box.previousElementSibling;
                const ic = t?.querySelector?.('.drawer-icon') || t;
                if (ic) ic.click();
                return box.classList.contains('openDrawer');
            };
            toggleOf();
            for (let i = 0; i < 50 && !box.classList.contains('openDrawer'); i++) await wait(100);
            ${view ? `window.__stDesktopPageKit.people.show('${view}');` : ''}
            await wait(800);
            let expanded = 0;
            for (let k = 0; k < 8; k++) {
                let changed = 0;
                for (const d of box.querySelectorAll('.inline-drawer')) {
                    const c = d.querySelector(':scope > .inline-drawer-content');
                    const t = d.querySelector(':scope > .inline-drawer-toggle, :scope > .inline-drawer-header');
                    if (c && t && vis(t) && getComputedStyle(c).display === 'none') { t.click(); changed++; expanded++; }
                }
                await wait(200);
                if (!changed) break;
            }
            await wait(900);
            const controls = [...box.querySelectorAll(CONTROL)].filter(vis).filter(el => !el.closest('[data-stdesk-part]'));
            const mapped = [], unmapped = [];
            for (const el of controls) {
                const hit = resolveEl(el);
                if (hit) mapped.push({ id: hit.id, at: describe(el) });
                else unmapped.push(describe(el));
            }
            const groups = [...box.querySelectorAll('.inline-drawer')].map(d => d.querySelector(':scope > .inline-drawer-toggle, :scope > .inline-drawer-header')).filter(g => g && vis(g));
            const gMapped = [], gMissing = [];
            for (const g of groups) {
                const hit = resolveEl(g);
                if (hit) gMapped.push(hit.id);
                else gMissing.push({ header: (g.innerText || g.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80), drawer: dName(g), at: describe(g) });
            }
            function dName(g) { const d = g.closest('.inline-drawer'); return d ? (d.id || '') : ''; }
            const newly = note();
            // close again
            const d = drawerOf();
            const t = d ? d.querySelector(':scope > .drawer-toggle, .drawer-toggle') : box.previousElementSibling;
            const ic = t?.querySelector?.('.drawer-icon') || t;
            if (box.classList.contains('openDrawer') && ic) ic.click();
            await wait(200);
            return {
                opened: box.classList.contains('openDrawer'), total: controls.length, mapped: mapped.length, unmapped, groups: groups.length, groupsMapped: gMapped.length, gMissing, expanded, newly,
            };
        })()`);
        if (r.error) {
            report[key] = { error: r.error };
            check(`drawer ${key} opens and is in the map`, false, `missing ${sel}`);
            continue;
        }
        const pct = r.total ? Math.round((r.mapped / r.total) * 1000) / 10 : 0;
        report[key] = { ...r, pct };
        groupsAll += r.groups; groupsMapped += r.groupsMapped;
        for (const g of r.gMissing) groupsMissing.push(`${key}: ${g.header || g.at.s}`);
        for (const u of r.unmapped) unmappedAll.push(`${key}: ${u.s} ${u.label ? '(' + u.label + ')' : ''}`);
        if (BIG.has(key)) { totalBig += r.total; totalBigMapped += r.mapped; }
        console.log(`  ${key.padEnd(11)} ${String(r.mapped).padStart(3)}/${String(r.total).padEnd(3)} = ${pct}%  groups ${r.groupsMapped}/${r.groups}  expanded ${r.expanded}`);
        if (BIG.has(key)) check(`${key}: at least 90% of visible controls have an entry`, r.total > 0 && r.mapped / r.total >= 0.9, `${r.mapped}/${r.total} = ${pct}%`);
        else check(`${key}: opens and has entries for its controls`, r.total > 0 && r.mapped >= 1, `${r.mapped}/${r.total} = ${pct}%`);
        if (r.unmapped.length) console.log(`    without entry: ${r.unmapped.map(x => x.s + (x.label ? ' "' + x.label + '"' : '')).slice(0, 12).join(' | ')}${r.unmapped.length > 12 ? ' ... (' + r.unmapped.length + ')' : ''}`);
        if (r.gMissing.length) console.log(`    groups without entry: ${r.gMissing.map(x => x.header || x.at.s).join(' | ')}`);
    }

    check('every drawer has entries for its controls', Object.entries(report).every(([, r]) => !r.error && r.mapped > 0), JSON.stringify(Object.fromEntries(Object.entries(report).map(([k, r]) => [k, r.error || r.pct]))));
    check('every group (inline drawer header) has an entry', groupsAll > 0 && groupsMapped === groupsAll, `${groupsMapped}/${groupsAll}${groupsMissing.length ? ' missing: ' + groupsMissing.slice(0, 10).join(' | ') : ''}`);
    check('at least 90% of all visible controls in the big drawers have an entry', totalBig > 0 && totalBigMapped / totalBig >= 0.9, `${totalBigMapped}/${totalBig} = ${Math.round((totalBigMapped / totalBig) * 1000) / 10}%`);

    // Own page controls (SillyTavern+ layout, quick bar and preset picker): open
    // the picker so its controls exist, then check every visible one has a map entry.
    await evA(`window.__own = null; (async () => {
        const { resolveEl, describe, vis, CONTROL, note } = window.__cov;
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const lay = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        const chip = lay?.querySelector('[data-guide="layout-chip-preset"]');
        if (chip) chip.click();
        for (let i = 0; i < 50; i++) { if (document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot) break; await wait(100); }
        await wait(500);
        const out = { found: [], unmapped: [], total: 0, mapped: 0, picker: !!document.querySelector('[data-stdesk-part="presets"]')?.shadowRoot };
        for (const h of document.querySelectorAll('[data-stdesk-part]')) {
            const r = h.shadowRoot;
            if (!r) continue;
            for (const el of r.querySelectorAll(CONTROL)) {
                if (!vis(el)) continue;
                out.total++;
                const hit = resolveEl(el);
                if (hit) { out.mapped++; out.found.push(hit.id); }
                else out.unmapped.push(describe(el));
            }
        }
        window.__ownNew = note();
        // The menus of the chat and a panel's title.
        const cs = window.__stDesktopPageKit.chatscreen, scan = root => { for (const el of root.querySelectorAll(CONTROL)) { if (!vis(el)) continue; const hit = resolveEl(el); if (hit) { out.mapped++; out.found.push(hit.id); } else out.unmapped.push(describe(el)); } note(); };
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(200);
        const csRoot = document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot;
        await cs.openPlus(); await wait(150); scan(csRoot); cs.close();
        cs.openMessage(0); await wait(150); scan(csRoot); cs.close();
        document.querySelector('#chat .mes .avatar img').click(); await wait(700); scan(document.querySelector('[data-stdesk-part="picture"]').shadowRoot); window.__stDesktopPageKit.picture.close(); // (large beside the chat)
        { const p = document.querySelector('#chat .mes .mes_text'), r = document.createRange(), tr = window.__stDesktopPageKit.parts.plus.translate(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); p.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 500, clientY: 300 })); tr.fromMenu('lantern'); await wait(200); scan(document.querySelector('[data-stdesk-part="translate"]').shadowRoot); tr.close(); getSelection().removeAllRanges(); } // (asks for the language: nothing is sent)
        // The meter and what fills the context; our list for Post-Processing.
        { const lr = document.querySelector('[data-stdesk-part="layout"]').shadowRoot, b = lr.querySelector('.meter'); await window.__stDesktopPageKit.sent.fresh(); await wait(300); b.click(); await wait(300); scan(lr.querySelector('.menu')); b.click();
          const s = document.querySelector('#custom_prompt_post_processing'); s.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); await wait(200); scan(document.querySelector('[data-stdesk-part="setting-pics"]').shadowRoot); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(100); }
        { const n = SillyTavern.getContext().chat.length, del = () => [...csRoot.querySelectorAll('.item')].find(e => e.textContent.trim() === 'Delete');
          cs.openMessage(n - 1); await wait(150); del()?.click(); await wait(600); scan(csRoot); csRoot.querySelector('.undo button')?.click(); for (let i = 0; i < 40 && SillyTavern.getContext().chat.length !== n; i++) await wait(100); await wait(600); }
        // The Quick settings, and what is behind ⋯ in the preset window.
        { // (a preset whose maker marked settings: seven, one of them changed)
            const m = (await import('/scripts/openai.js')).promptManager; m.serviceSettings.prompts.push({ identifier: 'mc-settings', name: 'mc', role: 'system', content: Array.from({ length: 7 }, (_, i) => '{{// @setting S' + i + ' | number | x | default 5 }}{{setvar::mc' + i + '::' + i + '}}').join('') + '{{setvar::mcplain::5}}{{getvar::mcplain}}', system_prompt: false, marker: false }); m.getPromptOrderForCharacter(m.activeCharacter).unshift({ identifier: 'mc-settings', enabled: true });
            // (and a prompt with versions and a star)
            m.serviceSettings.extensions = { ...m.serviceSettings.extensions, st_desktop_quick: [{ p: 'mc-settings' }], st_desktop_versions: { main: { on: 'b', star: true, list: [{ id: 'original', name: 'Original', body: { content: 'x' } }, { id: 'b', name: 'B' }] } } }; }
        { const ai = lay.querySelector('[data-guide="layout-chip-ai"]'), tokens = document.querySelector('#openai_max_tokens'), was = tokens.value;
          const put = v => { tokens.value = v; jQuery(tokens).trigger('input'); };
          put(String(+was + 7)); await wait(1800); // (Save is there only with something to save)
          const quick = () => document.querySelector('[data-stdesk-part="quick"]').shadowRoot; ai.click(); await wait(900); scan(quick());
          // (and the list of what could be a setting)
          quick().querySelector('[data-guide="ai-setting-add"]').click(); await wait(200); scan(quick()); quick().querySelector('[data-guide="ai-offer-done"]').click(); await wait(200); ai.click(); put(was); await wait(300); }
        { const w = document.querySelector('[data-stdesk-part="presets"]').shadowRoot, esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          localStorage.setItem('stdesk-presets.details', '1');
          const pm = SillyTavern.getContext().getPresetManager('openai'), first = pm.getSelectedPresetName(), own = ['Coverage v1.0', 'Coverage v2.0']; // (two to sort)
          for (const n of own) await pm.savePreset(n, structuredClone(pm.getCompletionPresetByName(first)));
          pm.selectPreset(pm.findPreset(first)); await wait(600);
          chip.click(); await wait(500);
          const item = t => [...w.querySelectorAll('.menu-item')].find(x => x.textContent.trim() === t);
          w.querySelector('.row .more').click(); await wait(100); scan(w); item('Star')?.click(); await wait(400); scan(w); // (with a star there are sections)
          w.querySelector('.top .more').click(); await wait(100); scan(w);
          const sort = item('Sort for me'); if (sort && !sort.disabled) { sort.click(); await wait(500); [...w.querySelectorAll('.dlg button, [role=dialog] button')].find(b => b.textContent.trim() === 'Apply')?.click(); await wait(500); w.querySelector('.top .more').click(); await wait(100); scan(w); }
          for (let i = 0; i < 4; i++) { esc(); await wait(80); }
          localStorage.removeItem('stdesk-presets.details'); for (const n of own) await pm.deletePreset(n);
          // The kinds are there with a text completion connection only.
          const api = document.querySelector('#main_api'), was = api.value, to = v => { api.value = v; api.dispatchEvent(new Event('change', { bubbles: true })); };
          to('textgenerationwebui'); await wait(900); chip.click(); await wait(500); scan(w); for (let i = 0; i < 3; i++) { esc(); await wait(80); } to(was); await wait(900); }
        for (const k of ['ai', 'settings']) { const b = lay.querySelector('[data-guide="layout-open-' + k + '"]'); if (k === 'ai') window.__stDesktopPageKit.parts.layout.openDrawer('#left-nav-panel'); else b.click(); await wait(500); scan(lay.querySelector('.ptitle.left')); b.click(); await wait(400); }
        // The characters and chats, with more chats than are shown at first, and an extension's icon in the strip.
        const people = window.__stDesktopPageKit.people, ctx = SillyTavern.getContext(), ch = ctx.characters[ctx.characterId], many = Array.from({ length: 12 }, (_, i) => 'Coverage ' + i);
        const post = (url, body) => fetch(url, { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify(body) });
        for (const f of many) await post('/api/chats/save', { avatar_url: ch.avatar, ch_name: ch.name, file_name: f, force: true, chat: [{ user_name: 'User', character_name: ch.name, create_date: new Date().toISOString(), chat_metadata: {} }, { name: ch.name, is_user: false, is_system: false, send_date: new Date().toISOString(), mes: 'x', extra: {} }] });
        document.querySelector('#top-settings-holder').insertAdjacentHTML('beforeend', '<div id="cov-extra" class="drawer"><div class="drawer-toggle"><div class="drawer-icon fa-solid fa-gem" title="Coverage"></div></div></div>');
        await ctx.eventSource.emit(ctx.eventTypes.CHAT_CREATED, 'x');
        people.setMode('list'); people.show('list'); await wait(900); // (our list; SillyTavern's own is the default)
        const pRoot = document.querySelector('[data-stdesk-part="people"]').shadowRoot;
        scan(pRoot); scan(lay.querySelector('.rail'));
        for (const id of ['people-add', 'people-filter']) { pRoot.querySelector('[data-guide="' + id + '"]').click(); await wait(150); scan(csRoot); cs.close(); }
        // a chat deleted, "Deleted lately", and back; an error with its button
        // the chats in the header and its ⋯ (page/chatbar.js); a second chat, so there is one to go back to
        { const press = async (s, ms = 700) => { lay.querySelector(s)?.click(); await wait(ms); scan(lay); }, bar = window.__stDesktopPageKit.people.bar; await bar.add(); await wait(900);
          const all = SillyTavern.getContext().characters; all.push({ name: 'Somebody else', avatar: 'somebody-else.png', date_last_chat: Date.now(), data: {} }); // (only for this page: the clone may have a single one)
          await press('.quick-chat'); all.pop(); await press('.cb-row.now [data-guide="chat-bar-rename"]', 200); window.__stDesktopPageKit.esc.run?.(); lay.querySelector('.quick-chat').click(); await wait(200); await press('.quick .more', 300); lay.querySelector('.quick .more').click(); await wait(200); await bar.back(); await wait(900); }
        { const bin = [...pRoot.querySelectorAll('.row.chat')].find(r => !r.classList.contains('now'))?.querySelector('[data-guide="people-delete"]'); bin?.click(); for (let i = 0; i < 60 && !pRoot.querySelector('.row.gone'); i++) await wait(100); pRoot.querySelector('.row.gone .open')?.click(); await wait(300); scan(pRoot); pRoot.querySelector('.row.back .put')?.click(); await wait(1500);
          window.toastr?.error('Unauthorized', 'Chat Completion API'); await wait(400); if (document.querySelector('.stdesk-steps')) scan(document.querySelector('.stdesk-steps')); window.toastr?.remove(); }
        { const s = document.querySelector('#char-management-dropdown'); s.value = [...s.options].find(o => o.id === 'renameCharButton').value; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(900); // (page/rename.js: under SillyTavern's question)
          const d = [...document.querySelectorAll('dialog[open]')].at(-1), i = d?.querySelector('.popup-input'), r = d?.querySelector('[data-stdesk-part="rename"]')?.shadowRoot; if (i && r) { i.value = '*** Coverage ***'; i.dispatchEvent(new Event('input', { bubbles: true })); scan(r); } d?.querySelector('.popup-button-cancel')?.click(); await wait(400); window.toastr?.remove(); }
        people.show('card'); await wait(300); scan(pRoot);
        { const g = window.__stDesktopPageKit.parts.plus.greetings?.(); if (g) { localStorage.setItem('stdesk-greetings.style', '{"stars":"strip"}'); g.disable(); g.enable(); await wait(200); scan(document.querySelector('#first_message_div')); g.open(-1); await wait(300); scan(document.querySelector('[data-stdesk-part="greetings-dialog"]')?.shadowRoot); g.close(); localStorage.removeItem('stdesk-greetings.style'); } }
        document.querySelector('#cov-extra').remove();
        for (const f of many) await post('/api/chats/delete', { avatar_url: ch.avatar, chatfile: f + '.jsonl' });
        lay.querySelector('.ptitle.left .close').click(); await wait(400);
        // Also briefly open the Model quick-bar dropdown so its search box is verified.
        const modelChip = lay?.querySelector('[data-guide="layout-chip-model"]');
        if (modelChip) {
            modelChip.click();
            await wait(120);
            const menu = lay.querySelector('.menu');
            if (menu && !menu.hidden) {
                for (const el of menu.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
                note();
            }
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await wait(80);
        }
        // Also open Find briefly so its visible controls (including result items) are checked.
        const plusPart = window.__stDesktopPageKit?.parts?.plus;
        if (plusPart && typeof plusPart.openFind === 'function') {
            plusPart.openFind();
            await wait(150);
            const pr = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot;
            const fi = pr?.querySelector('.find-input');
            if (fi) { fi.value = 'lantern'; fi.dispatchEvent(new Event('input')); await wait(200); } // (a hit in the chat has Replace)
            if (pr) {
                for (const el of pr.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
            }
            note();
            plusPart.closeFind?.();
        }
        // Also open Radial Pie Wheel and its Customizer briefly so all 17C controls are verified.
        const wheelPart = window.__stDesktopPageKit?.parts?.wheel;
        if (wheelPart && typeof wheelPart.openAt === 'function') {
            wheelPart.openAt(640, 380);
            await wait(120);
            const wr = document.querySelector('[data-stdesk-part="wheel"]')?.shadowRoot;
            if (wr) {
                for (const el of wr.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
            }
            note();
            wheelPart.close?.();
            wheelPart.openCustomizer?.();
            await wait(120);
            if (wr) {
                for (const el of wr.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
            }
            note();
            wheelPart.closeCustomizer?.();
        }
        // Also open Chat Search & Replace with Replace and Scope expanded so all 17D controls are verified.
        const cfPart = window.__stDesktopPageKit?.parts?.chatfind;
        if (cfPart && typeof cfPart.open === 'function') {
            cfPart.open({ replace: true });
            cfPart.setScopeExpanded?.(true);
            await wait(160);
            const cfr = document.querySelector('[data-stdesk-part="chatfind"]')?.shadowRoot;
            if (cfr) {
                for (const el of cfr.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
            }
            note();
            cfPart.close?.();
        }
        // Also exercise Prompt Manager Pro (17E) toolbar, selector, bulk bar, context menu, migrate & group modals.
        const pmPart = window.__stDesktopPageKit?.parts?.promptmgr;
        if (pmPart && typeof pmPart.openContextMenu === 'function') {
            const scanShadow = r => {
                if (!r) return;
                for (const el of r.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
            };
            const layBtn = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot?.querySelector('[data-guide="layout-open-ai"]') && document.querySelector('#ai-config-button .drawer-toggle');
            const leftPanel = document.querySelector('#left-nav-panel');
            const wasOpen = leftPanel?.classList.contains('openDrawer');
            if (!wasOpen && layBtn) { layBtn.click(); await wait(200); }
            await pmPart.sync?.();
            await wait(150);
            const plRoot = document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot;
            const poRoot = document.querySelector('[data-stdesk-part="promptlist-ov"]')?.shadowRoot;
            if (plRoot) {
                scanShadow(plRoot);
                note();
                plRoot.querySelector('.row .name')?.focus?.();
                await wait(60);
                scanShadow(plRoot);
                note();
                plRoot.querySelector('.tb .more')?.click();
                await wait(80);
                if (poRoot) scanShadow(poRoot);
                note();
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                await wait(60);
                plRoot.querySelector('.add')?.click();
                await wait(80);
                if (poRoot) scanShadow(poRoot);
                note();
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                await wait(60);
            }
            const firstId = plRoot?.querySelector('.row[data-id]')?.dataset?.id || document.querySelector('#completion_prompt_manager_list li.completion_prompt_manager_prompt[data-pm-identifier]')?.dataset?.pmIdentifier;
            const pmr = document.querySelector('[data-stdesk-part="promptmgr"]')?.shadowRoot;
            if (firstId) {
                await pmPart.openContextMenu?.(firstId, 400, 300);
                await wait(100);
                scanShadow(poRoot || pmr);
                note();
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                await wait(60);
                await pmPart.openMigrateDialog?.([firstId]);
                await wait(140);
                scanShadow(pmr);
                note();
                pmPart.closeMigrateDialog?.();
                pmPart.openGroupDialog?.([firstId]);
                await wait(100);
                scanShadow(pmr);
                note();
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            }
            if (!wasOpen && layBtn) { layBtn.click(); await wait(160); }
        }
        // Also exercise Universal Prompt IDE modal (17F) so all ui-plus-ide-* entries are verified.
        const idePart = window.__stDesktopPageKit?.parts?.ide;
        if (idePart && typeof idePart.openModalForTextarea === 'function') {
            const ta = document.querySelector('#persona_description') || document.querySelector('#description_textarea');
            if (ta) {
                await idePart.openModalForTextarea(ta, 'Coverage Check');
                await wait(160);
                for (const b of document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot.querySelectorAll('.modal-head button')) if (b.title === 'More') b.click();
                for (const el of document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot.querySelectorAll(CONTROL)) { if (!vis(el)) continue; out.total++; const hit = resolveEl(el); if (hit) { out.mapped++; out.found.push(hit.id); } else out.unmapped.push(describe(el)); }
                document.querySelector('[data-stdesk-part="ide-modal"]').shadowRoot.querySelector('[data-stdesk-ide-editor]')?.shadowRoot?.querySelector('.cm-content') && idePart.getState().modalOpen && window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }));
                const modalSr = document.querySelector('[data-stdesk-part="ide-modal"]')?.shadowRoot;
                const edHost = modalSr?.querySelector('[data-stdesk-ide-editor]');
                const edSr = edHost?.shadowRoot;
                if (edSr) {
                    for (const el of edSr.querySelectorAll(CONTROL)) {
                        if (!vis(el)) continue;
                        out.total++;
                        const hit = resolveEl(el);
                        if (hit) { out.mapped++; out.found.push(hit.id); }
                        else out.unmapped.push(describe(el));
                    }
                }
                note();
                idePart.closeModalIde?.();
                await wait(80);
            }
        }
        // The editor in SillyTavern's own prompt form has two buttons more (Batch P2), and a small form behind each.
        const pmod = (await import('/scripts/openai.js')).promptManager, anyPrompt = pmod?.serviceSettings?.prompts?.find(p => p && !p.marker);
        if (idePart && anyPrompt) {
            const left = document.querySelector('#left-nav-panel'), was = left?.classList.contains('openDrawer');
            if (!was) window.__stDesktopPageKit.parts.layout?.openDrawer?.('#left-nav-panel');
            pmod.clearEditForm(); pmod.loadPromptIntoEditForm(anyPrompt); pmod.showPopup();
            const inline = () => document.querySelector('.stdesk-ide-host-inline [data-stdesk-ide-editor]')?.shadowRoot;
            for (let i = 0; i < 60 && !inline()?.querySelector('.cm-content'); i++) await wait(100);
            await wait(300);
            inline()?.querySelector('[data-guide="ui-plus-ide-setting"]')?.click();
            await wait(120);
            for (const el of inline()?.querySelectorAll(CONTROL) || []) {
                if (!vis(el)) continue;
                out.total++;
                const hit = resolveEl(el);
                if (hit) { out.mapped++; out.found.push(hit.id); }
                else out.unmapped.push(describe(el));
            }
            note();
            pmod.hidePopup();
            if (!was) window.__stDesktopPageKit.parts.layout?.closeAll?.();
            await wait(300);
        }
        // The prompt editor (Batch 25): list with its menus, several chosen, what is sent.
        // the pin of the panels (page/panels.js): at a setting under the mouse, while "All settings" are shown
        {
            const lay = window.__stDesktopPageKit?.parts?.layout, more = () => document.querySelector('#user-settings-block [data-stdesk-part="panel-more"]')?.shadowRoot.querySelector('button');
            lay?.openDrawer?.('#user-settings-block'); await new Promise(r => setTimeout(r, 500));
            const shut = more()?.textContent === 'All settings'; if (shut) more().click(); await new Promise(r => setTimeout(r, 200));
            document.querySelector('#fast_ui_mode')?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true })); await new Promise(r => setTimeout(r, 100));
            const p = document.querySelector('[data-stdesk-part="panel-pin"]')?.shadowRoot.querySelector('button:not([hidden])'); if (p) window.__seen.add(p.dataset.guide);
            if (shut) more()?.click();
        }
        const pePart = window.__stDesktopPageKit?.parts?.prompteditor;
        if (pePart?.isOn?.()) {
            await pePart.open({ id: 'main' });
            await wait(900);
            const per = document.querySelector('[data-stdesk-part="prompteditor"]')?.shadowRoot;
            const plRootPe = document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot;
            const poRootPe = document.querySelector('[data-stdesk-part="promptlist-ov"]')?.shadowRoot;
            const scanPe = () => { for (const el of [...per.querySelectorAll(CONTROL), ...(plRootPe?.querySelectorAll(CONTROL) || []), ...(poRootPe?.querySelectorAll(CONTROL) || [])]) { if (!vis(el)) continue; out.total++; const hit = resolveEl(el); if (hit) { out.mapped++; out.found.push(hit.id); } else out.unmapped.push(describe(el)); } note(); };
            { // (a prompt that isn't linked shows a line at the end of the list)
                const m = (await import('/scripts/openai.js')).promptManager, lone = { identifier: 'map-lone', name: 'Lone', role: 'system', content: 'x' };
                const own = m.serviceSettings.extensions, two = m.getPromptOrderForCharacter(m.activeCharacter).filter(o => o.enabled).slice(0, 2).map(o => o.identifier); m.serviceSettings.extensions = { ...own, st_desktop_apart: { groups: [{ ids: two }] } }; // (two that don't go together have a sign)
                m.serviceSettings.prompts.push(lone); m.render(false); await wait(400); plRootPe.querySelector('.loose')?.scrollIntoView({ block: 'center' }); await wait(120); scanPe();
                plRootPe.querySelector('.clash')?.scrollIntoView({ block: 'center' }); await wait(120); scanPe(); m.serviceSettings.extensions = own; m.serviceSettings.prompts.splice(m.serviceSettings.prompts.indexOf(lone), 1); m.render(false); await wait(300);
            }
            for (const sel of ['.how', '.full', '.own', '.more']) { per.querySelector(sel)?.click(); await wait(120); scanPe(); }
            const names = plRootPe?.querySelectorAll('.row .name') || [];
            for (const n of [names[0], names[1]]) n?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, composed: true }));
            await wait(100); scanPe();
            // A section, where a filled-in part comes from, what changed, Undo.
            const press = async (sel, name, root = per) => { [...(root?.querySelectorAll(sel) || [])].find(b => b.textContent.trim().startsWith(name))?.click(); await wait(200); };
            await press('.many button', 'Section', plRootPe); scanPe();
            await pePart.open({ id: 'charDescription' }); await wait(300); scanPe();
            await pePart.open({ add: true }); await wait(400); per.querySelector('.more').click(); await wait(100); await press('.menu button', 'What changed'); scanPe();
            const added = [...(plRootPe?.querySelectorAll('.row .name') || [])].find(n => n.textContent.trim() === 'New prompt');
            if (added) { added.click(); await wait(300); [...(plRootPe?.querySelectorAll('.row .name') || [])].find(n => n.textContent.trim() === 'New prompt')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 400, clientY: 300 })); await wait(100); await press('.menu button', 'Delete', poRootPe); scanPe(); }
            // The regexes of a preset: at the prompt, and all of them.
            const oai = (await import('/scripts/openai.js')).oai_settings, wasExt = oai.extensions, mainText = String(oai.prompts.find(p => p.identifier === 'main')?.content || '').match(/[A-Za-z][A-Za-z ]{7,}/)?.[0] || 'nothing here';
            pePart.close(); oai.extensions = { ...(wasExt || {}), regex_scripts: [{ id: 'cov-rx', scriptName: 'Coverage', findRegex: '/' + mainText.trim() + '/', replaceString: '', trimStrings: [], placement: [2], disabled: true, markdownOnly: true }], st_desktop_regex: { links: { 'cov-rx': ['main'] } }, st_desktop_versions: { main: { on: 'b', list: [{ id: 'original', name: 'Original', body: { content: 'x' } }, { id: 'b', name: 'B' }] } } };
            await pePart.open({ id: 'main' }); await wait(500); per.querySelector('.regex .fold')?.click(); await wait(100); per.querySelector('.regex .rx .name')?.click(); await wait(100); scanPe();
            per.querySelector('.more').click(); await wait(100); await press('.menu button', 'All regexes'); scanPe(); per.querySelector('.rxall .rx .name')?.click(); await wait(100); scanPe(); await press('.rxall .set button', 'More'); scanPe();
            per.querySelector('.rxall .rxtop .ico').click(); await wait(100); scanPe(); await press('.menu button', 'Quick Regex'); scanPe(); await press('.rxall .set button', 'Only the last'); scanPe(); await press('.rxall button', 'Cancel');
            // (SillyTavern may have saved it meanwhile: saved again without it, or the next run finds it)
            pePart.close(); oai.extensions = wasExt; await (await import('/script.js')).saveSettings(); await pePart.open({ id: 'main' }); await wait(200);
            await pePart.setView('sent'); await wait(500); scanPe();
            // Two in the chat that aren't sent as they stand in the list: a sign there
            pePart.close(); const two = ['main', 'jailbreak'].map(id => oai.prompts.find(p => p.identifier === id)).filter(Boolean), wasTwo = two.map(p => ({ content: p.content, role: p.role, injection_position: p.injection_position, injection_depth: p.injection_depth, injection_order: p.injection_order }));
            two.forEach((p, i) => Object.assign(p, { role: i ? 'assistant' : 'system', content: 'Coverage ' + i, injection_position: 1, injection_depth: 1, injection_order: 100 })); await window.__stDesktopPageKit.sent?.fresh(); await wait(200); await pePart.open({ id: 'main' }); await wait(300); scanPe();
            two.forEach((p, i) => { for (const [k, v] of Object.entries(wasTwo[i])) if (v === undefined) delete p[k]; else p[k] = v; }); pePart.close(); await wait(80);
        }
        // Also exercise Advanced Prompt Studio (17G) with an open Inspector and Frame so all ui-plus-studio-* entries are verified.
        const nsPart = window.__stDesktopPageKit?.parts?.nodestudio;
        if (nsPart && typeof nsPart.open === 'function') {
            await nsPart.open();
            await wait(220);
            const firstPromptId = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot?.querySelector('.node[data-node-id]')?.dataset?.nodeId;
            if (firstPromptId) {
                await nsPart.openInspector?.(firstPromptId);
                await wait(160);
            }
            const nsRoot = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot;
            const scanRec = r => {
                if (!r) return;
                for (const el of r.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
                for (const sub of r.querySelectorAll('*')) if (sub.shadowRoot) scanRec(sub.shadowRoot);
            };
            // Temporarily create a frame to verify ui-plus-studio-frame controls too, then ungroup.
            if (firstPromptId) {
                nsRoot?.querySelector('.node[data-node-id="' + CSS.escape(firstPromptId) + '"]')?.click();
                await wait(60);
                nsPart.createFrameFromSelection?.('CovFrame');
                await wait(100);
            }
            scanRec(nsRoot);
            note();
            nsPart.openDryRunPreview?.();
            await wait(100);
            scanRec(nsRoot);
            note();
            await nsPart.doUndo?.(); await wait(60);
            nsPart.close?.();
            await wait(80);
        }
        // Also exercise Interactive Tutorial welcome card (Batch 18) so ui-plus-tutorial is verified.
        const tutPart = window.__stDesktopPageKit?.parts?.tutorial;
        if (tutPart && typeof tutPart.open === 'function') {
            await tutPart.open({ restart: true });
            await wait(120);
            const tr = document.querySelector('[data-stdesk-part="tutorial"]')?.shadowRoot;
            if (tr) {
                for (const el of tr.querySelectorAll(CONTROL)) {
                    if (!vis(el)) continue;
                    out.total++;
                    const hit = resolveEl(el);
                    if (hit) { out.mapped++; out.found.push(hit.id); }
                    else out.unmapped.push(describe(el));
                }
            }
            note();
            tutPart.close?.();
            await wait(60);
        }
        // The page "SillyTavern+" (also with something switched off and the question before a reset) and the keys.
        const hubPart = window.__stDesktopPageKit?.parts?.plus;
        for (const [part, open, close] of [['plus-page', 'openPage', 'closePage'], ['plus-keys', 'openKeys', 'closeKeys']]) {
            hubPart?.[open]?.();
            await wait(400);
            const hr = document.querySelector('[data-stdesk-part="' + part + '"]')?.shadowRoot;
            hr?.querySelector('[data-id="reset"]')?.click();
            await wait(60);
            let n = 0;
            for (const el of hr?.querySelectorAll(CONTROL) || []) {
                if (!vis(el)) continue;
                n++; out.total++;
                const hit = resolveEl(el);
                if (hit) { out.mapped++; out.found.push(hit.id); }
                else out.unmapped.push(describe(el));
            }
            if (!n) out.unmapped.push({ s: part, label: 'did not open' });
            note();
            hubPart?.[close]?.();
            await wait(60);
        }
        return out;
    })().then(r => { window.__own = { r }; }, e => { window.__own = { e: String(e.stack || e) }; }); 'ok'`);
    await until(() => evA(`!!window.__own`), 150000, 250); const walk = await evA(`window.__own`); if (!walk?.r) throw new Error(`the walk: ${walk?.e || 'not done in time'}`); const own = walk.r;
    const ownPct = own.total ? Math.round((own.mapped / own.total) * 1000) / 10 : 0;
    check('SillyTavern+ controls (rail, quick bar, preset picker) all have an entry', own.picker && own.total > 0 && own.unmapped.length === 0, `${own.mapped}/${own.total} = ${ownPct}%${own.unmapped.length ? ' missing: ' + own.unmapped.map(x => x.s + ' "' + x.label + '"').slice(0, 8).join(' | ') : ''}`);
    await evA(`(() => { const lay = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot; const chip = lay?.querySelector('[data-guide="layout-chip-preset"]'); if (chip) chip.click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 'ok'; })()`);
    await sleep(300);

    // "All settings" at the end of the panels.
    await until(() => evA(`!!document.querySelector('[data-stdesk-part="panel-more"]')?.shadowRoot`), 8000, 100);
    const basicOwn = await evA(`(() => {
        const { resolveEl, describe, vis, CONTROL, note } = window.__cov;
        const out = { total: 0, mapped: 0, unmapped: [] };
        for (const h of document.querySelectorAll('[data-stdesk-part="panel-more"]')) {
            const r = h.shadowRoot;
            if (!r) continue;
            for (const el of r.querySelectorAll(CONTROL)) {
                out.total++;
                if (resolveEl(el)) out.mapped++;
                else out.unmapped.push(describe(el));
            }
        }
        note();
        return out;
    })()`);
    check('"All settings" has a map entry in every panel', basicOwn.total > 0 && basicOwn.unmapped.length === 0, `${basicOwn.mapped}/${basicOwn.total}`);

    // Main buttons: SillyTavern's top drawer icons, the send form, options menu, message buttons.
    const main = await evA(`(async () => {
        const { resolveEl, describe, vis, CONTROL, note } = window.__cov;
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const classify = (els, scope, requireVis = true) => {
            const out = [];
            const seen = new Set();
            for (const el of els) {
                if (!el || seen.has(el)) continue;
                seen.add(el);
                if (requireVis && !vis(el)) continue;
                const hit = resolveEl(el);
                out.push(hit ? { ok: true, id: hit.id } : { ok: false, at: describe(el), text: (el.innerText || el.title || '').trim().slice(0, 40) });
            }
            return { scope, total: out.length, mapped: out.filter(x => x.ok).length, missing: out.filter(x => !x.ok) };
        };
        const out = {};
        out.topIcons = classify([...document.querySelectorAll('#top-settings-holder .drawer-icon')], 'top icons', false);
        out.sendForm = classify([...document.querySelectorAll('#send_form')].flatMap(f => [...f.querySelectorAll(CONTROL)]), 'send form');
        // (SillyTavern's own menu stays closed: + shows its entries)
        out.options = classify([...document.querySelectorAll('#options .options-content > a, #options .options-content button')], 'options menu', false);
        const last = document.querySelector('#chat > .mes:last-child');
        out.message = classify(last ? [...last.querySelectorAll(CONTROL)] : [], 'last message');
        const tpl = document.querySelector('#message_template');
        out.messageTemplate = classify(tpl ? [...tpl.querySelectorAll('.mes_buttons .mes_button, .mes_edit_buttons > div, .swipe_left, .swipe_right, .mes_reasoning_actions .mes_button, .mes_reasoning_actions .menu_button')] : [], 'message template', false);
        out.newly = note();
        return out;
    })()`);
    for (const k of ['topIcons', 'sendForm', 'options', 'message', 'messageTemplate']) {
        const m = main[k];
        check(`main buttons: ${m.scope} have entries`, m.total > 0 && m.missing.length === 0, `${m.mapped}/${m.total}${m.missing.length ? ' missing: ' + m.missing.map(x => x.at.s + ' "' + x.text + '"').slice(0, 8).join(' | ') : ''}`);
    }

    // Bar map: every bar selector finds its control in the top bar.
    const bar = await a.page('stbar.html');
    const barCheck = await bar.ev(`(() => {
        const out = { total: 0, missing: [] };
        for (const e of ${JSON.stringify(MAP.bar || [])}) {
            out.total++;
            const ok = (e.sel || []).some(sel => { try { return !!document.querySelector(sel); } catch { return false; } });
            if (!ok) out.missing.push(e.id);
        }
        return out;
    })()`);
    check('bar entries all find their controls in the top bar', barCheck.total > 0 && barCheck.missing.length === 0, `${barCheck.total - barCheck.missing.length}/${barCheck.total}${barCheck.missing.length ? ' missing: ' + barCheck.missing.slice(0, 10).join(', ') : ''}`);

    // Entries with no control anywhere in this capture (SillyTavern changed or a selector is stale).
    const seenIds = new Set(await evA(`[...window.__seen]`));
    // ("from": a control that came with that version of SillyTavern)
    const older = v => { const [a, b] = String(v).split('.').map(Number), [x, y] = String(version?.version || version || '').split('.').map(Number); return x < a || (x === a && y < b); };
    const stale = MAP.page.filter(e => !seenIds.has(e.id) && !['ui-plus-recorder' /* only in the Developer app: recorder.mjs */, 'layout-addons-item', 'layout-addons-manage', 'char-addon-btn', 'char-addon-notice' /* only with an add-on on: addons43.mjs */, 'ui-plus-fit-all' /* only with a model that takes two of the sliders in sight: modelfit62.mjs */].includes(e.id) && !(e.from && older(e.from))).map(e => e.id);
    const out = {
        version,
        seen: seenIds.size, total: MAP.page.length,
        drawers: report,
        groups: { all: groupsAll, mapped: groupsMapped, missing: groupsMissing },
        totals: { big: totalBig, bigMapped: totalBigMapped, pct: totalBig ? Math.round((totalBigMapped / totalBig) * 1000) / 10 : 0 },
        own, main: Object.fromEntries(Object.entries(main).filter(([k]) => k !== 'newly')),
        unmappedAll, stale,
    };
    fs.mkdirSync(RUNS, { recursive: true });
    fs.writeFileSync(path.join(RUNS, 'mapcoverage-report.json'), JSON.stringify(out, null, 1));
    console.log(`  entries without a control in this capture: ${stale.length ? stale.join(', ') : '(none)'}`);
    console.log(`  controls without an entry in the drawers: ${unmappedAll.length ? unmappedAll.length + ' (full list in mapcoverage-report.json)' : '(none)'}`);
    check('every page entry still finds a control somewhere in SillyTavern', stale.length === 0, stale.length ? stale.slice(0, 30).join(', ') : `${seenIds.size}/${MAP.page.length}`);
    check('no visible control in a drawer is left without an entry', unmappedAll.length === 0, unmappedAll.length ? unmappedAll.slice(0, 12).join(' | ') : '0');
} finally {
    try { if (a) await a.quit(); } catch { /* gone */ }
    keep();
}
finish();
