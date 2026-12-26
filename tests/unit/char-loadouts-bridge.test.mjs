import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const commands = require('../../addons/char-loadouts/commands.cjs');
const main = require('../../addons/char-loadouts/main.cjs');

test('commands.cjs escapes STscript metacharacters and orders profile before preset, lorebooks off before on', () => {
    assert.equal(commands.escapeSlashArg('Evil|Cmd\n/echo hi\\x'), 'Evil\\|Cmd /echo hi\\\\x');

    const cmds = commands.buildSlashCommands([
        { slot: 'theme', from: 'Dark', to: 'Midnight' },
        { slot: 'preset', from: 'A', to: 'B|2' },
        { slot: 'profile', from: 'P1', to: 'P2' },
        { slot: 'persona', from: 'User', to: 'Sir Rowen' },
        { slot: 'lorebooks', mode: 'replace', from: ['Old'], to: ['New'], add: ['New'], remove: ['Old'] },
    ]);

    assert.deepEqual(cmds.map(c => c.command), [
        '/profile await=true timeout=2000 P2',
        '/preset B\\|2',
        '/persona-set mode=lookup Sir Rowen',
        '/world state=off silent=true Old',
        '/world state=on silent=true New',
        '/theme Midnight',
    ]);
});

function createMockApi() {
    const store = new Map();
    const pageHandlers = new Map();
    const panelHandlers = new Map();
    const sent = [];
    const executed = [];
    let scriptAdded = false;
    let menuItems = [];
    let activeSnap = {
        avatar: 'Aria.png',
        characterName: 'Aria',
        chatId: 'chat-1',
        stTags: ['fantasy'],
        cardTags: ['knight'],
        isGenerating: false,
        current: {
            profile: 'Default API',
            preset: 'Balanced',
            persona: 'Alex',
            lorebooks: ['BaseBook'],
            theme: 'Dark',
        },
        options: {
            profiles: ['Default API', 'Claude RP'],
            presets: ['Balanced', 'Medieval'],
            personas: ['Alex', 'Rowen'],
            lorebooks: ['BaseBook', 'Kingdom'],
            themes: ['Dark', 'Parchment'],
            allTags: ['fantasy', 'knight'],
            characters: [{ avatar: 'Aria.png', name: 'Aria' }],
        },
    };

    const api = {
        storage: {
            get: (k, def) => (store.has(k) ? store.get(k) : def),
            set: (k, v) => store.set(k, v),
        },
        pages: {
            count: () => 1,
            addScript: () => { scriptAdded = true; },
            handle: (ch, fn) => pageHandlers.set(ch, fn),
            run: code => {
                const m = /runJob\("([^"]+)"\)/.exec(code);
                if (!m) return;
                const jobId = m[1];
                const job = pageHandlers.get('job-pull')(null, jobId, 'tok1');
                if (!job || !job.claimed) return;
                if (job.kind === 'read-snapshot') {
                    pageHandlers.get('job-done')(null, jobId, { ok: true, snapshot: JSON.parse(JSON.stringify(activeSnap)) }, 'tok1');
                } else if (job.kind === 'execute-commands') {
                    executed.push(job.commands.map(c => c.command));
                    // Apply simulated state updates
                    for (const c of job.commands) {
                        if (c.command.startsWith('/profile ')) activeSnap.current.profile = c.command.split(' ').slice(3).join(' ');
                        if (c.command.startsWith('/preset ')) activeSnap.current.preset = c.command.slice('/preset '.length);
                        if (c.command.startsWith('/persona-set mode=lookup ')) activeSnap.current.persona = c.command.slice('/persona-set mode=lookup '.length);
                        if (c.command.startsWith('/theme ')) activeSnap.current.theme = c.command.slice('/theme '.length);
                        if (c.command.startsWith('/world state=off silent=true ')) {
                            const name = c.command.slice('/world state=off silent=true '.length);
                            activeSnap.current.lorebooks = activeSnap.current.lorebooks.filter(b => b !== name);
                        }
                        if (c.command.startsWith('/world state=on silent=true ')) {
                            const name = c.command.slice('/world state=on silent=true '.length);
                            if (!activeSnap.current.lorebooks.includes(name)) activeSnap.current.lorebooks.push(name);
                        }
                    }
                    pageHandlers.get('job-done')(null, jobId, {
                        ok: true,
                        applied: job.commands.map(c => c.label),
                        errors: [],
                        afterState: JSON.parse(JSON.stringify(activeSnap)),
                    }, 'tok1');
                }
            },
        },
        sidepanel: {
            handle: (ch, fn) => panelHandlers.set(ch, fn),
            send: msg => sent.push(msg),
        },
        menu: {
            add: item => menuItems.push(item),
        },
        log: () => {},
    };

    return {
        api,
        pageHandlers,
        panelHandlers,
        sent,
        executed,
        menuItems,
        getScriptAdded: () => scriptAdded,
        getSnap: () => activeSnap,
    };
}

