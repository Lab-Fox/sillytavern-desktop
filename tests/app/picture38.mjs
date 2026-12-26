// Batch 38: a picture large beside the chat, and the background picture that can be seen.
//   node tests/app/picture38.mjs [--shots <folder>]
// Needs ST_CLONE (throwaway SillyTavern) and ST_RUNS. Made-up characters; the settings file is put back.
import fs from 'fs';
import path from 'path';
import { launch, check, finish, sleep, CLONE, TEST_SETTINGS } from './lib.mjs';
import { skipWelcome, keepClone, addPeople, removePeople } from '../copilot/clone-setup.mjs';

if (!CLONE) { console.log('Set ST_CLONE to a throwaway SillyTavern.'); process.exit(1); }
skipWelcome(CLONE);
const at = process.argv.indexOf('--shots'), SHOTS = at > 0 ? process.argv[at + 1] : '', back = keepClone(CLONE), J = JSON.stringify;
const SOLID = 'rgba(23, 23, 23, 1)', CLEAR = 'rgba(23, 23, 23, 0.5)', BG = 'url("backgrounds/bedroom%20clean.jpg")', NONE = 'url("backgrounds/__transparent.png")';
let a, P, made = [];
const F = `document.querySelector('[data-stdesk-part="picture"]')?.shadowRoot`, B = `document.querySelector('[data-stdesk-part="backdrop"]')?.shadowRoot`, C = 'SillyTavern.getContext()', L = 'window.__stDesktopPageKit.parts.layout';
const until = async (e, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await P.ev(e).catch(() => false)) return true; return false; };
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${n}.png`), Buffer.from((await P.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
const mouse = (x, y, type = 'mouseMoved', more = {}) => P.send('Input.dispatchMouseEvent', { type, x, y, ...more });
const click = async (x, y) => { await mouse(x, y); await mouse(x, y, 'mousePressed', { button: 'left', buttons: 1, clickCount: 1 }); await mouse(x, y, 'mouseReleased', { button: 'left', clickCount: 1 }); await sleep(350); };
const drag = async (x, y, dx, dy) => { await mouse(x, y); await mouse(x, y, 'mousePressed', { button: 'left', buttons: 1, clickCount: 1 }); for (let i = 1; i <= 5; i++) { await mouse(x + dx * i / 5, y + dy * i / 5, 'mouseMoved', { button: 'left', buttons: 1 }); await sleep(20); } await mouse(x + dx, y + dy, 'mouseReleased', { button: 'left', clickCount: 1 }); await sleep(200); };
const key = async (k, code = k, vk = 27) => { for (const type of ['keyDown', 'keyUp']) await P.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk }); await sleep(250); };
const middle = e => P.ev(`(r => [r.left + r.width / 2, r.top + r.height / 2])(${e}.getBoundingClientRect())`);
const press = async e => { await P.ev(`${e}?.scrollIntoViewIfNeeded?.(); 'ok'`); await sleep(80); return click(...await middle(e)); };
const size = async (width, height) => { await P.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(450); };
// Is it there, is it on top, and does it leave the text alone?
const seen = () => P.ev(`(() => { const f = ${F}?.querySelector('.frame'), theirs = document.querySelector('.zoomed_avatar[forchar]'), e = f && !f.hidden ? f : theirs; if (!e) return { open: false };
    const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), t = document.querySelector('#chat .mes .mes_text').getBoundingClientRect(), s = document.querySelector('#sheld').getBoundingClientRect(), i = e.querySelector('img');
    return { open: true, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), onTop: !!top && (e.contains(top) || top === e.getRootNode().host), src: decodeURIComponent(i.getAttribute('src') || ''), real: i.naturalWidth, overText: r.right > t.left && r.left < t.right, inside: r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1, zoom: getComputedStyle(i).transform }; })()`);
const face = n => `document.querySelectorAll('#chat .mes .avatar img')[${n}]`;
const look = async (tint, bg) => { await P.ev(`(async () => { document.documentElement.style.setProperty('--SmartThemeChatTintColor', ${J(tint)}); const b = document.querySelector('#bg1'); b.style.transition = 'none'; b.style.backgroundImage = ${J(bg)}; ${C}.eventSource.emit(${C}.eventTypes.BACKGROUND_CHANGED || 'x', ${J(bg)}); })(); 'ok'`); await sleep(350); };
// What the page looks like at a point: the picture of the page itself, not what the rules say
const colour = async pts => P.ev(`await (async () => { const i = new Image(); i.src = 'data:image/png;base64,${(await P.send('Page.captureScreenshot', { format: 'png' })).result.data}'; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return ${J(pts)}.map(([x, y]) => { const d = g.getImageData(x - 15, y - 15, 30, 30).data; let r = 0; for (let k = 0; k < d.length; k += 4) r += d[k] + d[k + 1] + d[k + 2]; return Math.round(r / (d.length / 4) / 3); }); })()`);
const person = async n => { await P.ev(`await window.__stDesktopPageKit.people.bar.person('char:${made[n]}'); 'ok'`); await until(`${C}.characters[${C}.characterId]?.avatar === ${J(made[n])} && document.querySelectorAll('#chat .mes').length > 1`); await sleep(500); };
const ready = () => until(`!!window.__stDesktopPageKit?.parts?.plus && (await import('/script.js')).settingsReady === true && ${C}.characters.length > 0 && !document.querySelector('.splash-screen')`, 90000);
const shut = async () => { await P.ev(`[...document.querySelector('[data-stdesk-part="layout"]').shadowRoot.querySelectorAll('.ptitle .close')].filter(b => b.offsetParent).forEach(b => b.click()); 'ok'`); await until(`!document.querySelector('.drawer-content.openDrawer')`); await sleep(400); };
const off = async () => { await key('Escape'); if ((await seen()).open) await P.ev(`document.querySelector('.zoomed_avatar[forchar]')?.remove(); window.__stDesktopPageKit.picture?.close(); 'ok'`); };

try {
    a = await launch({ name: 'picture38', settings: { ...TEST_SETTINGS, plus: true } });
    await a.launcher.ev(`await D.startServer(); 'ok'`); P = await a.page('localhost:8123/', 240); await ready(); await size(1920, 1000);
    const say = ['*She waits at the pier.* "You came."', 'I nod.', 'Here it is: ![the room](/backgrounds/bedroom%20clean.jpg)', 'Oh.', '"Then let us go."'];
    made = await addPeople(P, CLONE, [{ name: 'P38 Mira & Vale', avatar: 'hsl(200 45% 40%)', chats: [{ file: 'one', ago: 5, say }] }, { name: 'P38 Tobias', avatar: 'hsl(20 45% 40%)', chats: [{ file: 'one', ago: 9, say: say.slice(0, 2) }] }]);
    await person(0);

    // ---- 38.5 Speed ----
    check('jQuery keeps all rules ready, not 50', await P.ev(`jQuery.expr.cacheLength`) === 1000);
    await P.ev(`window.__stDesktopPageKit.people.show('own'); 'ok'`); await sleep(400); check('SillyTavern\'s own list: its pictures don\'t hold up the page', await P.ev(`(l => l.length > 1 && l.every(i => i.decoding === 'async'))([...document.querySelectorAll('#rm_print_characters_block img')])`)); await P.ev(`window.__stDesktopPageKit.people.show('list'); 'ok'`); await shut();

    // (found on the way: SillyTavern's welcome page that comes after a chat was opened)
    await P.ev(`(d => { d.className = 'welcomePanel'; document.querySelector('#chat').prepend(d); })(document.createElement('div')); 'ok'`); await sleep(400); check('a welcome page that comes too late doesn\'t stand in the chat', await P.ev(`!document.querySelector('#chat .welcomePanel, #chat [data-stdesk-start]') && document.querySelectorAll('#chat > .mes').length === 5`));

    // ---- 38.1 A click on somebody's picture ----
    await look(SOLID, NONE); await press(face(0)); let s = await seen();
    check('a click on the picture shows it large, over nothing that hides it', s.open && s.onTop, J(s)); check('beside the text, inside the chat\'s place', s.open && !s.overText && s.inside && s.w > 250, J(s)); check('it is the full picture, not the small one', /characters\/P38 Mira & Vale\.png/.test(s.src) && s.real === 400, J(s)); await shot('1-person');
    await press(face(0)); check('the same click closes it', !(await seen()).open);
    await press(face(0)); await press(face(1)); s = await seen(); check('another picture takes its place', s.open && !/Mira/.test(s.src), J(s)); await key('Escape'); check('Escape closes it', !(await seen()).open);
    await look(CLEAR, BG); await press(face(0)); s = await seen(); check('the same with a clear theme and a background', s.onTop && !s.overText, J(s)); await off();
    await P.ev(`${L}.openDrawer('#rm_api_block'); 'ok'`); await sleep(500); await press(face(0)); s = await seen(); check('with a panel open: right of the panel', s.onTop && s.inside, J(s)); await shut(); const s0 = await seen(); check('the panel closes: it moves along', s0.inside && !s0.overText, J([s, s0])); check('and is beside the text again', s0.x < 200 && s0.w > 400, J(s0)); await off();
    for (const [w, h] of [[1280, 800], [900, 700]]) { await size(w, h); await press(face(0)); s = await seen(); check(`${w} pixels: on top and inside`, s.onTop && s.inside && s.w >= 140, J(s)); await shot(`2-${w}`); await off(); }
    await size(1920, 1000);

    // ---- 38.2 Moving, size, zoom, keep ----
    await press(face(0)); s = await seen(); await drag(s.x + s.w / 2, s.y + s.h / 2, 900, -150); let t = await seen(); check('dragged', Math.abs(t.x - s.x - 900) < 3 && t.y < s.y && t.w === s.w, J([s, t]));
    await drag(t.x + t.w - 6, t.y + t.h - 6, -120, -100); let u = await seen(); check('its corner makes it smaller, in shape', u.w < t.w - 60 && Math.abs(u.w / u.h - t.w / t.h) < 0.02 && u.x === t.x, J([t, u]));
    await mouse(u.x + 40, u.y + 60); await P.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: u.x + 40, y: u.y + 60, deltaX: 0, deltaY: -300 }); await sleep(200); let z = await seen(); check('the wheel zooms, the frame stays', z.zoom !== 'none' && z.w === u.w && z.x === u.x, J(z)); await drag(u.x + 60, u.y + 80, 40, 0); const z2 = await seen(); check('zoomed, a drag moves the picture inside', z2.x === u.x && z2.zoom !== z.zoom, J([z, z2]));
    await press(face(0)); await press(face(0)); const v = await seen(); check('place and size are remembered, the zoom is not', Math.abs(v.x - u.x) < 3 && Math.abs(v.y - u.y) < 3 && Math.abs(v.w - u.w) < 3 && v.zoom === 'none', J([u, v]));
    await person(1); check('another chat closes it', !(await seen()).open); await press(face(0)); s = await seen(); await mouse(s.x + 30, s.y + 90); await sleep(200); await shot('3-hover'); if (s.open && await P.ev(`!!${F}?.querySelector('.keep')`)) await press(`${F}.querySelector('.keep')`); check('kept', await P.ev(`${F}?.querySelector('.keep')?.getAttribute('aria-pressed') === 'true'`));
    await key('Escape'); check('a kept one stays with Escape', (await seen()).open); await person(0); await until(`/Mira/.test(decodeURIComponent(${F}?.querySelector('img')?.src || ''))`); s = await seen(); check('and shows whoever one writes with', s.open && /Mira/.test(s.src), J(s));
    await P.send('Page.reload'); await sleep(1500); await ready(); await size(1920, 1000); await person(0); await until(`!!${F}?.querySelector('.frame:not([hidden])')`, 4000); s = await seen(); check('also after the page is loaded anew, at its place', s.open && Math.abs(s.x - v.x) < 3 && /Mira/.test(s.src), J([v, s]));
    await P.ev(`document.querySelector('#send_textarea').focus(); 'ok'`); await P.send('Input.insertText', { text: 'abc' }); check('one can go on writing', await P.ev(`document.querySelector('#send_textarea').value`) === 'abc'); await P.ev(`(t => { t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#send_textarea')); 'ok'`);
    if (await P.ev(`!!${F}?.querySelector('.close')`)) { await mouse(s.x + 30, s.y + 90); await press(`${F}.querySelector('.close')`); } check('its ✕ closes it for good', !(await seen()).open); await P.ev(`${L}.reset(); 'ok'`);

    // ---- 38.3 Pictures of messages ----
    await P.ev(`document.querySelector('#chat .mes_text img').scrollIntoView({ block: 'center' }); 'ok'`); await sleep(300); await press(`document.querySelector('#chat .mes_text img')`); s = await seen(); check('a picture in the text opens beside it', s.open && s.onTop && /bedroom clean/.test(s.src) && !s.overText, J(s)); await off();
    await P.ev(`await (async () => { const c = ${C}; c.chat[4].extra = { ...c.chat[4].extra, media: [{ type: 'image', url: '/backgrounds/bedroom%20cyberpunk.jpg', title: 'City' }], media_display: 'list', inline_image: true }; await c.saveChat(); await c.reloadCurrentChat(); return 'ok'; })()`); await until(`!!document.querySelector('#chat .mes_img')?.naturalWidth`); await sleep(500);
    await P.ev(`document.querySelector('#chat .mes_img').scrollIntoView({ block: 'center' }); 'ok'`); await sleep(300); check('SillyTavern\'s own pictures have the button once', await P.ev(`document.querySelectorAll('#chat .mes_img_controls .stdesk-beside').length === 1`)); await mouse(...await middle(`document.querySelector('#chat .mes_img')`)); await sleep(300); await shot('4-message'); if (await P.ev(`!!document.querySelector('#chat .stdesk-beside')`)) await press(`document.querySelector('#chat .stdesk-beside')`); s = await seen(); check('it opens beside the chat', s.open && /cyberpunk/.test(s.src) && s.onTop, J(s)); await shot('5-message-beside');
    if (s.open && await P.ev(`!!${F}?.querySelector('.next')`)) await press(`${F}.querySelector('.next')`); s = await seen(); check('the arrow shows the other picture of the chat', s.open && /bedroom clean/.test(s.src), J(s)); await off();
    await press(`document.querySelector('#chat .mes_img')`); check('a click on it still opens SillyTavern\'s window', await until(`!!document.querySelector('dialog[open] .img_enlarged')`, 3000)); await key('Escape'); await until(`!document.querySelector('dialog[open]')`);

    // ---- 38.4 The background ----
    const spots = [[250, 700], [1180, 930]], bare = async bg => { await look('rgba(0, 0, 0, 0)', bg); await P.ev(`window.__stDesktopPageKit.backdrop?.reset(); 'ok'`); return colour(spots); };
    const [side, mid] = await bare(BG); await look(SOLID, BG); let c = await colour(spots); check('a solid theme: the picture shows beside the text', side > 60 && Math.abs(c[0] - side) < 8, J([side, mid, c])); check('behind the text is the chat\'s own colour', Math.abs(c[1] - 23) < 4, J(c)); await shot('6-solid');
    const form = await P.ev(`(f => [f.left + f.width / 2, f.top - 12])(document.querySelector('#form_sheld').getBoundingClientRect())`); { const w = await colour([[1180, form[1]], [1180, form[1] - 25], [250, 975]]); check('one sheet down to the text box, no stripe across', Math.abs(w[0] - w[1]) < 5 && w[2] > 40, J(w)); }
    await look(SOLID, NONE); c = await colour(spots); check('no background chosen: the chat fills the page as before', Math.abs(c[0] - 23) < 4 && Math.abs(c[1] - 23) < 4, J(c)); check('and nothing about it in the panel', await P.ev(`!${B} || document.querySelector('[data-stdesk-part="backdrop"]').hidden`));
    await look(CLEAR, BG); c = await colour(spots); check('a clear theme stays as it was: one colour over all of it', Math.abs(c[0] - (side + 23) / 2) < 12 && c[0] < side - 10, J([side, c]));
    await look(SOLID, BG); await P.ev(`${L}.openDrawer('#Backgrounds'); 'ok'`); await sleep(700); check('the panel has the two choices', await P.ev(`${B}?.querySelectorAll('.r').length === 2 && ${B}.querySelector('[aria-pressed="true"]').textContent === 'Picture'`)); await shot('7-panel');
    const slide = async v => { await P.ev(`(i => { if (!i) return; i.value = ${v}; i.dispatchEvent(new Event('input')); })(${B}?.querySelector('input')); 'ok'`); await sleep(250); }, right = [[1700, 700], [1180, 930]]; const b0 = await colour(right); await slide(60); const b1 = await colour(right); check('the slider lets the picture through behind the text', b1[1] > b0[1] + 15 && Math.abs(b1[0] - b0[0]) < 4, J([b0, b1])); await shot('8-clear');
    if (await P.ev(`!!${B}`)) await press(`${B}.querySelectorAll('.seg button')[1]`); const b2 = await colour(right); check('"Chat colour" beside the text: one look everywhere', Math.abs(b2[0] - b0[0]) > 10 && Math.abs(b2[1] - b1[1]) < 12, J([b0, b2]));
    await P.send('Page.reload'); await sleep(1500); await ready(); await size(1920, 1000); await person(0); await look(SOLID, BG); check('remembered', await P.ev(`(s => s?.choice.sides === 'off' && s.choice.clear === 60)(window.__stDesktopPageKit.backdrop?.state())`)); await P.ev(`${L}.reset(); 'ok'`); await sleep(200); c = await colour(spots); check('reset: as on the first day', Math.abs(c[0] - side) < 8 && Math.abs(c[1] - 23) < 4, J(c));

    // ---- What else SillyTavern puts there ----
    await P.ev(`(d => { d.className = 'draggable'; d.id = 'p38'; d.style.display = 'block'; d.style.height = '300px'; d.append(document.createElement('img')); document.querySelector('#movingDivs').append(d); })(document.createElement('div')); 'ok'`); await sleep(200); check('a window of an extension (the gallery) lies over the chat, right of the icons', await P.ev(`(r => { const e = document.elementFromPoint(r.left + 40, r.top + 40); return r.left >= 60 && !!e?.closest('#p38'); })(document.querySelector('#p38').getBoundingClientRect())`)); await size(900, 700); check('in a narrow window it has the whole screen, as SillyTavern wants it', await P.ev(`(r => r.left === 0 && r.width === innerWidth)(document.querySelector('#p38').getBoundingClientRect())`)); await size(1920, 1000); await P.ev(`document.querySelector('#p38').remove(); 'ok'`);
    if (await P.ev(`!!document.querySelector('#expression-image')`)) { await look(SOLID, NONE); await P.ev(`(i => { i.src = '/backgrounds/bedroom%20clean.jpg'; i.classList.remove('default'); document.querySelector('#expression-holder').style.display = ''; })(document.querySelector('#expression-image')); 'ok'`); await sleep(700); const r = await P.ev(`(r => ({ x: r.left, r: r.right, y: r.top + r.height / 2, w: r.width }))(document.querySelector('#expression-image').getBoundingClientRect())`), t0 = await P.ev(`document.querySelector('#chat .mes').getBoundingClientRect().left`); check('the character\'s figure can be seen, between the icons and the text', r.w > 50 && r.x >= 59 && r.r <= t0 + 1 && (await colour([[Math.round(r.x + r.w / 2), Math.round(r.y)]]))[0] > 60, J([r, t0])); await shot('9-figure'); await P.ev(`document.querySelector('#expression-image').removeAttribute('src'); 'ok'`); } else console.log('(no Expressions in this SillyTavern: not looked at)');
    await P.ev(`document.body.classList.add('waifuMode'); 'ok'`); await look(SOLID, BG); check('the visual novel mode is left alone', await P.ev(`getComputedStyle(document.querySelector('#sheld'), '::before').content === 'none'`)); await P.ev(`document.body.classList.remove('waifuMode'); 'ok'`);
    // ---- Off means off ----
    await a.launcher.ev(`await D.setSettings?.({ plus: false }); 'ok'`).catch(() => {}); await P.ev(`${L}.disable(); 'ok'`); await sleep(400); await P.ev(`window.__stDesktopPageKit.set('smooth', false); 'ok'`); check('performance switched off: jQuery\'s own number again', await P.ev(`jQuery.expr.cacheLength`) === 50); check('switched off: nothing of it is left', await P.ev(`!document.querySelector('[data-stdesk-part="picture"], [data-stdesk-part="backdrop"], .stdesk-beside') && getComputedStyle(document.querySelector('#sheld'), '::before').content === 'none'`));
} catch (e) { check('no error', false, String(e.stack || e).slice(0, 900)); } finally {
    try { if (P && made.length) await removePeople(P, made); } catch (e) { console.log('(cleaning up)', String(e.message).slice(0, 200)); }
    await a?.quit().catch(() => {}); back();
}
finish();
