// shared/ide-lang.js — SillyTavern Macro & Prompt IDE analysis engine (Batch 17F).
// Zero-dependency pure ESM module tested in Node and injected into `page/ide.js`
// by pagekit.js as window.__stDesktopIdeLang.
// Provides:
//   - scrapeVariables: discovers local/global vars & outlets across presets/lorebooks/chat
//   - analyzePromptText: fast macro/XML/variable diagnostics with "did you mean?" suggestions
//   - safeDryRunPreview: strictly read-only preview (NEVER runs setvar/addvar/incvar/decvar!)
//   - computeFoldRange: folding for XML <blocks>, Markdown headings, and {{if}}...{{/if}}

import { Tx } from './say.js';
const WRITE_LOCAL_MACROS = new Set(['setvar', 'addvar', 'incvar', 'decvar', 'setvarkey']);
const WRITE_GLOBAL_MACROS = new Set(['setglobalvar', 'addglobalvar', 'incglobalvar', 'decglobalvar', 'setglobalvarkey']);
const READ_LOCAL_MACROS = new Set(['getvar', 'hasvar', 'getvarkey']);
const READ_GLOBAL_MACROS = new Set(['getglobalvar', 'hasglobalvar', 'getglobalvarkey']);
const SIDE_EFFECT_MACROS = new Set([
    ...WRITE_LOCAL_MACROS, ...WRITE_GLOBAL_MACROS,
    'flushvar', 'flushglobalvar', 'deletevar', 'deleteglobalvar',
]);

// Common built-in ST macros as fallback when ctx.macros.registry isn't populated.
const FALLBACK_MACROS = new Set([
    'char', 'user', 'persona', 'description', 'personality', 'scenario', 'mesExamples',
    'mesExamplesRaw', 'charPrompt', 'charInstruction', 'wiBefore', 'wiAfter',
    'charDescription', 'charPersonality', 'charScenario', 'charDepthPrompt',
    'lastMessage', 'lastUserMessage', 'lastCharMessage', 'lastMessageId',
    'firstIncludedMessageId', 'firstDisplayedMessageId', 'lastSwipeId', 'currentSwipeId',
    'time', 'date', 'weekday', 'isotime', 'isodate', 'idle_duration', 'time_UTC',
    'model', 'maxPrompt', 'group', 'groupNotMuted', 'original', 'input', 'newline', 'trim',
    'random', 'pick', 'roll', 'reverse', 'upper', 'lower', 'length', 'replace',
    'getvar', 'setvar', 'addvar', 'incvar', 'decvar', 'hasvar', 'flushvar', 'getvarkey', 'setvarkey',
    'getglobalvar', 'setglobalvar', 'addglobalvar', 'incglobalvar', 'decglobalvar', 'hasglobalvar',
    'flushglobalvar', 'getglobalvarkey', 'setglobalvarkey', 'outlet', 'if', 'else', '/if',
    'comment', 'noop', '//', 'var', 'globalvar',
]);

const HTML_VOID_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function levenshtein(a, b) {
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 3) return 99;
    const dp = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) dp[j] = j;
    for (let i = 1; i <= la; i++) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= lb; j++) {
            const tmp = dp[j];
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
            prev = tmp;
        }
    }
    return dp[lb];
}

function closestMacro(name, knownSet) {
    const low = name.toLowerCase();
    let best = '';
    let bestDist = 3;
    for (const cand of knownSet) {
        const d = levenshtein(low, String(cand).toLowerCase());
        if (d < bestDist) { bestDist = d; best = cand; }
    }
    return best;
}

// Extracts macro spans from text without choking on nested braces.
export function extractMacros(text) {
    const str = String(text ?? '');
    const out = [];
    let i = 0;
    while (i < str.length - 1) {
        const open = str.indexOf('{{', i);
        if (open < 0) break;
        // Find matching }} accounting for nested {{ }}
        let depth = 1;
        let j = open + 2;
        while (j < str.length - 1 && depth > 0) {
            if (str[j] === '{' && str[j + 1] === '{') { depth++; j += 2; continue; }
            if (str[j] === '}' && str[j + 1] === '}') { depth--; j += 2; continue; }
            j++;
        }
        if (depth > 0) {
            out.push({ from: open, to: Math.min(str.length, open + 24), raw: str.slice(open), unclosed: true });
            break;
        }
        const inner = str.slice(open + 2, j - 2);
        out.push({ from: open, to: j, raw: str.slice(open, j), inner, unclosed: false });
        i = j;
    }
    return out;
}

