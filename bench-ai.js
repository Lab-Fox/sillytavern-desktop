// bench-ai.js — the made-up AI of the test SillyTavern (bench.js): an OpenAI-compatible server on this PC only. It never asks a real
// one: its replies are written here, one after the other, with what replies of real models have in them (thinking, code, a list,
// a long one), so an extension meets all of it.
import http from 'http';

const REPLIES = [
    { think: 'They came in from the rain. I should offer them a seat first.', text: '*The keeper looks up from the lamp and wipes the oil from her hands.* "You walked here? In this weather?" *She pulls a chair closer to the stove.* "Sit. The kettle is still warm."' },
    { text: '"There are three ways across," *she says, and counts them on her fingers.*\n\n1. The ferry, if the captain is sober.\n2. The old bridge, if you trust it.\n3. The ice, in two months.' },
    { think: 'A longer answer this time. Describe the storm, then end on the light.', text: Array.from({ length: 6 }, (_, i) => `The wind turns for the ${['first', 'second', 'third', 'fourth', 'fifth', 'last'][i]} time tonight. *She counts the seconds between the flash and the thunder, and writes the number into the book beside the lamp.* "Closer," she says. "It always comes closer before it leaves."`).join('\n\n') },
    { text: 'The note on the door has only this on it:\n\n```\nLAMP 2 OUT\nBACK BEFORE DARK\n```\n\n*Her handwriting is **very** neat.*' },
];

// asked(body): told of each request before its answer
export async function start(port, { asked = null } = {}) {
    let n = 0;
    const seen = [], next = []; // (next: answers a test asked for, used first)
    const server = http.createServer(async (req, res) => {
        const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
        if (req.method === 'GET' && /\/models$/.test(req.url)) return json(200, { object: 'list', data: [{ id: 'made-up', object: 'model' }] });
        if (req.method !== 'POST' || !/\/chat\/completions$/.test(req.url)) return json(404, {});
        let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20e6) return json(413, {}); }
        let body = {}; try { body = JSON.parse(raw); } catch { return json(400, { error: { message: 'That is no JSON.' } }); }
        seen.push({ at: Date.now(), messages: body.messages?.length || 0, text: (body.messages || []).map(m => `${m.role}: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`).join('\n').slice(-20000) }); if (seen.length > 50) seen.shift();
        await asked?.(body);
        // (an answer a test asked for: text, or { text, thinking, error: a status, after: ms })
        const want = next.length ? next.shift() : null; if (want?.after) await new Promise(x => setTimeout(x, Math.min(20000, Number(want.after) || 0)));
        if (want?.error) return json(Math.min(599, Math.max(400, Number(want.error) || 500)), { error: { message: String(want.text || 'The made-up AI was told to fail.') } });
        const r = want !== null ? (typeof want === 'string' ? { text: want } : { text: String(want.text ?? ''), think: want.thinking ? String(want.thinking) : '' }) : REPLIES[n++ % REPLIES.length], base = { id: `made-up-${n}`, model: 'made-up', created: Math.floor(Date.now() / 1000) };
        if (!body.stream) return json(200, { ...base, object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: r.text, ...(r.think ? { reasoning_content: r.think } : {}) }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } });
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        let gone = false; res.on('close', () => { gone = true; });
        const send = (delta, end = null) => res.write(`data: ${JSON.stringify({ ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: end }] })}\n\n`);
        for (const [key, text] of [['reasoning_content', r.think || ''], ['content', r.text]]) for (let i = 0; i < text.length && !gone; i += 40) { send({ [key]: text.slice(i, i + 40) }); await new Promise(x => setTimeout(x, 15)); }
        if (!gone) { send({}, 'stop'); res.end('data: [DONE]\n\n'); }
    });
    await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
    return { url: `http://127.0.0.1:${port}/v1`, seen, next, close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }) };
}
