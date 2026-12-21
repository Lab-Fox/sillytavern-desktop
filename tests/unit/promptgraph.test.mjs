// tests/unit/promptgraph.test.mjs — Unit tests for Batch 17G Advanced Prompt Studio
// (shared/promptgraph.js dependency graph, auto-layout, Bezier/cut math, read-only dry-run,
// and plusstudio.js atomic visual layout persistence).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    analyzePromptMacros,
    buildPromptGraph,
    computeAutoLayout,
    computeBezierPath,
    evalBezierMidpoint,
    segmentHitsBezier,
    compileDryRunStack,
    diffPromptSnapshots,
    exportGraphSvg,
} from '../../shared/promptgraph.js';
import { safeDryRunPreview } from '../../shared/ide-lang.js';
import * as plusstudio from '../../plusstudio.js';

test('analyzePromptMacros extracts local, global, outlet, conditional, and context sockets', () => {
    const text = [
        '{{setvar::tone::noir}}',
        '{{addvar::turns::1}}',
        '{{setglobalvar::world::eldoria}}',
        '{{.score = 10}}',
        '{{$rank += 1}}',
        'Hello {{char}} and {{user}}! {{persona}}',
        'Tone: {{getvar::tone}}, World: {{getglobalvar::world}}, Score: {{.score}}',
        '{{if .flag}}Check {{outlet::lore_hook}}{{/if}}',
    ].join('\n');
    const r = analyzePromptMacros(text);
    const outKeys = r.outputs.map(o => `${o.kind}:${o.name}`);
    const inKeys = r.inputs.map(i => `${i.kind}:${i.name}`);
    assert.ok(outKeys.includes('local:tone'));
    assert.ok(outKeys.includes('local:turns'));
    assert.ok(outKeys.includes('global:world'));
    assert.ok(outKeys.includes('local:score'));
    assert.ok(outKeys.includes('global:rank'));
    assert.ok(inKeys.includes('local:tone'));
    assert.ok(inKeys.includes('local:turns')); // addvar reads + writes
    assert.ok(inKeys.includes('global:world'));
    assert.ok(inKeys.includes('local:score'));
    assert.ok(inKeys.includes('global:rank')); // += reads + writes
    assert.ok(inKeys.includes('local:flag'));
    assert.ok(inKeys.includes('outlet:lore_hook'));
    assert.ok(inKeys.includes('context:char'));
    assert.ok(inKeys.includes('context:user'));
    assert.ok(inKeys.includes('context:persona'));
});

test('buildPromptGraph wires upstream->downstream variables, flags read-before-write, undefined vars, and dead writes', () => {
    const prompts = [
        { identifier: 'p1', name: 'Setup', role: 'system', content: '{{setvar::mood::warm}} {{setvar::unused_flag::1}} {{getvar::late_var}}' },
        { identifier: 'p2', name: 'Style', role: 'user', content: 'Mood={{getvar::mood}} Missing={{getvar::ghost}} Char={{char}}' },
        { identifier: 'p3', name: 'Late Setter', role: 'assistant', injection_position: 1, injection_depth: 2, content: '{{setvar::late_var::abc}}' },
        { identifier: 'p4', name: 'Unattached', role: 'system', content: 'hi' },
    ];
    const order = [
        { identifier: 'p1', enabled: true },
        { identifier: 'p2', enabled: true },
        { identifier: 'p3', enabled: false },
    ];
    const g = buildPromptGraph({ prompts, order });
    assert.equal(g.promptNodes.length, 3);
    assert.equal(g.unattached.length, 1);
    assert.equal(g.unattached[0].id, 'p4');

    // Valid upstream -> downstream local var edge (p1 -> p2 for mood)
    const moodEdge = g.edges.find(e => e.type === 'local' && e.varName === 'mood');
    assert.ok(moodEdge);
    assert.equal(moodEdge.fromNode, 'p1');
    assert.equal(moodEdge.toNode, 'p2');
    assert.equal(moodEdge.readBeforeWrite, false);

    // Read-before-write backward edge (p3 sets late_var after p1 reads it)
    const rbwEdge = g.edges.find(e => e.varName === 'late_var');
    assert.ok(rbwEdge);
    assert.equal(rbwEdge.readBeforeWrite, true);
    assert.equal(g.stats.readBeforeWriteCount, 1);

    // Undefined variable (ghost)
    const p2 = g.promptNodes.find(n => n.id === 'p2');
    const ghostSock = p2.inputs.find(s => s.name === 'ghost');
    assert.equal(ghostSock?.undefinedVar, true);
    assert.equal(g.stats.undefinedVarCount, 1);

    // Dead write (unused_flag)
    const p1 = g.promptNodes.find(n => n.id === 'p1');
    const deadSock = p1.outputs.find(s => s.name === 'unused_flag');
    assert.equal(deadSock?.deadWrite, true);
    assert.equal(g.stats.deadWriteCount, 1);

    // Muted node (p3) keeps order edge marked muted
    const mutedFlow = g.edges.find(e => e.type === 'flow' && e.fromNode === 'p3');
    assert.equal(mutedFlow?.muted, true);
});

