// SillyTavern+ preset library (Batch 14): one picker over SillyTavern's own
// preset selects. 500 OpenAI presets with odd names, search, keys, details
// (stats, prompts, tokens, notes), unsaved changes, Sort for me with preview
// and undo, folders, drag, multi-select, menus, rename/duplicate/delete/
// export/import through SillyTavern, the other preset kinds, same name in two
// kinds, Connection Manager switching presets, NemoPresetExt and preset-cards
// installed, a launcher profile switch, and the master switch on and off.
// Needs ST_CLONE (a throwaway SillyTavern; its OpenAI Settings folder is
// seeded here and restored afterwards) and ST_RUNS. Nothing reaches an AI
// provider.
import fs from 'fs';
import path from 'path';
import { isDeepStrictEqual } from 'node:util';
import { launch, check, finish, sleep, RUNS, CLONE, TEST_SETTINGS } from './lib.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const CLONE_SETTINGS = path.join(CLONE, 'data', 'default-user', 'settings.json');
const hadSettings = fs.existsSync(CLONE_SETTINGS) ? fs.readFileSync(CLONE_SETTINGS) : null;
skipWelcome(CLONE);
const NAME = 'pluspresets';
const DATA = path.join(RUNS, NAME);
const FAKE_ST = path.join(RUNS, 'pluspresets-st2');
const OPENAI_DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
const clonedStore = p => p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const cloneKey = clonedStore(CLONE);
const STORE = path.join(DATA, 'plus', 'presets.json');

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

// ---- seed 500 OpenAI presets (Default + 499 made-up) ----
const LONG = 'Very long preset name ' + 'x'.repeat(120) + ' end';
const ODD = "Léon's “Epic” {v2} — 100% [🔥] + notes & more";
const SPECIAL = {
    'Writer v1.0': { temperature: 0.7, openai_max_context: 4096, openai_max_tokens: 200 },
    'Writer v1.2': { temperature: 0.8 },
    'Writer v1.10': { temperature: 0.85 },
    'Writer v2.0': { temperature: 0.9, openai_max_context: 8192, openai_max_tokens: 512 },
    'DeepSeek 2024-05-01': { temperature: 0.6 },
    'DeepSeek 2024-06-01': { temperature: 0.65 },
    [ODD]: { temperature: 1.1 },
    '🎭 Roleplay ✨': { temperature: 1.2, openai_max_context: 16384, openai_max_tokens: 1024 },
    [LONG]: { temperature: 1.3 },
};
const SEEDED = Object.keys(SPECIAL);
for (let i = 1; i <= 490; i++) SEEDED.push(`Test preset ${String(i).padStart(3, '0')}`);
const baseText = fs.readFileSync(path.join(OPENAI_DIR, 'Default.json'), 'utf8');
const baseJson = JSON.parse(baseText);
const hadBefore = new Map();
for (const f of fs.readdirSync(OPENAI_DIR)) {
    const p = path.join(OPENAI_DIR, f);
    if (fs.statSync(p).isFile()) hadBefore.set(f, fs.readFileSync(p));
}
for (const n of SEEDED) {
    fs.writeFileSync(path.join(OPENAI_DIR, n + '.json'), JSON.stringify({ ...baseJson, ...(SPECIAL[n] || {}) }, null, 4));
}
fs.rmSync(FAKE_ST, { recursive: true, force: true });
fs.mkdirSync(FAKE_ST, { recursive: true });
fs.writeFileSync(path.join(FAKE_ST, 'server.js'), '');
fs.writeFileSync(path.join(FAKE_ST, 'package.json'), JSON.stringify({ name: 'sillytavern', version: '0.0.1' }));

const restorePresets = () => {
    try {
        for (const f of fs.readdirSync(OPENAI_DIR)) {
            if (!hadBefore.has(f)) { try { fs.unlinkSync(path.join(OPENAI_DIR, f)); } catch { /* gone */ } }
        }
        for (const [f, buf] of hadBefore) fs.writeFileSync(path.join(OPENAI_DIR, f), buf);

} catch (e) { console.log('cleanup of seeded presets failed:', e.message); }
};

