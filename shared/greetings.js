// Pure greeting cleanup, diff preview, chat sync helper, and AI reply regex builder (Batch 45).
// No DOM or Node imports: bundled into SillyTavern pages via pagekit.js (window.__stDesktopGreetings)
// and imported directly by unit tests.

export const STORAGE_KEY = 'stdesk-greetings.style';

export const DEFAULT_OPTS = Object.freeze({
    stars: 'strip', // 'off' | 'strip' | 'wrap'
    quotes: false,
    bold: false,
    repair: false,
    extra: '',
});

const MAX_DIFF_TOKENS = 450;

export function cleanOpts(raw) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const stars = o.stars === 'wrap' ? 'wrap' : o.stars === 'off' ? 'off' : 'strip';
    return {
        stars,
        quotes: o.quotes === true,
        bold: o.bold === true,
        repair: o.repair === true,
        extra: typeof o.extra === 'string' ? o.extra.slice(0, 64) : '',
    };
}

export function hasAnyOption(raw) {
    const o = cleanOpts(raw);
    return o.stars !== 'off' || o.quotes || o.bold || o.repair || parseExtraSigns(o.extra).length > 0;
}

// Parses user-entered "Remove also:" signs (e.g. "~ `", "~, _", "---", "~`") into literal strings.
// Keeps repeated identical chars ("---", "~~") and words intact; splits glued mixed symbols ("~`").
export function parseExtraSigns(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return [];
    const seen = new Set();
    const out = [];
    const add = tok => {
        if (tok && !seen.has(tok)) {
            seen.add(tok);
            out.push(tok);
        }
    };
    for (const part of s.split(/[\s,]+/)) {
        if (!part) continue;
        const chars = [...part];
        if (chars.length === 1 || chars.every(c => c === chars[0]) || /^[\p{L}\p{N}]+$/u.test(part)) {
            add(part);
        } else {
            for (const c of chars) add(c);
        }
    }
    return out.sort((a, b) => b.length - a.length);
}

function makeSentinel(text) {
    let base = '\uE000STG';
    while (text.includes(base)) base += 'X';
    return base;
}

function splitCodeBlocks(text) {
    const re = /(^[ \t]*```[^\n]*\n[\s\S]*?(?:\n[ \t]*```[^\n]*|$))/gm;
    const chunks = [];
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
        if (m.index > last) chunks.push({ code: false, text: text.slice(last, m.index) });
        chunks.push({ code: true, text: m[0] });
        last = m.index + m[0].length;
    }
    if (last < text.length) chunks.push({ code: false, text: text.slice(last) });
    return chunks;
}

function isHorizontalRule(line) {
    return /^[ \t]*(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line);
}

function isHeadingOrHtml(line) {
    return /^[ \t]*#{1,6}[ \t]+/.test(line) || /^[ \t]*<[^>]+>[ \t]*$/.test(line);
}

function isNumberedList(line) {
    return /^[ \t]*\d+[.)][ \t]+/.test(line);
}

function isOtherBullet(line) {
    return /^[ \t]*[-+][ \t]+/.test(line);
}

// Removes or protects paired **...** spans (linear scan, avoids catastrophic backtracking).
function processDoubleStars(line, unwrap, protect) {
    const stars = [];
    for (let i = 0; i < line.length - 1; i++) {
        if (line[i] === '*' && line[i + 1] === '*') {
            if (line[i - 1] === '*' || line[i + 2] === '*') {
                // Skip runs of 3+ stars (handled separately for ***...***)
                while (i + 1 < line.length && line[i + 1] === '*') i++;
                continue;
            }
            stars.push(i);
            i++;
        }
    }
    if (stars.length < 2) return line;
    const pairs = [];
    let open = -1;
    for (const pos of stars) {
        const after = line[pos + 2] ?? '';
        const before = line[pos - 1] ?? '';
        if (open === -1) {
            if (after && !/\s/.test(after)) open = pos;
        } else {
            if (before && !/\s/.test(before)) {
                pairs.push([open, pos]);
                open = -1;
            } else if (after && !/\s/.test(after)) {
                open = pos;
            }
        }
    }
    if (!pairs.length) return line;
    let out = '';
    let cursor = 0;
    for (const [s, e] of pairs) {
        out += line.slice(cursor, s);
        const full = line.slice(s, e + 2);
        const inner = line.slice(s + 2, e);
        if (unwrap) out += inner;
        else out += protect(full);
        cursor = e + 2;
    }
    out += line.slice(cursor);
    return out;
}

