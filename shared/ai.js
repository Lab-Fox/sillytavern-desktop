// What of a preset was changed since it was saved, without a page. Used by
// page/presets.js (put into the page by pagekit.js) and by the unit tests.

// One text for one value: the order of names doesn't count, nor whether a number is written as text.
const plain = v => {
    if (Array.isArray(v)) return `[${v.map(plain).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${plain(v[k])}`).join(',')}}`;
    return JSON.stringify(typeof v === 'number' ? String(v) : v ?? null);
};
const hash = s => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return `${s.length}.${(h >>> 0).toString(36)}`;
};
export const fingerprint = settings => Object.fromEntries(Object.keys(settings || {}).map(k => [k, hash(plain(settings[k]))]));

// (SillyTavern shares some lists between a text preset and the settings: such a one says nothing about what is saved)
const shared = (a, b) => a === b && !!a && typeof a === 'object';

// The fingerprint after SillyTavern's own Save: what is saved now is what one starts from.
export function settled(base, live, saved) {
    if (!base || !live || !saved) return base;
    let next = base;
    for (const k of Object.keys(base)) {
        if (!(k in live) || !(k in saved) || shared(live[k], saved[k])) continue;
        const now = plain(live[k]), mark = hash(now);
        if (mark === base[k] || plain(saved[k]) !== now) continue;
        if (next === base) next = { ...base };
        next[k] = mark;
    }
    return next;
}

// Which settings differ from the fingerprint and from what is saved in the preset.
// skip(key): belongs to the connection, not to the preset.
export function changedKeys(base, live, saved, skip = () => false) {
    if (!base || !live) return [];
    return Object.keys(base).filter(k => k in live && !skip(k) && hash(plain(live[k])) !== base[k]
        && !(saved && k in saved && !shared(live[k], saved[k]) && plain(saved[k]) === plain(live[k])));
}

// The same fingerprint with a new start for these settings: something else than the user changed them.
export function moved(base, live, keys) {
    const now = fingerprint(live), these = (keys || []).filter(k => k in (base || {}) && k in now && base[k] !== now[k]);
    return these.length ? { ...base, ...Object.fromEntries(these.map(k => [k, now[k]])) } : base;
}
