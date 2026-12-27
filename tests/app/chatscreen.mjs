// The chat screen of SillyTavern+ (page/chatscreen.*, page/layout.*): the strip and
// panel titles, +, the message menu and its star, days, the text box, the context
// line, and that turning SillyTavern+ off gives everything back.
//   node tests/app/chatscreen.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. The AI is a stand-in on localhost.
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { openTestChat, skipWelcome, addProfile } from '../copilot/clone-setup.mjs';
import { start as fakeModel } from '../copilot/fake-model.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
let a, fake;
try {
    fake = await fakeModel({ port: 20130 });
    a = await launch({ name: 'chatscreen', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'off', custom: {} } }, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'] });
    await a.launcher.ev(`await D.startServer(); 'ok'`);
    const P = await a.page('localhost:8123/', 240);
    const until = async (e, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await P.ev(e).catch(() => 0)) return true; await sleep(100); } return false; };
    await until(`!!window.SillyTavern?.getContext && !document.querySelector('.splash-screen') && !!document.querySelector('[data-stdesk-part="layout"]')?.shadowRoot && !!document.querySelector('#chat .welcomePanel')`, 60000);
    const size = (width, height) => P.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await size(1340, 800);
    const L = `document.querySelector('[data-stdesk-part="layout"]').shadowRoot`, S = `document.querySelector('[data-stdesk-part="chatscreen"]').shadowRoot`, CS = 'window.__stDesktopPageKit.chatscreen';
    const mid = e => P.ev(`(() => { const r = (${e}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const click = async (at, button = 'left', modifiers = 0) => { const [x, y] = at; for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, modifiers, button: type === 'mouseMoved' ? 'none' : button, buttons: type === 'mousePressed' ? (button === 'right' ? 2 : 1) : 0, clickCount: type === 'mouseMoved' ? 0 : 1 }); await sleep(250); };
    const key = async k => { for (const type of ['keyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code: k }); await sleep(150); };
    const menu = () => P.ev(`(() => { const p = ${S}.querySelector('.pop'); return p.hidden ? null : { items: [...p.querySelectorAll('.item')].map(e => e.textContent.trim()), off: [...p.querySelectorAll('.item[aria-disabled]')].length, groups: [...p.querySelectorAll('.group')].map(e => e.textContent), inside: (r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(p.getBoundingClientRect()) }; })()`);
    const item = t => `[...${S}.querySelectorAll('.item')].find(e => e.textContent.trim() === '${t}')`;
    const nobody = await P.ev(`(q => q.hidden ? '' : q.textContent || '(empty button)')(${L}.querySelector('.quick-char'))`);
    check('no character open: no name to click', nobody === '', nobody);
    const before = await P.ev(`({ ph: document.querySelector('#send_textarea').getAttribute('connected_text') })`);

    await openTestChat(P, 6);
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); c.chat.forEach((m, i) => { m.send_date = new Date(Date.now() - (i < 2 ? 864e5 : 0)).toISOString(); }); const l = c.chat[5]; l.is_user = false; l.name = c.name2; l.swipes = ['one', l.mes]; l.swipe_id = 1; l.swipe_info = l.swipes.map(() => ({ send_date: l.send_date, extra: {} })); await c.saveChat(); await c.printMessages(); return 'ok'; })()`);
    await sleep(600);

    // Days
    const days = () => P.ev(`[...document.querySelectorAll('#chat .mes')].map(e => e.getAttribute('data-stdesk-day') || '')`);
    const d = await days();
    check('a day is named once, where it starts', d.join() === 'Yesterday,,Today,,,', d.join());

    // Text box, no AI connected
    const off = await P.ev(`({ ph: document.querySelector('#send_textarea').placeholder, connect: getComputedStyle(document.querySelector('[data-stdesk-part="chat-connect"]')).display, none: !!document.querySelector('#send_form.no-connection'), name: SillyTavern.getContext().name2 })`);
    check('the text box says who it goes to, and a button connects an AI', off.none && off.ph === `Message ${off.name}` && off.connect === 'block', JSON.stringify(off));
    // (it comes 2 seconds after SillyTavern gave up connecting, however long that took)
    const seen = `getComputedStyle(document.querySelector('[data-stdesk-part="chat-connect"]')).visibility === 'visible'`;
    for (let i = 0, ok = 0; i < 100 && ok < 5; i++) { ok = await P.ev(seen) ? ok + 1 : 0; await sleep(100); }
    await click(await mid(`document.querySelector('[data-stdesk-part="chat-connect"]').shadowRoot.querySelector('button')`)); await sleep(700);
    const tab = () => P.ev(`(() => { const t = ${L}.querySelector('.ptitle.left'); return t.hidden ? '' : t.querySelector('.ptab.active, .ptitle-name')?.textContent; })()`);
    for (let i = 0; i < 40 && await tab() !== 'Connection'; i++) await sleep(100);
    check('that button opens Connection', await tab() === 'Connection', await tab());

    // Panel titles
    const T = t => `[...${L}.querySelectorAll('.ptitle.left .ptab')].find(e => e.textContent === '${t}')`;
    await click(await mid(T('Formatting'))); await sleep(700);
    const t1 = await tab(), open1 = await P.ev(`document.querySelector('#AdvancedFormatting').classList.contains('openDrawer')`);
    await click(await mid(`${L}.querySelector('.ptitle.left .close')`)); await sleep(500);
    check('a panel has tabs and a close button', t1 === 'Formatting' && open1 && await tab() === '', JSON.stringify({ t1, open1, after: await tab() }));
    await click(await mid(`${L}.querySelector('[data-guide="layout-open-lorebooks"]')`)); await sleep(700);
    await click(await mid(`${L}.querySelector('.ptitle.left .pin')`)); await sleep(700);
    const pinned = await P.ev(`({ right: ${L}.querySelector('.ptitle.right .ptab')?.textContent, left: ${L}.querySelector('.ptitle.left').hidden, room: Math.round(innerWidth - document.querySelector('#sheld').getBoundingClientRect().right) })`);
    await click(await mid(`${L}.querySelector('.ptitle.right .close')`)); await sleep(700);
    const gone = await P.ev(`({ right: ${L}.querySelector('.ptitle.right').hidden, room: Math.round(innerWidth - document.querySelector('#sheld').getBoundingClientRect().right) })`);
    check('one pin puts a panel on the right, its ✕ closes it there', pinned.right === 'Lorebooks' && pinned.left && pinned.room > 200 && gone.right && gone.room === 0, JSON.stringify({ pinned, gone }));

    // + without a connection
    await click(await mid(`document.querySelector('#options_button')`));
    const first = await menu(), folds = await P.ev(`[...${S}.querySelectorAll('.item[aria-expanded]')].map(e => e.textContent.trim() + ':' + e.getAttribute('aria-expanded')).join()`), wand0 = await P.ev(`getComputedStyle(document.querySelector('#extensionsMenu')).display`);
    check('+ starts short: at most ten entries, the rest folded', !!first && first.items.length <= 10 && folds === 'Extensions:false,More:false' && wand0 === 'none', JSON.stringify({ first, folds, wand0 }));
    await click(await mid(item('More'))); await click(await mid(item('Extensions')));
    const m0 = await menu(), wand = await P.ev(`(() => { const w = document.querySelector('#extensionsMenu'), r = w.getBoundingClientRect(); return { shown: getComputedStyle(w).display !== 'none' && r.height > 40, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, st: getComputedStyle(document.querySelector('#options')).display }; })()`);
    check('+ opens one menu with SillyTavern\'s entries in groups (the chats under More: the header has them), extensions beside it', !!m0 && m0.groups.join() === 'Write,Add' && m0.items.includes('Start new chat') && m0.items.length > first.items.length && m0.inside && wand.shown && wand.inside && wand.st === 'none', JSON.stringify({ m0, wand }));
    check('without an AI, what needs one is grey', m0?.off === 3, String(m0?.off));
    const native = await P.ev(`[...document.querySelectorAll('#options .options-content > a')].filter(e => getComputedStyle(e).display !== 'none').length`);
    check('nothing of SillyTavern\'s menu is lost', (m0?.items.length || 0) - 4 === native, `${m0?.items.length} of ${native} + attach, Focus and two folds`);
    await key('Escape');
    const esc = await menu();
    await click(await mid(`document.querySelector('#options_button')`)); await click([700, 200]);
    check('Escape or a click elsewhere closes it', esc === null && await menu() === null);

    await click(await mid(`document.querySelector('#options_button')`));
    check('what was folded out stays out the next time', await P.ev(`[...${S}.querySelectorAll('.item[aria-expanded="true"]')].length`) === 2 && await P.ev(`getComputedStyle(document.querySelector('#extensionsMenu')).display`) !== 'none');
    await key('Escape');

    // A new extension's entry appears by itself
    await P.ev(`document.querySelector('#extensionsMenu').insertAdjacentHTML('beforeend', '<div id="cs_test_wand" class="extension_container"><div class="list-group-item flex-container interactable">CS test</div></div>'); document.querySelector('#cs_test_wand > div').addEventListener('click', () => { window.csWand = 1; }); 'ok'`);
    await click(await mid(`document.querySelector('#options_button')`));
    await P.ev(`document.querySelector('#cs_test_wand').scrollIntoView(); 'ok'`);
    await click(await mid(`document.querySelector('#cs_test_wand > div')`));
    check('an extension\'s entry stands there and works; the menu closes', await P.ev(`window.csWand === 1`) && await menu() === null);
    await P.ev(`document.querySelector('#cs_test_wand').remove(); 'ok'`);

    // The page
    const page = await P.ev(`(() => { const f = document.querySelector('#form_sheld'), g = getComputedStyle(f, '::before'), all = [...document.querySelectorAll('#chat .mes')], me = all.find(m => m.getAttribute('is_user') === 'true'), them = all.find(m => m.getAttribute('is_user') !== 'true'), card = m => getComputedStyle(m.querySelector('.mes_block'), '::after').content, r = f.getBoundingClientRect(); const c = getComputedStyle(document.querySelector('#chat')); return { tint: g.backgroundColor + ' ' + g.backdropFilter, chat: c.backgroundColor + ' ' + c.backdropFilter, end: Math.round(innerHeight - r.bottom), me: card(me), them: card(them) }; })()`);
    check('the page goes on behind the text box, down to the edge', page.tint === page.chat && Math.abs(page.end) <= 1, JSON.stringify(page));
    check('your own messages stand on a card', page.me !== 'none' && page.them === 'none', JSON.stringify(page));
    const ctxLine = await P.ev(`(() => { const all = [...document.querySelectorAll('#chat .mes')], had = document.querySelector('#chat .lastInContext'); had?.classList.remove('lastInContext'); const at = m => { m.classList.add('lastInContext'); const s = getComputedStyle(m, '::after'), o = { text: s.content, border: getComputedStyle(m).borderTopWidth }; m.classList.remove('lastInContext'); return o; }; const r = [at(all[0]), at(all[3])]; had?.classList.add('lastInContext'); return r; })()`);
    check('where the AI\'s memory starts has a name, and no line when it has the whole chat', ctxLine[0].text === 'none' && ctxLine[0].border === '0px' && /remembers from here/.test(ctxLine[1].text), JSON.stringify(ctxLine));

    // Editing: Confirm stands where the pencil was
    const near = `document.querySelectorAll('#chat .mes')[3]`;
    await P.ev(`${near}.scrollIntoView({ block: 'center' }); 'ok'`); await sleep(200);
    const pencil = await mid(`${near}.querySelector('.mes_edit')`);
    await click(pencil); await sleep(500);
    const done = await P.ev(`(() => { const m = ${near}, d = m.querySelector('.mes_edit_done').getBoundingClientRect(), t = m.querySelector('.edit_textarea')?.getBoundingClientRect(), c = m.querySelector('.mes_edit_cancel').getBoundingClientRect(); return { dx: Math.round(d.left - m.querySelector('.mes_text').getBoundingClientRect().left), under: t && d.top >= t.bottom - 1, next: Math.round(c.left - d.right), wide: Math.round(d.width) }; })()`);
    await click(await mid(`${near}.querySelector('.mes_edit_cancel')`)); await sleep(300);
    check('Confirm and Cancel stand under the text, where the pencil was', done.under && Math.abs(done.dx) < 12 && done.next >= 0 && done.next < 14 && done.wide > 40 && await P.ev(`!document.querySelector('.edit_textarea')`), JSON.stringify(done));

    // Header
    await click(await mid(`${L}.querySelector('.quick-char')`)); await sleep(800);
    const who = { tab: await tab(), card: await P.ev(`getComputedStyle(document.querySelector('#rm_ch_create_block')).display`) };
    await click(await mid(`${L}.querySelector('.ptitle.left .close')`)); await sleep(400);
    check('the name in the header opens the character', who.tab === 'Characters' && who.card !== 'none', JSON.stringify(who));

    // Message row and ⋯
    const row = await P.ev(`(() => { const m = document.querySelector('#chat .last_mes'), o = document.querySelectorAll('#chat .mes')[2], vis = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 4 && c.visibility !== 'hidden' && c.display !== 'none'; }; return { last: +getComputedStyle(m.querySelector('.mes_buttons')).opacity, other: +getComputedStyle(o.querySelector('.mes_buttons')).opacity, shown: [...m.querySelectorAll('.mes_buttons > .mes_button, .extraMesButtons > *')].filter(vis).map(e => e.classList[1]), again: getComputedStyle(m.querySelector('.swipe_right'), '::before').content, counter: m.querySelector('.swipes-counter').textContent.replace(/\\W/g, '') }; })()`);
    check('the last message shows edit, copy and ⋯ with its swipes, the others on hover', row.last === 1 && row.other === 0 && row.shown.length === 3 && row.counter === '22', JSON.stringify(row));
    await click(await mid(`document.querySelector('.last_mes .extraMesButtonsHint')`));
    const m1 = await menu();
    check('⋯ has the other buttons with names, one of each pair, Delete at the end', !!m1 && m1.items.length >= 5 && m1.items.at(-1) === 'Delete' && m1.items.filter(t => /exclude|include/i.test(t)).length === 1 && m1.inside, JSON.stringify(m1));
    await click(await mid(`document.querySelector('.last_mes .extraMesButtonsHint')`));
    check('a second click on ⋯ closes it', await menu() === null);

    // Right-click
    const text = `document.querySelectorAll('#chat .mes')[2].querySelector('.mes_text')`;
    await click(await mid(text), 'right');
    const r1 = await P.ev(`${CS}.state().open`);
    await key('Escape');
    await click(await mid(text), 'right', 8);
    const r2 = await P.ev(`${CS}.state().open`);
    await P.ev(`getSelection().selectAllChildren(${text}); 'ok'`);
    await P.ev(`(() => { const e = ${text}, r = e.getBoundingClientRect(); window.csEv = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }); e.dispatchEvent(window.csEv); return 'ok'; })()`);
    const r3 = await P.ev(`[${CS}.state().open, window.csEv.defaultPrevented]`);
    await P.ev(`getSelection().removeAllRanges(); 'ok'`);
    check('a right-click on a message opens the same; with Shift or marked text the normal menu', r1?.kind === 'message' && r1.id === '2' && !r2 && !r3[0] && !r3[1], JSON.stringify({ r1, r2, r3 }));

    // It does what it says: hide, then show again, on that message
    await click(await mid(text), 'right');
    const hideName = (await menu()).items.find(t => /exclude/i.test(t));
    await click(await mid(item(hideName)));
    const hid = await until(`SillyTavern.getContext().chat[2].is_system === true`);
    await click(await mid(text), 'right');
    const showName = (await menu())?.items.find(t => /include/i.test(t));
    if (showName) await click(await mid(item(showName))); else await key('Escape');
    check('an entry works on its message, and turns into its opposite', hid && !!showName && await until(`SillyTavern.getContext().chat[2].is_system === false`), JSON.stringify({ hideName, showName }));

    // Star
    await click(await mid(`document.querySelector('.last_mes .extraMesButtonsHint')`));
    await click(await mid(`${item('Create branch')}.parentElement.querySelector('.star')`));
    const starred = `[...document.querySelectorAll('#chat .mes')].filter(m => { const b = m.querySelector('.mes_create_branch'), r = b?.getBoundingClientRect(); return r?.width > 10 && getComputedStyle(b).visibility === 'visible'; }).length`;
    const s1 = await P.ev(starred);
    await click(await mid(`document.querySelector('.last_mes .extraMesButtonsHint')`));
    await click(await mid(`${item('Create branch')}.parentElement.querySelector('.star')`));
    check('a star puts a button on every message, and takes it away', s1 === 6 && await P.ev(starred) === 0, String(s1));

    // Delete: at once, with Undo
    const chatNow = () => P.ev(`SillyTavern.getContext().chat.map(m => m.mes + '/' + (m.swipes?.length || 0)).join('|')`), undoB = `${S}.querySelector('.undo button')`;
    const all0 = await chatNow();
    const bin = async (sel, name = 'Delete') => { await click(await mid(`document.querySelector('${sel} .extraMesButtonsHint')`)); const came = await until(`${item(name)}?.getBoundingClientRect().height > 0`, 4000); if (!came) throw new Error(`no "${name}" in the menu: ` + await P.ev(`JSON.stringify({ menu: ${S}.querySelector('.menu')?.textContent.slice(0, 300), hidden: ${S}.querySelector('.menu')?.hidden, hint: document.querySelector('${sel} .extraMesButtonsHint')?.getBoundingClientRect().toJSON(), h: innerHeight, last: document.querySelector('.last_mes')?.getAttribute('mesid'), ids: [...document.querySelectorAll('#chat .mes')].map(m => m.getAttribute('mesid') + m.className).join(), n: SillyTavern.getContext().chat.length })`)); await click(await mid(item(name))); await until(`${undoB}?.getBoundingClientRect().height > 0`, 6000); await sleep(300); };
    await bin('.last_mes'); const all1 = await chatNow();
    check('Delete takes the message away, two clicks and no question', all1.split('|').length === 5 && all0.startsWith(all1) && !await P.ev(`!!document.querySelector('dialog.popup[open]')`), all1);
    await click(await mid(undoB)); const undone = await until(`SillyTavern.getContext().chat.length === 6 && document.querySelectorAll('#chat .mes').length === 6`, 6000);
    check('Undo puts it back, on the page and in the chat', undone && await chatNow() === all0, await chatNow());
    await P.ev(`document.querySelectorAll('#chat .mes')[2].scrollIntoView({ block: 'center' }); 'ok'`); const third = await mid(`document.querySelectorAll('#chat .mes')[2]`);
    await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: third[0], y: third[1], button: 'none' }); await sleep(200);
    await bin('#chat .mes[mesid="2"]'); const mid1 = await chatNow(); await click(await mid(undoB)); await until(`SillyTavern.getContext().chat.length === 6`, 6000);
    check('from the middle too: at the same place again', mid1.split('|').length === 5 && await chatNow() === all0, JSON.stringify([mid1, await chatNow()]));
    await until(`!!document.querySelector('.last_mes .extraMesButtonsHint')?.getBoundingClientRect().height`); await sleep(400);
    await bin('.last_mes', 'Delete this swipe'); const sw = await chatNow(); await click(await mid(undoB)); await sleep(900);
    check('one swipe alone, and back', /\/1$/.test(sw) && sw.split('|').length === 6 && await chatNow() === all0, JSON.stringify([sw, await chatNow()]));
    const saved = await P.ev(`await (async () => { const c = SillyTavern.getContext(); await c.saveChat(); await c.reloadCurrentChat(); return c.chat.length; })()`); check('it is in the file as well', saved === 6 && await chatNow() === all0, String(saved)); await sleep(500);

    // Enter without an AI: nobody writes
    const type = async t => { await P.ev(`(() => { const e = document.querySelector('#send_textarea'); e.value = ${JSON.stringify(t)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.focus(); window.csHints = []; return 'ok'; })()`); };
    await P.ev(`window.csHints = []; new MutationObserver(() => window.csHints.push(document.querySelector('#chat').getAttribute('data-stdesk-writing') || '')).observe(document.querySelector('#chat'), { attributes: true, attributeFilter: ['data-stdesk-writing'] }); 'ok'`);
    await type('Nobody answers this');
    await P.ev(`await SillyTavern.getContext().generate('normal').catch(() => {}); 'ok'`); await sleep(500);
    const w0 = await P.ev(`[window.csHints.join('|'), document.querySelector('#chat').hasAttribute('data-stdesk-writing')]`);
    await type('');
    check('without an AI nobody is said to write', !w0[0] && !w0[1], JSON.stringify(w0));

    // Connected
    await addProfile(P, 'http://127.0.0.1:20130/v1');
    await P.ev(`await SillyTavern.getContext().executeSlashCommandsWithOptions('/profile await=true timeout=8000 Desktop test (fake model)'); 'ok'`);
    const con = await until(`!document.querySelector('#send_form.no-connection')`);
    const onBox = await P.ev(`({ connect: getComputedStyle(document.querySelector('[data-stdesk-part="chat-connect"]')).display, send: document.querySelector('#send_but').getBoundingClientRect().width, ph: document.querySelector('#send_textarea').placeholder })`);
    check('connected: the button is gone, Send is there', con && onBox.connect === 'none' && onBox.send > 25 && onBox.ph === `Message ${off.name}`, JSON.stringify(onBox));
    fake.reply({ text: 'A made-up answer for the test.', chunks: 6, delayMs: 250 });
    await click(await mid(`document.querySelector('#options_button')`));
    const m2 = await menu();
    await P.ev(`window.csHints = []; 'ok'`);
    await click(await mid(item('Regenerate')));
    const stop = await until(`(() => { const r = document.querySelector('#mes_stop').getBoundingClientRect(); return r.width > 25 && document.querySelector('#send_but').getBoundingClientRect().width === 0; })()`, 4000);
    const back = await until(`/made-up answer/.test(SillyTavern.getContext().chat.at(-1).mes) && document.querySelector('#send_but').getBoundingClientRect().width > 25`, 12000);
    const hints = await P.ev(`window.csHints.join('|')`);
    check('who is writing stands in the chat until the answer comes', hints === 'Seraphina is writing…|', hints);
    check('+ writes again; Send is Stop while it does', m2?.off === 0 && stop && back, JSON.stringify({ off: m2?.off, stop, back }));

    // A slash command writes no answer
    await type('/setvar key=cstest 1');
    await click(await mid(`document.querySelector('#send_but')`)); await sleep(1500);
    const w1 = await P.ev(`[window.csHints.join('|'), document.querySelector('#chat').hasAttribute('data-stdesk-writing'), document.querySelector('#send_textarea').value]`);
    check('after a slash command nobody is said to write', !w1[0] && !w1[1] && !w1[2], JSON.stringify(w1));

    // Small things
    const sys = await P.ev(`(() => { const m = document.querySelector('#chat .mes[data-stdesk-day]'); m.classList.add('smallSysMes'); const r = getComputedStyle(m).paddingTop; m.classList.remove('smallSysMes'); return [r, getComputedStyle(document.querySelector('#chat')).paddingBottom]; })()`);
    check('a day has room above a small system message; air above the text box', sys.join() === '48px,8px', sys.join());
    await P.ev(`document.querySelector('#send_textarea').focus(); await ${CS}.openPlus(true); 'ok'`); await sleep(200);
    await key('Escape');
    check('Escape puts the keyboard back where it was', await P.ev(`document.activeElement?.id`) === 'send_textarea');
    await P.ev(`await ${CS}.openPlus(); document.body.insertAdjacentHTML('beforeend', '<div id="cs_pop" data-popper-placement="top" style="position:fixed;left:900px;top:200px;width:80px;height:30px;z-index:31000"><div>pick</div></div>'); 'ok'`); await sleep(200);
    await click([930, 212]);
    check('choosing in a pop-up of the extensions\' menu closes +', await menu() === null);
    await P.ev(`document.querySelector('#cs_pop').remove(); document.body.classList.add('documentstyle'); document.querySelectorAll('#chat .mes')[2].querySelector('.mes_edit').click(); 'ok'`); await sleep(500);
    const doc = await P.ev(`(() => { const m = document.querySelectorAll('#chat .mes')[2], d = m.querySelector('.mes_edit_done').getBoundingClientRect(), t = m.querySelector('.edit_textarea').getBoundingClientRect(); return [Math.round(d.top - t.bottom), Math.round(t.top - d.bottom)]; })()`);
    await P.ev(`document.querySelectorAll('#chat .mes')[2].querySelector('.mes_edit_cancel').click(); document.body.classList.remove('documentstyle'); 'ok'`); await sleep(300);
    check('in the document style the edit buttons don\'t cover the text', doc[0] >= -1 || doc[1] >= -1, doc.join());

    // Context line
    const line = p => P.ev(`(() => { ${CS}.setContext({ pct: ${p}, used: ${p} * 80, maxCtx: 8000 }); const b = document.querySelector('[data-stdesk-part="chat-context"]').shadowRoot.querySelector('button'); return { hidden: b.hidden, cls: b.className, title: b.title, gap: Math.round(b.querySelector('span').getBoundingClientRect().top - document.querySelector('#send_form').getBoundingClientRect().top) }; })()`);
    const c1 = await line(60), c2 = await line(88), c3 = await line(97);
    check('the context shows only when it is nearly full, at the text box', c1.hidden && !c2.hidden && Math.abs(c2.gap) < 8 && c2.cls === 'warn' && c3.cls === 'high' && /97%/.test(c3.title), JSON.stringify({ c1, c2, c3 }));

    // Page width
    const wide = await P.ev(`(() => { const m = document.querySelector('#chat .last_mes .mes_text'), c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(m); c.font = s.fontSize + ' ' + s.fontFamily; const t = 'the lights of the town grow small behind it and somewhere below deck a clock '; return { letters: Math.round(m.clientWidth / (c.measureText(t).width / t.length)), chat: document.querySelector('#chat').clientWidth }; })()`);
    check('a line has at most about 75 letters', wide.letters >= 60 && wide.letters <= 78, JSON.stringify(wide));

    // Names, narrow
    await P.ev(`window.__stDesktopPageKit.parts.layout.setPrefs({ names: true }); 'ok'`); await sleep(300);
    const strip = () => P.ev(`[Math.round(${L}.querySelector('.rail').getBoundingClientRect().width), Math.round(document.querySelector('#sheld').getBoundingClientRect().left), [...${L}.querySelectorAll('.row-btn')].filter(b => !b.hidden).length]`);
    const n1 = await strip();
    await P.ev(`window.__stDesktopPageKit.parts.layout.setPrefs({ names: false }); 'ok'`); await sleep(300);
    const n2 = await strip();
    check('six icons, 60 px; with names 148', n1.join() === '148,148,6' && n2.join() === '60,60,6', JSON.stringify([n1, n2]));
    await size(480, 760); await sleep(700);
    await click(await mid(`document.querySelector('#options_button')`));
    const m3 = await menu(), w3 = await P.ev(`(r => r.height > 40 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(document.querySelector('#extensionsMenu').getBoundingClientRect())`);
    const s3 = await P.ev(`document.documentElement.scrollWidth <= innerWidth`);
    await key('Escape');
    check('in a narrow window both menus still fit', !!m3?.inside && w3 && s3, JSON.stringify({ m3: m3?.inside, w3, s3 }));
    await size(1340, 800); await sleep(500);

    // A group, and nobody at all
    const gid = await P.ev(`await (async () => { const c = SillyTavern.getContext(), r = await fetch('/api/groups/create', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ name: 'CS test group', members: ['default_Seraphina.png'] }) }); const g = await r.json(), m = await import('/scripts/group-chats.js'); await c.getCharacters(); await m.openGroupById(g.id); await new Promise(x => setTimeout(x, 1500)); return g.id; })()`);
    const head = () => P.ev(`(() => { const q = ${L}.querySelector('.quick-char'); return q.hidden ? '' : q.textContent; })()`);
    const h1 = await head();
    fake.reply({ text: 'Said in the group.', chunks: 3, delayMs: 200 });
    await type('Hello there');
    await click(await mid(`document.querySelector('#send_but')`));
    const said = await until(`/Said in the group/.test(SillyTavern.getContext().chat.at(-1)?.mes) && document.querySelector('#send_but').getBoundingClientRect().width > 25`, 15000);
    await sleep(500);
    const h2 = await head(), g1 = await P.ev(`[window.csHints.join('|'), document.querySelector('#chat').hasAttribute('data-stdesk-writing')]`);
    check('a group: the header has its name, before and after an answer', h1 === 'CS test group' && h2 === h1, JSON.stringify([h1, h2]));
    check('a group: who writes has a name', said && /Seraphina is writing…\|$/.test(g1[0]) && !g1[1], JSON.stringify(g1));
    await P.ev(`await (async () => { const c = SillyTavern.getContext(); await fetch('/api/groups/delete', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ id: ${JSON.stringify(gid)} }) }); await c.closeCurrentChat?.(); if (!c.closeCurrentChat) await (await import('/script.js')).closeCurrentChat(); await (await import('/script.js')).getCharacters(); return 'ok'; })()`); await sleep(1200);
    await openTestChat(P, 6); await sleep(500);
    // (SillyTavern translates its page after our first look)
    await P.ev(`document.querySelector('#send_textarea').setAttribute('connected_text', 'Tippe etwas'); ${CS}.refresh(); 'ok'`);
    const tr = await P.ev(`document.querySelector('#send_textarea').getAttribute('connected_text')`);
    check('words SillyTavern translates later are kept for later', tr === `Message ${off.name}`, tr);
    before.ph = 'Tippe etwas';

    // Off gives everything back
    await P.ev(`window.__stDesktopPageKit.parts.layout.disable?.(); 'ok'`); await sleep(500);
    const clean = await P.ev(`({ ph: document.querySelector('#send_textarea').getAttribute('connected_text'), box: document.querySelector('#send_textarea').placeholder, days: document.querySelectorAll('[data-stdesk-day], [data-stdesk-writing]').length, hosts: [...document.querySelectorAll('[data-stdesk-part]')].map(e => e.dataset.stdeskPart).filter(p => /chat-|chatscreen|layout/.test(p)), cls: [...document.body.classList].filter(c => /stdesk-(plus-(layout|strip|quick)|read|rail)/.test(c)), wand: getComputedStyle(document.querySelector('#extensionsMenuButton')).display })`);
    await click(await mid(`document.querySelector('#options_button')`)); await sleep(400);
    const st = await P.ev(`getComputedStyle(document.querySelector('#options')).display`);
    check('turned off, SillyTavern is as before', clean.ph === before.ph && clean.box === before.ph && !clean.days && !clean.hosts.length && !clean.cls.length && clean.wand !== 'none' && st !== 'none', JSON.stringify({ clean, st, before }));
    P.close();
} finally { if (a) await a.quit(); await (fake?.stop?.() ?? fake?.close?.()); }
finish();