// Handles paired ***...*** (bold + italic).
function processTripleStars(line, unwrapBold, protect) {
    const re = /\*\*\*(?!\s|\*)([^\n*](?:[^\n]*?[^\s*])?)\*\*\*(?!\*)/g;
    if (!unwrapBold) return line.replace(re, m => protect(m));
    return line.replace(re, (_, inner) => `*${inner}*`);
}

// Repairs mismatched **text* or *text** pairs on a line (after valid **text** has been protected).
function repairMismatchedStars(line) {
    let s = line;
    // **text* -> *text*
    s = s.replace(/(?<!\*)\*\*(?!\s|\*)([^\n*]*?[^\s*])\*(?!\*)/g, '*$1*');
    // *text** -> *text*
    s = s.replace(/(?<!\*)\*(?!\s|\*)([^\n*]*?[^\s*])\*\*(?!\*)/g, '*$1*');
    // Single-char variants: **a* or *a**
    s = s.replace(/(?<!\*)\*\*([^\s*])\*(?!\*)/g, '*$1*');
    s = s.replace(/(?<!\*)\*([^\s*])\*\*(?!\*)/g, '*$1*');
    return s;
}

// Finds single '*' indices that are not part of '**' runs.
function singleStarPositions(line) {
    const pos = [];
    for (let i = 0; i < line.length; i++) {
        if (line[i] !== '*') continue;
        if (line[i - 1] === '*' || line[i + 1] === '*') {
            while (i + 1 < line.length && line[i + 1] === '*') i++;
            continue;
        }
        pos.push(i);
    }
    return pos;
}

function isDialogueOpen(ch) {
    return ch === '"' || ch === '\u201C' || ch === '\u300C' || ch === '\u300E';
}

function isDialogueClose(ch) {
    return ch === '"' || ch === '\u201D' || ch === '\u300D' || ch === '\u300F';
}

// Finds whether a line has a bullet list prefix (* item).
// When repair is true and the line ends with an unescaped single '*' like "* He walks in.*",
// treats it as an italic line with an accidental space after the opening star.
function splitBulletPrefix(line, repair) {
    const m = /^([ \t]*\*[ \t]+)(.*)$/.exec(line);
    if (!m) return { prefix: '', body: line };
    const body = m[2];
    if (repair) {
        const trimmedBody = body.trimEnd();
        const pos = singleStarPositions(trimmedBody);
        if (pos.length === 1 && pos[0] === trimmedBody.length - 1 && trimmedBody.length >= 2) {
            return { prefix: '', body: `${m[1].replace(/\s+$/, '')}${body}` };
        }
    }
    return { prefix: m[1], body };
}

function repairInteriorSpaces(line) {
    // Only safe when single stars come in pairs (e.g. "* He smiles.*" or "*He smiles. *").
    const pos = singleStarPositions(line);
    if (pos.length < 2 || pos.length % 2 !== 0) return line;
    let out = '';
    let cursor = 0;
    for (let k = 0; k < pos.length; k += 2) {
        const s = pos[k];
        const e = pos[k + 1];
        const inner = line.slice(s + 1, e);
        const trimmed = inner.trim();
        if (!trimmed) continue;
        // Skip math-like spaced single star pair like "a * b * c"
        const sBefore = line[s - 1] ?? '';
        const eAfter = line[e + 1] ?? '';
        if (/\s/.test(sBefore) && /\s/.test(line[s + 1] ?? '') && /\s/.test(line[e - 1] ?? '') && /\s/.test(eAfter)) {
            continue;
        }
        out += line.slice(cursor, s);
        const lead = inner.slice(0, inner.length - inner.trimStart().length);
        const trail = inner.slice(inner.trimEnd().length);
        out += `${lead}*${trimmed}*${trail}`;
        cursor = e + 1;
    }
    if (cursor === 0) return line;
    out += line.slice(cursor);
    return out;
}

