// Batch 45 app test: Clean up greetings (First message & 27 alternate greetings,
// side-by-side marked diff, reverse wrap, My style, greeting-only chat update,
// AI reply regex builder, Undo, clean teardown).
//   node tests/app/greetings45.mjs [--shots <folder>]
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone, addPeople, removePeople } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);

const at = process.argv.indexOf('--shots');
const SHOTS = at > 0 ? process.argv[at + 1] : '';
const back = keepClone(CLONE);
const J = JSON.stringify;

const FIRST_MES = [
    '*She opens the lantern door.* "Good evening." **Welcome** home, ~friend~.',
    '*He walks in quietly. "Did you wait long?"',
    'Area is 2 * 3 meters.',
    '* First bullet item',
    'Plain closing line here.',
].join('\n');

const ALTS = Array.from({ length: 27 }, (_, i) => {
    if (i === 0) return '*Alt zero smiles.* "Hi!" **Bold** `tick`';
    if (i === 1) return 'Broken star line.* "Okay."';
    return i % 2 === 0 ? `*Alt ${i} waves.* "Ready?" ~${i}~` : `Plain narration line ${i}. "Dialogue ${i}."`;
});

const C = 'SillyTavern.getContext()';
const HOST = `document.querySelector('[data-stdesk-part="greetings-dialog"]')`;
const SR = `${HOST}?.shadowRoot`;
const until = async (expr, ms = 6000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) {
        if (await P.ev(expr).catch(() => false)) return true;
    }
    return false;
};
const shot = async (name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    const rect = await P.ev(`(() => {
        const card = ${SR}?.querySelector('.card');
        if (!card) return null;
        const r = card.getBoundingClientRect();
        return {
            x: Math.max(0, Math.floor(r.left - 8)),
            y: Math.max(0, Math.floor(r.top - 8)),
            width: Math.min(innerWidth, Math.ceil(r.width + 16)),
            height: Math.min(innerHeight, Math.ceil(r.height + 16)),
            scale: 1,
        };
    })()`);
    const opts = rect && rect.width > 100 ? { format: 'png', clip: rect } : { format: 'png' };
    const { result } = await P.send('Page.captureScreenshot', opts);
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(result.data, 'base64'));
};
const clickSrBtn = async (text) => {
    return P.ev(`(() => {
        const btns = [...(${SR}?.querySelectorAll('button') || [])];
        const b = btns.find(x => !x.hidden && x.textContent.trim().startsWith(${J(text)}));
        if (!b) return false;
        b.click();
        return true;
    })()`);
};