test('main.cjs handles rules, auto-apply on context change, pause/generating guards, capture, and revert', async () => {
    const mock = createMockApi();
    main.activate(mock.api);
    try {
        assert.equal(mock.getScriptAdded(), true);
        assert.equal(mock.menuItems.length, 1);

        // Save rule
        const saved = await mock.panelHandlers.get('save-rule')({
            rule: {
                id: 'aria_rule',
                name: 'Aria RP',
                scope: 'character',
                match: { avatar: 'Aria.png' },
                loadout: {
                    profile: 'Claude RP',
                    preset: 'Medieval',
                    persona: 'Rowen',
                    lorebooks: { mode: 'add', names: ['Kingdom'] },
                },
            },
        });
        assert.equal(saved.ok, true);
        assert.equal(saved.rules.length, 1);

        // Context change while generating -> skipped
        const genSnap = { ...JSON.parse(JSON.stringify(mock.getSnap())), isGenerating: true };
        const genRes = await mock.pageHandlers.get('context-changed')(null, genSnap);
        assert.equal(genRes.skipped, true);
        assert.equal(mock.executed.length, 0);

        // Pause -> skipped
        await mock.panelHandlers.get('save-settings')({ paused: true });
        const pausedRes = await mock.pageHandlers.get('context-changed')(null, JSON.parse(JSON.stringify(mock.getSnap())));
        assert.equal(pausedRes.skipped, true);
        assert.equal(mock.executed.length, 0);

        // Resume -> auto-applies minimal ordered slash commands
        await mock.panelHandlers.get('save-settings')({ paused: false });
        const appliedRes = await mock.pageHandlers.get('context-changed')(null, JSON.parse(JSON.stringify(mock.getSnap())));
        assert.equal(appliedRes.ok, true);
        assert.equal(appliedRes.applied, true);
        assert.deepEqual(mock.executed[0], [
            '/profile await=true timeout=2000 Claude RP',
            '/preset Medieval',
            '/persona-set mode=lookup Rowen',
            '/world state=on silent=true Kingdom',
        ]);

        // Revert restores ONLY touched slots (theme was untouched so no /theme command!)
        const initState = await mock.panelHandlers.get('init')();
        assert.equal(initState.activity.length, 1);
        const revRes = await mock.panelHandlers.get('revert-activity')({ activityId: initState.activity[0].id });
        assert.equal(revRes.ok, true);
        assert.deepEqual(mock.executed[1], [
            '/profile await=true timeout=2000 Default API',
            '/preset Balanced',
            '/persona-set mode=lookup Alex',
            '/world state=off silent=true Kingdom',
        ]);

        // Capture current setup as a new chat rule
        const capRes = await mock.panelHandlers.get('capture-rule')({ scope: 'chat', name: 'Aria Chat 1' });
        assert.equal(capRes.ok, true);
        assert.equal(capRes.savedRule.scope, 'chat');
        assert.equal(capRes.savedRule.match.chatId, 'chat-1');
        assert.equal(capRes.savedRule.loadout.profile, 'Default API');

        // Export / import round-trip & delete
        const exp = await mock.panelHandlers.get('export-rules')();
        assert.equal(exp.ok, true);
        const imp = await mock.panelHandlers.get('import-rules')({ jsonText: exp.json, merge: false });
        assert.equal(imp.importedCount, 2);
        const del = await mock.panelHandlers.get('delete-rule')({ id: 'aria_rule' });
        assert.equal(del.rules.length, 1);
    } finally {
        main.deactivate();
    }
});