function protectMathStars(line, protect) {
    const pos = singleStarPositions(line);
    if (!pos.length) return line;
    const toProtect = new Set();
    for (const p of pos) {
        const prev = line[p - 1] ?? '';
        const next = line[p + 1] ?? '';
        if (prev && next && /\s/.test(prev) && /\s/.test(next)) {
            toProtect.add(p);
        }
    }
    if (!toProtect.size) return line;
    let out = '';
    for (let i = 0; i < line.length; i++) {
        out += toProtect.has(i) ? protect('*') : line[i];
    }
    return out;
}

// Repairs odd single '*' on a line. If stripMode is true, removes the stray star directly.
function repairOddStar(line, stripMode) {
    const pos = singleStarPositions(line);
    if (pos.length % 2 === 0) return line;

    // Identify the unpaired star by greedily matching well-formed open/close pairs.
    const matched = new Set();
    let openIdx = -1;
    for (let i = 0; i < pos.length; i++) {
        const p = pos[i];
        const before = line[p - 1] ?? '';
        const after = line[p + 1] ?? '';
        const canOpen = after && !/\s/.test(after);
        const canClose = before && !/\s/.test(before);
        if (openIdx === -1) {
            if (canOpen) openIdx = i;
        } else if (canClose) {
            matched.add(openIdx);
            matched.add(i);
            openIdx = -1;
        } else if (canOpen) {
            openIdx = i;
        }
    }
    let oddIdx = -1;
    for (let i = 0; i < pos.length; i++) {
        if (!matched.has(i)) { oddIdx = i; break; }
    }
    if (oddIdx === -1) oddIdx = pos.length - 1;
    const p = pos[oddIdx];

    if (stripMode) {
        return line.slice(0, p) + line.slice(p + 1);
    }

    const before = line[p - 1] ?? '';
    const after = line[p + 1] ?? '';
    const isClosing = (!after || /\s/.test(after) || isDialogueOpen(after)) && before && !/\s/.test(before);

    if (isClosing) {
        // Insert opening '*' at start of this narrative segment (after preceding dialogue close or line indent).
        let insertAt = line.length - line.trimStart().length;
        for (let i = p - 1; i >= insertAt; i--) {
            if (isDialogueClose(line[i])) {
                insertAt = i + 1;
                break;
            }
        }
        while (insertAt < p && /\s/.test(line[insertAt])) insertAt++;
        if (insertAt >= p) return line.slice(0, p) + line.slice(p + 1);
        return `${line.slice(0, insertAt)}*${line.slice(insertAt)}`;
    }

    // Opening stray star: insert closing '*' at end of this narrative segment (before dialogue open or line end).
    let insertAt = line.trimEnd().length;
    for (let i = p + 1; i < insertAt; i++) {
        if (isDialogueOpen(line[i])) {
            insertAt = i;
            break;
        }
    }
    while (insertAt > p + 1 && /\s/.test(line[insertAt - 1])) insertAt--;
    if (insertAt <= p + 1) return line.slice(0, p) + line.slice(p + 1);
    return `${line.slice(0, insertAt)}*${line.slice(insertAt)}`;
}

// Strips paired single '*...*' spans on a line.
function stripSingleStarPairs(line) {
    const pos = singleStarPositions(line);
    if (pos.length < 2) return line;
    const pairs = [];
    let open = -1;
    for (const p of pos) {
        const before = line[p - 1] ?? '';
        const after = line[p + 1] ?? '';
        if (open === -1) {
            if (after && !/\s/.test(after)) open = p;
        } else if (before && !/\s/.test(before)) {
            pairs.push([open, p]);
            open = -1;
        } else if (after && !/\s/.test(after)) {
            open = p;
        }
    }
    if (!pairs.length) return line;
    let out = '';
    let cursor = 0;
    for (const [s, e] of pairs) {
        out += line.slice(cursor, s);
        out += line.slice(s + 1, e);
        cursor = e + 1;
    }
    out += line.slice(cursor);
    return out;
}

