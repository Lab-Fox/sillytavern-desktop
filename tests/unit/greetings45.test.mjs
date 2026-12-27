import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    STORAGE_KEY,
    DEFAULT_OPTS,
    cleanOpts,
    hasAnyOption,
    parseExtraSigns,
    cleanGreeting,
    diffGreeting,
    previewCard,
    isGreetingOnlyChat,
    applyToGreetingChat,
    buildAiRegexes,
    sampleAiReply,
    applyRegexScripts,
} from '../../shared/greetings.js';

describe('shared/greetings (Batch 45)', () => {
    it('exports expected storage key and normalizes options', () => {
        assert.equal(STORAGE_KEY, 'stdesk-greetings.style');
        assert.deepEqual(cleanOpts(null), DEFAULT_OPTS);
        assert.deepEqual(cleanOpts({ stars: 'wrap', quotes: 1, bold: true, repair: 'yes', extra: '~ `' }), {
            stars: 'wrap',
            quotes: false,
            bold: true,
            repair: false,
            extra: '~ `',
        });
        assert.equal(hasAnyOption({ stars: 'off', quotes: false, bold: false, repair: false, extra: '' }), false);
        assert.equal(hasAnyOption({ stars: 'off', extra: '~' }), true);
    });

    it('parses extra signs safely without splitting repeated identical symbols', () => {
        assert.deepEqual(parseExtraSigns('~ `'), ['~', '`']);
        assert.deepEqual(parseExtraSigns('~, _'), ['~', '_']);
        assert.deepEqual(parseExtraSigns('--- ~~ ~`'), ['---', '~~', '~', '`']);
        assert.deepEqual(parseExtraSigns('  '), []);
    });

    it('strips paired *narration* while keeping math, bullet lists, rules, escaped stars, and **bold**', () => {
        const input = [
            '*She smiles softly.* "Hello there."',
            'The area is 2 * 3 meters, and 5 * 4 = 20.',
            '* First bullet item',
            '  * Second bullet with *emphasis* inside',
            '***',
            'Keep \\*literal stars\\* alone.',
            'Keep **bold words** when bold option is off.',
        ].join('\n');
        const out = cleanGreeting(input, { stars: 'strip', quotes: false, bold: false, repair: false });
        assert.equal(out, [
            'She smiles softly. "Hello there."',
            'The area is 2 * 3 meters, and 5 * 4 = 20.',
            '* First bullet item',
            '  * Second bullet with emphasis inside',
            '***',
            'Keep \\*literal stars\\* alone.',
            'Keep **bold words** when bold option is off.',
        ].join('\n'));
    });

    it('leaves fenced code blocks untouched', () => {
        const input = '*Outside.* "Hi"\n```\n*inside code* "quoted" **bold** ~tilde~\n```\n*After.*';
        const out = cleanGreeting(input, { stars: 'strip', quotes: true, bold: true, repair: true, extra: '~' });
        assert.equal(out, 'Outside. Hi\n```\n*inside code* "quoted" **bold** ~tilde~\n```\nAfter.');
    });

    it('removes paired straight and curly quotes while preserving contractions and unpaired inch marks', () => {
        const input = '"I don\'t think it\'s late," she said. \u201CWait\u2019ll you see!\u201D It is 5" tall.';
        const out = cleanGreeting(input, { stars: 'off', quotes: true, bold: false, repair: false });
        assert.equal(out, "I don't think it's late, she said. Wait\u2019ll you see! It is 5\" tall.");
    });

    it('removes **bold** and handles ***bold italic*** cleanly', () => {
        const input = 'This is **bold** and **a** and ***both***.';
        assert.equal(
            cleanGreeting(input, { stars: 'off', bold: true }),
            'This is bold and a and *both*.'
        );
        assert.equal(
            cleanGreeting(input, { stars: 'strip', bold: true }),
            'This is bold and a and both.'
        );
    });

    it('repairs broken stars without corrupting math or bullet lists', () => {
        // With stars: 'off', repair closes/opens the broken italic segment
        assert.equal(cleanGreeting('*She walks in.', { stars: 'off', repair: true }), '*She walks in.*');
        assert.equal(cleanGreeting('She walks in.*', { stars: 'off', repair: true }), '*She walks in.*');
        assert.equal(cleanGreeting('*She smiles. "Hi."', { stars: 'off', repair: true }), '*She smiles.* "Hi."');
        assert.equal(cleanGreeting('"Hi." She smiles.*', { stars: 'off', repair: true }), '"Hi." *She smiles.*');
        assert.equal(cleanGreeting('*She smiles. *', { stars: 'off', repair: true }), '*She smiles.* ');
        assert.equal(cleanGreeting('* She smiles.*', { stars: 'off', repair: true }), '*She smiles.*');
        assert.equal(cleanGreeting('**She smiles.*', { stars: 'off', repair: true }), '*She smiles.*');
        assert.equal(cleanGreeting('*She smiles.**', { stars: 'off', repair: true }), '*She smiles.*');
        // Bullet list and math stay safe
        assert.equal(cleanGreeting('* Item one\n2 * 3 = 6', { stars: 'off', repair: true }), '* Item one\n2 * 3 = 6');
        // With stars: 'strip' + repair, stray stars are removed
        assert.equal(cleanGreeting('*She walks in. "Hello."', { stars: 'strip', repair: true }), 'She walks in. "Hello."');
        assert.equal(cleanGreeting('"Hello." She smiles.*', { stars: 'strip', repair: true }), '"Hello." She smiles.');
        assert.equal(cleanGreeting('**She smiles.*', { stars: 'strip', repair: true }), 'She smiles.');
    });

    it('strips user-entered extra signs safely including regex metacharacters', () => {
        const input = '~Hello~ `world` [note] (ok) a+b? --- end';
        const out = cleanGreeting(input, { stars: 'off', extra: '~ ` [ ] ( ) + ? ---' });
        assert.equal(out, 'Hello world note ok ab  end');
    });

    it('wraps plain narration in *...* while leaving dialogue, headings, bullets, and existing stars alone (idempotent)', () => {
        const input = [
            '# Chapter 1',
            '- Bullet item',
            '1. Numbered item',
            'She opens the door. "Good evening." She nods.',
            '*Already starred.* And plain too.',
            '\u201CHello,\u201D he whispered.',
        ].join('\n');
        const once = cleanGreeting(input, { stars: 'wrap' });
        assert.equal(once, [
            '# Chapter 1',
            '- Bullet item',
            '1. Numbered item',
            '*She opens the door.* "Good evening." *She nods.*',
            '*Already starred.* *And plain too.*',
            '\u201CHello,\u201D *he whispered.*',
        ].join('\n'));
        // Idempotent
        assert.equal(cleanGreeting(once, { stars: 'wrap' }), once);
    });

    it('handles wrap + quotes cleanly (dialogue is not wrapped before quotes are removed)', () => {
        const out = cleanGreeting('She waves. "Hello!"', { stars: 'wrap', quotes: true });
        assert.equal(out, '*She waves.* Hello!');
    });

    it('produces accurate diffGreeting marks and handles unchanged text', () => {
        const same = diffGreeting('Hello world', 'Hello world');
        assert.equal(same.changed, false);
        assert.equal(same.changeCount, 0);

        const d = diffGreeting('*She smiles.* "Hi."', 'She smiles. "Hi."');
        assert.equal(d.changed, true);
        assert.ok(d.changeCount >= 2);
        assert.ok(d.beforeParts.some(p => p.kind === 'del' && p.text === '*'));
        assert.equal(d.beforeParts.map(p => p.text).join(''), '*She smiles.* "Hi."');
        assert.equal(d.afterParts.map(p => p.text).join(''), 'She smiles. "Hi."');
    });

    it('previews a card with First message + 27 alternate greetings quickly and accurately', () => {
        const items = [{ key: 'first', index: -1, label: 'First message', text: '*Intro.* "Hi."' }];
        for (let i = 0; i < 27; i++) {
            items.push({
                key: `alt-${i}`,
                index: i,
                label: `Alt #${i + 1}`,
                text: i % 2 === 0 ? `*Alt ${i}.* "Go."` : `Plain alt ${i}.`,
            });
        }
        const t0 = Date.now();
        const prev = previewCard(items, { stars: 'strip' });
        assert.ok(Date.now() - t0 < 500);
        assert.equal(prev.total, 28);
        assert.equal(prev.changedCount, 15); // first + 14 even alternates
    });

    it('detects greeting-only chats and updates mes + swipes accurately', () => {
        assert.equal(isGreetingOnlyChat([]), false);
        assert.equal(isGreetingOnlyChat([{ is_user: true, mes: 'Hi' }]), false);
        assert.equal(isGreetingOnlyChat([{ is_user: false, mes: 'Hi' }, { is_user: true, mes: 'Yo' }]), false);
        assert.equal(isGreetingOnlyChat([{ is_user: false, is_system: true, mes: 'sys' }]), false);
        assert.equal(isGreetingOnlyChat([{ is_user: false, mes: '*Hi.*' }]), true);

        const chat0 = {
            mes: '*First.* "Hi."',
            swipe_id: 0,
            swipes: ['*First.* "Hi."', '*Alt 1.* "Yo."'],
        };
        const rThis = applyToGreetingChat(chat0, { scope: 'this', targetIndex: -1, opts: { stars: 'strip' } });
        assert.equal(rThis.changed, true);
        assert.equal(rThis.mes, 'First. "Hi."');
        assert.equal(rThis.swipes[0], 'First. "Hi."');
        assert.equal(rThis.swipes[1], '*Alt 1.* "Yo."');

        const rAlt = applyToGreetingChat(chat0, { scope: 'this', targetIndex: 0, opts: { stars: 'strip' } });
        assert.equal(rAlt.changed, true);
        assert.equal(rAlt.mes, '*First.* "Hi."'); // active swipe is 0
        assert.equal(rAlt.swipes[0], '*First.* "Hi."');
        assert.equal(rAlt.swipes[1], 'Alt 1. "Yo."');

        const rAll = applyToGreetingChat(chat0, { scope: 'all', targetIndex: -1, opts: { stars: 'strip', quotes: true } });
        assert.equal(rAll.mes, 'First. Hi.');
        assert.deepEqual(rAll.swipes, ['First. Hi.', 'Alt 1. Yo.']);
    });

    it('builds valid AI reply regex scripts matching cleanup options', () => {
        let n = 0;
        const scripts = buildAiRegexes({ stars: 'strip', quotes: true, bold: true, extra: '~' }, () => `id-${++n}`);
        assert.equal(scripts.length, 4);
        for (const s of scripts) {
            const m = /^\/([\s\S]+)\/([a-z]*)$/.exec(s.findRegex);
            assert.ok(m, `expected slash regex: ${s.findRegex}`);
            assert.doesNotThrow(() => new RegExp(m[1], m[2]));
        }
        const cleaned = applyRegexScripts(sampleAiReply(), scripts);
        assert.equal(cleaned, 'She opens the door slowly. You are early. Really early, like yesterday. 2 * 3 = 6.\nShe sets the tea cup down.');

        // With bold off, **Really** survives
        const stripOnly = buildAiRegexes({ stars: 'strip', bold: false, quotes: false, extra: '' });
        const keptBold = applyRegexScripts(sampleAiReply(), stripOnly);
        assert.ok(keptBold.includes('**Really**'));
        assert.ok(keptBold.includes('2 * 3 = 6'));
        assert.ok(!keptBold.includes('*She opens the door slowly.*'));

        // Wrap regex mode compiles and wraps plain narration lines without quotes
        const wrapScripts = buildAiRegexes({ stars: 'wrap' });
        assert.equal(wrapScripts.length, 1);
        const wrapped = applyRegexScripts('She sets the tea cup down.\n"Hi."', wrapScripts);
        assert.equal(wrapped, '*She sets the tea cup down.*\n"Hi."');
    });
});