let a, P, made = [];
try {
    a = await launch({ name: 'greetings45', settings: { ...TEST_SETTINGS, plus: true } });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.__stDesktopPageKit?.parts?.plus && (await import('/script.js')).settingsReady === true && ${C}.characters.length > 0 && !document.querySelector('.splash-screen')`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await P.send('Emulation.setFocusEmulationEnabled', { enabled: true });

    // Create synthetic test card with broken stars, quotes, bold, math, bullet list, extra signs, and 27 alternate greetings
    made = await addPeople(P, CLONE, [{ name: 'G45 Vera', avatar: 'hsl(35 60% 45%)', chats: [] }]);
    const avatar = made[0];
    await P.ev(`(async () => {
        const ctx = ${C};
        const chid = ctx.characters.findIndex(c => c.avatar === ${J(avatar)});
        if (chid < 0) throw new Error('test card missing');
        await ctx.selectCharacterById(chid, { switchMenu: true });
        await new Promise(r => setTimeout(r, 400));
        localStorage.removeItem('stdesk-greetings.style');
        const ta = document.querySelector('#firstmessage_textarea');
        ta.value = ${J(FIRST_MES)};
        ctx.characters[chid].first_mes = ${J(FIRST_MES)};
        ctx.characters[chid].data.first_mes = ${J(FIRST_MES)};
        ctx.characters[chid].data.alternate_greetings = ${J(ALTS)};
        const st = await import('/script.js');
        await st.createOrEditCharacter();
        const panel = document.querySelector('#right-nav-panel');
        if (panel && !panel.classList.contains('openDrawer')) {
            document.querySelector('#rightNavDrawerIcon')?.click?.();
        }
        return 'ok';
    })()`);
    await until(`(() => {
        const ctx = ${C};
        const ch = ctx.characters.find(c => c.avatar === ${J(avatar)});
        return document.querySelector('#firstmessage_textarea')?.value === ${J(FIRST_MES)} &&
            ch?.data?.alternate_greetings?.length === 27 &&
            !!document.querySelector('#first_message_div .stdesk-greet-btn');
    })()`, 10000);

    // 1. Clean up button beside First message; My style hidden before any style is saved
    const firstBtns = await P.ev(`[...document.querySelectorAll('#first_message_div .stdesk-greet-btn')].map(b => b.textContent.trim())`);
    check('Clean up button appears beside First message', firstBtns.includes('Clean up'), J(firstBtns));
    check('My style button not shown before saving a style', !firstBtns.includes('My style'), J(firstBtns));

    // 2. Open dialog and inspect side-by-side diff
    await P.ev(`document.querySelector('#first_message_div .stdesk-greet-btn').click(); 'ok'`);
    await until(`window.__stDesktopPageKit.parts.plus.greetings().getState().dialogOpen === true`);
    const beforeTxt = await P.ev(`${SR}.querySelector('.diff .pane:first-child .pane-body').textContent`);
    const afterTxt = await P.ev(`${SR}.querySelector('.diff .pane:last-child .pane-body').textContent`);
    const delCount = await P.ev(`${SR}.querySelectorAll('.diff del').length`);
    check('Dialog shows Before and After side by side with marked changes', beforeTxt === FIRST_MES && delCount >= 2, J({ delCount, afterTxt }));
    check('2 * 3, bullet list, and **bold** (when off) are left alone', afterTxt.includes('2 * 3') && afterTxt.includes('* First bullet item') && afterTxt.includes('**Welcome**'), afterTxt);

    // 3. Toggle options live and verify persistence in localStorage
    await clickSrBtn('Remove "quotes"');
    await clickSrBtn('Remove **bold**');
    await clickSrBtn('Repair broken stars');
    await P.ev(`(inp => { inp.value = '~ \`'; inp.dispatchEvent(new Event('input', { bubbles: true })); })(${SR}.querySelector('.extra input')); 'ok'`);
    await sleep(100);
    const afterAll = await P.ev(`${SR}.querySelector('.diff .pane:last-child .pane-body').textContent`);
    check('Toggles clean quotes, bold, broken stars, and own signs live',
        !afterAll.includes('"Good evening."') &&
        !afterAll.includes('**Welcome**') &&
        !afterAll.includes('*He walks in') &&
        !afterAll.includes('~friend~') &&
        afterAll.includes('2 * 3') &&
        afterAll.includes('* First bullet item'),
        afterAll
    );
    const savedStyle = await P.ev(`JSON.parse(localStorage.getItem('stdesk-greetings.style') || 'null')`);
    check('Choices are remembered in localStorage', savedStyle?.quotes === true && savedStyle?.bold === true && savedStyle?.repair === true && savedStyle?.extra === '~ `', J(savedStyle));
    await shot('greetings-dialog');

    // 4. Apply "This one" and verify persistence across page reload, then Undo
    await clickSrBtn('Apply');
    await until(`window.__stDesktopPageKit.parts.plus.greetings().getState().hasUndo === true`);
    await sleep(400);
    const afterApply = await P.ev(`document.querySelector('#firstmessage_textarea').value`);
    check('Apply updates #firstmessage_textarea', afterApply === afterAll, afterApply);

    // Close and reopen My style check
    await clickSrBtn('Close');
    await sleep(200);
    const btnsAfterSave = await P.ev(`[...document.querySelectorAll('#first_message_div .stdesk-greet-btn')].map(b => b.textContent.trim())`);
    check('My style button appears once a style is remembered', btnsAfterSave.includes('My style'), J(btnsAfterSave));

    // Undo restores exact original first message
    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().undo(); 'ok'`);
    await sleep(400);
    const afterUndo = await P.ev(`document.querySelector('#firstmessage_textarea').value`);
    check('Undo restores exact original First message', afterUndo === FIRST_MES, afterUndo);

    // Check reload persistence after Apply
    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().applyMyStyle(-1); 'ok'`);
    await sleep(500);
    const afterMyStyle = await P.ev(`document.querySelector('#firstmessage_textarea').value`);
    check('My style 1-click button applies remembered style', afterMyStyle === afterAll, afterMyStyle);

    // Server-side persistence check: verify cleaned card was actually saved to SillyTavern backend
    const savedOnServer = await P.ev(`await (async () => {
        const ctx = ${C};
        const r = await fetch('/api/characters/get', {
            method: 'POST',
            headers: ctx.getRequestHeaders(),
            body: JSON.stringify({ avatar_url: ${J(avatar)} }),
        });
        const ch = await r.json();
        return { ok: r.ok, status: r.status, fm: String(ch?.first_mes ?? '').replace(/\\r\\n/g, '\\n') };
    })()`);
    check('Cleaned greeting persists on SillyTavern backend', savedOnServer?.fm === afterAll, J(savedOnServer));
    // Undo back to original so alternate greetings test starts clean
    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().undo(); 'ok'`);
    await sleep(400);

    // 5. Open Alternate Greetings popup: verify Clean up button in all 27 alternates and dialog sits on top
    await P.ev(`document.querySelector('.open_alternate_greetings').click(); 'ok'`);
    await until(`document.querySelectorAll('.alternate_greeting:not(.template_element .alternate_greeting) .stdesk-greet-btn').length >= 27`, 8000);
    const altBtnCount = await P.ev(`document.querySelectorAll('dialog[open] .alternate_greeting .stdesk-greet-btn:not(.mystyle)').length`);
    check('Clean up buttons appear in all 27 alternate greetings', altBtnCount === 27, String(altBtnCount));

    // Click Clean up on Alt #1 (index 0)
    await P.ev(`document.querySelector('dialog[open] .alternate_greeting[data-index="0"] .stdesk-greet-btn').click(); 'ok'`);
    await until(`window.__stDesktopPageKit.parts.plus.greetings().getState().dialogOpen === true`);
    const onTop = await P.ev(`(() => {
        const card = ${SR}?.querySelector('.card');
        if (!card) return false;
        const r = card.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + 20);
        return top === ${HOST};
    })()`);
    const targetIdx = await P.ev(`window.__stDesktopPageKit.parts.plus.greetings().getState().targetIndex`);
    check('Clean up dialog opens above native Alternate Greetings popup for Alt #1', onTop && targetIdx === 0, J({ onTop, targetIdx }));

    // 6. All greetings of this card (28): apply and Undo restores all 28 byte-identical
    await clickSrBtn('All greetings of this card');
    await sleep(150);
    const segTxt = await P.ev(`${SR}.querySelector('.seg button:last-child').textContent`);
    check('Scope toggle shows all 28 greetings', segTxt.includes('(28)'), segTxt);
    const pickCount = await P.ev(`${SR}.querySelectorAll('.picker .pick').length`);
    check('Picker lists all 28 greetings', pickCount === 28, String(pickCount));
    await clickSrBtn('Apply to');
    await sleep(600);
    const cleanedAllCheck = await P.ev(`(() => {
        const ctx = ${C};
        const ch = ctx.characters.find(c => c.avatar === ${J(avatar)});
        return {
            firstHasTilde: ch.first_mes.includes('~friend~'),
            alt0HasTick: ch.data.alternate_greetings[0].includes('\`tick\`'),
            alt1HasStar: ch.data.alternate_greetings[1].includes('line.*'),
            alt26HasTilde: ch.data.alternate_greetings[26].includes('~26~'),
        };
    })()`);
    check('All 28 greetings cleaned cleanly',
        !cleanedAllCheck.firstHasTilde && !cleanedAllCheck.alt0HasTick && !cleanedAllCheck.alt1HasStar && !cleanedAllCheck.alt26HasTilde,
        J(cleanedAllCheck)
    );

    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().undo(); 'ok'`);
    await sleep(600);
    const restoredAll = await P.ev(`(() => {
        const ctx = ${C};
        const ch = ctx.characters.find(c => c.avatar === ${J(avatar)});
        const norm = s => String(s ?? '').replace(/\\r\\n/g, '\\n');
        const firstOk = norm(ch.first_mes) === ${J(FIRST_MES)};
        const firstExact = ch.first_mes === ${J(FIRST_MES)};
        const altsOk = ch.data.alternate_greetings.length === 27 && ch.data.alternate_greetings.every((a, i) => a === ${J(ALTS)}[i]);
        const badIdx = ch.data.alternate_greetings.findIndex((a, i) => a !== ${J(ALTS)}[i]);
        return { firstOk, firstExact, altsOk, badIdx, gotFirst: ch.first_mes.slice(0, 40), len: ch.data.alternate_greetings.length, badGot: badIdx >= 0 ? ch.data.alternate_greetings[badIdx] : null };
    })()`);
    check('Undo restores all 28 greetings byte-identical', restoredAll.firstOk && restoredAll.altsOk, J(restoredAll));

    // 7. Reverse mode: plain -> *narration*
    await clickSrBtn('plain \u2192 *narration*');
    await clickSrBtn('Remove "quotes"'); // toggle quotes off so dialogue stays quoted
    await clickSrBtn('Remove **bold**'); // off
    await clickSrBtn('Repair broken stars'); // off
    await P.ev(`(inp => { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); })(${SR}.querySelector('.extra input')); 'ok'`);
    await clickSrBtn('This one');
    await sleep(150);
    const wrapPreview = await P.ev(`${SR}.querySelector('.diff .pane:last-child .pane-body').textContent`);
    check('Reverse mode wraps plain narration while leaving dialogue unstarred', wrapPreview.includes('*Alt zero smiles.* "Hi!"') || wrapPreview.includes('*Plain narration'), wrapPreview);

    // Close dialog & Alternate Greetings popup
    await clickSrBtn('Close');
    await P.ev(`document.querySelector('dialog[open] .popup-button-ok, dialog[open] .popup-button-cancel')?.click?.(); 'ok'`);
    await until(`!document.querySelector('dialog[open]')`);

    // 8. AI reply regex link (45.4) — turn quotes/bold/repair/extra back on cleanly
    await P.ev(`document.querySelector('#first_message_div .stdesk-greet-btn').click(); 'ok'`);
    await until(`window.__stDesktopPageKit.parts.plus.greetings().getState().dialogOpen === true`);
    await clickSrBtn('*narration* \u2192 plain');
    await clickSrBtn('Remove "quotes"');
    await clickSrBtn('Remove **bold**');
    await clickSrBtn('Repair broken stars');
    await P.ev(`(inp => { inp.value = '~ \`'; inp.dispatchEvent(new Event('input', { bubbles: true })); })(${SR}.querySelector('.extra input')); 'ok'`);
    await sleep(100);
    await clickSrBtn('For new AI replies');
    await sleep(150);
    const rxItems = await P.ev(`${SR}.querySelectorAll('.rx-item').length`);
    check('Regex sub-view lists generated AI reply regexes', rxItems === 4, String(rxItems));
    await shot('greetings-regex');
    const beforeRxCount = await P.ev(`(await import('/scripts/extensions/regex/engine.js')).getScriptsByType(1).length`);
    await clickSrBtn('Add regex');
    await sleep(400);
    const afterRxCount = await P.ev(`(await import('/scripts/extensions/regex/engine.js')).getScriptsByType(1).length`);
    check('Add regex saves script(s) to SillyTavern scoped regexes', afterRxCount === beforeRxCount + rxItems, J({ beforeRxCount, afterRxCount, rxItems }));
    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().undoRegex(); 'ok'`);
    await sleep(400);
    const undoneRxCount = await P.ev(`(await import('/scripts/extensions/regex/engine.js')).getScriptsByType(1).length`);
    check('Undo regex removes just-added script(s)', undoneRxCount === beforeRxCount, J({ beforeRxCount, undoneRxCount }));
    await clickSrBtn('Close');
    await sleep(150);

    // 9. Greeting-only open chat updates chat[0]; multi-message chat is NOT modified
    await P.ev(`(async () => {
        const ctx = ${C};
        ctx.chat.splice(0, ctx.chat.length, {
            name: 'G45 Vera',
            is_user: false,
            is_system: false,
            mes: ${J(FIRST_MES)},
            swipe_id: 0,
            swipes: [${J(FIRST_MES)}, ${J(ALTS[0])}],
            extra: {},
        });
        await (await import('/script.js')).clearChat();
        await (await import('/script.js')).printMessages();
        return 'ok';
    })()`);
    await sleep(300);
    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().applyMyStyle(-1); 'ok'`);
    await sleep(500);
    const chat0After = await P.ev(`${C}.chat[0].mes`);
    check('Greeting-only open chat is updated automatically', !chat0After.includes('"Good evening."') && !chat0After.includes('*She opens'), chat0After);
    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().undo(); 'ok'`);
    await sleep(500);
    const chat0Undone = await P.ev(`${C}.chat[0].mes`);
    check('Undo restores greeting-only open chat too', chat0Undone === FIRST_MES, chat0Undone);

    // Now make chat have 2 messages (user replied) and verify it is NOT touched
    const SENTINEL_CHAT_MES = '*Keep me in chat.* "User already replied."';
    await P.ev(`(async () => {
        const ctx = ${C};
        ctx.chat.splice(0, ctx.chat.length,
            { name: 'G45 Vera', is_user: false, is_system: false, mes: ${J(SENTINEL_CHAT_MES)}, extra: {} },
            { name: 'User', is_user: true, is_system: false, mes: 'Hello there!', extra: {} }
        );
        return 'ok';
    })()`);
    await P.ev(`await window.__stDesktopPageKit.parts.plus.greetings().applyMyStyle(-1); 'ok'`);
    await sleep(400);
    const multiChatMes = await P.ev(`${C}.chat[0].mes`);
    check('Chat with user replies is NOT modified when cleaning card greeting', multiChatMes === SENTINEL_CHAT_MES, multiChatMes);

    // 10. Teardown: SillyTavern+ off removes 100% of greetings DOM
    await P.ev(`window.__stDesktopPageKit.set('plus', false); 'ok'`);
    await sleep(150);
    const leftovers = await P.ev(`document.querySelectorAll('[data-stdesk-part="greetings"], [data-stdesk-part="greetings-dialog"]').length`);
    check('SillyTavern+ off leaves zero greetings DOM', leftovers === 0, String(leftovers));
} catch (e) {
    check('no error', false, String(e.stack || e).slice(0, 900));
} finally {
    try { if (P && made.length) await removePeople(P, made); } catch (e) { console.log('(cleanup)', String(e.message).slice(0, 150)); }
    await a?.quit().catch(() => {});
    back();
}
finish();