// Wraps plain non-dialogue narration segments in *...*, leaving dialogue and existing *...* alone.
function wrapPlainNarration(line, sentinelPrefix) {
    if (!line.trim() || isHorizontalRule(line) || isHeadingOrHtml(line) || isNumberedList(line) || isOtherBullet(line)) {
        return line;
    }
    // Keep blockquote prefix outside stars
    const bq = /^([ \t]*>[ \t]*)(.*)$/.exec(line);
    const prefix = bq ? bq[1] : '';
    const body = bq ? bq[2] : line;
    if (!body.trim()) return line;

    // Split into dialogue vs non-dialogue segments.
    const dlgRe = /("[^"\n]*"|\u201C[^\u201D\n]*\u201D|\u300C[^\u300D\n]*\u300D|\u300E[^\u300F\n]*\u300F)/g;
    const parts = [];
    let last = 0;
    let m;
    while ((m = dlgRe.exec(body)) !== null) {
        if (m.index > last) parts.push({ dlg: false, text: body.slice(last, m.index) });
        parts.push({ dlg: true, text: m[0] });
        last = m.index + m[0].length;
    }
    if (last < body.length) parts.push({ dlg: false, text: body.slice(last) });

    // Within each narration segment, leave already-paired *...* spans (and protected bold sentinels) untouched.
    const wrapSegment = seg => {
        const starRe = /(\*(?!\s|\*)[^\n*]*?[^\s*]\*|\*[^\s*]\*)/g;
        let res = '';
        let cur = 0;
        let sm;
        const wrapRun = run => {
            if (!run) return '';
            const lead = run.slice(0, run.length - run.trimStart().length);
            const trail = run.slice(run.trimEnd().length);
            const core = run.slice(lead.length, run.length - trail.length);
            if (!core) return run;
            // Remove sentinels temporarily when checking for letters
            const bare = sentinelPrefix ? core.split(sentinelPrefix).join('') : core;
            if (!/\p{L}/u.test(bare)) return run;
            // Don't wrap a bare sentinel token
            if (sentinelPrefix && core.startsWith(sentinelPrefix) && core.endsWith('\uE001')) return run;
            return `${lead}*${core}*${trail}`;
        };
        while ((sm = starRe.exec(seg)) !== null) {
            res += wrapRun(seg.slice(cur, sm.index));
            res += sm[0];
            cur = sm.index + sm[0].length;
        }
        res += wrapRun(seg.slice(cur));
        return res;
    };

    return prefix + parts.map(p => (p.dlg ? p.text : wrapSegment(p.text))).join('');
}

// Strips paired straight "..." and curly “...” quotes (leaves apostrophes and unpaired inch marks alone).
function stripQuotes(line) {
    // Straight quotes: pair consecutive unescaped '"'
    const straight = [];
    for (let i = 0; i < line.length; i++) {
        if (line[i] === '"' && line[i - 1] !== '\\') straight.push(i);
    }
    const drop = new Set();
    for (let k = 0; k + 1 < straight.length; k += 2) {
        drop.add(straight[k]);
        drop.add(straight[k + 1]);
    }
    // Curly quotes: stack-match “ with ”
    const curlyStack = [];
    for (let i = 0; i < line.length; i++) {
        if (line[i] === '\u201C') curlyStack.push(i);
        else if (line[i] === '\u201D' && curlyStack.length) {
            drop.add(curlyStack.pop());
            drop.add(i);
        }
    }
    if (!drop.size) return line;
    let out = '';
    for (let i = 0; i < line.length; i++) {
        if (!drop.has(i)) out += line[i];
    }
    return out;
}

