// What must not go wrong in the search and in replacing (review of Batch 24): Enter pressed twice,
// the message box taking the focus, the chat changing under a replacement, Undo that stays,
// lines that stay where they are, two lorebooks, hidden messages, every combination of switches.
//   node tests/app/searchsafe.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Makes characters and deletes them again.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, addPeople, removePeople, addLorebook, LORE } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const DATA = path.join(CLONE, 'data', 'default-user');
for (const d of ['characters', 'chats']) for (const f of fs.readdirSync(path.join(DATA, d))) if (/^SF (Ada|Bo|Stormy|Cleo)/.test(f)) fs.rmSync(path.join(DATA, d, f), { recursive: true });
let a, P, made = [];
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(50); } return false; };
const K = 'window.__stDesktopPageKit.parts', C = 'SillyTavern.getContext()';
const LIB = `const wait = ms => new Promise(r => setTimeout(r, ms)), K = ${K}, F = document.querySelector('[data-stdesk-part="plus"]')?.shadowRoot, B = document.querySelector('[data-stdesk-part="chatfind"]')?.shadowRoot, c = ${C}, S = await import('/script.js'),
    input = () => F.querySelector('.find-input'), say = q => { input().value = q; input().dispatchEvent(new Event('input')); }, rows = () => [...F.querySelectorAll('.row')], till = async (ok, ms = 8000) => { for (let t = 0; t < ms && !ok(); t += 25) await wait(25); return !!ok(); },
    enter = (e, x = {}) => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...x })), deep = () => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e; },
    btn = t => [...B.querySelectorAll('button')].find(b => b.textContent === t), all = () => [...B.querySelectorAll('.rbtn')].find(b => /^All/.test(b.textContent)), undoShown = () => btn('Undo').getBoundingClientRect().width > 0, notice = () => [...B.querySelectorAll('.notice-text')].at(-1).textContent;`;
