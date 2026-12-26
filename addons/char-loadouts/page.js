(function () {
    'use strict';
    if (window.__stCharLoadouts) return;
    const PAGE = Math.random().toString(36).slice(2);
    let applying = false;
    let missed = false; // a chat was opened while a loadout was being applied
    let changeTimer = null;

    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const getContext = () => window.SillyTavern?.getContext?.() || null;
    const text = v => String(v ?? '').trim();

    // Whether this page may do the work: not a hidden page that is kept ready, not
    // a read-only copy (there a POST that leads nowhere is answered with "OK").
    let readOnly = null;
    async function mayWork() {
        if (window.__stDesktopKeptReadyHidden === true) return false;
        readOnly ??= fetch('/api/desktop-is-this-read-only', { method: 'POST' }).then(r => r.ok, () => false);
        if (await readOnly) return false;
        if (document.hidden) await wait(250); // the tab in front goes first
        return true;
    }

    function dedupeSorted(arr) {
        const seen = new Map();
        for (const raw of arr || []) {
            const s = text(raw);
            if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s);
        }
        return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    }

    // ---- reading ----
    // The persona's own id: its name can be changed for one chat, or be missing.
    let personas = null;
    import('/scripts/personas.js').then(m => { personas = m; }, () => { /* only by name, then */ });
    const personaId = () => text(personas?.user_avatar);
    // SillyTavern itself has this persona for the open chat or its character.
    const personaLocked = () => { try { return Boolean(personas?.isPersonaLocked('chat') || personas?.isPersonaLocked('character')); } catch { return false; } };
    const bookOptions = () => [...(document.getElementById('world_info')?.options || [])].filter(o => o.value !== '' && text(o.textContent) && text(o.textContent) !== '--- None ---');
    const themeOptions = () => [...(document.getElementById('themes')?.options || [])].filter(o => text(o.value));
    const presetManager = ctx => { try { return ctx.getPresetManager?.() || null; } catch { return null; } };
    // (getAllPresets() makes one space of two in a name.)
    const presetOptions = ctx => { const pm = presetManager(ctx); return pm?.select ? window.jQuery(pm.select).find('option').toArray().filter(o => text(o.textContent)) : []; };
    const profilesOf = ctx => { const cm = ctx.extensionSettings?.connectionManager; return { list: Array.isArray(cm?.profiles) ? cm.profiles.filter(p => p?.name) : [], selected: cm?.selectedProfile || null }; };
    const personasOf = ctx => ctx.powerUserSettings?.personas || {};

    const read = {
        profile: ctx => { const { list, selected } = profilesOf(ctx); return text(list.find(p => p.id === selected)?.name); },
        preset: ctx => text(presetOptions(ctx).find(o => o.selected)?.textContent),
        persona: ctx => text(ctx.name1),
        theme: ctx => text(themeOptions().find(o => o.selected)?.value) || text(ctx.powerUserSettings?.theme),
        lorebooks: () => dedupeSorted(bookOptions().filter(o => o.selected).map(o => o.textContent)),
    };

    const keyOf = s => `${s?.avatar || ''}|${s?.groupId || ''}|${s?.chatId || ''}`;
    function whereNow(ctx) {
        const ch = ctx.characterId !== undefined && ctx.characterId !== null ? ctx.characters?.[ctx.characterId] : null;
        return {
            avatar: ctx.groupId ? '' : text(ch?.avatar),
            groupId: text(ctx.groupId),
            chatId: text(ctx.getCurrentChatId?.() ?? ctx.chatId),
        };
    }

    function readSnapshot() {
        const ctx = getContext();
        if (!ctx) return null;
        const where = whereNow(ctx);
        const ch = where.avatar ? ctx.characters.find(c => c?.avatar === where.avatar) : null;
        const group = where.groupId ? (ctx.groups || []).find(g => String(g.id) === where.groupId) : null;
        const cardTags = (Array.isArray(ch?.data?.tags) ? ch.data.tags : Array.isArray(ch?.tags) ? ch.tags : []).map(String);
        const tagDefs = Array.isArray(ctx.tags) ? ctx.tags : [];
        const tagName = new Map(tagDefs.map(t => [t.id, text(t.name)]));
        const tagIds = ctx.tagMap?.[where.avatar || where.groupId];

        return {
            ...where,
            characterName: text(ch?.name || group?.name),
            stTags: dedupeSorted((Array.isArray(tagIds) ? tagIds : []).map(id => tagName.get(id))),
            cardTags: dedupeSorted(cardTags),
            isGenerating: Boolean(ctx.isGenerating?.()),
            current: { ...Object.fromEntries(Object.entries(read).map(([slot, fn]) => [slot, fn(ctx)])), personaId: personaId(), personaLocked: personaLocked() },
            options: {
                profiles: dedupeSorted(profilesOf(ctx).list.map(p => p.name)),
                presets: dedupeSorted(presetOptions(ctx).map(o => o.textContent)),
                personas: dedupeSorted(Object.values(personasOf(ctx))),
                lorebooks: dedupeSorted(bookOptions().map(o => o.textContent)),
                themes: dedupeSorted(themeOptions().map(o => o.value)),
                allTags: dedupeSorted([...tagDefs.map(t => t?.name), ...cardTags]),
                characters: (ctx.characters || []).filter(c => c?.avatar).map(c => ({ avatar: String(c.avatar), name: String(c.name || c.avatar) })),
            },
        };
    }

    // ---- setting, by the exact name ----
    const gone = (what, name) => Object.assign(new Error(`The ${what} "${name}" isn't there any more.`), { gone: true });
    const customCss = () => String(getContext()?.powerUserSettings?.custom_css || '');
    // SillyTavern+ knows which changes of the preset in use aren't saved.
    function unsavedPreset() {
        try {
            const p = window.__stDesktopPageKit?.parts?.presets;
            if (!p?.isOn?.()) return false;
            p.check?.();
            return p.unsaved().length > 0;
        } catch { return false; }
    }
    const command = (ctx, name, args, value) => {
        const cmd = ctx.SlashCommandParser?.commands?.[name];
        if (typeof cmd?.callback !== 'function') throw new Error(`This SillyTavern has no /${name}.`);
        return cmd.callback(args, value);
    };
    const set = {
        async profile(ctx, name) {
            const profile = profilesOf(ctx).list.find(p => text(p.name) === name);
            if (!profile) throw gone('connection profile', name);
            await command(ctx, 'profile', { await: 'true', timeout: '2000' }, profile.name);
        },
        async preset(ctx, name) {
            const option = presetOptions(ctx).find(o => text(o.textContent) === name);
            if (!option) throw gone('preset', name);
            await presetManager(ctx).selectPreset(option.value);
        },
        async persona(ctx, name, was) {
            const names = Object.entries(personasOf(ctx));
            const id = was && names.some(([k]) => k === was) ? was : names.find(([, n]) => text(n) === name)?.[0];
            if (!id) throw gone('persona', name);
            await command(ctx, 'persona-set', { mode: 'lookup' }, id);
            if (personaId() && personaId() !== id) throw new Error(`SillyTavern didn't take over the persona "${name}".`);
        },
        async theme(ctx, name, _id, css) {
            const option = themeOptions().find(o => text(o.value) === name);
            if (!option) throw gone('theme', name);
            window.jQuery('#themes').val(option.value).trigger('change');
            // A theme brings its own Custom CSS. What stood there before, perhaps never saved, comes back with it.
            if (css !== undefined && customCss() !== css) window.jQuery('#customCSS').val(css).trigger('input');
        },
    };

    async function setBooks(step, applied, errors, gone) {
        const wanted = [...step.off.map(name => ({ name, on: false })), ...step.on.map(name => ({ name, on: true }))];
        const found = [];
        for (const w of wanted) {
            const option = bookOptions().find(o => text(o.textContent).toLowerCase() === text(w.name).toLowerCase());
            if (option) { option.selected = w.on; found.push(w); } else if (w.on && step.quiet) gone.push('lorebooks'); else if (w.on) errors.push(`The lorebook "${w.name}" isn't there any more.`);
        }
        if (!found.length) return;
        window.jQuery('#world_info').trigger('change');
        await wait(0);
        const now = new Set(read.lorebooks().map(b => b.toLowerCase()));
        for (const w of found) {
            if (now.has(text(w.name).toLowerCase()) === w.on) applied.push(`Lorebook ${w.on ? 'on' : 'off'} -> ${w.name}`);
            else errors.push(`SillyTavern didn't switch the lorebook "${w.name}" ${w.on ? 'on' : 'off'}.`);
        }
    }

    // stopped: the chat was changed or an answer is being written, so the rest was left out.
    // held: the preset and the profile were left alone. css: the Custom CSS before.
    // gone: what should go back, but isn't there any more.
    async function applySteps(steps, key, first) {
        const applied = [], errors = [], goneSlots = [];
        let stopped = '', css;
        const held = first && steps.some(s => s.slot === 'profile' || s.slot === 'preset') && unsavedPreset();
        if (held) {
            errors.push(`Your preset "${read.preset(getContext())}" has changes that aren't saved, so preset and profile stay as they are. Save them, then press Apply Now.`);
            steps = steps.filter(s => s.slot !== 'profile' && s.slot !== 'preset');
        }
        applying = true;
        try {
            for (const step of steps) {
                const ctx = getContext();
                if (keyOf(whereNow(ctx)) !== key) { stopped = 'chat'; break; }
                if (ctx.isGenerating?.()) { stopped = 'busy'; break; }
                try {
                    if (step.slot === 'lorebooks') { await setBooks(step, applied, errors, goneSlots); continue; }
                    if (step.slot === 'theme') css = customCss();
                    await set[step.slot](ctx, step.name, step.id, step.css);
                    if (!step.id && read[step.slot](getContext()) !== step.name) throw new Error(`SillyTavern didn't take over the ${step.slot} "${step.name}".`);
                    applied.push(step.label);
                } catch (err) {
                    if (!step.quiet) errors.push(err?.message || String(err));
                    else if (err?.gone) goneSlots.push(step.slot);
                }
            }
        } finally {
            applying = false;
            if (missed) { missed = false; scheduleContextPing(); }
        }
        return { ok: errors.length === 0, applied, errors, stopped, held, css, gone: goneSlots, afterState: readSnapshot() };
    }

    async function runJob(jobId) {
        const app = window.SillyTavernDesktop;
        if (!app?.invoke || !await mayWork()) return;
        const job = await app.invoke('char-loadouts', 'job-pull', jobId, PAGE).catch(() => null);
        if (!job?.claimed) return;
        let result;
        try {
            if (job.kind === 'read-snapshot') {
                const snapshot = readSnapshot();
                result = snapshot ? { ok: true, snapshot } : { ok: false, error: 'SillyTavern is still loading.' };
            } else if (job.kind === 'apply-steps') {
                result = await applySteps(job.steps || [], job.key, job.first);
            } else {
                result = { ok: false, error: `Unknown job kind: ${job.kind}` };
            }
        } catch (err) {
            result = { ok: false, error: err?.message || String(err) };
        }
        await app.invoke('char-loadouts', 'job-done', jobId, result, PAGE).catch(() => { /* too late, or turned off */ });
    }

    function scheduleContextPing(ms) {
        if (applying) { missed = true; return; }
        clearTimeout(changeTimer);
        changeTimer = setTimeout(async () => {
            if (applying) { missed = true; return; }
            if (window.__stDesktopKeptReadyHidden === true) { scheduleContextPing(1000); return; } // told when the window is shown
            if (!window.SillyTavernDesktop?.invoke || !await mayWork()) return;
            const snap = readSnapshot();
            if (snap) window.SillyTavernDesktop.invoke('char-loadouts', 'context-changed', snap, PAGE).catch(() => { /* turned off */ });
        }, typeof ms === 'number' ? ms : 350);
    }

    function hookEvents() {
        const ctx = getContext();
        if (!ctx?.eventSource || !ctx.event_types) { setTimeout(hookEvents, 1200); return; }
        // After an answer: for a chat that was opened while one was being written.
        for (const name of ['CHAT_CHANGED', 'GENERATION_ENDED', 'GENERATION_STOPPED']) {
            if (ctx.event_types[name]) ctx.eventSource.on(ctx.event_types[name], () => scheduleContextPing());
        }
    }

    window.__stCharLoadouts = { runJob, readSnapshot };
    hookEvents();
})();
