// The add-on Chat, third part (Batch 86): AI apps on this PC, the web for one message, tokens and price, saving as a file.
// A made-up AI service and a made-up web on this PC (ST_DESKTOP_WEB_URL); a tiny program stands for KoboldCpp (built with Windows' own csc).
//   node tests/app/chat86.mjs          (pictures go to ST_RUNS/b86)
import fs from 'fs';
import http from 'http';
import path from 'path';
import { execFileSync } from 'child_process';
import { launch, check, finish, sleep, RUNS, ROOT, TEST_SETTINGS, CLONE } from './lib.mjs';

const NAME = 'chat86-app', DATA = path.join(RUNS, NAME), SHOTS = path.join(RUNS, 'b86'), EXT = path.join(DATA, 'extensions/chat'), AI = path.join(DATA, 'ai'), PORT = 20386, J = JSON.stringify;
fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(path.join(AI, 'koboldcpp'), { recursive: true });
fs.cpSync(path.join(ROOT, 'addons/chat'), EXT, { recursive: true });
fs.writeFileSync(path.join(DATA, 'settings.json'), J({ ...TEST_SETTINGS, ...(CLONE ? { sillytavernPath: CLONE } : {}), desktopExtensions: { chat: true }, appsDir: AI, appOptions: { koboldcpp: { port: PORT, ctx: 4096, extra: '' } } }));
fs.writeFileSync(path.join(AI, 'k.cs'), `using System; using System.IO; using System.Net; using System.Net.Sockets; using System.Text; using System.Threading;
class K { static void Main(string[] a) { int port = 0; for (int i = 0; i + 1 < a.Length; i++) if (a[i] == "--port") port = int.Parse(a[i + 1]);
  var l = new TcpListener(IPAddress.Loopback, port); l.Start();
  for (;;) { var c = l.AcceptTcpClient(); new Thread(() => { try { using (c) { var s = c.GetStream(); var b = new byte[65536]; var t = ""; int len = -1, head = -1;
    for (;;) { int n = s.Read(b, 0, b.Length); if (n <= 0) break; t += Encoding.UTF8.GetString(b, 0, n); head = t.IndexOf("\\r\\n\\r\\n"); if (head < 0) continue; if (len < 0) { var m = System.Text.RegularExpressions.Regex.Match(t, "content-length: *(\\\\d+)", System.Text.RegularExpressions.RegexOptions.IgnoreCase); len = m.Success ? int.Parse(m.Groups[1].Value) : 0; } if (Encoding.UTF8.GetByteCount(t.Substring(head + 4)) >= len) break; }
    string type = "application/json", body = "{}"; if (t.StartsWith("GET /v1/models")) body = "{\\"data\\":[{\\"id\\":\\"koboldcpp/Tiny-1B\\"}]}"; if (t.StartsWith("POST /v1/chat")) { type = "text/event-stream"; body = "data: {\\"choices\\":[{\\"delta\\":{\\"content\\":\\"Hello from this PC.\\"}}]}\\n\\ndata: [DONE]\\n\\n"; }
    var o = Encoding.UTF8.GetBytes("HTTP/1.1 200 OK\\r\\nContent-Type: " + type + "\\r\\nContent-Length: " + Encoding.UTF8.GetByteCount(body) + "\\r\\nConnection: close\\r\\n\\r\\n" + body); s.Write(o, 0, o.Length); } } catch { } }).Start(); } } }`);
execFileSync('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', `/out:${path.join(AI, 'koboldcpp', 'koboldcpp.exe')}`, path.join(AI, 'k.cs')]);

const asked = []; let slow = 0;
const html = b => `<!doctype html><title>${b.t}</title><main><h1>${b.t}</h1><p>${b.p}</p></main>`;
const server = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x'), base = `http://127.0.0.1:${server.address().port}`, page = b => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(b); };
    if (u.pathname === '/search') return page(`<table>${[['/fox', 'Fox sleep explained'], ['/cub', 'Fox cubs and sleep']].map(([p, t]) => `<tr><td><a href="//duckduckgo.com/l/?uddg=${encodeURIComponent(base + p)}" class='result-link'>${t}</a></td></tr><tr><td class='result-snippet'>About fox sleep.</td></tr>`).join('')}</table>`);
    if (u.pathname === '/fox') return page(html({ t: 'Fox sleep explained', p: 'Foxes sleep about nine hours, mostly by day. '.repeat(20) }));
    if (u.pathname === '/cub') return page(html({ t: 'Fox cubs', p: 'Cubs sleep more than grown foxes. '.repeat(20) }));
    let body = ''; q.on('data', x => { body += x; }); q.on('end', async () => {
        if (q.url.endsWith('/models')) { s.writeHead(200, { 'content-type': 'application/json' }); s.end(J({ data: [{ id: 'made-up/large', context_length: 200000, pricing: { prompt: '0.000002', completion: '0.00001' } }] })); return; }
        const m = JSON.parse(body).messages; asked.push(m); s.writeHead(200, { 'content-type': 'text/event-stream' });
        const text = /search engine/.test(J(m)) ? 'fox sleep hours' : /<source number/.test(J(m)) ? 'Foxes sleep about **nine hours** [1], cubs more [1, 2]. Not a source: [9], `[1]`.' : 'Plain answer.';
        await sleep(slow); s.end(`data: ${J({ choices: [{ delta: { content: text } }] })}\n\ndata: ${J({ choices: [], usage: { prompt_tokens: 1000, completion_tokens: 200 } })}\n\ndata: [DONE]\n\n`);
    });
});
await new Promise(r => server.listen(0, '127.0.0.1', r)); process.env.ST_DESKTOP_WEB_URL = `http://127.0.0.1:${server.address().port}`;