const readStore = () => { try { return JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch { return null; } };
const kindLib = (k = 'openai', folder = cloneKey) => readStore()?.libraries?.[folder]?.kinds?.[k] || null;
const metaOf = (name, k = 'openai', folder = cloneKey) => kindLib(k, folder)?.presets?.[name] || null;
// Page-side helpers, kept in one place on window.__t (one shadow root each).
const installHelpers = P => P.ev(`(() => {
    const HOST = '[data-stdesk-part="presets"]';
    const host = () => document.querySelector(HOST);
    const root = () => host() && host().shadowRoot ? host().shadowRoot : null;
    const q = s => (root() ? root().querySelector(s) : null);
    const qa = s => (root() ? [...root().querySelectorAll(s)] : []);
    const allRows = () => {
        const seen = new Set();
        return qa('.row').filter(r => { const n = r.dataset.name; if (seen.has(n)) return false; seen.add(n); return true; });
    };
    const names = () => allRows().map(r => r.dataset.name);
    const row = (name, section = 'all') => {
        const scope = section ? q('[data-section="' + section + '"]') : root();
        return scope ? [...scope.querySelectorAll('.row')].find(r => r.dataset.name === name) || null : null;
    };
    const folderRow = name => qa('.folder-row[data-folder]').find(r => r.querySelector('.fname') && r.querySelector('.fname').textContent === name) || null;
    const mouse = (type, init = {}) => new MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true }, init));
    const open = (sel = '#settings_preset_openai') => {
        const s = document.querySelector(sel);
        const t0 = performance.now();
        s.dispatchEvent(mouse('mousedown', { button: 0 }));
        const dt = performance.now() - t0;
        const o = q('.overlay');
        return { dt, visible: !!o && !o.hidden, rows: allRows().length };
    };
    const overlay = () => { const o = q('.overlay'); return !!o && !o.hidden; };
    const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }));
    const key = (k, opts = {}) => document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true, composed: true }, opts)));
    const search = text => {
        const s = q('.search');
        s.value = text;
        s.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        return allRows().length;
    };
    const clickRow = (name, opts = {}, section = 'all') => {
        const r = row(name, section);
        if (!r) throw new Error('no row ' + name);
        r.dispatchEvent(mouse('click', opts));
        return true;
    };
    const ctx = (el, x = 120, y = 120) => {
        if (!el) throw new Error('no element for contextmenu');
        el.dispatchEvent(mouse('contextmenu', { clientX: x, clientY: y }));
        return true;
    };
    const ctxRow = (name, section = 'all') => ctx(row(name, section));
    const menu = () => qa('.menu .menu-item').map(b => b.textContent.trim());
    const menuClick = label => {
        const strip = s => s.replace(/^[^A-Za-z0-9]+/, '');
        const b = qa('.menu .menu-item').find(x => {
            const t = x.textContent.trim();
            return t === label || t.startsWith(label) || strip(t) === label;
        });
        if (!b) throw new Error('no menu item ' + label + ' in ' + JSON.stringify(menu()));
        b.click();
        return true;
    };
    const dialog = () => {
        const m = q('.modal');
        if (!m || m.hidden) return null;
        return {
            title: q('.dlg-title') ? q('.dlg-title').textContent : '',
            body: q('.dlg-body') ? q('.dlg-body').textContent : '',
            err: q('.dlg-err') ? q('.dlg-err').textContent : '',
            buttons: qa('.dlg-btn').map(b => b.textContent.trim()),
            input: q('.prompt-input') ? q('.prompt-input').value : null,
            items: qa('.pick-item').map(b => b.textContent.trim()),
        };
    };
    const dlgClick = label => {
        const b = qa('.dlg-btn').find(x => x.textContent.trim() === label);
        if (!b) throw new Error('no dialog button ' + label + ' in ' + JSON.stringify(dialog()));
        b.click();
        return true;
    };
    const setInput = v => {
        const i = q('.prompt-input');
        i.value = v;
        i.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        return i.value;
    };
    const pick = label => {
        const b = qa('.pick-item').find(x => x.textContent.trim() === label || x.textContent.trim().endsWith(label));
        if (!b) throw new Error('no pick item ' + label + ' in ' + JSON.stringify(qa('.pick-item').map(x => x.textContent.trim())));
        b.click();
        return true;
    };
    const bulkClick = label => {
        const b = qa('.bulk button').find(x => x.textContent.trim() === label);
        if (!b) throw new Error('no bulk button ' + label + ' in ' + JSON.stringify(qa('.bulk button').map(x => x.textContent.trim())));
        b.click();
        return true;
    };
    // What stands behind ⋯ beside the search. The details stand beside the list, as somebody who wants them has it.
    localStorage.setItem('stdesk-presets.details', '1');
    const behind = label => { q('.top .more').click(); const b = qa('.menu-item').find(x => x.textContent.trim() === label); if (!b) q('.top .search').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })); return b; };
    const more = label => { const b = behind(label); if (!b) throw new Error('not behind ⋯: ' + label); b.click(); };
    const hasMore = label => { const b = behind(label); q('.top .search').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })); return !!b; };
    const details = () => {
        const body = q('.d-body');
        const stats = {};
        const st = q('.d-stats');
        if (st) for (let i = 0; i + 1 < st.children.length; i += 2) stats[st.children[i].textContent] = st.children[i + 1].textContent;
        const usage = q('.d-usage');
        const prev = q('.d-preview');
        const note = q('.d-note');
        const prompts = q('.d-prompts');
        const dot = q('.d-head .dot');
        const save = q('.d-save');
        const use = q('.d-use');
        return {
            shown: !!body && !body.hidden,
            title: q('.d-title') ? q('.d-title').textContent : '',
            folder: q('.d-folder') ? q('.d-folder').textContent : '',
            usage: !usage || usage.hidden ? '' : usage.textContent,
            stats,
            promptsHidden: !prompts || prompts.hidden,
            promptsHead: q('.d-prompts h4') ? q('.d-prompts h4').textContent : '',
            promptCount: qa('.d-prompts .prow').length,
            promptOff: qa('.d-prompts .prow.off').length,
            promptDisabled: qa('.d-prompts .prow input').filter(x => x.disabled).length,
            tokens: qa('.d-prompts .ptok').map(x => x.textContent),
            preview: !prev || prev.hidden ? '' : prev.textContent,
            note: note ? note.value : '',
            dirtyDot: !!dot && !dot.hidden,
            saveShown: !!save && !save.hidden,
            saveName: save ? save.dataset.name : '',
            use: use ? use.textContent : '',
            useDisabled: !!use && use.disabled,
        };
    };
    const hover = name => {
        const r = row(name);
        if (!r) throw new Error('no row ' + name);
        r.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true }));
        return details();
    };
    const rowInfo = name => {
        const r = row(name);
        if (!r) return null;
        const dot = r.querySelector('.dot');
        return {
            starOn: !!r.querySelector('.star.on'),
            dotShown: !!dot && !dot.hidden,
            active: r.classList.contains('active'),
            current: r.classList.contains('current'),
            selected: r.classList.contains('selected'),
            indent: r.classList.contains('indent') || r.classList.contains('child-indent'),
        };
    };
    const sectionRows = key => qa('[data-section="' + key + '"] .row').map(r => r.dataset.name);
    const folders = () => qa('.folders .folder-row[data-folder]').map(r => ({
        id: r.dataset.folder,
        name: r.querySelector('.fname') ? r.querySelector('.fname').textContent : '',
        child: r.classList.contains('child'),
        count: r.querySelector('.fcount') ? r.querySelector('.fcount').textContent : '',
    }));
    const pointer = (type, x, y) => new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true, button: 0,
        buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, isPrimary: true, clientX: x, clientY: y,
    });
    const drag = (fromEl, toEl) => {
        if (!fromEl || !toEl) throw new Error('drag: missing element');
        toEl.scrollIntoView({ block: 'center' });
        const f = fromEl.getBoundingClientRect(), t = toEl.getBoundingClientRect();
        const x0 = Math.round(f.left + 14), y0 = Math.round(f.top + f.height / 2);
        const x1 = Math.round(t.left + t.width / 2), y1 = Math.round(t.top + t.height / 2);
        fromEl.dispatchEvent(pointer('pointerdown', x0, y0));
        window.dispatchEvent(pointer('pointermove', x0 + 8, y0));
        window.dispatchEvent(pointer('pointermove', x1, y1));
        const under = root() ? root().elementFromPoint(x1, y1) : null;
        const drop = under && under.closest('.folder-row') ? under.closest('.folder-row').dataset.folder : null;
        window.dispatchEvent(pointer('pointerup', x1, y1));
        return { x0, y0, x1, y1, drop, under: under ? under.className || under.tagName : null };
    };
    const selName = sel => {
        const s = typeof sel === 'string' ? document.querySelector(sel) : sel;
        return s && s.options[s.selectedIndex] ? s.options[s.selectedIndex].text : '';
    };
    const optCount = sel => {
        const s = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (!s) return 0;
        return [...s.options].filter(o => o.value !== 'gui').length;
    };
    const sections = () => qa('.list > .section, .list > .folders').map(x => x.dataset.section || 'folders');
    window.__t = {
        host, root, q, qa, allRows, names, row, folderRow, open, overlay, esc, key, search, clickRow,
        ctx, ctxRow, menu, menuClick, dialog, dlgClick, setInput, pick, bulkClick, details, hover, rowInfo,
        sectionRows, more, hasMore, folders, drag, selName, optCount, sections,
    };
    return 'ok';
})()`);

let a = null, fake = null, P = null, bar = null;
try {
    fake = await fakeModel({ port: 20131 });
    a = await launch({
        name: NAME,
        settings: {
            ...TEST_SETTINGS,
            profiles: [{ id: 'p1', name: 'Clone', path: CLONE }, { id: 'p2', name: 'Fake', path: FAKE_ST }],
        },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    // An update starts with SillyTavern+ off. Turn it on on Home; on at once.
    const plusOff = await until(() => a.launcher.ev(`await (async () => {
        const cb = document.querySelector('#homePlus');
        return !!cb && typeof cb.onchange === 'function' && (await D.getState()).settings.plus === false && cb.checked === false;
    })()`), 15000, 150);
    check('SillyTavern+ starts off for someone updating; Home switch is off', plusOff === true, JSON.stringify(plusOff));
    await a.launcher.ev(`document.querySelector('#homePlus').click(); 'ok'`);
    const plusOn = await until(() => a.launcher.ev(`await (async () => {
        const s = (await D.getState()).settings;
        return s.plus === true && document.querySelector('#homePlus').checked === true;
    })()`), 10000, 150);
    check('Home switch turns SillyTavern+ on, saved at once without a restart', plusOn === true, JSON.stringify(plusOn));
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && !!SillyTavern.getContext().extensionSettings?.connectionManager`), 90000);
    await until(() => P.ev(`document.querySelector('#settings_preset_openai')?.options.length >= 500 && !!SillyTavern.getContext().getPresetManager?.('openai')?.getSelectedPresetName?.()`), 30000);
    await openTestChat(P, 5);
    // Let SillyTavern finish its own startup (splash dialog blocks focus).
    await until(() => P.ev(`!document.querySelector('.splash-screen')`), 90000);
    // Start from SillyTavern's Default preset whatever the clone was left on.
    const curAtStart = await P.ev(`await (async () => {
        const pm = SillyTavern.getContext().getPresetManager('openai');
        if (pm.getSelectedPresetName() !== 'Default') await pm.selectPreset(pm.findPreset('Default'));
        return pm.getSelectedPresetName();
    })()`);
    if (curAtStart !== 'Default') throw new Error('Could not start on Default: ' + curAtStart);
    await sleep(400);
    await installHelpers(P);

    // ---- 14.7: 500 presets with odd names, and the picker opens on click ----
    const seeded = await P.ev(`({ opts: window.__t.optCount('#settings_preset_openai'), names: [...document.querySelectorAll('#settings_preset_openai option')].map(o => o.text) })`);
    check('500 OpenAI presets listed, odd names included',
        seeded.opts === 500 && seeded.names.includes(LONG) && seeded.names.includes(ODD) && seeded.names.includes('🎭 Roleplay ✨'),
        JSON.stringify({ opts: seeded.opts, long: LONG.length }));

    const times = [];
    let firstOpen = null;
    for (let i = 0; i < 3; i++) {
        const r = await P.ev(`window.__t.open()`);
        if (!firstOpen) firstOpen = r;
        times.push(r.dt);
        if (!r.visible || r.rows !== 500) check('picker open shows overlay and 500 rows', false, JSON.stringify(r));
        await P.ev(`window.__t.esc(), 'ok'`);
        await sleep(60);
    }
    const sortedTimes = [...times].sort((x, y) => x - y);
    const median = sortedTimes[1];
    check('picker opens on mousedown of SillyTavern\'s select, under 50 ms with 500 presets',
        firstOpen.visible && firstOpen.rows === 500 && median < 50,
        JSON.stringify({ times: times.map(t => +t.toFixed(1)), median: +median.toFixed(1) }));

    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(250);
    const pickerLook = await P.ev(`(() => {
        const t = window.__t;
        return {
            kind: t.q('.panel') ? t.q('.panel').getAttribute('aria-label') : '',
            names: t.names(),
            focus: t.root() ? t.root().activeElement === t.q('.search') : false,
            overlay: t.overlay(),
            shadow: !!(t.host() && t.host().shadowRoot),
            secs: t.sections(),
        };
    })()`);
    check('picker: one host with an open shadow root, kind label, 500 presets, search focused',
        pickerLook.overlay && pickerLook.shadow && pickerLook.kind === 'Chat completion presets'
        && pickerLook.names.length === 500 && pickerLook.names.includes(LONG) && pickerLook.focus
        && pickerLook.secs.includes('all'),
        JSON.stringify({ count: pickerLook.names.length, kind: pickerLook.kind, focus: pickerLook.focus, secs: pickerLook.secs }));

    // ---- search, Escape clears, ArrowDown + Enter switch ----
    const s1 = await P.ev(`window.__t.search('Writer')`);
    const s2 = await P.ev(`({ rows: window.__t.names(), head: window.__t.q('.sec-title') ? window.__t.q('.sec-title').textContent : '' })`);
    const s3 = await P.ev(`window.__t.search('🎭')`);
    const s4 = await P.ev(`window.__t.names()`);
    await P.ev(`window.__t.search('zzzz-nothing')`);
    const sNone = await P.ev(`({ rows: window.__t.allRows().length, empty: window.__t.q('.empty') ? window.__t.q('.empty').textContent : '' })`);
    await P.ev(`window.__t.search('Writer v2.0'); 'ok'`);
    const hits = await P.ev(`window.__t.names()`);
    check('search filters the 500 (family, emoji, nothing found)',
        s1 === 4 && s2.rows.length === 4 && s2.rows.includes('Writer v2.0') && s2.head === 'Search results'
        && s3 === 1 && s4[0] === '🎭 Roleplay ✨' && sNone.rows === 0 && /No presets match/.test(sNone.empty) && hits.length === 1,
        JSON.stringify({ write: s1, emoji: s4, none: sNone }));
    // First Escape clears the query (stays open); second Escape closes.
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    await sleep(100);
    const afterEsc1 = await P.ev(`({ open: window.__t.overlay(), rows: window.__t.allRows().length, q: window.__t.q('.search').value })`);
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    await sleep(100);
    const afterEsc2 = await P.ev(`window.__t.overlay()`);
    check('Escape clears the search first, then closes the picker',
        afterEsc1.open === true && afterEsc1.rows === 500 && afterEsc1.q === '' && afterEsc2 === false, JSON.stringify({ afterEsc1, afterEsc2 }));

    // Open again and switch to Writer v2.0 by keyboard: search, ArrowDown, Enter.
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(200);
    await P.ev(`window.__t.search('Writer v2.0'); 'ok'`);
    await P.ev(`window.__t.key('ArrowDown'); 'ok'`);
    await sleep(80);
    await P.ev(`window.__t.key('Enter'); 'ok'`);
    const switched = await until(() => P.ev(`window.__t ? (window.__t.selName('#settings_preset_openai') === 'Writer v2.0' && !window.__t.overlay()) : null`), 8000);
    const usedV2 = await until(() => { const m = metaOf('Writer v2.0'); return m && m.count >= 1 && m.lastUsed > 0 ? m : null; }, 6000);
    check('ArrowDown then Enter switches SillyTavern\'s own preset; used is recorded',
        !!switched && !!usedV2 && usedV2.count === 1,
        JSON.stringify({ switched, usedV2 }));

    // Details beside the list for the current preset: stats, prompts, tokens, note.
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(350);
    const d1 = await P.ev(`window.__t.details()`);
    const ri1 = await P.ev(`({ active: window.__t.rowInfo('Writer v2.0'), recent: window.__t.sectionRows('recent') })`);
    check('details beside the list: title, usage, context/reply/temperature, 4 prompts (3 of 4 on, none locked)',
        d1.shown && d1.title === 'Writer v2.0' && /1 use/.test(d1.usage) && /Last used/.test(d1.usage)
        && typeof d1.stats['Context size'] === 'string' && d1.stats['Context size'].replace(/[^0-9]/g, '') === '8192'
        && d1.stats['Reply length'] === '512' && Number(d1.stats['Temperature']) === 0.9
        && d1.promptsHead === 'Prompts (3 of 4 on)' && d1.promptCount === 4 && d1.promptOff === 1 && d1.promptDisabled === 0
        && d1.use === 'This preset is in use' && d1.useDisabled === true,
        JSON.stringify({ d1, ri1 }));
    const toks = await until(() => P.ev(`(() => { const t = window.__t.qa('.d-prompts .ptok').map(x => x.textContent); return t.length === 4 && t.every(s => /^(~\\d+ tok|0 tok)$/.test(s)) ? t : null; })()`), 8000, 150);
    check('prompt token counts appear beside each prompt (or 0 tok)',
        Array.isArray(toks) && toks.length === 4 && toks.every(s => /^(~\d+ tok|0 tok)$/.test(s)),
        JSON.stringify(toks));

    // Note saves by itself and shows again when the picker opens.
    await P.ev(`(() => { const n = window.__t.q('.d-note'); n.value = 'My test note'; n.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return 'ok'; })()`);
    const noted = await until(() => metaOf('Writer v2.0')?.note === 'My test note' ? true : null, 4000);
    await P.ev(`window.__t.q('.d-note').dispatchEvent(new Event('blur', { bubbles: true, composed: true })); 'ok'`);
    check('a note is saved to the app\'s preset library', !!noted && metaOf('Writer v2.0').note === 'My test note', JSON.stringify(metaOf('Writer v2.0')));

    // ---- 14.3 Sort for me: preview before applying, nothing sent, undo ----
    const baseOrder = await P.ev(`window.__t.sectionRows('all')`);
    await P.ev(`(() => {
        window.__extFetches = [];
        window.__realFetch = window.fetch;
        window.fetch = function (...a) {
            try { const u = new URL(String(a[0]), location.href); if (!/^(localhost|127\\.0\\.0\\.1)$/.test(u.hostname)) window.__extFetches.push(u.href); } catch { /* odd url */ }
            return window.__realFetch.apply(this, a);
        };
        return 'ok';
    })()`);
    await P.ev(`window.__t.more('Sort for me'); 'ok'`);
    const sortDlg = await until(() => P.ev(`window.__t.dialog()`), 5000);
    const sortCols = await P.ev(`(() => {
        const t = window.__t;
        const col = i => [...((t.qa('.sort-col')[i] && t.qa('.sort-col')[i].querySelectorAll('.sort-item')) || [])];
        return {
            heads: t.qa('.sort-col h5').map(h => h.textContent),
            changed: t.qa('.sort-item.changed').length,
            old: col(0).slice(0, 3).map(x => x.textContent),
            next: col(1).slice(0, 3).map(x => x.textContent),
            total: col(0).length + col(1).length,
        };
    })()`);
    check('Sort for me previews old and new order before applying; says no AI, nothing sent',
        !!sortDlg && sortDlg.title === 'Sort for me' && /no AI, nothing is sent/i.test(sortDlg.body)
        && sortCols.heads[0] === 'Current order (500)' && sortCols.heads[1] === 'New order (500)'
        && sortCols.changed > 0 && JSON.stringify(sortCols.old) !== JSON.stringify(sortCols.next)
        && sortDlg.buttons.includes('Apply') && sortDlg.buttons.includes('Cancel'),
        JSON.stringify({ sortDlg, sortCols }));
    check('opening the sort preview changes nothing in the library yet',
        (kindLib('openai')?.order ?? null) === null, JSON.stringify(kindLib('openai')?.order ?? null));
    await P.ev(`window.__t.dlgClick('Cancel'); 'ok'`);
    await sleep(120);
    const afterCancel = await P.ev(`({ dialog: window.__t.dialog(), order: window.__t.sectionRows('all') })`);
    check('Cancel on the sort preview leaves the current order',
        afterCancel.dialog === null && JSON.stringify(afterCancel.order) === JSON.stringify(baseOrder));

    await P.ev(`window.__t.more('Sort for me'); 'ok'`);
    await until(() => P.ev(`!!window.__t.dialog()`), 5000);
    await P.ev(`window.__t.dlgClick('Apply'); 'ok'`);
    const sortedLib = await until(() => {
        const l = kindLib('openai');
        return Array.isArray(l?.order) && l.order.length === 500 ? l : null;
    }, 6000);
    await sleep(250);
    const sortedUi = await P.ev(`(() => {
        const t = window.__t;
        return { dialog: t.dialog(), undoShown: t.hasMore('Undo sort'), ext: window.__extFetches || [], rows: t.sectionRows('all') };
    })()`);
    const order = sortedLib?.order || [];
    const idxOf = n => order.indexOf(n);
    const writerIdx = ['Writer v2.0', 'Writer v1.10', 'Writer v1.2', 'Writer v1.0'].map(idxOf);
    const dsIdx = ['DeepSeek 2024-06-01', 'DeepSeek 2024-05-01'].map(idxOf);
    const sameSet = order.length === 500 && new Set(order).size === 500 && order.every(n => baseOrder.includes(n));
    let uiDiff = null;
    for (let i = 0; i < Math.max(sortedUi.rows.length, order.length); i++) {
        if (sortedUi.rows[i] !== order[i]) { uiDiff = { i, ui: sortedUi.rows[i], ord: order[i] }; break; }
    }
    check('Sort for me groups families, versions and dates newest first, keeps the whole list',
        sameSet && writerIdx.every(i => i >= 0) && writerIdx[0] < writerIdx[1] && writerIdx[1] < writerIdx[2] && writerIdx[2] < writerIdx[3]
        && writerIdx[3] - writerIdx[0] === 3 && dsIdx.every(i => i >= 0) && dsIdx[0] + 1 === dsIdx[1]
        && JSON.stringify(order) !== JSON.stringify(baseOrder)
        && sortedUi.rows.join('\n') === order.join('\n') && sortedUi.dialog === null,
        JSON.stringify({ sameSet, writerIdx, dsIdx, uiDiff, dlg: sortedUi.dialog, nRows: sortedUi.rows.length, nOrder: order.length, baseN: baseOrder.length }));
    check('Sort for me sent nothing off this PC and offers Undo sort',
        sortedUi.ext.length === 0 && sortedUi.undoShown === true,
        JSON.stringify({ ext: sortedUi.ext, undoShown: sortedUi.undoShown, rawUndo: kindLib('openai')?.orderUndo }));

    await P.ev(`window.__t.more('Undo sort'); 'ok'`);
    const undone = await until(() => {
        const l = kindLib('openai');
        return l && l.order === null && l.orderUndo === null ? true : null;
    }, 6000);
    await sleep(200);
    const undoUi = await P.ev(`({ rows: window.__t.sectionRows('all'), undoShown: window.__t.hasMore('Undo sort') })`);
    check('Undo sort puts the old order back',
        !!undone && JSON.stringify(undoUi.rows) === JSON.stringify(baseOrder) && undoUi.undoShown === false,
        JSON.stringify({ undone: !!undone, undoShown: undoUi.undoShown, rawOrder: kindLib('openai')?.order?.length, rawUndo: kindLib('openai')?.orderUndo, n: undoUi.rows.length }));
    await P.ev(`(() => { if (window.__realFetch) { window.fetch = window.__realFetch; delete window.__realFetch; } return 'ok'; })()`);

    // ---- 14.1 star, recent, and the right-click menu ----
    await P.ev(`window.__t.row('Writer v2.0', 'all').querySelector('.star').click(); 'ok'`);
    const starredV2 = await until(() => (metaOf('Writer v2.0')?.star === true ? true : null), 5000);
    await P.ev(`window.__t.row('Default', 'all').querySelector('.star').click(); 'ok'`);
    const starredDefault = await until(() => (metaOf('Default')?.star === true ? true : null), 5000);
    await sleep(250);
    const starUi = await P.ev(`(() => {
        const t = window.__t;
        const r = t.row('Default', 'all');
        return {
            starred: t.sectionRows('starred'),
            recent: t.sectionRows('recent'),
            secs: t.sections(),
            v2: t.rowInfo('Writer v2.0'),
            defStar: !!r && !!r.querySelector('.star.on'),
        };
    })()`);
    check('starred and recent sections come first; rows show their star',
        !!starredV2 && !!starredDefault
        && starUi.starred.includes('Writer v2.0') && starUi.starred.includes('Default')
        && starUi.recent.includes('Writer v2.0')
        && starUi.secs.indexOf('starred') === 0 && starUi.secs.indexOf('recent') === 1
        && starUi.v2.starOn && starUi.defStar,
        JSON.stringify({ starredV2: !!starredV2, starredDefault: !!starredDefault, v2meta: metaOf('Writer v2.0'), starUi }));

    // Right-click menu: current preset, another preset.
    await P.ev(`window.__t.ctxRow('Writer v2.0'); 'ok'`);
    const menuCur = await P.ev(`window.__t.qa('.menu .menu-item').map(b => ({ t: b.textContent.trim(), d: b.classList.contains('disabled') }))`);
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    await sleep(80);
    const menuClosed = await P.ev(`window.__t.q('.menu').hidden`);
    await P.ev(`window.__t.ctxRow(${JSON.stringify(ODD)}); 'ok'`);
    const menuOther = await P.ev(`window.__t.qa('.menu .menu-item').map(b => ({ t: b.textContent.trim(), d: b.classList.contains('disabled') }))`);
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    const curLabels = menuCur.map(x => x.t);
    const otherLabels = menuOther.map(x => x.t);
    check('right-click menu: star, rename, duplicate, export, delete',
        menuClosed === true
        && !curLabels.includes('Compare with current…') && curLabels.includes('Unstar')
        && otherLabels.includes('Compare with current…')
        && ['Star', 'Move to folder…', 'New folder…', 'Rename…', 'Duplicate', 'Export…', 'Delete…'].every(l => otherLabels.includes(l)),
        JSON.stringify({ curLabels, otherLabels }));

    // ---- folders: new folder, validation, drag a preset in ----
    await P.ev(`window.__t.ctxRow('Writer v2.0'); window.__t.menuClick('New folder…'); 'ok'`);
    const newDlg = await until(() => P.ev(`window.__t.dialog()`), 3000);
    await P.ev(`window.__t.dlgClick('Create'); 'ok'`);
    const emptyErr = await P.ev(`window.__t.dialog()`);
    await P.ev(`window.__t.setInput('Themes'); window.__t.dlgClick('Create'); 'ok'`);
    const themes = await until(() => kindLib('openai')?.folders?.find(f => f.name === 'Themes') || null, 5000);
    await sleep(250);
    const folderUi = await P.ev(`({ folders: window.__t.folders(), row: window.__t.rowInfo('Writer v2.0') })`);
    check('New folder: prompt, empty-name error, created in the app library and listed',
        !!newDlg && newDlg.title === 'New folder' && newDlg.buttons.includes('Create')
        && !!emptyErr && emptyErr.err === 'Please enter a folder name.' && !!themes && !themes.parent && !!themes.color
        && folderUi.folders.some(f => f.name === 'Themes' && f.count === '0')
        && metaOf('Writer v2.0')?.folder == null && folderUi.row.indent === false,
        JSON.stringify({ newDlg, emptyErr, themes, folderUi }));

    const dragRes = await P.ev(`(() => {
        const t = window.__t;
        return t.drag(t.row('Writer v2.0', 'all'), t.folderRow('Themes'));
    })()`);
    const movedToThemes = await until(() => (metaOf('Writer v2.0')?.folder === themes.id ? true : null), 6000);
    await sleep(300);
    const afterDrag = await P.ev(`(() => {
        const t = window.__t;
        const r = t.row('Writer v2.0', 'folders');
        return { inFolders: !!r, indent: !!r && r.classList.contains('indent'), folders: t.folders() };
    })()`);
    check('drag a preset onto a folder row: it moves into the folder',
        dragRes.drop === themes.id && !!movedToThemes && afterDrag.inFolders && afterDrag.indent
        && afterDrag.folders.some(f => f.name === 'Themes' && f.count === '1'),
        JSON.stringify({ dragRes, movedToThemes: !!movedToThemes, afterDrag }));

    // ---- multi-select: ctrl+click, bulk bar, menu, bulk move ----
    await P.ev(`window.__t.clickRow('🎭 Roleplay ✨', { ctrlKey: true }); 'ok'`);
    await P.ev(`window.__t.clickRow(${JSON.stringify(ODD)}, { ctrlKey: true }); 'ok'`);
    const bulkUi = await P.ev(`({
        shown: !window.__t.q('.bulk').hidden,
        text: window.__t.q('.bulk-text').textContent,
        sel: [window.__t.rowInfo('🎭 Roleplay ✨').selected, window.__t.rowInfo(${JSON.stringify(ODD)}).selected],
    })`);
    await P.ev(`window.__t.ctxRow(${JSON.stringify(ODD)}); 'ok'`);
    const multiMenu = await P.ev(`window.__t.menu()`);
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    await sleep(80);
    const bulkBarGone = await P.ev(`window.__t.q('.menu').hidden`);
    check('Ctrl+click selects two, the bulk bar shows, and the menu is for both',
        bulkUi.shown === true && bulkUi.text === '2 selected' && bulkUi.sel.every(Boolean)
        && multiMenu.includes('Star selected') && multiMenu.includes('Delete 2 presets…') && !multiMenu.includes('Rename…')
        && bulkBarGone === true,
        JSON.stringify({ bulkUi, multiMenu }));
    await P.ev(`window.__t.bulkClick('Move to folder…'); 'ok'`);
    const pickDlg = await until(() => P.ev(`window.__t.dialog()`), 4000);
    await P.ev(`window.__t.pick('Themes'); 'ok'`);
    const bulkMoved = await until(() => {
        const a1 = metaOf('🎭 Roleplay ✨'), b1 = metaOf(ODD);
        return a1?.folder === themes.id && b1?.folder === themes.id ? true : null;
    }, 6000);
    await sleep(300);
    const afterBulk = await P.ev(`({ folders: window.__t.folders(), bulkShown: !window.__t.q('.bulk').hidden })`);
    await P.ev(`window.__t.bulkClick('Clear'); 'ok'`);
    check('bulk Move to folder moves both presets',
        !!pickDlg && pickDlg.title === 'Move 2 presets to…' && pickDlg.items.includes('Not in a folder') && pickDlg.items.includes('Themes')
        && !!bulkMoved && afterBulk.folders.some(f => f.name === 'Themes' && f.count === '3'),
        JSON.stringify({ pickDlg, bulkMoved: !!bulkMoved, afterBulk }));

    // ---- more folders: from the empty list, one-level nesting, color, rename, delete ----
    const createFolderAtEmpty = async nm => {
        await P.ev(`window.__t.ctx(window.__t.q('.list')); window.__t.menuClick('New folder…'); 'ok'`);
        await until(() => P.ev(`!!window.__t.dialog()`), 3000);
        await P.ev(`window.__t.setInput(${JSON.stringify(nm)}), window.__t.dlgClick('Create'), 'ok'`);
        return until(() => kindLib('openai')?.folders?.find(f => f.name === nm) || null, 5000);
    };
    const styles = await createFolderAtEmpty('Styles');
    const dark = await createFolderAtEmpty('Dark');
    await sleep(250);
    await P.ev(`window.__t.ctx(window.__t.folderRow('Styles')); 'ok'`);
    const folderMenu = await P.ev(`window.__t.menu()`);
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    check('folder menu: Rename, Colour, Move into folder, Delete folder',
        ['Rename…', 'Colour', 'Move into folder…', 'Delete folder…'].every(l => folderMenu.includes(l)), JSON.stringify(folderMenu));

    // Move Dark into Themes through the folder menu; only top-level folders offered.
    await P.ev(`(() => { const t = window.__t; t.ctx(t.folderRow('Dark')); t.menuClick('Move into folder…'); return 'ok'; })()`);
    const sub = await P.ev(`window.__t.menu()`);
    await P.ev(`window.__t.menuClick('Themes'); 'ok'`);
    const nested = await until(() => {
        const f = kindLib('openai')?.folders?.find(x => x.id === dark.id);
        return f && f.parent === themes.id ? f : null;
    }, 5000);
    await sleep(250);
    const nestUi = await P.ev(`({ folders: window.__t.folders(), rows: !!window.__t.folderRow('Dark') && window.__t.folderRow('Dark').classList.contains('child') })`);
    check('folders nest one level: Dark moves under Themes, shown as a child',
        sub.includes('Themes') && sub.includes('Styles') && !sub.includes('Dark') && !!dark && !!nested && dark &&
        nestUi.rows === true && nestUi.folders.some(f => f.name === 'Dark' && f.child === true),
        JSON.stringify({ sub, nested, nestUi }));

    // Dark is now a child: it can only go back to the top level; Themes only offers other top-level folders.
    await P.ev(`window.__t.ctx(window.__t.folderRow('Dark')); 'ok'`);
    const darkMenu = await P.ev(`window.__t.menu()`);
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    await P.ev(`window.__t.ctx(window.__t.folderRow('Themes')); window.__t.menuClick('Move into folder…'); 'ok'`);
    const topSub = await P.ev(`window.__t.menu()`);
    await P.ev(`window.__t.key('Escape'); 'ok'`);
    check('one-level nesting enforced in the menu: child offers Move to top level; top folder offers only other top folders',
        darkMenu.includes('Move to top level') && !darkMenu.includes('Move into folder…')
        && topSub.includes('Styles') && !topSub.includes('Dark') && !topSub.includes('Themes'),
        JSON.stringify({ darkMenu, topSub }));

    // Colour and rename a folder.
    await P.ev(`(() => { const t = window.__t; t.ctx(t.folderRow('Dark')); t.menuClick('Colour'); return 'ok'; })()`);
    const colours = await P.ev(`window.__t.menu()`);
    await P.ev(`window.__t.menuClick('Green'); 'ok'`);
    const green = await until(() => {
        const f = kindLib('openai')?.folders?.find(x => x.id === dark.id);
        return f && f.color === '#98c379' ? f : null;
    }, 5000);
    await sleep(200);
    const fdotColor = await P.ev(`(() => { const r = window.__t.folderRow('Dark'); return r ? getComputedStyle(r.querySelector('.fdot')).backgroundColor : ''; })()`);
    check('folder Colour menu applies a colour to the folder dot',
        colours.includes('Red') && colours.includes('Green') && colours.includes('Grey') && !!green && fdotColor === 'rgb(152, 195, 121)',
        JSON.stringify({ colours, fdotColor }));

    await P.ev(`(() => { const t = window.__t; t.ctx(t.folderRow('Styles')); t.menuClick('Rename…'); return 'ok'; })()`);
    const renFolderDlg = await until(() => P.ev(`window.__t.dialog()`), 3000);
    await P.ev(`window.__t.setInput('Style packs'); window.__t.dlgClick('Rename'); 'ok'`);
    const renFolder = await until(() => {
        const f = kindLib('openai')?.folders?.find(x => x.id === styles.id);
        return f && f.name === 'Style packs' ? f : null;
    }, 5000);
    await sleep(200);
    const renFolderUi = await P.ev(`!!window.__t.folderRow('Style packs') && !window.__t.folderRow('Styles')`);
    check('Rename folder prompt works and renames it', !!renFolderDlg && renFolderDlg.title === 'Rename folder' && renFolderDlg.input === 'Styles' && !!renFolder && renFolderUi === true,
        JSON.stringify({ renFolderDlg, renFolder: renFolder?.name, renFolderUi }));

    // Move a preset into the nested folder through the context submenu, then delete the folder.
    await P.ev(`(() => { const t = window.__t; t.ctxRow('Test preset 005'); t.menuClick('Move to folder…'); return 'ok'; })()`);
    const moveSub = await P.ev(`window.__t.menu()`);
    await P.ev(`window.__t.menuClick('Dark'); 'ok'`);
    const movedDark = await until(() => (metaOf('Test preset 005')?.folder === dark.id ? true : null), 5000);
    await sleep(250);
    const inDarkUi = await P.ev(`(() => { const r = window.__t.row('Test preset 005', 'folders'); return !!r && r.classList.contains('child-indent'); })()`);
    check('Move to folder submenu lists nested folders and moves the preset in',
        moveSub.includes('Not in a folder') && moveSub.includes('Style packs') && moveSub.some(t => t.endsWith('Dark')) && !!movedDark && inDarkUi === true,
        JSON.stringify({ moveSub, movedDark: !!movedDark, inDarkUi }));

    await P.ev(`(() => { const t = window.__t; t.ctx(t.folderRow('Dark')); t.menuClick('Delete folder…'); return 'ok'; })()`);
    const delFolderDlg = await until(() => P.ev(`window.__t.dialog()`), 3000);
    await P.ev(`window.__t.dlgClick('Delete folder'); 'ok'`);
    const darkGone = await until(() => {
        const lib = kindLib('openai');
        const still = lib?.folders?.some(f => f.id === dark.id);
        return lib && !still && metaOf('Test preset 005')?.folder === null ? true : null;
    }, 5000);
    await sleep(250);
    const afterDelFolder = await P.ev(`({ darkRow: !!window.__t.folderRow('Dark'), folders: window.__t.folders() })`);
    check('Delete folder: asks first, keeps the presets (they move to No folder), removes the folder',
        !!delFolderDlg && delFolderDlg.title === 'Delete folder?' && /stay, but move to No folder/.test(delFolderDlg.body)
        && !!darkGone && afterDelFolder.darkRow === false
        && afterDelFolder.folders.some(f => f.name === 'Themes' && f.count === '3')
        && afterDelFolder.folders.some(f => f.name === 'Style packs')
        && fs.existsSync(path.join(OPENAI_DIR, 'Test preset 005.json')),
        JSON.stringify({ delFolderDlg, darkGone: !!darkGone, afterDelFolder }));

        // ---- export/import go through SillyTavern's own buttons and downloader ----
    await P.ev(`(() => {
        window.__plusClicks = [];
        window.__plusBlobs = [];
        window.__plusOrig = {
            create: URL.createObjectURL,
            revoke: URL.revokeObjectURL,
            anchor: HTMLAnchorElement.prototype.click,
        };
        const blobs = new Map();
        let n = 0;
        URL.createObjectURL = b => { const u = 'blob:plus-test-' + (++n); blobs.set(u, b); return u; };
        URL.revokeObjectURL = () => {};
        HTMLAnchorElement.prototype.click = function () {
            if (!this.download || !blobs.has(this.href)) return window.__plusOrig.anchor.call(this);
            const file = this.download;
            const blob = blobs.get(this.href);
            blobs.delete(this.href);
            blob.text().then(text => window.__plusBlobs.push({ file, text })).catch(() => {});
        };
        const logger = e => {
            const t = e.target;
            let type = '', kind = '';
            if (t && t.id === 'export_oai_preset') { type = 'export'; kind = 'openai'; }
            else if (t && t.id === 'import_oai_preset') { type = 'import'; kind = 'openai'; }
            else if (t && t.dataset && t.dataset.presetManagerExport) { type = 'export'; kind = t.dataset.presetManagerExport; }
            else if (t && t.dataset && t.dataset.presetManagerImport) { type = 'import'; kind = t.dataset.presetManagerImport; }
            if (type) {
                window.__plusClicks.push({ type, kind });
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        };
        document.addEventListener('click', logger, true);
        window.__plusClickLogger = logger;
        return 'ok';
    })()`);

    // The current preset's Export dialog includes Raw ST export (going through SillyTavern's own export button).
    await P.ev(`(() => { const t = window.__t; t.ctxRow('Writer v2.0'); t.menuClick('Export…'); return 'ok'; })()`);
    await until(() => P.ev(`!!window.__t.q('.pkg-raw-link')`), 4000);
    await P.ev(`window.__t.q('.pkg-raw-link').click(); 'ok'`);
    const curExport = await until(() => P.ev(`window.__plusClicks.find(x => x.type === 'export' && x.kind === 'openai') || null`), 4000);
    const curExportUi = await P.ev(`({ open: window.__t.overlay(), blobs: window.__plusBlobs.length })`);
    check('Export on the current preset uses SillyTavern\'s export button and closes the picker',
        !!curExport && curExportUi.open === false && curExportUi.blobs === 0,
        JSON.stringify({ curExport, curExportUi }));

    // Import dialog includes Raw ST import (going through SillyTavern's own import button).
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(250);
    await P.ev(`window.__t.more('Import…'); 'ok'`);
    await until(() => P.ev(`!!window.__t.q('.pkg-raw-link')`), 4000);
    await P.ev(`window.__t.q('.pkg-raw-link').click(); 'ok'`);
    const curImport = await until(() => P.ev(`window.__plusClicks.find(x => x.type === 'import' && x.kind === 'openai') || null`), 4000);
    const curImportUi = await P.ev(`({ open: window.__t.overlay(), blobs: window.__plusBlobs.length })`);
    check('Import uses SillyTavern\'s own import button and closes the picker',
        !!curImport && curImportUi.open === false && curImportUi.blobs === 0,
        JSON.stringify({ curImport, curImportUi }));

    // A preset that is not selected exports as a file with the same JSON as on disk.
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(250);
    await P.ev(`(() => { const t = window.__t; t.ctxRow('Test preset 011'); t.menuClick('Export…'); return 'ok'; })()`);
    await until(() => P.ev(`!!window.__t.q('.pkg-raw-link')`), 4000);
    await P.ev(`window.__t.q('.pkg-raw-link').click(); 'ok'`);
    const otherBlob = await until(() => P.ev(`window.__plusBlobs[0] || null`), 5000);
    const otherExportUi = await P.ev(`window.__t.overlay()`);
    let blobSame = false, blobFile = '';
    if (otherBlob) {
        blobFile = otherBlob.file;
        const diskFile = path.join(OPENAI_DIR, 'Test preset 011.json');
        try { blobSame = isDeepStrictEqual(JSON.parse(otherBlob.text), JSON.parse(fs.readFileSync(diskFile, 'utf8'))); } catch { blobSame = false; }
    }
    check('Export on another preset downloads its own JSON and leaves the picker open',
        !!otherBlob && blobFile === 'Test preset 011.json' && blobSame && otherExportUi === true,
        JSON.stringify({ blobFile, blobSame, otherExportUi, blobs: await P.ev(`window.__plusBlobs.length`) }));

    // ---- rename keeps the star and does not change the selection ----
    await P.ev(`window.__t.row('Test preset 010', 'all').querySelector('.star').click(); 'ok'`);
    const tenStarred = await until(() => (metaOf('Test preset 010')?.star === true ? true : null), 5000);
    await P.ev(`(() => { const t = window.__t; t.ctxRow('Test preset 010'); t.menuClick('Rename…'); return 'ok'; })()`);
    const renDlg = await until(() => P.ev(`window.__t.dialog()`), 3000);
    await P.ev(`window.__t.setInput('Test preset 010 renamed'); window.__t.dlgClick('Rename'); 'ok'`);
    const renamed = await until(() => {
        const oldFile = path.join(OPENAI_DIR, 'Test preset 010.json');
        const newFile = path.join(OPENAI_DIR, 'Test preset 010 renamed.json');
        return !fs.existsSync(oldFile) && fs.existsSync(newFile) && metaOf('Test preset 010 renamed')?.star === true ? true : null;
    }, 10000);
    await sleep(300);
    const renUi = await P.ev(`({
        opts: window.__t.optCount('#settings_preset_openai'),
        selected: window.__t.selName('#settings_preset_openai'),
        warn: window.__t.q('.warn') ? window.__t.q('.warn').textContent : '',
    })`);
    check('Rename preset: prompt, new name on disk, star kept, selection unchanged, notice shown',
        !!tenStarred && !!renDlg && renDlg.title === 'Rename preset' && renDlg.input === 'Test preset 010'
        && renDlg.buttons.includes('Rename') && !!renamed && metaOf('Test preset 010') == null
        && renUi.opts === 500 && renUi.selected === 'Writer v2.0'
        && /Renamed to .*Test preset 010 renamed/.test(renUi.warn),
        JSON.stringify({ tenStarred: !!tenStarred, renDlg, renamed: !!renamed, renUi }));

    // ---- duplicate makes a copy and keeps the selection ----
    await P.ev(`(() => { const t = window.__t; t.ctxRow('Test preset 011'); t.menuClick('Duplicate'); return 'ok'; })()`);
    const copied = await until(() => fs.existsSync(path.join(OPENAI_DIR, 'Test preset 011 (copy).json')) ? true : null, 10000);
    const copyWarn = await until(() => P.ev(`(() => {
        const w = window.__t.q('.warn');
        return w && /Created .*Test preset 011 \\(copy\\)/.test(w.textContent) ? w.textContent : null;
    })()`), 6000);
    await sleep(200);
    const copyUi = await P.ev(`({
        opts: window.__t.optCount('#settings_preset_openai'),
        selected: window.__t.selName('#settings_preset_openai'),
        warn: window.__t.q('.warn') ? window.__t.q('.warn').textContent : '',
    })`);
    const copyMeta = metaOf('Test preset 011 (copy)');
    check('Duplicate preset: copy on disk, 501 listed, selection unchanged, no use recorded for an unselected copy',
        !!copied && !!copyWarn && copyUi.opts === 501 && copyUi.selected === 'Writer v2.0'
        && (!copyMeta || (copyMeta.count === 0 && copyMeta.lastUsed === 0 && copyMeta.missingSince === 0 && copyMeta.star === false && copyMeta.folder == null)),
        JSON.stringify({ copied: !!copied, copyWarn, copyUi, copyMeta }));

    // ---- delete asks first, then keeps the preset's place in the library ----
    await P.ev(`(() => { const t = window.__t; t.ctxRow('Test preset 012'); t.menuClick('Delete…'); return 'ok'; })()`);
    const delDlg = await until(() => P.ev(`window.__t.dialog()`), 3000);
    await P.ev(`window.__t.dlgClick('Delete'); 'ok'`);
    const deleted = await until(() => {
        const f = path.join(OPENAI_DIR, 'Test preset 012.json');
        const m = metaOf('Test preset 012');
        return !fs.existsSync(f) && m && m.missingSince > 0 ? true : null;
    }, 10000);
    await sleep(300);
    const delUi = await P.ev(`({ open: window.__t.overlay(), dialog: window.__t.dialog(), opts: window.__t.optCount('#settings_preset_openai') })`);
    check('Delete preset: asks first, removes the file, keeps its place in the library, picker stays open',
        !!delDlg && delDlg.title === 'Delete preset?' && /Delete .*Test preset 012.*cannot be undone/.test(delDlg.body)
        && delDlg.buttons.includes('Delete') && !!deleted && delUi.open === true && delUi.dialog === null && delUi.opts === 500,
        JSON.stringify({ delDlg, deleted: !!deleted, delUi }));

    // ---- a preset switched in SillyTavern itself shows up in an open picker ----
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(200);
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(250);
    await P.ev(`(() => {
        const s = document.querySelector('#settings_preset_openai');
        const o = [...s.options].find(x => x.text === 'Test preset 020');
        s.value = o.value;
        jQuery(s).trigger('change');
        return o.value;
    })()`);
    const extSwitched = await until(() => P.ev(`window.__t.selName('#settings_preset_openai') === 'Test preset 020' ? true : null`), 8000);
    const extUsed = await until(() => {
        const m = metaOf('Test preset 020');
        return m && m.count >= 1 && m.lastUsed > 0 ? m : null;
    }, 6000);
    await sleep(300);
    const extUi = await P.ev(`({ open: window.__t.overlay(), title: window.__t.details().title })`);
    check('a preset switched in SillyTavern itself updates the open picker and records a use',
        !!extSwitched && !!extUsed && extUi.open === true && extUi.title === 'Test preset 020',
        JSON.stringify({ extSwitched: !!extSwitched, extUsed, extUi }));

    // ---- the other preset kinds: their own labels, lists and details ----
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(150);
    const otherKinds = [
        ['#settings_preset_textgenerationwebui', 'textgenerationwebui', 'Text completion presets'],
        ['#settings_preset', 'kobold', 'KoboldAI presets'],
        ['#settings_preset_novel', 'novel', 'NovelAI presets'],
        ['#context_presets', 'context', 'Context templates'],
        ['#instruct_presets', 'instruct', 'Instruct templates'],
        ['#sysprompt_select', 'sysprompt', 'System prompts'],
        ['#reasoning_select', 'reasoning', 'Reasoning templates'],
    ];
    for (const [sel, kindName, label] of otherKinds) {
        const opened = await P.ev(`window.__t.open(${JSON.stringify(sel)})`);
        await sleep(220);
        const kui = await P.ev(`(() => {
            const t = window.__t;
            const d = t.details();
            return {
                visible: t.overlay(), rows: t.allRows().length, opts: t.optCount(${JSON.stringify(sel)}),
                kind: t.q('.panel') ? t.q('.panel').getAttribute('aria-label') : '',
                title: d.title, focus: t.root() ? t.root().activeElement === t.q('.search') : false,
                promptsHidden: d.promptsHidden, promptCount: d.promptCount, names: t.names(), cur: t.selName(${JSON.stringify(sel)}),
            };
        })()`);
        const wantTitle = kui.names.includes(kui.cur) ? kui.cur : kui.names[0];
        check(`${label}: opens on its own select with its own list and details`,
            opened.visible === true && kui.visible === true && kui.opts > 0 && kui.rows === kui.opts
            && kui.kind === label && kui.title === wantTitle && kui.focus === true
            && kui.promptsHidden === true && kui.promptCount === 0,
            JSON.stringify({ sel, opened, kui, wantTitle }));
        await P.ev(`window.__t.esc(); 'ok'`);
        await sleep(60);
    }

    // ---- previews for the kinds that have text in their preset ----
    const choose = async (sel, name) => P.ev(`(() => {
        const s = document.querySelector(${JSON.stringify(sel)});
        const o = [...s.options].find(x => x.text === ${JSON.stringify(name)} || x.value === ${JSON.stringify(name)});
        if (!o) throw new Error('no option ' + ${JSON.stringify(name)});
        s.value = o.value;
        jQuery(s).trigger('change');
        return o.value;
    })()`);
    const fixture = rel => JSON.parse(fs.readFileSync(path.join(CLONE, 'data', 'default-user', rel), 'utf8'));
    const sysSimple = fixture('sysprompt/Assistant - Simple.json').content;
    const contextDefault = fixture('context/Default.json').story_string;
    const instructChatML = fixture('instruct/ChatML.json');
    const reasoningDeepSeek = fixture('reasoning/DeepSeek.json');

    await choose('#sysprompt_select', 'Assistant - Simple');
    await sleep(180);
    await P.ev(`window.__t.open('#sysprompt_select'), 'ok'`);
    await sleep(220);
    const sysPrev = await P.ev(`window.__t.hover('Assistant - Simple')`);
    check('System prompt preview shows the preset\'s content', sysPrev.preview === sysSimple, JSON.stringify({ got: sysPrev.preview.slice(0, 80), want: sysSimple.slice(0, 80) }));
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(60);
    await choose('#sysprompt_select', 'Blank');
    await sleep(180);
    await P.ev(`window.__t.open('#sysprompt_select'), 'ok'`);
    await sleep(220);
    const sysBlank = await P.ev(`window.__t.hover('Blank')`);
    check('an empty system prompt shows no preview', sysBlank.preview === '', JSON.stringify(sysBlank.preview));
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(60);

    await choose('#context_presets', 'Default');
    await sleep(180);
    await P.ev(`window.__t.open('#context_presets'), 'ok'`);
    await sleep(220);
    const ctxPrev = await P.ev(`window.__t.hover('Default')`);
    check('Context template preview shows its story string', ctxPrev.preview === contextDefault, JSON.stringify({ got: ctxPrev.preview.slice(0, 80), want: contextDefault.slice(0, 80) }));
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(60);

    await choose('#instruct_presets', 'ChatML');
    await sleep(180);
    await P.ev(`window.__t.open('#instruct_presets'), 'ok'`);
    await sleep(220);
    const insPrev = await P.ev(`window.__t.hover('ChatML')`);
    const insWant = `Input sequence: ${instructChatML.input_sequence}\nOutput sequence: ${instructChatML.output_sequence}`;
    check('Instruct template preview shows its input and output sequences', insPrev.preview === insWant, JSON.stringify({ got: insPrev.preview, want: insWant }));
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(60);

    await choose('#reasoning_select', 'DeepSeek');
    await sleep(180);
    await P.ev(`window.__t.open('#reasoning_select'), 'ok'`);
    await sleep(220);
    const reaPrev = await P.ev(`window.__t.hover('DeepSeek')`);
    const reaWant = `${reasoningDeepSeek.prefix}…${reasoningDeepSeek.suffix}`;
    check('Reasoning template preview shows its prefix and suffix', reaPrev.preview === reaWant, JSON.stringify({ got: reaPrev.preview, want: reaWant }));
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(60);
    await choose('#reasoning_select', 'Blank');
    await sleep(180);
    await P.ev(`window.__t.open('#reasoning_select'), 'ok'`);
    await sleep(220);
    const reaBlank = await P.ev(`window.__t.hover('Blank')`);
    check('an empty reasoning template shows no preview', reaBlank.preview === '', JSON.stringify(reaBlank.preview));
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(60);

    // ---- non-OpenAI kinds use SillyTavern's own export/import buttons too ----
    await choose('#settings_preset_textgenerationwebui', 'Default');
    await sleep(180);
    await P.ev(`window.__t.open('#settings_preset_textgenerationwebui'), 'ok'`);
    await sleep(250);
    const tgCur = await P.ev(`window.__t.selName('#settings_preset_textgenerationwebui')`);
    await P.ev(`(() => { const t = window.__t; t.ctxRow(${JSON.stringify(tgCur)}); t.menuClick('Export…'); return 'ok'; })()`);
    await until(() => P.ev(`!!window.__t.q('.pkg-raw-link')`), 4000);
    await P.ev(`window.__t.q('.pkg-raw-link').click(); 'ok'`);
    const tgExport = await until(() => P.ev(`window.__plusClicks.find(x => x.type === 'export' && x.kind === 'textgenerationwebui') || null`), 4000);
    const tgExportUi = await P.ev(`({ open: window.__t.overlay(), blobs: window.__plusBlobs.length })`);
    await P.ev(`window.__t.more('Import…'); 'ok'`);
    await until(() => P.ev(`!!window.__t.q('.pkg-raw-link')`), 4000);
    await P.ev(`window.__t.q('.pkg-raw-link').click(); 'ok'`);
    const tgImport = await until(() => P.ev(`window.__plusClicks.find(x => x.type === 'import' && x.kind === 'textgenerationwebui') || null`), 4000);
    const tgImportUi = await P.ev(`({ open: window.__t.overlay(), blobs: window.__plusBlobs.length })`);
    check('Text completion presets export and import through SillyTavern\'s buttons',
        !!tgExport && tgExportUi.open === true && tgExportUi.blobs === 1
        && !!tgImport && tgImportUi.open === false && tgImportUi.blobs === 1,
        JSON.stringify({ tgCur, tgExport, tgExportUi, tgImport, tgImportUi }));

    await P.ev(`(() => {
        document.removeEventListener('click', window.__plusClickLogger, true);
        URL.createObjectURL = window.__plusOrig.create;
        URL.revokeObjectURL = window.__plusOrig.revoke;
        HTMLAnchorElement.prototype.click = window.__plusOrig.anchor;
        delete window.__plusClickLogger;
        delete window.__plusOrig;
        delete window.__plusClicks;
        delete window.__plusBlobs;
        return 'ok';
    })()`);


    // ---- the same name in two kinds keeps two separate library entries ----
    const defOpenaiBefore = JSON.stringify(metaOf('Default', 'openai'));
    await P.ev(`window.__t.open('#context_presets'), 'ok'`);
    await sleep(250);
    await P.ev(`window.__t.row('Default', 'all').querySelector('.star').click(); 'ok'`);
    const ctxStar = await until(() => (metaOf('Default', 'context')?.star === true ? true : null), 5000);
    await P.ev(`window.__t.hover('Default'); 'ok'`);
    await P.ev(`(() => {
        const n = window.__t.q('.d-note');
        n.value = 'Context note';
        n.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        n.dispatchEvent(new Event('blur', { bubbles: true, composed: true }));
        return 'ok';
    })()`);
    const ctxNote = await until(() => (metaOf('Default', 'context')?.note === 'Context note' ? true : null), 5000);
    const defOpenaiAfter = JSON.stringify(metaOf('Default', 'openai'));
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(150);
    check('the same name in two kinds: star and note on the context Default leave the OpenAI Default alone',
        !!ctxStar && !!ctxNote && defOpenaiAfter === defOpenaiBefore
        && fs.existsSync(path.join(OPENAI_DIR, 'Default.json'))
        && fs.existsSync(path.join(CLONE, 'data', 'default-user', 'context', 'Default.json')),
        JSON.stringify({ ctxStar: !!ctxStar, ctxNote: !!ctxNote, same: defOpenaiAfter === defOpenaiBefore, defOpenaiBefore, defOpenaiAfter }));

    // ---- NemoPresetExt and preset-cards stay loaded and the picker still works ----
    const nemo = await until(() => P.ev(`(() => {
        const n = window.NemoPresetExt;
        const c = SillyTavern.getContext();
        const cmd = (c.SlashCommandParser && c.SlashCommandParser.commands) || (window.SlashCommandParser && window.SlashCommandParser.commands) || {};
        const out = {
            api: !!(n && n.capabilities && n.capabilities.promptTools === true),
            inspect: !!(n && typeof n.inspectPreset === 'function'),
            dividers: !!(n && typeof n.getDividerPatterns === 'function'),
            presetcards: !!cmd.presetcards,
            pcmanager: !!cmd.pcmanager,
            settings: !!c.extensionSettings && !!c.extensionSettings.NemoPresetExt,
        };
        return out.api && out.inspect && out.dividers && out.presetcards && out.pcmanager && out.settings ? out : null;
    })()`), 30000, 250);
    const nemoPicker = await P.ev(`window.__t.open()`);
    await sleep(250);
    const nemoUi = await P.ev(`({ open: window.__t.overlay(), rows: window.__t.allRows().length })`);
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(120);
    check('NemoPresetExt and preset-cards are loaded; the picker still opens over 500 presets',
        !!nemo && nemoPicker.visible === true && nemoUi.open === true && nemoUi.rows === 500,
        JSON.stringify({ nemo, nemoPicker, nemoUi }));

    // ---- unsaved changes: dot, Save / Switch without saving / Cancel ----
    const nowSelected = await P.ev(`window.__t.selName('#settings_preset_openai')`);
    if (nowSelected !== 'Test preset 020') {
        await P.ev(`await (async () => {
            const pm = SillyTavern.getContext().getPresetManager('openai');
            if (pm.getSelectedPresetName() !== 'Test preset 020') await pm.selectPreset(pm.findPreset('Test preset 020'));
            return pm.getSelectedPresetName();
        })()`);
        await sleep(500);
    }
    const test020Text = fs.readFileSync(path.join(OPENAI_DIR, 'Test preset 020.json'), 'utf8');
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(300);
    await P.ev(`window.__t.clickRow('Writer v2.0'); 'ok'`);
    const switchedClean = await until(() => P.ev(`window.__t.selName('#settings_preset_openai') === 'Writer v2.0' && !window.__t.overlay() ? true : null`), 10000);
    await sleep(600);
    const writerFile = path.join(OPENAI_DIR, 'Writer v2.0.json');
    const writerText = fs.readFileSync(writerFile, 'utf8');
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(350);
    const cleanDetails = await P.ev(`window.__t.details()`);
    const firstPrompt = await P.ev(`(() => {
        const c = [...window.__t.qa('.d-prompts .prow input')].find(x => x.checked);
        return c ? c.dataset.prompt : null;
    })()`);
    check('unsaved changes: a freshly opened current preset is clean; its prompt list is editable',
        !!switchedClean && cleanDetails.title === 'Writer v2.0' && cleanDetails.dirtyDot === false && cleanDetails.saveShown === false
        && cleanDetails.promptOff === 1 && cleanDetails.promptsHead === 'Prompts (3 of 4 on)' && cleanDetails.promptCount === 4
        && !!firstPrompt,
        JSON.stringify({ switchedClean: !!switchedClean, cleanDetails, firstPrompt }));

    await P.ev(`(() => {
        const c = [...window.__t.qa('.d-prompts .prow input')].find(x => x.dataset.prompt === ${JSON.stringify(firstPrompt)});
        c.click();
        return 'ok';
    })()`);
    const dirtyNow = await until(() => P.ev(`(() => {
        const d = window.__t.details();
        const r = window.__t.rowInfo('Writer v2.0');
        return d.dirtyDot && d.saveShown && d.saveName === 'Writer v2.0'
            && d.promptOff === 2 && d.promptsHead === 'Prompts (2 of 4 on)' && r && r.dotShown ? d : null;
    })()`), 8000);
    const dirtyDisk = fs.readFileSync(writerFile, 'utf8');
    check('turning a prompt off marks the preset dirty, shows the dot and Save, and does not write the preset yet',
        !!dirtyNow && dirtyDisk === writerText,
        JSON.stringify({ dirtyNow, diskSame: dirtyDisk === writerText }));

    await P.ev(`window.__t.clickRow('Default'); 'ok'`);
    const saveDlg = await until(() => P.ev(`window.__t.dialog()`), 4000);
    await P.ev(`window.__t.dlgClick('Cancel'); 'ok'`);
    await sleep(200);
    const afterCancelDirty = await P.ev(`({ open: window.__t.overlay(), selected: window.__t.selName('#settings_preset_openai'), dirty: window.__t.details().dirtyDot, title: window.__t.details().title })`);
    const cancelDisk = fs.readFileSync(writerFile, 'utf8');
    check('switching away from a dirty preset asks first; Cancel keeps the preset and its changes',
        !!saveDlg && saveDlg.title === 'Save changes?'
        && saveDlg.body === `“Writer v2.0” has unsaved changes. Save them before switching to “Default”?`
        && ['Save', 'Switch without saving', 'Cancel'].every(b => saveDlg.buttons.includes(b))
        && afterCancelDirty.open === true && afterCancelDirty.selected === 'Writer v2.0' && afterCancelDirty.dirty === true
        && cancelDisk === writerText,
        JSON.stringify({ saveDlg, afterCancelDirty, diskSame: cancelDisk === writerText }));

    await P.ev(`window.__t.clickRow('Default'); 'ok'`);
    await until(() => P.ev(`window.__t.dialog()`), 4000);
    await P.ev(`window.__t.dlgClick('Switch without saving'); 'ok'`);
    const discarded = await until(() => P.ev(`window.__t.selName('#settings_preset_openai') === 'Default' && !window.__t.overlay() ? true : null`), 10000);
    const discardDisk = fs.readFileSync(writerFile, 'utf8');
    check('Switch without saving changes preset and leaves the preset file alone',
        !!discarded && discardDisk === writerText,
        JSON.stringify({ discarded: !!discarded, diskSame: discardDisk === writerText }));

    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(300);
    const afterDiscardRow = await P.ev(`window.__t.rowInfo('Writer v2.0')`);
    await P.ev(`window.__t.clickRow('Writer v2.0'); 'ok'`);
    const backClean = await until(() => P.ev(`window.__t.selName('#settings_preset_openai') === 'Writer v2.0' && !window.__t.overlay() ? true : null`), 10000);
    await sleep(600);
    await P.ev(`window.__t.open(), 'ok'`);
    await sleep(350);
    const backDetails = await P.ev(`window.__t.details()`);
    const backPromptOn = await P.ev(`(() => {
        const c = [...window.__t.qa('.d-prompts .prow input')].find(x => x.dataset.prompt === ${JSON.stringify(firstPrompt)});
        return c ? c.checked : null;
    })()`);
    const backDisk = fs.readFileSync(writerFile, 'utf8');
    check('a discarded change is gone when the preset is opened again; its prompt is on and the file is unchanged',
        afterDiscardRow && afterDiscardRow.dotShown === false && !!backClean
        && backDetails.promptOff === 1 && backPromptOn === true && backDisk === writerText,
        JSON.stringify({ afterDiscardRow, backClean: !!backClean, backDetails, backPromptOn, diskSame: backDisk === writerText }));

    await P.ev(`(() => {
        const c = [...window.__t.qa('.d-prompts .prow input')].find(x => x.dataset.prompt === ${JSON.stringify(firstPrompt)});
        c.click();
        return 'ok';
    })()`);
    await until(() => P.ev(`window.__t.details().dirtyDot ? true : null`), 6000);
    await P.ev(`window.__t.clickRow('Default'); 'ok'`);
    const saveDlg2 = await until(() => P.ev(`window.__t.dialog()`), 4000);
    await P.ev(`window.__t.dlgClick('Save'); 'ok'`);
    const savedAndSwitched = await until(() => P.ev(`window.__t.selName('#settings_preset_openai') === 'Default' && !window.__t.overlay() ? true : null`), 12000);
    const savedWriter = await until(() => {
        try {
            const before = JSON.parse(writerText);
            const after = JSON.parse(fs.readFileSync(writerFile, 'utf8'));
            if (!Array.isArray(after.prompt_order) || after.prompt_order.length !== before.prompt_order.length) return null;
            // SillyTavern's own save writes its full current preset body (it may add
            // newer fields and refresh UI-only defaults), so check what matters here:
            // prompt contents and this preset's own values stay, and only the one
            // prompt was turned off.
            if (!isDeepStrictEqual(after.prompts, before.prompts)) return null;
            for (const k of ['temperature', 'openai_max_context', 'openai_max_tokens']) {
                if (!isDeepStrictEqual(after[k], before[k])) return null;
            }
            let changed = null;
            for (let i = 0; i < after.prompt_order.length; i++) {
                const b = before.prompt_order[i], a = after.prompt_order[i];
                if (isDeepStrictEqual(b, a)) continue;
                if (changed) return null;
                const bm = new Map((b.order || []).map(o => [o.identifier, o]));
                if (!(a.order || []).every(o => o.identifier === firstPrompt
                    ? o.enabled === false
                    : isDeepStrictEqual(o, bm.get(o.identifier)))) return null;
                changed = a;
            }
            return changed && changed.order.some(o => o.identifier === firstPrompt && o.enabled === false) ? after : null;
        } catch { return null; }
    }, 15000);
    check('Save writes the prompt change to SillyTavern\'s preset file and then switches',
        !!saveDlg2 && !!savedAndSwitched && !!savedWriter,
        JSON.stringify({ saveDlg2, savedAndSwitched: !!savedAndSwitched, savedWriter: !!savedWriter }));

    // ---- Connection Manager switching a profile switches the preset and records a use ----
    const cmBefore = await P.ev(`(() => {
        const cm = SillyTavern.getContext().extensionSettings.connectionManager;
        return { profiles: structuredClone(cm.profiles), selected: cm.selectedProfile };
    })()`);
    const v2BeforeCm = metaOf('Writer v2.0');
    await P.ev(`(() => {
        const c = SillyTavern.getContext();
        const cm = c.extensionSettings.connectionManager;
        cm.profiles = cm.profiles.filter(p => p.id !== 'plus-test');
        cm.profiles.push({
            id: 'plus-test', name: 'PlusTest', mode: 'cc', api: 'custom', model: 'fake-model',
            'api-url': ${JSON.stringify(fake.url)}, preset: 'Writer v2.0',
        });
        c.saveSettingsDebounced();
        return cm.profiles.length;
    })()`);
    const cmCmd = await P.ev(`await SillyTavern.getContext().executeSlashCommandsWithOptions('/profile await=true timeout=0 PlusTest')`);
    const cmSwitched = await until(() => P.ev(`(() => {
        const cm = SillyTavern.getContext().extensionSettings.connectionManager;
        return cm.selectedProfile === 'plus-test' && window.__t.selName('#settings_preset_openai') === 'Writer v2.0';
    })()`), 10000);
    const v2AfterCm = await until(() => {
        const m = metaOf('Writer v2.0');
        return m && m.count > (v2BeforeCm?.count || 0) && m.lastUsed >= (v2BeforeCm?.lastUsed || 0) ? m : null;
    }, 8000);
    check('Connection Manager profile switch loads its preset and records the use',
        cmSwitched === true && !!v2AfterCm,
        JSON.stringify({ cmCmd, cmSwitched, before: v2BeforeCm, after: v2AfterCm }));
    await P.ev(`(() => {
        const c = SillyTavern.getContext();
        const cm = c.extensionSettings.connectionManager;
        cm.profiles = ${JSON.stringify(cmBefore.profiles)};
        cm.selectedProfile = ${JSON.stringify(cmBefore.selected)};
        c.saveSettingsDebounced();
        return 'ok';
    })()`);
    await P.ev(`await (async () => {
        const pm = SillyTavern.getContext().getPresetManager('openai');
        if (pm.getSelectedPresetName() !== 'Default') await pm.selectPreset(pm.findPreset('Default'));
        return pm.getSelectedPresetName();
    })()`);
    const cmRestored = await until(() => P.ev(`(() => {
        const cm = SillyTavern.getContext().extensionSettings.connectionManager;
        return cm.selectedProfile === ${JSON.stringify(cmBefore.selected)}
            && !cm.profiles.some(p => p.id === 'plus-test') && window.__t.selName('#settings_preset_openai') === 'Default';
    })()`), 10000);
    await sleep(350);
    check('the temporary Connection Manager profile is removed and Default is selected again', cmRestored === true, JSON.stringify({ cmRestored }));

    // ---- a launcher profile switch keeps the app-data preset library ----
    P?.close?.();
    P = null;
    await a.launcher.ev(`await D.stopServer(); 'ok'`);
    await until(() => a.launcher.ev(`await (async () => (await D.getState()).running === false)()`), 15000, 200);
    const storeAfterStop = JSON.stringify(readStore());
    const p2Used = await a.launcher.ev(`await D.profileUse('p2')`);
    const onP2 = await until(() => a.launcher.ev(`await (async () => {
        const s = (await D.getState()).settings;
        const norm = p => String(p || '').replace(/\\//g, '\\\\').replace(/\\\\+$/, '').toLowerCase();
        return norm(s.sillytavernPath) === ${JSON.stringify(clonedStore(FAKE_ST))};
    })()`), 8000, 150);
    const storeOnP2 = JSON.stringify(readStore());
    const p1Used = await a.launcher.ev(`await D.profileUse('p1')`);
    const onP1 = await until(() => a.launcher.ev(`await (async () => {
        const s = (await D.getState()).settings;
        const norm = p => String(p || '').replace(/\\//g, '\\\\').replace(/\\\\+$/, '').toLowerCase();
        return norm(s.sillytavernPath) === ${JSON.stringify(clonedStore(CLONE))};
    })()`), 8000, 150);
    const storeOnP1 = JSON.stringify(readStore());
    check('a launcher profile switch keeps the preset library in app data intact',
        p2Used === true && p1Used === true && onP2 === true && onP1 === true
        && storeAfterStop === storeOnP2 && storeAfterStop === storeOnP1 && storeOnP1.length > 0,
        JSON.stringify({ p2Used, p1Used, onP2, onP1, sameP2: storeAfterStop === storeOnP2, sameP1: storeAfterStop === storeOnP1 }));

    await a.launcher.ev(`await D.startServer(); 'ok'`);
    await until(() => a.launcher.ev(`await (async () => (await D.getState()).running === true)()`), 20000, 250);
    P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext`), 90000, 400);
    await until(() => P.ev(`document.querySelector('#settings_preset_openai')?.options.length >= 500`), 60000, 400);
    await P.ev(`await (async () => {
        const pm = SillyTavern.getContext().getPresetManager('openai');
        if (pm.getSelectedPresetName() !== 'Default') await pm.selectPreset(pm.findPreset('Default'));
        return pm.getSelectedPresetName();
    })()`);
    await sleep(500);
    await openTestChat(P, 5);
    await until(() => P.ev(`!document.querySelector('.splash-screen')`), 60000, 300);
    await installHelpers(P);
    const reopened = await until(() => P.ev(`(() => { const r = window.__t.open(); return r.visible ? r : null; })()`), 20000, 300);
    await sleep(450);
    const backUi = await P.ev(`(() => {
        const t = window.__t;
        return {
            open: t.overlay(), opts: t.optCount('#settings_preset_openai'), folders: t.folders(),
            starred: t.sectionRows('starred'), all: t.allRows().length,
        };
    })()`);
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(120);
    check('after the profile switch back and a server restart, 500 presets, folders and stars are still there',
        !!reopened && backUi.open === true && backUi.opts === 500
        && backUi.folders.some(f => f.name === 'Themes' && f.count === '3')
        && backUi.folders.some(f => f.name === 'Style packs' && f.count === '0')
        && backUi.starred.includes('Writer v2.0') && backUi.starred.includes('Default')
        && backUi.all > 0,
        JSON.stringify({ reopened, backUi }));
    bar = await a.page('stbar.html');

    // ---- the master switch: Home and the SillyTavern window menu, live without reload ----
    await P.ev(`(() => { const r = window.__t.open(); if (r.visible) window.__t.esc(); window.__noReload = 'plus-keep'; return 'ok'; })()`);
    await sleep(200);
    await a.launcher.ev(`document.querySelector('#homePlus').click(); 'ok'`);
    const offHome = await until(() => a.launcher.ev(`await (async () => {
        const s = (await D.getState()).settings;
        const cb = document.querySelector('#homePlus');
        return s.plus === false && cb.checked === false;
    })()`), 12000, 150);
    const offPage = await until(() => P.ev(`!document.querySelector('[data-stdesk-part="presets"]') && window.__noReload === 'plus-keep'`), 12000, 150);
    const offBridge = await P.ev(`await window.__stDesktopPlus.call('load')`);
    await P.ev(`document.querySelector('#settings_preset_openai').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); 'ok'`);
    await sleep(200);
    const offUi = await P.ev(`({ host: !!document.querySelector('[data-stdesk-part="presets"]'), overlay: !!window.__t.overlay() })`);
    check('Home switch turns SillyTavern+ off at once: host and listeners gone, bridge refuses, no reload, nothing opens',
        !!offHome && offPage === true && offBridge && offBridge.error === 'SillyTavern+ is off'
        && offUi.host === false && offUi.overlay === false,
        JSON.stringify({ offHome: !!offHome, offPage, offBridge, offUi }));

    await a.main.ev(`(() => {
        const { Menu } = require('electron');
        globalThis.__realBuild = Menu.buildFromTemplate;
        Menu.buildFromTemplate = t => { globalThis.__menu = t; return { popup() {} }; };
        return 'ok';
    })()`);
    await bar.ev(`bar.action('menu'); 'ok'`);
    await sleep(500);
    const menuInfo = await a.main.ev(`(() => {
        const { Menu } = require('electron');
        if (globalThis.__realBuild) Menu.buildFromTemplate = globalThis.__realBuild;
        const t = globalThis.__menu || [];
        const it = t.find(x => x && x.type === 'checkbox' && /^SillyTavern\\+/.test(String(x.label || '')));
        const info = it ? { label: it.label, type: it.type, checked: it.checked } : null;
        if (it && typeof it.click === 'function') it.click();
        return info;
    })()`);
    const onMenu = await until(() => a.launcher.ev(`await (async () => {
        const s = (await D.getState()).settings;
        const cb = document.querySelector('#homePlus');
        return s.plus === true && cb.checked === true;
    })()`), 12000, 150);
    const onPicker = await until(() => P.ev(`(() => {
        const r = window.__t.open();
        return r.visible ? r : null;
    })()`), 12000, 250);
    await sleep(350);
    const onUi = await P.ev(`({ noReload: window.__noReload === 'plus-keep', open: window.__t.overlay(), opts: window.__t.optCount('#settings_preset_openai'), rows: window.__t.allRows().length })`);
    await P.ev(`window.__t.esc(); 'ok'`);
    await sleep(100);
    check('the SillyTavern window menu has a SillyTavern+ checkbox; turning it on updates Home and re-enables the picker with no reload',
        !!menuInfo && menuInfo.type === 'checkbox' && menuInfo.checked === false
        && !!onMenu && !!onPicker && onUi.noReload === true && onUi.open === true && onUi.opts === 500 && onUi.rows > 0,
        JSON.stringify({ menuInfo, onMenu: !!onMenu, onPicker: !!onPicker, onUi }));

    await a.launcher.ev(`document.querySelector('#homePlus').click(); 'ok'`);
    const offAgain = await until(() => a.launcher.ev(`await (async () => {
        const s = (await D.getState()).settings;
        const cb = document.querySelector('#homePlus');
        return s.plus === false && cb.checked === false;
    })()`), 12000, 150);
    const hostGoneAgain = await until(() => P.ev(`!document.querySelector('[data-stdesk-part="presets"]')`), 12000, 150);
    check('Home turns SillyTavern+ off again and the page part is removed', !!offAgain && hostGoneAgain === true, JSON.stringify({ offAgain: !!offAgain, hostGoneAgain }));

//__NEXT__

} catch (e) {
    check('test ran to the end without an exception', false, e?.stack || String(e));
} finally {
    try { restorePresets(); } catch { /* cleanup */ }
    try { if (hadSettings) fs.writeFileSync(CLONE_SETTINGS, hadSettings); } catch { /* cleanup */ }
    try { P?.close?.(); } catch { /* cleanup */ }
    try { bar?.close?.(); } catch { /* cleanup */ }
    if (a) await a.quit().catch(() => {});
    if (fake) await fake.close().catch(() => {});
    fs.rmSync(FAKE_ST, { recursive: true, force: true });
    finish();
}
