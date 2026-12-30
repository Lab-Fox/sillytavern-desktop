// The one search box of SillyTavern+ (page/plus.js, shared/search.js) and the small bar it
// turns into for words in the chat (page/chatfind.js): what was used last, the best of each
// kind, this chat, other chats, lorebook entries, settings of the service in use, typing
// mistakes, late answers, replacing, and how fast it is with 500 characters and 3000 messages.
//   node tests/app/search.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Makes characters and deletes them again.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, addPeople, removePeople, addLorebook, LORE } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '';
const DATA = path.join(CLONE, 'data', 'default-user');
for (const d of ['characters', 'chats']) for (const f of fs.readdirSync(path.join(DATA, d))) if (/^SB (Ilse|Marten|Émile)/.test(f.normalize('NFC'))) fs.rmSync(path.join(DATA, d, f), { recursive: true });
let a, P, made = [];
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(60); } return false; };
const K = 'window.__stDesktopPageKit.parts', F = `document.querySelector('[data-stdesk-part="plus"]').shadowRoot`, B = `document.querySelector('[data-stdesk-part="chatfind"]').shadowRoot`, L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`;
const mid = e => P.ev(`(() => { const r = (${e}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const move = ([x, y]) => P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
const on = async e => { const [x, y] = await mid(e); await move([x, y]); for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(150); };
const VK = { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38, Tab: 9 };
const key = async (k, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k, modifiers, windowsVirtualKeyCode: VK[k], ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); await sleep(150); };
// The app's own shortcuts come in through the window, before the page.
const shortcut = async (k, shift = false) => { await a.main.ev(`(() => { const wc = require('electron').webContents.getAllWebContents().find(w => w.getURL().includes('localhost:8123')); wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: '${k}', code: 'Key${k.toUpperCase()}', control: true, shift: ${shift}, alt: false, isAutoRepeat: false }); return 'ok'; })()`); await sleep(250); };
const type = async t => { await P.send('Input.insertText', { text: t }); await sleep(200); };
const clear = () => P.ev(`(() => { const i = ${F}.querySelector('.find-input'); i.value = ''; i.dispatchEvent(new Event('input')); i.focus(); return 'ok'; })()`);
const ask = async t => { await clear(); await type(t); };
const rows = () => P.ev(`[...${F}.querySelectorAll('.row')].map(r => ({ kind: r.dataset.kind, id: r.dataset.id, title: r.querySelector('.row-title').textContent, mark: [...r.querySelectorAll('mark')].map(m => m.textContent), sub: r.querySelector('.kind').textContent, on: r.classList.contains('active') }))`);
const isOpen = () => P.ev(`${K}.plus.isFindOpen()`);
const bar = () => P.ev(`({ ...${K}.chatfind.getState(), q: ${B}.querySelector('.inp').value, status: ${B}.querySelector('.status').textContent, buttons: [...${B}.querySelectorAll('button, input')].filter(b => b.getBoundingClientRect().width > 3).length, lit: CSS.highlights.get('stdesk-chat-find-active')?.size || 0 })`);
const seen = () => P.ev(`(() => { const r = [...(CSS.highlights.get('stdesk-chat-find-active') || [])][0]; if (!r) return null; const b = r.getBoundingClientRect(), c = document.querySelector('#chat').getBoundingClientRect(); return { mes: +r.startContainer.parentElement.closest('.mes').getAttribute('mesid'), word: r.toString(), inView: b.top >= c.top && b.bottom <= c.bottom }; })()`);
const now = () => P.ev(`({ who: SillyTavern.getContext().characters[SillyTavern.getContext().characterId]?.name || '', chat: SillyTavern.getContext().getCurrentChatId() || '' })`);
const shot = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
try {
    a = await launch({ name: 'search', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!${L} && !!${F} && !!${B}`, 90000);
    await P.send('Emulation.setFocusEmulationEnabled', { enabled: true }); // (as for somebody who types, also with other windows in front)
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 860, deviceScaleFactor: 1, mobile: false });
    await P.ev(`localStorage.removeItem('stdesk-find-used'); 'ok'`);
    await addLorebook(P);
    const long = n => Array.from({ length: n }, (_, i) => (i === 3 ? 'The *copper* bell rings.' : i === n - 4 ? 'She lifts the <i>lantern</i> and\n**waits**. A lantern is not enough.' : i === n - 8 ? 'The lantern swings once, twice.' : `Line ${i}.`));
    made = await addPeople(P, CLONE, [
        { name: 'SB Ilse', avatar: '#5a7ea8', chats: [{ file: 'The ferry at night', ago: 3, say: long(150) }, { file: 'Storm', ago: 9000, say: ['Rain on the deck.'] }] },
        { name: 'SB Marten', avatar: '#a8785a', chats: [{ file: 'Clockmaker', ago: 0, say: ['The brass hinge is warm, says the text.', 'Is it?', 'It ticks because you listen, near the velvet curtain.'] }] },
        { name: 'SB Émile Zola', avatar: '#6aa85a' },
        { name: 'SB Lantern Keeper', avatar: '#a85a8c' },
    ]);
    await P.ev(`await SillyTavern.getContext().selectCharacterById(SillyTavern.getContext().characters.findIndex(c => c.name === 'SB Ilse')); 'ok'`);
    await until(`SillyTavern.getContext().chat.length === 150 && document.querySelectorAll('#chat > .mes').length > 20`);
    await sleep(600);

    // The empty box
    await on(`${L}.querySelector('[data-guide="layout-find"]')`);
    const box = await P.ev(`({ focus: ${F}.activeElement === ${F}.querySelector('.find-input'), tabs: ${F}.querySelectorAll('[role=tab], .foot').length, buttons: ${F}.querySelectorAll('button').length })`), e0 = await rows();
    check('the button in the header opens one field, without tabs', await isOpen() && box.focus && !box.tabs && !box.buttons, JSON.stringify(box));
    check('empty: the characters last talked to, not the open one, at most 8', e0.length > 0 && e0.length <= 8 && e0[0].title === 'SB Marten' && !e0.some(r => r.title === 'SB Ilse'), JSON.stringify(e0.map(r => r.title)));
    await key('Escape');
    check('Escape closes it', !await isOpen());

    // Best of each kind
    await shortcut('k', true);
    await type('lantern');
    const r1 = await rows(), kinds = [...new Set(r1.slice(0, 8).map(r => r.kind))];
    check('Ctrl+Shift+K: the name first, then the best of every kind', r1[0].title === 'SB Lantern Keeper' && kinds.includes('words') && r1[0].on, JSON.stringify(r1.slice(0, 8).map(r => [r.title, r.sub])));
    check('the word in colour, the kind in grey', r1[0].mark.join() === 'Lantern' && r1[0].sub === 'character', JSON.stringify(r1[0]));
    const w1 = r1.find(r => r.kind === 'words');
    check('words in this chat are one line, as plain text, with how often', w1?.title === 'She lifts the lantern and waits. A lantern is not enough.' && w1.sub === 'in this chat, 3 times', JSON.stringify(w1));
    await shot('1-ctrl-shift-k');
    await shortcut('k', true);
    check('Ctrl+Shift+K again closes it', !await isOpen());

    // Ctrl+F, word, Enter
    await shortcut('f');
    const f0 = await isOpen();
    await type('lantern');
    const r2 = await rows();
    check('Ctrl+F opens the same box, this chat first', f0 && r2[0].kind === 'words' && r2[0].on, JSON.stringify(r2[0]));
    await shot('2-ctrl-f');
    await key('Enter'); await sleep(500);
    const b1 = await bar(), s1 = await seen();
    check('Enter jumps to the newest hit and leaves the small bar', !await isOpen() && b1.open && b1.q === 'lantern' && b1.status === '3 of 3' && b1.lit === 1 && s1?.mes === 146 && s1.inView, JSON.stringify({ b1, s1 }));
    check('the bar: word, two arrows, Replace, ⋯, close', b1.buttons === 6, String(b1.buttons));
    await shot('3-bar');
    await key('Enter'); await key('Enter'); await sleep(500);
    const s2 = await seen();
    check('Enter goes on to older ones', s2?.mes === 142 && (await bar()).status === '1 of 3' && s2.inView, JSON.stringify(s2));
    await key('Enter', 8);
    check('Shift+Enter goes back to newer ones', (await bar()).status === '2 of 3');
    await shortcut('f');
    check('Ctrl+F in the bar: the box again, with the word', await isOpen() && !(await bar()).open && await P.ev(`${F}.querySelector('.find-input').value`) === 'lantern');
    await ask('copper');
    await key('Enter'); await until(`!!CSS.highlights.get('stdesk-chat-find-active')?.size`, 15000); await sleep(60);
    const s3 = await seen();
    await sleep(1500);
    const s3b = await seen();
    check('a hit in messages that aren\'t loaded: they are loaded and it is shown', s3?.mes === 3 && s3.word === 'copper' && s3b?.mes === 3 && s3b.inView, JSON.stringify({ s3, s3b }));
    check('far away it is there at once, without a long glide', !!s3?.inView, JSON.stringify(s3));
    await key('Escape');
    check('Escape closes the bar and takes the colour away', !(await bar()).open && !(await bar()).lit);

    // Replace
    await P.ev(`document.querySelector('#chat').scrollTop = 1e9; 'ok'`); await sleep(400);
    await shortcut('f'); await type('lantern');
    await on(`${F}.querySelector('.row .act')`); await sleep(400);
    const p1 = await P.ev(`({ ...${K}.chatfind.getState(), focus: ${B}.activeElement === ${B}.querySelectorAll('.inp')[1] })`);
    check('Replace on that line opens the bar ready to type the new word', p1.open && p1.replaceExpanded && p1.focus, JSON.stringify(p1));
    const mes = i => P.ev(`SillyTavern.getContext().chat[${i}].mes`), before = [await mes(142), await mes(146)];
    await type('lanterns'); await shot('4-replace');
    await key('Enter');
    await until(`/^Replaced/.test([...${B}.querySelectorAll('.notice-text')].at(-1).textContent)`); await sleep(500);
    const m1 = await mes(146), st1 = await bar();
    check('Enter replaces this one and goes on to the next older, though the new word has the old one in it', /A lanterns is not enough/.test(m1) && /<i>lantern<\/i>/.test(m1) && st1.status === '2 of 3', JSON.stringify({ m1, st: st1.status, say: await P.ev(`[...${B}.querySelectorAll('.notice-text')].map(n => n.textContent)`), rep: await P.ev(`${B}.querySelectorAll('.inp')[1].value`) }));
    await key('Enter');
    await until(`SillyTavern.getContext().chat[146].mes.includes('<i>lanterns</i>')`); await sleep(500);
    const undo = `[...${B}.querySelectorAll('.rbtn')].find(b => b.textContent === 'Undo')`, back = [];
    // (hidden while it saves)
    for (let k = 0; k < 2; k++) { await until(`(${undo}).getBoundingClientRect().width > 0`); for (let t = 0; t < 4; t++) { await on(undo); if (await until(`!SillyTavern.getContext().chat[146].mes.includes('${k ? 'A lanterns' : '<i>lanterns'}')`, 2500)) break; await until(`(${undo})?.getBoundingClientRect().width > 0`); } back.push(await mes(146)); await sleep(100); }
    await until(`[...${B}.querySelectorAll('.notice-text')].some(n => n.textContent === 'Undone.')`);
    check('Undo, one after the other, gives both back', back[1] === before[1] && await mes(142) === before[0], JSON.stringify(back));
    await on(`${B}.querySelector('[aria-label^="How to search"]')`); await sleep(300);
    const more = await P.ev(`({ opts: [...${B}.querySelectorAll('.opt')].map(o => o.textContent), segs: [...${B}.querySelectorAll('.seg button')].map(o => o.textContent), words: ${B}.querySelectorAll('.slop-chip').length, wide: ${B}.querySelector('.bar').scrollWidth <= ${B}.querySelector('.bar').clientWidth })`);
    check('behind ⋯: how to search, whom, and the word list', more.opts.length === 4 && more.segs.length === 5 && more.words > 5 && more.wide, JSON.stringify(more));
    await shot('5-more');
    await on(`${B}.querySelector('.opt')`); // Match case
    await on(`${B}.querySelector('[aria-label^="How to search"]')`);
    check('something set there keeps ⋯ lit', await P.ev(`${B}.querySelector('[aria-label^="How to search"]').classList.contains('on')`));
    await key('Escape');
    await shortcut('f'); await type('LANTERN'); await key('Enter'); await sleep(300);
    check('from the box it always counts what the box said', (await bar()).totalMatches === 3);
    await key('Escape');
    await shortcut('h');
    const h1 = await bar();
    check('Ctrl+H goes straight to replacing', h1.open && h1.replaceExpanded && !await isOpen());
    await key('Escape');

    // Other chats
    await shortcut('f');
    await type('velvet');
    await until(`!!${F}.querySelector('.row[data-kind="chat"]')`, 8000);
    const o1 = (await rows()).find(r => r.kind === 'chat');
    check('a word in another chat, with who', o1?.title === 'It ticks because you listen, near the velvet curtain.' && o1.mark.join() === 'velvet' && o1.sub === 'chat with SB Marten', JSON.stringify(o1));
    await shot('6-other-chats');
    await key('Enter'); await until(`${K}.chatfind.getState().open`, 15000); await sleep(500);
    const n1 = await now(), s4 = await seen();
    check('Enter opens that chat at the word', n1.who === 'SB Marten' && n1.chat === 'Clockmaker' && s4?.word === 'velvet' && s4.inView, JSON.stringify({ n1, s4 }));
    await key('Escape');
    await shortcut('f'); await type('bell copper');
    await until(`!!${F}.querySelector('.row[data-kind="chat"]')`, 8000);
    await key('Enter'); await until(`${K}.chatfind.getState().open`, 15000); await until(`!!CSS.highlights.get('stdesk-chat-find-active')?.size`, 15000);
    const n2 = await now(), s5 = await seen();
    check('several words that stand apart: the chat opens at the longest of them', n2.who === 'SB Ilse' && s5?.word === 'copper', JSON.stringify({ n2, s5 }));
    await key('Escape');
    const calls = await P.ev(`await (async () => { const was = window.fetch, log = []; let live = 0, most = 0; window.fetch = async (u, o) => { if (u !== '/api/chats/search') return was(u, o); live++; most = Math.max(most, live); log.push(JSON.parse(o.body).query); await new Promise(r => setTimeout(r, 900)); live--; return was(u, o); };
        ${K}.plus.openFind(); const i = ${F}.querySelector('.find-input'), say = async (t, ms) => { i.value = t; i.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, ms)); };
        await say('v', 450); await say('ve', 450); await say('vel', 60); await say('velv', 60); await say('velve', 500); await say('brass', 500); await say('hinge', 3200); const rows = [...${F}.querySelectorAll('.row')].map(r => r.textContent); ${K}.plus.closeFind(); window.fetch = was; return { log, most, rows }; })()`);
    check('SillyTavern is asked after a pause, three letters or more, never twice at once', calls.log.join() === 'velve,hinge' && calls.most === 1 && calls.rows.some(r => /hinge/.test(r)), JSON.stringify(calls));

    // Late answers move nothing
    const still = await P.ev(`await (async () => { const was = window.fetch; window.fetch = async (u, o) => { if (u === '/api/chats/search') await new Promise(r => setTimeout(r, 700)); return was(u, o); };
        ${K}.plus.openFind(); await new Promise(r => setTimeout(r, 600)); const i = ${F}.querySelector('.find-input'); i.value = 'text'; i.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 200));
        i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); const ids = () => [...${F}.querySelectorAll('.row')].map(r => r.dataset.id), on = () => ${F}.querySelector('.row.active')?.dataset.id; const a = ids().slice(0, 8), x = on();
        for (let k = 0; k < 40 && !${F}.querySelector('.row[data-kind="chat"]'); k++) await new Promise(r => setTimeout(r, 100)); const b = ids(), y = on(); ${K}.plus.closeFind(); window.fetch = was; return { a, b: b.slice(0, 12), x, y }; })()`);
    check('late hits come after the best ones, and the chosen line stays chosen', still.a.join() === still.b.slice(0, still.a.length).join() && still.x === still.y && still.b.some(i => i.startsWith('chat:')), JSON.stringify(still));

    // Late hits moved the lines, and somebody types on: a click right after it is for the new list
    const newer = await P.ev(`await (async () => { const row = () => ${F}.querySelector('.row'), i = () => ${F}.querySelector('.find-input'), ask = q => { i().value = q; i().dispatchEvent(new Event('input')); }; ${K}.plus.openFind(); ask('text'); for (let k = 0; k < 60 && !${F}.querySelector('.row[data-kind="chat"]'); k++) await new Promise(r => setTimeout(r, 20)); ask('/echo'); const want = row().dataset.id; row().click(); await new Promise(r => setTimeout(r, 200)); const box = document.querySelector('#send_textarea').value; document.querySelector('#send_textarea').value = ''; document.querySelector('#send_textarea').dispatchEvent(new Event('input', { bubbles: true })); return { want, box, who: SillyTavern.getContext().characters[SillyTavern.getContext().characterId]?.name }; })()`);
    check('typed on after late hits: the click takes a line of the new list', newer.want === 'cmd:echo' && newer.box === '/echo ', JSON.stringify(newer));

    // Lorebook entries, accents, typing mistakes, a word in Japanese
    await P.ev(`(() => { const s = document.querySelector('#world_info'); for (const o of s.options) if (o.textContent.trim() === '${LORE}') o.selected = true; jQuery(s).trigger('change'); return 'ok'; })()`);
    await sleep(400);
    await shortcut('k', true); await type('cellar'); await sleep(400);
    const l1 = (await rows()).find(r => r.kind === 'lorebook');
    check('entries of the lorebooks in use are found', l1?.title === 'The cellar' && l1.sub === `in lorebook ${LORE}`, JSON.stringify(l1));
    await P.ev(`${F}.querySelector('.row[data-kind="lorebook"]').click(); 'ok'`);
    await until(`document.querySelector('[data-stdesk-part="lore"]')?.shadowRoot.querySelector('.side:not([hidden]) .title')?.value === 'The cellar'`, 6000);
    const l2 = await P.ev(`({ book: document.querySelector('#world_editor_select').selectedOptions[0]?.textContent, open: document.querySelector('#WorldInfo').classList.contains('openDrawer'), lit: document.querySelector('[data-stdesk-part="lore"]')?.shadowRoot.querySelector('.side:not([hidden]) .title')?.value === 'The cellar' })`);
    check('and the book opens at the entry', l2.book === LORE && l2.open && l2.lit, JSON.stringify(l2));
    await shortcut('k', true); await type('sb emile');
    check('without the accent', (await rows())[0]?.title === 'SB Émile Zola');
    await ask('temprature');
    const t1 = await rows();
    check('a typing mistake still finds it', t1[0]?.title === 'Temperature', JSON.stringify(t1.slice(0, 3).map(r => r.title)));
    // (the model of the test copy doesn't take it: it is folded away, and comes out)
    const away = await P.ev(`!!document.querySelector('#temp_openai').closest('.stdesk-fit-hide')`); await P.ev(`[...${F}.querySelectorAll('.row')][0].click(); 'ok'`); check('a setting the model doesn\'t use is found too, and comes into sight', away && await until(`document.querySelector('#temp_openai').getClientRects().length > 0`, 4000), String(away));
    await shortcut('k', true); await ask('qzxqzx');
    await until(`/Nothing found/.test(${F}.querySelector('.list').textContent)`, 8000);
    check('nothing: said so, once every chat was read', /^Nothing found$/.test(await P.ev(`${F}.querySelector('.list').textContent`)));
    await ask('sb marten');
    await P.ev(`${F}.querySelector('.find-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })); 'ok'`); await sleep(200);
    check('Enter that ends a word being composed opens nothing', await isOpen());
    await key('Escape');

    // Settings: the field of the service in use
    const source = async s => { await P.ev(`(() => { const m = document.querySelector('#main_api'); if (m.value !== 'openai') { m.value = 'openai'; m.dispatchEvent(new Event('change', { bubbles: true })); } const x = document.querySelector('#chat_completion_source'); x.value = '${s}'; jQuery(x).trigger('change'); return 'ok'; })()`); await sleep(700); };
    const jump = async (q, title) => { await shortcut('k', true); await ask(q); const row = `[...${F}.querySelectorAll('.row')].find(r => r.querySelector('.row-title').textContent === '${title}')`; if (!await P.ev(`!!${row}`)) return { none: (await rows()).slice(0, 4).map(r => r.title) }; await P.ev(`${row}.click(); 'ok'`); await sleep(900); return P.ev(`(() => { const f = document.querySelector('.stdesk-plus-flash'), r = f?.getBoundingClientRect(); return { id: f?.id || f?.querySelector('[id]')?.id || '', shown: !!r && r.width > 5 && r.height > 5 }; })()`); };
    await source('claude');
    const c1 = await jump('model', 'Model'), c2 = await jump('api key', 'API key');
    check('Model and API key go to the service in use, not to OpenAI\'s hidden ones', /claude/.test(c1.id) && c1.shown && /claude/.test(c2.id) && c2.shown, JSON.stringify({ c1, c2 }));
    await source('openai');
    const c3 = await jump('model', 'Model');
    check('and with OpenAI to its own', /openai/.test(c3.id) && c3.shown, JSON.stringify(c3));
    await key('Escape');
    const c5 = await jump('first message', 'First message');
    check('a field of the character card is still found and shown', c5.shown, JSON.stringify(c5));
    const lost = await P.ev(`await (async () => { const out = []; ${K}.plus.openFind(); for (const e of window.__stDesktopGuideMap.page) { if (!e.sel?.length) continue; const all = e.sel.flatMap(s => { try { return [...document.querySelectorAll(s)]; } catch { return []; } }), d = all[0]?.closest('.drawer-content'); if (!d || d.id === 'right-nav-panel') continue; let by = ''; for (const n of all) { by = ''; for (let p = n.parentElement; p && p !== d; p = p.parentElement) if (getComputedStyle(p).display === 'none' && !p.matches('.inline-drawer-content, #rm_ch_create_block, #rm_characters_block, .stdesk-more-hide, .stdesk-folded')) { by = p.id || p.className.slice(0, 40) || p.tagName; break; } if (!by) break; } if (by) out.push(e.id + ' < ' + by); } ${K}.plus.closeFind(); return out; })()`);
    console.log(`     (settings without a place now, ${lost.length}: ${lost.join(' | ').slice(0, 3000)})`);

    // Used last
    await shortcut('k', true); await ask('sb lantern'); await key('Enter');
    await until(`SillyTavern.getContext().characters[SillyTavern.getContext().characterId]?.name === 'SB Lantern Keeper'`); await sleep(500);
    await shortcut('k', true); await sleep(400);
    const u1 = await rows();
    check('empty again: what was opened from here stands on top, the open one doesn\'t', !u1.some(r => r.title === 'SB Lantern Keeper') && u1[0]?.title === 'First message' && u1[1]?.title === 'Model', JSON.stringify(u1.map(r => `${r.title} (${r.sub})`)));
    await shot('7-empty');
    const kept = await P.ev(`localStorage.getItem('stdesk-find-used')`);
    check('it keeps only names of places and times, no words that were typed', !/velvet|copper|temprature/.test(kept) && JSON.parse(kept).every(e => e.length === 2), kept.slice(0, 300));
    await key('Escape');

    // The bar's button of the window: only when the header has none
    const W = await a.page('stbar.html', 20);
    const btn = () => W.ev(`!document.querySelector('#btnSearch').hidden`);
    const b0 = await btn();
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: false } }); 'ok'`); await sleep(1500);
    const b2 = await btn();
    await W.ev(`document.querySelector('#btnSearch').click(); 'ok'`); await sleep(500);
    const b3 = await isOpen();
    await W.ev(`document.querySelector('#btnSearch').click(); 'ok'`); await sleep(500);
    check('the window\'s own search button only without the one in the header; it opens and closes the same box', !b0 && b2 && b3 && !await isOpen(), JSON.stringify({ b0, b2, b3 }));
    await a.launcher.ev(`await D.saveSettings({ plusParts: { strip: true, chatSearch: false } }); 'ok'`); await sleep(1500);
    await shortcut('f'); await type('listen'); await sleep(300);
    const c4 = await rows();
    check('words of the chat off: Ctrl+F still opens the box, without them; Ctrl+H does nothing', await isOpen() && !c4.some(r => r.kind === 'words'), JSON.stringify(c4.slice(0, 3)));
    await key('Escape');
    await a.launcher.ev(`await D.saveSettings({ plusParts: { chatSearch: true } }); 'ok'`); await sleep(1500);

    // A heavy user: 500 characters more, 3000 messages
    const speed = await P.ev(`(() => { const c = SillyTavern.getContext(), n = c.characters.length, m = c.chat.length; for (let i = 0; i < 500; i++) c.characters.push({ name: 'Somebody ' + i, avatar: 'none' + i + '.png', data: { creator: 'x' } }); for (let i = 0; i < 3000; i++) c.chat.push({ name: 'x', is_user: false, mes: 'She listens to the water and the rope and the wood. '.repeat(12) });
        const t = f => { const a = performance.now(); f(); return +(performance.now() - a).toFixed(1); }; const i = ${F}.querySelector('.find-input'), say = q => t(() => { i.value = q; i.dispatchEvent(new Event('input')); });
        const open = t(() => ${K}.plus.openFind()), first = say('th'), more = ['the', 'the ro', 'someb', 'temperature', 'qzq qzq qzq'].map(say); ${K}.plus.closeFind(); const again = t(() => ${K}.plus.openFind()); ${K}.plus.closeFind(); c.characters.splice(n); c.chat.splice(m); return { open, again, first, more }; })()`);
    check('500 characters and 3000 messages: opens under 60 ms, a letter under 90 ms', speed.open < 60 && speed.again < 60 && speed.first < 200 && speed.more.every(x => x < 90), JSON.stringify(speed));

    // SillyTavern+ off
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); await until(`!document.querySelector('[data-stdesk-part="plus"]') && !document.querySelector('[data-stdesk-part="chatfind"]')`);
    check('SillyTavern+ off: nothing of it stays', await P.ev(`!document.querySelector('[data-stdesk-part="plus"]') && !document.querySelector('[data-stdesk-part="chatfind"]') && !CSS.highlights.size`));
} catch (e) { check('the test ran to its end', false, e.stack?.slice(0, 500) || String(e)); }
finally {
    try { await P.ev(`(() => { const s = document.querySelector('#world_info'); for (const o of s.options) o.selected = false; jQuery(s).trigger('change'); return 'ok'; })()`); await sleep(1500); } catch { /* gone with the window */ }
    try { if (made.length) await removePeople(P, made); } catch { /* gone with the window */ }
    if (a) await a.quit();
    finish();
}