function cleanLine(line, opts, extraSigns, sentinelPrefix) {
    if (!line) return line;
    if (isHorizontalRule(line)) {
        return extraSigns.length ? removeExtra(line, extraSigns) : line;
    }

    const tokens = [];
    const protect = str => {
        const key = `${sentinelPrefix}${tokens.length}\uE001`;
        tokens.push(str);
        return key;
    };
    const restore = s => {
        if (!tokens.length) return s;
        let out = s;
        for (let i = tokens.length - 1; i >= 0; i--) {
            out = out.split(`${sentinelPrefix}${i}\uE001`).join(tokens[i]);
        }
        return out;
    };

    // 0. Protect escaped \*
    let s = line.replace(/\\\*/g, () => protect('\\*'));

    // 1. Handle bullet prefix before star edits
    const { prefix: bulletPrefix, body: bulletBody } = splitBulletPrefix(s, opts.repair);
    s = bulletBody;

    // 2. Bold (**bold** and ***bold italic***)
    if (opts.bold) {
        s = processTripleStars(s, true, protect);
        s = processDoubleStars(s, true, protect);
    } else {
        s = processTripleStars(s, false, protect);
        s = processDoubleStars(s, false, protect);
    }

    // 3. Repair mismatched **text* or *text** and interior spaces
    if (opts.repair) {
        s = repairMismatchedStars(s);
        s = repairInteriorSpaces(s);
    }

    // 4. Protect math / operator stars ("2 * 3")
    s = protectMathStars(s, protect);

    // 5. Repair odd single stars
    if (opts.repair) {
        s = repairOddStar(s, opts.stars === 'strip');
    }

    // 6. Strip or wrap single-star narration
    if (opts.stars === 'strip') {
        s = stripSingleStarPairs(s);
    } else if (opts.stars === 'wrap' && !bulletPrefix) {
        s = wrapPlainNarration(s, sentinelPrefix);
    }

    // 7. Restore protected **bold**, math *, and escaped \*
    s = bulletPrefix + restore(s);

    // 8. Strip paired dialogue quotes
    if (opts.quotes) {
        s = stripQuotes(s);
    }

    // 9. Strip user-specified extra signs
    if (extraSigns.length) {
        s = removeExtra(s, extraSigns);
    }

    return s;
}

function removeExtra(line, extraSigns) {
    let out = line;
    for (const sign of extraSigns) {
        if (sign && out.includes(sign)) out = out.split(sign).join('');
    }
    return out;
}

export function cleanGreeting(text, rawOpts) {
    const src = String(text ?? '');
    if (!src) return src;
    const opts = cleanOpts(rawOpts);
    const extraSigns = parseExtraSigns(opts.extra);
    if (!hasAnyOption(opts)) return src;
    const sentinelPrefix = makeSentinel(src);
    return splitCodeBlocks(src).map(chunk => {
        if (chunk.code) return chunk.text;
        return chunk.text.split(/(\r?\n)/).map((part, idx) => (idx % 2 === 1 ? part : cleanLine(part, opts, extraSigns, sentinelPrefix))).join('');
    }).join('');
}

// ---- Side-by-side diff ----
function tokenizeDiff(text) {
    return String(text ?? '').match(/(\r?\n|[ \t]+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_])/gu) || [];
}

function mergeParts(parts) {
    const out = [];
    for (const p of parts) {
        if (!p.text) continue;
        const prev = out[out.length - 1];
        if (prev && prev.kind === p.kind) prev.text += p.text;
        else out.push({ kind: p.kind, text: p.text });
    }
    return out;
}

