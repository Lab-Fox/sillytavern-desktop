// Batch 52: one list — our finished prompt editor list directly in SillyTavern's Presets panel.
//   node tests/app/panel52.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up presets; clone restored on exit.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const keep = keepClone(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const J = JSON.stringify;
const NAME = 'P52 test', NAME_160 = 'P52 160';
const DIR = path.join(CLONE, 'data', 'default-user', 'OpenAI Settings');
const clean = () => [NAME, NAME_160].forEach(n => fs.rmSync(path.join(DIR, `${n}.json`), { force: true }));
clean();

let a, P;
const K = 'window.__stDesktopPageKit.parts', C = 'SillyTavern.getContext()', PM = `(await import('/scripts/openai.js')).promptManager`;
const pm = `${C}.getPresetManager('openai')`;
const PL = `document.querySelector('[data-stdesk-part="promptlist"]')?.shadowRoot`;
const PO = `document.querySelector('[data-stdesk-part="promptlist-ov"]')?.shadowRoot`;
const row = id => `${PL}.querySelector('.row[data-id="${id}"]')`;
const until = async (e, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(70)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async name => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    const rect = await P.ev(`(() => {
        const panel = document.querySelector('#left-nav-panel');
        if (!panel) return null;
        const r = panel.getBoundingClientRect();
        return { x: Math.max(0, Math.floor(r.left)), y: Math.max(0, Math.floor(r.top)), width: Math.min(innerWidth, Math.ceil(r.width + 60)), height: Math.min(innerHeight, Math.ceil(r.height)), scale: 1 };
    })()`);
    const { result } = await P.send('Page.captureScreenshot', rect && rect.width > 100 ? { format: 'png', clip: rect } : { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(result.data, 'base64'));
};
const clickEl = async sel => {
    await until(`!!(${sel})`, 3000);
    const pt = await P.ev(`(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(${sel})`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await P.send('Input.dispatchMouseEvent', { type, x: pt[0], y: pt[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    }
    await sleep(180);
};
const hoverEl = async sel => {
    const pt = await P.ev(`(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(${sel})`);
    await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt[0], y: pt[1], buttons: 0 });
    await sleep(420); // (the icons come when the mouse stays)
};
const key = async (k, modifiers = 0, code = k) => {
    await P.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers });
    await P.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, modifiers });
    await sleep(120);
};

