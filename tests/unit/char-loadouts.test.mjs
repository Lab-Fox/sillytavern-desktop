import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const schema = require('../../addons/char-loadouts/schema.cjs');
const resolver = require('../../addons/char-loadouts/resolver.cjs');

test('schema.cjs normalizes rules, validates match fields, and round-trips JSON export/import', () => {
    assert.equal(schema.normalizeRule({ scope: 'character', match: {} }).ok, false);
    assert.equal(schema.normalizeRule({ scope: 'chat', match: { avatar: 'a.png' } }).ok, false);
    assert.equal(schema.normalizeRule({ scope: 'tag', match: { tags: [] } }).ok, false);

    const r1 = schema.normalizeRule({
        id: 'fantasy_tag',
        name: 'Fantasy Base',
        scope: 'tag',
        match: { tags: ['Fantasy', 'fantasy', 'RPG'] },
        priorityOffset: 999,
        loadout: {
            profile: 'Claude Main',
            preset: '  Vivid RP  ',
            lorebooks: { mode: 'add', names: ['Realm', 'realm', ''] },
        },
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.rule.priorityOffset, 50);
    assert.deepEqual(r1.rule.match.tags, ['Fantasy', 'RPG']);
    assert.equal(r1.rule.loadout.preset, 'Vivid RP');
    assert.deepEqual(r1.rule.loadout.lorebooks, { mode: 'add', names: ['Realm'] });
    assert.equal(schema.hasAnyLoadoutEffect(r1.rule.loadout), true);

    const exported = schema.exportRulesJson([r1.rule]);
    const imported = schema.importRulesJson(exported);
    assert.equal(imported.ok, true);
    assert.equal(imported.rules.length, 1);
    assert.equal(imported.rules[0].name, 'Fantasy Base');

    // Duplicate IDs on import get regenerated cleanly; bad rule skipped
    const dup = schema.importRulesJson(JSON.stringify({
        format: schema.EXPORT_FORMAT,
        rules: [r1.rule, r1.rule, { scope: 'invalid' }],
    }));
    assert.equal(dup.ok, true);
    assert.equal(dup.rules.length, 2);
    assert.equal(dup.skipped, 1);
    assert.notEqual(dup.rules[0].id, dup.rules[1].id);
    assert.equal(schema.importRulesJson('not json').ok, false);
});

test('resolver.cjs enforces strict Chat > Character > Tag > Default precedence with slot inheritance', () => {
    const rules = [
        schema.normalizeRule({
            id: 'r_def', name: 'Global Default', scope: 'default',
            loadout: { profile: 'Default API', preset: 'Balanced', persona: 'Alex', theme: 'Dark' },
        }).rule,
        schema.normalizeRule({
            id: 'r_tag', name: 'Medieval Tag', scope: 'tag', match: { tags: ['medieval'] },
            loadout: { preset: 'Medieval Prose', lorebooks: { mode: 'add', names: ['Kingdom'] } },
        }).rule,
        schema.normalizeRule({
            id: 'r_char', name: 'Aria Override', scope: 'character', match: { avatar: 'Aria.png' },
            loadout: { persona: 'Sir Rowen', lorebooks: { mode: 'add', names: ['Aria Lore'] } },
        }).rule,
        schema.normalizeRule({
            id: 'r_chat', name: 'Boss Fight Chat', scope: 'chat', match: { avatar: 'Aria.png', chatId: '2026-12-26@boss' },
            loadout: { theme: 'Crimson' },
        }).rule,
        schema.normalizeRule({
            id: 'r_disabled', name: 'Disabled', scope: 'chat', enabled: false,
            match: { avatar: 'Aria.png', chatId: '2026-12-26@boss' },
            loadout: { profile: 'SHOULD NOT APPLY' },
        }).rule,
    ];

    const res = resolver.resolveLoadout({
        avatar: 'aria.png',
        chatId: '2026-12-26@boss',
        stTags: ['MEDIEVAL'],
        cardTags: ['knight'],
    }, rules);

    assert.equal(res.hasEffect, true);
    assert.equal(res.loadout.profile, 'Default API');
    assert.equal(res.sources.profile.ruleId, 'r_def');
    assert.equal(res.loadout.preset, 'Medieval Prose');
    assert.equal(res.sources.preset.ruleId, 'r_tag');
    assert.equal(res.loadout.persona, 'Sir Rowen');
    assert.equal(res.sources.persona.ruleId, 'r_char');
    assert.equal(res.loadout.theme, 'Crimson');
    assert.equal(res.sources.theme.ruleId, 'r_chat');
    assert.deepEqual(res.loadout.lorebooks, { mode: 'add', names: ['Kingdom', 'Aria Lore'] });
});

test('resolver.cjs handles multi-tag matchAll, priorityOffset, and lorebook replace vs add', () => {
    const rules = [
        schema.normalizeRule({
            id: 't_any', name: 'Any Tag', scope: 'tag', match: { tags: ['scifi', 'cyber'], matchAll: false },
            priorityOffset: 0,
            loadout: { preset: 'Any', lorebooks: { mode: 'add', names: ['Shared', 'OldBook'] } },
        }).rule,
        schema.normalizeRule({
            id: 't_all', name: 'All Tags', scope: 'tag', match: { tags: ['scifi', 'noir'], matchAll: true },
            priorityOffset: 10,
            loadout: { preset: 'NoirSciFi', lorebooks: { mode: 'replace', names: ['NeoCity'] } },
        }).rule,
    ];

    const partial = resolver.resolveLoadout({ avatar: 'b.png', cardTags: ['scifi'] }, rules);
    assert.equal(partial.loadout.preset, 'Any');
    assert.deepEqual(partial.loadout.lorebooks, { mode: 'add', names: ['Shared', 'OldBook'] });

    const both = resolver.resolveLoadout({ avatar: 'b.png', stTags: ['SCIFI'], cardTags: ['Noir'] }, rules);
    assert.equal(both.loadout.preset, 'NoirSciFi');
    assert.deepEqual(both.loadout.lorebooks, { mode: 'replace', names: ['NeoCity'] });
});

test('resolver.cjs computeApplyPlan emits minimal diffs and buildRevertLoadout restores only touched slots', () => {
    const current = {
        profile: 'API A',
        preset: 'Old Preset',
        persona: 'Alex',
        theme: 'Dark',
        lorebooks: ['KeepMe', 'DropMe'],
    };
    const resolved = {
        profile: 'API A', // unchanged -> skipped
        preset: 'New Preset',
        persona: null, // unspecified -> untouched
        theme: 'Dark', // unchanged -> skipped
        lorebooks: { mode: 'replace', names: ['KeepMe', 'AddMe'] },
    };

    const plan = resolver.computeApplyPlan(current, resolved);
    assert.equal(plan.changedCount, 2);
    assert.deepEqual(plan.skippedSlots.sort(), ['profile', 'theme']);

    const lbAct = plan.actions.find(a => a.slot === 'lorebooks');
    assert.deepEqual(lbAct.add, ['AddMe']);
    assert.deepEqual(lbAct.remove, ['DropMe']);

    // Already matching -> zero actions
    const noop = resolver.computeApplyPlan(
        { profile: 'API A', preset: 'New Preset', persona: 'Alex', theme: 'Dark', lorebooks: ['KeepMe', 'AddMe'] },
        resolved
    );
    assert.equal(noop.changedCount, 0);

    // Revert restores ONLY preset and lorebooks
    const after = { ...current, preset: 'New Preset', lorebooks: ['KeepMe', 'AddMe'] };
    const { loadout: revert, noWayBack } = resolver.buildRevertLoadout(current, after, after);
    assert.deepEqual(noWayBack, []);
    assert.equal(revert.preset, 'Old Preset');
    assert.equal(revert.profile, null);
    assert.equal(revert.persona, null);
    assert.equal(revert.theme, null);
    assert.deepEqual(revert.lorebooks, { mode: 'replace', names: ['KeepMe', 'DropMe'] });
});
