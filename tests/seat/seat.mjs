// The model's side of the seat test, for an agent that has never heard of Co-pilot. See README.md, "The seat test".
//   node seat.mjs <folder> next               waits for the next request and prints what is new in it
//   node seat.mjs <folder> reply <file.json>  (or "-": from standard input) answers it: { "text": "...", "calls": [{ "name": "...", "arguments": { ... } }] }
//                                             (a long text or code may stand in its own file: { "$file": "name.js" } as the value)
import fs from 'fs';
import path from 'path';
const [, , dir, what, file] = process.argv, at = n => path.join(dir, n), sleep = ms => new Promise(r => setTimeout(r, ms));
const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
if (what === 'next') {
    for (let i = 0; i < 1100; i++) {
        if (fs.existsSync(at('over'))) { console.log('THE JOB IS OVER. No more requests will come.'); process.exit(0); }
        const n = fs.existsSync(at('now')) ? Number(fs.readFileSync(at('now'), 'utf8')) : 0;
        if (n && !fs.existsSync(at(`${n}.reply.json`))) {
            const { messages, tools, max_tokens } = J(at(`${n}.request.json`)), seen = fs.existsSync(at('seen.json')) ? J(at('seen.json')) : { messages: [], tools: '' };
            const key = m => JSON.stringify(m); let same = 0; while (same < messages.length && key(messages[same]) === seen.messages[same]) same++;
            console.log(`=== REQUEST ${n}. At most ${max_tokens} tokens for the reply. ${messages.length} messages${same ? `; the first ${same} are exactly as in the request before and aren't printed again${same < seen.messages.length ? `. WHAT CAME AFTER THEM BEFORE IS GONE OR CHANGED: only what you see from here on is in front of you now` : ''}` : ''}.`);
            for (const [i, m] of messages.entries()) if (i >= same) console.log(`\n--- message ${i + 1}, ${m.role}${m.tool_call_id ? ` (result of ${m.tool_call_id})` : ''}\n${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}${m.tool_calls ? `\n[calls] ${JSON.stringify(m.tool_calls.map(c => ({ id: c.id, name: c.function.name, arguments: c.function.arguments })))}` : ''}`);
            const t = JSON.stringify(tools || []); console.log(t === seen.tools ? '\n(Your tools are the same as before.)' : `\n=== YOUR TOOLS\n${(tools || []).map(x => `${x.function.name}: ${x.function.description || ''}\n  ${JSON.stringify(x.function.parameters)}`).join('\n')}`);
            fs.writeFileSync(at('seen.json'), JSON.stringify({ messages: messages.map(key), tools: t })); process.exit(0);
        }
        await sleep(500);
    }
    console.log('Nothing yet. Run "next" again.'); process.exit(0);
}
if (what === 'reply') {
    const n = Number(fs.readFileSync(at('now'), 'utf8')), from = file === '-' ? process.cwd() : path.dirname(path.resolve(file));
    const fill = v => (Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? (typeof v.$file === 'string' && Object.keys(v).length === 1 ? fs.readFileSync(path.resolve(from, v.$file), 'utf8') : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))) : v);
    let r; try { r = fill(JSON.parse(fs.readFileSync(file === '-' ? 0 : file, 'utf8'))); } catch (e) { console.log(`That isn't valid JSON, nothing was sent: ${e.message}`); process.exit(1); }
    if (typeof r.text !== 'string' && !r.calls?.length) { console.log('It needs "text", "calls", or both.'); process.exit(1); }
    if (fs.existsSync(at(`${n}.reply.json`))) { console.log('That request was answered already. Run "next".'); process.exit(1); }
    { const was = at(`${n - 1}.reply.json`), now = JSON.stringify({ text: r.text || '', calls: (r.calls || []).map(c => ({ name: c.name, args: c.arguments ?? c.args ?? {} })) }); if (fs.existsSync(was) && fs.readFileSync(was, 'utf8') === now) { console.log('That is word for word the reply to the request before: nothing was sent. Write the new one first.'); process.exit(1); } }
    fs.writeFileSync(at(`${n}.reply.part`), JSON.stringify({ text: r.text || '', calls: (r.calls || []).map(c => ({ name: c.name, args: c.arguments ?? c.args ?? {} })) })); fs.renameSync(at(`${n}.reply.part`), at(`${n}.reply.json`));
    console.log(`Sent. Run "next".`); process.exit(0);
}
console.log('next, or reply <file.json>'); process.exit(1);
