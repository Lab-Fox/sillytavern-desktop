// Makes a long SillyTavern chat out of random words, for speed tests.
//   node tests\perf\make-chat.mjs --out <file.jsonl> --messages 1000 --min 300 --max 1000 --user Bench --char "Bench 1000" --seed 1
// Each message has a random length between --min and --max tokens (about 4.2 characters a token).
// The same seed makes the same chat. Never point it at a real SillyTavern's data.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const WORDS = `the a and but then with from into over under again never always harbor lantern river window candle winter
morning evening garden letter stone bridge forest captain sister brother kitchen market shadow silver golden broken quiet
gentle sudden distant heavy narrow hollow crimson velvet whisper murmur answer question remember forget travel wander gather
follow carry open close listen breathe tremble laugh smile frown glance reach lean turn walk wait hold drop lift throw catch
story village mountain valley ocean island storm thunder rain snow summer autumn spring coffee bread butter honey apple
table chair mirror blanket pillow staircase corridor library museum station platform carriage engine whistle signal compass
map journal pocket button ribbon jacket scarf boots hat glove ring key lock door gate fence wall roof chimney smoke ember
flame spark ash dust sand clay iron copper wood oak pine willow rose ivy moss fern sparrow raven fox wolf horse hound cat
river-side half-forgotten candle-lit ever-changing because although while until before after during between beyond against
she he they we you it her his their our your its is was were had has have will would could should might must can do did`.split(/\s+/);

// mulberry32: small and the same everywhere
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function text(tokens, rnd) {
    const want = Math.round(tokens * 4.2), out = [];
    const word = () => WORDS[Math.floor(rnd() * WORDS.length)], sentence = () => { const n = 5 + Math.floor(rnd() * 14), s = Array.from({ length: n }, word).join(' '); return s[0].toUpperCase() + s.slice(1) + '.'; };
    for (let length = 0; length < want;) {
        // the way roleplay messages look: *actions*, "speech", plain text, now and then a list or code
        const kind = rnd(), body = Array.from({ length: 1 + Math.floor(rnd() * 4) }, sentence).join(' ');
        const p = kind < 0.35 ? `*${body}*` : kind < 0.65 ? `"${body}" *${sentence()}*` : kind < 0.95 ? body : kind < 0.98 ? `- ${sentence()}\n- ${sentence()}` : `\`\`\`\n${sentence()}\n\`\`\``;
        out.push(p);
        length += p.length + 2;
    }
    return out.join('\n\n');
}

export function chat({ messages = 1000, min = 300, max = 1000, user = 'Bench', char = 'Bench card', seed = 1, swipes = 0 } = {}) {
    const rnd = random(seed), start = Date.UTC(2026, 0, 1), lines = [{ chat_metadata: {}, user_name: 'unused', character_name: 'unused' }];
    for (let i = 0; i < messages; i++) {
        const is_user = i % 2 === 1, mes = text(min + Math.floor(rnd() * (max - min + 1)), rnd), send_date = new Date(start + i * 60000).toISOString();
        const m = { name: is_user ? user : char, is_user, is_system: false, send_date, mes, extra: {} };
        if (!is_user) { const all = [mes, ...Array.from({ length: swipes }, () => text(min + Math.floor(rnd() * (max - min + 1)), rnd))]; Object.assign(m, { swipes: all, swipe_id: 0, swipe_info: all.map(() => ({ send_date, extra: {} })) }); }
        lines.push(m);
    }
    return lines.map(x => JSON.stringify(x)).join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
    const out = path.resolve(arg('out', 'bench.jsonl'));
    // Refuse a real SillyTavern install store wherever it lives: its folder or
    // a parent has config.yaml, or the path goes through a chats folder.
    const inInstall = p => {
        if (/(^|[\\/])chats([\\/]|$)/i.test(p)) return true;
        let dir = path.dirname(p);
        for (let i = 0; i < 8; i++) {
            if (fs.existsSync(path.join(dir, 'config.yaml'))) return true;
            const up = path.dirname(dir);
            if (up === dir) break;
            dir = up;
        }
        return false;
    };
    if (/SillyTavern-Launcher[\\/]SillyTavern/i.test(out) || inInstall(out)) {
        console.log('That is a real SillyTavern: use a throwaway copy.');
        process.exit(1);
    }
    const made = chat({ messages: +arg('messages', 1000), min: +arg('min', 300), max: +arg('max', 1000), user: arg('user', 'Bench'), char: arg('char', 'Bench card'), seed: +arg('seed', 1), swipes: +arg('swipes', 0) });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, made);
    console.log(`${out}: ${(made.length / 1048576).toFixed(1)} MB`);
}
