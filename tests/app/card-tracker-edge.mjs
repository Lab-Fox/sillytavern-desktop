// Card Tracker in a real SillyTavern, with a made-up Chub on this PC.
import fs from 'fs';
import path from 'path';
import http from 'http';
import zlib from 'zlib';
import { check, finish, sleep } from './lib.mjs';
import { openAddon, until, USER, makeCharacter, openCharacter, post } from './addon-kit.mjs';

// ---- Chub: two characters
const entry = (keys, content) => ({ keys, content, enabled: true, insertion_order: 100, position: 'before_char', secondary_keys: [], extensions: {} });
const cards = {};
const picture = { etag: '"1"', at: 'Wed, 01 Jan 2025 00:00:00 GMT' };
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'ascii'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
const red = (() => { const w = 64, h = 96, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, Buffer.from([200, 30, 30]))]); return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]); })();
let asked = 0, closed = false;
const server = http.createServer((req, res) => {
    if (req.url.startsWith('/api/')) asked++;
    if (closed) { res.writeHead(429, { 'retry-after': '81489' }); res.end('error 1015'); return; }
    const m = /^\/api\/characters\/maker\/([\w-]+)/.exec(req.url);
    if (m && cards[m[1]]) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ node: { fullPath: `maker/${m[1]}`, topics: [], avatar_url: `${base}/${m[1]}.webp`, max_res_url: `${base}/${m[1]}.png`, definition: cards[m[1]] } })); return; }
    if (/\.(webp|png)$/.test(req.url)) { res.setHeader('etag', picture.etag); res.setHeader('last-modified', picture.at); res.setHeader('content-type', 'image/png'); res.end(req.method === 'HEAD' ? undefined : red); return; }
    res.writeHead(404); res.end();
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.ST_CARD_TRACKER_MOCK_BASE = base;

const { app, st, P } = await openAddon('card-tracker');
const call = (c, a = {}) => P.ev(`await desktopPanel.invoke('${c}', ${JSON.stringify(a)})`);
const card = avatar => post(st, '/api/characters/get', { avatar_url: avatar });
const world = () => Object.values(JSON.parse(fs.readFileSync(path.join(USER, 'worlds', 'Ct World.json'), 'utf8')).entries).map(e => e.content).sort().join('|');
const say = f => `${f.key}${f.defaultSelected ? '*' : ''}`;