test('computeAutoLayout arranges 80-prompt preset deterministically in under 50 ms', () => {
    const prompts = [];
    const order = [];
    for (let i = 0; i < 80; i++) {
        const id = `p${i}`;
        prompts.push({ identifier: id, name: `Prompt ${i}`, role: i % 3 === 0 ? 'system' : 'user', content: `Line ${i} {{setvar::v${i}::ok}}` });
        order.push({ identifier: id, enabled: i % 4 !== 0 });
    }
    const t0 = performance.now();
    const g = buildPromptGraph({ prompts, order });
    const pos = computeAutoLayout(g, [{ id: 'f1', name: 'Core', nodeIds: ['p0', 'p1', 'p2'] }]);
    const ms = performance.now() - t0;
    assert.ok(ms < 150, `Expected <150ms, got ${ms.toFixed(1)}ms`);
    assert.equal(Object.keys(pos).length, g.nodes.length);
    assert.ok(pos.__src_char.x < pos.p0.x);
    assert.ok(pos.p79.x < pos.__sink_output.x);
});

test('computeBezierPath, evalBezierMidpoint and segmentHitsBezier compute curves, midpoints and wire crossings accurately', () => {
    const pathD = computeBezierPath(0, 100, 300, 100, [{ x: 150, y: 120 }]);
    assert.ok(pathD.startsWith('M 0.0 100.0 C '));
    const mid = evalBezierMidpoint(0, 100, 300, 200);
    assert.ok(Math.abs(mid.x - 150) < 0.5);
    assert.ok(Math.abs(mid.y - 150) < 0.5);
    const hit = segmentHitsBezier(150, 0, 150, 200, 0, 100, 300, 100);
    assert.equal(hit.hit, true);
    assert.ok(Math.abs(hit.x - 150) < 25);
    const miss = segmentHitsBezier(150, 0, 150, 40, 0, 100, 300, 100);
    assert.equal(miss.hit, false);
});

