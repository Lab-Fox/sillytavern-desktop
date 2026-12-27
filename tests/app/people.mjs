// Characters and chats of SillyTavern+ (page/people.*): the start page, one list with
// last words, names for chats, rename, pin, new chat, search, filter, +, the card,
// 500 characters, and that turning SillyTavern+ off gives everything back.
//   node tests/app/people.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Makes characters and deletes them again.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, addPeople, removePeople } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
// What a run that was cut off left behind.
for (const d of ['characters', 'chats']) for (const f of fs.readdirSync(path.join(CLONE, 'data', 'default-user', d))) if (/^PT (Ilse|Marten|Émile Zola)/.test(f.normalize('NFC'))) fs.rmSync(path.join(CLONE, 'data', 'default-user', d, f), { recursive: true });
const DAY = 1440, N = 480;
let a, P, made = [];
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(100); } return false; };
const HOST = `document.querySelector('[data-stdesk-part="people"]')`, R = `${HOST}.shadowRoot`, L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, S = `document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot`, K = 'window.__stDesktopPageKit.people';
const mid = e => P.ev(`(() => { const r = (${e}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const click = async (at, n = 1) => { const [x, y] = at; await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); for (let c = 1; c <= n; c++) for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: c }); await sleep(200); };
const on = async (e, n) => click(await mid(e), n);
const key = async k => { for (const type of ['keyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k, ...(k === 'Enter' ? { text: type === 'keyDown' ? '\r' : undefined, windowsVirtualKeyCode: 13 } : {}) }); await sleep(120); };
const type = t => P.send('Input.insertText', { text: t });
const person = n => `[...${R}.querySelectorAll('.person')].find(e => e.querySelector('.name').textContent === '${n}')`;
const chat = n => `[...${R}.querySelectorAll('.chat')].find(e => e.textContent.trim() === '${n}')`;
const rows = () => P.ev(`[...${R}.querySelectorAll('.row')].sort((a, b) => a.dataset.at - b.dataset.at).map(e => ({ kind: e.className.split(' ')[1], now: e.classList.contains('now'), name: e.querySelector('.name')?.textContent, words: e.querySelector('.words')?.textContent || '', when: e.querySelector('.when')?.textContent || '' }))`);
const open = () => P.ev(`({ who: SillyTavern.getContext().characters[SillyTavern.getContext().characterId]?.name || '', chat: SillyTavern.getContext().getCurrentChatId() || '' })`);
const item = t => `[...${S}.querySelectorAll('.item')].find(e => e.textContent.trim() === '${t}')`;
const items = () => P.ev(`(p => p.hidden ? null : [...p.querySelectorAll('.item')].map(e => e.textContent.trim()))(${S}.querySelector('.pop'))`);
// (settingsReady: before the splash screen comes, the page has no token for requests yet)
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!${HOST}`, 60000);
const size = (width, height = 800) => P.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const openChars = async () => { if (!await P.ev(`document.querySelector('#right-nav-panel').classList.contains('openDrawer')`)) { await on(`${L}.querySelector('[data-guide="layout-open-characters"]')`); await sleep(500); } };
try {
    a = await launch({ name: 'people', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await ready();
    await size(1340);
    made = await addPeople(P, CLONE, [
        { name: 'PT Ilse', chats: [{ file: 'The last ferry', ago: 5, say: ['*She ties the rope.* **"You are late."**', 'Sorry.', '<b>Sit</b> down, {{user}}.'] }, { file: 'PT Ilse - 2026-12-20@20h14m05s', ago: DAY, say: ['One', 'Two', 'Three', 'Four'] }, { file: 'Storm', ago: 60 * DAY, say: ['Old'] }] },
        { name: 'PT Marten', chats: [{ file: 'PT Marten - 2026-12-19@09h00m00s', ago: 170, say: ['It ticks because you listen.'] }] },
        { name: 'PT Émile Zola' },
    ]);
    // (others may have chats a minute old, from other suites: only for this page, long ago)
    await P.ev(`SillyTavern.getContext().characters.forEach(c => { if (!/^PT /.test(c.name) && c.date_last_chat) c.date_last_chat = 1.2e12; }); ${K}.refresh(); 'ok'`);
    await until(`!!${person('PT Ilse')}?.querySelector('.words') && !!${person('PT Marten')}?.querySelector('.words')`);

    const spoiler = v => P.ev(`(() => { const x = document.querySelector('#spoiler_free_mode'); if (x.checked !== ${v}) { x.checked = ${v}; jQuery(x).trigger('input'); } return 'ok'; })()`);
    await spoiler(false);

    // The start page
    const st1 = await P.ev(`({ ...${K}.state(), old: getComputedStyle(document.querySelector('#chat .welcomePanel')).display, hint: [...document.querySelectorAll('#chat .mes')].filter(m => getComputedStyle(m).display !== 'none').length })`);
    check('the start page is the list, without SillyTavern\'s recent chats and hints', st1.where === 'start' && st1.old === 'none' && st1.hint === 0, JSON.stringify(st1));
    const r0 = await rows();
    check('by last use, with last words as plain text and a time', r0[0].name === 'PT Ilse' && /^Sit down, \S/.test(r0[0].words) && !/[<{*]/.test(r0[0].words) && /5 min/.test(r0[0].when) && (m => m > 0 && r0[m].words === 'It ticks because you listen.')(r0.findIndex(r => r.name === 'PT Marten')), JSON.stringify(r0.slice(0, 3)));
    const emile = r0.find(r => r.name === 'PT Émile Zola');
    check('somebody without a chat stands there without a time', !!emile && !emile.when && !emile.words, JSON.stringify(emile));

    // One click: SillyTavern's list is the default, switch to With chats in the panel title
    await openChars();
    const defView = await P.ev(`({ ...${K}.state(), pressedOwn: ${L}.querySelector('[data-guide="people-mode-own"]')?.getAttribute('aria-pressed'), backHidden: ${R}.querySelector('.back').hidden })`);
    check('Characters opens in SillyTavern\'s list by default', defView.mode === 'own' && defView.view === 'own' && defView.pressedOwn === 'true' && defView.backHidden === true, JSON.stringify(defView));
    await on(`${L}.querySelector('[data-guide="people-mode-list"]')`);
    await sleep(300);
    await until(`!!${person('PT Ilse')}?.querySelector('.words') && !!${person('PT Marten')}?.querySelector('.words')`);
    check('with the panel open, the list is there and not twice', (await P.ev(`${K}.state().where`)) === 'panel' && (await P.ev(`${K}.state().view`)) === 'list' && await P.ev(`document.querySelectorAll('[data-stdesk-part="people"]').length`) === 1);
    await on(person('PT Ilse'));
    await until(`${R}.querySelectorAll('.chat').length === 3`);
    const o1 = await open(), r1 = await rows();
    check('a click opens the last chat, its chats stand below', o1.who === 'PT Ilse' && o1.chat === 'The last ferry' && r1.slice(1, 5).map(r => r.kind).join() === 'chat,chat,chat,new' && r1[0].now && r1[1].now, JSON.stringify({ o1, r1: r1.slice(0, 6) }));
    check('a chat without a name of its own shows its day and length', r1[2].name === 'Yesterday, 4 messages' && r1[3].name === 'Storm', r1.slice(1, 4).map(r => r.name).join(' | '));
    await sleep(500);
    check('a click in the chat leaves the panel open, the page doesn\'t jump', await (async () => { const x = () => P.ev(`document.querySelector('#sheld').getBoundingClientRect().left`), before = await x(); await click([800, 300]); await sleep(400); return before === await x() && await P.ev(`document.querySelector('#right-nav-panel').classList.contains('openDrawer')`); })());

    await on(chat('Yesterday, 4 messages'));
    check('a click on a chat opens it', await until(`/20h14m05s/.test(SillyTavern.getContext().getCurrentChatId())`));
    await until(`${R}.querySelector('.chat.now')?.textContent.trim() === 'Yesterday, 4 messages'`);

    // Rename by double-click, on one that isn't open (the first click opens it)
    await on(chat('Storm'), 2);
    await until(`!!${R}.querySelector('.chat input')`, 2000); await sleep(900);
    const box = await P.ev(`${R}.querySelector('.chat input')?.value ?? null`);
    await P.ev(`${R}.querySelector('.chat input')?.select(); 'ok'`); await type('Storm: at sea?'); await key('Enter');
    const file = await until(`/Storm.*at sea/.test(SillyTavern.getContext().getCurrentChatId())`) && await P.ev(`SillyTavern.getContext().getCurrentChatId()`);
    await until(`!!${chat(file || 'x')}`);
    check('a double-click renames it, the file too', box === 'Storm' && !!file && !!await P.ev(`!!${chat(file || 'x')}`) && fs.existsSync(path.join(CLONE, 'data', 'default-user', 'chats', 'PT Ilse', `${file}.jsonl`)), JSON.stringify({ box, file }));
    await on(chat(file), 2); await type('nothing'); await key('Escape');
    check('Escape leaves the name as it was', await P.ev(`!${R}.querySelector('.chat input')`) && (await open()).chat === file);

    // Pin
    await P.ev(`${chat('Yesterday, 4 messages')}.querySelector('[data-guide="people-pin"]').click(); 'ok'`); await sleep(300);
    const pinned = await P.ev(`({ first: ${R}.querySelector('.row[data-at="1"]').textContent.trim(), st: Object.keys(JSON.parse(SillyTavern.getContext().accountStorage.getItem('pinnedChats') || '{}')).length })`);
    await P.ev(`${chat('Yesterday, 4 messages')}.querySelector('[data-guide="people-pin"]').click(); 'ok'`); await sleep(300);
    check('a pinned chat stands first, in SillyTavern\'s own memory', pinned.first === 'Yesterday, 4 messages' && pinned.st === 1 && await P.ev(`SillyTavern.getContext().accountStorage.getItem('pinnedChats')`) === '{}', JSON.stringify(pinned));

    // New chat, a second look at the same day
    await on(`${R}.querySelector('.new .open')`);
    const fresh = await until(`${R}.querySelectorAll('.chat').length === 4 && /2026|20\\d\\d-/.test(SillyTavern.getContext().getCurrentChatId())`);
    const r2 = await rows();
    check('"New chat" starts one, it stands first with today\'s name', fresh && /^Today, 1 message$/.test(r2[1].name) && r2[1].now, JSON.stringify(r2.slice(0, 3)));

    // Fold
    await on(`${person('PT Ilse')}.querySelector('.open')`);
    const f1 = await P.ev(`${R}.querySelectorAll('.chat').length`);
    await on(`${person('PT Ilse')}.querySelector('.open')`);
    check('a click on the open one folds its chats, and back', f1 === 0 && await P.ev(`${R}.querySelectorAll('.chat').length`) === 4, String(f1));

    // Search
    await on(`${R}.querySelector('input')`); await type('emile'); await sleep(250);
    const s1 = (await rows()).filter(r => r.kind === 'person').map(r => r.name);
    await key('Escape');
    const s2 = await P.ev(`({ q: ${K}.state().query, v: ${R}.querySelector('input').value, open: document.querySelector('#right-nav-panel').classList.contains('openDrawer') })`);
    check('search finds without accents; Escape empties it first', s1.join() === 'PT Émile Zola' && s2.q === '' && s2.v === '' && s2.open, JSON.stringify({ s1, s2 }));
    await type('pt marten'); await sleep(250); await key('Enter');
    check('Enter opens the first one found', await until(`SillyTavern.getContext().characters[SillyTavern.getContext().characterId]?.name === 'PT Marten'`));
    await P.ev(`${R}.querySelector('input').select(); 'ok'`); await key('Backspace'); await P.ev(`(i => { i.value = ''; i.dispatchEvent(new Event('input')); })(${R}.querySelector('input')); 'ok'`);

    // Keyboard (SillyTavern puts the cursor into its text box after opening)
    await sleep(900);
    await P.ev(`${R}.querySelector('input').focus(); 'ok'`); await key('ArrowDown'); await key('ArrowDown');
    const k1 = await P.ev(`({ at: ${R}.activeElement?.closest('.row')?.dataset.at, tabs: ${R}.querySelectorAll('.space button[tabindex="0"]').length })`);
    check('arrow keys walk through the list, Tab passes it in one step', k1.at === '1' && k1.tabs >= 1 && k1.tabs <= 3, JSON.stringify(k1));

    // + and filter
    await on(`${R}.querySelector('[data-guide="people-add"]')`);
    const plus = await items();
    await key('Escape');
    check('+ has new, import and group with names', !!plus && ['New character', 'From a file', 'From a link', 'New group', 'Temporary chat'].every(t => plus.includes(t)) && await items() === null, JSON.stringify(plus));
    await P.ev(`(() => { const c = SillyTavern.getContext(), t = { id: 'pt-tag', name: 'PT Sea', folder_type: 'NONE' }; c.tags.push(t); c.tagMap['${made[0]}'] = ['pt-tag']; return 'ok'; })()`);
    await on(`${R}.querySelector('[data-guide="people-filter"]')`); await on(item('PT Sea')); await sleep(250);
    const only = (await rows()).filter(r => r.kind === 'person').map(r => r.name), sign = await P.ev(`${R}.querySelector('.chosen').textContent.trim()`);
    await on(`${R}.querySelector('.chosen button')`);
    check('a tag filters, and says so until it is cleared', only.join() === 'PT Ilse' && sign === 'PT Sea' && (await rows()).filter(r => r.kind === 'person').length >= 3, JSON.stringify({ only, sign }));
    await P.ev(`(() => { const c = SillyTavern.getContext(); c.tags.splice(c.tags.findIndex(t => t.id === 'pt-tag'), 1); delete c.tagMap['${made[0]}']; return 'ok'; })()`);

    // The card
    await P.ev(`${person('PT Marten')}.scrollIntoView?.(); 'ok'`);
    await on(`${person('PT Marten')}.querySelector('[data-guide="people-edit"]')`); await sleep(700);
    const card = await P.ev(`(() => { const vis = e => !!e && e.getBoundingClientRect().height > 4 && getComputedStyle(e).visibility !== 'hidden', p = document.querySelector('#right-nav-panel').getBoundingClientRect(), top = s => document.querySelector(s).getBoundingClientRect().top; return { form: vis(document.querySelector('#description_textarea')), back: ${R}.querySelector('.back').textContent.trim(), list: ${R}.querySelector('.list').hidden, wide: Math.round(p.width), beside: document.querySelector('#sheld').getBoundingClientRect().left >= p.right - 2, order: top('#avatar_div') < top('#description_textarea') && top('#description_textarea') < top('#firstmessage_textarea') && top('#firstmessage_textarea') < top('#spoiler_free_desc'), twice: vis(document.querySelector('#rm_button_back')) }; })()`);
    check('the pencil opens SillyTavern\'s form beside the chat, wider, usual fields first', card.form && card.back === 'PT Marten' && card.list && card.wide >= 440 && card.beside && card.order && !card.twice, JSON.stringify(card));
    // SillyTavern's "Spoiler Free Mode": the note stands where the text would be, and a click shows it
    const hid = () => P.ev(`(() => { const r = s => document.querySelector(s).getBoundingClientRect(), n = r('#creators_note_desc_hidden'); return { note: n.height > 0, above: n.top < r('#spoiler_free_desc').top && n.top < 330, text: r('#description_textarea').height > 20 }; })()`);
    await spoiler(true); await sleep(200); const d1 = await hid();
    await on(`document.querySelector('#creators_note_desc_hidden')`); await sleep(200); const d2 = await hid();
    await spoiler(false); await sleep(200); const d3 = await hid();
    check('hidden card details: the note stands on top, a click shows them', d1.note && d1.above && !d1.text && !d2.note && d2.text && !d3.note && d3.text, JSON.stringify([d1, d2, d3]));
    await P.ev(`(t => { t.value = 'Changed by the test.'; t.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#description_textarea')); 'ok'`);
    const saved = await until(`(await (await fetch('/api/characters/get', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ avatar_url: '${made[1]}' }) })).json()).description === 'Changed by the test.'`, 10000);
    await on(`${R}.querySelector('.back')`); await sleep(400);
    const back = await P.ev(`({ ...${K}.state(), wide: Math.round(document.querySelector('#right-nav-panel').getBoundingClientRect().width) })`);
    check('what is changed there is saved; Back shows the list again', saved && back.view === 'list' && back.wide === 400, JSON.stringify({ saved, back }));

    // New character and out again
    await on(`${R}.querySelector('[data-guide="people-add"]')`); await on(item('New character')); await sleep(600);
    const cr = await P.ev(`({ view: ${K}.state().view, name: document.querySelector('#character_name_pole').getBoundingClientRect().height > 4, back: ${R}.querySelector('.back').textContent.trim() })`);
    await on(`${R}.querySelector('.back')`); await sleep(400);
    check('"New character" shows the empty form, Back leaves it', cr.view === 'card' && cr.name && cr.back === 'New character' && await P.ev(`${K}.state().view`) === 'list' && await P.ev(`document.querySelector('#right-nav-panel').dataset.menuType`) === 'characters', JSON.stringify(cr));

    // SillyTavern's own list via the title bar switch
    await on(`${L}.querySelector('[data-guide="people-mode-own"]')`); await sleep(600);
    const own = await P.ev(`({ view: ${K}.state().view, mode: ${K}.state().mode, sort: document.querySelector('#character_sort_order').getBoundingClientRect().height > 4, n: document.querySelectorAll('#rm_print_characters_block .character_select').length, backHidden: ${R}.querySelector('.back').hidden })`);
    await on(`${L}.querySelector('[data-guide="people-mode-list"]')`); await sleep(400);
    check('SillyTavern\'s own list switch works both ways', own.view === 'own' && own.mode === 'own' && own.sort && own.n >= 3 && own.backHidden && await P.ev(`${K}.state().view`) === 'list', JSON.stringify(own));

    // A group
    const gid = await P.ev(`await (async () => { const c = SillyTavern.getContext(), id = 'pt' + Date.now(), r = await fetch('/api/groups/create', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ name: 'PT Harbor', members: ['${made[0]}', '${made[1]}'], avatar_url: '', allow_self_responses: false, activation_strategy: 0, generation_mode: 0, disabled_members: [], chat_metadata: {}, fav: false, chat_id: id, chats: [id], auto_mode_delay: 5 }) }); const g = await r.json(); await c.getCharacters(); return g.id; })()`);
    await until(`!!${person('PT Harbor')}`);
    const gr = await P.ev(`(e => ({ faces: e.querySelectorAll('.face img').length, at: +e.dataset.at }))(${person('PT Harbor')})`);
    await on(`${person('PT Harbor')}.querySelector('.open')`);
    const gOpen = await until(`SillyTavern.getContext().groupId === '${gid}'`); await sleep(900);
    await on(`${R}.querySelector('.new .open')`);
    const gNew = await until(`${R}.querySelectorAll('.chat').length === 2`), gRows = (await rows()).filter(r => r.kind === 'chat').map(r => r.name);
    await on(`${person('PT Harbor')}.querySelector('[data-guide="people-edit"]')`); await sleep(700);
    const gCard = await P.ev(`({ back: ${R}.querySelector('.back').textContent.trim(), form: document.querySelector('#rm_group_chat_name').getBoundingClientRect().height > 4 })`);
    await on(`${R}.querySelector('.back')`); await sleep(300);
    check('a group is in the same list: two faces, opens, new chat, its settings', gr.faces === 2 && gOpen && gNew && gCard.form && gCard.back === 'PT Harbor', JSON.stringify({ gr, gOpen, gNew, gRows, gCard }));
    await on(`${person('PT Marten')}.querySelector('.open')`); await until(`SillyTavern.getContext().name2 === 'PT Marten' && !SillyTavern.getContext().groupId`); await sleep(700);
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/groups/delete', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ id: '${gid}' }) }); await c.getCharacters(); return 'ok'; })()`);

    // An extension's icon in SillyTavern's top bar
    await P.ev(`(() => { const bar = document.querySelector('#top-settings-holder'); bar.insertAdjacentHTML('beforeend', '<div id="pt-plain" class="drawer"><div class="drawer-toggle"><div class="drawer-icon fa-solid fa-layer-group closedIcon" title="PT plain"></div></div></div><div id="pt-panel" class="drawer"><div class="drawer-toggle"><div class="drawer-icon fa-solid fa-gem closedIcon" title="PT panel"></div></div><div id="pt-content" class="drawer-content closedDrawer">PT content</div></div>'); document.querySelector('#pt-plain').addEventListener('click', () => { window.ptPlain = (window.ptPlain || 0) + 1; }); document.querySelector('#pt-panel .drawer-toggle').addEventListener('click', async function (e) { (await import('/script.js')).doNavbarIconClick.call(this, e); }); return 'ok'; })()`);
    await sleep(300);
    const rail = n => `${L}.querySelector('.row-btn[aria-label="${n}"]')`;
    await on(rail('PT plain')); const ex1 = await P.ev('window.ptPlain');
    await on(rail('PT panel')); await sleep(700);
    const ex2 = await P.ev(`({ title: ${L}.querySelector('.ptitle.left .ptab')?.textContent, beside: Math.abs(document.querySelector('#pt-content').getBoundingClientRect().right - document.querySelector('#sheld').getBoundingClientRect().left) < 3, wide: document.querySelector('#pt-content').getBoundingClientRect().width > 200 })`);
    await P.ev(`document.querySelector('#pt-plain').remove(); 'ok'`); await sleep(200);
    check('an extension\'s icon in the top bar gets one in the strip, its panel stands beside the chat', ex1 === 1 && ex2.title === 'PT panel' && ex2.beside && ex2.wide && await P.ev(`!${rail('PT plain')} && !!${rail('PT panel')}`), JSON.stringify({ ex1, ex2 }));
    await openChars(); await sleep(300);
    await P.ev(`document.querySelector('#pt-panel').remove(); 'ok'`);

    // The header
    await on(`${L}.querySelector('.ptitle.left .close')`); await sleep(400);
    await on(`${L}.querySelector('.quick-char')`); await sleep(700);
    const h1 = await P.ev(`${K}.state().view`);
    await on(`${L}.querySelector('.ptitle.left .close')`); await sleep(400);
    await openChars();
    check('the name above the chat opens the card; the panel starts with the list again', h1 === 'card' && await P.ev(`${K}.state().view`) === 'list', h1);

    // What was said stays right after one goes to somebody else. (Whoever is opened may stand first:
    // SillyTavern saves a chat made outside of it when it is opened.)
    await on(`${person('PT Ilse')}.querySelector('.open')`); await until(`SillyTavern.getContext().name2 === 'PT Ilse' && ${R}.querySelectorAll('.chat').length > 2`); await sleep(900);
    const before = await P.ev(`${R}.querySelector('.chat.now').textContent.trim()`);
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); for (const t of ['One more.', 'The tide turned.']) { c.chat.push({ name: c.name1, is_user: true, is_system: false, send_date: new Date().toISOString(), mes: t, extra: {} }); await c.eventSource.emit(c.eventTypes.MESSAGE_SENT, c.chat.length - 1); } await c.saveChat(); return 'ok'; })()`);
    await sleep(400);
    await on(`${person('PT Marten')}.querySelector('.open')`); await until(`SillyTavern.getContext().name2 === 'PT Marten'`); await sleep(500);
    const said = await P.ev(`(e => ({ words: e.querySelector('.words')?.textContent, first: [...${R}.querySelectorAll('.person:not(.now)')].sort((a, b) => a.dataset.at - b.dataset.at)[0] === e }))(${person('PT Ilse')})`);
    await on(`${person('PT Ilse')}.querySelector('.open')`); await until(`SillyTavern.getContext().name2 === 'PT Ilse'`); await sleep(700);
    await on(chat('Yesterday, 4 messages')); await until(`/20h14m05s/.test(SillyTavern.getContext().getCurrentChatId())`); await sleep(700);
    const counts = (await rows()).filter(r => r.kind === 'chat').map(r => r.name);
    check('last words, order and message counts are right after going elsewhere', said.words === 'The tide turned.' && said.first && before === 'Today, 1 message' && counts.includes('Today, 3 messages'), JSON.stringify({ said, before, counts }));
    await on(`${person('PT Marten')}.querySelector('.open')`); await until(`SillyTavern.getContext().name2 === 'PT Marten'`); await sleep(500);

    // While an answer is written nothing is switched
    await P.ev(`document.body.dataset.generating = 'true'; 'ok'`);
    await on(`${person('PT Ilse')}.querySelector('.open')`); await sleep(400);
    const gen = await P.ev(`({ who: SillyTavern.getContext().name2, say: document.querySelector('#toast-container')?.textContent || '' })`);
    await P.ev(`delete document.body.dataset.generating; 'ok'`);
    check('while an answer is written, a click says why nothing happens', gen.who === 'PT Marten' && /being written/.test(gen.say), JSON.stringify(gen));

    // Where you stopped: the page starts again
    await on(`${person('PT Ilse')}.querySelector('.open')`); await until(`SillyTavern.getContext().name2 === 'PT Ilse'`);
    const was = await open();
    await P.ev(`setTimeout(() => location.reload(), 50); 'ok'`); await sleep(1500); await ready();
    const again = await until(`SillyTavern.getContext().getCurrentChatId() === ${JSON.stringify(was.chat)}`, 15000);
    check('SillyTavern opens where you stopped', again && (await open()).who === 'PT Ilse', JSON.stringify({ was, now: await open() }));
    await until(`!localStorage.getItem('stdesk-people.opening')`); await sleep(500);
    // (a chat that broke the page while it was opened: not again, at no later start)
    await P.ev(`localStorage.setItem('stdesk-people.opening', localStorage.getItem('stdesk-people.last')); setTimeout(() => location.reload(), 50); 'ok'`); await sleep(1500); await ready(); await until(`!!document.querySelector('#chat .welcomePanel')`); await sleep(1500);
    const once = await P.ev(`({ last: localStorage.getItem('stdesk-people.last') || '', opening: localStorage.getItem('stdesk-people.opening') || '' })`);
    check('what broke the page last time is not opened again', (await open()).who === '' && !once.last && !once.opening, JSON.stringify(once));
    await a.launcher.ev(`await D.saveSettings({ plusParts: { resume: false } }); 'ok'`); await sleep(500);
    await P.ev(`setTimeout(() => location.reload(), 50); 'ok'`); await sleep(1500); await ready(); await until(`!!document.querySelector('#chat .welcomePanel')`); await sleep(1500);
    check('switched off, it opens with the start page', (await open()).who === '' && await P.ev(`${K}.state().where`) === 'start', JSON.stringify(await open()));

    await P.ev(`localStorage.setItem('stdesk-people.last', 'char:${made[1]}'); 'ok'`);
    await a.launcher.ev(`await D.saveSettings({ plus: false, plusParts: { resume: true } }); 'ok'`); await until(`!${HOST}`); await sleep(300);
    await a.launcher.ev(`await D.saveSettings({ plus: true }); 'ok'`); await until(`!!${HOST}`); await sleep(2000);
    check('SillyTavern+ switched on later opens no chat by itself', (await open()).who === '', JSON.stringify(await open()));

    // Many characters
    await P.ev(`(() => { const c = SillyTavern.getContext().characters; for (let i = 0; i < ${N}; i++) c.push({ avatar: 'zz' + i + '.png', name: 'ZZ ' + i, date_last_chat: i % 3 ? 0 : 1.6e12 + i, date_added: i, tags: [], data: { creator: 'x' } }); return c.length; })()`);
    const speed = await P.ev(`await (async () => { const t0 = performance.now(); document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelector('[data-guide="layout-open-characters"]').click(); let ms = 0; for (let i = 0; i < 200; i++) { await new Promise(r => requestAnimationFrame(r)); const s = ${K}.state(); if (s.where === 'panel' && s.people > ${N} && s.drawn > 5) { ms = performance.now() - t0; break; } } const i = ${R}.querySelector('input'), t1 = performance.now(); i.value = 'zz 47'; i.dispatchEvent(new Event('input')); const find = performance.now() - t1; const found = ${K}.state().rows; i.value = ''; i.dispatchEvent(new Event('input')); const s = ${K}.state(), b = ${R}.querySelector('.scroll'); b.scrollTop = b.scrollHeight; await new Promise(r => setTimeout(r, 300)); return { ms: Math.round(ms), find: Math.round(find), found, drawn: s.drawn, last: [...${R}.querySelectorAll('.person')].some(e => +e.dataset.at === s.rows - 1), after: ${K}.state().drawn }; })()`);
    check('500 characters: open within 100 ms, only what is in view is in the page', speed.ms > 0 && speed.ms <= 100 && speed.find <= 30 && speed.found >= 10 && speed.drawn <= 40 && speed.after <= 40 && speed.last, JSON.stringify(speed));
    console.log('  ' + JSON.stringify(speed));

    // A narrow window
    await size(700); await sleep(400);
    const nar = await P.ev(`(r => r.left >= 0 && r.right <= innerWidth && r.height > 200)(${HOST}.getBoundingClientRect())`);
    check('it fits a narrow window', nar);
    await size(1340);

    // Off gives everything back
    await a.launcher.ev(`await D.saveSettings({ plus: false }); 'ok'`); await until(`!${HOST}`);
    const off = await P.ev(`({ view: document.querySelector('#right-nav-panel').hasAttribute('data-stdesk-view'), away: document.querySelectorAll('[data-stdesk-away], [data-stdesk-start]').length, stay: document.querySelector('#sheld').className, list: getComputedStyle(document.querySelector('#right-nav-panel .scrollableInner')).display, css: getComputedStyle(document.querySelector('#chat .welcomePanel')).display })`);
    check('SillyTavern+ off: the panel and the start page are SillyTavern\'s again', !off.view && !off.away && !/select2/.test(off.stay) && off.list !== 'none' && off.css !== 'none', JSON.stringify(off));
} catch (e) { check('the test runs to its end', false, String(e?.stack || e).slice(0, 600)); }
finally {
    try { if (made.length) await removePeople(P, made); } catch { /* the page is gone */ }
    await a?.quit();
}
finish();
