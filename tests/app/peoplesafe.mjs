// Characters and chats of SillyTavern+ (page/people.*), the things that must not go wrong: no chat
// is overwritten, renamed or created for somebody else, pins survive, and one always gets back.
//   node tests/app/peoplesafe.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Makes characters and deletes them again.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, addPeople, removePeople } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const USER = path.join(CLONE, 'data', 'default-user');
for (const d of ['characters', 'chats']) for (const f of fs.readdirSync(path.join(USER, d))) if (/^PS (Ilse|Marten|Old)/.test(f)) fs.rmSync(path.join(USER, d, f), { recursive: true });
let a, P, made = [], gid = '';
const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(100); } return false; };
const HOST = `document.querySelector('[data-stdesk-part="people"]')`, R = `${HOST}.shadowRoot`, L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, S = `document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot`, K = 'window.__stDesktopPageKit.people';
const press = async (at, n = 1) => { const [x, y] = at; await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); for (let c = 1; c <= n; c++) for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: c }); };
const on = async (e, n) => press(await P.ev(`(() => { const r = (${e}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`), n);
const key = async k => { for (const type of ['keyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k, ...(k === 'Enter' ? { text: type === 'keyDown' ? '\r' : undefined, windowsVirtualKeyCode: 13 } : {}) }); await sleep(120); };
const type = t => P.send('Input.insertText', { text: t });
const person = n => `[...${R}.querySelectorAll('.person')].find(e => e.querySelector('.name').textContent === '${n}')`;
const chat = n => `[...${R}.querySelectorAll('.chat')].find(e => e.textContent.trim() === '${n}')`;
const item = t => `[...${S}.querySelectorAll('.item')].find(e => e.textContent.trim() === '${t}')`;
const files = who => fs.readdirSync(path.join(USER, 'chats', who)).sort();
const text = (who, f) => fs.readFileSync(path.join(USER, 'chats', who, f), 'utf8');
const open = () => P.ev(`(c => ({ who: c.groupId ? 'group' : c.characters[c.characterId]?.name || '', chat: c.getCurrentChatId() || '', first: c.chat[0]?.mes || '', n: c.chat.length }))(SillyTavern.getContext())`);
const is = n => `(c => !c.groupId && c.characters[c.characterId]?.name === '${n}')(SillyTavern.getContext())`;
// (through the list's own way: the row may be far below)
const go = async n => { if (!await P.ev(is(n))) await P.ev(`${K}.openPerson('char:${made[['PS Ilse', 'PS Marten', 'PS Old'].indexOf(n)]}'); 'ok'`); else await P.ev(`${K}.show('list'); 'ok'`); const ok = await until(`${is(n)} && SillyTavern.getContext().chat.length > 0 && !!${R}.querySelector('.new')`); await sleep(500); return ok; };
const slow = (url, ms) => P.ev(`(window.__slow = ${url ? JSON.stringify([url, ms]) : 'null'}, 'ok')`);
const list = () => P.ev(`${K}.setMode('list'); ${K}.show('list'); 'ok'`).then(() => sleep(300));
const ready = () => until(`!!window.SillyTavern?.getContext && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!${HOST}`, 60000);
const setup = async () => {
    await ready();
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 640, deviceScaleFactor: 1, mobile: false });
    await P.ev(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const s = window.__slow; if (s && String(u).includes(s[0])) await new Promise(r => setTimeout(r, s[1])); return f(u, o); }; return 'ok'; })()`);
};
const step = async (name, run) => { try { const [ok, info] = await run(); check(name, !!ok, info === undefined ? '' : JSON.stringify(info)); } catch (e) { check(name, false, String(e?.message || e).slice(0, 300)); } finally { await slow(''); await P.ev(`(delete document.body.dataset.generating, 'ok')`); } };
try {
    a = await launch({ name: 'peoplesafe', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    P = await a.page('localhost:8123/', 240);
    await setup();
    made = await addPeople(P, CLONE, [
        { name: 'PS Ilse', chats: [{ file: 'Ferry', ago: 5, say: ['Ferry one', 'Ferry two', 'Ferry three'] }, { file: 'Storm', ago: 900, say: ['Storm one', 'Storm two'] }] },
        { name: 'PS Marten', chats: [{ file: 'Clock', ago: 170, say: ['It ticks.'] }] },
        { name: 'PS Old', chats: [{ file: 'Long ago', ago: 1440 * 5000, say: ['Dust.'] }] },
    ]);
    // (enough of them that the list has to be scrolled)
    const more = `(() => { const c = SillyTavern.getContext().characters; for (let i = 0; i < 40; i++) if (!c.some(x => x.avatar === 'yy' + i + '.png')) c.push({ avatar: 'yy' + i + '.png', name: 'YY ' + i, date_last_chat: 1.6e12 + i, date_added: i, tags: [], data: {} }); return 'ok'; })()`;
    await P.ev(more);
    await list();

    await step('"Temporary chat" with somebody open leaves their chat alone', async () => {
        await go('PS Ilse');
        const was = files('PS Ilse').map(f => text('PS Ilse', f)).join('|');
        await on(`${R}.querySelector('[data-guide="people-add"]')`); await on(item('Temporary chat'));
        await until(`/assistant|temporary/i.test(SillyTavern.getContext().chat[0]?.extra?.type || SillyTavern.getContext().chat[0]?.mes || '')`); await sleep(500);
        await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat.push({ name: 'User', is_user: true, is_system: false, send_date: new Date().toISOString(), mes: 'Only for now.', extra: {} }); await c.saveChat(); await new Promise(r => setTimeout(r, 600)); return 'ok'; })()`);
        const o = await open();
        return [o.who === '' && o.n > 0 && files('PS Ilse').map(f => text('PS Ilse', f)).join('|') === was, { ...o, same: files('PS Ilse').map(f => text('PS Ilse', f)).join('|') === was }];
    });
    await P.ev(`await (await import('/script.js')).closeCurrentChat(); 'ok'`); await P.ev(more); await list();

    await step('while an answer is written, a chat can\'t be renamed', async () => {
        await go('PS Ilse');
        await P.ev(`document.body.dataset.generating = 'true'; ${chat('Storm')}.querySelector('[data-guide="people-rename"]').click(); 'ok'`); await sleep(200);
        const box = await P.ev(`!!${R}.querySelector('.chat input')`);
        await P.ev(`delete document.body.dataset.generating; 'ok'`);
        if (!box) { await P.ev(`${chat('Storm')}.querySelector('[data-guide="people-rename"]').click(); 'ok'`); await sleep(150); }
        await P.ev(`${R}.querySelector('.chat input').select(); document.body.dataset.generating = 'true'; 'ok'`); await type('Other'); await key('Enter'); await sleep(900);
        const now = files('PS Ilse');
        await P.ev(`delete document.body.dataset.generating; 'ok'`);
        if (now.includes('Other.jsonl')) { await P.ev(`await (await import('/script.js')).renameGroupOrCharacterChat({ characterId: SillyTavern.getContext().characterId, oldFileName: 'Other', newFileName: 'Storm', loader: false }); 'ok'`); await sleep(800); }
        return [!box && now.join() === 'Ferry.jsonl,Storm.jsonl', { box, files: now }];
    });

    await step('a chat clicked while somebody else is being opened isn\'t made for them', async () => {
        await go('PS Ilse');
        await slow('/api/chats/get', 1200);
        await P.ev(`${person('PS Marten')}.querySelector('.open').click(); 'ok'`); await sleep(300);
        await P.ev(`${chat('Storm')}?.querySelector('.open').click(); 'ok'`);
        await sleep(1200); await until(`${is('PS Marten')} && SillyTavern.getContext().chat.length > 0`); await sleep(1500);
        const o = await open();
        return [o.who === 'PS Marten' && o.chat === 'Clock' && files('PS Marten').join() === 'Clock.jsonl', { ...o, files: files('PS Marten') }];
    });

    await step('two chats clicked quickly: the second one is open, with its own words', async () => {
        await go('PS Ilse');
        await P.ev(`${chat('Ferry')}.querySelector('.open').click(); 'ok'`); await until(`SillyTavern.getContext().getCurrentChatId() === 'Ferry'`); await sleep(600);
        await P.ev(`${R}.querySelector('.new .open').click(); 'ok'`); await until(`!/^(Ferry|Storm)$/.test(SillyTavern.getContext().getCurrentChatId())`); await sleep(800);
        await P.ev(`(() => { let n = 0; const f = window.fetch; window.fetch = async (u, o) => { if (String(u).includes('/api/chats/get')) await new Promise(r => setTimeout(r, n++ ? 100 : 900)); return f(u, o); }; window.__restore = () => { window.fetch = f; }; return 'ok'; })()`);
        await P.ev(`${chat('Ferry')}.querySelector('.open').click(); 'ok'`); await sleep(150); await P.ev(`${chat('Storm')}.querySelector('.open').click(); 'ok'`);
        await sleep(2800); await P.ev(`window.__restore(); 'ok'`);
        const o = await open();
        return [o.chat === 'Storm' && o.first === 'Storm one' && o.n === 2 && /Ferry three/.test(text('PS Ilse', 'Ferry.jsonl')) && !/Ferry/.test(text('PS Ilse', 'Storm.jsonl')), o];
    });

    await step('"New chat" and a chat clicked while their character is still opening are done afterwards', async () => {
        // (an extension that takes its time when a chat is opened)
        const slow = on => P.ev(`(c => { window.__late ??= () => new Promise(r => setTimeout(r, 2500)); c.eventSource[${on ? "'on'" : "'removeListener'"}](c.eventTypes.CHAT_CHANGED, window.__late); return 'ok'; })(SillyTavern.getContext())`);
        const early = async (name, what) => { await slow(true); await P.ev(`${person(name)}.querySelector('.open').click(); 'ok'`); await until(`SillyTavern.getContext().name2 === '${name}' && !!${what}`); await sleep(300); await P.ev(`${what}.querySelector('.open').click(); 'ok'`); await slow(false); };
        await go('PS Marten'); const was = files('PS Ilse').length;
        await early('PS Ilse', `${R}.querySelector('.new')`); await sleep(5500);
        const one = await open(), now = files('PS Ilse').length;
        await go('PS Marten');
        await early('PS Ilse', chat('Storm')); await sleep(5500);
        const two = await open();
        return [now === was + 1 && one.who === 'PS Ilse' && one.n === 1 && two.who === 'PS Ilse' && two.chat === 'Storm', { was, now, one, two }];
    });

    await step('a double-click on "New chat" makes one', async () => {
        await go('PS Marten'); const was = files('PS Marten').length;
        await on(`${R}.querySelector('.new .open')`, 2); await sleep(2500);
        return [files('PS Marten').length === was + 1, { was, now: files('PS Marten').length }];
    });

    await step('a click while a chat is still being saved is done afterwards', async () => {
        await go('PS Ilse'); await slow('/api/chats/save', 1500);
        await P.ev(`void SillyTavern.getContext().saveChat(); void (await import('/script.js')).saveChatConditional(); await new Promise(r => setTimeout(r, 150)); ${person('PS Marten')}.querySelector('.open').click(); 'ok'`);
        return [await until(is('PS Marten'), 6000), await open()];
    });

    await step('a double-click on a character opens it and leaves its chats unfolded', async () => {
        await go('PS Marten'); await P.ev(`${R}.querySelector('.scroll').scrollTop = 0; 'ok'`); await sleep(150);
        await on(`${person('PS Ilse')}.querySelector('.open')`, 2); await until(is('PS Ilse')); await sleep(900);
        const n = await P.ev(`${R}.querySelectorAll('.chat').length`);
        await on(`${R}.querySelector('input')`); await type('ps ilse'); await sleep(200); await key('Enter'); await sleep(300);
        const m = await P.ev(`${R}.querySelectorAll('.chat').length`); await list();
        return [n >= 2 && m >= 2, { n, m }];
    });

    // Pins
    await step('a pin whose chat is gone goes too', async () => {
        // (SillyTavern's own window deletes it)
        await go('PS Marten'); await P.ev(`${chat('Clock')}.querySelector('[data-guide="people-pin"]').click(); 'ok'`); await sleep(200);
        const was = await P.ev(`!!${person('PS Marten')}.querySelector('.fa-thumbtack')`);
        await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/chats/delete', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ chatfile: 'Clock.jsonl', avatar_url: '${made[1]}' }) }); await c.eventSource.emit(c.eventTypes.CHAT_DELETED, 'Clock'); return 'ok'; })()`);
        await sleep(1200);
        const r = await P.ev(`({ pins: SillyTavern.getContext().accountStorage.getItem('pinnedChats'), sign: !!${person('PS Marten')}?.querySelector('.fa-thumbtack') })`);
        return [was && !/Marten/.test(r.pins) && !r.sign, { was, ...r }];
    });
    await step('pins survive a rename in SillyTavern\'s own window, and unpinned stays unpinned', async () => {
        await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.accountStorage.setItem('pinnedChats', JSON.stringify({ 'char_${made[0]}_Ferry.jsonl': { file_name: 'Ferry.jsonl', avatar: '${made[0]}' } })); await (await import('/script.js')).saveSettings(); return 'ok'; })()`);
        await P.ev(`setTimeout(() => location.reload(), 50); 'ok'`); await sleep(2500); await setup(); await sleep(800); await P.ev(more); await list();
        await go('PS Ilse');
        const pin = n => P.ev(`${chat(n)}.querySelector('[data-guide="people-pin"]').click(); 'ok'`), names = () => P.ev(`Object.values(JSON.parse(SillyTavern.getContext().accountStorage.getItem('pinnedChats') || '{}')).map(x => x.file_name).sort().join()`);
        const native = (from, to) => P.ev(`await (async () => { const S = await import('/script.js'); await S.renameGroupOrCharacterChat({ characterId: SillyTavern.getContext().characterId, oldFileName: '${from}', newFileName: '${to}', loader: false }); return 'ok'; })()`).then(() => sleep(1200));
        await pin('Storm'); await native('Ferry', 'Ferry B'); const one = await names();
        await pin('Ferry B'); await native('Ferry B', 'Ferry'); const two = await names();
        await P.ev(`${chat('Storm')}.querySelector('[data-guide="people-rename"]').click(); 'ok'`); await sleep(200); await P.ev(`${R}.querySelector('.chat input').select(); 'ok'`); await type('What now?'); await key('Enter'); await until(`!!${chat('What now')}`); await sleep(900);
        const three = await names(); await native('What now', 'Storm');
        return [one === 'Ferry B.jsonl,Storm.jsonl' && two === 'Storm.jsonl' && three === 'What now.jsonl', { one, two, three }];
    });
    await P.ev(`${R}.querySelector('.act.set')?.click(); await (await import('/script.js')).saveSettings(); 'ok'`);

    await step('the chat\'s name in the header shows the open character, however long ago', async () => {
        // (SillyTavern saves a chat made outside of it when it opens it: used just now)
        await go('PS Old'); await P.ev(more); await P.ev(`(c => { c.characters[c.characterId].date_last_chat = 1.2e12; })(SillyTavern.getContext()); ${K}.refresh(); ${R}.querySelector('.scroll').scrollTop = 0; 'ok'`); await sleep(400);
        await on(`${L}.querySelector('[data-guide="layout-quick-chat"]')`); await sleep(300); await on(`${L}.querySelector('[data-guide="chat-bar-all"]')`); await sleep(700);
        const seen = `(() => { const l = ${R}.querySelector('.scroll').getBoundingClientRect(), e = ${person('PS Old')}, c = ${chat('Long ago')}; return !!e && !!c && e.getBoundingClientRect().top >= l.top - 2 && c.getBoundingClientRect().bottom <= innerHeight; })()`;
        const one = await P.ev(seen), far = await P.ev(`${R}.querySelector('.scroll').scrollTop`);
        await P.ev(`${L}.querySelector('[data-stdesk-close], .ptitle.left .close').click(); 'ok'`); await sleep(500);
        await on(`${L}.querySelector('[data-guide="layout-quick-chat"]')`); await sleep(300); await on(`${L}.querySelector('[data-guide="chat-bar-all"]')`); await sleep(900);
        const two = await P.ev(seen);
        const three = await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.powerUserSettings.bogus_folders = true; c.tags.push({ id: 'ps-t', name: 'PS shut', folder_type: 'CLOSED' }); c.tagMap['${made[2]}'] = ['ps-t']; ${K}.show('list', { all: true }); await new Promise(r => setTimeout(r, 300)); const ok = !!${chat('Long ago')}; c.powerUserSettings.bogus_folders = false; c.tags.splice(c.tags.findIndex(t => t.id === 'ps-t'), 1); delete c.tagMap['${made[2]}']; return ok; })()`);
        await list();
        return [one && far > 500 && two && three, { one, two, three, far }];
    });

    await step('"New chat" works after "New character" was left by the header', async () => {
        await go('PS Marten'); const was = files('PS Marten').length;
        await on(`${R}.querySelector('[data-guide="people-add"]')`); await on(item('New character')); await sleep(600);
        await P.ev(`${K}.show('list', { all: true }); 'ok'`); await sleep(600);       // (what the chat's name in the header does)
        await P.ev(`${R}.querySelector('.new .open').click(); 'ok'`); await sleep(2000);
        return [files('PS Marten').length === was + 1, { was, now: files('PS Marten').length }];
    });

    await step('the keyboard keeps its place: after a pin, after Escape, after scrolling', async () => {
        await go('PS Ilse'); await sleep(900); await list();
        const act = () => P.ev(`(e => e ? (e.dataset.guide + '|' + e.closest('.row')?.querySelector('.name')?.textContent) : '')(${R}.activeElement)`);
        await P.ev(`${chat('Storm')}.querySelector('.open').focus(); ${chat('Storm')}.querySelector('[data-guide="people-pin"]').focus(); ${R}.activeElement.click(); 'ok'`); await sleep(300); const one = await act();
        await P.ev(`${chat('Storm')}.querySelector('[data-guide="people-pin"]').click(); 'ok'`); await sleep(200);
        await P.ev(`${chat('Storm')}.querySelector('[data-guide="people-rename"]').click(); 'ok'`); await sleep(150); await key('Escape'); const two = await act();
        await P.ev(`${R}.activeElement?.blur(); ${R}.querySelector('.scroll').scrollTop = 1500; 'ok'`); await sleep(300);
        const three = await P.ev(`${R}.querySelectorAll('.space button[tabindex="0"]').length`); await P.ev(`${R}.querySelector('.scroll').scrollTop = 0; 'ok'`);
        return [one === 'people-pin|Storm' && /\|Storm$/.test(two) && three > 0, { one, two, three }];
    });

    await step('another window in front doesn\'t end the naming', async () => {
        await sleep(300); await P.ev(`${chat('Storm')}.querySelector('[data-guide="people-rename"]').click(); 'ok'`); await sleep(3300);
        const r = await P.ev(`await (async () => { const i = ${R}.querySelector('.chat input'); i.value = 'Half a na'; document.hasFocus = () => false; i.dispatchEvent(new FocusEvent('blur')); await new Promise(r => setTimeout(r, 600)); delete document.hasFocus; return { box: !!${R}.querySelector('.chat input') }; })()`);
        await key('Escape');
        return [r.box && files('PS Ilse').includes('Storm.jsonl'), { ...r, files: files('PS Ilse') }];
    });

    await step('a group: a member\'s card has the member\'s name, Back and the header lead to the group', async () => {
        gid = await P.ev(`await (async () => { const c = SillyTavern.getContext(), id = 'ps' + Date.now(), r = await fetch('/api/groups/create', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ name: 'PS Harbor', members: ['${made[0]}', '${made[1]}'], avatar_url: '', allow_self_responses: false, activation_strategy: 0, generation_mode: 0, disabled_members: [], chat_metadata: {}, fav: false, chat_id: id, chats: [id], auto_mode_delay: 5 }) }); const g = await r.json(); await c.getCharacters(); return g.id; })()`);
        await sleep(400); await P.ev(`await (await import('/scripts/group-chats.js')).openGroupById('${gid}'); 'ok'`); await until(`SillyTavern.getContext().groupId === '${gid}'`); await sleep(900);
        const look = () => P.ev(`({ menu: document.querySelector('#right-nav-panel').dataset.menuType, view: ${K}.state().view, back: ${R}.querySelector('.back').textContent.trim() })`);
        await P.ev(`${K}.show('card'); 'ok'`); await sleep(600); const g1 = await look();
        await P.ev(`document.querySelector('#rm_group_members .group_member [data-action="view"]').click(); 'ok'`); await sleep(900); const m = await look();
        await on(`${R}.querySelector('.back')`); await sleep(700); const g2 = await look();
        await P.ev(`document.querySelector('#rm_group_members .group_member [data-action="view"]').click(); 'ok'`); await sleep(700);
        await on(`${L}.querySelector('[data-guide="layout-quick-char"]')`); await sleep(700); const g3 = await look();
        const ok = g => g.menu === 'group_edit' && g.view === 'card' && g.back === 'PS Harbor';
        return [ok(g1) && m.menu === 'character_edit' && /^PS (Ilse|Marten)$/.test(m.back) && ok(g2) && ok(g3), { g1, m, g2, g3 }];
    });

    await step('the card leaves room for the chat beside a panel on the other side', async () => {
        await list(); await go('PS Ilse');
        await P.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 640, deviceScaleFactor: 1, mobile: false }); await sleep(300);
        await P.ev(`${L}.querySelector('[data-guide="layout-open-lorebooks"]').click(); 'ok'`); await sleep(600);
        await P.ev(`${L}.querySelector('.ptitle.left .pin').click(); 'ok'`); await sleep(600);
        await P.ev(`${K}.show('card'); 'ok'`); await sleep(700);
        const w = await P.ev(`Math.round(document.querySelector('#sheld').getBoundingClientRect().width)`);
        await P.ev(`${L}.querySelector('.ptitle.right .close').click(); 'ok'`); await sleep(400);
        await P.send('Emulation.setDeviceMetricsOverride', { width: 1340, height: 640, deviceScaleFactor: 1, mobile: false }); await list();
        return [w >= 270, w];
    });

    await step('a panel of an extension without an id has its icon and does no harm', async () => {
        await P.ev(`(() => { document.querySelector('#top-settings-holder').insertAdjacentHTML('beforeend', '<div class="drawer ps-x"><div class="drawer-toggle"><div class="drawer-icon fa-solid fa-gem closedIcon" title="PS panel"></div></div><div class="drawer-content closedDrawer"><div id="ps-in">PS content</div></div></div><div class="drawer ps-y"><div class="drawer-toggle"><div class="drawer-icon fa-solid fa-leaf closedIcon" title="PS plain"></div></div></div>'); document.querySelector('.ps-x .drawer-toggle').addEventListener('click', async function (e) { (await import('/script.js')).doNavbarIconClick.call(this, e); }); document.querySelector('.ps-y').addEventListener('click', () => { window.psPlain = (window.psPlain || 0) + 1; }); return 'ok'; })()`); await sleep(500);
        const icons = await P.ev(`[...${L}.querySelectorAll('[data-guide="layout-open-extra"]')].map(e => e.getAttribute('aria-label') || e.title || e.textContent.trim())`);
        await P.ev(`[...${L}.querySelectorAll('[data-guide="layout-open-extra"]')].forEach(e => e.click()); 'ok'`); await sleep(700);
        const r = await P.ev(`({ on: !!document.querySelector('[data-stdesk-part="layout"]'), plain: window.psPlain || 0, open: document.querySelector('.ps-x .drawer-content').classList.contains('openDrawer') })`);
        await P.ev(`document.querySelectorAll('.ps-x, .ps-y').forEach(e => e.remove()); 'ok'`); await sleep(400);
        const gone = await P.ev(`!!document.querySelector('[data-stdesk-part="layout"]') && ${L}.querySelectorAll('[data-guide="layout-open-extra"]').length`);
        return [icons.length === 2 && r.on && r.plain === 1 && r.open && gone === 0, { icons, ...r, gone }];
    });
} catch (e) { check('the test runs to its end', false, String(e?.stack || e).slice(0, 600)); }
finally {
    try { if (gid) await P.ev(`await (async () => { await (await import('/script.js')).closeCurrentChat(); const c = SillyTavern.getContext(); await fetch('/api/groups/delete', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ id: '${gid}' }) }); return 'ok'; })()`); } catch { /* the page is gone */ }
    try { if (made.length) await removePeople(P, made); } catch { /* the page is gone */ }
    await a?.quit();
}
finish();
