'use strict';

// A plan (resolver.cjs) as steps for the SillyTavern page, in the order they
// must happen. The page sets each value directly and by its exact name:
// SillyTavern's slash commands take the nearest name when there is no exact one,
// read "mood=dark" as an argument and split lorebook names at commas.
const ORDER = ['profile', 'preset', 'persona', 'lorebooks', 'theme'];
const LABELS = { profile: 'Profile', preset: 'Preset', persona: 'Persona', theme: 'Theme' };

// back: { personaId, css }: more about what to go back to than its name.
function buildSteps(actions, quietSlots = [], back = {}) {
    const quiet = new Set(quietSlots);
    const bySlot = new Map((Array.isArray(actions) ? actions : []).filter(a => a?.slot).map(a => [a.slot, a]));
    const out = [];
    for (const slot of ORDER) {
        const act = bySlot.get(slot);
        if (!act) continue;
        if (slot === 'lorebooks') {
            const off = Array.isArray(act.remove) ? act.remove : [], on = Array.isArray(act.add) ? act.add : [];
            if (off.length || on.length) out.push({ slot, off, on, quiet: quiet.has(slot) });
        } else if (typeof act.to === 'string' && act.to.trim()) {
            out.push({ slot, name: act.to, ...(slot === 'persona' && back.personaId ? { id: back.personaId } : {}), ...(slot === 'theme' && back.css !== undefined ? { css: back.css } : {}), label: `${LABELS[slot]} -> ${act.to}`, quiet: quiet.has(slot) });
        }
    }
    return out;
}

module.exports = { buildSteps };
