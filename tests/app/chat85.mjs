// The add-on Chat, second part (Batch 85): edit, answer again, versions, continue, search, instructions, files, long chats.
// With a made-up AI service on this PC.
//   node tests/app/chat85.mjs          (pictures go to ST_RUNS/b85)
import fs from 'fs';
import http from 'http';
import path from 'path';
import { launch, check, finish, sleep, RUNS, ROOT, TEST_SETTINGS, CLONE } from './lib.mjs';

const NAME = 'chat85-app', DATA = path.join(RUNS, NAME), SHOTS = path.join(RUNS, 'b85'), EXT = path.join(DATA, 'extensions/chat');
fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true });
fs.cpSync(path.join(ROOT, 'addons/chat'), EXT, { recursive: true });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, ...(CLONE ? { sillytavernPath: CLONE } : {}), desktopExtensions: { chat: true } }));
// (a chat as version 1.0.0 wrote it)
fs.mkdirSync(path.join(EXT, 'user/chats'), { recursive: true });
fs.writeFileSync(path.join(EXT, 'user/chats/oldchat01.json'), JSON.stringify({ id: 'oldchat01', title: 'Birds', made: 1, changed: 1000, messages: [{ id: 'o1', role: 'user', text: 'Which bird stands in the water?', at: 1 }, { id: 'o2', role: 'assistant', text: 'That is the **grey heron**.\n\n' + 'It waits for fish. '.repeat(200), model: 'made-up/large', at: 2 }, { id: 'o3', role: 'user', text: 'And in the tree?', at: 3 }, { id: 'o4', role: 'assistant', text: 'A woodpecker.', model: 'made-up/large', at: 4 }] }));