try {
    const a = await makeCharacter(st, 'CtOne'), b = await makeCharacter(st, 'CtTwo');
    const def = name => ({ name, personality: 'x', tavern_personality: '', scenario: '', first_message: `Hello from ${name}`, example_dialogs: '', description: '', system_prompt: '', post_history_instructions: '', alternate_greetings: [], extensions: {} });
    cards.one = def('CtOne'); cards.two = def('CtTwo');
    await st.ev(`await (async () => { const c = SillyTavern.getContext(); await c.saveWorldInfo('Ct World', { entries: { 0: { uid: 0, key: ['mine'], content: 'my own', comment: '', order: 100, position: 0, disable: false } } }, true); await c.updateWorldInfoList(); return 1; })()`);
    await post(st, '/api/characters/merge-attributes', { avatar: b, data: { extensions: { world: 'Ct World' }, character_book: { name: 'Ct World', entries: [{ ...entry(['mine'], 'my own'), id: 0 }] } } });
    await st.ev(`await SillyTavern.getContext().getCharacters(); 1`);
    await call('scan');
    await call('link-card', { avatar: a, input: 'maker/one' });
    await call('link-card', { avatar: b, input: 'maker/two' });
    await P.ev(`document.querySelector('#btnScan').click(); 1`);
    await sleep(800);
    await P.ev(`document.querySelector('#btnCheckAll').click(); 1`);
    await until(() => P.ev(`/^Checked/.test(document.querySelector('#noticeBar').textContent)`));
    const fresh = await P.ev(`[document.querySelector('#cntUpdates').textContent, document.querySelector('#noticeBar').textContent]`);
    check('cards that are the same as on Chub have no updates', fresh[0] === '0', JSON.stringify(fresh));

    // The lorebook the chats use
    cards.two.embedded_lorebook = { entries: [entry(['k'], 'new one'), entry(['m'], 'new two')] };
    let res = await call('check-one', { avatar: b });
    check('the lorebook in World Info is said and not chosen by itself', res.card.diff?.changedFields.map(say).join() === 'character_book', JSON.stringify(res.card.diff?.changedFields.map(say)));
    await openCharacter(st, b);
    const up = await call('apply-update', { avatar: b, selectedFields: ['character_book'] });
    await sleep(1200);
    check('the update reaches the World Info', up.ok && world() === 'new one|new two', JSON.stringify([up.ok, up.error, world()]));
    await st.ev(`await import('/script.js').then(async m => { await m.createOrEditCharacter(new CustomEvent('newChat')); return 1; })`);
    await sleep(1200);
    check('and stays after SillyTavern saves the card', (await card(b)).data.character_book.entries.length === 2 && (await call('check-one', { avatar: b })).card.check.hasUpdates === false, `${(await card(b)).data.character_book.entries.length}`);
    const undo = await call('undo-snapshot', { snapshotId: up.snapshotId });
    await sleep(800);
    check('Undo brings the own World Info back', undo.ok && world() === 'my own', JSON.stringify([undo.ok, undo.error, undo.changedLater, world()]));

    // Undo and what was written later, by the buttons
    cards.one.scenario = 'From Chub';
    await call('check-one', { avatar: a });
    await P.ev(`document.querySelector('#btnCheckAll').click(); 1`);
    await until(() => P.ev(`document.querySelector('#cntUpdates').textContent === '1' && !!document.querySelector('.btn-apply')`));
    await P.ev(`document.querySelector('.btn-apply').click(); 1`);
    await until(() => P.ev(`document.querySelector('#cntHistory').textContent === '1'`));
    check('Apply', (await card(a)).data.scenario === 'From Chub');
    await post(st, '/api/characters/merge-attributes', { avatar: a, scenario: 'My words', data: { scenario: 'My words' } });
    await P.ev(`document.querySelector('#tabHistory').click(); document.querySelector('.hist-item button').click(); 1`);
    await until(() => P.ev(`document.querySelector('.hist-item button').textContent === 'Undo anyway'`), 5000);
    check('Undo asks before it takes away own words', (await card(a)).data.scenario === 'My words' && await P.ev(`/Changed since the update: Scenario/.test(document.querySelector('#noticeBar').textContent)`), (await card(a)).data.scenario);
    await P.ev(`document.querySelector('.hist-item button')?.click(); 1`);
    await until(() => P.ev(`document.querySelector('#cntHistory').textContent === '0'`), 8000);
    check('and does it at the second click', (await card(a)).data.scenario === '', (await card(a)).data.scenario);

    // A new picture
    cards.one.scenario = '';
    picture.etag = '"2"';
    res = await call('check-one', { avatar: a });
    check('a new picture on Chub is noticed', res.card.diff.changedFields.map(say).join() === 'avatar', JSON.stringify(res.card.diff.changedFields.map(say)));

    // Chub closes its door
    await call('link-card', { avatar: b, input: 'maker/two' }); closed = true; asked = 0;
    await P.ev(`document.querySelector('#btnCheckAll').click(); 1`);
    check('Chub has had enough: it is said until when, and that nothing is lost', await until(() => P.ev(`/answers again .+ is kept/.test(document.querySelector('#noticeBar').textContent)`), 8000), await P.ev(`document.querySelector('#noticeBar').textContent`));
    if (process.argv[2]) fs.writeFileSync(process.argv[2], Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    await call('check-one', { avatar: a }); await call('search-chub', { query: 'x' }); await sleep(1500);
    check('and it is asked nothing more', asked === 1, String(asked));
    check('what was found before is still there', (await call('scan')).cards.find(c => c.avatar === a)?.check?.ok === true);
    check('Stop is there', await P.ev(`!document.querySelector('#btnCancel').hidden`)); await P.ev(`document.querySelector('#btnCancel').click(); 1`);
    check('and ends it', await until(() => P.ev(`/^Stopped/.test(document.querySelector('#noticeBar').textContent) && !document.querySelector('#btnCheckAll').hidden`), 4000));
} finally {
    await app.quit().catch(() => {});
    server.close();
}
finish();