function diffTokensLcs(a, b) {
    const n = a.length;
    const m = b.length;
    // Trim common prefix and suffix for speed
    let pre = 0;
    while (pre < n && pre < m && a[pre] === b[pre]) pre++;
    let suf = 0;
    while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;

    const midA = a.slice(pre, n - suf);
    const midB = b.slice(pre, m - suf);
    const beforeParts = [];
    const afterParts = [];
    let changeCount = 0;

    if (pre) {
        const t = a.slice(0, pre).join('');
        beforeParts.push({ kind: 'eq', text: t });
        afterParts.push({ kind: 'eq', text: t });
    }

    if (midA.length && midB.length && midA.length * midB.length <= MAX_DIFF_TOKENS * MAX_DIFF_TOKENS) {
        const rows = midA.length + 1;
        const cols = midB.length + 1;
        const dp = new Int32Array(rows * cols);
        for (let i = midA.length - 1; i >= 0; i--) {
            for (let j = midB.length - 1; j >= 0; j--) {
                if (midA[i] === midB[j]) dp[i * cols + j] = dp[(i + 1) * cols + j + 1] + 1;
                else {
                    const down = dp[(i + 1) * cols + j];
                    const right = dp[i * cols + j + 1];
                    dp[i * cols + j] = down >= right ? down : right;
                }
            }
        }
        let i = 0;
        let j = 0;
        while (i < midA.length || j < midB.length) {
            if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
                beforeParts.push({ kind: 'eq', text: midA[i] });
                afterParts.push({ kind: 'eq', text: midB[j] });
                i++; j++;
            } else if (i < midA.length && (j === midB.length || dp[(i + 1) * cols + j] >= dp[i * cols + j + 1])) {
                beforeParts.push({ kind: 'del', text: midA[i] });
                changeCount++;
                i++;
            } else {
                afterParts.push({ kind: 'add', text: midB[j] });
                changeCount++;
                j++;
            }
        }
    } else if (midA.length || midB.length) {
        if (midA.length) {
            beforeParts.push({ kind: 'del', text: midA.join('') });
            changeCount += midA.length;
        }
        if (midB.length) {
            afterParts.push({ kind: 'add', text: midB.join('') });
            changeCount += midB.length;
        }
    }

    if (suf) {
        const t = a.slice(n - suf).join('');
        beforeParts.push({ kind: 'eq', text: t });
        afterParts.push({ kind: 'eq', text: t });
    }

    return {
        beforeParts: mergeParts(beforeParts),
        afterParts: mergeParts(afterParts),
        changeCount,
    };
}

export function diffGreeting(before, after) {
    const a = String(before ?? '');
    const b = String(after ?? '');
    if (a === b) {
        return {
            changed: false,
            changeCount: 0,
            beforeParts: a ? [{ kind: 'eq', text: a }] : [],
            afterParts: b ? [{ kind: 'eq', text: b }] : [],
        };
    }
    const aLines = a.split(/(\r?\n)/);
    const bLines = b.split(/(\r?\n)/);
    // When line counts match, diff line-by-line for crisp, fast highlights.
    if (aLines.length === bLines.length) {
        const beforeParts = [];
        const afterParts = [];
        let changeCount = 0;
        for (let i = 0; i < aLines.length; i++) {
            if (aLines[i] === bLines[i]) {
                beforeParts.push({ kind: 'eq', text: aLines[i] });
                afterParts.push({ kind: 'eq', text: bLines[i] });
            } else {
                const d = diffTokensLcs(tokenizeDiff(aLines[i]), tokenizeDiff(bLines[i]));
                beforeParts.push(...d.beforeParts);
                afterParts.push(...d.afterParts);
                changeCount += d.changeCount;
            }
        }
        return {
            changed: true,
            changeCount: Math.max(1, changeCount),
            beforeParts: mergeParts(beforeParts),
            afterParts: mergeParts(afterParts),
        };
    }
    const d = diffTokensLcs(tokenizeDiff(a), tokenizeDiff(b));
    return {
        changed: true,
        changeCount: Math.max(1, d.changeCount),
        beforeParts: d.beforeParts,
        afterParts: d.afterParts,
    };
}

export function previewCard(items, rawOpts) {
    const opts = cleanOpts(rawOpts);
    const list = Array.isArray(items) ? items : [];
    const results = [];
    let changedCount = 0;
    for (const item of list) {
        const before = String(item?.text ?? '');
        const after = cleanGreeting(before, opts);
        const diff = diffGreeting(before, after);
        if (diff.changed) changedCount++;
        results.push({ ...item, before, after, changed: diff.changed, diff });
    }
    return { items: results, total: results.length, changedCount };
}

// ---- Open chat greeting sync ----
export function isGreetingOnlyChat(chat) {
    return Array.isArray(chat) && chat.length === 1 && !!chat[0] && !chat[0].is_user && !chat[0].is_system;
}

