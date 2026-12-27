// A very small page, only what page/nodestudio.js uses (graph48.test.mjs). No test itself.
class Ev { constructor(type, more = {}) { this.type = type; Object.assign(this, more); this.stopped = false; } preventDefault() {} stopPropagation() { this.stopped = true; } composedPath() { return this.path; } }
class N {
    constructor(tag) { this.tagName = tag; this.childNodes = []; this.parentNode = null; this.cls = new Set(); this.dataset = {}; this.attrs = {}; this.on = {}; this.style = {}; this.hidden = false; this._t = '';
        const c = this.cls; this.classList = { add: x => c.add(x), remove: x => c.delete(x), contains: x => c.has(x), toggle: (x, y) => { const w = y === undefined ? !c.has(x) : y; w ? c.add(x) : c.delete(x); return w; } }; }
    set className(v) { this.cls.clear(); for (const x of v.split(/\s+/)) if (x) this.cls.add(x); } get className() { return [...this.cls].join(' '); }
    get textContent() { return this.childNodes.length ? this.childNodes.map(n => n.textContent).join(' ') : this._t; } set textContent(v) { this.replaceChildren(); this._t = String(v); }
    append(...ns) { for (const n of ns) { if (n.tagName === '#frag') { this.append(...n.childNodes.slice()); n.childNodes = []; continue; } if (n.parentNode) n.remove(); n.parentNode = this; this.childNodes.push(n); } }
    appendChild(n) { this.append(n); }
    remove() { const p = this.parentNode; if (p) p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...ns) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._t = ''; this.append(...ns); }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(t, f) { (this.on[t] ||= []).push(f); } removeEventListener(t, f) { this.on[t] = (this.on[t] || []).filter(x => x !== f); }
    fire(t, more) { const path = []; for (let n = this; n; n = n.parentNode || n.hostEl) path.push(n); const e = new Ev(t, { target: this, path, ...more }); const out = []; for (const n of path) { if (e.stopped) break; for (const f of n.on[t] || []) out.push(f(e)); } return Promise.all(out); }
    click() { if (this.disabled) return; return this.fire('click'); }
    get isConnected() { let n = this; while (n) { if (n === document.body) return true; n = n.parentNode || n.hostEl; } return false; }
    get firstChild() { return this.childNodes[0]; }
    contains(x) { for (; x; x = x.parentNode) if (x === this) return true; return false; }
    getRootNode() { let n = this; while (n.parentNode) n = n.parentNode; return n; }
    attachShadow() { const r = new N('#shadow'); r.hostEl = this; r.host = this; this.shadowRoot = r; return r; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }; }
    scrollIntoView() {} focus() {} select() {}
    is(sel) { const cl = [...sel.matchAll(/\.([\w-]+)/g)].map(m => m[1]), at = [...sel.matchAll(/\[data-([\w-]+)(?:="([^"]*)")?\]/g)]; return cl.every(c => this.cls.has(c)) && at.every(([, k, v]) => { const d = this.dataset[k.replace(/-(\w)/g, (_, x) => x.toUpperCase())]; return d !== undefined && (v === undefined || d === v); }); }
    matches(s) { return s.split(',').some(x => this.is(x.trim())); }
    all() { return this.childNodes.flatMap(c => [c, ...c.all()]); }
    querySelectorAll(s) { return this.all().filter(n => n.matches(s)); } querySelector(s) { return this.querySelectorAll(s)[0] || null; }
}
globalThis.document = { createElement: t => new N(t), createElementNS: (_, t) => new N(t), createDocumentFragment: () => new N('#frag'), addEventListener() {}, removeEventListener() {} };
document.body = new N('body'); document.querySelector = s => s === '#settings_preset_openai' ? { selectedOptions: [{ textContent: globalThis.PRESET }] } : null;
const w = new N('window'); globalThis.window = globalThis; for (const k of ['addEventListener', 'removeEventListener']) globalThis[k] = w[k].bind(w); globalThis.winOn = w.on;
globalThis.ResizeObserver = class { observe() {} disconnect() {} }; globalThis.requestAnimationFrame = f => setTimeout(f, 0); globalThis.cancelAnimationFrame = clearTimeout;
