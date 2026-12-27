// Batch 47 app test: Calm 3-column Prompt Graph at 1280x800 (incl. 160-prompt stress test).
//   node tests/app/graph47.mjs [--shots <folder>]
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, keepClone } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const keep = keepClone(CLONE); // (settings and chats as they were: other suites run on this copy)

const at = process.argv.indexOf('--shots');
const SHOTS = at > 0 ? process.argv[at + 1] : '';

const until = async (fn, ms = 25000, step = 80) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const r = await Promise.resolve().then(fn).catch(() => null);
        if (r) return r;
        await sleep(step);
    }
    return null;
};

let a, P;
try {
    a = await launch({ name: 'graph47', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(() => P.ev(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.nodestudio?.isOn?.()`), 90000, 250);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await openTestChat(P, 3);
    await sleep(500);

    const NS = `window.__stDesktopPageKit.parts.nodestudio`;
    const SR = `document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot`;
    const shot = async name => {
        if (!SHOTS) return;
        fs.mkdirSync(SHOTS, { recursive: true });
        const rect = await P.ev(`(() => {
            const win = document.querySelector('[data-stdesk-part="prompteditor"]')?.shadowRoot?.querySelector('.win')
                || ${SR}?.querySelector('.studio');
            if (!win) return null;
            const r = win.getBoundingClientRect();
            return { x: Math.max(0, Math.floor(r.left)), y: Math.max(0, Math.floor(r.top)), width: Math.min(innerWidth, Math.ceil(r.width)), height: Math.min(innerHeight, Math.ceil(r.height)), scale: 1 };
        })()`);
        const { result } = await P.send('Page.captureScreenshot', rect && rect.width > 100 ? { format: 'png', clip: rect } : { format: 'png' });
        fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(result.data, 'base64'));
    };

    // 1. Zero startup DOM
    const before = await P.ev(`({ dom: !!document.querySelector('[data-stdesk-part="nodestudio"]'), st: ${NS}.getState() })`);
    check('Zero DOM before opening Graph', !before.dom && before.st.on && !before.st.open, JSON.stringify(before));

    // Seed synthetic preset matching graph.png (plus legacy studio positions to verify preservation)
    await P.ev(`await (async () => {
        const pm = (await import('/scripts/openai.js')).promptManager;
        pm.serviceSettings.prompts = [
            { identifier: 'main', name: 'Main prompt', role: 'system', content: 'Narrate clearly for {{user}}.', marker: false },
            { identifier: 'who', name: 'Who the character is', role: 'system', content: '{{description}}', marker: false },
            { identifier: 'examples', name: 'How they talk', role: 'system', content: '{{mesExamples}}', marker: false },
            { identifier: 'persona', name: 'Who you are', role: 'system', content: '{{persona}}', marker: false },
            { identifier: 'worldInfoBefore', name: 'Lorebook, before', marker: true },
            ...Array.from({ length: 9 }, (_, i) => ({ identifier: 'off' + i, name: 'Off ' + (i + 1), role: 'system', content: 'Disabled prompt ' + i, marker: false })),
            { identifier: 'charDescription', name: 'Char Description', marker: true },
            { identifier: 'scenario', name: 'Scenario', marker: true },
            { identifier: 'chatHistory', name: 'Chat History', marker: true },
            { identifier: 'scene', name: 'Scene rules', role: 'system', content: '{{char}} tone: {{getvar::style}}', injection_position: 1, injection_depth: 1, marker: false },
            { identifier: 'tone', name: 'Tone', role: 'system', content: '{{setvar::mood::calm}} {{setvar::style::crisp}} {{getvar::mood}}', injection_position: 1, injection_depth: 1, marker: false },
            { identifier: 'stay', name: 'Stay in character', role: 'system', content: 'Always stay as {{char}}.', marker: false },
            { identifier: 'len', name: 'Length of the answer', role: 'system', content: 'Write 2-3 paragraphs.', marker: false },
        ];
        const ord = pm.getPromptOrderForCharacter(pm.activeCharacter);
        ord.length = 0;
        ord.push(
            { identifier: 'main', enabled: true },
            { identifier: 'who', enabled: true },
            { identifier: 'examples', enabled: true },
            { identifier: 'persona', enabled: true },
            { identifier: 'worldInfoBefore', enabled: true },
            ...Array.from({ length: 9 }, (_, i) => ({ identifier: 'off' + i, enabled: false })),
            { identifier: 'charDescription', enabled: true },
            { identifier: 'scenario', enabled: false },
            { identifier: 'chatHistory', enabled: true },
            { identifier: 'scene', enabled: true },
            { identifier: 'tone', enabled: true },
            { identifier: 'stay', enabled: true },
            { identifier: 'len', enabled: true },
        );
        const sel = document.querySelector('#settings_preset_openai');
        const name = sel?.selectedOptions?.[0]?.textContent?.trim() || 'Default';
        await window.__stDesktopPlus.studio('saveStudio', name, {
            positions: { main: { x: 42, y: 84 } },
            reroutes: [{ id: 'r1', edgeId: 'e1', x: 100, y: 200 }],
            viewport: { x: 12, y: 34, zoom: 0.77 },
            frames: [{ id: 'sec-world', name: 'World and people', color: '#2a84c2', collapsed: false, nodeIds: ['who', 'examples', 'persona', 'worldInfoBefore'] }],
        });
        await window.__stDesktopPlus.promptmgr('saveGroups', name, {
            compact: false, showCheckboxes: false,
            sections: [{ id: 'sec-world', name: 'World and people', color: '#2a84c2', collapsed: false, promptIds: ['who', 'examples', 'persona', 'worldInfoBefore'] }],
        });
        return 'ok';
    })()`);

    // Open prompt editor -> Graph view
    await P.ev(`await window.__stDesktopPageKit.parts.prompteditor.open({ view: 'graph' }); 'ok'`);
    await until(() => P.ev(`${NS}.getState().open && ${SR}.querySelectorAll('.stage').length === 3`), 8000);
    await sleep(250);

    // 2. Three fixed columns with zero overlap at 1280x800
    const cols = await P.ev(`(() => {
        const s = ${SR};
        const l = s.querySelector('.col-left').getBoundingClientRect();
        const c = s.querySelector('.col-center').getBoundingClientRect();
        const r = s.querySelector('.col-right').getBoundingClientRect();
        return { l: Math.round(l.right), cL: Math.round(c.left), cR: Math.round(c.right), rL: Math.round(r.left), noOverlap: l.right <= c.left + 1 && c.right <= r.left + 1 && r.width >= 200 };
    })()`);
    check('3 columns render cleanly with zero overlap at 1280x800', cols.noOverlap, JSON.stringify(cols));

    // 3. Default 0 lines when nothing is selected; click Character -> only its lines shown; Show all lines -> all shown
    await P.ev(`${SR}.querySelector('.col-center').click(); 'ok'`);
    await sleep(120);
    const lines0 = await P.ev(`${SR}.querySelectorAll('.lines-svg path').length`);
    check('Default graph shows 0 lines when nothing is selected', lines0 === 0, String(lines0));

    await P.ev(`${SR}.querySelector('[data-graph-id="__src_char"]').click(); 'ok'`);
    await sleep(150);
    const linesChar = await P.ev(`${SR}.querySelectorAll('.lines-svg path').length`);
    const rightTxt = await P.ev(`${SR}.querySelector('.col-right').textContent`);
    check('Clicking Character shows only its lines and target list in right column', linesChar >= 3 && rightTxt.includes('Who the character is') && rightTxt.includes("Scenario isn't used anywhere"), JSON.stringify({ linesChar }));
    await shot('graph-calm');

    await P.ev(`${NS}.setShowAllLines(true); 'ok'`);
    await sleep(150);
    const linesAll = await P.ev(`${SR}.querySelectorAll('.lines-svg path').length`);
    check('Show all lines draws more connections than single source selection', linesAll > linesChar, JSON.stringify({ linesChar, linesAll }));
    await P.ev(`${NS}.setShowAllLines(false); 'ok'`);

    // 4. Folded off prompts expand & fold
    const foldTxt = await P.ev(`${SR}.querySelector('.off-fold')?.textContent || ''`);
    check('Disabled prompts fold into "+ 9 prompts that are off"', foldTxt.includes('9 prompts that are off'), foldTxt);
    await P.ev(`${SR}.querySelector('.off-fold').click(); 'ok'`);
    await sleep(100);
    const expandedCount = await P.ev(`${SR}.querySelectorAll('.off-group .node').length`);
    check('Clicking folded off row expands disabled prompts', expandedCount === 9, String(expandedCount));
    await P.ev(`${SR}.querySelector('.off-fold').click(); 'ok'`);

    // 5. Reorder section moves all its member prompts together
    await P.ev(`await ${NS}.reorderSection('sec-world', 'main', 'before'); 'ok'`);
    const afterSecOrder = await P.ev(`(await import('/scripts/openai.js')).promptManager.getPromptOrderForCharacter((await import('/scripts/openai.js')).promptManager.activeCharacter).slice(0, 5).map(o => o.identifier)`);
    check('Dragging section moves all member prompts together', JSON.stringify(afterSecOrder) === JSON.stringify(['who', 'examples', 'persona', 'worldInfoBefore', 'main']), JSON.stringify(afterSecOrder));
    await P.ev(`await ${NS}.doUndo(); 'ok'`);

    // (SillyTavern sets the variables when it counts: "read before it is set" is only true in a chat that hasn't got them)
    await P.ev(`SillyTavern.getContext().chatMetadata.variables = {}; window.__stDesktopPageKit.parts.prompteditor.close(); await new Promise(r => setTimeout(r, 300)); SillyTavern.getContext().chatMetadata.variables = {}; await window.__stDesktopPageKit.parts.prompteditor.open({ view: 'graph' }); 'ok'`); await sleep(300);
    // 6. Problems & 1-click repairs (read-before-write, missing scenario, duplicate slot)
    const probBefore = await P.ev(`${NS}.getState().problemCount`);
    check('Detects read-before-write, missing Scenario, and duplicate slot', probBefore >= 3, String(probBefore));
    await P.ev(`await ${NS}.applyProblemRepair('rbw:local:style'); 'ok'`);
    await P.ev(`await ${NS}.applyProblemRepair('missing:scenario'); 'ok'`);
    await P.ev(`await ${NS}.applyProblemRepair('dup-slot:description'); 'ok'`);
    const probAfter = await P.ev(`${NS}.getState().problemCount`);
    check('1-click repairs fix all three problems', probAfter === 0, JSON.stringify({ probBefore, probAfter }));
    await P.ev(`await ${NS}.doUndo(); await ${NS}.doUndo(); await ${NS}.doUndo(); 'ok'`);
    const probUndone = await P.ev(`${NS}.getState().problemCount`);
    check('Undo reverses repairs cleanly', probUndone === probBefore, String(probUndone));

    // 7. Variable insert, Duplicate, Dry run (0 chat var mutation)
    await P.ev(`await ${NS}.insertVarReference('len', 'local', 'mood'); 'ok'`);
    const lenHasMood = await P.ev(`(await import('/scripts/openai.js')).promptManager.serviceSettings.prompts.find(p => p.identifier === 'len').content.includes('{{getvar::mood}}')`);
    check('Dragging/inserting variable adds {{getvar::mood}}', lenHasMood);
    const copyId = await P.ev(`await ${NS}.duplicatePromptNode('len')`);
    check('Duplicate creates a copy of the prompt', Boolean(copyId));
    const varsBefore = await P.ev(`JSON.stringify(SillyTavern.getContext().chatMetadata?.variables || {})`);
    await P.ev(`${NS}.openDryRunPreview(); 'ok'`);
    const dryOpen = await P.ev(`${NS}.getState().dryRunOpen`);
    const varsAfter = await P.ev(`JSON.stringify(SillyTavern.getContext().chatMetadata?.variables || {})`);
    check('Dry run opens read-only preview with 0 chat var mutation', dryOpen && varsBefore === varsAfter);
    const dryText = await P.ev(`${SR}.querySelector('.dry-body').textContent`); check('and has the texts, with names filled in', /Write 2-3 paragraphs/.test(dryText) && !/\{\{char\}\}/.test(dryText), dryText.slice(0, 200)); await shot('graph-dry');
    await P.ev(`${SR}.querySelector('.dry-hdr .tbtn').click(); 'ok'`);

    // 7b. By hand: typing, another prompt at once, Ctrl+F, dragging, a section
    const PMX = `(await import('/scripts/openai.js')).promptManager`, textOf = id => P.ev(`await (async () => ${PMX}.serviceSettings.prompts.find(p => p.identifier === '${id}').content)()`), orderNow = () => P.ev(`await (async () => { const m = ${PMX}; return m.getPromptOrderForCharacter(m.activeCharacter).map(o => o.identifier).join(' '); })()`);
    const mid = (sel, low = 0.5) => P.ev(`(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + 60, r.top + r.height * ${low}]; })(${SR}.querySelector(${JSON.stringify(sel)}))`), node = id => `.node[data-node-id="${id}"]`;
    const mouse = (type, x, y, more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more }), click = async (sel, n = 1) => { const [x, y] = await mid(sel); await sleep(80); const q = await mid(sel); for (let i = 1; i <= n; i++) for (const t of ['mousePressed', 'mouseReleased']) await mouse(t, ...q, { button: 'left', clickCount: i }); };
    await click(node('stay')); await until(() => P.ev(`!!${SR}.querySelector('.ins-editor .cm-content, .ins-editor textarea') || !!${SR}.querySelector('.ins-editor')?.firstElementChild?.shadowRoot`), 8000); await sleep(400);
    await P.ev(`(function f(r) { const e = r.querySelector('.cm-content, textarea.ins-fallback'); if (e) { e.focus(); return true; } return [...r.querySelectorAll('*')].some(x => x.shadowRoot && f(x.shadowRoot)); })(${SR}.querySelector('.ins-editor')); 'ok'`);
    await P.send('Input.insertText', { text: 'TYPED ' }); await sleep(30); await click(node('len')); await sleep(500); const typed = await textOf('stay'); await click(node('stay')); await sleep(400); await click(node('len')); await sleep(300);
    check('typed, and another prompt at once: it is in the preset, and stays there', typed.includes('TYPED ') && (await textOf('stay')) === typed, JSON.stringify([typed, await textOf('stay')]));
    await P.ev(`${SR}.querySelector('.col-center').click(); 'ok'`); await P.ev(`window.__stDesktopPageKit.editorFind(); 'ok'`); await sleep(200); // (what the window calls for Ctrl+F) check('Ctrl+F goes to the search of the graph', await P.ev(`${SR}.activeElement === ${SR}.querySelector('.search')`));
    const was = await orderNow(), drag = async (from, to, low) => { const q = await mid(from); await mouse('mouseMoved', ...q); await mouse('mousePressed', ...q, { button: 'left', buttons: 1, clickCount: 1 }); for (const d of [4, 9]) await mouse('mouseMoved', q[0] + d, q[1] + d, { button: 'left', buttons: 1 }); const r = await P.ev(`(e => { const r = e.getBoundingClientRect(); return [r.left + 60, r.top + r.height * ${low}]; })(${SR}.querySelector(${JSON.stringify(to)}))`); for (let i = 0; i < 3; i++) { await mouse('mouseMoved', r[0] + i, r[1], { button: 'left', buttons: 1 }); await sleep(60); } await mouse('mouseReleased', r[0], r[1], { button: 'left', clickCount: 1 }); await sleep(400); };
    await P.send('Input.setInterceptDrags', { enabled: false }).catch(() => {}); await drag(node('len'), node('stay'), 0.2); const moved = await orderNow(); check('dragged with the mouse: before the other one', moved.indexOf('len') < moved.indexOf('stay') && moved !== was, moved);
    await P.ev(`await ${NS}.doUndo(); 'ok'`); check('and back', await orderNow() === was);
    await click(node('len')); await sleep(300); await P.ev(`[...${SR}.querySelectorAll('.tbtn')].find(b => b.textContent === '+ Section').click(); 'ok'`); await sleep(400); await P.send('Input.insertText', { text: 'The end' }); for (const type of ['rawKeyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(500);
    check('a new section asks for its name', await P.ev(`[...${SR}.querySelectorAll('.frame-hdr b')].some(b => b.textContent === 'The end')`)); await shot('graph-section');

    // 7c. The colours of the theme
    const light = await P.ev(`(() => { const s = document.documentElement.style, w = ['--SmartThemeBodyColor', '--SmartThemeBlurTintColor'].map(k => [k, s.getPropertyValue(k), s.getPropertyPriority(k)]); s.setProperty('--SmartThemeBodyColor', 'rgb(40, 40, 40)', 'important'); s.setProperty('--SmartThemeBlurTintColor', 'rgb(240, 240, 240)', 'important'); window.__w = w; const c = getComputedStyle(${SR}.querySelector('.node')); return c.color; })()`); await sleep(300); await shot('graph-light'); check('a light theme makes it light', light === 'rgb(40, 40, 40)', light);
    await P.ev(`for (const [k, v, p] of window.__w) document.documentElement.style.setProperty(k, v, p); 'ok'`);

    // 8. Legacy prompt-studio.json fields preserved (47.5)
    await P.ev(`window.__stDesktopPageKit.parts.prompteditor.close(); 'ok'`);
    await sleep(500);
    const keptLegacy = await P.ev(`await (async () => {
        const sel = document.querySelector('#settings_preset_openai');
        const name = sel?.selectedOptions?.[0]?.textContent?.trim() || 'Default';
        const r = await window.__stDesktopPlus.studio('loadStudio', name);
        return { pos: r?.state?.positions?.main, rr: r?.state?.reroutes?.length, zoom: r?.state?.viewport?.zoom };
    })()`);
    check('Legacy saved positions, reroutes & viewport preserved in file', keptLegacy?.pos?.x === 42 && keptLegacy?.rr === 1 && keptLegacy?.zoom === 0.77, JSON.stringify(keptLegacy));

    // 9. 160-prompt stress test at 1280x800
    const stress = await P.ev(`await (async () => {
        const pm = (await import('/scripts/openai.js')).promptManager;
        pm.serviceSettings.prompts = [{ identifier: 'chatHistory', name: 'Chat History', marker: true }];
        const ord = pm.getPromptOrderForCharacter(pm.activeCharacter);
        ord.length = 0;
        for (let i = 0; i < 160; i++) {
            const id = 's-' + i;
            pm.serviceSettings.prompts.push({
                identifier: id,
                name: 'Rule ' + (i + 1) + (i === 5 ? ' (Persona)' : ''),
                role: 'system',
                content: i === 5 ? '{{persona}}' : (i % 3 === 0 ? '{{char}} {{setvar::k' + (i % 10) + '::v}}' : '{{getvar::k' + (i % 10) + '}}'),
                marker: false,
                injection_position: i >= 145 ? 1 : 0,
                injection_depth: 2,
            });
            ord.push({ identifier: id, enabled: i % 4 !== 0 });
        }
        ord.splice(130, 0, { identifier: 'chatHistory', enabled: true });
        const t0 = performance.now();
        await window.__stDesktopPageKit.parts.prompteditor.open({ view: 'graph' });
        const ms = Math.round(performance.now() - t0);
        const s = document.querySelector('[data-stdesk-part="nodestudio"]').shadowRoot;
        s.querySelector('[data-graph-id="__src_persona"]').click();
        await new Promise(r => setTimeout(r, 120));
        const rightHasPersona = s.querySelector('.col-right').textContent.includes('Rule 6 (Persona)');
        return { ms, st: window.__stDesktopPageKit.parts.nodestudio.getState(), rightHasPersona };
    })()`);
    check('160-prompt preset opens fast & clicking You (persona) shows where it goes', stress.st.promptCount === 161 && stress.rightHasPersona && stress.ms < 1500, JSON.stringify({ ms: stress.ms, prompts: stress.st.promptCount, off: stress.st.foldedOffCount, rightHasPersona: stress.rightHasPersona }));
    await shot('graph-160');

    // 10. Clean teardown
    await P.ev(`window.__stDesktopPageKit.set('nodestudio', false); window.__stDesktopPageKit.set('prompteditor', false); 'ok'`);
    await sleep(150);
    const left = await P.ev(`document.querySelectorAll('[data-stdesk-part="nodestudio"]').length`);
    check('Turning off removes all graph DOM', left === 0, String(left));
} catch (e) {
    check('no error', false, String(e.stack || e).slice(0, 900));
} finally {
    await a?.quit().catch(() => {});
}
keep();
finish();
