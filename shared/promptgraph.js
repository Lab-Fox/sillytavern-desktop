// shared/promptgraph.js — Pure SillyTavern Prompt Macro & Data-Flow Graph Engine (Batch 17G).
// Zero external dependencies. Used by Node unit tests and injected into page/nodestudio.js
// by pagekit.js as window.__stDesktopPromptGraph.

export const CONTEXT_SOURCE_MAP = Object.freeze({
    char: { sourceId: '__src_char', socket: 'char', label: '{{char}}', macro: '{{char}}' },
    chardescription: { sourceId: '__src_char', socket: 'description', label: 'Description', macro: '{{description}}' },
    char_description: { sourceId: '__src_char', socket: 'description', label: 'Description', macro: '{{description}}' },
    description: { sourceId: '__src_char', socket: 'description', label: 'Description', macro: '{{description}}' },
    charpersonality: { sourceId: '__src_char', socket: 'personality', label: 'Personality', macro: '{{personality}}' },
    char_personality: { sourceId: '__src_char', socket: 'personality', label: 'Personality', macro: '{{personality}}' },
    personality: { sourceId: '__src_char', socket: 'personality', label: 'Personality', macro: '{{personality}}' },
    scenario: { sourceId: '__src_char', socket: 'scenario', label: 'Scenario', macro: '{{scenario}}' },
    mesexamples: { sourceId: '__src_char', socket: 'examples', label: 'Examples', macro: '{{mesExamples}}' },
    mesexamplesraw: { sourceId: '__src_char', socket: 'examples', label: 'Examples', macro: '{{mesExamplesRaw}}' },
    example_dialogue: { sourceId: '__src_char', socket: 'examples', label: 'Examples', macro: '{{mesExamples}}' },
    charprompt: { sourceId: '__src_char', socket: 'charPrompt', label: 'Char Prompt', macro: '{{charPrompt}}' },
    charinstruction: { sourceId: '__src_char', socket: 'charPrompt', label: 'Char Prompt', macro: '{{charPrompt}}' },
    user: { sourceId: '__src_persona', socket: 'user', label: '{{user}}', macro: '{{user}}' },
    persona: { sourceId: '__src_persona', socket: 'persona', label: 'Persona', macro: '{{persona}}' },
    personadescription: { sourceId: '__src_persona', socket: 'persona', label: 'Persona', macro: '{{persona}}' },
    wibefore: { sourceId: '__src_lore', socket: 'wiBefore', label: 'WI Before', macro: '{{wiBefore}}' },
    worldinfobefore: { sourceId: '__src_lore', socket: 'wiBefore', label: 'WI Before', macro: '{{wiBefore}}' },
    lorebefore: { sourceId: '__src_lore', socket: 'wiBefore', label: 'WI Before', macro: '{{wiBefore}}' },
    wiafter: { sourceId: '__src_lore', socket: 'wiAfter', label: 'WI After', macro: '{{wiAfter}}' },
    worldinfoafter: { sourceId: '__src_lore', socket: 'wiAfter', label: 'WI After', macro: '{{wiAfter}}' },
    loreafter: { sourceId: '__src_lore', socket: 'wiAfter', label: 'WI After', macro: '{{wiAfter}}' },
    lastmessage: { sourceId: '__src_chat', socket: 'lastMessage', label: 'Last Msg', macro: '{{lastMessage}}' },
    lastusermessage: { sourceId: '__src_chat', socket: 'lastMessage', label: 'Last Msg', macro: '{{lastUserMessage}}' },
    lastcharmessage: { sourceId: '__src_chat', socket: 'lastMessage', label: 'Last Msg', macro: '{{lastCharMessage}}' },
    chathistory: { sourceId: '__src_chat', socket: 'chatHistory', label: 'Chat History', macro: '{{chatHistory}}' },
    time: { sourceId: '__src_chat', socket: 'time', label: 'Time / Date', macro: '{{time}}' },
    date: { sourceId: '__src_chat', socket: 'time', label: 'Time / Date', macro: '{{date}}' },
    idle_duration: { sourceId: '__src_chat', socket: 'time', label: 'Time / Date', macro: '{{idle_duration}}' },
});

export const MARKER_CONTEXT_LINK = Object.freeze({
    charDescription: { sourceId: '__src_char', socket: 'description' },
    charPersonality: { sourceId: '__src_char', socket: 'personality' },
    scenario: { sourceId: '__src_char', socket: 'scenario' },
    dialogueExamples: { sourceId: '__src_char', socket: 'examples' },
    personaDescription: { sourceId: '__src_persona', socket: 'persona' },
    worldInfoBefore: { sourceId: '__src_lore', socket: 'wiBefore' },
    worldInfoAfter: { sourceId: '__src_lore', socket: 'wiAfter' },
    chatHistory: { sourceId: '__src_chat', socket: 'chatHistory' },
});

// Core SillyTavern built-in context slots that can be delivered EITHER by ST's default
// marker prompt OR replaced by a user's custom prompt using macros like {{persona}}, {{description}}, etc.
export const CONTEXT_SLOTS = Object.freeze([
    { socket: 'description', sourceId: '__src_char', markerId: 'charDescription', label: 'Char Description', macro: '{{description}}' },
    { socket: 'personality', sourceId: '__src_char', markerId: 'charPersonality', label: 'Char Personality', macro: '{{personality}}' },
    { socket: 'scenario', sourceId: '__src_char', markerId: 'scenario', label: 'Scenario', macro: '{{scenario}}' },
    { socket: 'examples', sourceId: '__src_char', markerId: 'dialogueExamples', label: 'Chat Examples', macro: '{{mesExamples}}' },
    { socket: 'persona', sourceId: '__src_persona', markerId: 'personaDescription', label: 'User Persona', macro: '{{persona}}' },
    { socket: 'wiBefore', sourceId: '__src_lore', markerId: 'worldInfoBefore', label: 'World Info (before)', macro: '{{wiBefore}}' },
    { socket: 'wiAfter', sourceId: '__src_lore', markerId: 'worldInfoAfter', label: 'World Info (after)', macro: '{{wiAfter}}' },
    { socket: 'chatHistory', sourceId: '__src_chat', markerId: 'chatHistory', label: 'Chat History', macro: '{{chatHistory}}' },
]);

