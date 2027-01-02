// The seat test with agents from a command line, one after the other: each gets a fresh app, the same seven messages, and no notes about this project.
//   node tests/seat/agents.mjs --out <folder> --start "<command that starts run.mjs with --seat {seat}>" claude:claude-opus-5-6:high claude:claude-haiku-5-5:medium agy:gemini-4-neon-high …
// Writes <out>/<name>/ (requests, replies, log.txt), <out>/<name>.report.md and a line for each in <out>/table.md. See README.md, "The seat test".
import { spawn, execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const arg = n => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : ''; }, OUT = path.resolve(arg('out')), START = arg('start'), sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });
const PROMPT = (SEAT, dir) => fs.readFileSync(new URL('./prompt.md', import.meta.url), 'utf8').replaceAll('{SEAT}', `node ${SEAT} ${dir}`.replace(/\\/g, '/')).replaceAll('{HOME}', path.dirname(SEAT).replace(/\\/g, '/'));
const run = (cmd, args, o) => new Promise(done => { const p = spawn(cmd, args, { ...o, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); let out = '', err = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; }); p.on('close', code => done({ code, out, err })); p.on('error', e => done({ code: -1, out, err: e.message })); p.stdin.end(o.input || ''); });
const specs = process.argv.slice(2).filter(a => /^(claude|agy):/.test(a));
for (const spec of specs) {
    const [kind, model, effort = ''] = spec.split(':'), name = `${model}${effort ? `-${effort}` : ''}`, dir = path.join(OUT, name), log = path.join(dir, 'log.txt'), read = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : ''), home = path.join(OUT, `home-${name}`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(home, { recursive: true }); const SEAT = path.join(home, 'seat.mjs'); fs.copyFileSync(fileURLToPath(new URL('./seat.mjs', import.meta.url)), SEAT); /* (a copy on its own: nothing of the project is near it) */ console.log(`== ${name}`);
    execFileSync(START.replaceAll('{seat}', dir), { shell: true, stdio: 'ignore' });
    for (let i = 0; i < 300 && !fs.existsSync(path.join(dir, 'now')) && !/BROKE OFF/.test(read()); i++) await sleep(1000);
    if (!fs.existsSync(path.join(dir, 'now'))) { console.log(`  the app didn't get ready: ${read().slice(-400)}`); continue; }
    const t0 = Date.now(), env = { ...process.env, BASH_DEFAULT_TIMEOUT_MS: '600000', BASH_MAX_TIMEOUT_MS: '600000', BASH_MAX_OUTPUT_LENGTH: '150000' }; for (const k of Object.keys(env)) if (/^CLAUDE(CODE)?(_|$)/.test(k)) delete env[k]; // (not the settings of the session that runs this)
    const ask = (text, again) => (kind === 'claude'
        ? run('claude', ['-p', '--safe-mode', '--model', model, ...(effort ? ['--effort', effort] : []), ...(again ? ['--resume', again] : []), '--tools', 'Bash,Read,Write', '--permission-mode', 'acceptEdits', '--allowedTools', `Bash(node ${SEAT.replace(/\\/g, '/')}:*)`, '--output-format', 'json'], { cwd: home, env, input: text })
        : run('agy', ['--print', text, '--add-dir', dir, '--model', model, '--output-format', 'json', ...(again ? ['--conversation', again] : ['--new-project']), '--disable-slash-commands', ...(arg('agy-settings') ? ['--settings', arg('agy-settings')] : [])], { cwd: home, env }));
    let r = await ask(PROMPT(SEAT, dir)), nudges = 0;
    // (some end their turn with an answer for the user instead of sending it)
    for (; nudges < 8 && !fs.existsSync(path.join(dir, 'over')); nudges++) { let id = ''; try { const o = JSON.parse(r.out); id = o.session_id || o.conversation_id; } catch { /* none */ } if (!id) break; console.log(`  (it stopped too early: sent on, ${nudges + 1})`); r = await ask('The job is not over. What you write here reaches nobody: send your answer with the "reply" command, then run "next" again, and go on until it prints THE JOB IS OVER. Then give your report.', id); }
    let j = null; try { j = JSON.parse(r.out); } catch { /* as it is */ }
    fs.writeFileSync(path.join(OUT, `${name}.raw.txt`), `${r.out}\n${r.err}`); fs.writeFileSync(path.join(OUT, `${name}.report.md`), String(j?.result ?? j?.response ?? j?.text ?? r.out));
    for (let i = 0; i < 60 && !/^OVER$/m.test(read()); i++) await sleep(1000);
    const over = /^OVER$/m.test(read()), t = read(), score = /(\d+ of \d+); (\d+) requests, (\d+k) tokens/.exec(t), used = j?.modelUsage ? Object.keys(j.modelUsage).join(', ') : j?.model || `${model}, as asked`;
    if (!over) fs.writeFileSync(path.join(dir, 'stop'), '1'); // (run.mjs ends by itself then)
    const line = `| ${name} | ${used} | ${score ? score[1] : `stopped at message ${(t.match(/^#\d+/gm) || []).at(-1) || '-'}`} | ${score?.[2] || fs.readdirSync(dir).filter(f => /\.reply\.json$/.test(f)).length} | ${score?.[3] || '-'} | ${Math.round((Date.now() - t0) / 60000)} min | ${(t.match(/^ {2}REFUSED/gm) || []).length} refused, ${(t.match(/NOT APPLIED/g) || []).length} not applied${nudges ? `, sent on ${nudges} times` : ''} | ${[...t.matchAll(/^NO {2}(.*)$/gm)].map(m => m[1].trim()).join('; ') || '-'} |`;
    const table = path.join(OUT, 'table.md'); if (!fs.existsSync(table)) fs.writeFileSync(table, '| Agent | Who really answered | Checks | Requests | Tokens sent | Time | Went wrong | Not so at the end |\n|---|---|---|---|---|---|---|---|\n');
    fs.appendFileSync(table, `${line}\n`); console.log(line); if (!over) await sleep(20000);
}
