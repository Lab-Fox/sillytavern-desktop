// A stand-in for an AI provider: an OpenAI-compatible server on localhost that
// answers with scripted replies and records what it was sent. Tests use it so
// nothing ever reaches a real provider.
//   const m = await start({ port: 20130 });
//   m.reply({ text: 'Hello there', chunks: 3, delayMs: 50 });  // next request
//   m.reply({ think: 'Hm.', text: 'Hello' });                  // thinking first (reasoning_content)
//   m.reply({ text: 'Reading.', calls: [{ name: 'read_card', args: { avatar: 'k.png' } }] });  // tool calls, in pieces
//   m.reply({ status: 500, error: 'boom' });
//   m.reply({ text: 'Hello there', chunks: 4, drop: 2 });    // the connection breaks after two pieces
//   m.requests  → [{ body, headers, closedEarly }]
//   m.models.list = [...]                                    // what GET /models answers; m.models.asked: the headers it came with
import http from 'http';

export async function start({ port = 20130 } = {}) {
    const script = [];
    const requests = [], models = { list: [{ id: 'fake-model', object: 'model' }], asked: [] };
    const server = http.createServer(async (req, res) => {
        if (req.method === 'GET' && /\/models$/.test(req.url)) {
            models.asked.push(req.headers);
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ object: 'list', data: models.list }));
            return;
        }
        if (req.method !== 'POST' || !/\/chat\/completions$/.test(req.url)) { res.writeHead(404); res.end(); return; }
        let raw = '';
        for await (const c of req) raw += c;
        let body = {};
        try { body = JSON.parse(raw); } catch { /* recorded as is */ }
        const entry = { body, headers: req.headers, closedEarly: false };
        requests.push(entry);
        const next = script.shift() || { text: 'OK' };
        if (next.status) {
            res.writeHead(next.status, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: { message: next.error || 'error' } }));
            return;
        }
        const text = String(next.text ?? ''), calls = (next.calls || []).map((c, i) => ({ index: i, id: `call_${requests.length}_${i}`, type: 'function', function: { name: c.name, arguments: typeof c.args === 'string' ? c.args : JSON.stringify(c.args || {}) } }));
        if (!body.stream) {
            await new Promise(r => setTimeout(r, next.delayMs || 0));
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ id: 'fake', object: 'chat.completion', model: 'fake-model', choices: [{ index: 0, message: { role: 'assistant', content: text, ...(next.think ? { reasoning_content: next.think } : {}), ...(calls.length ? { tool_calls: calls } : {}) }, finish_reason: calls.length ? 'tool_calls' : 'stop' }] }));
            return;
        }
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
        let gone = false;
        res.on('close', () => { if (!res.writableFinished) { gone = true; entry.closedEarly = true; } });
        const n = Math.max(1, next.chunks || 1), think = String(next.think || ''), some = Math.ceil(think.length / n);
        for (let i = 0; think && i < n && !gone; i++) {
            res.write(`data: ${JSON.stringify({ id: 'fake', object: 'chat.completion.chunk', model: 'fake-model', choices: [{ index: 0, delta: { reasoning_content: think.slice(i * some, (i + 1) * some) }, finish_reason: null }] })}\n\n`);
            await new Promise(r => setTimeout(r, next.delayMs || 0));
        }
        const size = Math.ceil(text.length / n);
        for (let i = 0; i < n && !gone; i++) {
            if (next.drop && i >= next.drop) { res.destroy(); return; }
            const part = text.slice(i * size, (i + 1) * size);
            res.write(`data: ${JSON.stringify({ id: 'fake', object: 'chat.completion.chunk', model: 'fake-model', choices: [{ index: 0, delta: { content: part }, finish_reason: null }] })}\n\n`);
            await new Promise(r => setTimeout(r, next.delayMs || 0));
        }
        // (all of them begin, then their arguments come in turns)
        const piece = async tool_calls => { res.write(`data: ${JSON.stringify({ id: 'fake', object: 'chat.completion.chunk', model: 'fake-model', choices: [{ index: 0, delta: { tool_calls }, finish_reason: null }] })}\n\n`); await new Promise(r => setTimeout(r, next.delayMs || 0)); };
        for (const c of calls) await piece([{ ...c, function: { name: c.function.name, arguments: '' } }]);
        for (let k = 0; k < 3 && !gone; k++) for (const c of calls) { const a = c.function.arguments, s = Math.ceil(a.length / 3); if (a.slice(k * s, (k + 1) * s)) await piece([{ index: c.index, function: { arguments: a.slice(k * s, (k + 1) * s) } }]); }
        if (gone) return;
        res.write(`data: ${JSON.stringify({ id: 'fake', object: 'chat.completion.chunk', model: 'fake-model', choices: [{ index: 0, delta: {}, finish_reason: calls.length ? 'tool_calls' : next.finish || 'stop' }], usage: next.usage })}\n\n`);
        res.end('data: [DONE]\n\n');
    });
    await new Promise(r => server.listen(port, '127.0.0.1', r));
    return {
        url: `http://127.0.0.1:${port}/v1`,
        requests, models,
        reply: item => { script.push(item); },
        close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }),
    };
}