const asked = []; let mode = 'ok', n = 0;
const server = http.createServer((q, s) => {
    let body = ''; q.on('data', x => { body += x; }); q.on('end', () => {
        if (q.url.endsWith('/models')) { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify({ data: [{ id: 'made-up/large', context_length: 200000, capabilities: { vision: true } }, { id: 'made-up/small', context_length: 4000, capabilities: { vision: false } }] })); return; }
        asked.push(JSON.parse(body).messages); n++;
        s.writeHead(200, { 'content-type': 'text/event-stream' });
        const put = (delta, more = {}) => s.write(`data: ${JSON.stringify({ choices: [{ delta, ...more }] })}\n\n`);
        if (mode === 'hang') { return; }
        if (mode === 'cut') { put({ content: 'The river runs a long way down to the' }); put({}, { finish_reason: 'length' }); } else if (mode === 'rest') { for (const c of 'The river runs a long way down to the sea.') put({ content: c }); } else put({ content: `Answer **${n}**.` });
        s.end('data: [DONE]\n\n');
    });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const pdf = stream => { const o = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'], x = []; let s = '%PDF-1.4\n'; o.forEach((b, i) => { x.push(s.length); s += `${i + 1} 0 obj\n${b}\nendobj\n`; }); const at = s.length; return `${s}xref\n0 6\n0000000000 65535 f \n${x.map(k => `${String(k).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`; };

const t = Date.now(), a = await launch({ name: NAME, keep: true });
try {
    const L = a.launcher;
    const until = async (fn, what, k = 80) => { for (let i = 0; i < k; i++) { if (await fn().catch(() => false)) return true; await sleep(100); } console.log(`   (never: ${what})`); return false; };
    await until(() => L.ev(`!!document.querySelector('#nav [data-page="addon-chat"]')`), 'nav'); await L.ev(`go('addon-chat')`);
    const F = await a.page('chat/index.html'), J = JSON.stringify;
    const click = s => F.ev(`document.querySelector(${J(s)}).click()`), type = (s, v) => F.ev(`{ const e = document.querySelector(${J(s)}); e.value = ${J(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }`), text = s => F.ev(`document.querySelector(${J(s)})?.textContent ?? null`);
    const shot = async name => { const r = await L.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.result.data, 'base64')); };
    const idle = () => until(() => F.ev(`document.querySelector('#btnSend').textContent === 'Send' && !document.querySelector('.wait')`), 'idle'), line = () => F.ev(`[...document.querySelectorAll('#log .me, #log .ai .body')].map(x => x.textContent.trim()).join(' | ')`);
    const say = async m => { await type('#text', m); await click('#btnSend'); await sleep(150); await idle(); };
    const model = async m => { await click('#btnModel'); await until(() => F.ev(`document.querySelectorAll('.model').length > 0`), 'models'); await type('#find', m); await click('.model .pick'); await until(async () => await text('#modelName') === m, m); };

    await until(() => F.ev(`!!document.querySelector('#btnFirst')`), 'first'); await click('#btnFirst'); await until(() => F.ev(`!document.querySelector('#formBack').hidden`), 'form');
    await type('#fService', 'custom'); await type('#fUrl', `http://127.0.0.1:${server.address().port}/v1`); await click('#btnSave'); await until(() => F.ev(`document.querySelectorAll('.model').length === 2`), 'models'); await type('#find', 'large'); await click('.model .pick'); await until(async () => await text('#modelName') === 'made-up/large', 'large');

    // versions
    await say('First question'); await say('Second question');
    check('two answers', await line() === 'First question | Answer 1. | Second question | Answer 2.', await line());
    await click('.ai:last-child [title="Answer again"]'); await sleep(150); await idle();
    check('answer again: a second version, 2 / 2', await line() === 'First question | Answer 1. | Second question | Answer 3.' && await text('.ai:last-child .versions') === '2 / 2', await line());
    await click('.ai:last-child [title="The version before"]'); check('back to the first version', await until(async () => await text('.ai:last-child .versions') === '1 / 2' && /Answer 2/.test(await line()), 'v1'));
    await F.ev(`document.querySelector('.mine [title="Edit"]').click()`); await shot('1-edit');
    await type('.mine.editing textarea', 'First question, in other words'); await F.ev(`document.querySelector('.mine.editing .primary').click()`); await sleep(200); await idle();
    check('an edited message starts anew from there', await line() === 'First question, in other words | Answer 4.' && asked.at(-1).length === 1, await line());
    await shot('2-versions');
    await click('.mine [title="The version before"]'); check('the old way is still whole', await until(async () => await line() === 'First question | Answer 1. | Second question | Answer 2.', 'old way'), await line());
    await F.ev(`document.querySelector('#text').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))`); check('arrow up edits my last message, Escape leaves it', await F.ev(`document.querySelector('.mine.editing textarea')?.value`) === 'Second question');
    await F.ev(`document.querySelector('.mine.editing textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); check('... unchanged', await line() === 'First question | Answer 1. | Second question | Answer 2.');
    mode = 'hang'; await click('.ai:last-child [title="Answer again"]'); await until(() => F.ev(`!!document.querySelector('.wait')`), 'wait'); await click('#btnSend'); await idle();
    check('stopped before its first word: the older answer is back', await until(async () => await line() === 'First question | Answer 1. | Second question | Answer 2.', 'back'), await line());
    await type('#text', 'Third'); await click('#btnSend'); await until(() => F.ev(`!!document.querySelector('.wait')`), 'wait'); await click('#btnSend'); await idle();
    check('a message without an answer has "Answer"', await until(() => F.ev(`!!document.querySelector('.mine:last-child .again')`), 'answer')); mode = 'cut'; await click('.mine:last-child .again'); await sleep(150); await idle();
    check('a cut-off answer says so and has "Continue"', /model's limit/.test(await text('.ai:last-child')) && await F.ev(`!!document.querySelector('.ai:last-child .more')`)); await shot('3-cut');
    mode = 'rest'; await click('.more'); await sleep(150); await idle();
    check('Continue: one answer, joined without a seam', await text('.ai:last-child .body p') === 'The river runs a long way down to the sea.' && !await F.ev(`!!document.querySelector('.more')`), await text('.ai:last-child .body'));
    mode = 'ok';

    // search
    await type('#search', 'heron water'); check('words of two messages: nothing', await until(async () => /Nothing found/.test(await text('#list')), 'none'));
    await type('#search', 'grey heron'); check('found in a chat of version 1.0.0', await until(async () => await text('.chat.found .near mark') === 'grey', 'found'), await text('#list')); await shot('4-search');
    await click('.chat.found .name'); await until(async () => /woodpecker/.test(await line()), 'old chat'); check('it opens at the words, marked', await F.ev(`CSS.highlights.get('found')?.size >= 2 && document.querySelector('#scroll').scrollTop < 300`), await F.ev(`CSS.highlights.get('found')?.size + ' ' + document.querySelector('#scroll').scrollTop + ' of ' + document.querySelector('#scroll').scrollHeight`)); await shot('5-found');
    await type('#search', 'other words'); await until(() => F.ev(`document.querySelectorAll('.chat.found').length === 1 && /words/.test(document.querySelector('.near')?.textContent)`), 'version'); await click('.chat.found .name'); check('found in another version: that version is shown', await until(async () => await line() === 'First question, in other words | Answer 4.', 'version shown'), await line());
    await F.ev(`{ const e = document.querySelector('#search'); e.focus(); e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }`); check('Escape: the list is back', await until(() => F.ev(`document.querySelectorAll('.chat').length === 2 && !document.querySelector('.found')`), 'list'));

    // instructions
    await click('#btnNew'); await until(() => F.ev(`!!document.querySelector('.empty')`), 'new'); await click('#btnInstr'); await type('#iAll', 'Answer briefly.'); await type('#iOne', 'You are a gardener.'); await shot('6-instructions'); await click('#btnInstr');
    await say('What grows here?'); check('instructions of both kinds go first', asked.at(-1)[0].role === 'system' && asked.at(-1)[0].content === 'Answer briefly.\n\nYou are a gardener.', J(asked.at(-1)[0]));
    await click('#btnNew'); await until(() => F.ev(`!!document.querySelector('.empty')`), 'new'); check('the next new chat has only the general ones', await F.ev(`(document.querySelector('#btnInstr').click(), document.querySelector('#iAll').value + '|' + document.querySelector('#iOne').value)`) === 'Answer briefly.|'); await type('#iAll', ''); await click('#btnInstr'); await sleep(100);

    // files
    const drop = list => F.ev(`(async () => { const d = new DataTransfer(); for (const [name, type, kind, body] of ${J(list)}) { let b = body; if (kind === 'canvas') { const c = document.createElement('canvas'); [c.width, c.height] = body; const x = c.getContext('2d'); x.fillStyle = '#3a7'; x.fillRect(0, 0, c.width, c.height); b = await new Promise(r => c.toBlob(r)); } if (kind === 'bytes') b = new Uint8Array(body); d.items.add(new File([b], name, { type })); } dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); })()`);
    await drop([['notes.md', '', 'text', '# Notes\nThe word is heron.'], ['big.png', 'image/png', 'canvas', [3000, 1500]], ['page.pdf', 'application/pdf', 'text', pdf('BT /F1 18 Tf 20 100 Td (The PDF says kingfisher) Tj ET')], ['x.zip', '', 'bytes', [80, 75, 3, 4, 0, 0, 1]], ['scan.pdf', 'application/pdf', 'text', pdf('0 0 10 10 re f')], ['old.txt', 'text/plain', 'bytes', [71, 114, 252, 223, 101]]]);
    check('files: text, picture and PDF are in, the others say why not', await until(async () => await F.ev(`document.querySelectorAll('#files .file').length`) === 4 && /x\.zip.*can't be read/.test(await text('#problem')) && /no text in "scan\.pdf"/.test(await text('#problem')), 'files', 150), `${await text('#files')} / ${await text('#problem')}`);
    await until(() => F.ev(`document.querySelector('#files img').naturalWidth > 0`), 'thumb'); await shot('7-files');
    await F.ev(`document.querySelector('.chat .name').click()`); await sleep(300); await click('#btnNew'); check('they wait in the new chat', await until(() => F.ev(`document.querySelectorAll('#files .file').length === 4`), 'kept'));
    await model('made-up/small'); check('a model without eyes says so', /takes no pictures/.test(await text('#filesNote'))); await type('#text', 'What do they say?'); await click('#btnSend'); await sleep(300); check('... and nothing is sent or lost', /takes no pictures/.test(await text('#problem')) && await F.ev(`document.querySelector('#text').value`) === 'What do they say?' && await F.ev(`document.querySelectorAll('#files .file').length`) === 4);
    await model('made-up/large'); await click('#btnSend'); await sleep(300); await idle();
    const c = asked.at(-1)[0].content, size = await (async () => { await F.ev(`{ window.seen = new Image(); window.seen.src = ${J(c[1]?.image_url?.url || '')}; 1 }`); await until(() => F.ev(`window.seen.complete`), 'decoded'); return F.ev(`window.seen.width + 'x' + window.seen.height`); })();
    check('the service gets all of it, the picture smaller', /heron[^]*kingfisher[^]*Grüße[^]*What do they say\?$/.test(c[0].text) && size === '1568x784' && c.length === 2, `${size} ${J(c[0].text).slice(0, 300)}`);
    check('the message shows them', await until(() => F.ev(`document.querySelectorAll('.mine .file').length === 4 && document.querySelector('.mine img').naturalWidth === 1568`), 'shown')); await shot('8-sent');
    await F.send('DOM.enable'); const doc = await F.send('DOM.getDocument', {}), node = await F.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#pickFile' }); fs.writeFileSync(path.join(DATA, 'picked.txt'), 'picked by hand'); await F.send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [path.join(DATA, 'picked.txt')] });
    check('the file button\'s way in', await until(() => F.ev(`document.querySelectorAll('#files .file').length === 1`), 'picked')); await click('#files .file button'); check('and taken out again', await until(() => F.ev(`document.querySelectorAll('#files .file').length === 0`), 'out'));

    // a long chat
    await model('made-up/small'); await click('#btnNew'); await until(() => F.ev(`!!document.querySelector('.empty')`), 'new'); for (let i = 1; i <= 5; i++) await say(`Part ${i}: ${'some words that take room '.repeat(110)}`);
    const sent = asked.at(-1); check('a long chat: the top is left out', sent.length < 9 && sent[0].role === 'user' && /^Part 5/.test(sent.at(-1).content), `${sent.length} messages`);
    check('and the line is where it begins', await F.ev(`document.querySelectorAll('.line').length === 1 && document.querySelector('.line').nextElementSibling.querySelector('.me').textContent.slice(0, 6)`) === sent[0].content.slice(0, 6), await text('.line')); await F.ev(`document.querySelector('.line').scrollIntoView({ block: 'center' })`); await shot('9-long');
    await type('#text', 'far too long '.repeat(2000)); await click('#btnSend'); await sleep(300); check('one message that can\'t fit is said, and stays in the box', /too long for the model/.test(await text('#problem')) && await F.ev(`document.querySelector('#text').value.length`) === 26000); await type('#text', '');

    await a.main.ev(`require('electron').BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('launcher.html')).setSize(820, 560)`); await sleep(500); await click('#btnInstr');
    check('nothing sticks out in the smallest window', await F.ev(`document.documentElement.scrollWidth <= innerWidth && ['#btnSend', '#btnInstr', '#instr', '#search'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && r.left >= 0; })`)); await shot('10-small');
    const errors = F.errors || []; check('no errors in the page', !errors.length, errors.join(' '));
} catch (e) { check(`stopped: ${e.message}`, false); } finally { await a.quit(); server.close(); }
console.log(`   (${Math.round((Date.now() - t) / 1000)} s)`);
finish();