const t = Date.now(), a = await launch({ name: NAME, keep: true });
try {
    const L = a.launcher;
    const until = async (fn, what, k = 100) => { for (let i = 0; i < k; i++) { if (await fn().catch(() => false)) return true; await sleep(100); } console.log(`   (never: ${what})`); return false; };
    await until(() => L.ev(`!!document.querySelector('#nav [data-page="addon-chat"]')`), 'nav'); await L.ev(`go('addon-chat')`);
    let F = await a.page('chat/index.html');
    const click = s => F.ev(`document.querySelector(${J(s)}).click()`), type = (s, v) => F.ev(`{ const e = document.querySelector(${J(s)}); e.value = ${J(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }`), text = s => F.ev(`document.querySelector(${J(s)})?.textContent ?? null`);
    const shot = async name => { const r = await L.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.result.data, 'base64')); };
    const idle = () => until(() => F.ev(`document.querySelector('#btnSend').textContent === 'Send' && !document.querySelector('.wait')`), 'idle', 300), say = async m => { await type('#text', m); await click('#btnSend'); await sleep(200); await idle(); };

    // an AI app
    check('nothing runs: the button to connect', await until(() => F.ev(`!!document.querySelector('#btnFirst')`), 'first'));
    await L.ev(`D.aiStart('koboldcpp').then(() => 1)`);
    check('an AI app that is started is there by itself, with its model', await until(async () => await text('#modelName') === 'koboldcpp/Tiny-1B' && /KoboldCpp/.test(await text('#serviceName')), 'kobold', 200), `${await text('#modelName')} / ${await text('#serviceName')}`);
    await say('Who are you?'); check('and it answers', await text('.ai .body') === 'Hello from this PC.'); await shot('1-local');
    check('no "Change" for it', await F.ev(`(document.querySelector('#btnModel').click(), document.querySelector('#btnConnEdit').hidden)`)); await sleep(300); await shot('2-local-models');
    await L.ev(`D.aiStop('koboldcpp').then(() => 1)`); check('stopped: gone', await until(async () => !/KoboldCpp/.test(await text('#serviceName')) || /not running/.test(await text('#serviceName')), 'gone'), await text('#serviceName'));

    // tokens and price
    await F.ev(`{ const e = document.querySelector('#conn'); e.value = '+'; e.dispatchEvent(new Event('change')); }`); await until(() => F.ev(`!document.querySelector('#formBack').hidden`), 'form'); check('an AI app isn\'t a service to fill in', !await F.ev(`!!document.querySelector('#fService option[value="app"]')`));
    await type('#fService', 'custom'); await type('#fUrl', `${process.env.ST_DESKTOP_WEB_URL}/v1`); await click('#btnSave'); await until(async () => await text('.model .id') === 'made-up/large', 'models'); check('the price stands in the list', /\$2 \/ \$10/.test(await text('.model .facts')), await text('.model .facts')); await click('.model .pick'); await until(async () => await text('#modelName') === 'made-up/large', 'large');
    await click('#btnNew'); await until(() => F.ev(`!!document.querySelector('.empty')`), 'new'); await say('Hello');
    check('tokens and price of the chat', await text('#used') === '1,200 tokens, $0.004', await text('#used'));

    // the web
    await click('#btnWeb'); check('the first time it asks', await F.ev(`!document.querySelector('#webAsk').hidden && document.querySelector('#btnWeb').getAttribute('aria-pressed') === 'false'`)); await shot('3-web-ask'); await click('#webYes'); await until(() => F.ev(`document.querySelector('#btnWeb').getAttribute('aria-pressed') === 'true'`), 'on');
    slow = 700; await type('#text', 'How long do foxes sleep?'); await click('#btnSend'); const steps = new Set(); for (let i = 0; i < 400 && !await F.ev(`!!document.querySelector('.sources')`); i++) { const w = await text('.wait'); if (w) { if (!steps.has(w) && /^Reading/.test(w)) await shot('4-web-step'); steps.add(w); } await sleep(40); } slow = 0; await idle();
    check('it says what it does', [...steps].some(s => s === 'Searching: fox sleep hours') && [...steps].some(s => /^Reading/.test(s)), [...steps].join(' | '));
    check('the model got the pages', /Foxes sleep about nine hours[^]*Cubs sleep more[^]*How long do foxes sleep\?$/.test(asked.at(-1).at(-1).content));
    check('numbers are links, others and code aren\'t', await F.ev(`[...document.querySelectorAll('.ai:last-child .cite')].map(x => x.textContent + new URL(x.href).pathname).join()`) === '[1]/fox,[1]/fox,[2]/cub' && /\[9\], \[1\]/.test(await text('.ai:last-child .body')), await text('.ai:last-child .body'));
    check('the sources below', await F.ev(`document.querySelectorAll('.sources a').length`) === 2 && await F.ev(`document.querySelector('#btnWeb').getAttribute('aria-pressed')`) === 'false'); await shot('5-web-answer');
    const n = asked.length; await say('Thanks'); check('the next message doesn\'t search', asked.length === n + 1);

    // another language: the page, the sidebar and the add-on's entry
    for (const [l, chat, send, find] of [['ja', 'チャット', '送信', 'チャットを検索'], ['id', 'Obrolan', 'Kirim', 'Cari obrolan'], ['ko', '채팅', '보내기', '채팅 검색'], ['zh-CN', '聊天', '发送', '搜索聊天'], ['zh-TW', '聊天', '傳送', '搜尋聊天'], ['en', 'Chat', 'Send', 'Search chats']]) {
        await L.ev(`D.setLanguage('${l}').then(() => 1)`).catch(() => {}); await sleep(1500); F = await a.page('chat/index.html').catch(() => F);
        const ok = await until(() => L.ev(`document.querySelector('#nav [data-page="addon-chat"]').textContent.trim() === ${J(chat)}`), `${l} sidebar`) && await until(async () => await text('#btnSend') === send && await F.ev(`document.querySelector('#search').placeholder`) === find, `${l} page`).catch(() => false);
        check(`language ${l}`, ok && await F.ev(`document.documentElement.scrollWidth <= innerWidth`)); await shot(`8-${l}`);
        if (l === 'ja') { await click('#btnModel'); await sleep(400); await shot('8-ja-models'); await click('#btnConnEdit'); await until(() => F.ev(`!document.querySelector('#formBack').hidden`), 'form'); await shot('8-ja-form'); await click('#btnCancel'); await click('#btnInstr'); await sleep(200); await shot('8-ja-instructions'); await click('#btnInstr'); check('its entry under Extensions', await L.ev(`await D.extList().then(r => JSON.stringify(r).includes('チャット'))`)); }
    }

    await until(() => F.ev(`[...document.querySelectorAll('.chat .name')].some(b => b.textContent === 'Hello' && (b.click(), true))`), 'the chat again'); await until(() => F.ev(`!!document.querySelector('.chat.on')`), 'shown');

    // a file
    const out = path.join(DATA, 'saved.md'); await a.main.ev(`{ const { dialog } = require('electron'); dialog.showSaveDialog = async (_w, o) => { globalThis.asked86 = (o || _w).defaultPath; return { canceled: false, filePath: ${J(out)} }; }; 1 }`);
    await F.ev(`document.querySelector('.chat.on [title="Save as a file"]').click()`); check('saved as Markdown', await until(async () => /Saved as saved\.md/.test(await text('#toastText')) && fs.existsSync(out), 'saved') && /^# Hello[^]*## You\n\nHow long do foxes sleep\?[^]*## made-up\/large[^]*1\. \[Fox sleep explained\]\(http/.test(fs.readFileSync(out, 'utf8')) && /Hello\.md$/.test(await a.main.ev(`globalThis.asked86`))); await shot('6-saved');
    await a.main.ev(`require('electron').BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('launcher.html')).setSize(820, 560)`); await sleep(500);
    check('nothing sticks out in the smallest window', await F.ev(`document.documentElement.scrollWidth <= innerWidth && ['#btnSend', '#btnWeb', '#btnInstr', '#btnFile'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && r.width > 20; })`)); await shot('7-small');
} catch (e) { check(`stopped: ${e.message}`, false); } finally { await a.launcher.ev(`D.aiStop('koboldcpp').then(() => 1)`).catch(() => {}); await a.quit(); server.close(); }
console.log(`   (${Math.round((Date.now() - t) / 1000)} s)`);
finish();
