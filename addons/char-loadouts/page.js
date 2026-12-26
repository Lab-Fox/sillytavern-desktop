(function () {
    'use strict';
    if (window.__stCharLoadouts) return;
    const PAGE = Math.random().toString(36).slice(2);
    let applying = false;
    let changeTimer = null;

    function getContext() {
        return window.SillyTavern && typeof window.SillyTavern.getContext === 'function'
            ? window.SillyTavern.getContext()
            : null;
    }

    function dedupeSorted(arr) {
        const seen = new Set();
        const out = [];
        for (const raw of arr || []) {
            const s = String(raw ?? '').trim();
            if (!s) continue;
            const k = s.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(s);
        }
        return out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    }

    function readActiveLorebooks() {
        const sel = document.getElementById('world_info');
        if (!sel) return { active: [], available: [] };
        const available = [];
        const active = [];
        for (let i = 0; i < sel.options.length; i++) {
            const opt = sel.options[i];
            const name = String(opt.textContent || opt.value || '').trim();
            if (!name || name === '--- None ---' || opt.value === '') continue;
            available.push(name);
            if (opt.selected) active.push(name);
        }
        return { active: dedupeSorted(active), available: dedupeSorted(available) };
    }

    function readThemes() {
        const sel = document.getElementById('themes');
        const available = [];
        let active = '';
        if (sel) {
            for (let i = 0; i < sel.options.length; i++) {
                const opt = sel.options[i];
                const name = String(opt.value || opt.textContent || '').trim();
                if (!name) continue;
                available.push(name);
                if (opt.selected) active = name;
            }
        }
        const ctx = getContext();
        if (!active && ctx && ctx.powerUserSettings && typeof ctx.powerUserSettings.theme === 'string') {
            active = ctx.powerUserSettings.theme;
        }
        return { active: active || '', available: dedupeSorted(available) };
    }

    function readProfiles(ctx) {
        const cm = ctx && ctx.extensionSettings && ctx.extensionSettings.connectionManager;
        const profiles = Array.isArray(cm && cm.profiles) ? cm.profiles : [];
        const selectedId = cm ? cm.selectedProfile : null;
        const activeObj = selectedId ? profiles.find(p => p && p.id === selectedId) : null;
        return {
            active: activeObj && activeObj.name ? String(activeObj.name) : '',
            available: dedupeSorted(profiles.map(p => p && p.name)),
        };
    }

    function readPresets(ctx) {
        try {
            const pm = ctx && typeof ctx.getPresetManager === 'function' ? ctx.getPresetManager() : null;
            if (!pm) return { active: '', available: [] };
            const active = typeof pm.getSelectedPresetName === 'function' ? String(pm.getSelectedPresetName() || '') : '';
            const available = typeof pm.getAllPresets === 'function' ? dedupeSorted(pm.getAllPresets()) : [];
            return { active, available };
        } catch {
            return { active: '', available: [] };
        }
    }

    function readPersonas(ctx) {
        const pu = ctx && ctx.powerUserSettings;
        const map = pu && pu.personas && typeof pu.personas === 'object' ? pu.personas : {};
        const names = dedupeSorted(Object.values(map));
        let active = '';
        if (ctx && typeof ctx.name1 === 'string' && ctx.name1.trim()) {
            active = ctx.name1.trim();
        }
        if (pu && pu.persona_selected && map[pu.persona_selected]) {
            active = String(map[pu.persona_selected]);
        }
        return { active, available: names };
    }

    function readSnapshot() {
        const ctx = getContext();
        if (!ctx) return null;

        let avatar = '';
        let characterName = '';
        let cardTags = [];
        const characters = [];

        if (Array.isArray(ctx.characters)) {
            for (let i = 0; i < ctx.characters.length; i++) {
                const c = ctx.characters[i];
                if (!c || !c.avatar) continue;
                characters.push({ avatar: String(c.avatar), name: String(c.name || c.avatar) });
            }
            if (ctx.characterId !== undefined && ctx.characterId !== null) {
                const ch = ctx.characters[ctx.characterId];
                if (ch) {
                    avatar = String(ch.avatar || '');
                    characterName = String(ch.name || '');
                    const d = ch.data && typeof ch.data === 'object' ? ch.data : ch;
                    if (Array.isArray(d.tags)) cardTags = d.tags.map(String);
                    else if (Array.isArray(ch.tags)) cardTags = ch.tags.map(String);
                }
            }
        }

        const stTagDefs = Array.isArray(ctx.tags) ? ctx.tags : [];
        const tagById = new Map(stTagDefs.map(t => [t.id, String(t.name || '')]));
        const rawTagIds = avatar && ctx.tagMap && Array.isArray(ctx.tagMap[avatar]) ? ctx.tagMap[avatar] : [];
        const stTags = dedupeSorted(rawTagIds.map(id => tagById.get(id)).filter(Boolean));
        const allTags = dedupeSorted([
            ...stTagDefs.map(t => t && t.name),
            ...cardTags,
        ]);

        const chatId = typeof ctx.getCurrentChatId === 'function'
            ? String(ctx.getCurrentChatId() || '')
            : String(ctx.chatId || '');

        const profiles = readProfiles(ctx);
        const presets = readPresets(ctx);
        const personas = readPersonas(ctx);
        const lorebooks = readActiveLorebooks();
        const themes = readThemes();
        const stopBtn = document.getElementById('mes_stop');
        const isGenerating = Boolean(ctx.streamingProcessor || (stopBtn && stopBtn.offsetParent !== null));

        return {
            avatar,
            characterName,
            chatId,
            stTags,
            cardTags: dedupeSorted(cardTags),
            isGenerating,
            current: {
                profile: profiles.active,
                preset: presets.active,
                persona: personas.active,
                lorebooks: lorebooks.active,
                theme: themes.active,
            },
            options: {
                profiles: profiles.available,
                presets: presets.available,
                personas: personas.available,
                lorebooks: lorebooks.available,
                themes: themes.available,
                allTags,
                characters,
            },
        };
    }

    async function executeCommands(commands) {
        const ctx = getContext();
        if (!ctx || typeof ctx.executeSlashCommandsWithOptions !== 'function') {
            return { ok: false, applied: [], errors: ['SillyTavern slash command API unavailable.'], afterState: null };
        }
        const applied = [];
        const errors = [];
        applying = true;
        try {
            for (const item of Array.isArray(commands) ? commands : []) {
                if (!item || !item.command) continue;
                try {
                    await ctx.executeSlashCommandsWithOptions(item.command, { showOutput: false });
                    applied.push(item.label || item.command);
                } catch (err) {
                    errors.push(`${item.label || item.slot}: ${err && err.message ? err.message : String(err)}`);
                }
            }
        } finally {
            applying = false;
        }
        return {
            ok: errors.length === 0,
            applied,
            errors,
            afterState: readSnapshot(),
        };
    }

    async function runJob(jobId) {
        if (!window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') return;
        let job;
        try {
            job = await window.SillyTavernDesktop.invoke('char-loadouts', 'job-pull', jobId, PAGE);
        } catch {
            return;
        }
        if (!job || !job.claimed) return;

        let result;
        try {
            if (job.kind === 'read-snapshot') {
                const snapshot = readSnapshot();
                result = snapshot ? { ok: true, snapshot } : { ok: false, error: 'SillyTavern is still loading.' };
            } else if (job.kind === 'execute-commands') {
                result = await executeCommands(job.commands);
            } else {
                result = { ok: false, error: 'Unknown job kind: ' + String(job.kind) };
            }
        } catch (err) {
            result = { ok: false, error: err && err.message ? err.message : String(err) };
        }

        try {
            await window.SillyTavernDesktop.invoke('char-loadouts', 'job-done', jobId, result, PAGE);
        } catch {
            // Timed out or deactivated
        }
    }

    function scheduleContextPing() {
        if (applying) return;
        if (changeTimer) clearTimeout(changeTimer);
        changeTimer = setTimeout(function () {
            changeTimer = null;
            if (applying) return;
            const snap = readSnapshot();
            if (!snap || !window.SillyTavernDesktop || typeof window.SillyTavernDesktop.invoke !== 'function') return;
            window.SillyTavernDesktop.invoke('char-loadouts', 'context-changed', snap).catch(function () {});
        }, 350);
    }

    function hookEvents() {
        const ctx = getContext();
        if (!ctx || !ctx.eventSource || !ctx.event_types) {
            setTimeout(hookEvents, 1200);
            return;
        }
        const et = ctx.event_types;
        if (et.CHAT_CHANGED) {
            try { ctx.eventSource.on(et.CHAT_CHANGED, scheduleContextPing); } catch {}
        }
    }

    window.__stCharLoadouts = {
        runJob,
        readSnapshot,
    };

    hookEvents();
})();