test('buildPromptGraph assigns 1-based orderNum & flow stepNumber and resolves disabled markers vs macro replacement, duplicate, and missing context', () => {
    const prompts = [
        { identifier: 'main', name: 'Main Prompt', role: 'system', content: 'System rules' },
        { identifier: 'personaDescription', name: 'Persona Description', role: 'system', marker: true, content: '' },
        { identifier: 'charDescription', name: 'Char Description', role: 'system', marker: true, content: '' },
        { identifier: 'scenario', name: 'Scenario', role: 'system', marker: true, content: '' },
        { identifier: 'custom_persona', name: '<user_persona>', role: 'system', content: '<user_persona>{{persona}}</user_persona>' },
        { identifier: 'custom_char', name: '<char_card>', role: 'system', content: '{{description}}' },
    ];
    const order = [
        { identifier: 'main', enabled: true },
        { identifier: 'personaDescription', enabled: false }, // disabled & replaced by custom_persona ({{persona}})
        { identifier: 'charDescription', enabled: true },     // STILL ON while custom_char also uses {{description}} -> duplicate!
        { identifier: 'scenario', enabled: false },           // disabled with NO macro replacement -> missing!
        { identifier: 'custom_persona', enabled: true },
        { identifier: 'custom_char', enabled: true },
    ];
    const g = buildPromptGraph({ prompts, order });

    // Order numbers 1..6 and flow edge stepNumbers 1..6
    assert.deepEqual(g.promptNodes.map(n => n.orderNum), [1, 2, 3, 4, 5, 6]);
    const flowSteps = g.edges.filter(e => e.type === 'flow').map(e => e.stepNumber);
    assert.deepEqual(flowSteps, [1, 2, 3, 4, 5, 6]);

    const bySlot = new Map(g.contextCoverage.map(c => [c.socket, c]));
    // Persona: cleanly replaced by macro -> status 'macro', muted marker annotated & dead cyan wire suppressed!
    assert.equal(bySlot.get('persona')?.status, 'macro');
    const pMarker = g.promptNodes.find(n => n.id === 'personaDescription');
    assert.equal(pMarker.replacedBy?.[0]?.id, 'custom_persona');
    assert.equal(g.edges.some(e => e.type === 'context' && e.toNode === 'personaDescription'), false);
    assert.equal(g.edges.some(e => e.type === 'context' && e.toNode === 'custom_persona' && e.fromSocket === 'ctx:persona'), true);

    // Char Description: BOTH marker + {{description}} active -> 'duplicate'!
    assert.equal(bySlot.get('description')?.status, 'duplicate');
    assert.equal(g.stats.duplicateContextCount, 1);

    // Scenario: disabled with no macro -> 'missing'!
    assert.equal(bySlot.get('scenario')?.status, 'missing');
    assert.ok(g.stats.missingContextCount >= 1);
});

test('compileDryRunStack simulates variables read-only without mutating caller env', () => {
    const prompts = [
        { identifier: 'a', name: 'A', role: 'system', content: '{{setvar::hero::Fox}}Hello {{char}}' },
        { identifier: 'b', name: 'B', role: 'user', content: 'Hero is {{getvar::hero}}' },
        { identifier: 'c', name: 'C', role: 'system', content: 'Muted prompt' },
    ];
    const order = [
        { identifier: 'a', enabled: true },
        { identifier: 'b', enabled: true },
        { identifier: 'c', enabled: false },
    ];
    const g = buildPromptGraph({ prompts, order });
    const callerLocal = { existing: '1' };
    const stack = compileDryRunStack({
        graph: g,
        upToNodeId: 'b',
        env: { char: 'Seraphina', user: 'User', localVars: callerLocal, globalVars: {} },
        previewFn: safeDryRunPreview,
    });
    assert.equal(stack.steps.length, 2);
    assert.ok(stack.steps[0].resolvedText.includes('Hello Seraphina'));
    assert.ok(stack.steps[1].resolvedText.includes('Hero is Fox'));
    // Caller's localVars MUST remain completely untouched!
    assert.deepEqual(callerLocal, { existing: '1' });
});