const run = code => P.ev(`await (async () => { ${LIB} ${code} })()`);
const openChar = async name => { await P.ev(`await ${C}.selectCharacterById(${C}.characters.findIndex(c => c.name === '${name}')); 'ok'`); await until(`${C}.characters[${C}.characterId]?.name === '${name}' && document.querySelectorAll('#chat > .mes').length > 0`); await sleep(700); };
const shortcut = async (k, shift = false) => { await a.main.ev(`(() => { const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123')); wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: '${k}', code: 'Key${k.toUpperCase()}', control: true, shift: ${shift}, alt: false, isAutoRepeat: false }); return 'ok'; })()`); await sleep(300); };
const parts = async p => { await a.launcher.ev(`await D.saveSettings({ plusParts: ${JSON.stringify(p)} }); 'ok'`); await sleep(1500); };
try {
    a = await launch({ name: 'searchsafe', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${K}?.plus?.isOn?.() && !!${K}?.chatfind?.isOn?.()`, 90000);
    await P.send('Emulation.setFocusEmulationEnabled', { enabled: true }); // (as for somebody who types, also with other windows in front)
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 860, deviceScaleFactor: 1, mobile: false });
    await P.ev(`await fetch('/api/worldinfo/edit', { method: 'POST', headers: ${C}.getRequestHeaders(), body: JSON.stringify({ name: 'SF other lore', data: { entries: { 1: { uid: 1, key: ['harbour'], keysecondary: [], comment: 'The harbour', content: 'Made up.', constant: false, disable: false, order: 100, position: 0 } } } }) }); await (await import('/scripts/world-info.js')).updateWorldInfoList(); 'ok'`);
    // (after the other book: it also sees to the list of lorebooks, which the add-on preset-cards empties)
    await addLorebook(P);
    const filler = 'Made up words about water and rope. '.repeat(120);
    const lines = Array.from({ length: 420 }, (_, i) => (i === 2 ? 'The velvet lamp.' : i === 200 ? 'A velvet glove.' : i === 418 ? 'a cat and a dog, one cat' : `Line ${i}. ${filler}`));
    made = await addPeople(P, CLONE, [
        { name: 'SF Ada', avatar: '#5a7ea8', chats: [{ file: 'Storm', ago: 5, say: lines }, { file: 'Storm at sea', ago: 50, say: ['Nothing.'] }] },
        { name: 'SF Stormy', avatar: '#6aa85a' },
        { name: 'SF Bo', avatar: '#a8785a', chats: [{ file: 'Harbour talk', ago: 9, say: ['Good evening.', 'The quillfish is ready.', 'Is it?'] }] },
        { name: 'SF Cleo', avatar: '#8a5aa8', chats: [{ file: 'Long walk', ago: 12, say: Array.from({ length: 150 }, (_, i) => (i === 5 ? 'The plumbago and the ironwort.' : i === 140 ? 'More plumbago here.' : `Step ${i}.`)) }] },
    ]);
    // A hidden message with a word of its own
    const hiddenFile = path.join(DATA, 'chats', made[2].replace(/\.png$/, ''), 'Harbour talk.jsonl'), L = fs.readFileSync(hiddenFile, 'utf8').trim().split('\n').map(x => JSON.parse(x));
    L.splice(2, 0, { name: 'Note', is_user: false, is_system: true, send_date: L[1].send_date, mes: 'A marrowfat secret.', extra: {} });
    fs.writeFileSync(hiddenFile, L.map(x => JSON.stringify(x)).join('\n'));
    await openChar('SF Ada');

    // 1. Enter twice, or held
    const text = `${C}.chat[418].mes`;
    const twice = await run(`K.chatfind.open({ query: 'cat', replace: true }); await wait(300); const [, rep] = B.querySelectorAll('.inp'); rep.value = 'elephant'; enter(rep); await wait(15); enter(rep); await wait(30); enter(rep, { repeat: true }); await till(() => /^Replaced/.test(notice())); await wait(1200); return ${text};`);
    check('Enter twice and held: one hit is replaced, nothing is damaged', twice === 'a cat and a dog, one elephant', twice);
    const back = await run(`btn('Undo').click(); await till(() => ${text} === 'a cat and a dog, one cat'); await till(() => /^Undone/.test(notice())); return ${text};`);
    const allTwice = await run(`const [, rep] = B.querySelectorAll('.inp'); rep.value = 'cats'; all().click(); all().click(); await wait(10); all().click(); await till(() => /^Replaced/.test(notice())); await wait(1500); return ${text};`);
    check('All, clicked three times: once', back === 'a cat and a dog, one cat' && allTwice === 'a cats and a dog, one cats', JSON.stringify({ back, allTwice }));

    // 4. Undo stays after the next search
    const stays = await run(`K.plus.openFind({ chat: true }); await wait(200); say('cats'); await wait(150); enter(input()); await wait(400); const u = undoShown(); if (u) btn('Undo').click(); await till(() => ${text} === 'a cat and a dog, one cat', 3000); return { u, text: ${text} };`);
    check('after looking for something else the replacement can still be undone', stays.u && stays.text === 'a cat and a dog, one cat', JSON.stringify(stays));
    if (stays.text !== 'a cat and a dog, one cat') await run(`S.chat[418].mes = 'a cat and a dog, one cat'; if (S.chat[418].swipes) S.chat[418].swipes[0] = S.chat[418].mes; await S.saveChatConditional(); return 1;`);

    // 3. Another chat under a replacement (what the open chat is called changes while the copy is made)
    const under = await run(`await wait(800); K.chatfind.open({ query: 'cat', replace: true }); await wait(300); const [, rep] = B.querySelectorAll('.inp'); rep.value = 'horse'; const ch = S.characters[S.this_chid], was = ch.chat, wf = window.fetch; let n = 0;
        window.fetch = async (u, o) => { const r = await wf(u, o); if (u === '/api/chats/save' && !n++) { const m = new MessageChannel(); let k = 0; const turn = () => { if (!S.isChatSaving && ++k > 3) { ch.chat = 'SF somewhere else'; return; } if (k < 4000) m.port2.postMessage(0); }; m.port1.onmessage = turn; turn(); } return r; };
        all().click(); await wait(2500); window.fetch = wf; const went = ch.chat !== was; ch.chat = was; const t = ${text}; return { went, saves: n, t, say: notice() };`);
    check('the chat changed while the copy was made: nothing is replaced', under.went && under.saves >= 1 && under.t === 'a cat and a dog, one cat', JSON.stringify(under));
    await run(`if (${text} !== 'a cat and a dog, one cat') { S.chat[418].mes = 'a cat and a dog, one cat'; } K.chatfind.close(); return 1;`);

    // 10. Stepping on while older messages load; closing the bar stops it
    const far = await run(`K.chatfind.open({ query: 'velvet', jump: true }); await wait(60); const f = B.querySelector('.inp'); enter(f); await till(() => document.querySelector('#chat > .mes[mesid="2"]'), 25000); await wait(500); const r = [...(CSS.highlights.get('stdesk-chat-find-active') || [])][0]; const at = r?.startContainer.parentElement.closest('.mes')?.getAttribute('mesid'); K.chatfind.close(); return { at, strip: B.querySelector('.notice').hidden };`);
    check('on to an older hit while messages load: that one is shown', far.at === '2', JSON.stringify(far));
    await openChar('SF Bo'); await openChar('SF Ada');
    const stopped = await run(`K.chatfind.open({ query: 'velvet', jump: true }); await wait(120); K.chatfind.close(); await wait(100); const n = document.querySelectorAll('#chat > .mes').length; await wait(900); return { n, later: document.querySelectorAll('#chat > .mes').length };`);
    check('closing the bar stops the loading', stopped.later - stopped.n <= 25, JSON.stringify(stopped));

    // 6. What comes late moves nothing
    const late = await run(`const wf = window.fetch; window.fetch = async (u, o) => { if (['/api/characters/chats', '/api/chats/recent'].includes(u)) await wait(900); return wf(u, o); }; K.plus.forgetChats(); K.plus.openFind(); await wait(50); say('storm'); await wait(100);
        const ids = () => rows().map(r => r.dataset.id), one = ids().slice(0, 8), on = () => F.querySelector('.row.active')?.dataset.id, x = on(); await till(() => ids().some(i => i.startsWith('chat:SF Ada')), 5000); const two = ids(), y = on(); K.plus.closeFind(); window.fetch = wf; return { one, two: two.slice(0, 12), x, y };`);
    check('chats that come late stand after what is there; Enter still means the same line', late.one.length > 0 && late.two.slice(0, late.one.length).join() === late.one.join() && late.x === late.y && late.two.some(i => i.startsWith('chat:SF Ada')), JSON.stringify(late));

    // A long chat that isn't open yet: the newest hit first; one far up is loaded, shown, and stays there
    for (const [word, status, mes] of [['plumbago', '2 of 2', '140'], ['ironwort', '1 of 1', '5']]) {
        await openChar('SF Bo');
        const walk = await run(`K.plus.openFind({ chat: true }); await wait(300); say('${word}'); await till(() => rows().some(r => r.dataset.id.startsWith('chat:SF Cleo'))); await wait(350);
            // (a slow computer: SillyTavern goes to the end of the chat in a later frame than the bar opens)
            const raf = window.requestAnimationFrame; window.requestAnimationFrame = cb => raf(() => setTimeout(() => cb(performance.now()), 500));
            rows().find(r => r.dataset.id.startsWith('chat:SF Cleo')).click(); await till(() => K.chatfind.getState().open, 15000); await wait(1500); window.requestAnimationFrame = raf; await wait(1500);
            const h = [...(CSS.highlights.get('stdesk-chat-find-active') || [])][0], m = h?.startContainer.parentElement.closest('.mes'), r = h?.getBoundingClientRect(), box = document.querySelector('#chat').getBoundingClientRect();
            return { status: document.querySelector('[data-stdesk-part="chatfind"]').shadowRoot.querySelector('.status').textContent, mes: m?.getAttribute('mesid'), inView: !!r && r.top >= box.top && r.bottom <= box.bottom, lowest: document.querySelector('#chat > .mes')?.getAttribute('mesid'), state: K.chatfind.getState() };`);
        check(`a long chat that wasn't open, "${word}": message ${mes}, shown, and it stays`, walk.status === status && walk.mes === mes && walk.inView, JSON.stringify(walk).slice(0, 700));
        await run("K.chatfind.close(); return 1;");
    }

    await openChar('SF Bo');
    const own = await run(`K.plus.openFind({ chat: true }); await wait(300); say('plumbago'); await till(() => rows().some(r => r.dataset.id.startsWith('chat:SF Cleo'))); await wait(350); rows().find(r => r.dataset.id.startsWith('chat:SF Cleo')).click(); await till(() => K.chatfind.getState().open, 15000); await wait(120); const box = document.querySelector('#chat'); box.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); box.scrollTo({ top: 0, behavior: 'instant' }); await wait(1800); const top = box.scrollTop; K.chatfind.close(); return { top, far: box.scrollHeight - box.clientHeight };`);
    check('whoever scrolls right after the jump stays where they went', own.top < 50 && own.far > 1000, JSON.stringify(own));

    // 2. The message box doesn't take the focus
    const goBo = await run(`K.plus.openFind({ chat: true }); await wait(300); say('quillfish'); await till(() => rows().some(r => r.dataset.id.startsWith('chat:SF Bo'))); await wait(350); rows().find(r => r.dataset.id.startsWith('chat:SF Bo')).click(); const got = []; await till(() => K.chatfind.getState().open, 15000); for (let i = 0; i < 24; i++) { await wait(50); got.push(deep()?.className || deep()?.id); } return { got: [...new Set(got)], at: ${C}.characters[${C}.characterId].name };`);
    check('after a hit in another chat the keys stay in the bar: Enter never goes to the AI', goBo.at === 'SF Bo' && goBo.got.length === 1 && goBo.got[0] === 'inp', JSON.stringify(goBo));
    const free = await run(`const t = document.querySelector('#send_textarea'), r = t.getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2];`);
    for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x: free[0], y: free[1], button: 'left', clickCount: 1 });
    check('a click into the message box still gets it', await until(`document.activeElement?.id === 'send_textarea'`, 1500));
    await run(`K.chatfind.close(); return 1;`);
    const early = await run(`c.selectCharacterById(c.characters.findIndex(x => x.name === 'SF Ada')); await till(() => S.chat.length === 420, 15000); K.plus.openFind({ chat: true }); const got = []; for (let i = 0; i < 24; i++) { await wait(50); got.push(deep()?.className || deep()?.id); } const o = K.plus.isFindOpen(); K.plus.closeFind(); return { o, got: [...new Set(got)] };`);
    check('opened while a chat is loading: the box keeps the keys', early.o && early.got.join() === 'find-input', JSON.stringify(early));

    // 11. A hit in a hidden message
    const hid = await run(`K.plus.openFind({ chat: true }); await wait(300); say('marrowfat'); await till(() => rows().some(r => r.dataset.id.startsWith('chat:SF Bo'))); await wait(350); rows().find(r => r.dataset.id.startsWith('chat:SF Bo'))?.click(); await till(() => K.chatfind.getState().open, 15000); await wait(500); const o = { n: K.chatfind.getState().totalMatches, lit: B.querySelector('[aria-label^="How to search"]').classList.contains('on') }; K.chatfind.close(); return o;`);
    check('a word in a hidden message of another chat is shown too, and ⋯ says so', hid.n === 1 && hid.lit, JSON.stringify(hid));

    // 5. An entry with the same number in two books
    const chosen = await run(`const s = document.querySelector('#world_info'); for (const o of s.options) o.selected = ['${LORE}', 'SF other lore'].includes(o.textContent.trim()); jQuery(s).trigger('change'); await wait(400); return [...s.selectedOptions].map(o => o.textContent);`);
    const books = [];
    for (const [q, title] of [['cellar', 'The cellar'], ['harbour', 'The harbour'], ['cellar', 'The cellar']]) books.push(await run(`document.querySelectorAll('.stdesk-plus-flash').forEach(e => e.classList.remove('stdesk-plus-flash')); K.plus.openFind(); await wait(250); say('${q}'); const it = () => rows().find(r => r.dataset.kind === 'lorebook' && r.querySelector('.row-title').textContent === '${title}'); await till(it, 8000); await wait(350); /* (a click right after a line came counts for the one before it) */ if (!it()) return 'no line: ' + rows().map(r => r.dataset.kind).join(); it().click(); await till(() => document.querySelector('#world_popup_entries_list .stdesk-plus-flash'), 5000); await wait(700); const f = document.querySelector('#world_popup_entries_list .stdesk-plus-flash'); return f ? (f.querySelector('textarea[name="comment"]')?.value ?? '?') : 'none';`));
    await run(`const s = document.querySelector('#world_info'); for (const o of s.options) o.selected = false; jQuery(s).trigger('change'); document.querySelector('#WI-SP-button .drawer-toggle')?.click(); await wait(1200); return 1;`);
    check('entries with the same number in two books: always the right one', books.join() === 'The cellar,The harbour,The cellar', JSON.stringify({ books, chosen }));

    // 14. A dialog of SillyTavern is open
    await run(`const d = Object.assign(document.createElement('dialog'), { id: 'sf-dialog' }); d.append(document.createElement('input')); document.body.append(d); d.showModal(); return 1;`);
    await shortcut('f'); await shortcut('h'); await shortcut('k', true);
    const dlg = await run(`const o = { find: K.plus.isFindOpen(), bar: K.chatfind.getState().open, focus: deep()?.parentElement?.id }; document.querySelector('#sf-dialog').remove(); K.plus.closeFind(); K.chatfind.close(); return o;`);
    check('with a dialog open nothing opens behind it', !dlg.find && !dlg.bar && dlg.focus === 'sf-dialog', JSON.stringify(dlg));

    // 7 and 13. The switches
    const W = await a.page('stbar.html', 20), button = () => W.ev(`!document.querySelector('#btnSearch').hidden`);
    await parts({ strip: true, quickBar: false });
    check('no header: the window has the button', await button());
    await parts({ strip: false, quickBar: false, picker: false, intuitive: false, wheel: false, chatSearch: true, promptPro: false, basic: false });
    await until(`!!${K}.plus?.isOn?.()`, 4000);
    await shortcut('f'); const o1 = await P.ev(`!!${K}.plus?.isFindOpen?.()`); await P.ev(`${K}.plus?.closeFind?.(); ${K}.chatfind.close(); 'ok'`);
    await shortcut('k', true); const o2 = await P.ev(`!!${K}.plus?.isFindOpen?.()`); await P.ev(`${K}.plus?.closeFind?.(); 'ok'`);
    check('only the words in the chat switched on: both shortcuts open the box', o1 && o2 && await button(), JSON.stringify({ o1, o2 }));
} catch (e) { check('the test ran to its end', false, e.stack?.slice(0, 500) || String(e)); }
finally {
    try { await P.ev(`(async () => { const s = document.querySelector('#world_info'); for (const o of s.options) o.selected = false; jQuery(s).trigger('change'); await fetch('/api/worldinfo/delete', { method: 'POST', headers: ${C}.getRequestHeaders(), body: JSON.stringify({ name: 'SF other lore' }) }); })()`); await sleep(1500); if (made.length) await removePeople(P, made); } catch { /* gone with the window */ }
    if (a) await a.quit();
    finish();
}