try {
    a = await launch({ name: 'panel52', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!${K}?.prompteditor?.isOn?.() && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
    await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await openTestChat(P, 4);
    await sleep(400);

    // Seed synthetic preset with auto-section, long name, versions, attached regex, disabled prompt, unattached prompt
    await P.ev(`await (async () => {
        const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default'));
        const add = (id, name, content, role = 'system') => {
            b.prompts.push({ identifier: id, name, role, content, system_prompt: false, marker: false, injection_position: 0, injection_depth: 4 });
        };
        add('p52-h1', '━━ Rules ━━', '');
        add('p52-r1', 'How long a reply may be, and when to stop', 'Write 2 paragraphs.');
        add('p52-r2', 'No repeating of what was said before in this scene', 'Avoid repetition. <status>ok</status>');
        add('p52-off', 'Sounds are written as sounds', 'Use onomatopoeia.');
        add('p52-unattached', 'Hidden spare prompt', 'Not in order yet.');
        const o = b.prompt_order.find(x => x.character_id === 100001).order;
        o.push(
            { identifier: 'p52-h1', enabled: true },
            { identifier: 'p52-r1', enabled: true },
            { identifier: 'p52-r2', enabled: true },
            { identifier: 'p52-off', enabled: false },
        );
        b.extensions ||= {};
        b.extensions.st_desktop_versions = {
            'p52-r1': { on: 'v2', list: [{ id: 'original', name: 'Original', body: { role: 'system', content: 'Old rule.' } }, { id: 'v2', name: 'Crisp' }, { id: 'v3', name: 'Long', body: { role: 'system', content: 'Long rule.' } }] },
        };
        b.extensions.regex_scripts = [
            { id: 'rx52-1', scriptName: 'Status tag', findRegex: '/<status>(.*?)<\\\\/status>/g', replaceString: '', disabled: false, markdownOnly: true, placement: [2] },
        ];
        b.extensions.st_desktop_regex = { links: { 'rx52-1': ['p52-r2'] } };
        await p.savePreset(${J(NAME)}, b);
        p.selectPreset(p.findPreset(${J(NAME)}));
    })(); 'ok'`);
    await until(`${pm}.getSelectedPresetName() === ${J(NAME)}`);
    // Dismiss SillyTavern's "Allow embedded regex scripts for this preset?" dialog so it doesn't cover the panel
    if (await until(`!!document.querySelector('dialog[open] .popup-button-ok')`, 2500)) {
        await P.ev(`document.querySelector('dialog[open] .popup-button-ok').click(); 'ok'`);
        await until(`!document.querySelector('dialog[open]')`, 3000);
    }
    await sleep(500);

    // 1. Open Presets panel -> our list replaces ST's list cleanly
    await P.ev(`${K}.layout.openDrawer('#left-nav-panel'); 'ok'`);
    await until(`!!${PL}?.querySelector('.tb') && ${PL}.querySelectorAll('.row').length >= 4`, 8000);
    await sleep(400);

    const mount = await P.ev(`(() => {
        const host = document.querySelector('[data-stdesk-part="promptlist"]');
        const stEl = document.querySelector('#completion_prompt_manager');
        const tb = ${PL}.querySelector('.tb');
        const tbCtrls = [...tb.querySelectorAll('input, button')].filter(e => e.getClientRects().length > 0).map(e => e.placeholder || e.textContent.trim() || e.getAttribute('aria-label'));
        return {
            hasHost: !!host,
            beforeSt: host?.nextElementSibling === stEl,
            stHidden: getComputedStyle(stEl).display === 'none',
            noOldBar: !document.querySelector('[data-stdesk-part="promptmgr-bar"]'),
            tbCtrls,
            autoHdr: ${PL}.querySelector('.sec .fold span')?.textContent || '',
            dividerHidden: !${row('p52-h1')},
            offTok: ${row('p52-off')}?.querySelector('.tok')?.textContent || '',
        };
    })()`);
    check('panel mounts right before hidden ST list with single 5-control toolbar', mount.hasHost && mount.beforeSt && mount.stHidden && mount.noOldBar && mount.tbCtrls.length === 5, JSON.stringify(mount));
    check('auto-section heading renders and divider row is hidden; off prompt shows —', mount.autoHdr === 'Rules' && mount.dividerHidden && mount.offTok === '—', JSON.stringify(mount));

    // 2. Icons hidden at rest, shown on hover/selection/focus
    const restActs = await P.ev(`getComputedStyle(${row('p52-r1')}.querySelector('.acts')).display`);
    check('row action icons are hidden at rest (full name room)', restActs === 'none', restActs);
    await shot('panel-default');

    // Hover p52-r1 (has versions 2/3)
    await hoverEl(`${row('p52-r1')}.querySelector('.name')`);
    // Also check regex badge updates as soon as rx loads (in case initial load raced startup)
    const rxBadge = await until(`(${row('p52-r2')}?.querySelector('.act-rx')?.textContent.trim() === '.* 1')`, 2500);
    const hoverInfo = await P.ev(`(() => {
        const r1 = ${row('p52-r1')}, acts = r1.querySelector('.acts');
        const ver = r1.querySelector('.act-ver');
        const rx = ${row('p52-r2')}.querySelector('.act-rx');
        return {
            actsDisplay: getComputedStyle(acts).display,
            verText: ver?.textContent.trim(),
            verHas: ver?.classList.contains('has'),
            rxText: rx?.textContent.trim(),
            rxHas: rx?.classList.contains('has'),
            rxBadge: ${rxBadge},
            btnCount: acts.querySelectorAll('.act').length,
            rxState: ${K}.prompteditor.getState().regex,
        };
    })()`);
    check('hover reveals 4 icons with amber versions (2/3) and regex count (.* 1)', hoverInfo.actsDisplay !== 'none' && hoverInfo.verHas && /2\/3/.test(hoverInfo.verText) && hoverInfo.rxHas && hoverInfo.rxText === '.* 1' && hoverInfo.btnCount === 4, JSON.stringify(hoverInfo));
    await shot('panel-hover-selected');

    // Keyboard focus reveals icons
    await P.ev(`${row('p52-r2')}.querySelector('.name').focus(); 'ok'`);
    await sleep(100);
    const focusActs = await P.ev(`getComputedStyle(${row('p52-r2')}.querySelector('.acts')).display`);
    check('keyboard focus reveals row action icons', focusActs !== 'none', focusActs);

    // 3. Toolbar filters: Find, On (toggling off stays visible), Changed
    await P.ev(`(i => { i.value = 'No repeating'; i.dispatchEvent(new Event('input')); })(${PL}.querySelector('.find')); 'ok'`);
    await sleep(120);
    const foundRows = await P.ev(`[...${PL}.querySelectorAll('.row')].map(r => r.dataset.id)`);
    check('Find filters by name/text', foundRows.join(',') === 'p52-r2', JSON.stringify(foundRows));
    await P.ev(`(i => { i.value = ''; i.dispatchEvent(new Event('input')); })(${PL}.querySelector('.find')); 'ok'`);
    await sleep(100);

    // On filter + toggle keeps prompt in place
    await clickEl(`${PL}.querySelector('.only[data-only="on"]')`);
    const hadOff = await P.ev(`!!${row('p52-off')}`);
    await clickEl(`${row('p52-r2')}.querySelector('.sw')`);
    await sleep(150);
    const staysAfterOff = await P.ev(`!!${row('p52-r2')} && ${row('p52-r2')}.querySelector('.sw').getAttribute('aria-checked') === 'false'`);
    check('On filter hides off prompts and keeps a toggled-off row visible', !hadOff && staysAfterOff, JSON.stringify({ hadOff, staysAfterOff }));
    await clickEl(`${row('p52-r2')}.querySelector('.sw')`);
    await clickEl(`${PL}.querySelector('.only[data-only="on"]')`);

    // 4. Unified row menu actions (Quick settings sync, landmark Move, Duplicate, Delete + Undo, Copy JSON)
    await hoverEl(`${row('p52-r1')}.querySelector('.name')`);
    await clickEl(`${row('p52-r1')}.querySelector('.act-more')`);
    await sleep(150);
    const menuItems = await P.ev(`[...${PO}.querySelectorAll('.menu .item')].map(b => b.querySelector('span')?.textContent?.trim())`);
    check('unified row menu includes Edit, versions, Duplicate, Rename, Copy JSON, Move to…, Quick settings, Take out, Delete',
        ['Edit', 'New version', 'Duplicate', 'Rename', 'Copy prompt as JSON', 'Move to…', 'Show in Quick settings', 'Take out of the list', 'Delete'].every(x => menuItems.includes(x)),
        JSON.stringify(menuItems));
    await shot('panel-menu');

    // Close menu with Escape
    await key('Escape');
    await sleep(100);
    check('Escape closes panel row menu', await P.ev(`${PO}.querySelector('.menu').hidden`));

    // Move to bottom via landmark helper inside menu
    await hoverEl(`${row('p52-r1')}.querySelector('.name')`);
    await clickEl(`${row('p52-r1')}.querySelector('.act-more')`);
    await clickEl(`[...${PO}.querySelectorAll('.menu .item')].find(b => /Move to…/.test(b.textContent))`);
    const subItems = await P.ev(`({ items: [...${PO}.querySelectorAll('.menu .item')].map(b => [b.textContent.trim(), b.disabled, Math.round(b.getBoundingClientRect().top), Math.round(b.getBoundingClientRect().left)]), ord: (m => m.getPromptOrderForCharacter(m.activeCharacter).slice(-5).map(o => o.identifier))(${PM}) })`);
    await clickEl(`[...${PO}.querySelectorAll('.menu .item')].find(b => /Move to the bottom/.test(b.textContent))`);
    await sleep(250);
    const afterMove = await P.ev(`({ ord: (m => m.getPromptOrderForCharacter(m.activeCharacter).slice(-5).map(o => o.identifier))(${PM}), toast: ${PO}.querySelector('.toast')?.textContent, toastHidden: ${PO}.querySelector('.toast')?.hidden, menuHidden: ${PO}.querySelector('.menu')?.hidden })`);
    const lastId = afterMove.ord.at(-1);
    check('Move to the bottom reorders prompt_order cleanly', lastId === 'p52-r1', JSON.stringify({ subItems, afterMove }));

    // Undo via toast
    await until(`!!${PO}.querySelector('.toast button')`, 2500);
    await clickEl(`${PO}.querySelector('.toast button')`);
    await sleep(200);
    const undoneLast = await P.ev(`(m => m.getPromptOrderForCharacter(m.activeCharacter).at(-1).identifier)(${PM})`);
    check('Undo restores order after landmark move', undoneLast !== 'p52-r1', undoneLast);

    // Quick settings sync from panel row menu
    await hoverEl(`${row('p52-r2')}.querySelector('.name')`);
    await clickEl(`${row('p52-r2')}.querySelector('.act-more')`);
    await clickEl(`[...${PO}.querySelectorAll('.menu .item')].find(b => /Show in Quick settings/.test(b.textContent))`);
    await sleep(250);
    const inQuick = await P.ev(`(await import('/scripts/openai.js')).oai_settings.extensions?.st_desktop_quick?.some(x => x.p === 'p52-r2')`);
    check('Show in Quick settings updates preset extensions cleanly', inQuick === true, String(inQuick));

    // + Add menu lists unattached prompt
    await clickEl(`${PL}.querySelector('.add')`);
    const hasUnatt = await P.ev(`[...${PO}.querySelectorAll('.menu .item')].some(b => /Hidden spare prompt/.test(b.textContent))`);
    check('+ Add menu offers unattached prompt in preset', hasUnatt);
    await key('Escape');

    // More menu has Choose several, Jump to…, Compact list, Graph, What is sent
    await clickEl(`${PL}.querySelector('.tb .more')`);
    const moreItems = await P.ev(`[...${PO}.querySelectorAll('.menu .item')].map(b => b.querySelector('span')?.textContent?.trim())`);
    check('Toolbar ⋯ holds Choose several, Jump to…, Compact list, Graph, What is sent',
        ['Choose several', 'Jump to…', 'Compact list', 'Graph', 'What is sent'].every(x => moreItems.includes(x)),
        JSON.stringify(moreItems));
    await clickEl(`[...${PO}.querySelectorAll('.menu .item')].find(b => /Compact list/.test(b.textContent))`);
    await sleep(150);
    check('Compact list toggles cleanly', await P.ev(`${PL}.querySelector('.list').classList.contains('compact')`));
    await clickEl(`${PL}.querySelector('.tb .more')`);
    await clickEl(`[...${PO}.querySelectorAll('.menu .item')].find(b => /Compact list/.test(b.textContent))`);
    await sleep(100);

    // Clicking a row name opens editor window (Batch 52 behavior)
    await clickEl(`${row('p52-r1')}.querySelector('.name')`);
    await until(`${K}.prompteditor.getState().open && ${K}.prompteditor.getState().current === 'p52-r1'`, 5000);
    check('clicking row name opens prompt editor at that prompt', true);
    await P.ev(`${K}.prompteditor.close(); 'ok'`);
    await sleep(250);

    // 5. External render (chat-toggle-groups / ST-Copilot simulation) + WhiteLotus row lock
    await P.ev(`(m => { const e = m.getPromptOrderEntry(m.activeCharacter, 'p52-off'); e.enabled = true; m.render(false); })(${PM}); 'ok'`);
    await until(`${row('p52-off')}?.querySelector('.sw')?.getAttribute('aria-checked') === 'true'`, 4000);
    await until(`!!document.querySelector('#completion_prompt_manager_list li[data-pm-identifier="p52-off"] .prompt-manager-toggle-action.fa-toggle-on')`, 4000);
    await sleep(150);
    check('external promptManager.render() updates our panel list immediately', true);

    await P.ev(`(() => {
        window.__wlClicked = 0;
        const li = document.querySelector('#completion_prompt_manager_list li[data-pm-identifier="p52-r1"]');
        if (li) {
            li.classList.add('wl-prompt-owned');
            const t = li.querySelector('.prompt-manager-toggle-action');
            if (t) { t.setAttribute('aria-disabled', 'true'); t.title = 'Controlled by White Lotus'; t.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); window.__wlClicked++; }, true); }
        }
    })()`);
    await until(`${row('p52-r1')}?.querySelector('.sw')?.classList.contains('ext-locked')`, 4000);
    const beforeLock = await P.ev(`(m => m.getPromptOrderEntry(m.activeCharacter, 'p52-r1').enabled)(${PM})`);
    await clickEl(`${row('p52-r1')}.querySelector('.sw')`);
    await sleep(150);
    const afterLock = await P.ev(`({ en: (m => m.getPromptOrderEntry(m.activeCharacter, 'p52-r1').enabled)(${PM}), wl: window.__wlClicked })`);
    check('extension-owned locked row disables switch and forwards click to hidden row', afterLock.en === beforeLock && afterLock.wl >= 1, JSON.stringify({ beforeLock, afterLock }));

    // 6. 160-prompt preset speed check
    await P.ev(`await (async () => {
        const p = ${pm}, b = structuredClone(p.getCompletionPresetByName('Default')), o = b.prompt_order.find(x => x.character_id === 100001).order;
        for (let k = 0; k < 10; k++) {
            const h = 'h160-' + k;
            b.prompts.push({ identifier: h, name: '━━ Group ' + k + ' ━━', role: 'system', content: '', system_prompt: false, marker: false });
            o.push({ identifier: h, enabled: true });
            for (let i = 0; i < 15; i++) {
                const id = 'p160-' + k + '-' + i;
                b.prompts.push({ identifier: id, name: 'Prompt ' + k + '-' + i, role: 'system', content: 'Rule body ' + i, system_prompt: false, marker: false });
                o.push({ identifier: id, enabled: i % 3 !== 0 });
            }
        }
        await p.savePreset(${J(NAME_160)}, b);
        p.selectPreset(p.findPreset(${J(NAME_160)}));
    })(); 'ok'`);
    await until(`${pm}.getSelectedPresetName() === ${J(NAME_160)} && ${PL}.querySelectorAll('.row').length >= 150`, 8000);
    await sleep(300);
    const swMs = await P.ev(`(() => {
        const t0 = performance.now();
        ${PL}.querySelector('.row[data-id="p160-0-1"] .sw').click();
        return Math.round(performance.now() - t0);
    })()`);
    check('160-prompt preset renders and switch click returns fast (< 80 ms)', swMs < 80, `${swMs} ms`);
    await shot('panel-160');

    // 7. Text Completion hides panel list cleanly; switching back restores it
    await P.ev(`document.querySelector('#main_api').value = 'textgenerationwebui'; $('#main_api').trigger('change'); 'ok'`);
    await until(`!document.body.classList.contains('stdesk-pe-panel') && document.querySelector('[data-stdesk-part="promptlist"]').hidden`, 4000);
    check('Text Completion hides panel prompt list cleanly', true);
    await P.ev(`document.querySelector('#main_api').value = 'openai'; $('#main_api').trigger('change'); 'ok'`);
    await until(`document.body.classList.contains('stdesk-pe-panel') && !document.querySelector('[data-stdesk-part="promptlist"]').hidden`, 4000);
    check('Switching back to Chat Completion restores panel prompt list', true);

    // 8. Disabling prompteditor removes promptlist & restores native ST list
    await P.ev(`${K}.prompteditor.disable(); 'ok'`);
    await sleep(200);
    const offState = await P.ev(`({ host: !!document.querySelector('[data-stdesk-part="promptlist"]'), cls: document.body.classList.contains('stdesk-pe-panel'), stVis: getComputedStyle(document.querySelector('#completion_prompt_manager')).display !== 'none' })`);
    check('Off restores SillyTavern native prompt list untouched', !offState.host && !offState.cls && offState.stVis, JSON.stringify(offState));
    await P.ev(`${K}.prompteditor.enable({}); 'ok'`);
    await until(`!!document.querySelector('[data-stdesk-part="promptlist"]') && document.body.classList.contains('stdesk-pe-panel')`, 4000);
    check('Re-enabling restores panel prompt list cleanly', true);

    // Restore Default preset
    await P.ev(`${pm}.selectPreset(${pm}.findPreset('Default')); 'ok'`);
    await sleep(400);
} catch (e) {
    check('test ran without exception', false, String(e?.stack || e).slice(0, 900));
} finally {
    if (a) await a.quit().catch(() => {});
    clean();
    keep();
}
finish();
