// Sums up the notes of the recorder (recorder.js, Batch D1) for whoever works on the app.
//   node tools/recorder-report.mjs <folder "recorder" of the app's data> [--days 3] [--marks]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mid = l => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0, plus = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
const code = s => `${s.file || '?'}${s.fn ? ` ${s.fn}` : ''}${s.line ? `:${s.line}` : s.pos ? ` @${s.pos}` : ''}`;
const when = t => new Date(t).toLocaleString('sv-SE').slice(0, 16);

// notes: the parsed lines, in order. → plain data, so a test can look at it
export function sumUp(notes) {
    const slow = new Map(), work = new Map(), errors = new Map(), cons = new Map(), notices = new Map(), gone = new Map(), cut = new Map(), all = new Map(), stuck = [], crashes = [], marks = [], starts = [], blocks = [];
    for (const n of notes) {
        if (n.k === 'click') { plus(slow, n.at, n); for (const s of n.scripts || []) work.set(code(s), (work.get(code(s)) || 0) + (s.ms || 0)); }
        if (n.k === 'error') { const k = `${n.name}: ${n.says || ''}  ${(n.stack || []).slice(0, 2).map(code).join(' < ')}`; errors.set(k, Math.max((errors.get(k) || 0) + 1, n.times || 1)); }
        if (n.k === 'console') { const k = code(n); cons.set(k, Math.max((cons.get(k) || 0) + 1, n.times || 1)); }
        if (n.k === 'notice') notices.set(`${n.type} ${n.id}`, (notices.get(`${n.type} ${n.id}`) || 0) + 1);
        if (n.k === 'gone') gone.set(n.at, (gone.get(n.at) || 0) + 1);
        if (n.k === 'cut') for (const w of n.what || []) { const k = `${n.in}: ${w.at} ${w.how}${w.px ? ` ${w.px} px` : ''}`; cut.set(k, (cut.get(k) || 0) + 1); }
        if (n.k === 'sum') for (const [at, [c, m, w]] of Object.entries(n.clicks || {})) { const h = all.get(at) || { n: 0, mids: [], worst: 0 }; h.n += c; h.mids.push(m); h.worst = Math.max(h.worst, w); all.set(at, h); }
        if (n.k === 'stuck') stuck.push(n);
        if (n.k === 'crash') crashes.push(n); if (n.k === 'mark') marks.push(n); if (n.k === 'start') starts.push(n); if (n.k === 'block') { blocks.push(n); for (const s of n.scripts || []) work.set(code(s), (work.get(code(s)) || 0) + (s.ms || 0)); }
    }
    const down = m => [...m].sort((x, y) => y[1] - x[1]);
    return {
        starts, stuck, crashes, marks, blocks: { n: blocks.length, worst: Math.max(0, ...blocks.map(b => b.ms || 0)) }, errors: down(errors), console: down(cons), notices: down(notices), gone: down(gone), cut: down(cut), work: down(work).slice(0, 15),
        slow: [...slow].map(([at, l]) => ({ at, n: l.length, ms: mid(l.map(x => x.ms || 0)), late: mid(l.map(x => x.late || 0)), worst: Math.max(...l.map(x => Math.max(x.ms || 0, x.late || 0))), style: mid(l.map(x => x.style || 0)) })).sort((x, y) => y.n * (y.ms + y.late) - x.n * (x.ms + x.late)),
        clicks: [...all].map(([at, h]) => ({ at, n: h.n, ms: mid(h.mids), worst: h.worst })).sort((x, y) => y.n - x.n),
    };
}
export function read(dir, days = 14) {
    const files = fs.readdirSync(dir).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort().slice(-days);
    return { files, notes: files.flatMap(f => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } })) }; // (a line that was cut off in a crash)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const dir = process.argv[2], at = process.argv.indexOf('--days'), marksOnly = process.argv.includes('--marks');
    if (!dir || !fs.existsSync(dir)) { console.log('node tools/recorder-report.mjs <folder "recorder"> [--days 3] [--marks]'); process.exit(1); }
    const { files, notes } = read(dir, at > 0 ? Number(process.argv[at + 1]) : 14), r = sumUp(notes), list = (head, l, line) => { if (l.length) console.log(`\n${head}\n${l.map(x => `  ${line(x)}`).join('\n')}`); };
    const formatMark = m => {
        const areaText = Array.isArray(m.areas) && m.areas.length
            ? m.areas.map(a => `${a.picture || 'area'}${Array.isArray(a.rect) ? ` [${a.rect[0]},${a.rect[1]} ${a.rect[2]}x${a.rect[3]}]` : ''}`).join(', ')
            : (m.picture || '');
        const under = (m.areas || []).flatMap((a, i) => [a.at && `area ${i + 1}: ${a.at}`, ...(a.marks || []).filter(x => x.at || x.text).map(x => `${x.tool}${x.n ? ` ${x.n}` : ''}${x.text ? ` "${x.text}"` : ''}${x.at ? ` on ${x.at}` : ''}`)]).filter(Boolean).join('; ');
        const fromText = m.from ? `  from: ${m.from}` : '';
        const openText = (m.open || []).join(', ') || 'nothing';
        const beforeText = (m.before || []).slice(-10).map(b => `${b.at}${b.by === 'key' ? ' (key)' : ''} ${b.ms || 0}${b.late ? `+${b.late}` : ''} ms, ${Math.round((b.ago || 0) / 1000)} s ago`).join('; ');
        return `${when(m.t)}  ${m.kind ? `[${m.kind}] ` : ''}${m.follows ? `(goes with ${when(m.follows)}) ` : ''}"${m.word || ''}"${fromText}${areaText ? `  picture: ${areaText}` : ''}  open: ${openText}${under ? `\n      marked: ${under}` : ''}\n      before: ${beforeText}`;
    };
    console.log(`${notes.length} notes, ${files[0] || 'none'} to ${files.at(-1) || 'none'}`);
    if (marksOnly) {
        list('Something\'s wrong here (F8)', r.marks, formatMark);
        process.exit(0);
    }
    list('Started', r.starts.slice(-6), s => `${when(s.t)}  app ${s.app}, SillyTavern ${s.st}, ${s.size?.join('x')}, ${JSON.stringify(s.counts)}`);
    list('Something\'s wrong here (F8)', r.marks, formatMark);
    list('Crashes and hangs', r.crashes, c => `${when(c.t)}  ${c.why}`);
    list('The wheel turned and the chat stood still (the app moved it)', r.stuck, n => `${when(n.t)}  ${n.way} at ${n.top} of ${n.max}, the chat shows ${n.view}; ${n.turns} turns${n.bounced ? ', it moved and came back' : ''}; ${n.back ? `moved by us, but it WENT BACK (${n.by?.length ? `by ${n.by.join(', ')}` : 'by no script'})${n.rebuilt ? `, scroll box built anew: ${n.held ? 'it stays now' : 'NO help'}` : ''}${n.own ? `, the wheel is ours now: ${n.held ? 'it stays' : 'NO help'}` : ''}` : n.helped ? 'moved by us' : 'NOT moved by us either'}${n.seen === false ? ', page not visible' : ''}${n.focus === false ? ', another window has the focus' : ''}${n.resized ? `; the chat got another width ${Math.round(n.resized / 1000)} s ago` : ''}${n.tops?.length ? `; messages begin at ${n.tops.join(', ')}` : ''}\n      mouse on ${n.at}, message ${n.last ?? '?'} from the end${n.code ? ', in code' : ''}${n.inThoughts ? ', in the thoughts' : ''}; ${n.thoughts || 0} thoughts open; reply ended ${n.reply === undefined ? 'before the start' : `${Math.round(n.reply / 1000)} s ago`}, chat changed ${n.changed === undefined ? '-' : `${Math.round(n.changed / 1000)} s ago`}; a frame took ${n.frame} ms; boxes: ${(n.boxes || []).map(b => `${b.at} (room ${b.room ?? 0}${b.holds ? ', keeps the wheel' : ''})`).join(', ') || 'none'}`);
    list('Slow clicks (middle: until the picture, after it)', r.slow.slice(0, 20), s => `${String(s.n).padStart(4)} x ${s.at.padEnd(34)} ${s.ms} + ${s.late} ms, worst ${s.worst}, style ${s.style}`);
    list('Work behind slow moments, ms', r.work, w => `${String(Math.round(w[1])).padStart(6)}  ${w[0]}`);
    if (r.blocks.n) console.log(`\nBlocked without a click: ${r.blocks.n} times, worst ${r.blocks.worst} ms`);
    list('Errors', r.errors, e => `${String(e[1]).padStart(4)} x ${e[0]}`); list('Lines that write errors to the console', r.console.slice(0, 15), e => `${String(e[1]).padStart(4)} x ${e[0]}`);
    list('Went out of sight by their own click', r.gone, e => `${e[1]} x ${e[0]}`); list('Cut off or too narrow', r.cut.slice(0, 30), e => `${e[1]} x ${e[0]}`); list('Notices', r.notices, e => `${e[1]} x ${e[0]}`);
    list('Used most', r.clicks.slice(0, 15), c => `${String(c.n).padStart(5)} x ${c.at.padEnd(34)} ${c.ms} ms, worst ${c.worst}`);
}
