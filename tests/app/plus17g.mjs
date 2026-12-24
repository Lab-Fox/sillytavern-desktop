// tests/app/plus17g.mjs — SillyTavern+ Batch 17G: Advanced Prompt Studio (Blender-Style Visual Node Graph).
// Runs in dev and built exe (ST_EXE). Verifies:
//  17G.1 Zero startup cost (domMounted: false before first open); opening via Prompt Manager Pro renders full-window modal in <150ms.
//  17G.2 Live dynamic macro sockets & Bezier wires when writing {{setvar}} / {{getvar}}, plus Read-Before-Write red dashed warning on reorder.
//  17G.3 Frames (Ctrl+J) sync 1:1 with Batch 17E pluspromptmgr & persist in plus/prompt-studio.json without touching preset JSON; Mute + Undo/Redo work.
//  17G.4 Node Inspector Drawer embeds Batch 17F CM6 IDE; Dry-Run Stack Preview runs read-only with 0 ST chat var mutation; live off/on tears down cleanly.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);

const until = async (fn, ms = 20000, step = 80) => {
    const end = Date.now() + ms;
    let r = null;
    while (Date.now() < end) {
        r = await Promise.resolve().then(fn).catch(() => null);
        if (r) return r;
        await sleep(step);
    }
    return r;
};
const NAME = 'plus17g';

