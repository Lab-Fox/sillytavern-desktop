// Batch 49: the wheel always moves the chat (page/chatwheel.js). Since Chromium 144 a box that has nothing to scroll can still keep the
// wheel for itself (overscroll-behavior): with one around every message the chat really stands still, which is what the helper is for.
// And a chat that stands where the helper put it, until the next turn of the wheel takes it back (the notes of 2026-12-28).
//   node tests/app/chatwheel49.mjs
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up chat, no AI; the test copy is put back.
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone, addPeople, removePeople } from '../copilot/clone-setup.mjs';
if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
const J = JSON.stringify, K = 'window.__stDesktopPageKit', CH = `document.querySelector('#chat')`;
skipWelcome(CLONE); const keep = keepClone(CLONE); let a, P, made = [];
const until = async (e, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await P.ev(e).catch(() => 0)) return true; return false; };
const para = n => Array.from({ length: n }, (_, i) => `*The tide moves along the pier, and the lamps are lit one after another while the gulls settle (${i}).* "It is early today," she says, "earlier than the book has it."`).join('\n\n');
const top = () => P.ev(`Math.round(${CH}.scrollTop)`), at = () => P.ev(`(c => ({ top: Math.round(c.scrollTop), left: Math.round(c.scrollHeight - c.clientHeight - c.scrollTop) }))(${CH})`), told = () => P.ev(`window.__told.length`);
try {
    process.env.ST_DESKTOP_RECORDER = '1';
    a = await launch({ name: 'chatwheel49', settings: { ...TEST_SETTINGS, plus: true, performance: { mode: 'auto', custom: {} } } }); await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240);
    await until(`!!${K}?.parts?.layout && !!${K}.chatwheel?.isOn() && (await import('/script.js')).settingsReady === true && !document.querySelector('.splash-screen')`, 90000);
    await P.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
    made = await addPeople(P, CLONE, [{ name: 'W49 Mira', avatar: 'hsl(200 45% 40%)', chats: [{ file: 'one', ago: 5, say: Array.from({ length: 6 }, () => para(5)) }] }]);
    await P.ev(`await ${K}.people.bar.person('char:${made[0]}'); 'ok'`); await until(`document.querySelectorAll('#chat .mes').length === 6`); await sleep(1200);
    await P.ev(`window.__told = []; window.addEventListener('stdesk:wheel-stuck', e => window.__told.push({ down: e.detail.down, helped: e.detail.helped, bounced: e.detail.bounced, by: e.detail.turns })); 'ok'`);
    const p = await P.ev(`(r => [r.left + r.width / 2, r.top + r.height / 2])(${CH}.getBoundingClientRect())`), wheel = async (dy, n = 1, more = {}, gap = 30) => { for (let i = 0; i < n; i++) { await P.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: p[0], y: p[1], deltaX: 0, deltaY: dy, ...more }); await sleep(gap); } await sleep(450); };
    const go = async y => { await P.ev(`${CH}.scrollTop = ${y}; 'ok'`); await sleep(900); };

    // ---- As always: the browser scrolls, the helper stays out of it ----
    await go(0); await wheel(120, 1); const one = await top(); await wheel(120, 60); const end = await at(); check('the wheel scrolls as always, one turn is one turn', one === 120 && end.left < 2, J([one, end])); await wheel(120, 4); await wheel(-120, 3); check('up as well, and at the end nothing happens', (await at()).left === 360, J(await at())); check('and the helper had nothing to do', await told() === 0);

    // ---- A chat that stands still ----
    await P.ev(`(s => { s.id = 'w49'; s.textContent = '#chat .mes_block { overflow-y: auto !important; overscroll-behavior: contain !important; }'; document.head.append(s); })(document.createElement('style')); ${K}.chatwheel.disable(); 'ok'`);
    await go(300); await wheel(120, 6); const without = await top(); check('without the helper it stands still (the control)', without === 300, String(without));
    await P.ev(`${K}.chatwheel.enable(); 'ok'`); await wheel(120, 1); const first = await top(); check('with it one turn moves it by one turn', first === 420, String(first));
    await wheel(120, 10); const ten = await top(); check('ten more: as far as ten turns go', ten === 1620, String(ten)); await wheel(120, 60); check('to the end', (await at()).left < 2, J(await at())); await wheel(-120, 5); check('and up again', (await at()).left === 600, J(await at()));
    check('it was said once, not at every turn', J(await P.ev(`window.__told`)) === J([{ down: true, helped: true, bounced: false, by: 1 }]), J(await P.ev(`window.__told`)));

    // ---- What is not a chat that stands still ----
    await go(300); await wheel(120, 2, { modifiers: 2 }); const ctrl = await top(); await P.ev(`window.__no = e => e.preventDefault(); document.addEventListener('wheel', window.__no, { passive: false }); 'ok'`); await wheel(120, 3); const stopped = await top(); await P.ev(`document.removeEventListener('wheel', window.__no); 'ok'`);
    check('Ctrl and the wheel, and a wheel somebody else took', ctrl === 300 && stopped === 300, J([ctrl, stopped]));
    await P.ev(`document.querySelector('#w49').remove(); (b => { b.id = 'w49box'; b.style.cssText = 'flex:none;position:sticky;top:0;z-index:9;height:2000px;overflow-y:auto;max-height:700px;background:#333'; b.innerHTML = '<div style="height:1500px">.</div>'; ${CH}.prepend(b); })(document.createElement('div')); 'ok'`);
    await go(0); await wheel(120, 3); const box = await P.ev(`document.querySelector('#w49box').scrollTop`), still = await top(); check('a box in the chat scrolls first, the chat stays', box === 360 && still === 0, J([box, still]));
    await P.ev(`(b => { b.style.overscrollBehavior = 'contain'; b.scrollTop = 9999; })(document.querySelector('#w49box')); 'ok'`); await sleep(900); await wheel(120, 3); check('a box that keeps the wheel at its end keeps it', await top() === 0, String(await top())); await P.ev(`document.querySelector('#w49box').remove(); 'ok'`);
    // A box with a few pixels to scroll, under the mouse all the time (a block of code a little too high)
    const few = async helper => { await P.ev(`${K}.chatwheel.${helper ? 'enable' : 'disable'}(); document.querySelector('#w49few')?.remove(); (b => { b.id = 'w49few'; b.style.cssText = 'flex:none;position:sticky;top:0;z-index:9;height:700px;overflow:auto;background:#333'; b.innerHTML = '<div style="height:706px">.</div>'; ${CH}.prepend(b); })(document.createElement('div')); 'ok'`); await go(0); await wheel(120, 8); return top(); };
    const lost = await few(false), got = await few(true); check('a box with six pixels to scroll: at least as far as without the helper, never further than the wheel', got >= lost && got <= 960, J([lost, got])); await P.ev(`document.querySelector('#w49few').remove(); 'ok'`);
    // ---- The next turn of the wheel takes it back ----
    // As if the browser thought that the chat ends at 243: what is beyond goes back at every turn, code can scroll anywhere, a new scroll box
    // heals it. `late`: the page hears of the turn before the chat goes back.
    const old = async (late, who = '') => {
        await P.ev(`${K}.chatwheel.disable(); ${K}.chatwheel.enable(); 'ok'`);
        await P.ev(`(() => { const c = ${CH}, d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop'); (s => { s.id = 'w58'; s.textContent = '#chat > .mes, #chat .mes_block { overflow-y: auto !important; overscroll-behavior: contain !important; flex-shrink: 0 !important; }'; document.head.append(s); })(document.createElement('style'));
            d.set.call(c, 243); window.__told.length = 0; window.__w58 = { stale: true, clips: 0 }; const w = window.__w58, pull = () => { if (w.stale && c.scrollTop > 243) { if (${J(who)}) c.scrollTop = 243; else d.set.call(c, 243); } };
            w.turn = e => { if (e.defaultPrevented && !${J(who)}) return; if (${late}) requestAnimationFrame(pull); else pull(); }; window.addEventListener('wheel', w.turn, { passive: true }); const see = () => { if (getComputedStyle(c).overflowY === 'clip') { w.stale = false; w.clips++; } if (!w.end) requestAnimationFrame(see); }; see(); })(); 'ok'`);
        const tops = []; for (let i = 0; i < 6; i++) { await wheel(120); tops.push(await top()); } await sleep(300);
        // (the hand rests, the browser gets the wheel again and takes the chat back: from then on it is ours for good)
        const later = []; if (!who) { await sleep(1800); for (let i = 0; i < 3; i++) { await wheel(120); await sleep(350); later.push(await top()); } await sleep(300); }
        const r = { tops, later, own: await P.ev(`${K}.chatwheel.own() === Infinity`), told: await P.ev(`window.__notes.splice(0)`) }; await P.ev(`window.__w58.end = true; window.removeEventListener('wheel', window.__w58.turn); document.querySelector('#w58').remove(); 'ok'`); return r;
    };
    await P.ev(`window.__notes = []; window.addEventListener('stdesk:wheel-stuck', e => { const { path, ...x } = e.detail; window.__notes.push(x); }); 'ok'`); const own = () => P.ev(`['scrollTop', 'scrollTo'].map(n => Object.getOwnPropertyDescriptor(${CH}, n)).map(d => String(d?.set || d?.value)).join()`), smooth = await own();
    const goesOn = r => r.own && [r.tops, r.later].every(l => l.every((t, i) => !i || t - l[i - 1] === 120)) && r.later[0] === r.tops.at(-1) + 120;
    for (const late of [false, true]) { if (late) await sleep(21000); const r = await old(late); check(`taken back by the next turn${late ? ', a frame later' : ''}: the wheel is ours from then on, every turn counts`, goesOn(r), J([r.tops, r.later, r.own])); const n = r.told.find(x => x.back); check('and the note says so', !!n && n.top <= 243 && n.own && n.held && !n.by.length, J(r.told)); }
    await sleep(21000); const script = await old(true, 'script'); check('a script that takes it back is named, and the browser keeps the wheel', script.told.some(x => x.back && x.by.length && !x.own), J([script.tops, script.own, script.told]));
    await sleep(10500); check('what long chats have on the chat is there as before', smooth.includes('onScrollTopSet') && await own() === smooth, (await own()).slice(0, 80));

    // What it costs, on every turn of the wheel
    const cost = await P.ev(`(() => { const e = document.querySelector('#chat .mes_text p'), t = performance.now(); for (let i = 0; i < 200; i++) e.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true, deltaY: 1 })); return (performance.now() - t) / 200; })()`); await sleep(400); check('a turn costs next to nothing', cost < 0.5, `${cost.toFixed(3)} ms`);
    await P.ev(`${K}.parts.layout.disable(); 'ok'`); check('SillyTavern+ off: it is gone', await P.ev(`!${K}.chatwheel.isOn()`));
} catch (e) { check('no error', false, String(e.stack || e).slice(0, 900)); } finally { if (P && made.length) await removePeople(P, made).catch(() => {}); if (a) await a.quit().catch(() => {}); keep(); }
finish();
