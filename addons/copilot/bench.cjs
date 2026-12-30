// Co-pilot: what the model hears about the test SillyTavern (api.bench): its state, what went wrong, and its page in words.
'use strict';
const MAX = 9000;
// The page as somebody would tell it: what stands there, from top to bottom, with the names its elements have
const OUTLINE = `(() => {
    const out = [], seen = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 1, text = e => (e.getAttribute('title') || e.getAttribute('aria-label') || e.placeholder || e.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 70);
    const name = e => (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 3).join('.') : '');
    out.push('Open panels: ' + ([...document.querySelectorAll('.drawer-content.openDrawer')].map(name).join(', ') || 'none'));
    out.push('Around the message box: ' + [...document.querySelectorAll('#send_form :is(button, .menu_button, .interactable, i, textarea)')].filter(seen).map(e => name(e) + (text(e) ? ' "' + text(e) + '"' : '')).slice(0, 40).join('; '));
    const m = [...document.querySelectorAll('#chat .mes')]; out.push('Messages in the chat: ' + m.length + '. The last ones:'); for (const x of m.slice(-3)) out.push('- ' + (x.querySelector('.name_text')?.innerText || '') + ': ' + (x.querySelector('.mes_text')?.innerText || '').slice(0, 160).replace(/\\s+/g, ' ') + (x.querySelector('.mes_reasoning')?.textContent.trim() ? ' (with thinking)' : ''));
    const pop = [...document.querySelectorAll('dialog[open], .popup[open], #toast-container .toast')].filter(seen); if (pop.length) out.push('Open dialogs and notices: ' + pop.map(text).join(' | ').slice(0, 600));
    const ext = [...document.querySelectorAll('#extensions_settings > *, #extensions_settings2 > *')].map(e => (e.querySelector('.inline-drawer-header')?.innerText || (e.childElementCount && !/_container$/.test(e.id) ? name(e) : '')).trim().slice(0, 50)).filter(Boolean); out.push('Extension settings: ' + (ext.join(', ') || 'none'));
    return out.join('\\n');
})()`;
const errorLines = list => list.map(e => `- [${e.from}, ${e.level}${e.count > 1 ? `, ${e.count} times` : ''}] ${e.where ? `${e.where}: ` : ''}${e.text}`);
async function shown(api) {
    if (!api.bench) return 'This app has no test SillyTavern: it needs a newer SillyTavern Desktop.';
    const b = api.bench.info();
    if (b.state !== 'running') return `The test SillyTavern isn't running (${b.state === 'broken' ? `it didn't work: ${b.problem}` : b.state}).`;
    const errors = api.bench.errors(), page = await api.bench.run(OUTLINE).catch(e => `(its page didn't answer: ${String(e.message || e).slice(0, 200)})`);
    return [`The test SillyTavern runs (SillyTavern ${b.version}), with made-up characters and a made-up AI.`, errors.length ? 'What went wrong in it:' : 'No errors in it.', ...errorLines(errors.slice(-30)), '', page].join('\n').slice(0, MAX);
}
module.exports = { shown, errorLines, OUTLINE };