const LOCAL_WRITE_OPS = new Set(['setvar', 'addvar', 'incvar', 'decvar', 'setvarkey']);
const GLOBAL_WRITE_OPS = new Set(['setglobalvar', 'addglobalvar', 'incglobalvar', 'decglobalvar', 'setglobalvarkey']);
const LOCAL_READ_OPS = new Set(['getvar', 'hasvar', 'getvarkey']);
const GLOBAL_READ_OPS = new Set(['getglobalvar', 'hasglobalvar', 'getglobalvarkey']);

export function estimateTokens(text) {
    const s = String(text || '');
    return s ? Math.max(1, Math.ceil(s.length / 4)) : 0;
}

export function extractPromptSnippet(text, maxLines = 2, maxChars = 110) {
    const lines = String(text || '')
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
    if (!lines.length) return '';
    return lines.slice(0, maxLines).join(' ').slice(0, maxChars);
}

// Parses a single prompt body and extracts all macro producers (outputs) and consumers (inputs).
export function analyzePromptMacros(text) {
    const src = String(text || '');
    const outputs = []; // { kind: 'local'|'global'|'outlet', name, op }
    const inputs = [];  // { kind: 'local'|'global'|'outlet'|'context', name, op, sourceId?, socket?, label? }
    const seenOut = new Set();
    const seenIn = new Set();

    const addOut = (kind, name, op) => {
        const clean = String(name || '').trim();
        if (!clean) return;
        const k = `${kind}:${clean}`;
        if (seenOut.has(k)) return;
        seenOut.add(k);
        outputs.push({ kind, name: clean, op });
    };
    const addIn = (kind, name, op, extra = null) => {
        const clean = String(name || '').trim();
        if (!clean) return;
        const k = extra?.sourceId ? `ctx:${extra.sourceId}:${extra.socket}` : `${kind}:${clean}`;
        if (seenIn.has(k)) return;
        seenIn.add(k);
        inputs.push({ kind, name: clean, op, ...(extra || {}) });
    };

    // Balanced-brace scanner so nested macros like {{setvar::summary::{{char}}...}} extract both outer and inner macros.
    const macroInners = [];
    for (let i = 0; i < src.length - 1; i++) {
        if (src[i] === '{' && src[i + 1] === '{') {
            let depth = 1;
            let j = i + 2;
            while (j < src.length - 1 && depth > 0) {
                if (src[j] === '{' && src[j + 1] === '{') { depth++; j += 2; continue; }
                if (src[j] === '}' && src[j + 1] === '}') { depth--; if (depth === 0) break; j += 2; continue; }
                j++;
            }
            if (depth === 0) {
                const rawInner = src.slice(i + 2, j).trim();
                if (rawInner) macroInners.push(rawInner);
            }
        }
    }
    for (const raw of macroInners) {
        const inner = raw.replace(/^[#!?~>]+\s*/, ''); // (flags: {{#if}}, {{#setvar}})
        if (!inner || inner.startsWith('//') || inner.startsWith('/*')) continue;

        // Experimental local/global shorthand: {{.foo = bar}}, {{.foo += 1}}, {{.foo}}, {{$bar = 1}}, {{$bar}}
        const expM = /^([.$])([A-Za-z0-9_.-]+)(?:\s*(\+=|-=|=(?!=))\s*[\s\S]*|\s*(?:[=!<>]=|[<>])[\s\S]*)?$/.exec(inner); // (a comparison only reads)
        if (expM) {
            const kind = expM[1] === '$' ? 'global' : 'local';
            const vName = expM[2];
            const op = expM[3];
            if (op) {
                addOut(kind, vName, op);
                if (op === '+=' || op === '-=') addIn(kind, vName, op);
            } else {
                addIn(kind, vName, expM[1]);
            }
            continue;
        }

        // Colon-delimited macros: {{setvar::name::val}}, {{getvar::name}}, {{outlet::name}}
        const parts = inner.split('::');
        const head = parts[0].trim();
        const low = head.toLowerCase();

        if (LOCAL_WRITE_OPS.has(low) && parts[1]) {
            addOut('local', parts[1], low);
            if (low === 'addvar' || low === 'incvar' || low === 'decvar') addIn('local', parts[1], low);
            continue;
        }
        if (GLOBAL_WRITE_OPS.has(low) && parts[1]) {
            addOut('global', parts[1], low);
            if (low === 'addglobalvar' || low === 'incglobalvar' || low === 'decglobalvar') addIn('global', parts[1], low);
            continue;
        }
        if (LOCAL_READ_OPS.has(low) && parts[1]) {
            addIn('local', parts[1], low);
            continue;
        }
        if (GLOBAL_READ_OPS.has(low) && parts[1]) {
            addIn('global', parts[1], low);
            continue;
        }
        if (low === 'outlet' && parts[1]) {
            addIn('outlet', parts[1], 'outlet');
            continue;
        }
        if (low === 'setoutlet' && parts[1]) {
            addOut('outlet', parts[1], 'setoutlet');
            continue;
        }

        // Conditional {{if ...}} — check inner variable expressions like .x or $x
        if (low.startsWith('if ') || low.startsWith('elseif ')) {
            const cond = inner.slice(inner.indexOf(' ') + 1);
            const dotRe = /(?:^|[\s(!&|=<>])([.$])([A-Za-z0-9_.-]+)/g;
            let dm;
            while ((dm = dotRe.exec(cond)) !== null) {
                addIn(dm[1] === '$' ? 'global' : 'local', dm[2], 'if');
            }
            continue;
        }

        // Built-in context source macros ({{char}}, {{description}}, {{persona}}, {{wiBefore}}, etc.)
        const ctxHit = CONTEXT_SOURCE_MAP[low];
        if (ctxHit) {
            addIn('context', ctxHit.socket, low, ctxHit);
        }
    }

    return { outputs, inputs };
}

export function classifyNodeKind(prompt) {
    if (!prompt || typeof prompt !== 'object') return 'system';
    if (prompt.marker) return 'marker';
    if (Number(prompt.injection_position) === 1) return 'depth';
    const role = String(prompt.role || 'system').toLowerCase();
    if (role === 'user') return 'user';
    if (role === 'assistant') return 'assistant';
    return 'system';
}

// Analyzes whether each core SillyTavern context slot (Character Card, Persona, Lorebooks,
// Chat History) is delivered by its built-in Marker, cleanly replaced by a custom macro
// prompt (e.g. {{persona}}), accidentally duplicated (both Marker ON + macro ON), or missing.
export function computeContextCoverage(promptNodes = [], allPrompts = []) {
    const byId = new Map(promptNodes.map(n => [n.id, n]));
    const allIds = new Set((Array.isArray(allPrompts) ? allPrompts : []).map(p => String(p?.identifier || '')));

    return CONTEXT_SLOTS.map(slot => {
        const markerNode = byId.get(slot.markerId) || null;
        const markerExists = Boolean(markerNode || allIds.has(slot.markerId));
        const markerEnabled = Boolean(markerNode && markerNode.enabled);

        // Enabled non-marker prompts that explicitly reference this slot via macro ({{persona}}, {{description}}, etc.)
        const macroConsumers = [];
        for (const n of promptNodes) {
            if (!n.enabled || n.id === slot.markerId) continue;
            const usesMacro = n.inputs.some(inp =>
                inp.type === 'context' && inp.sourceId === slot.sourceId && inp.socket === slot.socket && inp.op !== 'marker'
            );
            if (usesMacro) {
                macroConsumers.push({ id: n.id, name: n.name, orderNum: n.orderIndex + 1 });
            }
        }

        let status = 'missing';
        if (markerEnabled && macroConsumers.length > 0) status = 'duplicate';
        else if (markerEnabled) status = 'marker';
        else if (macroConsumers.length > 0) status = 'macro';

        return {
            socket: slot.socket,
            sourceId: slot.sourceId,
            markerId: slot.markerId,
            markerPresentInOrder: Boolean(markerNode),
            markerExists,
            markerEnabled,
            label: slot.label,
            macro: slot.macro,
            status, // 'marker' | 'macro' | 'duplicate' | 'missing'
            macroConsumers,
        };
    });
}

// Builds the full Blender-style typed prompt graph from ST promptManager data.
export function buildPromptGraph({ prompts = [], order = [], chatVars = null, globalVars = null } = {}) {
    const promptById = new Map();
    for (const p of (Array.isArray(prompts) ? prompts : [])) {
        if (p && p.identifier) promptById.set(String(p.identifier), p);
    }

    const extLocal = new Set(chatVars && typeof chatVars === 'object' ? Object.keys(chatVars) : []);
    const extGlobal = new Set(globalVars && typeof globalVars === 'object' ? Object.keys(globalVars) : []);

    // 1. Source nodes (read-only left column)
    const sourceNodes = [
        {
            id: '__src_char',
            kind: 'source',
            nodeKind: 'source',
            name: 'Character Card',
            enabled: true,
            orderIndex: -4,
            tokensEst: 0,
            snippet: 'Character identity, description, personality & scenario',
            inputs: [],
            outputs: [
                { id: 'ctx:char', type: 'context', name: 'char', macro: '{{char}}', label: '{{char}}' },
                { id: 'ctx:description', type: 'context', name: 'description', macro: '{{description}}', label: 'Description' },
                { id: 'ctx:personality', type: 'context', name: 'personality', macro: '{{personality}}', label: 'Personality' },
                { id: 'ctx:scenario', type: 'context', name: 'scenario', macro: '{{scenario}}', label: 'Scenario' },
                { id: 'ctx:examples', type: 'context', name: 'examples', macro: '{{mesExamples}}', label: 'Examples' },
                { id: 'ctx:charPrompt', type: 'context', name: 'charPrompt', macro: '{{charPrompt}}', label: 'Char Prompt' },
            ],
        },
        {
            id: '__src_persona',
            kind: 'source',
            nodeKind: 'source',
            name: 'User Persona',
            enabled: true,
            orderIndex: -3,
            tokensEst: 0,
            snippet: 'Active {{user}} name and persona description',
            inputs: [],
            outputs: [
                { id: 'ctx:user', type: 'context', name: 'user', macro: '{{user}}', label: '{{user}}' },
                { id: 'ctx:persona', type: 'context', name: 'persona', macro: '{{persona}}', label: 'Persona' },
            ],
        },
        {
            id: '__src_lore',
            kind: 'source',
            nodeKind: 'source',
            name: 'World Info / Lorebooks',
            enabled: true,
            orderIndex: -2,
            tokensEst: 0,
            snippet: 'Active lorebook entries & outlets',
            inputs: [],
            outputs: [
                { id: 'ctx:wiBefore', type: 'context', name: 'wiBefore', macro: '{{wiBefore}}', label: 'WI Before' },
                { id: 'ctx:wiAfter', type: 'context', name: 'wiAfter', macro: '{{wiAfter}}', label: 'WI After' },
            ],
        },
        {
            id: '__src_chat',
            kind: 'source',
            nodeKind: 'source',
            name: 'Chat State',
            enabled: true,
            orderIndex: -1,
            tokensEst: 0,
            snippet: 'Chat history, last message, time/date & live vars',
            inputs: [],
            outputs: [
                { id: 'ctx:chatHistory', type: 'context', name: 'chatHistory', macro: '{{chatHistory}}', label: 'Chat History' },
                { id: 'ctx:lastMessage', type: 'context', name: 'lastMessage', macro: '{{lastMessage}}', label: 'Last Msg' },
                { id: 'ctx:time', type: 'context', name: 'time', macro: '{{time}}', label: 'Time / Date' },
            ],
        },
    ];

    // 2. Prompt nodes in exact prompt_order sequence
    const promptNodes = [];
    const seenIds = new Set();
    const cleanOrder = Array.isArray(order) ? order : [];
    for (let i = 0; i < cleanOrder.length; i++) {
        const entry = cleanOrder[i];
        const id = String(entry?.identifier || '');
        if (!id || seenIds.has(id)) continue;
        const p = promptById.get(id);
        if (!p) continue;
        seenIds.add(id);

        const content = typeof p.content === 'string' ? p.content : '';
        const parsed = analyzePromptMacros(content);
        const nodeKind = classifyNodeKind(p);
        const enabled = entry.enabled !== false;

        // Markers like worldInfoBefore / charDescription also represent their context slot.
        const markerLink = p.marker ? MARKER_CONTEXT_LINK[id] : null;
        if (markerLink && !parsed.inputs.some(x => x.sourceId === markerLink.sourceId && x.socket === markerLink.socket)) {
            parsed.inputs.unshift({
                kind: 'context',
                name: markerLink.socket,
                op: 'marker',
                sourceId: markerLink.sourceId,
                socket: markerLink.socket,
                label: markerLink.socket,
            });
        }

        const inputs = [{ id: 'flow-in', type: 'flow', name: 'flow', label: 'Order' }];
        for (const inp of parsed.inputs) {
            if (inp.kind === 'context') {
                inputs.push({
                    id: `in:ctx:${inp.socket}`,
                    type: 'context',
                    name: inp.socket,
                    op: inp.op,
                    sourceId: inp.sourceId,
                    socket: inp.socket,
                    label: inp.label || inp.socket,
                });
            } else {
                inputs.push({
                    id: `in:${inp.kind}:${inp.name}`,
                    type: inp.kind,
                    name: inp.name,
                    op: inp.op,
                    label: inp.kind === 'global' ? `$${inp.name}` : (inp.kind === 'outlet' ? `outlet:${inp.name}` : inp.name),
                });
            }
        }

        const outputs = [{ id: 'flow-out', type: 'flow', name: 'flow', label: 'Next' }];
        for (const out of parsed.outputs) {
            outputs.push({
                id: `out:${out.kind}:${out.name}`,
                type: out.kind,
                name: out.name,
                op: out.op,
                label: out.kind === 'global' ? `$${out.name}` : (out.kind === 'outlet' ? `outlet:${out.name}` : out.name),
            });
        }

        promptNodes.push({
            id,
            kind: 'prompt',
            nodeKind,
            name: String(p.name || id),
            role: String(p.role || 'system'),
            marker: !!p.marker,
            enabled,
            orderIndex: promptNodes.length,
            orderNum: promptNodes.length + 1,
            depth: Number(p.injection_position) === 1 ? (Number(p.injection_depth) || 0) : null,
            injectionOrder: Number(p.injection_position) === 1 ? (Number(p.injection_order) || 100) : null,
            triggers: Array.isArray(p.injection_trigger) ? [...p.injection_trigger] : [],
            tokensEst: estimateTokens(content),
            snippet: extractPromptSnippet(content),
            rawContent: content,
            inputs,
            outputs,
            replacedBy: null, // populated below if marker is muted & replaced by macro prompt(s)
            duplicateContext: null, // populated below if marker & macro prompt both inject same slot
        });
    }

    // 2b. Compute Smart Context Coverage (handles disabled default markers vs custom macro prompts!)
    const contextCoverage = computeContextCoverage(promptNodes, prompts);
    const covByMarker = new Map(contextCoverage.map(c => [c.markerId, c]));
    const covBySourceSock = new Map(contextCoverage.map(c => [`${c.sourceId}::${c.socket}`, c]));

    // Annotate source node sockets & marker nodes with live delivery status
    for (const src of sourceNodes) {
        for (const out of src.outputs) {
            const cov = covBySourceSock.get(`${src.id}::${out.name}`);
            if (!cov) continue;
            out.coverageStatus = cov.status;
            out.coverage = cov;
            if (cov.status === 'macro') {
                out.diag = `Default "${cov.label}" marker is off — cleanly injected via ${cov.macro} in ${cov.macroConsumers.map(c => `#${c.orderNum} ${c.name}`).join(', ')}`;
            } else if (cov.status === 'duplicate') {
                out.diag = `Duplicated! Both default "${cov.label}" marker AND ${cov.macro} in ${cov.macroConsumers.map(c => `#${c.orderNum} ${c.name}`).join(', ')} are active`;
            } else if (cov.status === 'missing') {
                out.diag = `Not injected: default "${cov.label}" marker is off and no enabled prompt uses ${cov.macro}. Drag this socket onto any prompt to insert ${cov.macro}.`;
            }
        }
    }
    for (const n of promptNodes) {
        const cov = covByMarker.get(n.id);
        if (!cov) continue;
        if (cov.status === 'macro') {
            n.replacedBy = cov.macroConsumers;
        } else if (cov.status === 'duplicate') {
            n.duplicateContext = cov.macroConsumers;
        }
    }

    // 3. Sink node (rightmost Final Prompt Output)
    const activeTokens = promptNodes.reduce((sum, n) => sum + (n.enabled ? n.tokensEst : 0), 0);
    const activeCount = promptNodes.filter(n => n.enabled).length;
    const sinkNode = {
        id: '__sink_output',
        kind: 'sink',
        nodeKind: 'sink',
        name: 'Final Prompt Output',
        enabled: true,
        orderIndex: promptNodes.length,
        orderNum: promptNodes.length + 1,
        tokensEst: activeTokens,
        snippet: `${activeCount}/${promptNodes.length} active · ~${activeTokens} tokens`,
        inputs: [{ id: 'flow-in', type: 'flow', name: 'flow', label: 'Prompt Stack' }],
        outputs: [],
    };

    // 4. Compute producers index across promptNodes
    const producersByKey = new Map();
    for (const node of promptNodes) {
        for (const out of node.outputs) {
            if (out.type === 'flow') continue;
            const k = `${out.type}:${out.name}`;
            if (!producersByKey.has(k)) producersByKey.set(k, []);
            producersByKey.get(k).push({ node, socket: out });
        }
    }

    const edges = [];
    const usedOutputs = new Set();
    const usedInputs = new Set();
    let readBeforeWriteCount = 0;
    let undefinedVarCount = 0;

    // 4a. Order flow edges — carry 1-based stepNumber for midpoint --(1)--> bubbles!
    for (let i = 0; i < promptNodes.length; i++) {
        const cur = promptNodes[i];
        const next = promptNodes[i + 1] || sinkNode;
        const edgeId = `flow:${cur.id}->${next.id}`;
        edges.push({
            id: edgeId,
            type: 'flow',
            stepNumber: cur.orderNum,
            fromName: cur.name,
            toName: next.name,
            fromNode: cur.id,
            fromSocket: 'flow-out',
            toNode: next.id,
            toSocket: 'flow-in',
            muted: !cur.enabled || !next.enabled,
            readBeforeWrite: false,
        });
        usedOutputs.add(`${cur.id}::flow-out`);
        usedInputs.add(`${next.id}::flow-in`);
    }

    // 4b. Macro / Variable / Context / Outlet edges + diagnostics
    for (const node of promptNodes) {
        for (const inp of node.inputs) {
            if (inp.type === 'flow') continue;
            if (inp.type === 'context' && inp.sourceId) {
                // Smart suppression: if a built-in ST marker is muted AND replaced by a custom macro prompt,
                // don't clutter the canvas with a dead wire to the bypassed marker — wire cleanly to the macro consumer!
                if (inp.op === 'marker' && !node.enabled && node.replacedBy?.length) {
                    continue;
                }
                const fromSocket = `ctx:${inp.socket}`;
                const cov = covBySourceSock.get(`${inp.sourceId}::${inp.socket}`);
                edges.push({
                    id: `ctx:${inp.sourceId}:${fromSocket}->${node.id}:${inp.id}`,
                    type: 'context',
                    fromNode: inp.sourceId,
                    fromSocket,
                    toNode: node.id,
                    toSocket: inp.id,
                    muted: !node.enabled,
                    duplicate: Boolean(cov && cov.status === 'duplicate' && node.enabled),
                    readBeforeWrite: false,
                });
                usedOutputs.add(`${inp.sourceId}::${fromSocket}`);
                usedInputs.add(`${node.id}::${inp.id}`);
                continue;
            }

            const key = `${inp.type}:${inp.name}`;
            const prods = producersByKey.get(key) || [];
            const upstream = prods.filter(p => p.node.orderIndex < node.orderIndex);
            if (upstream.length) {
                const chosen = upstream[upstream.length - 1];
                edges.push({
                    id: `var:${chosen.node.id}:${chosen.socket.id}->${node.id}:${inp.id}`,
                    type: inp.type,
                    varName: inp.name,
                    fromNode: chosen.node.id,
                    fromSocket: chosen.socket.id,
                    toNode: node.id,
                    toSocket: inp.id,
                    muted: !chosen.node.enabled || !node.enabled,
                    readBeforeWrite: false,
                });
                usedOutputs.add(`${chosen.node.id}::${chosen.socket.id}`);
                usedInputs.add(`${node.id}::${inp.id}`);
                continue;
            }

            const downstream = prods.filter(p => p.node.orderIndex > node.orderIndex);
            if (downstream.length) {
                const chosen = downstream[0];
                inp.readBeforeWrite = true;
                inp.diag = `Read before write: "${inp.name}" is only set later in #${chosen.node.orderNum} "${chosen.node.name}"`;
                readBeforeWriteCount++;
                edges.push({
                    id: `rbw:${chosen.node.id}:${chosen.socket.id}->${node.id}:${inp.id}`,
                    type: inp.type,
                    varName: inp.name,
                    fromNode: chosen.node.id,
                    fromSocket: chosen.socket.id,
                    toNode: node.id,
                    toSocket: inp.id,
                    muted: !chosen.node.enabled || !node.enabled,
                    readBeforeWrite: true,
                });
                usedOutputs.add(`${chosen.node.id}::${chosen.socket.id}`);
                usedInputs.add(`${node.id}::${inp.id}`);
                continue;
            }

            const inChat = inp.type === 'local' && extLocal.has(inp.name);
            const inGlobal = inp.type === 'global' && extGlobal.has(inp.name);
            if (inChat || inGlobal) {
                const srcSocketId = `ext:${inp.type}:${inp.name}`;
                const chatNode = sourceNodes[3];
                if (!chatNode.outputs.some(o => o.id === srcSocketId)) {
                    chatNode.outputs.push({
                        id: srcSocketId,
                        type: inp.type,
                        name: inp.name,
                        label: inp.type === 'global' ? `$${inp.name}` : inp.name,
                    });
                }
                edges.push({
                    id: `ext:${chatNode.id}:${srcSocketId}->${node.id}:${inp.id}`,
                    type: inp.type,
                    varName: inp.name,
                    fromNode: chatNode.id,
                    fromSocket: srcSocketId,
                    toNode: node.id,
                    toSocket: inp.id,
                    muted: !node.enabled,
                    readBeforeWrite: false,
                });
                usedOutputs.add(`${chatNode.id}::${srcSocketId}`);
                usedInputs.add(`${node.id}::${inp.id}`);
                continue;
            }

            if (inp.type === 'outlet') {
                const loreNode = sourceNodes[2];
                const outSockId = `outlet:${inp.name}`;
                if (!loreNode.outputs.some(o => o.id === outSockId)) {
                    loreNode.outputs.push({ id: outSockId, type: 'outlet', name: inp.name, label: `outlet:${inp.name}` });
                }
                edges.push({
                    id: `out:${loreNode.id}:${outSockId}->${node.id}:${inp.id}`,
                    type: 'outlet',
                    varName: inp.name,
                    fromNode: loreNode.id,
                    fromSocket: outSockId,
                    toNode: node.id,
                    toSocket: inp.id,
                    muted: !node.enabled,
                    readBeforeWrite: false,
                });
                usedOutputs.add(`${loreNode.id}::${outSockId}`);
                usedInputs.add(`${node.id}::${inp.id}`);
            } else {
                inp.undefinedVar = true;
                inp.diag = `Never set in this preset or active chat ("${inp.name}")`;
                undefinedVarCount++;
            }
        }
    }

    // 4c. Mark dead writes
    let deadWriteCount = 0;
    for (const node of promptNodes) {
        for (const out of node.outputs) {
            if (out.type === 'flow') continue;
            if (!usedOutputs.has(`${node.id}::${out.id}`)) {
                out.deadWrite = true;
                out.diag = `Unused variable ("${out.name}" is never read in this preset)`;
                deadWriteCount++;
            }
        }
    }

    const nodes = [...sourceNodes, ...promptNodes, sinkNode];
    for (const n of nodes) {
        for (const s of n.inputs) s.used = usedInputs.has(`${n.id}::${s.id}`) || !!s.undefinedVar;
        for (const s of n.outputs) s.used = usedOutputs.has(`${n.id}::${s.id}`) || s.coverageStatus === 'duplicate' || s.coverageStatus === 'missing';
    }

    const unattached = [];
    for (const p of (Array.isArray(prompts) ? prompts : [])) {
        if (p && p.identifier && !seenIds.has(String(p.identifier))) {
            unattached.push({ id: String(p.identifier), name: String(p.name || p.identifier), role: String(p.role || 'system') });
        }
    }

    const duplicateContextCount = contextCoverage.filter(c => c.status === 'duplicate').length;
    const missingContextCount = contextCoverage.filter(c => c.status === 'missing' && c.markerExists).length;
    const replacedContextCount = contextCoverage.filter(c => c.status === 'macro').length;

    return {
        nodes,
        sourceNodes,
        promptNodes,
        sinkNode,
        edges,
        unattached,
        contextCoverage,
        stats: {
            totalPrompts: promptNodes.length,
            enabledPrompts: activeCount,
            totalTokensEst: activeTokens,
            readBeforeWriteCount,
            undefinedVarCount,
            deadWriteCount,
            duplicateContextCount,
            missingContextCount,
            replacedContextCount,
            edgeCount: edges.length,
        },
    };
}

// Deterministic Blender-like Left->Right layered auto-layout (<10 ms for 100+ nodes).
export function computeAutoLayout(graph, frames = []) {
    const positions = {};
    if (!graph || !Array.isArray(graph.nodes)) return positions;

    const COL_W = 324;
    const ROW_GAP = 40;
    const BASE_H = 104;
    const SOCK_H = 22;

    const estH = node => {
        const rows = Math.max(node.inputs?.length || 0, node.outputs?.length || 0);
        return BASE_H + rows * SOCK_H;
    };

    // Column 0: Context sources
    let srcY = 60;
    for (const s of (graph.sourceNodes || [])) {
        positions[s.id] = { x: 40, y: srcY };
        srcY += estH(s) + ROW_GAP;
    }

    const pNodes = graph.promptNodes || [];
    const perCol = pNodes.length <= 6 ? Math.max(1, Math.min(3, pNodes.length))
        : (pNodes.length <= 18 ? 4 : Math.min(7, Math.ceil(Math.sqrt(pNodes.length * 0.85))));

    const frameByNode = new Map();
    for (const f of (Array.isArray(frames) ? frames : [])) {
        for (const nid of (f.nodeIds || [])) {
            if (!frameByNode.has(nid)) frameByNode.set(nid, f.id);
        }
    }

    const columns = [];
    let curCol = [];
    let lastFrame = null;
    for (let i = 0; i < pNodes.length; i++) {
        const n = pNodes[i];
        const fid = frameByNode.get(n.id) || null;
        if (curCol.length >= perCol || (fid && lastFrame && fid !== lastFrame && curCol.length > 0)) {
            columns.push(curCol);
            curCol = [];
        }
        curCol.push(n);
        lastFrame = fid;
    }
    if (curCol.length) columns.push(curCol);

    let maxX = 40 + COL_W;
    for (let c = 0; c < columns.length; c++) {
        const x = 40 + (c + 1) * COL_W;
        maxX = Math.max(maxX, x);
        let y = 60;
        for (const n of columns[c]) {
            positions[n.id] = { x, y };
            y += estH(n) + ROW_GAP;
        }
    }

    if (graph.sinkNode) {
        const sinkX = maxX + COL_W;
        const sinkY = Math.max(80, Math.round((srcY - 120) / 2));
        positions[graph.sinkNode.id] = { x: sinkX, y: sinkY };
    }

    return positions;
}

// Smooth Blender-style cubic Bezier wire path (supports optional reroute waypoints).
export function computeBezierPath(x1, y1, x2, y2, waypoints = null) {
    const pts = [{ x: x1, y: y1 }, ...(Array.isArray(waypoints) ? waypoints : []), { x: x2, y: y2 }];
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = Math.abs(b.x - a.x);
        const curve = Math.max(46, Math.min(220, dx * 0.52));
        const c1x = a.x + curve;
        const c2x = b.x - curve;
        d += ` C ${c1x.toFixed(1)} ${a.y.toFixed(1)}, ${c2x.toFixed(1)} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
    return d;
}

// Evaluates the exact geometric midpoint (x, y) & direction angle along a Bezier noodle
// (including reroute waypoints), used to center --(1)-- order bubbles on flow wires.
export function evalBezierMidpoint(x1, y1, x2, y2, waypoints = null) {
    const pts = [{ x: x1, y: y1 }, ...(Array.isArray(waypoints) ? waypoints : []), { x: x2, y: y2 }];
    const segIdx = Math.floor((pts.length - 1) / 2);
    const a = pts[segIdx];
    const b = pts[segIdx + 1];
    const dx = Math.abs(b.x - a.x);
    const curve = Math.max(46, Math.min(220, dx * 0.52));
    const c1x = a.x + curve, c1y = a.y;
    const c2x = b.x - curve, c2y = b.y;
    // Cubic Bezier at t = 0.5: (1/8)P0 + (3/8)P1 + (3/8)P2 + (1/8)P3
    const mx = 0.125 * a.x + 0.375 * c1x + 0.375 * c2x + 0.125 * b.x;
    const my = 0.125 * a.y + 0.375 * c1y + 0.375 * c2y + 0.125 * b.y;
    // Tangent at t = 0.5: 0.75*(P1-P0) + 1.5*(P2-P1) + 0.75*(P3-P2)
    const tx = 0.75 * (c1x - a.x) + 1.5 * (c2x - c1x) + 0.75 * (b.x - c2x);
    const ty = 0.75 * (c1y - a.y) + 1.5 * (c2y - c1y) + 0.75 * (b.y - c2y);
    return { x: mx, y: my, angleDeg: Math.atan2(ty, tx) * (180 / Math.PI) };
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    return (ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy))
        && (ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy));
}

// Checks whether a cut/reroute line segment (ax,ay)-(bx,by) crosses a cubic Bezier noodle.
export function segmentHitsBezier(ax, ay, bx, by, x1, y1, x2, y2, steps = 16) {
    const dx = Math.abs(x2 - x1);
    const curve = Math.max(46, Math.min(220, dx * 0.52));
    const c1x = x1 + curve, c1y = y1;
    const c2x = x2 - curve, c2y = y2;
    let px = x1, py = y1;
    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const qx = u * u * u * x1 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x2;
        const qy = u * u * u * y1 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y2;
        if (segmentsIntersect(ax, ay, bx, by, px, py, qx, qy)) {
            return { hit: true, x: (px + qx) / 2, y: (py + qy) / 2 };
        }
        px = qx; py = qy;
    }
    return { hit: false };
}

// Read-only compiled prompt stack preview up to a given nodeId (or entire preset).
// Never mutates SillyTavern variables or triggers any AI generation.
export function compileDryRunStack({ graph, upToNodeId = null, env = {}, previewFn = null } = {}) {
    const nodes = graph?.promptNodes || [];
    const localSim = { ...(env.localVars || {}) };
    const globalSim = { ...(env.globalVars || {}) };
    const steps = [];
    let totalTokensEst = 0;

    for (const n of nodes) {
        let resolvedText = n.rawContent || '';
        let skippedWrites = [];
        if (n.enabled) {
            if (typeof previewFn === 'function') {
                const res = previewFn(resolvedText, { ...env, localVars: localSim, globalVars: globalSim });
                resolvedText = res?.text ?? resolvedText;
                skippedWrites = Array.isArray(res?.skippedWrites) ? res.skippedWrites : [];
            }
            const setRe = /\{\{(setvar|setglobalvar)::([^:{}]+)::([^{}]*)\}\}/gi;
            let sm;
            while ((sm = setRe.exec(n.rawContent || '')) !== null) {
                if (sm[1].toLowerCase() === 'setglobalvar') globalSim[sm[2].trim()] = sm[3];
                else localSim[sm[2].trim()] = sm[3];
            }
            totalTokensEst += estimateTokens(resolvedText);
        }
        steps.push({
            id: n.id,
            orderNum: n.orderNum,
            name: n.name,
            role: n.role,
            nodeKind: n.nodeKind,
            enabled: n.enabled,
            tokensEst: n.enabled ? estimateTokens(resolvedText) : 0,
            resolvedText: n.enabled ? resolvedText : '[Muted — bypassed]',
            skippedWrites,
        });
        if (upToNodeId && n.id === upToNodeId) break;
    }

    return {
        steps,
        totalTokensEst,
        localVars: localSim,
        globalVars: globalSim,
    };
}

// Pure diff between two prompt-preset snapshots ({ prompts, order }) (Batch 18D.1).
export function diffPromptSnapshots(base, current) {
    const bPrompts = new Map((base?.prompts || []).filter(p => p && p.identifier).map(p => [String(p.identifier), p]));
    const cPrompts = new Map((current?.prompts || []).filter(p => p && p.identifier).map(p => [String(p.identifier), p]));
    const bOrd = new Map();
    const cOrd = new Map();
    (base?.order || []).forEach((o, i) => {
        if (o && o.identifier) bOrd.set(String(o.identifier), { idx: i + 1, enabled: o.enabled !== false });
    });
    (current?.order || []).forEach((o, i) => {
        if (o && o.identifier) cOrd.set(String(o.identifier), { idx: i + 1, enabled: o.enabled !== false });
    });

    const added = [];
    const removed = [];
    const reordered = [];
    const toggled = [];
    const edited = [];
    const byId = {};

    const allIds = new Set([...bOrd.keys(), ...cOrd.keys()]);
    for (const id of allIds) {
        const bo = bOrd.get(id);
        const co = cOrd.get(id);
        const bp = bPrompts.get(id);
        const cp = cPrompts.get(id);
        const name = String(cp?.name || bp?.name || id);
        if (!bo && co) {
            const rec = { id, name, kind: 'added', toOrder: co.idx, enabled: co.enabled };
            added.push(rec);
            byId[id] = rec;
            continue;
        }
        if (bo && !co) {
            const rec = { id, name, kind: 'removed', fromOrder: bo.idx };
            removed.push(rec);
            byId[id] = rec;
            continue;
        }
        const tags = [];
        if (bo.idx !== co.idx) {
            tags.push('reordered');
            reordered.push({ id, name, fromOrder: bo.idx, toOrder: co.idx });
        }
        if (bo.enabled !== co.enabled) {
            tags.push('toggled');
            toggled.push({ id, name, fromEnabled: bo.enabled, toEnabled: co.enabled });
        }
        const bText = String(bp?.content || '');
        const cText = String(cp?.content || '');
        const bMeta = `${bp?.name || ''}|${bp?.role || ''}|${bp?.injection_position ?? 0}|${bp?.injection_depth ?? 4}`;
        const cMeta = `${cp?.name || ''}|${cp?.role || ''}|${cp?.injection_position ?? 0}|${cp?.injection_depth ?? 4}`;
        if (bText !== cText || bMeta !== cMeta) {
            tags.push('edited');
            edited.push({ id, name, deltaChars: cText.length - bText.length });
        }
        if (tags.length) {
            byId[id] = { id, name, kind: tags[0], tags, fromOrder: bo.idx, toOrder: co.idx, fromEnabled: bo.enabled, toEnabled: co.enabled };
        }
    }

    const totalChanges = Object.keys(byId).length;
    return { added, removed, reordered, toggled, edited, totalChanges, byId };
}

function escXml(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// Standalone vector SVG architecture diagram exporter for Prompt Studio (Batch 18D.1).
export function exportGraphSvg({ graph, positions = {}, frames = [], presetName = 'Preset' } = {}) {
    const nodes = graph?.nodes || [];
    const edges = graph?.edges || [];
    const NODE_W = 248;
    const NODE_H = 110;
    const PAD = 48;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const rectOf = id => {
        const p = positions[id] || { x: 0, y: 0 };
        return { x: Number(p.x) || 0, y: Number(p.y) || 0, w: NODE_W, h: NODE_H };
    };
    for (const n of nodes) {
        const r = rectOf(n.id);
        minX = Math.min(minX, r.x);
        minY = Math.min(minY, r.y);
        maxX = Math.max(maxX, r.x + r.w);
        maxY = Math.max(maxY, r.y + r.h);
    }
    if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 800; maxY = 480; }
    const headerH = 44;
    const vbX = Math.floor(minX - PAD);
    const vbY = Math.floor(minY - PAD - headerH);
    const vbW = Math.max(640, Math.ceil(maxX - minX + PAD * 2));
    const vbH = Math.max(360, Math.ceil(maxY - minY + PAD * 2 + headerH));

    const headerColor = n => {
        if (n.kind === 'source') return '#155e75';
        if (n.kind === 'sink') return '#166534';
        if (n.nodeKind === 'marker') return '#0f766e';
        if (n.nodeKind === 'depth') return '#7e22ce';
        if (n.nodeKind === 'user') return '#1d4ed8';
        if (n.nodeKind === 'assistant') return '#9d174d';
        return '#b45309';
    };
    const edgeColor = e => {
        if (e.readBeforeWrite) return '#ef4444';
        if (e.type === 'local') return '#f59e0b';
        if (e.type === 'global') return '#c084fc';
        if (e.type === 'context') return '#22d3ee';
        if (e.type === 'outlet') return '#f472b6';
        return '#2dd4bf';
    };

    const scale = Math.min(1, 2400 / vbW, 1600 / vbH);
    const outW = Math.round(vbW * scale);
    const outH = Math.round(vbH * scale);
    const parts = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${outW}" height="${outH}" font-family="Segoe UI, system-ui, sans-serif">`);
    parts.push(`<rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="#151821"/>`);
    // Title banner
    parts.push(`<text x="${vbX + 20}" y="${vbY + 28}" fill="#eef1f7" font-size="16" font-weight="700">SillyTavern+ Prompt Studio — ${escXml(presetName)}</text>`);
    parts.push(`<text x="${vbX + vbW - 20}" y="${vbY + 28}" fill="#94a3b8" font-size="12" text-anchor="end">${nodes.length} nodes · ${edges.length} wires</text>`);

    // Frames
    for (const f of frames || []) {
        const ids = Array.isArray(f.nodeIds) ? f.nodeIds.filter(id => positions[id]) : [];
        if (!ids.length) continue;
        let fx1 = Infinity, fy1 = Infinity, fx2 = -Infinity, fy2 = -Infinity;
        for (const id of ids) {
            const r = rectOf(id);
            fx1 = Math.min(fx1, r.x - 18); fy1 = Math.min(fy1, r.y - 34);
            fx2 = Math.max(fx2, r.x + r.w + 18); fy2 = Math.max(fy2, r.y + r.h + 18);
        }
        const col = f.color || '#64748b';
        parts.push(`<rect x="${fx1}" y="${fy1}" width="${fx2 - fx1}" height="${fy2 - fy1}" rx="12" fill="${escXml(col)}" fill-opacity="0.12" stroke="${escXml(col)}" stroke-opacity="0.6" stroke-width="1.5"/>`);
        parts.push(`<text x="${fx1 + 12}" y="${fy1 + 20}" fill="#e2e8f0" font-size="12" font-weight="700">${escXml(f.name || 'Frame')}</text>`);
    }

    // Wires & flow bubbles
    for (const e of edges) {
        const a = rectOf(e.fromNode);
        const b = rectOf(e.toNode);
        const x1 = a.x + a.w, y1 = a.y + (e.type === 'flow' ? 28 : 66);
        const x2 = b.x, y2 = b.y + (e.type === 'flow' ? 28 : 66);
        const d = computeBezierPath(x1, y1, x2, y2);
        const col = edgeColor(e);
        const dash = e.readBeforeWrite ? ' stroke-dasharray="6 4"' : (e.muted ? ' stroke-dasharray="3 4"' : '');
        const op = e.muted ? '0.35' : '0.88';
        parts.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="${e.type === 'flow' ? 2.4 : 1.8}" stroke-opacity="${op}"${dash}/>`);
        if (e.type === 'flow' && Number.isFinite(e.stepNumber)) {
            const mid = evalBezierMidpoint(x1, y1, x2, y2);
            parts.push(`<circle cx="${mid.x.toFixed(1)}" cy="${mid.y.toFixed(1)}" r="10" fill="#151821" stroke="${col}" stroke-width="1.8"/>`);
            parts.push(`<text x="${mid.x.toFixed(1)}" y="${(mid.y + 4).toFixed(1)}" fill="#e2e8f0" font-size="10" font-weight="700" text-anchor="middle">${e.stepNumber}</text>`);
        }
    }

    // Nodes
    for (const n of nodes) {
        const r = rectOf(n.id);
        const op = n.enabled === false ? '0.45' : '1';
        parts.push(`<g opacity="${op}">`);
        parts.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="9" fill="#1f2430" stroke="#394154" stroke-width="1.5"/>`);
        parts.push(`<path d="M ${r.x} ${r.y + 9} Q ${r.x} ${r.y} ${r.x + 9} ${r.y} L ${r.x + r.w - 9} ${r.y} Q ${r.x + r.w} ${r.y} ${r.x + r.w} ${r.y + 9} L ${r.x + r.w} ${r.y + 28} L ${r.x} ${r.y + 28} Z" fill="${headerColor(n)}"/>`);
        let tx = r.x + 10;
        if (n.kind === 'prompt' && Number.isFinite(n.orderNum)) {
            parts.push(`<circle cx="${r.x + 16}" cy="${r.y + 14}" r="9" fill="#14161c"/>`);
            parts.push(`<text x="${r.x + 16}" y="${r.y + 18}" fill="#f8fafc" font-size="10" font-weight="700" text-anchor="middle">${n.orderNum}</text>`);
            tx = r.x + 30;
        }
        const title = String(n.name || n.id).slice(0, 26);
        parts.push(`<text x="${tx}" y="${r.y + 18}" fill="#ffffff" font-size="12" font-weight="700">${escXml(title)}</text>`);
        const meta = n.kind === 'prompt'
            ? `${n.nodeKind || 'system'} · ~${n.tokensEst || 0} tok${n.enabled === false ? ' · muted' : ''}`
            : (n.kind === 'source' ? 'Context source' : 'Compiled prompt output');
        parts.push(`<text x="${r.x + 10}" y="${r.y + 48}" fill="#94a3b8" font-size="11">${escXml(meta)}</text>`);
        const snip = String(n.snippet || '').replace(/\s+/g, ' ').slice(0, 38);
        if (snip) parts.push(`<text x="${r.x + 10}" y="${r.y + 70}" fill="#cbd5e1" font-size="11">${escXml(snip)}</text>`);
        parts.push(`</g>`);
    }

    parts.push(`</svg>`);
    return parts.join('\n');
}