// {{.name = 1}}, += -= ??= ||= ++ --; and {{.name ?? 1}}, {{.name || 1}}, which bring their own value when there is none
const VAR_WRITE = /^([.$])\s*([A-Za-z](?:[\w-]*\w)?)\s*(?:\+\+|--|\+=|-=|\?\?=|\|\|=|=(?!=))/;
const VAR_OR = /^[.$]\s*[A-Za-z](?:[\w-]*\w)?\s*(?:\?\?|\|\|)/;

export function scrapeVariables(sources = [], chatLocalVars = {}, globalVars = {}) {
    const local = new Set(Object.keys(chatLocalVars || {}).filter(Boolean));
    const global = new Set(Object.keys(globalVars || {}).filter(Boolean));
    const outlets = new Set();
    const writers = new Map();

    const recordWriter = (scope, name, src) => {
        if (!name) return;
        if (scope === 'local') local.add(name);
        else if (scope === 'global') global.add(name);
        else if (scope === 'outlet') outlets.add(name);
        const key = `${scope}:${name}`;
        if (!writers.has(key)) writers.set(key, []);
        if (src) writers.get(key).push(src);
    };

    for (const item of sources || []) {
        const text = typeof item === 'string' ? item : String(item?.content ?? '');
        const meta = typeof item === 'object' && item ? { id: item.identifier || '', name: item.name || '', orderIdx: item.orderIdx ?? -1 } : null;
        if (!text) continue;
        for (const m of extractMacros(text)) {
            if (m.unclosed) continue;
            const trimmed = m.inner.trim();
            if (!trimmed || trimmed.startsWith('//')) continue;

            // Experimental shorthand: {{.local = val}} / {{$global = val}}
            const expWrite = VAR_WRITE.exec(trimmed);
            if (expWrite) {
                recordWriter(expWrite[1] === '$' ? 'global' : 'local', expWrite[2], meta);
                continue;
            }
            const parts = trimmed.split('::');
            const head = parts[0].replace(/^\s*[#!?~>]+/, '').trim().toLowerCase();
            const arg1 = (parts[1] || '').trim();
            if (WRITE_LOCAL_MACROS.has(head) && arg1) recordWriter('local', arg1, meta);
            else if (WRITE_GLOBAL_MACROS.has(head) && arg1) recordWriter('global', arg1, meta);
            else if (head === 'outlet' && arg1) recordWriter('outlet', arg1, meta);
        }
    }
    return { local, global, outlets, writers };
}

export function analyzePromptText(text, opts = {}) {
    const str = String(text ?? '');
    const diags = [];
    const knownMacros = opts.knownMacros instanceof Set && opts.knownMacros.size
        ? opts.knownMacros : FALLBACK_MACROS;
    const knownLocalVars = opts.localVars instanceof Set ? opts.localVars : new Set();
    const knownGlobalVars = opts.globalVars instanceof Set ? opts.globalVars : new Set();
    const localInText = new Set(knownLocalVars);
    const globalInText = new Set(knownGlobalVars);

    // 1. Check macro syntax, unclosed braces, block scopes, unknown macros & variable reads
    const ifStack = [];
    let scanPos = 0;
    const macros = extractMacros(str);
    for (const m of macros) {
        // Check for stray }} between scanPos and m.from
        const between = str.slice(scanPos, m.from);
        const stray = between.indexOf('}}');
        if (stray >= 0) {
            diags.push({
                from: scanPos + stray,
                to: scanPos + stray + 2,
                severity: 'error',
                message: Tx('Unmatched closing macro braces "}}" without an opening "{{".'),
            });
        }
        scanPos = m.to;

        if (m.unclosed) {
            diags.push({
                from: m.from,
                to: Math.min(str.length, m.from + 12),
                severity: 'error',
                message: Tx('Unclosed macro: missing closing "}}".'),
            });
            continue;
        }

        const inner = m.inner.trim();
        if (!inner) {
            diags.push({ from: m.from, to: m.to, severity: 'warning', message: Tx('Empty macro "{{}}".') });
            continue;
        }
        if (inner.startsWith('//')) continue; // macro comment

        // Experimental {{.var}} / {{$var}} syntax
        const expW = VAR_WRITE.exec(inner);
        if (expW) {
            if (expW[1] === '$') globalInText.add(expW[2]);
            else localInText.add(expW[2]);
            continue;
        }
        if (VAR_OR.test(inner)) continue;
        const expR = /^([.$])([A-Za-z0-9_.-]+)(?:\s*(?:[=!<>]=|[<>])[\s\S]*)?$/.exec(inner); // (a comparison reads)
        if (expR) {
            const isG = expR[1] === '$';
            const vName = expR[2];
            const set = isG ? globalInText : localInText;
            if (opts.checkVars && !set.has(vName)) {
                diags.push({
                    from: m.from,
                    to: m.to,
                    severity: 'warning',
                    message: (isG ? Tx('Global variable "{name}" is not set in this preset or chat.', { name: vName }) : Tx('Local variable "{name}" is not set in this preset or chat.', { name: vName })),
                });
            }
            continue;
        }

        // Block scope tracking for {{if ...}} ... {{/if}}
        if (/^[#!?~>]*\s*if(?:\s|::|$)/i.test(inner)) {
            ifStack.push(m);
            continue;
        }
        if (/^\/if$/i.test(inner)) {
            if (!ifStack.length) {
                diags.push({ from: m.from, to: m.to, severity: 'error', message: Tx('Closing "{{/if}}" has no matching "{{if}}".') });
            } else {
                ifStack.pop();
            }
            continue;
        }
        if (/^else(?:if)?(?:\s|::|$)/i.test(inner)) {
            if (!ifStack.length) {
                diags.push({ from: m.from, to: m.to, severity: 'error', message: Tx('"{{{split}}}" used outside an "{{if}}" block.', { split: inner.split(/\s|::/)[0] }) });
            }
            continue;
        }

        // Standard macro name::args
        const parts = inner.split('::');
        const headRaw = parts[0].trim();
        const head = headRaw.replace(/^#/, '').split(/\s+/)[0];
        const headLow = head.toLowerCase();

        if (WRITE_LOCAL_MACROS.has(headLow)) {
            const v = (parts[1] || '').trim();
            if (!v) diags.push({ from: m.from, to: m.to, severity: 'error', message: Tx('"{{{name}}}" requires a variable name.', { name: headRaw }) });
            else localInText.add(v);
            continue;
        }
        if (WRITE_GLOBAL_MACROS.has(headLow)) {
            const v = (parts[1] || '').trim();
            if (!v) diags.push({ from: m.from, to: m.to, severity: 'error', message: Tx('"{{{name}}}" requires a variable name.', { name: headRaw }) });
            else globalInText.add(v);
            continue;
        }
        if (READ_LOCAL_MACROS.has(headLow)) {
            const v = (parts[1] || '').trim();
            if (!v) {
                diags.push({ from: m.from, to: m.to, severity: 'error', message: Tx('"{{{name}}}" requires a variable name.', { name: headRaw }) });
            } else if (opts.checkVars && !localInText.has(v)) {
                diags.push({ from: m.from, to: m.to, severity: 'warning', message: Tx('Local variable "{v}" is read before being set in this preset or chat.', { v }) });
            }
            continue;
        }
        if (READ_GLOBAL_MACROS.has(headLow)) {
            const v = (parts[1] || '').trim();
            if (!v) {
                diags.push({ from: m.from, to: m.to, severity: 'error', message: Tx('"{{{name}}}" requires a variable name.', { name: headRaw }) });
            } else if (opts.checkVars && !globalInText.has(v)) {
                diags.push({ from: m.from, to: m.to, severity: 'warning', message: Tx('Global variable "{v}" is not set in this preset or chat.', { v }) });
            }
            continue;
        }

        // Check unknown macro name (skip flags starting with # or /)
        if (head && !headRaw.startsWith('#') && !headRaw.startsWith('/') && !knownMacros.has(head) && !knownMacros.has(headLow)) {
            // Check case-insensitive match
            let found = false;
            for (const k of knownMacros) { if (String(k).toLowerCase() === headLow) { found = true; break; } }
            if (!found) {
                const hint = closestMacro(head, knownMacros);
                diags.push({
                    from: m.from,
                    to: m.to,
                    severity: 'warning',
                    message: hint
                        ? Tx('Unknown macro "{{{head}}}". Did you mean "{{{hint}}}"?', { head, hint })
                        : Tx('Unknown macro "{{{head}}}".', { head }),
                });
            }
        }
    }
    // Stray }} after last macro
    const tailStray = str.indexOf('}}', scanPos);
    if (tailStray >= 0) {
        diags.push({
            from: tailStray,
            to: tailStray + 2,
            severity: 'error',
            message: Tx('Unmatched closing macro braces "}}" without an opening "{{".'),
        });
    }
    for (const unclosedIf of ifStack) {
        diags.push({
            from: unclosedIf.from,
            to: unclosedIf.to,
            severity: 'error',
            message: Tx('Unclosed "{{if}}" block: missing "{{/if}}".'),
        });
    }

    // 2. XML prompt tag balance check (skipping tags inside {{...}} macros)
    const macroRanges = macros.map(m => [m.from, m.to]);
    const inMacro = pos => macroRanges.some(([a, b]) => pos >= a && pos < b);
    const tagRe = /<(\/?)([A-Za-z_][A-Za-z0-9_.:-]*)(?:\s[^<>]*?)?(\/?)>/g;
    const tagStack = [];
    let tm;
    while ((tm = tagRe.exec(str)) !== null) {
        if (inMacro(tm.index)) continue;
        const closing = tm[1] === '/';
        const tagName = tm[2];
        const selfClose = tm[3] === '/' || HTML_VOID_TAGS.has(tagName.toLowerCase());
        if (selfClose) continue;
        if (!closing) {
            tagStack.push({ name: tagName, from: tm.index, to: tm.index + tm[0].length });
        } else {
            const matchIdx = tagStack.map(t => t.name).lastIndexOf(tagName);
            if (matchIdx < 0) {
                diags.push({
                    from: tm.index,
                    to: tm.index + tm[0].length,
                    severity: 'warning',
                    message: Tx('Closing tag "</{name}>" has no matching "<{name}>".', { name: tagName }),
                });
            } else {
                // Any skipped unclosed inner tags
                while (tagStack.length - 1 > matchIdx) {
                    const orphan = tagStack.pop();
                    diags.push({
                        from: orphan.from,
                        to: orphan.to,
                        severity: 'warning',
                        message: Tx('Unclosed XML tag "<{name}>" before "</{name2}>".', { name: orphan.name, name2: tagName }),
                    });
                }
                tagStack.pop();
            }
        }
    }
    for (const openTag of tagStack) {
        diags.push({
            from: openTag.from,
            to: openTag.to,
            severity: 'warning',
            message: Tx('Unclosed XML tag "<{name}>".', { name: openTag.name }),
        });
    }

    // 3. Regex mode validation when editing a Regex pattern field
    if (opts.regexMode && str.trim()) {
        try {
            let pat = str.trim();
            let fl = '';
            const slash = /^\/([\s\S]*)\/([a-z]*)$/.exec(pat);
            if (slash) { pat = slash[1]; fl = slash[2]; }
            new RegExp(pat, fl);
        } catch (err) {
            diags.push({
                from: 0,
                to: str.length,
                severity: 'error',
                message: Tx('Invalid regex: {err}', { err: String(err && err.message || err) }),
            });
        }
    }

    return diags.sort((a, b) => a.from - b.from);
}

// Strictly read-only dry-run macro preview: NEVER calls setvar / addvar / incvar
// or SillyTavern's stateful substituteParams.
export function safeDryRunPreview(text, env = {}) {
    const str = String(text ?? '');
    const values = {
        char: String(env.char ?? 'Character'),
        user: String(env.user ?? 'User'),
        persona: String(env.persona ?? ''),
        description: String(env.description ?? ''),
        charDescription: String(env.description ?? ''),
        personality: String(env.personality ?? ''),
        charPersonality: String(env.personality ?? ''),
        scenario: String(env.scenario ?? ''),
        charScenario: String(env.scenario ?? ''),
        model: String(env.model ?? ''),
        newline: '\n',
        ...(env.extra || {}),
    };
    const localVars = { ...(env.localVars || {}) };
    const globalVars = { ...(env.globalVars || {}) };
    const skippedWrites = [];

    let out = '';
    let at = 0;
    for (const m of extractMacros(str)) {
        out += str.slice(at, m.from);
        at = m.to;
        if (m.unclosed) { out += m.raw; continue; }
        const inner = m.inner.trim();
        if (inner.startsWith('//')) continue; // strip comments in preview

        // Block any side-effecting write macro cleanly
        const expW = VAR_WRITE.exec(inner);
        if (expW) {
            skippedWrites.push(m.raw);
            out += `[dry-run skipped: ${m.raw}]`;
            continue;
        }
        const parts = inner.split('::');
        const head = parts[0].trim();
        const headLow = head.toLowerCase();
        if (SIDE_EFFECT_MACROS.has(headLow)) {
            skippedWrites.push(m.raw);
            out += `[dry-run skipped: ${head}]`;
            continue;
        }

        // Shorthand read {{.var}} / {{$var}}
        const expR = /^([.$])([A-Za-z0-9_.-]+)$/.exec(inner);
        if (expR) {
            const bag = expR[1] === '$' ? globalVars : localVars;
            out += Object.hasOwn(bag, expR[2]) ? String(bag[expR[2]]) : m.raw;
            continue;
        }
        if (headLow === 'getvar' && parts[1]) {
            const k = parts[1].trim();
            out += Object.hasOwn(localVars, k) ? String(localVars[k]) : m.raw;
            continue;
        }
        if (headLow === 'getglobalvar' && parts[1]) {
            const k = parts[1].trim();
            out += Object.hasOwn(globalVars, k) ? String(globalVars[k]) : m.raw;
            continue;
        }
        if (headLow === 'hasvar' && parts[1]) {
            out += Object.hasOwn(localVars, parts[1].trim()) ? 'true' : 'false';
            continue;
        }
        if (headLow === 'hasglobalvar' && parts[1]) {
            out += Object.hasOwn(globalVars, parts[1].trim()) ? 'true' : 'false';
            continue;
        }
        if (Object.hasOwn(values, head)) {
            out += values[head];
            continue;
        }
        if (Object.hasOwn(values, headLow)) {
            out += values[headLow];
            continue;
        }
        out += m.raw;
    }
    out += str.slice(at);
    return { text: out, skippedWrites };
}

// Folding helper for XML <blocks>, Markdown headings, and {{if}}...{{/if}}.
export function computeFoldRange(lineText, lineNo, getLineText, lineCount) {
    const trimmed = String(lineText || '').trim();

    // 1. XML opening tag on its own line: <tag> ... </tag>
    const xmlOpen = /^<([A-Za-z_][A-Za-z0-9_.:-]*)(?:\s[^<>]*)?>$/.exec(trimmed);
    if (xmlOpen && !trimmed.endsWith('/>') && !HTML_VOID_TAGS.has(xmlOpen[1].toLowerCase())) {
        const tag = xmlOpen[1];
        const closeRe = new RegExp(`</${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}>`);
        let depth = 1;
        for (let ln = lineNo + 1; ln <= lineCount; ln++) {
            const t = getLineText(ln);
            if (new RegExp(`<${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s[^<>]*)?>`).test(t)) depth++;
            if (closeRe.test(t)) {
                depth--;
                if (depth === 0) return { endLine: ln };
            }
        }
    }

    // 2. Multiline {{if ...}} ... {{/if}}
    if (/^\{\{#?if(?:\s|::)/i.test(trimmed) && !/\{\{\/if\}\}/i.test(trimmed)) {
        let depth = 1;
        for (let ln = lineNo + 1; ln <= lineCount; ln++) {
            const t = getLineText(ln);
            if (/\{\{#?if(?:\s|::)/i.test(t)) depth++;
            if (/\{\{\/if\}\}/i.test(t)) {
                depth--;
                if (depth === 0) return { endLine: ln };
            }
        }
    }

    // 3. Markdown heading (# Heading)
    const md = /^(#{1,6})\s+/.exec(trimmed);
    if (md) {
        const level = md[1].length;
        let end = lineNo;
        for (let ln = lineNo + 1; ln <= lineCount; ln++) {
            const m2 = /^(#{1,6})\s+/.exec(getLineText(ln).trim());
            if (m2 && m2[1].length <= level) break;
            end = ln;
        }
        if (end > lineNo) return { endLine: end };
    }
    return null;
}
