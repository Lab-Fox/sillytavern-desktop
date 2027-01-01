// The add-on Chat and add-on pages in the launcher (Batch 84), with a made-up AI service on this PC.
//   node tests/app/chat84.mjs          (pictures go to ST_RUNS/b84)
import fs from 'fs';
import http from 'http';
import path from 'path';
import { launch, check, finish, sleep, RUNS, ROOT, TEST_SETTINGS, CLONE } from './lib.mjs';

const NAME = 'chat84-app', DATA = path.join(RUNS, NAME), SHOTS = path.join(RUNS, 'b84'), KEY = 'sk-test-made-up-0042';
fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true });
fs.cpSync(path.join(ROOT, 'addons/chat'), path.join(DATA, 'extensions/chat'), { recursive: true });
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...TEST_SETTINGS, ...(CLONE ? { sillytavernPath: CLONE } : {}), desktopExtensions: { chat: true } }));

// ---- the service ----
const ANSWER = 'Open **PowerShell** in that folder:\n\n```powershell\nGet-ChildItem -File | Rename-Item -WhatIf\n```\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nSee [the guide](https://example.com/x), [bad](javascript:alert(1)) and ![pic](https://example.com/p.png). <img src=x onerror="window.hacked=1"><script>window.hacked=1</script>\n';
const asked = []; let mode = 'ok', hold = null;
const server = http.createServer((q, s) => {
    let body = ''; q.on('data', x => { body += x; }); q.on('end', async () => {
        asked.push({ url: q.url, auth: q.headers.authorization, body: body ? JSON.parse(body) : null });
        if (q.headers.authorization !== `Bearer ${KEY}`) { s.writeHead(401, { 'content-type': 'application/json' }); s.end('{"error":{"message":"no such key"}}'); return; }
        if (q.url.endsWith('/models')) { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify({ data: [{ id: 'made-up/large', context_length: 200000, subscription: { included: true } }, { id: 'made-up/small', context_length: 32000, subscription: { included: false } }, ...Array.from({ length: 150 }, (_, i) => ({ id: `other/model-${i}`, subscription: { included: true } }))] })); return; }
        if (mode === 'fail') { s.writeHead(429, { 'content-type': 'application/json' }); s.end('{"error":{"message":"slow down"}}'); return; }
        s.writeHead(200, { 'content-type': 'text/event-stream' });
        const put = delta => s.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
        put({ reasoning_content: 'They want a date in front. ' });
        if (mode === 'hold') { put({ content: 'First part. ' }); hold = () => { put({ content: 'Second part.' }); s.end('data: [DONE]\n\n'); }; return; }
        for (let i = 0; i < ANSWER.length; i += 7) { put({ content: ANSWER.slice(i, i + 7) }); await sleep(4); }
        s.end('data: [DONE]\n\n');
    });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${server.address().port}/v1`;

const t = Date.now(); let a = await launch({ name: NAME, keep: true });
try {
    let L = a.launcher;
    const until = async (fn, what, n = 80) => { for (let i = 0; i < n; i++) { if (await fn().catch(() => false)) return true; await sleep(100); } console.log(`   (never: ${what})`); return false; };
    check('"Chat" is in the sidebar, its page not loaded yet', await until(() => L.ev(`!!document.querySelector('#nav [data-page="addon-chat"]')`), 'nav') && !await L.ev(`!!document.querySelector('.addon-page iframe')`));
    await L.ev(`go('addon-chat')`);
    let F = await a.page('chat/index.html');
    const click = s => F.ev(`document.querySelector(${JSON.stringify(s)}).click()`), type = (s, v) => F.ev(`{ const e = document.querySelector(${JSON.stringify(s)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }`), text = s => F.ev(`document.querySelector(${JSON.stringify(s)})?.textContent ?? null`);
    const shot = async name => { const r = await L.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.result.data, 'base64')); };
    check('the console makes room, and comes back', await L.ev(`document.querySelector('#dock').classList.contains('closed')`) && await L.ev(`(go('home'), !document.querySelector('#dock').classList.contains('closed'))`) && await L.ev(`(go('addon-chat'), document.querySelector('#dock').classList.contains('closed'))`));
    check('first time: one button to connect', await until(() => F.ev(`!!document.querySelector('#btnFirst')`), 'first'));
    check('the page is sealed', await F.ev(`typeof require === 'undefined' && typeof window.desktop === 'undefined' && self.origin === 'null'`) && await F.ev(`await fetch('https://example.com').then(() => false, () => true)`) && await F.ev(`(() => { try { return !parent.document; } catch { return true; } })()`));
    check('it has the launcher\'s colours and font', await F.ev(`getComputedStyle(document.body).color`) === await L.ev(`getComputedStyle(document.body).color`) && await F.ev(`await document.fonts.ready.then(() => document.fonts.check('15px "Departure Mono"') && [...document.fonts].some(f => f.family.includes('Departure') && f.status === 'loaded'))`));
    await shot('1-first');

    await click('#btnFirst'); await until(() => F.ev(`!document.querySelector('#formBack').hidden`), 'form');
    await type('#fService', 'custom'); await type('#fUrl', URL_); await type('#fKey', 'new'); await type('#fNew', 'wrong-key-00001');
    await shot('2-form'); await click('#btnSave');
    check('a wrong key is said in plain words', await until(async () => /refused the key/.test(await text('#modelsNote')), '401'));
    await click('#btnConnEdit'); await until(() => F.ev(`!document.querySelector('#formBack').hidden`), 'form'); await type('#fKey', 'new'); await type('#fNew', KEY); await click('#btnSave');
    check('the models come, with what is known of them', await until(async () => (await F.ev(`document.querySelectorAll('.model').length`)) === 100, 'models') && /200k/.test(await text('#models')));
    await type('#find', 'up sma'); check('search by parts of the name', await F.ev(`[...document.querySelectorAll('.model .id')].map(x => x.textContent).join()`) === 'made-up/small');
    await F.ev(`document.querySelector('#sub').click()`); check('"only my subscription" hides the paid one', await F.ev(`document.querySelectorAll('.model').length`) === 0);
    await type('#find', 'large'); await F.ev(`document.querySelector('.model .star').click()`); await until(() => F.ev(`document.querySelector('.model .star').getAttribute('aria-pressed') === 'true'`), 'star');
    await type('#find', ''); await shot('3-models'); await type('#find', 'large'); await F.ev(`document.querySelector('.model .pick').click()`);
    check('a model is picked', await until(async () => await text('#modelName') === 'made-up/large', 'picked'));

    await type('#text', 'How do I put today\'s date in front of every file name?'); await click('#btnSend');
    check('the answer is complete', await until(() => F.ev(`!!document.querySelector('.ai .acts')`), 'answer', 150));
    check('marks become headings, lists, code, tables', await F.ev(`['strong', '.code pre code', 'ul li', 'table td'].every(s => document.querySelector('.ai .body ' + s)) && document.querySelector('.code .head span').textContent === 'powershell'`));
    check('nothing of it runs, loads or links elsewhere', await F.ev(`!window.hacked && !document.querySelector('.ai img, .ai script') && [...document.querySelectorAll('.ai a')].every(x => !x.hasAttribute('href') || /^https:/.test(x.getAttribute('href')))`));
    check('the thinking is folded', /^(Thought for|Thoughts)/.test(await text('.think summary')) && !await F.ev(`document.querySelector('.think').open`));
    await F.ev(`document.querySelector('.code .copy').click()`); await sleep(300);
    check('Copy takes the code alone', await a.main.ev(`require('electron').clipboard.readText()`) === 'Get-ChildItem -File | Rename-Item -WhatIf');
    await shot('4-answer');

    mode = 'hold'; await type('#text', 'And how do I undo it?'); await click('#btnSend');
    check('an answer comes in pieces, Send is Stop', await until(async () => /First part/.test(await text('.ai:last-child .body')), 'piece') && await text('#btnSend') === 'Stop');
    check('the service got the chat so far, without the thinking', (m => m.length === 3 && m[1].content === ANSWER)(asked.at(-1).body.messages));
    await L.ev(`go('home')`); await sleep(300); hold(); await sleep(400); await L.ev(`go('addon-chat')`);
    check('it goes on while another page is shown', await until(async () => await text('.ai:last-child .body') === 'First part. Second part.', 'second'));

    await type('#text', 'third'); await click('#btnSend'); await until(async () => await text('#btnSend') === 'Stop' && (await text('.ai:last-child .body')).trim() === 'First part.', 'piece'); await click('#btnSend');
    check('Stop keeps what is there', await until(async () => /Stopped/.test(await text('.ai:last-child')), 'stopped') && /First part/.test(await text('.ai:last-child .body')));
    mode = 'fail'; await type('#text', 'fourth'); await click('#btnSend');
    check('a limit is said, with "Try again"', await until(() => F.ev(`!!document.querySelector('.again')`), 'again') && /limit is used up.*slow down/.test(await text('.note.err'))); await shot('5-failed');
    mode = 'ok'; await click('.again'); check('it works the second time', await until(() => F.ev(`!document.querySelector('.note.err') && document.querySelectorAll('.ai').length === 4 && !!document.querySelector('.ai:last-child .acts')`), 'again ok', 150));

    await click('#btnNew'); await until(() => F.ev(`!!document.querySelector('.empty')`), 'new'); await type('#text', 'half a thought'); await sleep(900);
    await F.ev(`document.querySelector('.chat .name').click()`); await until(() => F.ev(`document.querySelectorAll('.me').length === 4`), 'old chat'); await click('#btnNew');
    check('what was being written is still there', await until(() => F.ev(`document.querySelector('#text').value === 'half a thought'`), 'draft'));
    await type('#text', 'Second chat'); await click('#btnSend'); await until(() => F.ev(`document.querySelectorAll('.chat').length === 2 && !!document.querySelector('.ai .acts')`), 'second chat', 150);
    await F.ev(`document.querySelector('.chat.on [title="Rename"]').click()`); await type('.chat input', 'Renamed'); await F.ev(`document.querySelector('.chat input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))`);
    check('rename', await until(async () => await text('.chat.on .name') === 'Renamed', 'rename'));
    await F.ev(`document.querySelector('.chat.on [title="Delete"]').click()`); const one = await until(() => F.ev(`document.querySelectorAll('.chat').length === 1`), 'delete'); await shot('6-deleted'); await click('#btnUndo');
    check('delete, and Undo', one && await until(() => F.ev(`document.querySelectorAll('.chat').length === 2 && document.querySelector('.chat.on .name').textContent === 'Renamed'`), 'undo'));

    // The narrowest window, and another theme
    await a.main.ev(`require('electron').BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('launcher.html')).setSize(820, 560)`); await sleep(500);
    check('nothing sticks out in the smallest window', await F.ev(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('#btnSend').getBoundingClientRect().bottom <= innerHeight && document.querySelector('#btnModel').getBoundingClientRect().right < innerWidth`)); await shot('7-small');
    check('the sidebar fits too', await L.ev(`document.querySelector('#nav .nav-end').getBoundingClientRect().bottom <= document.querySelector('.side-foot').getBoundingClientRect().top`));
    await L.ev(`document.documentElement.style.setProperty('--text', 'rgb(1, 2, 3)')`);
    check('another theme arrives while it is open', await until(async () => await F.ev(`getComputedStyle(document.body).color`) === 'rgb(1, 2, 3)', 'theme'));

    const files = []; const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(json|txt|log|jsonl)$/.test(f.name)) files.push(p); } }; walk(DATA);
    check('the key is in no file and not in the log', files.length > 3 && !files.some(f => fs.readFileSync(f, 'latin1').includes(KEY)) && !await L.ev(`JSON.stringify(state.logs).includes(${JSON.stringify(KEY)})`), `${files.length} files`);

    await L.ev(`location.reload()`); await sleep(2500);
    check('after a reload the page is back', await until(() => L.ev(`state.page === 'addon-chat' && !!document.querySelector('.addon-page.show iframe')`), 'back'));
    await a.main.ev(`globalThis.__ok = require('electron').dialog.showMessageBox; 'ok'`);
    await L.ev(`D.extSetEnabled('chat', false)`);
    check('turned off: gone from the launcher', await until(() => L.ev(`!document.querySelector('[data-page="addon-chat"]') && !document.querySelector('.addon-page') && state.page === 'home'`), 'off'));
} catch (e) { check(`stopped: ${e.message}`, false); } finally { await a.quit(); server.close(); }
console.log(`   (${Math.round((Date.now() - t) / 1000)} s)`);

// Chats are there after a new start
fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8')), desktopExtensions: { chat: true } }));
a = await launch({ name: NAME, keep: true });
try { await sleep(1500); await a.launcher.ev(`go('addon-chat')`); const F = await a.page('chat/index.html'); await sleep(800); check('after a new start the chats and the model are there', await F.ev(`document.querySelectorAll('.chat').length === 2 && document.querySelector('#modelName').textContent === 'made-up/large'`)); } catch (e) { check(`stopped: ${e.message}`, false); } finally { await a.quit(); }
finish();
