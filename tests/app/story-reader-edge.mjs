// Story Reader: Jump goes to the right chat or nowhere, and makes none.
import fs from 'fs';
import path from 'path';
import { check, finish, sleep } from './lib.mjs';
import { openAddon, until, USER, makeCharacter, openCharacter, post } from './addon-kit.mjs';

const { app, st, P } = await openAddon('story-reader');
const files = a => fs.readdirSync(path.join(USER, 'chats', a)).filter(f => f.endsWith('.jsonl')).sort();
const now = () => st.ev(`(() => { const c = SillyTavern.getContext(); return [c.groupId ? 'group' : c.characters[c.characterId]?.name, c.getCurrentChatId()]; })()`);
const jump = (chatKind, charDir, chatName, mesId) => P.ev(`await desktopPanel.invoke('jump-message', ${JSON.stringify({ chatKind, charDir, chatName, mesId })})`);
const seen = id => st.ev(`(() => { const e = document.querySelector('#chat .mes[mesid="${id}"]'); if (!e) return false; const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && e.style.outline !== '' ? e.querySelector('.mes_text').textContent.trim() : false; })()`);
const chat = (dir, name, n, who, more = () => ({})) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${name}.jsonl`), [{ user_name: 'U', character_name: who, create_date: 'x', chat_metadata: {} }, ...Array.from({ length: n }, (_, i) => ({ name: i % 2 ? 'U' : who, is_user: i % 2 === 1, is_system: false, send_date: 'x', mes: `${who} line ${i}`, ...more(i) }))].map(x => JSON.stringify(x)).join('\n') + '\n');
};

try {
    const a = (await makeCharacter(st, 'SrAlpha')).replace('.png', ''), b = (await makeCharacter(st, 'SrBeta')).replace('.png', '');
    chat(path.join(USER, 'chats', a), 'alpha story', 20, 'SrAlpha', i => (i > 0 && i < 4 ? { is_system: true } : {}));
    chat(path.join(USER, 'chats', a), 'long story', 750, 'SrAlpha');
    await openCharacter(st, `${b}.png`);

    let r = await jump('character', a, 'alpha story', 5);
    check('Jump to another character\'s chat', r.ok && await until(() => seen(5), 3000) === 'SrAlpha line 5', JSON.stringify([r, await now()]));
    r = await jump('character', a, 'long story', 3);
    check('Jump to the start of a chat with 750 messages', r.ok && await until(() => seen(3), 3000) === 'SrAlpha line 3', JSON.stringify(r));
    // The page itself is a little higher than the window on some installs: it must not slide away.
    await st.ev(`(() => { const d = document.createElement('div'); d.id = 'sr-low'; d.style.cssText = 'position:absolute;left:0;top:0;width:1px;pointer-events:none;height:' + (innerHeight + 90) + 'px'; document.body.append(d); return 1; })()`);
    r = await jump('character', a, 'long story', 600); await until(() => seen(600), 3000); await sleep(400);
    const slid = await st.ev(`[document.documentElement.scrollTop, document.body.scrollTop, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - innerHeight]`);
    check('the page itself stays where it is', r.ok && await seen(600) === 'SrAlpha line 600' && slid[0] === 0 && slid[1] === 0 && slid[2] > 50, JSON.stringify([r, slid]));
    await st.ev(`document.querySelector('#sr-low').remove(); 1`);
    r = await jump('character', a, 'alpha story', 99);
    check('a message that isn\'t there any more is said', !r.ok && /no message #99|isn.t in the chat any more/.test(r.error || ''), JSON.stringify(r));

    const had = files(a);
    r = await jump('character', a, 'gone chat', 0);
    await sleep(1500);
    check('a chat that is gone: said, no new one made', !r.ok && /isn't there any more/.test(r.error || '') && files(a).join() === had.join(), JSON.stringify([r, files(a)]));

    await openCharacter(st, `${b}.png`);
    const betaHad = files(b), betaChat = (await now())[1];
    await st.ev(`await import('/script.js').then(m => { m.setSendButtonState(true); return 1; })`);
    r = await jump('character', a, 'alpha story', 5);
    await sleep(1500);
    check('while another character is answering: said, nothing opened or made', !r.ok && /writing an answer/.test(r.error || '') && files(b).join() === betaHad.join() && (await now())[1] === betaChat, JSON.stringify([r, await now(), files(b)]));
    await st.ev(`await import('/script.js').then(m => { m.setSendButtonState(false); return 1; })`);

    const g = await post(st, '/api/groups/create', { name: 'SrGroup', members: [`${a}.png`, `${b}.png`], avatar_url: '', allow_self_responses: false, activation_strategy: 0, generation_mode: 0, disabled_members: [], chat_metadata: {}, fav: false, chat_id: 'sr group one', chats: ['sr group one', 'sr group two'] });
    for (const n of ['one', 'two']) chat(path.join(USER, 'group chats'), `sr group ${n}`, 12, `Group ${n}`);
    await st.ev(`await SillyTavern.getContext().getCharacters(); 1`);
    r = await jump('group', '', 'sr group two', 4);
    check('Jump into a group chat that wasn\'t the last one', r.ok && (await now()).join() === 'group,sr group two' && await until(() => seen(4), 3000) === 'Group two line 4', JSON.stringify([!!g.id, r, await now()]));
    r = await jump('character', b, betaChat, 0);
    check('and from the group back to a character', r.ok && (await now())[0] === 'SrBeta', JSON.stringify([r, await now()]));

    // A chat as SillyTavern itself saves it (it calls everybody "unused")
    await openCharacter(st, `${b}.png`);
    await st.ev(`await SillyTavern.getContext().saveChat(); 1`);
    const by = await P.ev(`(await desktopPanel.invoke('search', { query: 'Hello from SrBeta' })).matches.map(m => m.characterName)`);
    check('a chat SillyTavern saved has its character\'s name', by[0] === b, JSON.stringify(by));
    const groupBy = await P.ev(`(await desktopPanel.invoke('search', { query: 'Group two line 4' })).matches.map(m => m.characterName)`);
    check('and a group chat the group\'s', groupBy[0] === 'SrGroup', JSON.stringify(groupBy));

    // The Reader
    const rel = `chats/${a}/alpha story.jsonl`;
    const open = () => P.ev(`await (async () => { const r = await desktopPanel.invoke('open-reader', { chatRelPath: ${JSON.stringify(rel)} }); return r.messages.length; })()`);
    const all = await open();
    await P.ev(`(document.querySelector('#chkHidden')?.click(), 1)`);
    await sleep(500);
    check('messages hidden with /hide are read, and can be left out', all === 20 && await open() === 17, `${all}, ${await open()}`);
    check('Search finds a hidden message', await P.ev(`(await desktopPanel.invoke('search', { query: 'SrAlpha line 2' })).matches.some(m => m.mesId === 2)`));

    // An earlier message is deleted: a result found before still leads to its message
    const hit = await P.ev(`(await desktopPanel.invoke('search', { query: 'SrAlpha line 12' })).matches[0]`);
    const file = path.join(USER, 'chats', a, 'alpha story.jsonl');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').split('\n').filter((_, i) => i !== 7).join('\n'));
    r = await P.ev(`await desktopPanel.invoke('jump-message', { chatKind: 'character', charDir: '${a}', chatName: 'alpha story', mesId: 12, mark: ${JSON.stringify(hit.mark || '')} })`);
    check('Jump finds a message whose number has changed', r.ok && await until(() => seen(11), 3000) === 'SrAlpha line 12', JSON.stringify(r));

    const saved = await P.ev(`await desktopPanel.invoke('save-bookmark', { chatRelPath: ${JSON.stringify(rel)}, chatKind: 'character', charDir: '${a}', chatName: 'alpha story', mesId: 10 })`);
    await P.ev(`document.querySelector('#btnSearch') && (document.querySelector('#chkChapters')?.click(), 1)`);
    const noted = await P.ev(`await desktopPanel.invoke('note-bookmark', { id: '${saved.bookmark.id}', note: 'The bridge' }).catch(e => ({ ok: false }))`);
    check('a bookmark has a note, and chapters can start at bookmarks', noted.ok && noted.bookmark.note === 'The bridge' && await P.ev(`document.querySelector('#chkChapters')?.checked === true`));
} finally {
    await app.quit().catch(() => {});
}
finish();
