'use strict';

function escapeSlashArg(value) {
    return String(value ?? '')
        .replace(/[\r\n\0]+/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\|/g, '\\|')
        .trim();
}

function buildSlashCommands(actions) {
    const list = Array.isArray(actions) ? actions : [];
    const bySlot = new Map();
    for (const act of list) {
        if (act && act.slot) bySlot.set(act.slot, act);
    }

    const out = [];

    // 1. Switch connection profile FIRST so API changes before /preset
    const profile = bySlot.get('profile');
    if (profile && typeof profile.to === 'string' && profile.to.trim()) {
        const arg = escapeSlashArg(profile.to);
        out.push({
            slot: 'profile',
            command: `/profile await=true timeout=2000 ${arg}`,
            label: `Profile -> ${profile.to}`,
        });
    }

    // 2. Preset
    const preset = bySlot.get('preset');
    if (preset && typeof preset.to === 'string' && preset.to.trim()) {
        const arg = escapeSlashArg(preset.to);
        out.push({
            slot: 'preset',
            command: `/preset ${arg}`,
            label: `Preset -> ${preset.to}`,
        });
    }

    // 3. Persona (lookup only so we never accidentally create a temp name)
    const persona = bySlot.get('persona');
    if (persona && typeof persona.to === 'string' && persona.to.trim()) {
        const arg = escapeSlashArg(persona.to);
        out.push({
            slot: 'persona',
            command: `/persona-set mode=lookup ${arg}`,
            label: `Persona -> ${persona.to}`,
        });
    }

    // 4. Lorebooks: deactivate removed books first, then activate added books
    const lorebooks = bySlot.get('lorebooks');
    if (lorebooks) {
        for (const book of Array.isArray(lorebooks.remove) ? lorebooks.remove : []) {
            const arg = escapeSlashArg(book);
            if (!arg) continue;
            out.push({
                slot: 'lorebooks',
                command: `/world state=off silent=true ${arg}`,
                label: `Lorebook off -> ${book}`,
            });
        }
        for (const book of Array.isArray(lorebooks.add) ? lorebooks.add : []) {
            const arg = escapeSlashArg(book);
            if (!arg) continue;
            out.push({
                slot: 'lorebooks',
                command: `/world state=on silent=true ${arg}`,
                label: `Lorebook on -> ${book}`,
            });
        }
    }

    // 5. ST Theme
    const theme = bySlot.get('theme');
    if (theme && typeof theme.to === 'string' && theme.to.trim()) {
        const arg = escapeSlashArg(theme.to);
        out.push({
            slot: 'theme',
            command: `/theme ${arg}`,
            label: `Theme -> ${theme.to}`,
        });
    }

    return out;
}

module.exports = {
    escapeSlashArg,
    buildSlashCommands,
};