// targetIndex: -1 for First message, 0..N-1 for alternate greetings.
export function applyToGreetingChat(chat0, { scope = 'this', targetIndex = -1, opts } = {}) {
    if (!chat0 || typeof chat0 !== 'object') return { mes: '', swipes: undefined, changed: false };
    const cleanOptsObj = cleanOpts(opts);
    const hasSwipes = Array.isArray(chat0.swipes);
    const swipes = hasSwipes ? [...chat0.swipes] : undefined;
    let mes = String(chat0.mes ?? '');
    let changed = false;

    if (scope === 'all') {
        const nextMes = cleanGreeting(mes, cleanOptsObj);
        if (nextMes !== mes) { mes = nextMes; changed = true; }
        if (swipes) {
            for (let i = 0; i < swipes.length; i++) {
                const prev = String(swipes[i] ?? '');
                const next = cleanGreeting(prev, cleanOptsObj);
                if (next !== prev) { swipes[i] = next; changed = true; }
            }
        }
        return { mes, swipes, changed };
    }

    const swipeIdx = targetIndex + 1;
    const activeSwipe = Number.isFinite(Number(chat0.swipe_id)) ? Number(chat0.swipe_id) : 0;
    if (swipes && swipeIdx >= 0 && swipeIdx < swipes.length) {
        const prev = String(swipes[swipeIdx] ?? '');
        const next = cleanGreeting(prev, cleanOptsObj);
        if (next !== prev) { swipes[swipeIdx] = next; changed = true; }
    }
    if (activeSwipe === swipeIdx || (!hasSwipes && targetIndex === -1)) {
        const nextMes = cleanGreeting(mes, cleanOptsObj);
        if (nextMes !== mes) { mes = nextMes; changed = true; }
    }
    return { mes, swipes, changed };
}

// ---- AI reply regex builder (45.4) ----
function escRegex(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildAiRegexes(rawOpts, newId = () => `stdesk-${Math.random().toString(36).slice(2, 10)}`) {
    const opts = cleanOpts(rawOpts);
    const out = [];
    const make = (scriptName, findRegex, replaceString) => ({
        id: newId(),
        scriptName,
        findRegex,
        replaceString,
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: true,
        substituteRegex: 0,
        minDepth: null,
        maxDepth: null,
    });
    if (opts.bold) {
        out.push(make('Clean up: remove **bold**', '/\\*\\*(?!\\s|\\*)([^\\n*]+?(?<!\\s))\\*\\*(?!\\*)/g', '$1'));
    }
    if (opts.stars === 'strip') {
        out.push(make('Clean up: *narration* to plain', '/(?<!\\*)\\*(?!\\s|\\*)([^\\n*]+?(?<!\\s))\\*(?!\\*)/g', '$1'));
    } else if (opts.stars === 'wrap') {
        out.push(make('Clean up: plain narration to *narration*', '/^([^*"\u201C\\n#>\\-*\\d][^*"\u201C\\n]*[\\p{L}][^*"\u201C\\n]*)$/gmu', '*$1*'));
    }
    if (opts.quotes) {
        out.push(make('Clean up: remove "quotes"', '/["\u201C]([^"\u201D\\n]+)["\u201D]/g', '$1'));
    }
    const extra = parseExtraSigns(opts.extra);
    if (extra.length) {
        out.push(make(`Clean up: remove ${extra.join(' ')}`, `/${extra.map(escRegex).join('|')}/g`, ''));
    }
    return out;
}

export function sampleAiReply() {
    return '*She opens the door slowly.* "You are early." **Really** early, ~like yesterday.~ 2 * 3 = 6.\nShe sets the tea cup down.';
}

export function applyRegexScripts(text, scripts) {
    let out = String(text ?? '');
    for (const s of Array.isArray(scripts) ? scripts : []) {
        if (!s || s.disabled) continue;
        const m = /^\/([\s\S]+)\/([a-z]*)$/.exec(String(s.findRegex ?? ''));
        if (!m) continue;
        try {
            const re = new RegExp(m[1], m[2]);
            out = out.replace(re, String(s.replaceString ?? ''));
        } catch { /* skip broken */ }
    }
    return out;
}