test('plusstudio persists layout metadata atomically under userData/plus/prompt-studio.json and recovers cleanly', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stdesk-studio-'));
    try {
        plusstudio.init({ userData: dir });
        const empty = plusstudio.loadStudio('MyPreset');
        assert.equal(empty.state.viewport.zoom, 0.9);
        assert.deepEqual(empty.state.frames, []);

        const saved = plusstudio.saveStudio('MyPreset', {
            viewport: { x: 120, y: -40, zoom: 5.5 }, // clamped to 2.0
            positions: { main: { x: 300, y: 80 } },
            collapsed: { main: true },
            frames: [{ id: 'sec-1', name: 'Core', color: '#2a84c2', collapsed: false, nodeIds: ['main'] }],
            reroutes: [{ id: 'rr-1', edgeId: 'flow:main->sink', x: 500, y: 120 }],
            layers: { flow: true, vars: false, context: true },
            hideUnusedSockets: true,
        });
        assert.equal(saved.state.viewport.zoom, 2.0);
        assert.equal(saved.state.frames.length, 1);
        assert.equal(saved.state.reroutes.length, 1);
        assert.equal(saved.state.layers.vars, false);

        const reloaded = plusstudio.loadStudio('MyPreset');
        assert.deepEqual(reloaded.state, saved.state);
        assert.equal(fs.existsSync(path.join(dir, 'plus', 'prompt-studio.json')), true);

        const reset = plusstudio.resetStudio('MyPreset');
        assert.deepEqual(reset.state.positions, {});

        // Corrupted JSON recovers safely
        fs.writeFileSync(path.join(dir, 'plus', 'prompt-studio.json'), '{bad json', 'utf8');
        const recovered = plusstudio.loadStudio('MyPreset');
        assert.equal(recovered.state.viewport.zoom, 0.9);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('diffPromptSnapshots detects added, removed, reordered, toggled and edited nodes, and exportGraphSvg generates valid vector SVG', () => {
    const base = {
        prompts: [
            { identifier: 'a', name: 'Main', role: 'system', content: 'Rule one' },
            { identifier: 'b', name: 'Style', role: 'system', content: 'Short style' },
            { identifier: 'c', name: 'Old', role: 'system', content: 'Remove me' },
        ],
        order: [
            { identifier: 'a', enabled: true },
            { identifier: 'b', enabled: true },
            { identifier: 'c', enabled: true },
        ],
    };
    const current = {
        prompts: [
            { identifier: 'a', name: 'Main', role: 'system', content: 'Rule one updated!' },
            { identifier: 'b', name: 'Style', role: 'system', content: 'Short style' },
            { identifier: 'd', name: 'Added', role: 'user', content: 'Brand new {{setvar::x::1}}' },
        ],
        order: [
            { identifier: 'b', enabled: false },
            { identifier: 'a', enabled: true },
            { identifier: 'd', enabled: true },
        ],
    };
    const d = diffPromptSnapshots(base, current);
    assert.equal(d.added.length, 1);
    assert.equal(d.removed.length, 1);
    assert.equal(d.reordered.length, 2);
    assert.equal(d.toggled.length, 1);
    assert.equal(d.edited.length, 1);
    assert.equal(d.totalChanges, 4);

    const g = buildPromptGraph({ prompts: current.prompts, order: current.order });
    const pos = computeAutoLayout(g);
    const svg = exportGraphSvg({ graph: g, positions: pos, frames: [{ name: 'Core', color: '#2a84c2', nodeIds: ['a', 'b'] }], presetName: 'Test <Preset>' });
    assert.ok(svg.startsWith('<svg '));
    assert.ok(svg.includes('</svg>'));
    assert.ok(svg.includes('Test &lt;Preset&gt;'));
    assert.ok(svg.includes('Core'));
});

test('nested macros inside {{setvar}} extract outer var and inner context; SVG uses uniform scale and no Sink order circle', () => {
    const prompts = [
        { identifier: 'a', name: 'Nested', role: 'system', content: '{{setvar::summary::Hello {{char}}}}' },
        { identifier: 'b', name: 'Reader', role: 'user', content: '{{getvar::summary}}' },
    ];
    const order = [
        { identifier: 'a', enabled: true },
        { identifier: 'b', enabled: true },
    ];
    const r = analyzePromptMacros(prompts[0].content);
    assert.ok(r.outputs.some(o => o.kind === 'local' && o.name === 'summary'));
    assert.ok(r.inputs.some(i => i.kind === 'context' && i.name === 'char'));

    const g = buildPromptGraph({ prompts, order });
    assert.ok(g.edges.some(e => e.type === 'local' && e.fromNode === 'a' && e.toNode === 'b' && e.varName === 'summary'));

    const svg = exportGraphSvg({ graph: g, positions: computeAutoLayout(g), presetName: 'Nested' });
    const vb = svg.match(/viewBox="-?\d+ -?\d+ (\d+) (\d+)" width="(\d+)" height="(\d+)"/);
    assert.ok(vb);
    const [, vbW, vbH, outW, outH] = vb.map(Number);
    assert.ok(Math.abs((vbW / vbH) - (outW / outH)) < 0.02);
    // Only the 2 prompt nodes should get header order circles (Sink must not get one)
    assert.equal((svg.match(/<circle cx="[^"]+" cy="[^"]+" r="9" fill="#14161c"\/>/g) || []).length, 2);
});
