import test from 'node:test';
import assert from 'node:assert/strict';
import {
    extractMacros,
    scrapeVariables,
    analyzePromptText,
    safeDryRunPreview,
    computeFoldRange,
} from '../../shared/ide-lang.js';

test('scrapeVariables discovers local, global, experimental, and outlet variables', () => {
    const res = scrapeVariables([
        { identifier: 'p1', name: 'Init', orderIdx: 0, content: '{{setvar::mood::calm}}{{setglobalvar::world_era::modern}}{{.hp = 100}}{{$theme = dark}}{{outlet::rules}}' },
    ], { chat_flag: '1' }, { g_init: 'yes' });
    assert.equal(res.local.has('mood'), true);
    assert.equal(res.local.has('hp'), true);
    assert.equal(res.local.has('chat_flag'), true);
    assert.equal(res.global.has('world_era'), true);
    assert.equal(res.global.has('theme'), true);
    assert.equal(res.global.has('g_init'), true);
    assert.equal(res.outlets.has('rules'), true);
});

test('analyzePromptText catches unclosed macros, unclosed {{if}}, typos, XML mismatches, and undefined vars', () => {
    const clean = '<user_persona>\n{{persona}}\n{{// comment}}\n{{if 1}}ok{{/if}}\n</user_persona>';
    assert.deepEqual(analyzePromptText(clean, { checkVars: true }), []);

    const unclosed = 'Hello {{char';
    const d1 = analyzePromptText(unclosed);
    assert.equal(d1.some(d => d.severity === 'error' && /Unclosed macro/i.test(d.message)), true);

    const badIf = '{{if true}}hello';
    const d2 = analyzePromptText(badIf);
    assert.equal(d2.some(d => d.severity === 'error' && /Unclosed "\{\{if\}\}"/i.test(d.message)), true);

    const typo = 'Hi {{chra}}!';
    const d3 = analyzePromptText(typo);
    assert.equal(d3.some(d => /Did you mean "\{\{char\}\}"/i.test(d.message)), true);

    const badXml = '<rules>\nKeep it tight.\n</rulez>';
    const d4 = analyzePromptText(badXml);
    assert.equal(d4.some(d => /rulez/i.test(d.message)), true);
    assert.equal(d4.some(d => /Unclosed XML tag "<rules>"/i.test(d.message)), true);

    const undefVar = '{{getvar::missing_var}}';
    const d5 = analyzePromptText(undefVar, { checkVars: true, localVars: new Set(['present_var']) });
    assert.equal(d5.some(d => /missing_var/i.test(d.message)), true);

    const badRegex = analyzePromptText('(unclosed', { regexMode: true });
    assert.equal(badRegex.some(d => d.severity === 'error' && /Invalid regex/i.test(d.message)), true);
});

test('safeDryRunPreview resolves read-only values and NEVER executes write macros', () => {
    const localVars = { mood: 'happy' };
    const src = 'Hi {{char}} and {{user}}! {{// note}} Mood={{getvar::mood}}. {{setvar::mood::angry}} {{.x = 5}}';
    const res = safeDryRunPreview(src, { char: 'Seraphina', user: 'Fox', localVars });
    assert.equal(res.text.includes('Hi Seraphina and Fox!'), true);
    assert.equal(res.text.includes('Mood=happy.'), true);
    assert.equal(res.text.includes('dry-run skipped: setvar'), true);
    assert.equal(res.skippedWrites.length, 2);
    // Input variable object strictly untouched!
    assert.equal(localVars.mood, 'happy');
});

test('computeFoldRange folds XML blocks, multiline {{if}}, and Markdown headings', () => {
    const lines = [
        '<rules>',
        '  Line 1',
        '</rules>',
        '{{if cond}}',
        '  body',
        '{{/if}}',
        '# Section',
        'text',
        '# Next',
    ];
    const get = n => lines[n - 1];
    assert.deepEqual(computeFoldRange(lines[0], 1, get, lines.length), { endLine: 3 });
    assert.deepEqual(computeFoldRange(lines[3], 4, get, lines.length), { endLine: 6 });
    assert.deepEqual(computeFoldRange(lines[6], 7, get, lines.length), { endLine: 8 });
    assert.equal(extractMacros('{{a}} and {{b}}').length, 2);
});

test('analyzePromptText accepts {{elseif}} inside {{if}} and flags orphan {{elseif}}', () => {
    const ok = '{{if 1}}a{{elseif 2}}b{{else}}c{{/if}}';
    assert.deepEqual(analyzePromptText(ok), []);
    const orphan = '{{elseif 2}}oops';
    assert.equal(analyzePromptText(orphan).some(d => d.severity === 'error' && /elseif/i.test(d.message)), true);
});