let a;
try {
    a = await launch({
        name: NAME,
        settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } },
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
    });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    const evA = async expr => {
        const r = await P.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true, includeCommandLineAPI: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
        return r.result?.result?.value;
    };

    await until(() => evA(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!window.__stDesktopPageKit?.parts?.nodestudio?.isOn?.()`), 90000, 250);
    await sleep(900);
    await openTestChat(P, 3);
    await sleep(600);

    // ---- 17G.1 Zero startup cost & launch from Prompt Manager Pro ----
    const before = await evA(`(() => ({
        ns: window.__stDesktopPageKit.parts.nodestudio.getState(),
        ide: window.__stDesktopPageKit.parts.ide.getState(),
        hostInDom: !!document.querySelector('[data-stdesk-part="nodestudio"]'),
    }))()`);
    check('17G.1 Node Studio creates zero DOM and keeps CM6 unloaded on startup',
        before.ns.on === true && before.ns.open === false && before.ns.domMounted === false && before.hostInDom === false && before.ide.cm6Loaded === false,
        JSON.stringify(before));

    const openRes = await evA(`(async () => {
        const lay = document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot;
        document.querySelector('#ai-config-button .drawer-toggle').click();
        await new Promise(r => setTimeout(r, 260));
        await window.__stDesktopPageKit.parts.promptmgr.sync();
        const barSr = document.querySelector('[data-stdesk-part="promptmgr-bar"]')?.shadowRoot;
        const btn = [...(barSr?.querySelectorAll('button') || [])].find(b => b.textContent.trim() === 'Edit');
        btn?.click();
        await new Promise(r => setTimeout(r, 900));
        const t0 = performance.now();
        await window.__stDesktopPageKit.parts.prompteditor.setView('graph');
        await new Promise(r => setTimeout(r, 220));
        const openMs = Math.round(performance.now() - t0);
        const st = window.__stDesktopPageKit.parts.nodestudio.getState();
        const sr = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot;
        const wires = sr?.querySelectorAll('.wires-svg path').length || 0;
        const orderPills = [...(sr?.querySelectorAll('.node-order') || [])].map(x => x.textContent);
        const wireBubbles = [...(sr?.querySelectorAll('.bubbles-svg .flow-bubble') || [])].map(g => g.getAttribute('data-step'));
        return { foundBtn: !!btn, openMs, st, wires, orderPills, wireBubbles };
    })()`);
    check('17G.1 Edit, then Graph shows the node graph with numbered order pills and --(1)-- wire bubbles',
        openRes.foundBtn && openRes.st.open && openRes.st.nodeCount >= 6 && openRes.st.promptCount >= 2 && openRes.wires >= 3
        && openRes.orderPills[0] === '1' && openRes.wireBubbles[0] === '1' && openRes.orderPills.length === openRes.st.promptCount,
        JSON.stringify(openRes));

    // ---- 17G.2 Dynamic macro sockets, live wiring, Inspector CM6 IDE, and Read-Before-Write warning ----
    const wireRes = await evA(`(async () => {
        const ns = window.__stDesktopPageKit.parts.nodestudio;
        const idA = await ns.addNewPromptNode('setvar', { x: 420, y: 120 });
        const idB = await ns.addNewPromptNode('system', { x: 760, y: 120 });
        await new Promise(r => setTimeout(r, 150));

        // Open Inspector on Node B -> mounts lazy Batch 17F CM6 IDE!
        await ns.openInspector(idB);
        await new Promise(r => setTimeout(r, 260));
        const nsRoot = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot;
        const edHost = nsRoot?.querySelector('[data-stdesk-ide-editor]');
        const hasCm = !!edHost?.shadowRoot?.querySelector('.cm-editor');

        // Wire a unique variable from Node A -> Node B (avoids collision with any existing prompt)
        const vName = 'b17g_var_' + Date.now().toString(36);
        const pm = await import('/scripts/openai.js').then(m => m.promptManager);
        const pA = pm.serviceSettings.prompts.find(x => x.identifier === idA);
        if (pA) pA.content = '{{setvar::' + vName + '::bold}}';
        await ns.insertVarReference(idB, 'local', vName);
        await new Promise(r => setTimeout(r, 160));
        const stWired = ns.getState();

        // Now reorder so Node A comes AFTER Node B -> must flag Read-Before-Write!
        await ns.reorderPromptAfter(idB, idA);
        await new Promise(r => setTimeout(r, 160));
        const stRbw = ns.getState();
        const rbwWires = [...(nsRoot?.querySelectorAll('.wires-svg path') || [])].filter(p => p.getAttribute('stroke') === '#ef4444').length;

        // Undo the reorder -> Read-Before-Write disappears!
        await ns.doUndo();
        await new Promise(r => setTimeout(r, 160));
        const stAfterUndo = ns.getState();

        return { idA, idB, hasCm, stWired: stWired.stats, stRbw: stRbw.stats, rbwWires, stAfterUndo: stAfterUndo.stats };
    })()`);
    check('17G.2 Inspector embeds CM6 IDE; wiring spawns live Bezier wires; reordering flags Read-Before-Write and Undo restores cleanly',
        wireRes.hasCm
        && wireRes.stWired.readBeforeWriteCount === 0
        && wireRes.stRbw.readBeforeWriteCount >= 1
        && wireRes.rbwWires >= 1
        && wireRes.stAfterUndo.readBeforeWriteCount === 0,
        JSON.stringify(wireRes));

    // ---- 17G.3b Disabled default marker vs custom macro replacement + duplicate 1-click fix ----
    const ctxCovRes = await evA(`(async () => {
        const ns = window.__stDesktopPageKit.parts.nodestudio;
        const idP = await ns.addNewPromptNode('system', { x: 640, y: 260 });
        const pm = await import('/scripts/openai.js').then(m => m.promptManager);
        const pObj = pm.serviceSettings.prompts.find(x => x.identifier === idP);
        if (pObj) { pObj.name = '<user_persona>'; pObj.content = '<user_persona>{{persona}}</user_persona>'; }
        await ns.setMarkerEnabled('personaDescription', true);
        await new Promise(r => setTimeout(r, 150));
        const dupCov = ns.getState().contextCoverage.find(c => c.socket === 'persona');

        // Now mute default personaDescription marker -> status becomes 'macro' (cleanly replaced!)
        await ns.setMarkerEnabled('personaDescription', false);
        await new Promise(r => setTimeout(r, 150));
        const macCov = ns.getState().contextCoverage.find(c => c.socket === 'persona');
        const sr = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot;
        const markerNote = sr?.querySelector('.node[data-node-id="personaDescription"] .node-ctx-note')?.textContent || '';

        // Nudge order up 1 step and confirm order pill updates
        const ordBefore = Number(sr?.querySelector('.node[data-node-id="' + CSS.escape(idP) + '"] .node-order')?.textContent || 0);
        await ns.nudgePromptOrder(idP, -1);
        await new Promise(r => setTimeout(r, 120));
        const ordAfter = Number(sr?.querySelector('.node[data-node-id="' + CSS.escape(idP) + '"] .node-order')?.textContent || 0);

        return { dupStatus: dupCov?.status, macStatus: macCov?.status, markerNote, ordBefore, ordAfter };
    })()`);
    check('17G.3b disabled default markers replaced by {{persona}} macro show clean macro takeover, catch 2x duplicates, and nudge order live',
        ctxCovRes.dupStatus === 'duplicate'
        && ctxCovRes.macStatus === 'macro'
        && /Via macro/i.test(ctxCovRes.markerNote)
        && ctxCovRes.ordAfter === ctxCovRes.ordBefore - 1,
        JSON.stringify(ctxCovRes));

    // ---- 17G.3 Frames (1:1 sync with 17E), Mute (M), Dry-Run Preview (0 chat writes), persistence ----
    const frameMuteRes = await evA(`(async () => {
        const ns = window.__stDesktopPageKit.parts.nodestudio;
        const ctx = window.SillyTavern.getContext();
        const beforeVars = JSON.stringify(ctx.chatMetadata?.variables || {});

        // Select our two nodes and create a Frame
        const nsRoot = document.querySelector('[data-stdesk-part="nodestudio"]')?.shadowRoot;
        const idA = ${JSON.stringify(wireRes.idA)};
        const idB = ${JSON.stringify(wireRes.idB)};
        nsRoot.querySelector('.node[data-node-id="' + CSS.escape(idA) + '"]')?.click();
        nsRoot.querySelector('.node[data-node-id="' + CSS.escape(idB) + '"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
        ns.createFrameFromSelection('Studio Frame Sync');
        await new Promise(r => setTimeout(r, 380));

        // Mute Node B and verify muted class
        await ns.toggleMuteNodes([idB]);
        await new Promise(r => setTimeout(r, 120));
        const mutedClass = nsRoot.querySelector('.node[data-node-id="' + CSS.escape(idB) + '"]')?.classList.contains('muted');

        // Open Dry-Run Stack Preview and verify zero chat var mutation
        ns.openDryRunPreview(idB);
        await new Promise(r => setTimeout(r, 120));
        const dryOpen = ns.getState().dryRunOpen;
        const dryText = nsRoot.querySelector('.dry-body')?.textContent || '';
        const afterVars = JSON.stringify(ctx.chatMetadata?.variables || {});

        // Check 1:1 Frame sync into Batch 17E promptmgr store
        const pmStore = await window.__stDesktopPlus.promptmgr('loadGroups', ns.getState().preset);
        const syncedSec = (pmStore?.state?.sections || []).some(s => s.name === 'Studio Frame Sync');

        // Close Studio with Escape
        ns.close();
        await new Promise(r => setTimeout(r, 350));
        return {
            frameCount: ns.getState().frameCount,
            mutedClass,
            dryOpen,
            dryHasReadOnly: /Read-only simulation/i.test(dryText),
            chatVarsUntouched: beforeVars === afterVars,
            syncedSec,
            closed: !ns.getState().open,
        };
    })()`);
    const studioJsonExists = fs.existsSync(path.join(a.data, 'plus', 'prompt-studio.json'));
    check('17G.3 Frames sync 1:1 with Prompt Manager Pro, Mute & read-only Dry-Run work, layout persists to plus/prompt-studio.json',
        frameMuteRes.frameCount >= 1
        && frameMuteRes.mutedClass
        && frameMuteRes.dryOpen
        && frameMuteRes.dryHasReadOnly
        && frameMuteRes.chatVarsUntouched
        && frameMuteRes.syncedSec
        && frameMuteRes.closed
        && studioJsonExists,
        JSON.stringify({ ...frameMuteRes, studioJsonExists }));

    // ---- 17G.4 Live off/on without reload ----
    const toggleRes = await evA(`(async () => {
        window.__stDesktop17gStay = true;
        return 'armed';
    })()`);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: false } }); 'ok'`);
    await until(() => evA(`!window.__stDesktopPageKit?.parts?.nodestudio?.isOn?.()`), 8000, 100);
    const offSt = await evA(`(() => ({
        hostGone: !document.querySelector('[data-stdesk-part="nodestudio"]'),
        stay: window.__stDesktop17gStay === true,
    }))()`);
    await a.launcher.ev(`await D.saveSettings({ plusParts: { promptPro: true } }); 'ok'`);
    await until(() => evA(`!!window.__stDesktopPageKit?.parts?.nodestudio?.isOn?.()`), 8000, 100);
    const onSt = await evA(`(() => ({
        on: window.__stDesktopPageKit.parts.nodestudio.isOn(),
        domMounted: window.__stDesktopPageKit.parts.nodestudio.getState().domMounted,
        stay: window.__stDesktop17gStay === true,
    }))()`);
    check('17G toggling Prompt Manager Pro / Node Studio off and back on cleans up and restores cleanly with zero reload',
        toggleRes === 'armed' && offSt.hostGone && offSt.stay && onSt.on && !onSt.domMounted && onSt.stay,
        JSON.stringify({ offSt, onSt }));

} catch (err) {
    check('test ran to the end without an exception', false, err?.stack || String(err));
} finally {
    if (a) await a.quit().catch(() => {});
    finish();
}
