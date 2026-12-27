// page/nodestudio.js — SillyTavern+ Batch 17G: Advanced Prompt Studio (Blender-Style Visual Node Graph).
// Zero startup cost: creates NO DOM until first open(). All UI lives in an open shadow root
// at z-index 5096 (above promptmgr 5095, below ide-modal 5098 & presets 30000).
// Reuses Batch 17F CodeMirror 6 IDE (kit.parts.ide.createEditor) inside its right-hand Node Inspector Drawer.
// Visual metadata (positions, frames, reroutes, viewport) persists atomically in <userData>/plus/prompt-studio.json
// and syncs Frames 1:1 with Batch 17E prompt-groups.json — NEVER modifies SillyTavern preset .json structure.
(() => {
    const kit = window.__stDesktopPageKit;
    if (!kit || kit.parts.nodestudio) return;

    const PG = window.__stDesktopPromptGraph;
    const LANG = window.__stDesktopIdeLang;
    const HOST_ATTR = 'data-stdesk-part';
    const PART_NAME = 'nodestudio';
    const BODY_OPEN_CLASS = 'stdesk-nodestudio-open';

    const FRAME_COLORS = ['#2a84c2', '#1e7f7c', '#c98a22', '#7b4ec2', '#2d8a5b', '#c2416a'];
    const SOCKET_COLORS = {
        flow: '#14b8a6',
        local: '#f59e0b',
        global: '#a855f7',
        context: '#22d3ee',
        outlet: '#ec4899',
        error: '#ef4444',
    };

    const el = (tag, cls, txt) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (txt !== undefined) n.textContent = txt;
        return n;
    };

    const SHADOW_CSS = `
        :host {
            all: initial;
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            z-index: 5096;
            pointer-events: none;
            font-family: var(--mainFontFamily, 'Noto Sans', 'Segoe UI', system-ui, sans-serif);
            font-size: 12.5px;
            line-height: 1.35;
            color: #e6e9f0;
        }
        [hidden] { display: none !important; }
        * { box-sizing: border-box; }
        button, input, select { font: inherit; color: inherit; }
        button { background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }

        .studio {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            pointer-events: auto;
            display: flex;
            flex-direction: column;
            background: #181a1f;
            color: #e6e9f0;
            user-select: none;
        }

        /* Inside the prompt editor (page/prompteditor.js): it has the name, Save, Close and the menu */
        .studio.inside, .inside .add-menu, .inside .mini-modal-bg, .inside .toast { position: absolute; }
        .studio.inside, .inside .mini-modal-bg { width: 100%; height: 100%; }
        .inside .toast { left: 50%; top: calc(100% - 20px); }
        .inside :is(.brand, .preset-pill, .sep, .aside, .stat-pill:not(.warn)) { display: none; }
        .inside .topbar { padding: 6px 12px; gap: 6px; box-shadow: none; }

        /* Top Blender-inspired Toolbar */
        .topbar {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 4px;
            padding: 5px 8px;
            background: #1f2229;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
            z-index: 4;
        }
        .brand {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-weight: 700;
            font-size: 12.5px;
            color: var(--SmartThemeQuoteColor, #f59e0b);
            margin-right: 1px;
            white-space: nowrap;
        }
        .preset-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 2px 6px;
            border-radius: 5px;
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid rgba(255, 255, 255, 0.12);
            font-size: 11px;
            font-weight: 600;
            color: #f3f5fa;
            max-width: 132px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .dirty-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #f59e0b;
            flex: 0 0 auto;
        }
        .preset-ico {
            width: 16px;
            height: 16px;
            border-radius: 4px;
            object-fit: cover;
            flex: 0 0 auto;
        }
        .sep {
            width: 1px;
            height: 16px;
            background: rgba(255, 255, 255, 0.12);
            margin: 0 1px;
        }
        .tbtn {
            height: 25px;
            padding: 0 6px;
            border-radius: 5px;
            border: 1px solid rgba(255, 255, 255, 0.14);
            background: rgba(255, 255, 255, 0.055);
            font-size: 11px;
            font-weight: 600;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            gap: 3px;
        }
        .tbtn:hover:not(:disabled) { border-color: var(--SmartThemeQuoteColor, #e18a24); background: rgba(255, 255, 255, 0.11); }
        .tbtn:disabled { opacity: 0.36; cursor: default; }
        .tbtn.on {
            border-color: rgba(245, 158, 11, 0.78);
            background: rgba(245, 158, 11, 0.2);
            color: #fcd34d;
        }
        .tbtn.primary {
            border-color: rgba(245, 158, 11, 0.85);
            background: rgba(245, 158, 11, 0.24);
            color: #fff;
        }
        .tbtn.danger { border-color: rgba(239, 68, 68, 0.55); color: #fca5a5; }
        .tbtn.danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.2); }

        .search-inp {
            height: 25px;
            width: 112px;
            padding: 0 6px;
            border-radius: 5px;
            border: 1px solid rgba(255, 255, 255, 0.14);
            background: rgba(0, 0, 0, 0.36);
            font-size: 11px;
            outline: none;
        }
        .search-inp:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .spacer { flex: 1 1 auto; }
        .stat-pill {
            font-size: 11px;
            padding: 2px 6px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.06);
            color: rgba(230, 234, 244, 0.82);
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
        }
        @media (max-width: 1360px) {
            .topbar { gap: 3px; padding: 5px 6px; }
            .topbar .tbtn { padding: 0 5px; font-size: 10.5px; }
            .topbar .search-inp { width: 94px; }
            .topbar .preset-pill { max-width: 104px; }
            .topbar .sep { margin: 0; }
        }
        .stat-pill.warn { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.45); }

        /* Main Body: Canvas + Optional Right Inspector Drawer */
        .body {
            flex: 1 1 auto;
            min-height: 0;
            display: flex;
            position: relative;
            overflow: hidden;
        }
        .canvas-wrap {
            flex: 1 1 auto;
            min-width: 0;
            position: relative;
            overflow: hidden;
            cursor: grab;
            background-color: #17191e;
            background-image: radial-gradient(rgba(255, 255, 255, 0.12) 1px, transparent 1px);
            background-size: 24px 24px;
        }
        .canvas-wrap.panning { cursor: grabbing; }
        .canvas-wrap.cutting { cursor: crosshair; }

        .world {
            position: absolute;
            top: 0;
            left: 0;
            width: 0;
            height: 0;
            transform-origin: 0 0;
        }

        .frames-layer {
            position: absolute;
            top: 0;
            left: 0;
            z-index: 1;
        }
        .wires-svg {
            position: absolute;
            top: 0;
            left: 0;
            width: 1px;
            height: 1px;
            overflow: visible;
            pointer-events: none;
            z-index: 2;
        }
        .nodes-layer {
            position: absolute;
            top: 0;
            left: 0;
            z-index: 3;
        }
        .bubbles-svg {
            position: absolute;
            top: 0;
            left: 0;
            width: 1px;
            height: 1px;
            overflow: visible;
            pointer-events: none;
            z-index: 4;
        }
        .flow-bubble { pointer-events: auto; cursor: pointer; }
        .flow-bubble:hover rect { stroke-width: 2.2; filter: drop-shadow(0 0 4px rgba(20, 184, 166, 0.75)); }
        .reroutes-layer {
            position: absolute;
            top: 0;
            left: 0;
            z-index: 5;
        }

        /* Blender Frame Boxes */
        .frame-box {
            position: absolute;
            border-radius: 8px;
            border: 1.5px solid var(--frm-col, #2a84c2);
            background: color-mix(in srgb, var(--frm-col, #2a84c2) 11%, rgba(16, 18, 22, 0.72));
            box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.04);
            pointer-events: auto;
        }
        .frame-box.collapsed {
            height: 44px !important;
            overflow: hidden;
        }
        .frame-hdr {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 6px 10px;
            border-radius: 6px 6px 0 0;
            background: color-mix(in srgb, var(--frm-col, #2a84c2) 26%, rgba(18, 20, 26, 0.85));
            border-bottom: 1px solid rgba(255, 255, 255, 0.09);
            cursor: move;
            font-weight: 700;
            font-size: 12.5px;
        }
        .frame-lost { padding: 10px 12px; font-size: 12.5px; line-height: 1.4; }
        .frame-tidy { display: block; margin-top: 8px; padding: 4px 10px; border-radius: 5px; border: 1px solid rgba(255, 255, 255, 0.28); font-size: 12px; }
        .frame-tidy:hover, .frame-tidy:focus-visible { background: rgba(255, 255, 255, 0.14); }
        .frame-title {
            flex: 1 1 auto;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .frame-cnt {
            font-size: 10.5px;
            opacity: 0.75;
            font-variant-numeric: tabular-nums;
        }
        .frame-btn {
            width: 20px;
            height: 20px;
            border-radius: 4px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            opacity: 0.75;
        }
        .frame-btn:hover { opacity: 1; background: rgba(255, 255, 255, 0.14); }
        .frame-swatch {
            width: 11px;
            height: 11px;
            border-radius: 50%;
            background: var(--frm-col, #2a84c2);
            border: 1px solid rgba(255, 255, 255, 0.45);
        }

        /* Blender Node Cards */
        .node {
            position: absolute;
            width: 248px;
            border-radius: 7px;
            background: #272a33;
            border: 1px solid #3c414f;
            box-shadow: 0 7px 22px rgba(0, 0, 0, 0.48);
            pointer-events: auto;
            transition: box-shadow 90ms ease, border-color 90ms ease;
        }
        .node:hover { border-color: #5b6275; }
        .node.selected {
            border-color: #f59e0b;
            box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.42), 0 10px 26px rgba(0, 0, 0, 0.56);
        }
        .node.search-hit {
            box-shadow: 0 0 0 2px #22d3ee, 0 10px 26px rgba(0, 0, 0, 0.56);
        }
        .node.muted {
            opacity: 0.8;
            filter: saturate(0.45);
        }
        .node.drop-target {
            border-color: #22d3ee;
            box-shadow: 0 0 0 3px rgba(34, 211, 238, 0.45);
        }

        .node-hdr {
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 5px 8px;
            border-radius: 6px 6px 0 0;
            background: #1d7674;
            color: #fff;
            font-weight: 700;
            font-size: 12px;
            cursor: move;
            border-bottom: 1px solid rgba(0, 0, 0, 0.25);
        }
        .node.kind-system .node-hdr { background: linear-gradient(180deg, #218380, #186462); }
        .node.kind-user .node-hdr { background: linear-gradient(180deg, #2e8b5c, #226a46); }
        .node.kind-assistant .node-hdr { background: linear-gradient(180deg, #7a4fd1, #5c38a3); }
        .node.kind-marker .node-hdr { background: linear-gradient(180deg, #c6851f, #9c6614); }
        .node.kind-depth .node-hdr { background: linear-gradient(180deg, #2b83c4, #1f6499); }
        .node.kind-source .node-hdr { background: linear-gradient(180deg, #2b627a, #1f4a5c); }
        .node.kind-sink .node-hdr { background: linear-gradient(180deg, #1f7b65, #165c4b); }

        .node-chev {
            width: 16px;
            height: 16px;
            font-size: 10px;
            opacity: 0.85;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border-radius: 3px;
            flex: 0 0 auto;
        }
        .node-chev:hover { background: rgba(255, 255, 255, 0.16); }
        .node-title {
            flex: 1 1 auto;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .node-order {
            flex: 0 0 auto;
            min-width: 21px;
            height: 19px;
            padding: 0 6px;
            border-radius: 999px;
            background: rgba(12, 14, 19, 0.76);
            border: 1.5px solid rgba(255, 255, 255, 0.42);
            color: #ffffff;
            font-size: 11px;
            font-weight: 800;
            font-variant-numeric: tabular-nums;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
        }
        .node.muted .node-order {
            opacity: 0.9;
            border-style: dashed;
            text-decoration: line-through;
        }
        .node-pill {
            font-size: 10px;
            font-weight: 700;
            padding: 1px 5px;
            border-radius: 999px;
            background: rgba(0, 0, 0, 0.34);
            color: rgba(255, 255, 255, 0.92);
            font-variant-numeric: tabular-nums;
            flex: 0 0 auto;
        }
        .node-mute {
            width: 18px;
            height: 18px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 700;
            background: rgba(0, 0, 0, 0.25);
            color: #d1fae5;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
        }
        .node-mute.off { background: rgba(239, 68, 68, 0.35); color: #fecaca; }

        .node-body {
            padding: 6px 0 7px;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .node.collapsed .node-snippet,
        .node.collapsed .node-meta { display: none; }

        .node-meta {
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 0 10px;
            font-size: 10.5px;
            opacity: 0.72;
        }
        .node-snippet {
            margin: 0 10px 2px;
            padding: 4px 6px;
            border-radius: 4px;
            background: rgba(0, 0, 0, 0.26);
            font-family: 'Cascadia Code', Consolas, monospace;
            font-size: 10.5px;
            color: rgba(226, 232, 240, 0.78);
            overflow: hidden;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            word-break: break-word;
            line-height: 1.35;
        }
        .node-ctx-note {
            margin: 0 10px 2px;
            padding: 3px 7px;
            border-radius: 5px;
            font-size: 10.5px;
            font-weight: 600;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            cursor: pointer;
            text-align: left;
            border: 1px solid rgba(45, 212, 191, 0.45);
            background: rgba(20, 184, 166, 0.16);
            color: #99f6e4;
        }
        .node-ctx-note:hover { background: rgba(20, 184, 166, 0.28); }
        .node-ctx-note.dup {
            border-color: rgba(245, 158, 11, 0.6);
            background: rgba(245, 158, 11, 0.16);
            color: #fde68a;
        }
        .sock-badge {
            font-size: 9.5px;
            font-weight: 700;
            padding: 0 4px;
            border-radius: 3px;
            line-height: 1.4;
        }
        .sock-badge.macro { background: rgba(20, 184, 166, 0.24); color: #5eead4; border: 1px solid rgba(20, 184, 166, 0.45); }
        .sock-badge.dup { background: rgba(245, 158, 11, 0.26); color: #fde68a; border: 1px solid rgba(245, 158, 11, 0.55); }
        .sock-badge.miss { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.4); }

        .health-card {
            border-radius: 7px;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.03);
            padding: 8px 10px;
            display: flex;
            flex-direction: column;
            gap: 5px;
        }
        .health-card.dup { border-color: rgba(245, 158, 11, 0.55); background: rgba(245, 158, 11, 0.08); }
        .health-card.miss { border-color: rgba(239, 68, 68, 0.42); background: rgba(239, 68, 68, 0.06); }
        .health-card.macro { border-color: rgba(20, 184, 166, 0.45); background: rgba(20, 184, 166, 0.07); }
        .health-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .health-name { font-weight: 700; font-size: 12px; }
        .health-desc { font-size: 11px; opacity: 0.78; }
        .health-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 2px; }

        .sockets-grid {
            display: flex;
            justify-content: space-between;
            gap: 8px;
            min-height: 20px;
        }
        .sock-col {
            display: flex;
            flex-direction: column;
            gap: 3px;
            min-width: 0;
        }
        .sock-col.out { align-items: flex-end; }
        .sock-row {
            position: relative;
            height: 20px;
            display: flex;
            align-items: center;
            gap: 5px;
            font-size: 11px;
            color: rgba(232, 236, 245, 0.88);
            white-space: nowrap;
        }
        .sock-row.in { padding-left: 11px; }
        .sock-row.out { padding-right: 11px; flex-direction: row-reverse; }
        .sock-row.dead { opacity: 0.8; }
        .sock-row.err { color: #fca5a5; }
        .sock-dot {
            position: absolute;
            top: 50%;
            width: 11px;
            height: 11px;
            border-radius: 50%;
            transform: translateY(-50%);
            border: 2px solid #181a1f;
            background: var(--sock-col, #14b8a6);
            cursor: crosshair;
            box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.22);
        }
        .sock-row.in .sock-dot { left: -6px; }
        .sock-row.out .sock-dot { right: -6px; }
        .sock-dot.hollow {
            background: #181a1f;
            border: 2px solid #ef4444;
        }
        .sock-dot:hover { transform: translateY(-50%) scale(1.25); }
        .sock-warn {
            font-size: 9.5px;
            font-weight: 800;
            padding: 0 4px;
            border-radius: 3px;
            background: rgba(239, 68, 68, 0.26);
            color: #fca5a5;
        }

        /* Reroute Dots (Blender Shift+RMB) */
        .reroute-dot {
            position: absolute;
            width: 13px;
            height: 13px;
            margin: -6.5px 0 0 -6.5px;
            border-radius: 50%;
            background: #e2e8f0;
            border: 2.5px solid #181a1f;
            box-shadow: 0 0 0 1.5px rgba(245, 158, 11, 0.8);
            cursor: move;
            pointer-events: auto;
        }
        .reroute-dot:hover { transform: scale(1.22); }

        /* Marquee Box Select */
        .box-sel {
            position: absolute;
            border: 1.5px solid #f59e0b;
            background: rgba(245, 158, 11, 0.14);
            pointer-events: none;
            z-index: 6;
        }

        /* Bottom HUD: Zoom + Shortcuts + Minimap */
        .hud-bl {
            position: absolute;
            left: 12px;
            bottom: 12px;
            max-width: calc(100% - 224px);
            z-index: 5;
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 5px 9px;
            border-radius: 7px;
            background: rgba(24, 26, 32, 0.9);
            border: 1px solid rgba(255, 255, 255, 0.12);
            font-size: 11px;
            color: rgba(226, 232, 240, 0.82);
            pointer-events: auto;
            overflow: hidden;
        }
        .hud-hint { opacity: 0.72; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .minimap {
            position: absolute;
            right: 14px;
            bottom: 14px;
            width: 184px;
            height: 118px;
            z-index: 5;
            border-radius: 8px;
            background: rgba(20, 22, 28, 0.9);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 8px 22px rgba(0, 0, 0, 0.5);
            overflow: hidden;
            cursor: pointer;
            pointer-events: auto;
        }
        .minimap canvas { width: 100%; height: 100%; display: block; }

        /* Quick Add Menu (Shift+A) */
        .add-menu {
            position: fixed;
            min-width: 224px;
            max-height: 360px;
            overflow-y: auto;
            padding: 6px;
            border-radius: 8px;
            background: #232630;
            border: 1px solid rgba(245, 158, 11, 0.55);
            box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
            z-index: 10;
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .add-hdr {
            padding: 3px 8px 5px;
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            opacity: 0.8;
        }
        .add-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 8px;
            border-radius: 5px;
            font-size: 12px;
            text-align: left;
        }
        .add-item:hover { background: rgba(245, 158, 11, 0.2); color: #fff; }
        .add-tag {
            font-size: 10px;
            opacity: 0.8;
            padding: 1px 5px;
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.08);
        }

        /* Right-Hand Node Inspector Drawer (17G.4 — embeds Batch 17F CM6 IDE!) */
        .inspector {
            flex: 0 0 auto;
            width: 450px;
            min-width: 340px;
            max-width: 68vw;
            display: flex;
            flex-direction: column;
            background: #1d2028;
            border-left: 1px solid rgba(255, 255, 255, 0.12);
            position: relative;
            z-index: 4;
        }
        .ins-resizer {
            position: absolute;
            left: -4px;
            top: 0;
            bottom: 0;
            width: 8px;
            cursor: ew-resize;
            z-index: 5;
        }
        .ins-hdr {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            padding: 8px 11px;
            background: #232731;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }
        .ins-title { font-weight: 700; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ins-acts { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
        .ins-meta {
            display: grid;
            grid-template-columns: 1fr 110px;
            gap: 6px 8px;
            padding: 8px 11px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(0, 0, 0, 0.15);
        }
        .ins-field { display: flex; flex-direction: column; gap: 2px; }
        .ins-lbl { font-size: 10.5px; font-weight: 700; opacity: 0.8; text-transform: uppercase; letter-spacing: 0.04em; }
        .ins-inp, .ins-sel {
            height: 26px;
            padding: 0 7px;
            border-radius: 5px;
            border: 1px solid rgba(255, 255, 255, 0.15);
            background: rgba(0, 0, 0, 0.36);
            font-size: 12px;
            outline: none;
        }
        .ins-inp:focus, .ins-sel:focus { border-color: var(--SmartThemeQuoteColor, #e18a24); }
        .ins-depth-row {
            grid-column: 1 / -1;
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .ins-ide-wrap {
            flex: 1 1 auto;
            min-height: 240px;
            padding: 8px;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        .ins-conns {
            flex: 0 0 auto;
            max-height: 120px;
            overflow-y: auto;
            padding: 7px 11px;
            border-top: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(0, 0, 0, 0.2);
            display: flex;
            flex-direction: column;
            gap: 5px;
        }
        .conn-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
        .conn-chip {
            padding: 2px 7px;
            border-radius: 999px;
            font-size: 11px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            background: rgba(255, 255, 255, 0.06);
        }
        .conn-chip:hover { border-color: #f59e0b; color: #fcd34d; }
        .conn-chip.err { border-color: rgba(239, 68, 68, 0.65); color: #fca5a5; }

        /* Dry-Run Stack Preview Drawer */
        .dry-panel {
            position: absolute;
            top: 48px;
            right: 16px;
            bottom: 16px;
            width: min(560px, 86vw);
            z-index: 8;
            display: flex;
            flex-direction: column;
            border-radius: 10px;
            background: #1b1e26;
            border: 1px solid rgba(245, 158, 11, 0.55);
            box-shadow: 0 18px 50px rgba(0, 0, 0, 0.72);
            overflow: hidden;
        }
        .dry-body {
            flex: 1 1 auto;
            overflow-y: auto;
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            user-select: text;
        }
        .dry-vars {
            padding: 7px 9px;
            border-radius: 6px;
            background: rgba(0, 0, 0, 0.28);
            border: 1px solid rgba(255, 255, 255, 0.08);
            font-size: 11.5px;
        }
        .dry-step {
            border-radius: 7px;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.03);
            overflow: hidden;
        }
        .dry-step.muted { opacity: 0.75; }
        .dry-step-hdr {
            padding: 5px 9px;
            background: rgba(255, 255, 255, 0.05);
            display: flex;
            justify-content: space-between;
            gap: 8px;
            font-weight: 700;
            font-size: 11.5px;
        }
        .dry-step-pre {
            margin: 0;
            padding: 7px 9px;
            white-space: pre-wrap;
            word-break: break-word;
            font-family: 'Cascadia Code', Consolas, monospace;
            font-size: 11.5px;
            max-height: 180px;
            overflow-y: auto;
        }

        /* Inline Prompt Dialog (Frame Title) */
        .mini-modal-bg {
            position: fixed;
            left: 0; top: 0; width: 100vw; height: 100dvh;
            background: rgba(0, 0, 0, 0.52);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 12;
        }
        .mini-modal {
            width: min(360px, 90vw);
            padding: 14px;
            border-radius: 10px;
            background: #22252f;
            border: 1px solid rgba(245, 158, 11, 0.55);
            box-shadow: 0 18px 46px rgba(0, 0, 0, 0.65);
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .mini-modal-acts { display: flex; justify-content: flex-end; gap: 6px; }

        .toast {
            position: fixed;
            left: 50vw;
            top: calc(100dvh - 20px);
            transform: translate(-50%, -100%);
            padding: 7px 14px;
            border-radius: 8px;
            background: rgba(20, 22, 28, 0.96);
            border: 1px solid rgba(245, 158, 11, 0.7);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.6);
            font-size: 12px;
            font-weight: 600;
            z-index: 15;
            pointer-events: none;
        }
    `;

    // ---- State ----
    let on = false;
    let readOnly = false;
    let isOpen = false;
    let inside = false; // drawn in the window of the prompt editor
    let pmPromise = null;

    let host = null;
    let root = null;
    let ui = null;

    let activePresetName = '';
    let dirty = false;
    let graph = null;
    let studioState = {
        viewport: { x: 40, y: 40, zoom: 0.9 },
        positions: {},
        collapsed: {},
        frames: [],
        reroutes: [],
        layers: { flow: true, vars: true, context: true },
        hideUnusedSockets: false,
    };

    let selectedIds = new Set();
    let inspectedId = null;
    let inspectorIde = null;
    let inspectorTextTimer = null;
    let searchQuery = '';
    let addMenuPos = { x: 240, y: 120, wx: 200, wy: 120 };
    let spaceHeld = false;
    let saveLayoutTimer = null;
    let toastTimer = null;

    // Undo / Redo stack of { prompts, order, studioState } snapshots
    let undoStack = [];
    let redoStack = [];
    let baselineSnapshot = null;
    const MAX_UNDO = 40;

    // Cached node DOM elements for fast pan/drag wire redraws
    let nodeElMap = new Map();
    let frameElMap = new Map();
    let keyOff = null;
    const isSuggesting = () => !!inspectedId && !!inspectorIde?.root?.querySelector?.('.cm-tooltip-autocomplete');

    const getCtx = () => {
        try { return window.SillyTavern?.getContext?.() || null; } catch { return null; }
    };

    async function getPM() {
        if (window.__stDesktopPM) return window.__stDesktopPM;
        if (!pmPromise) {
            pmPromise = import('/scripts/openai.js').then(m => m?.promptManager || null).catch(() => null);
        }
        return pmPromise;
    }

    function readBody(prompt) {
        if (!prompt) return '';
        if (typeof prompt.content === 'string') {
            if (prompt.content.length > 0) return prompt.content;
            try {
                if (typeof window.NemoColdPrompts?.readBody === 'function') {
                    const v = window.NemoColdPrompts.readBody(prompt);
                    if (typeof v === 'string') return v;
                }
            } catch { /* ignore */ }
            return prompt.content;
        }
        return '';
    }

    async function callStudioStore(op, ...args) {
        try { return await window.__stDesktopPlus?.studio?.(op, ...args); }
        catch { return null; }
    }

    async function callPromptMgrStore(op, ...args) {
        try { return await window.__stDesktopPlus?.promptmgr?.(op, ...args); }
        catch { return null; }
    }

    function showToast(msg) {
        if (!ui?.toast) return;
        ui.toast.textContent = msg;
        ui.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { if (ui?.toast) ui.toast.hidden = true; }, 2600);
    }

    function getActivePresetName(pm) {
        try {
            const sel = document.querySelector('#settings_preset_openai');
            if (sel && sel.selectedOptions?.[0]?.textContent) return sel.selectedOptions[0].textContent.trim();
        } catch { /* ignore */ }
        return String(pm?.serviceSettings?.preset_name || 'Default');
    }

    function getOrderArr(pm) {
        if (!pm) return [];
        try {
            const arr = pm.getPromptOrderForCharacter?.(pm.activeCharacter);
            if (Array.isArray(arr)) return arr;
        } catch { /* ignore */ }
        const list = pm.serviceSettings?.prompt_order;
        if (!Array.isArray(list)) return [];
        const def = list.find(e => Number(e.character_id) === 100001) || list[0];
        return Array.isArray(def?.order) ? def.order : [];
    }

    function getLiveEnvVars() {
        const ctx = getCtx();
        const chatVars = ctx?.chatMetadata?.variables && typeof ctx.chatMetadata.variables === 'object'
            ? ctx.chatMetadata.variables : {};
        const globalVars = ctx?.extensionSettings?.variables?.global && typeof ctx.extensionSettings.variables.global === 'object'
            ? ctx.extensionSettings.variables.global : {};
        return {
            user: ctx?.name1 || 'User',
            char: ctx?.name2 || 'Character',
            persona: document.querySelector('#persona_description')?.value || '',
            localVars: { ...chatVars },
            globalVars: { ...globalVars },
        };
    }

    async function syncToSt(pm, { markDirty = true } = {}) {
        if (!pm) return;
        if (markDirty) dirty = true;
        try { pm.saveServiceSettings?.(); } catch { /* ignore */ }
        try {
            if (typeof window.NemoPromptRendering?.refresh === 'function') window.NemoPromptRendering.refresh();
            else pm.render?.(false);
        } catch { /* ignore */ }
        try { kit.parts.promptmgr?.sync?.(); } catch { /* ignore */ }
        updateToolbarState();
    }

    async function snapshotForUndo() {
        const pm = await getPM();
        if (!pm) return;
        const order = getOrderArr(pm);
        undoStack.push({
            prompts: JSON.parse(JSON.stringify(pm.serviceSettings?.prompts || [])),
            order: JSON.parse(JSON.stringify(order)),
            studioState: JSON.parse(JSON.stringify(studioState)),
        });
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack = [];
        updateToolbarState();
    }

    async function applySnapshot(snap) {
        const pm = await getPM();
        if (!pm || !snap) return;
        if (pm.serviceSettings) pm.serviceSettings.prompts = JSON.parse(JSON.stringify(snap.prompts));
        const order = getOrderArr(pm);
        order.length = 0;
        for (const it of snap.order) order.push({ ...it });
        studioState = JSON.parse(JSON.stringify(snap.studioState));
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        scheduleSaveLayout();
        syncFramesToPromptMgr();
    }

    async function doUndo() {
        if (!undoStack.length) return;
        const pm = await getPM();
        if (!pm) return;
        const cur = {
            prompts: JSON.parse(JSON.stringify(pm.serviceSettings?.prompts || [])),
            order: JSON.parse(JSON.stringify(getOrderArr(pm))),
            studioState: JSON.parse(JSON.stringify(studioState)),
        };
        redoStack.push(cur);
        const prev = undoStack.pop();
        await applySnapshot(prev);
        if (inspectedId) openInspector(inspectedId);
        showToast('Undone');
    }

    async function doRedo() {
        if (!redoStack.length) return;
        const pm = await getPM();
        if (!pm) return;
        const cur = {
            prompts: JSON.parse(JSON.stringify(pm.serviceSettings?.prompts || [])),
            order: JSON.parse(JSON.stringify(getOrderArr(pm))),
            studioState: JSON.parse(JSON.stringify(studioState)),
        };
        undoStack.push(cur);
        const next = redoStack.pop();
        await applySnapshot(next);
        if (inspectedId) openInspector(inspectedId);
        showToast('Redone');
    }

    function scheduleSaveLayout() {
        clearTimeout(saveLayoutTimer);
        saveLayoutTimer = setTimeout(() => {
            if (!activePresetName) return;
            callStudioStore('saveStudio', activePresetName, studioState).catch(() => {});
        }, 280);
    }

    // 1:1 Frame <-> Batch 17E Virtual Collapsible Sections sync
    async function syncFramesToPromptMgr() {
        if (!activePresetName) return;
        const res = await callPromptMgrStore('loadGroups', activePresetName);
        const cur = res?.state || { compact: false, showCheckboxes: false, sections: [] };
        cur.sections = studioState.frames.map(f => ({
            id: f.id,
            name: f.name,
            color: f.color,
            collapsed: !!f.collapsed,
            promptIds: [...f.nodeIds],
        }));
        await callPromptMgrStore('saveGroups', activePresetName, cur);
        try { await (kit.parts.promptmgr?.reloadGroups?.() || kit.parts.promptmgr?.sync?.()); } catch { /* ignore */ }
    }

    // ---- Graph Build & Layout ----
    async function rebuildGraphAndRender({ keepViewport = false, autoArrange = false } = {}) {
        const pm = await getPM();
        if (!pm || !PG) return;
        const rawPrompts = (pm.serviceSettings?.prompts || []).map(p => ({
            ...p,
            content: readBody(p),
        }));
        const order = getOrderArr(pm);
        const env = getLiveEnvVars();
        graph = PG.buildPromptGraph({
            prompts: rawPrompts,
            order,
            chatVars: env.localVars,
            globalVars: env.globalVars,
        });

        const autoPos = PG.computeAutoLayout(graph, studioState.frames);
        if (autoArrange) {
            studioState.positions = { ...autoPos };
        } else {
            for (const n of graph.nodes) {
                if (!studioState.positions[n.id]) studioState.positions[n.id] = autoPos[n.id] || { x: 100, y: 100 };
            }
        }

        renderWorld();
        if (!keepViewport) fitAll();
        else applyViewportTransform();
        updateToolbarState();
    }

    function screenToWorld(clientX, clientY) {
        const rect = ui.canvasWrap.getBoundingClientRect();
        const { x, y, zoom } = studioState.viewport;
        return {
            x: (clientX - rect.left - x) / zoom,
            y: (clientY - rect.top - y) / zoom,
        };
    }

    function applyViewportTransform() {
        if (!ui) return;
        const { x, y, zoom } = studioState.viewport;
        ui.world.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${zoom})`;
        const step = Math.max(10, 24 * zoom);
        ui.canvasWrap.style.backgroundSize = `${step.toFixed(1)}px ${step.toFixed(1)}px`;
        ui.canvasWrap.style.backgroundPosition = `${(x % step).toFixed(1)}px ${(y % step).toFixed(1)}px`;
        ui.zoomLbl.textContent = `${Math.round(zoom * 100)}%`;
        drawMinimap();
    }

    function fitBounds(nodeIds = null) {
        if (!ui || !graph || !graph.nodes.length) return;
        const ids = nodeIds && nodeIds.length ? nodeIds : graph.nodes.map(n => n.id);
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const id of ids) {
            const p = studioState.positions[id];
            if (!p) continue;
            const elNode = nodeElMap.get(id);
            const w = elNode ? elNode.offsetWidth : 248;
            const h = elNode ? elNode.offsetHeight : 140;
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x + w > maxX) maxX = p.x + w;
            if (p.y + h > maxY) maxY = p.y + h;
        }
        if (ids.length === graph.nodes.length) for (const r of lostRects()) { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); }
        if (!Number.isFinite(minX)) return;
        const rect = ui.canvasWrap.getBoundingClientRect();
        const pad = 54;
        const bw = Math.max(200, maxX - minX);
        const bh = Math.max(160, maxY - minY);
        const zoom = Math.max(0.25, Math.min(1.15, Math.min((rect.width - pad * 2) / bw, (rect.height - pad * 2) / bh)));
        studioState.viewport = {
            x: Math.round((rect.width - bw * zoom) / 2 - minX * zoom),
            y: Math.round((rect.height - bh * zoom) / 2 - minY * zoom),
            zoom: Math.round(zoom * 1000) / 1000,
        };
        applyViewportTransform();
        scheduleSaveLayout();
    }

    function fitAll() { fitBounds(null); }

    function panToNode(id) {
        const p = studioState.positions[id];
        if (!p || !ui) return;
        const rect = ui.canvasWrap.getBoundingClientRect();
        const zoom = Math.max(0.65, studioState.viewport.zoom);
        studioState.viewport = {
            x: Math.round(rect.width / 2 - (p.x + 124) * zoom),
            y: Math.round(rect.height / 2 - (p.y + 70) * zoom),
            zoom,
        };
        applyViewportTransform();
        scheduleSaveLayout();
    }

    function updateToolbarState() {
        if (!ui || !graph) return;
        ui.presetName.textContent = activePresetName || 'Preset';
        if (ui.presetIco) {
            const icoUrl = kit.parts.presets?.getIconUrl?.('openai', activePresetName) || '';
            if (icoUrl) {
                if (ui.presetIco.src !== icoUrl) ui.presetIco.src = icoUrl;
                ui.presetIco.hidden = false;
            } else {
                ui.presetIco.hidden = true;
            }
        }
        ui.dirtyDot.hidden = !dirty;
        ui.saveBtn.disabled = readOnly;
        ui.undoBtn.disabled = undoStack.length === 0;
        ui.redoBtn.disabled = redoStack.length === 0;
        ui.frameBtn.disabled = [...selectedIds].filter(id => !id.startsWith('__')).length === 0;
        ui.hideUnusedBtn.classList.toggle('on', !!studioState.hideUnusedSockets);
        ui.layFlowBtn.classList.toggle('on', !!studioState.layers.flow);
        ui.layVarsBtn.classList.toggle('on', !!studioState.layers.vars);
        ui.layCtxBtn.classList.toggle('on', !!studioState.layers.context);

        const s = graph.stats;
        ui.statsEl.textContent = `${s.enabledPrompts}/${s.totalPrompts} prompts · ~${s.totalTokensEst}t`;
        const warns = s.readBeforeWriteCount + s.undefinedVarCount + (s.duplicateContextCount || 0);
        ui.warnEl.hidden = warns === 0;
        if (warns > 0) {
            const parts = [];
            if (s.readBeforeWriteCount) parts.push(`${s.readBeforeWriteCount} read-before-write`);
            if (s.undefinedVarCount) parts.push(`${s.undefinedVarCount} undefined var`);
            if (s.duplicateContextCount) parts.push(`${s.duplicateContextCount} duplicate context`);
            ui.warnEl.textContent = `⚠ ${warns} issue${warns === 1 ? '' : 's'}`;
            ui.warnEl.title = `${parts.join(' · ')} — click to inspect Context & Graph Health`;
        }
    }

    // ---- Render Frames, Nodes, Reroutes & Bezier Wires ----
    function getCollapsedFrameHiddenNodes() {
        const hidden = new Set();
        for (const f of studioState.frames) {
            if (!f.collapsed) continue;
            for (const nid of f.nodeIds) hidden.add(nid);
        }
        return hidden;
    }

    // The prompts of a section that are in the graph now (others were deleted or taken out of the list).
    const membersOf = frame => frame.nodeIds.filter(id => studioState.positions[id] && nodeElMap.has(id));
    // Such a section has a place of its own: above the graph until it is moved.
    const LOST = { w: 280, h: 120 };
    function lostRect(frame) {
        const at = studioState.frames.filter(f => f.nodeIds.length && !membersOf(f).length).indexOf(frame);
        return { x: frame.x ?? 40 + at * (LOST.w + 24), y: frame.y ?? -110, ...LOST };
    }
    const lostRects = () => studioState.frames.filter(f => f.nodeIds.length && !membersOf(f).length).map(lostRect);
    // The prompt list says what a section is, the graph's own file where it is.
    const framesFrom = (sections, kept) => sections.map(s => {
        const own = (kept || []).find(f => f.id === s.id);
        return {
            id: s.id, name: s.name, color: s.color || '#2a84c2',
            collapsed: !!s.collapsed, nodeIds: [...(s.promptIds || [])],
            ...(Number.isFinite(own?.x) && Number.isFinite(own?.y) ? { x: own.x, y: own.y } : {}),
        };
    });

    function computeFrameRect(frame) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const nid of membersOf(frame)) {
            const p = studioState.positions[nid];
            const nEl = nodeElMap.get(nid);
            const w = nEl ? nEl.offsetWidth : 248;
            const h = nEl ? nEl.offsetHeight : 140;
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x + w > maxX) maxX = p.x + w;
            if (p.y + h > maxY) maxY = p.y + h;
        }
        if (!Number.isFinite(minX)) return lostRect(frame);
        return {
            x: minX - 24,
            y: minY - 46,
            w: Math.max(260, (maxX - minX) + 48),
            h: Math.max(120, (maxY - minY) + 70),
        };
    }

    function renderWorld() {
        if (!ui || !graph) return;
        const hiddenByFrame = getCollapsedFrameHiddenNodes();
        const q = searchQuery.trim().toLowerCase();

        // 1. Render Nodes
        nodeElMap.clear();
        const nodeFrag = document.createDocumentFragment();
        for (const node of graph.nodes) {
            const card = el('div', `node kind-${node.nodeKind}`);
            card.dataset.nodeId = node.id;
            if (!node.enabled) card.classList.add('muted');
            if (selectedIds.has(node.id)) card.classList.add('selected');
            if (studioState.collapsed[node.id]) card.classList.add('collapsed');
            if (hiddenByFrame.has(node.id)) card.hidden = true;
            if (q && (node.name.toLowerCase().includes(q) || (node.rawContent || '').toLowerCase().includes(q))) {
                card.classList.add('search-hit');
            }
            const pos = studioState.positions[node.id] || { x: 100, y: 100 };
            card.style.left = `${pos.x}px`;
            card.style.top = `${pos.y}px`;

            // Header
            const hdr = el('div', 'node-hdr');
            const chev = el('button', 'node-chev', studioState.collapsed[node.id] ? '▸' : '▾');
            chev.type = 'button';
            chev.title = 'Collapse / expand node';
            chev.setAttribute('data-guide', 'ui-plus-studio-node');
            chev.addEventListener('pointerdown', e => e.stopPropagation());
            chev.addEventListener('click', e => {
                e.stopPropagation();
                studioState.collapsed[node.id] = !studioState.collapsed[node.id];
                card.classList.toggle('collapsed', !!studioState.collapsed[node.id]);
                chev.textContent = studioState.collapsed[node.id] ? '▸' : '▾';
                redrawWiresAndFrames();
                scheduleSaveLayout();
            });

            const title = el('span', 'node-title', node.name);
            title.title = node.name;
            hdr.append(chev, title);

            if (node.kind === 'prompt') {
                const ordBadge = el('span', 'node-order', String(node.orderNum ?? (node.orderIndex + 1)));
                ordBadge.title = `Prompt order #${node.orderNum ?? (node.orderIndex + 1)} from top${node.enabled ? '' : ' (Muted — skipped)'}`;
                hdr.append(ordBadge);
                if (node.depth !== null) {
                    hdr.append(el('span', 'node-pill', `@${node.depth}/${node.injectionOrder ?? 100}`));
                }
                if (node.tokensEst > 0) {
                    hdr.append(el('span', 'node-pill', `${node.tokensEst}t`));
                }
                const muteBtn = el('button', 'node-mute' + (node.enabled ? '' : ' off'), node.enabled ? 'ON' : 'M');
                muteBtn.type = 'button';
                muteBtn.title = node.enabled ? 'Mute prompt (M)' : 'Unmute prompt (M)';
                muteBtn.setAttribute('data-guide', 'ui-plus-studio-node');
                muteBtn.addEventListener('pointerdown', e => e.stopPropagation());
                muteBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    toggleMuteNodes([node.id]);
                });
                hdr.append(muteBtn);
            } else if (node.kind === 'sink') {
                hdr.append(el('span', 'node-pill', `~${node.tokensEst}t`));
            }

            // Node drag & select
            hdr.addEventListener('pointerdown', e => startNodeDrag(e, node));
            card.addEventListener('click', e => {
                e.stopPropagation();
                if (performance.now() < suppressNodeClickUntil) return;
                if (e.ctrlKey && e.shiftKey) {
                    openDryRunPreview(node.kind === 'prompt' ? node.id : null);
                    return;
                }
                if (e.shiftKey) {
                    if (selectedIds.has(node.id)) selectedIds.delete(node.id);
                    else selectedIds.add(node.id);
                    syncSelectionClasses();
                    updateToolbarState();
                    return;
                }
                selectedIds = new Set([node.id]);
                syncSelectionClasses();
                updateToolbarState();
                if (node.kind === 'prompt') openInspector(node.id);
                else if (node.kind === 'source') openContextHealth(node.id);
                else if (node.kind === 'sink') openDryRunPreview(null);
            });
            card.addEventListener('dblclick', e => {
                e.stopPropagation();
                if (node.kind === 'prompt') openInspector(node.id);
                else if (node.kind === 'source') openContextHealth(node.id);
                else if (node.kind === 'sink') openDryRunPreview(null);
            });

            // Body: meta + smart context replacement note + snippet + sockets
            const body = el('div', 'node-body');
            if (node.kind === 'prompt') {
                const meta = el('div', 'node-meta');
                meta.append(el('span', '', `Order #${node.orderNum ?? (node.orderIndex + 1)} · ${node.role}`));
                if (node.triggers?.length) meta.append(el('span', '', `· ${node.triggers.join(',')}`));
                body.append(meta);

                if (node.replacedBy?.length) {
                    const first = node.replacedBy[0];
                    const note = el('button', 'node-ctx-note', `Via macro → #${first.orderNum} ${first.name}`);
                    note.type = 'button';
                    note.title = 'Default marker is off and cleanly replaced by macro — click to jump to replacement prompt';
                    note.setAttribute('data-guide', 'ui-plus-studio-node');
                    note.addEventListener('click', e => {
                        e.stopPropagation();
                        selectedIds = new Set([first.id]);
                        syncSelectionClasses();
                        panToNode(first.id);
                        openInspector(first.id);
                    });
                    body.append(note);
                } else if (node.duplicateContext?.length) {
                    const first = node.duplicateContext[0];
                    const note = el('button', 'node-ctx-note dup', `⚠ 2× with #${first.orderNum} ${first.name}`);
                    note.type = 'button';
                    note.title = 'Both this default marker AND a custom macro prompt are active — click to inspect & fix';
                    note.setAttribute('data-guide', 'ui-plus-studio-node');
                    note.addEventListener('click', e => {
                        e.stopPropagation();
                        openContextHealth();
                    });
                    body.append(note);
                }
            }
            if (node.snippet) {
                body.append(el('div', 'node-snippet', node.snippet));
            }

            const socks = el('div', 'sockets-grid');
            const inCol = el('div', 'sock-col in');
            const outCol = el('div', 'sock-col out');

            const hideUnused = !!studioState.hideUnusedSockets;
            for (const s of node.inputs) {
                if (hideUnused && !s.used && s.type !== 'flow') continue;
                const r = el('div', 'sock-row in');
                if (s.readBeforeWrite || s.undefinedVar) r.classList.add('err');
                const dot = el('span', 'sock-dot' + (s.undefinedVar ? ' hollow' : ''));
                dot.style.setProperty('--sock-col', (s.readBeforeWrite || s.undefinedVar) ? SOCKET_COLORS.error : (SOCKET_COLORS[s.type] || '#14b8a6'));
                dot.dataset.nodeId = node.id;
                dot.dataset.socketId = s.id;
                dot.dataset.dir = 'in';
                if (s.diag) r.title = s.diag;
                r.append(dot, el('span', '', s.label));
                if (s.readBeforeWrite) r.append(el('span', 'sock-warn', '!'));
                inCol.append(r);
            }

            for (const s of node.outputs) {
                if (hideUnused && !s.used && s.type !== 'flow') continue;
                const r = el('div', 'sock-row out');
                if (s.deadWrite) r.classList.add('dead');
                const dot = el('span', 'sock-dot' + (s.coverageStatus === 'missing' ? ' hollow' : ''));
                const dotCol = s.coverageStatus === 'duplicate' ? '#f59e0b'
                    : (s.coverageStatus === 'missing' ? SOCKET_COLORS.error : (SOCKET_COLORS[s.type] || '#14b8a6'));
                dot.style.setProperty('--sock-col', dotCol);
                dot.dataset.nodeId = node.id;
                dot.dataset.socketId = s.id;
                dot.dataset.dir = 'out';
                dot.title = s.diag || (s.type === 'flow' ? 'Drag to another prompt to reorder'
                    : (s.type === 'context' ? `Drag onto any prompt to insert ${s.macro || `{{${s.name}}}`}`
                        : `Drag to another prompt to insert {{${s.type === 'global' ? 'getglobalvar' : 'getvar'}::${s.name}}}`));
                dot.addEventListener('pointerdown', e => startWireDrag(e, node, s));
                if (s.diag) r.title = s.diag;
                r.append(dot, el('span', '', s.label));
                if (s.coverageStatus === 'macro') r.append(el('span', 'sock-badge macro', 'Macro'));
                else if (s.coverageStatus === 'duplicate') r.append(el('span', 'sock-badge dup', '2×'));
                else if (s.coverageStatus === 'missing') r.append(el('span', 'sock-badge miss', 'Off'));
                outCol.append(r);
            }

            socks.append(inCol, outCol);
            body.append(socks);
            card.append(hdr, body);
            nodeFrag.append(card);
            nodeElMap.set(node.id, card);
        }
        ui.nodesLayer.replaceChildren(nodeFrag);

        // 2. Render Frames & Reroutes & Wires after DOM mounts so offsetHeight is exact
        renderFrames();
        renderReroutes();
        redrawWires();
        drawMinimap();
    }

    function renderFrames() {
        frameElMap.clear();
        const frag = document.createDocumentFragment();
        for (const f of studioState.frames) {
            if (!f.nodeIds.length) continue;
            const box = el('div', 'frame-box' + (f.collapsed ? ' collapsed' : ''));
            box.style.setProperty('--frm-col', f.color || '#2a84c2');
            const rect = computeFrameRect(f);
            box.style.left = `${rect.x}px`;
            box.style.top = `${rect.y}px`;
            box.style.width = `${rect.w}px`;
            box.style.height = `${rect.h}px`;

            const hdr = el('div', 'frame-hdr');
            const colBtn = el('button', 'frame-btn', f.collapsed ? '▸' : '▾');
            colBtn.type = 'button';
            colBtn.title = 'Collapse / expand frame';
            colBtn.setAttribute('data-guide', 'ui-plus-studio-frame');
            colBtn.addEventListener('pointerdown', e => e.stopPropagation());
            colBtn.addEventListener('click', () => {
                f.collapsed = !f.collapsed;
                renderWorld();
                scheduleSaveLayout();
                syncFramesToPromptMgr();
            });

            const swBtn = el('button', 'frame-btn');
            swBtn.type = 'button';
            swBtn.title = 'Cycle frame color';
            swBtn.setAttribute('data-guide', 'ui-plus-studio-frame');
            swBtn.append(el('span', 'frame-swatch'));
            swBtn.addEventListener('pointerdown', e => e.stopPropagation());
            swBtn.addEventListener('click', () => {
                const idx = FRAME_COLORS.indexOf(f.color);
                f.color = FRAME_COLORS[(idx + 1) % FRAME_COLORS.length];
                box.style.setProperty('--frm-col', f.color);
                scheduleSaveLayout();
                syncFramesToPromptMgr();
            });

            const title = el('span', 'frame-title', f.name);
            title.title = 'Double-click to rename frame';
            title.addEventListener('dblclick', e => {
                e.stopPropagation();
                openFrameNameModal('Rename Frame', f.name, nextName => {
                    f.name = nextName;
                    title.textContent = nextName;
                    scheduleSaveLayout();
                    syncFramesToPromptMgr();
                });
            });

            const cnt = el('span', 'frame-cnt', `${f.nodeIds.length}`);
            const rmBtn = el('button', 'frame-btn', '×');
            rmBtn.type = 'button';
            rmBtn.title = 'Ungroup frame (keeps prompts)';
            rmBtn.setAttribute('data-guide', 'ui-plus-studio-frame');
            rmBtn.addEventListener('pointerdown', e => e.stopPropagation());
            rmBtn.addEventListener('click', () => {
                studioState.frames = studioState.frames.filter(x => x.id !== f.id);
                renderWorld();
                scheduleSaveLayout();
                syncFramesToPromptMgr();
                showToast(`Ungrouped "${f.name}"`);
            });

            hdr.append(colBtn, swBtn, title, cnt, rmBtn);
            hdr.addEventListener('pointerdown', e => startFrameDrag(e, f));
            box.append(hdr);
            if (!membersOf(f).length) {
                colBtn.hidden = true;
                box.classList.remove('collapsed'); // (nothing to fold: it says why)
                box.classList.add('lost');
                const tidy = el('button', 'frame-tidy', 'Remove this section');
                tidy.type = 'button';
                tidy.setAttribute('data-guide', 'ui-plus-studio-frame');
                tidy.addEventListener('pointerdown', e => e.stopPropagation());
                tidy.addEventListener('click', () => rmBtn.click());
                const say = el('div', 'frame-lost', f.nodeIds.length === 1 ? 'Its prompt isn\'t in this preset\'s list any more.' : 'Its prompts aren\'t in this preset\'s list any more.');
                say.append(tidy);
                box.append(say);
            }
            frag.append(box);
            frameElMap.set(f.id, box);
        }
        ui.framesLayer.replaceChildren(frag);
    }

    function renderReroutes() {
        const frag = document.createDocumentFragment();
        for (const rr of studioState.reroutes) {
            const dot = el('div', 'reroute-dot');
            dot.style.left = `${rr.x}px`;
            dot.style.top = `${rr.y}px`;
            dot.title = 'Reroute dot (drag to move, double-click to remove)';
            dot.addEventListener('pointerdown', e => {
                e.stopPropagation();
                const startX = e.clientX, startY = e.clientY;
                const origX = rr.x, origY = rr.y;
                const onMove = mv => {
                    rr.x = Math.round(origX + (mv.clientX - startX) / studioState.viewport.zoom);
                    rr.y = Math.round(origY + (mv.clientY - startY) / studioState.viewport.zoom);
                    dot.style.left = `${rr.x}px`;
                    dot.style.top = `${rr.y}px`;
                    redrawWires();
                };
                const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    scheduleSaveLayout();
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
            });
            dot.addEventListener('dblclick', e => {
                e.stopPropagation();
                studioState.reroutes = studioState.reroutes.filter(x => x.id !== rr.id);
                renderReroutes();
                redrawWires();
                scheduleSaveLayout();
            });
            frag.append(dot);
        }
        ui.reroutesLayer.replaceChildren(frag);
    }

    function getSocketWorldPos(nodeId, socketId, dir) {
        const pos = studioState.positions[nodeId];
        if (!pos) return null;
        const card = nodeElMap.get(nodeId);
        if (!card || card.hidden) return null;
        const dot = card.querySelector(`.sock-dot[data-socket-id="${CSS.escape(socketId)}"][data-dir="${dir}"]`);
        if (dot) {
            const cRect = card.getBoundingClientRect();
            const dRect = dot.getBoundingClientRect();
            const z = studioState.viewport.zoom || 1;
            return {
                x: pos.x + (dRect.left + dRect.width / 2 - cRect.left) / z,
                y: pos.y + (dRect.top + dRect.height / 2 - cRect.top) / z,
            };
        }
        return { x: pos.x + (dir === 'out' ? 248 : 0), y: pos.y + 42 };
    }

    function getVisibleEdges() {
        if (!graph) return [];
        const lay = studioState.layers;
        return graph.edges.filter(e => {
            if (e.type === 'flow' && !lay.flow) return false;
            if (e.type === 'context' && !lay.context) return false;
            if ((e.type === 'local' || e.type === 'global' || e.type === 'outlet') && !lay.vars) return false;
            return true;
        });
    }

    function redrawWires(tempWire = null, cutLine = null) {
        if (!ui || !graph) return;
        const NS = 'http://www.w3.org/2000/svg';
        const frag = document.createDocumentFragment();
        const bubFrag = document.createDocumentFragment();
        const edges = getVisibleEdges();

        for (const e of edges) {
            const p1 = getSocketWorldPos(e.fromNode, e.fromSocket, 'out');
            const p2 = getSocketWorldPos(e.toNode, e.toSocket, 'in');
            if (!p1 || !p2) continue;

            const rrs = studioState.reroutes.filter(r => r.edgeId === e.id).map(r => ({ x: r.x, y: r.y }));
            const d = PG.computeBezierPath(p1.x, p1.y, p2.x, p2.y, rrs);

            const path = document.createElementNS(NS, 'path');
            path.setAttribute('d', d);
            path.setAttribute('fill', 'none');
            const isSel = selectedIds.has(e.fromNode) || selectedIds.has(e.toNode);
            const col = e.readBeforeWrite ? SOCKET_COLORS.error
                : (e.duplicate ? '#f59e0b' : (SOCKET_COLORS[e.type] || '#14b8a6'));
            path.setAttribute('stroke', col);
            path.setAttribute('stroke-width', isSel ? '2.8' : (e.type === 'flow' ? '2.2' : '1.9'));
            path.setAttribute('stroke-linecap', 'round');
            if (e.readBeforeWrite) {
                path.setAttribute('stroke-dasharray', '7 5');
                path.setAttribute('opacity', '0.95');
            } else if (e.muted) {
                path.setAttribute('stroke-dasharray', '4 4');
                path.setAttribute('opacity', '0.35');
            } else {
                path.setAttribute('opacity', isSel ? '0.96' : (e.type === 'context' ? '0.48' : '0.78'));
            }
            frag.append(path);

            // Numbered midpoint bubble --(1)-- on every Order Flow wire!
            if (e.type === 'flow' && typeof e.stepNumber === 'number' && typeof PG.evalBezierMidpoint === 'function') {
                const mid = PG.evalBezierMidpoint(p1.x, p1.y, p2.x, p2.y, rrs);
                const lbl = String(e.stepNumber);
                const bw = lbl.length >= 3 ? 28 : (lbl.length === 2 ? 23 : 20);
                const bh = 18;
                const g = document.createElementNS(NS, 'g');
                g.setAttribute('class', 'flow-bubble');
                g.setAttribute('data-step', lbl);
                g.setAttribute('transform', `translate(${mid.x.toFixed(1)}, ${mid.y.toFixed(1)})`);
                const tip = document.createElementNS(NS, 'title');
                tip.textContent = `Order #${e.stepNumber}: ${e.fromName || e.fromNode} → ${e.toName || e.toNode}${e.muted ? ' (muted)' : ''}`;
                const pill = document.createElementNS(NS, 'rect');
                pill.setAttribute('x', String(-bw / 2));
                pill.setAttribute('y', String(-bh / 2));
                pill.setAttribute('width', String(bw));
                pill.setAttribute('height', String(bh));
                pill.setAttribute('rx', '9');
                pill.setAttribute('fill', e.muted ? '#1e2128' : '#13161c');
                pill.setAttribute('stroke', isSel ? '#f59e0b' : (e.muted ? '#4b5563' : '#14b8a6'));
                pill.setAttribute('stroke-width', isSel ? '2' : '1.5');
                if (e.muted) pill.setAttribute('stroke-dasharray', '3 2');
                const txt = document.createElementNS(NS, 'text');
                txt.setAttribute('x', '0');
                txt.setAttribute('y', '0.5');
                txt.setAttribute('text-anchor', 'middle');
                txt.setAttribute('dominant-baseline', 'central');
                txt.setAttribute('fill', e.muted ? '#94a3b8' : '#f8fafc');
                txt.setAttribute('font-size', '10.5');
                txt.setAttribute('font-weight', '800');
                txt.setAttribute('font-family', 'system-ui, -apple-system, sans-serif');
                txt.textContent = lbl;
                g.append(tip, pill, txt);
                g.addEventListener('click', ev => {
                    ev.stopPropagation();
                    selectedIds = new Set([e.fromNode]);
                    syncSelectionClasses();
                    updateToolbarState();
                    if (!e.fromNode.startsWith('__')) openInspector(e.fromNode);
                });
                bubFrag.append(g);
            }
        }

        if (tempWire) {
            const p = document.createElementNS(NS, 'path');
            p.setAttribute('d', PG.computeBezierPath(tempWire.x1, tempWire.y1, tempWire.x2, tempWire.y2));
            p.setAttribute('fill', 'none');
            p.setAttribute('stroke', tempWire.color || '#f59e0b');
            p.setAttribute('stroke-width', '2.8');
            p.setAttribute('stroke-dasharray', '6 4');
            frag.append(p);
        }

        if (cutLine) {
            const l = document.createElementNS(NS, 'line');
            l.setAttribute('x1', cutLine.x1);
            l.setAttribute('y1', cutLine.y1);
            l.setAttribute('x2', cutLine.x2);
            l.setAttribute('y2', cutLine.y2);
            l.setAttribute('stroke', cutLine.color || '#ef4444');
            l.setAttribute('stroke-width', '2.5');
            l.setAttribute('stroke-dasharray', '5 4');
            frag.append(l);
        }

        ui.wiresSvg.replaceChildren(frag);
        ui.bubblesSvg.replaceChildren(bubFrag);
    }

    function redrawWiresAndFrames() {
        for (const f of studioState.frames) {
            const box = frameElMap.get(f.id);
            if (!box) continue;
            const r = computeFrameRect(f);
            box.style.left = `${r.x}px`;
            box.style.top = `${r.y}px`;
            box.style.width = `${r.w}px`;
            box.style.height = `${r.h}px`;
        }
        redrawWires();
        drawMinimap();
    }

    function syncSelectionClasses() {
        for (const [id, card] of nodeElMap.entries()) {
            card.classList.toggle('selected', selectedIds.has(id));
        }
        redrawWires();
    }

    // ---- Minimap ----
    function drawMinimap() {
        if (!ui?.miniCanvas || !graph) return;
        const cvs = ui.miniCanvas;
        const w = cvs.width, h = cvs.height;
        const ctx = cvs.getContext('2d');
        ctx.clearRect(0, 0, w, h);

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const n of graph.nodes) {
            const p = studioState.positions[n.id];
            if (!p) continue;
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x + 248 > maxX) maxX = p.x + 248;
            if (p.y + 140 > maxY) maxY = p.y + 140;
        }
        for (const r of lostRects()) {
            minX = Math.min(minX, r.x); minY = Math.min(minY, r.y);
            maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h);
        }
        if (!Number.isFinite(minX)) return;
        minX -= 80; minY -= 80; maxX += 80; maxY += 80;
        const scale = Math.min(w / Math.max(1, maxX - minX), h / Math.max(1, maxY - minY));
        const ox = (w - (maxX - minX) * scale) / 2 - minX * scale;
        const oy = (h - (maxY - minY) * scale) / 2 - minY * scale;

        // Frames
        for (const f of studioState.frames) {
            if (!f.nodeIds.length) continue;
            const r = computeFrameRect(f);
            ctx.fillStyle = 'rgba(42, 132, 194, 0.22)';
            ctx.fillRect(r.x * scale + ox, r.y * scale + oy, r.w * scale, r.h * scale);
        }
        // Nodes
        for (const n of graph.nodes) {
            const p = studioState.positions[n.id];
            if (!p) continue;
            ctx.fillStyle = selectedIds.has(n.id) ? '#f59e0b'
                : (n.kind === 'source' ? '#22d3ee' : n.kind === 'sink' ? '#14b8a6' : (!n.enabled ? '#4b5563' : '#94a3b8'));
            ctx.fillRect(p.x * scale + ox, p.y * scale + oy, Math.max(4, 248 * scale), Math.max(3, 100 * scale));
        }
        // Viewport rect
        const cRect = ui.canvasWrap.getBoundingClientRect();
        const { x, y, zoom } = studioState.viewport;
        const vx = (-x / zoom) * scale + ox;
        const vy = (-y / zoom) * scale + oy;
        const vw = (cRect.width / zoom) * scale;
        const vh = (cRect.height / zoom) * scale;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(vx, vy, vw, vh);
        ui.miniMeta = { scale, ox, oy };
    }

    // ---- Pointer Interactions (Node Drag, Frame Drag, Wire Drag, Canvas Pan, Box Select, Cut/Reroute) ----
    let suppressNodeClickUntil = 0;
    function startNodeDrag(e, node) {
        if (e.button !== 0 || spaceHeld) return;
        e.stopPropagation();
        if (!selectedIds.has(node.id)) {
            if (!e.shiftKey) selectedIds = new Set([node.id]);
            else selectedIds.add(node.id);
            syncSelectionClasses();
            updateToolbarState();
        }
        const dragIds = [...selectedIds];
        const orig = new Map(dragIds.map(id => [id, { ...(studioState.positions[id] || { x: 0, y: 0 }) }]));
        const startX = e.clientX, startY = e.clientY;
        let moved = false;

        const onMove = mv => {
            const dx = (mv.clientX - startX) / studioState.viewport.zoom;
            const dy = (mv.clientY - startY) / studioState.viewport.zoom;
            if (!moved && Math.hypot(dx, dy) < 3) return;
            moved = true;
            for (const id of dragIds) {
                const base = orig.get(id);
                const nx = Math.round(base.x + dx);
                const ny = Math.round(base.y + dy);
                studioState.positions[id] = { x: nx, y: ny };
                const card = nodeElMap.get(id);
                if (card) { card.style.left = `${nx}px`; card.style.top = `${ny}px`; }
            }
            redrawWiresAndFrames();
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
            if (moved) {
                suppressNodeClickUntil = performance.now() + 260;
                scheduleSaveLayout();
            }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
    }

    function startFrameDrag(e, frame) {
        if (e.button !== 0 || spaceHeld) return;
        e.stopPropagation();
        const ids = membersOf(frame);
        const place = ids.length ? null : lostRect(frame);
        const orig = new Map(ids.map(id => [id, { ...studioState.positions[id] }]));
        const startX = e.clientX, startY = e.clientY;
        let moved = false;

        const onMove = mv => {
            const dx = (mv.clientX - startX) / studioState.viewport.zoom;
            const dy = (mv.clientY - startY) / studioState.viewport.zoom;
            if (!moved && Math.hypot(dx, dy) < 3) return;
            moved = true;
            if (place) { frame.x = Math.round(place.x + dx); frame.y = Math.round(place.y + dy); }
            for (const id of ids) {
                const base = orig.get(id);
                const nx = Math.round(base.x + dx);
                const ny = Math.round(base.y + dy);
                studioState.positions[id] = { x: nx, y: ny };
                const card = nodeElMap.get(id);
                if (card) { card.style.left = `${nx}px`; card.style.top = `${ny}px`; }
            }
            redrawWiresAndFrames();
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (moved) scheduleSaveLayout();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }

    function startWireDrag(e, fromNode, fromSocket) {
        if (e.button !== 0 || readOnly) return;
        e.stopPropagation();
        const startPos = getSocketWorldPos(fromNode.id, fromSocket.id, 'out');
        if (!startPos) return;
        const col = SOCKET_COLORS[fromSocket.type] || '#f59e0b';
        let hoveredNodeId = null;

        const findTargetNode = (clientX, clientY) => {
            const pt = screenToWorld(clientX, clientY);
            for (const n of graph.promptNodes) {
                if (n.id === fromNode.id) continue;
                const p = studioState.positions[n.id];
                const card = nodeElMap.get(n.id);
                if (!p || !card || card.hidden) continue;
                if (pt.x >= p.x && pt.x <= p.x + card.offsetWidth && pt.y >= p.y && pt.y <= p.y + card.offsetHeight) {
                    return n.id;
                }
            }
            return null;
        };

        const onMove = mv => {
            const pt = screenToWorld(mv.clientX, mv.clientY);
            const hit = findTargetNode(mv.clientX, mv.clientY);
            if (hit !== hoveredNodeId) {
                if (hoveredNodeId) nodeElMap.get(hoveredNodeId)?.classList.remove('drop-target');
                hoveredNodeId = hit;
                if (hoveredNodeId) nodeElMap.get(hoveredNodeId)?.classList.add('drop-target');
            }
            redrawWires({ x1: startPos.x, y1: startPos.y, x2: pt.x, y2: pt.y, color: col });
        };

        const onUp = async () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (hoveredNodeId) nodeElMap.get(hoveredNodeId)?.classList.remove('drop-target');
            redrawWires();
            if (!hoveredNodeId) return;

            if (fromSocket.type === 'flow' && fromNode.kind === 'prompt') {
                await reorderPromptAfter(fromNode.id, hoveredNodeId);
            } else if (fromSocket.type === 'local' || fromSocket.type === 'global') {
                await insertVarReference(hoveredNodeId, fromSocket.type, fromSocket.name);
            } else if (fromSocket.type === 'context') {
                const macroTxt = fromSocket.macro || `{{${fromSocket.name}}}`;
                await appendMacroToPrompt(hoveredNodeId, macroTxt);
            }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }

    async function appendMacroToPrompt(targetId, macroStr) {
        const pm = await getPM();
        const p = pm?.serviceSettings?.prompts?.find(x => x.identifier === targetId);
        if (!p) return;
        await snapshotForUndo();
        const cur = readBody(p);
        p.content = cur ? `${cur}\n${macroStr}` : macroStr;
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        if (inspectedId === targetId && inspectorIde) inspectorIde.setValue(p.content);
        showToast(`Connected ${macroStr} → "${p.name || targetId}"`);
    }

    async function insertVarReference(targetId, varType, varName) {
        const macro = varType === 'global' ? `{{getglobalvar::${varName}}}` : `{{getvar::${varName}}}`;
        await appendMacroToPrompt(targetId, macro);
    }

    async function reorderPromptAfter(sourceId, targetId) {
        const pm = await getPM();
        if (!pm) return;
        const order = getOrderArr(pm);
        const sIdx = order.findIndex(o => o.identifier === sourceId);
        const tIdx = order.findIndex(o => o.identifier === targetId);
        if (sIdx < 0 || tIdx < 0 || sIdx === tIdx) return;
        await snapshotForUndo();
        const [moved] = order.splice(tIdx, 1);
        const newSIdx = order.findIndex(o => o.identifier === sourceId);
        order.splice(newSIdx + 1, 0, moved);
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        showToast('Updated prompt order');
    }

    async function nudgePromptOrder(nodeId, delta) {
        if (readOnly || !nodeId || nodeId.startsWith('__')) return false;
        const pm = await getPM();
        if (!pm) return false;
        const order = getOrderArr(pm);
        const idx = order.findIndex(o => o.identifier === nodeId);
        if (idx < 0) return false;
        const nextIdx = Math.max(0, Math.min(order.length - 1, idx + delta));
        if (nextIdx === idx) return false;
        await snapshotForUndo();
        const [item] = order.splice(idx, 1);
        order.splice(nextIdx, 0, item);
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        if (inspectedId === nodeId) {
            const gNode = graph?.promptNodes?.find(x => x.id === nodeId);
            if (gNode && ui?.insTitle) ui.insTitle.textContent = `#${gNode.orderNum} · ${gNode.name}`;
        }
        showToast(`Moved to order #${nextIdx + 1}`);
        return true;
    }

    async function setMarkerEnabled(markerId, enabled) {
        if (readOnly || !markerId) return false;
        const pm = await getPM();
        if (!pm) return false;
        const order = getOrderArr(pm);
        let entry = order.find(o => o.identifier === markerId);
        await snapshotForUndo();
        if (entry) {
            entry.enabled = !!enabled;
        } else if (enabled && pm.serviceSettings?.prompts?.some(p => p.identifier === markerId)) {
            order.push({ identifier: markerId, enabled: true });
        } else {
            return false;
        }
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        showToast(enabled ? `Enabled default "${markerId}" marker` : `Muted default "${markerId}" marker`);
        return true;
    }

    async function sliceWiresAlong(ax, ay, bx, by) {
        const edges = getVisibleEdges();
        const hitVars = [];
        for (const e of edges) {
            if (e.type !== 'local' && e.type !== 'global') continue;
            const p1 = getSocketWorldPos(e.fromNode, e.fromSocket, 'out');
            const p2 = getSocketWorldPos(e.toNode, e.toSocket, 'in');
            if (!p1 || !p2) continue;
            const hit = PG.segmentHitsBezier(ax, ay, bx, by, p1.x, p1.y, p2.x, p2.y);
            if (hit.hit) hitVars.push(e);
        }
        if (!hitVars.length) return;
        const pm = await getPM();
        if (!pm) return;
        await snapshotForUndo();
        let removed = 0;
        for (const e of hitVars) {
            const p = pm.serviceSettings?.prompts?.find(x => x.identifier === e.toNode);
            if (!p) continue;
            const esc = e.varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const re = e.type === 'global'
                ? new RegExp(`\\{\\{\\s*(?:(?:getglobalvar|hasglobalvar|getglobalvarkey)::${esc}|\\$${esc})\\s*\\}\\}`, 'gi')
                : new RegExp(`\\{\\{\\s*(?:(?:getvar|hasvar|getvarkey)::${esc}|\\.${esc})\\s*\\}\\}`, 'gi');
            const before = readBody(p);
            const after = before.replace(re, '').replace(/\n{3,}/g, '\n\n').trimEnd();
            if (after !== before) {
                p.content = after;
                removed++;
            }
        }
        if (removed) {
            await syncToSt(pm);
            await rebuildGraphAndRender({ keepViewport: true });
            if (inspectedId) openInspector(inspectedId);
            showToast(`Sliced ${removed} variable reference${removed === 1 ? '' : 's'}`);
        }
    }

    function insertRerouteAlong(ax, ay, bx, by) {
        const edges = getVisibleEdges();
        for (const e of edges) {
            const p1 = getSocketWorldPos(e.fromNode, e.fromSocket, 'out');
            const p2 = getSocketWorldPos(e.toNode, e.toSocket, 'in');
            if (!p1 || !p2) continue;
            const hit = PG.segmentHitsBezier(ax, ay, bx, by, p1.x, p1.y, p2.x, p2.y);
            if (hit.hit) {
                studioState.reroutes.push({
                    id: `rr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                    edgeId: e.id,
                    x: Math.round(hit.x),
                    y: Math.round(hit.y),
                });
                renderReroutes();
                redrawWires();
                scheduleSaveLayout();
                showToast('Inserted Reroute dot');
                return true;
            }
        }
        return false;
    }

    // ---- Prompt Mutations (Mute, Add, Duplicate, Dissolve, Frame, Save Preset) ----
    async function toggleMuteNodes(ids) {
        if (readOnly || !ids.length) return;
        const pm = await getPM();
        if (!pm) return;
        const order = getOrderArr(pm);
        const targets = order.filter(o => ids.includes(o.identifier));
        if (!targets.length) return;
        await snapshotForUndo();
        const anyOn = targets.some(o => o.enabled !== false);
        for (const o of targets) o.enabled = !anyOn;
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        if (inspectedId && ids.includes(inspectedId)) openInspector(inspectedId);
        showToast(anyOn ? `Muted ${targets.length} node${targets.length === 1 ? '' : 's'}` : `Unmuted ${targets.length} node${targets.length === 1 ? '' : 's'}`);
    }

    async function addNewPromptNode(template = 'system', worldPos = null) {
        if (readOnly) return;
        const pm = await getPM();
        if (!pm || !pm.serviceSettings) return;
        await snapshotForUndo();
        const id = `stdesk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const templates = {
            system: { name: 'New System Prompt', role: 'system', content: '', injection_position: 0 },
            user: { name: 'New User Prompt', role: 'user', content: '', injection_position: 0 },
            assistant: { name: 'New Assistant Prompt', role: 'assistant', content: '', injection_position: 0 },
            depth: { name: 'In-Chat @Depth Prompt', role: 'system', content: '', injection_position: 1, injection_depth: 4, injection_order: 100 },
            setvar: { name: 'Set Variable', role: 'system', content: '{{setvar::mood::calm}}', injection_position: 0 },
            conditional: { name: 'Conditional Block', role: 'system', content: '{{if {{getvar::mood}}}}\nTone: {{getvar::mood}}\n{{/if}}', injection_position: 0 },
        };
        const tpl = templates[template] || templates.system;
        const promptObj = {
            identifier: id,
            name: tpl.name,
            role: tpl.role,
            content: tpl.content,
            system_prompt: false,
            marker: false,
            enabled: true,
            injection_position: tpl.injection_position || 0,
            injection_depth: tpl.injection_depth ?? 4,
            injection_order: tpl.injection_order ?? 100,
            injection_trigger: [],
            forbid_overrides: false,
        };
        pm.serviceSettings.prompts = pm.serviceSettings.prompts || [];
        pm.serviceSettings.prompts.push(promptObj);
        const order = getOrderArr(pm);
        order.push({ identifier: id, enabled: true });

        if (worldPos) {
            studioState.positions[id] = { x: Math.round(worldPos.x), y: Math.round(worldPos.y) };
        }
        selectedIds = new Set([id]);
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        openInspector(id);
        scheduleSaveLayout();
        showToast(`Added "${tpl.name}"`);
        return id;
    }

    async function attachUnattachedPrompt(id, worldPos = null) {
        if (readOnly) return;
        const pm = await getPM();
        if (!pm) return;
        const order = getOrderArr(pm);
        if (order.some(o => o.identifier === id)) return;
        await snapshotForUndo();
        order.push({ identifier: id, enabled: true });
        if (worldPos) studioState.positions[id] = { x: Math.round(worldPos.x), y: Math.round(worldPos.y) };
        selectedIds = new Set([id]);
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        openInspector(id);
        scheduleSaveLayout();
    }

    async function duplicateSelectedNodes() {
        const ids = [...selectedIds].filter(id => !id.startsWith('__'));
        if (readOnly || !ids.length) return;
        const pm = await getPM();
        if (!pm) return;
        await snapshotForUndo();
        const order = getOrderArr(pm);
        const newIds = [];
        for (const id of ids) {
            const orig = pm.serviceSettings?.prompts?.find(x => x.identifier === id);
            if (!orig || orig.marker) continue;
            const copyId = `stdesk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
            const copy = JSON.parse(JSON.stringify(orig));
            copy.identifier = copyId;
            copy.name = `${orig.name || id} (Copy)`;
            copy.content = readBody(orig);
            pm.serviceSettings.prompts.push(copy);
            const idx = order.findIndex(o => o.identifier === id);
            order.splice(idx >= 0 ? idx + 1 : order.length, 0, { identifier: copyId, enabled: true });
            const p = studioState.positions[id] || { x: 200, y: 120 };
            studioState.positions[copyId] = { x: p.x + 42, y: p.y + 42 };
            newIds.push(copyId);
            kit.parts.prompteditor?.doubled?.(id, copyId); // (regexes attached to it belong to both)
        }
        if (!newIds.length) return;
        selectedIds = new Set(newIds);
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        openInspector(newIds[0]);
        scheduleSaveLayout();
        showToast(`Duplicated ${newIds.length} node${newIds.length === 1 ? '' : 's'}`);
    }

    async function dissolveSelectedNodes() {
        const ids = [...selectedIds].filter(id => !id.startsWith('__'));
        if (readOnly || !ids.length) return;
        const pm = await getPM();
        if (!pm) return;
        await snapshotForUndo();
        const order = getOrderArr(pm);
        let count = 0;
        for (const id of ids) {
            const idx = order.findIndex(o => o.identifier === id);
            if (idx >= 0) { order.splice(idx, 1); count++; }
            for (const f of studioState.frames) f.nodeIds = f.nodeIds.filter(x => x !== id);
        }
        if (!count) return;
        selectedIds.clear();
        if (inspectedId && ids.includes(inspectedId)) closeInspector();
        await syncToSt(pm);
        await rebuildGraphAndRender({ keepViewport: true });
        scheduleSaveLayout();
        syncFramesToPromptMgr();
        showToast(`Detached ${count} prompt${count === 1 ? '' : 's'} from order (Undoable)`);
    }

    function createFrameFromSelection(name) {
        const ids = [...selectedIds].filter(id => !id.startsWith('__'));
        if (!ids.length) return;
        const clean = String(name || '').trim().slice(0, 60);
        if (!clean) return;
        for (const f of studioState.frames) f.nodeIds = f.nodeIds.filter(x => !ids.includes(x));
        const col = FRAME_COLORS[studioState.frames.length % FRAME_COLORS.length];
        studioState.frames.push({
            id: `sec-${Date.now().toString(36)}`,
            name: clean,
            color: col,
            collapsed: false,
            nodeIds: ids,
        });
        renderWorld();
        scheduleSaveLayout();
        syncFramesToPromptMgr();
        showToast(`Framed ${ids.length} node${ids.length === 1 ? '' : 's'} in "${clean}"`);
    }

    async function savePresetToDisk() {
        if (readOnly) return;
        const pm = await getPM();
        if (!pm || !activePresetName) return;
        try {
            const ctx = getCtx();
            const pMgr = ctx?.getPresetManager?.('openai');
            if (pMgr && typeof pMgr.savePreset === 'function') {
                let presetObj = null;
                try {
                    const oaiMod = await import('/scripts/openai.js');
                    if (typeof oaiMod?.getChatCompletionPreset === 'function') {
                        presetObj = oaiMod.getChatCompletionPreset(oaiMod.oai_settings || pm.serviceSettings);
                    }
                } catch { /* fallback below */ }
                if (!presetObj) presetObj = pMgr.getPresetSettings?.(activePresetName) || pm.serviceSettings;
                await pMgr.savePreset(activePresetName, presetObj);
            } else {
                const btn = document.querySelector('#update_oai_preset');
                if (!btn || btn.disabled) throw new Error('Preset save button unavailable');
                btn.click();
                await new Promise(r => setTimeout(r, 150));
            }
            dirty = false;
            baselineSnapshot = await captureCurrentSnapshot();
            updateToolbarState();
            showToast(`Saved preset "${activePresetName}"`);
        } catch (err) {
            showToast(`Save failed: ${String(err?.message || err).slice(0, 80)}`);
        }
    }

    // ---- Right-Hand Node Inspector Drawer (Embeds Batch 17F CM6 IDE!) ----
    let inspectorJob = 0;
    let inspectorUndoCaptured = false;
    function macroSigOf(text) {
        const ms = String(text || '').match(/\{\{[^}]*\}\}/g);
        return ms ? ms.join('\x00') : '';
    }
    async function openInspector(nodeId) {
        const job = ++inspectorJob;
        inspectorUndoCaptured = false;
        const pm = await getPM();
        if (job !== inspectorJob || !isOpen) return;
        const prompt = pm?.serviceSettings?.prompts?.find(x => x.identifier === nodeId);
        const gNode = graph?.promptNodes?.find(x => x.id === nodeId);
        if (!prompt || !gNode || !ui) { closeInspector(); return; }

        inspectedId = nodeId;
        if (ui.dryPanel) ui.dryPanel.hidden = true;
        ui.inspector.hidden = false;
        ui.insTitle.textContent = `#${gNode.orderNum ?? (gNode.orderIndex + 1)} · ${gNode.name}`;
        ui.insName.value = prompt.name || '';
        ui.insRole.value = prompt.role || 'system';
        ui.insPos.value = Number(prompt.injection_position) === 1 ? '1' : '0';
        ui.insDepth.value = String(prompt.injection_depth ?? 4);
        ui.insOrder.value = String(prompt.injection_order ?? 100);
        ui.insDepthWrap.hidden = ui.insPos.value !== '1';
        ui.insMuteBtn.textContent = gNode.enabled ? 'Active' : 'Muted';
        ui.insMuteBtn.classList.toggle('on', gNode.enabled);
        ui.insName.disabled = readOnly || !!prompt.marker;
        ui.insRole.disabled = readOnly || !!prompt.marker;
        ui.insPos.disabled = readOnly || !!prompt.marker;

        // Connections list
        renderInspectorConnections(nodeId);

        // Mount or update Batch 17F CodeMirror 6 IDE inside ui.insIdeWrap!
        const content = readBody(prompt);
        let lastMacros = macroSigOf(content);
        if (inspectorIde) { inspectorIde.destroy(); inspectorIde = null; }
        ui.insIdeWrap.replaceChildren();
        if (typeof kit.parts.ide?.createEditor === 'function') {
            const ed = await kit.parts.ide.createEditor({
                mountEl: ui.insIdeWrap,
                initialText: content,
                title: gNode.name,
                onChange: nextText => {
                    if (readOnly) return;
                    if (!inspectorUndoCaptured) {
                        inspectorUndoCaptured = true;
                        snapshotForUndo();
                    }
                    prompt.content = nextText;
                    dirty = true;
                    updateToolbarState();
                    const nextMacros = macroSigOf(nextText);
                    const macrosChanged = nextMacros !== lastMacros;
                    lastMacros = nextMacros;
                    clearTimeout(inspectorTextTimer);
                    inspectorTextTimer = setTimeout(async () => {
                        await syncToSt(pm);
                        if (macrosChanged) {
                            await rebuildGraphAndRender({ keepViewport: true });
                            if (inspectedId === nodeId) renderInspectorConnections(nodeId);
                        }
                    }, macrosChanged ? 180 : 350);
                },
            });
            if (job !== inspectorJob || !isOpen || inspectedId !== nodeId) {
                ed.destroy();
                return;
            }
            inspectorIde = ed;
        } else {
            const ta = el('textarea', 'ins-inp');
            ta.style.cssText = 'flex:1;height:100%;padding:8px;resize:none;font-family:monospace;';
            ta.value = content;
            ta.addEventListener('input', () => {
                if (readOnly) return;
                if (!inspectorUndoCaptured) {
                    inspectorUndoCaptured = true;
                    snapshotForUndo();
                }
                prompt.content = ta.value;
                dirty = true;
                updateToolbarState();
                clearTimeout(inspectorTextTimer);
                inspectorTextTimer = setTimeout(async () => {
                    await syncToSt(pm);
                    await rebuildGraphAndRender({ keepViewport: true });
                }, 220);
            });
            ui.insIdeWrap.replaceChildren(ta);
        }
    }

    function renderInspectorConnections(nodeId) {
        if (!ui || !graph) return;
        const incoming = graph.edges.filter(e => e.toNode === nodeId && e.type !== 'flow');
        const outgoing = graph.edges.filter(e => e.fromNode === nodeId && e.type !== 'flow');
        const byId = new Map(graph.nodes.map(n => [n.id, n]));

        ui.insConns.replaceChildren();
        const mkRow = (lbl, list, targetKey) => {
            const row = el('div', 'conn-row');
            row.append(el('span', 'ins-lbl', lbl));
            if (!list.length) {
                row.append(el('span', '', 'None'));
            } else {
                for (const e of list) {
                    const other = byId.get(e[targetKey]);
                    const chip = el('button', 'conn-chip' + (e.readBeforeWrite ? ' err' : ''), `${other?.name || e[targetKey]} (${e.varName || e.type})`);
                    chip.type = 'button';
                    chip.setAttribute('data-guide', 'ui-plus-studio-ins');
                    chip.addEventListener('click', () => {
                        selectedIds = new Set([e[targetKey]]);
                        syncSelectionClasses();
                        panToNode(e[targetKey]);
                        if (other?.kind === 'prompt') openInspector(e[targetKey]);
                    });
                    row.append(chip);
                }
            }
            return row;
        };
        ui.insConns.append(mkRow('Inputs:', incoming, 'fromNode'), mkRow('Outputs:', outgoing, 'toNode'));
    }

    function closeInspector() {
        inspectedId = null;
        clearTimeout(inspectorTextTimer);
        if (inspectorIde) { inspectorIde.destroy(); inspectorIde = null; }
        if (ui?.inspector) ui.inspector.hidden = true;
    }

    // ---- Dry-Run Stack Preview (Read-Only, Zero API Calls) ----
    async function captureCurrentSnapshot() {
        const pm = await getPM();
        const prompts = JSON.parse(JSON.stringify(pm?.serviceSettings?.prompts || []));
        const order = getOrderArr(pm).map(o => ({ identifier: o.identifier, enabled: o.enabled !== false }));
        return { prompts, order, presetName: activePresetName, at: Date.now() };
    }

    async function getDiffFromBaseline() {
        if (!PG || typeof PG.diffPromptSnapshots !== 'function') return null;
        const cur = await captureCurrentSnapshot();
        const base = baselineSnapshot || cur;
        return PG.diffPromptSnapshots(base, cur);
    }

    async function pinSnapshot() {
        baselineSnapshot = await captureCurrentSnapshot();
        showToast('Pinned current graph as diff snapshot');
        return true;
    }

    async function openDiffPanel() {
        if (!ui || !graph || !PG) return;
        const diff = await getDiffFromBaseline();
        if (!diff) return;
        ui.dryTitle.textContent = `Snapshot Diff · ${diff.totalChanges} change${diff.totalChanges === 1 ? '' : 's'}`;
        ui.dryBody.replaceChildren();

        const bar = el('div', 'dry-step-hdr');
        const pinBtn = el('button', 'tbtn primary', 'Pin current as baseline');
        pinBtn.type = 'button';
        pinBtn.setAttribute('data-guide', 'ui-plus-studio-tool');
        pinBtn.addEventListener('click', async () => { await pinSnapshot(); await openDiffPanel(); });
        bar.append(el('span', '', `Comparing against ${baselineSnapshot ? 'pinned/opened snapshot' : 'current'}`), pinBtn);
        ui.dryBody.append(bar);

        if (!diff.totalChanges) {
            ui.dryBody.append(el('div', 'dry-step', 'No changes since the baseline snapshot. Edit, reorder, mute, add or remove a prompt to see a live visual diff.'));
        } else {
            const addRow = (badge, color, name, detail, nodeId) => {
                const card = el('div', 'dry-step');
                const hdr = el('div', 'dry-step-hdr');
                const pill = el('span', '', badge);
                pill.style.cssText = `padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:700;background:${color};color:#111;`;
                hdr.append(pill, el('strong', '', name), el('span', '', detail));
                card.append(hdr);
                if (nodeId && nodeElMap.has(nodeId)) {
                    card.style.cursor = 'pointer';
                    card.addEventListener('click', () => { panToNode(nodeId); openInspector(nodeId); });
                }
                ui.dryBody.append(card);
            };
            for (const x of diff.added) addRow('ADDED', '#4ade80', x.name, `at #${x.toOrder}`, x.id);
            for (const x of diff.removed) addRow('REMOVED', '#f87171', x.name, `was #${x.fromOrder}`, null);
            for (const x of diff.reordered) addRow('MOVED', '#38bdf8', x.name, `#${x.fromOrder} → #${x.toOrder}`, x.id);
            for (const x of diff.toggled) addRow(x.toEnabled ? 'ENABLED' : 'MUTED', '#facc15', x.name, x.toEnabled ? 'Off → On' : 'On → Muted', x.id);
            for (const x of diff.edited) addRow('EDITED', '#c084fc', x.name, `${x.deltaChars >= 0 ? '+' : ''}${x.deltaChars} chars`, x.id);
        }
        ui.dryPanel.hidden = false;
    }

    function exportSvgString() {
        if (!PG || typeof PG.exportGraphSvg !== 'function' || !graph) return '';
        return PG.exportGraphSvg({
            graph,
            positions: studioState.positions,
            frames: studioState.frames,
            presetName: activePresetName || 'Preset',
        });
    }

    function triggerDownloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    async function downloadPngDiagram() {
        const svgStr = exportSvgString();
        if (!svgStr) return false;
        const safe = (activePresetName || 'preset').replace(/[^a-z0-9._-]+/gi, '_');
        const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        try {
            const img = new Image();
            await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
            const canvas = document.createElement('canvas');
            const scale = 2;
            canvas.width = Math.min(4096, Math.max(640, img.naturalWidth * scale));
            canvas.height = Math.min(4096, Math.max(360, img.naturalHeight * scale));
            const ctx2 = canvas.getContext('2d');
            ctx2.fillStyle = '#151821';
            ctx2.fillRect(0, 0, canvas.width, canvas.height);
            ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
            const pngBlob = await new Promise(res => canvas.toBlob(res, 'image/png'));
            if (pngBlob) {
                triggerDownloadBlob(pngBlob, `${safe}-prompt-graph.png`);
                showToast(`Exported ${safe}-prompt-graph.png`);
                return true;
            }
            return false;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function openExportPanel() {
        if (!ui || !graph) return;
        const safe = (activePresetName || 'preset').replace(/[^a-z0-9._-]+/gi, '_');
        ui.dryTitle.textContent = 'Export Prompt Architecture Diagram';
        ui.dryBody.replaceChildren();
        const box = el('div', 'dry-step');
        box.append(el('div', 'dry-step-hdr', `Export "${activePresetName || 'Preset'}" (${graph.nodes.length} nodes, ${graph.edges.length} wires) as a clean shareable diagram.`));
        const row = el('div', 'dry-step-hdr');
        row.style.marginTop = '10px';
        const svgBtn = el('button', 'tbtn primary', 'Download SVG (Vector)');
        svgBtn.type = 'button';
        svgBtn.setAttribute('data-guide', 'ui-plus-studio-tool');
        svgBtn.addEventListener('click', () => {
            const svgStr = exportSvgString();
            if (!svgStr) return;
            triggerDownloadBlob(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }), `${safe}-prompt-graph.svg`);
            showToast(`Exported ${safe}-prompt-graph.svg`);
        });
        const pngBtn = el('button', 'tbtn', 'Download PNG (2× HiDPI)');
        pngBtn.type = 'button';
        pngBtn.setAttribute('data-guide', 'ui-plus-studio-tool');
        pngBtn.addEventListener('click', () => { downloadPngDiagram(); });
        row.append(svgBtn, pngBtn);
        box.append(row);
        ui.dryBody.append(box);
        ui.dryPanel.hidden = false;
    }

    function openDryRunPreview(upToNodeId = null) {
        if (!ui || !graph || !PG) return;
        const env = getLiveEnvVars();
        const stack = PG.compileDryRunStack({
            graph,
            upToNodeId,
            env,
            previewFn: LANG ? LANG.safeDryRunPreview : null,
        });
        const targetNode = upToNodeId ? graph.promptNodes.find(n => n.id === upToNodeId) : null;
        ui.dryTitle.textContent = targetNode
            ? `Dry-Run Preview · Up to "${targetNode.name}" (~${stack.totalTokensEst}t)`
            : `Dry-Run Preview · Full Prompt Stack (~${stack.totalTokensEst}t)`;

        ui.dryBody.replaceChildren();
        const varKeys = Object.keys(stack.localVars);
        const globKeys = Object.keys(stack.globalVars);
        const varBox = el('div', 'dry-vars');
        varBox.textContent = `Read-only simulation (0 ST writes, 0 API calls) · Local vars: ${varKeys.length ? varKeys.map(k => `${k}=${JSON.stringify(stack.localVars[k])}`).join(', ') : 'none'}${globKeys.length ? ` · Global: ${globKeys.join(', ')}` : ''}`;
        ui.dryBody.append(varBox);

        for (const st of stack.steps) {
            const card = el('div', 'dry-step' + (st.enabled ? '' : ' muted'));
            const hdr = el('div', 'dry-step-hdr');
            hdr.append(el('span', '', `#${st.orderNum ?? ''} ${st.name} (${st.role})`), el('span', '', st.enabled ? `~${st.tokensEst}t` : 'Muted'));
            const pre = el('pre', 'dry-step-pre', st.resolvedText || '(empty)');
            card.append(hdr, pre);
            ui.dryBody.append(card);
        }
        ui.dryPanel.hidden = false;
    }

    // ---- Context Health & Diagnostics Panel (handles disabled default markers vs custom macros) ----
    function openContextHealth(filterSourceId = null) {
        if (!ui || !graph) return;
        const covList = (graph.contextCoverage || []).filter(c => !filterSourceId || c.sourceId === filterSourceId);
        const srcName = filterSourceId ? (graph.sourceNodes?.find(s => s.id === filterSourceId)?.name || 'Context Sources') : 'Context & Graph Health';
        ui.dryTitle.textContent = `${srcName} · Delivery & Diagnostics`;
        ui.dryBody.replaceChildren();

        const intro = el('div', 'dry-vars',
            'Checks whether Character Card, Persona, Lorebooks, and Chat History come from built-in SillyTavern markers or custom macro prompts ({{description}}, {{persona}}, {{personality}}, {{scenario}}, etc.) — catching accidental 2× duplicates or missing sections.');
        ui.dryBody.append(intro);

        for (const cov of covList) {
            const cls = cov.status === 'duplicate' ? 'dup' : (cov.status === 'missing' ? 'miss' : (cov.status === 'macro' ? 'macro' : ''));
            const card = el('div', 'health-card' + (cls ? ` ${cls}` : ''));
            const top = el('div', 'health-top');
            top.append(el('span', 'health-name', `${cov.label} (${cov.macro})`));
            const badgeTxt = cov.status === 'marker' ? '✓ Default Marker'
                : (cov.status === 'macro' ? '✓ Replaced via Macro'
                    : (cov.status === 'duplicate' ? '⚠ 2× Duplicated' : '○ Not Injected'));
            top.append(el('span', 'sock-badge ' + (cls || 'macro'), badgeTxt));

            let desc = '';
            if (cov.status === 'marker') desc = `Injected by built-in "${cov.label}" marker prompt.`;
            else if (cov.status === 'macro') desc = `Default marker is off — safely delivered via ${cov.macro} in: ${cov.macroConsumers.map(c => `#${c.orderNum} ${c.name}`).join(', ')}.`;
            else if (cov.status === 'duplicate') desc = `Both the default "${cov.label}" marker AND custom macro prompt(s) are enabled — your AI receives this section twice!`;
            else desc = `Default marker is off and no enabled prompt uses ${cov.macro}. Drag its socket onto any prompt to inject via macro, or re-enable the marker.`;

            const acts = el('div', 'health-acts');
            for (const c of cov.macroConsumers) {
                const jmp = el('button', 'conn-chip', `Jump → #${c.orderNum} ${c.name}`);
                jmp.type = 'button';
                jmp.setAttribute('data-guide', 'ui-plus-studio-tool');
                jmp.addEventListener('click', () => {
                    selectedIds = new Set([c.id]);
                    syncSelectionClasses();
                    panToNode(c.id);
                    openInspector(c.id);
                });
                acts.append(jmp);
            }
            if (cov.status === 'duplicate' && !readOnly) {
                const fix = el('button', 'tbtn primary', `Mute default "${cov.label}" marker`);
                fix.type = 'button';
                fix.setAttribute('data-guide', 'ui-plus-studio-tool');
                fix.addEventListener('click', async () => {
                    await setMarkerEnabled(cov.markerId, false);
                    openContextHealth(filterSourceId);
                });
                acts.append(fix);
            } else if (cov.status === 'missing' && cov.markerExists && !readOnly) {
                const fix = el('button', 'tbtn', `Re-enable default "${cov.label}" marker`);
                fix.type = 'button';
                fix.setAttribute('data-guide', 'ui-plus-studio-tool');
                fix.addEventListener('click', async () => {
                    await setMarkerEnabled(cov.markerId, true);
                    openContextHealth(filterSourceId);
                });
                acts.append(fix);
            }

            card.append(top, el('div', 'health-desc', desc));
            if (acts.childNodes.length) card.append(acts);
            ui.dryBody.append(card);
        }

        // Variable Diagnostics (Read-Before-Write & Undefined Variables)
        if (!filterSourceId) {
            const varIssues = [];
            for (const n of (graph.promptNodes || [])) {
                for (const inp of n.inputs) {
                    if (inp.readBeforeWrite || inp.undefinedVar) {
                        varIssues.push({ node: n, inp });
                    }
                }
            }
            for (const { node, inp } of varIssues) {
                const card = el('div', 'health-card miss');
                const top = el('div', 'health-top');
                top.append(el('span', 'health-name', `#${node.orderNum} ${node.name} · ${inp.label}`));
                top.append(el('span', 'sock-badge miss', inp.readBeforeWrite ? 'Read before write' : 'Undefined var'));
                const acts = el('div', 'health-acts');
                const jmp = el('button', 'conn-chip err', `Jump → #${node.orderNum} ${node.name}`);
                jmp.type = 'button';
                jmp.setAttribute('data-guide', 'ui-plus-studio-tool');
                jmp.addEventListener('click', () => {
                    selectedIds = new Set([node.id]);
                    syncSelectionClasses();
                    panToNode(node.id);
                    openInspector(node.id);
                });
                acts.append(jmp);
                card.append(top, el('div', 'health-desc', inp.diag || ''), acts);
                ui.dryBody.append(card);
            }
        }
        ui.dryPanel.hidden = false;
    }

    // ---- Quick Add Menu (Shift+A) & Inline Modal ----
    function openAddMenu(clientX, clientY) {
        if (!ui) return;
        const wp = screenToWorld(clientX, clientY);
        addMenuPos = { x: Math.min(window.innerWidth - 240, Math.max(12, clientX)), y: Math.min(window.innerHeight - 360, Math.max(54, clientY)), wx: wp.x, wy: wp.y };
        const box = ui.studio.getBoundingClientRect(); // (inside the prompt editor it doesn't begin at 0, 0)
        ui.addMenu.style.left = `${addMenuPos.x - box.left}px`;
        ui.addMenu.style.top = `${addMenuPos.y - box.top}px`;
        ui.addMenu.replaceChildren();
        ui.addMenu.append(el('div', 'add-hdr', 'Add Node (Shift+A)'));

        const items = [
            ['New System Prompt', 'system', 'System'],
            ['New User Prompt', 'user', 'User'],
            ['New Assistant Prompt', 'assistant', 'Assistant'],
            ['New In-Chat @Depth Prompt', 'depth', '@Depth'],
            ['New Variable Setter', 'setvar', '{{setvar}}'],
            ['New Conditional Block', 'conditional', '{{if}}'],
        ];
        for (const [lbl, tpl, tag] of items) {
            const b = el('button', 'add-item');
            b.type = 'button';
            b.setAttribute('data-guide', 'ui-plus-studio-tool');
            b.append(el('span', '', lbl), el('span', 'add-tag', tag));
            b.addEventListener('click', () => {
                ui.addMenu.hidden = true;
                addNewPromptNode(tpl, { x: addMenuPos.wx, y: addMenuPos.wy });
            });
            ui.addMenu.append(b);
        }

        const frmBtn = el('button', 'add-item');
        frmBtn.type = 'button';
        frmBtn.setAttribute('data-guide', 'ui-plus-studio-tool');
        frmBtn.append(el('span', '', 'Frame Selected Nodes'), el('span', 'add-tag', 'Ctrl+J'));
        frmBtn.addEventListener('click', () => {
            ui.addMenu.hidden = true;
            promptCreateFrame();
        });
        ui.addMenu.append(frmBtn);

        if (graph?.unattached?.length) {
            ui.addMenu.append(el('div', 'add-hdr', `Attach Unattached (${graph.unattached.length})`));
            for (const u of graph.unattached.slice(0, 14)) {
                const b = el('button', 'add-item');
                b.type = 'button';
                b.setAttribute('data-guide', 'ui-plus-studio-tool');
                b.append(el('span', '', u.name), el('span', 'add-tag', u.role));
                b.addEventListener('click', () => {
                    ui.addMenu.hidden = true;
                    attachUnattachedPrompt(u.id, { x: addMenuPos.wx, y: addMenuPos.wy });
                });
                ui.addMenu.append(b);
            }
        }
        ui.addMenu.hidden = false;
    }

    function openFrameNameModal(title, initialVal, onOk) {
        if (!ui) return;
        ui.miniTitle.textContent = title;
        ui.miniInp.value = initialVal || '';
        ui.miniOkCb = () => {
            const v = ui.miniInp.value.trim();
            ui.miniBg.hidden = true;
            if (v) onOk(v);
        };
        ui.miniBg.hidden = false;
        setTimeout(() => { ui.miniInp.focus(); ui.miniInp.select(); }, 20);
    }

    function promptCreateFrame() {
        const ids = [...selectedIds].filter(id => !id.startsWith('__'));
        if (!ids.length) { showToast('Select at least one prompt node first'); return; }
        openFrameNameModal('New Frame (syncs with Prompt Manager sections)', 'Prompt Group', name => createFrameFromSelection(name));
    }

    // ---- Lazy DOM Construction (Only called on first open()) ----
    function ensureHost() {
        if (host) return;
        host = document.createElement('div');
        host.setAttribute(HOST_ATTR, PART_NAME);
        host.setAttribute('data-stdesk-no-wheel', '1');
        root = kit.shadow ? kit.shadow(host) : host.attachShadow({ mode: 'open' });

        const st = el('style');
        st.textContent = SHADOW_CSS;

        const studio = el('div', 'studio');
        studio.hidden = true;

        // Topbar
        const topbar = el('div', 'topbar');
        const brand = el('span', 'brand', '◆ Prompt Studio');
        const presetPill = el('span', 'preset-pill');
        const presetIco = el('img', 'preset-ico');
        presetIco.alt = '';
        presetIco.hidden = true;
        const dirtyDot = el('span', 'dirty-dot');
        dirtyDot.hidden = true;
        const presetName = el('span', '', 'Preset');
        presetPill.append(presetIco, dirtyDot, presetName);

        const mkBtn = (txt, tip, fn, cls = '') => {
            const b = el('button', 'tbtn' + (cls ? ` ${cls}` : ''), txt);
            b.type = 'button';
            b.title = tip;
            b.setAttribute('data-guide', 'ui-plus-studio-tool');
            b.addEventListener('click', fn);
            return b;
        };

        const saveBtn = mkBtn('Save Preset', 'Save changes to the active preset', savePresetToDisk, 'primary');
        const addBtn = mkBtn('+ Add', 'Add a new node (Shift+A)', e => {
            const r = e.currentTarget.getBoundingClientRect();
            openAddMenu(r.left, r.bottom + 6);
        });
        const arrBtn = mkBtn('Arrange', 'Auto-arrange clean layered Blender layout', async () => {
            await rebuildGraphAndRender({ autoArrange: true, keepViewport: false });
            scheduleSaveLayout();
            showToast('Auto-arranged graph');
        });
        const frameBtn = mkBtn('Frame', 'Group selected nodes into a Frame (Ctrl+J)', promptCreateFrame);
        const layFlowBtn = mkBtn('Order', 'Toggle Order Flow wires', () => {
            studioState.layers.flow = !studioState.layers.flow;
            updateToolbarState(); redrawWires(); scheduleSaveLayout();
        }, 'on');
        const layVarsBtn = mkBtn('Vars', 'Toggle Macro Variable wires', () => {
            studioState.layers.vars = !studioState.layers.vars;
            updateToolbarState(); redrawWires(); scheduleSaveLayout();
        }, 'on');
        const layCtxBtn = mkBtn('Context', 'Toggle Context Source wires', () => {
            studioState.layers.context = !studioState.layers.context;
            updateToolbarState(); redrawWires(); scheduleSaveLayout();
        }, 'on');
        const hideUnusedBtn = mkBtn('Hide Unused', 'Hide unconnected macro sockets (Ctrl+H)', () => {
            studioState.hideUnusedSockets = !studioState.hideUnusedSockets;
            renderWorld(); updateToolbarState(); scheduleSaveLayout();
        });

        const searchInp = el('input', 'search-inp');
        searchInp.type = 'text';
        searchInp.placeholder = 'Search graph (Ctrl+F)…';
        searchInp.setAttribute('aria-label', 'Search prompt graph');
        searchInp.setAttribute('data-guide', 'ui-plus-studio-tool');
        searchInp.addEventListener('input', () => {
            searchQuery = searchInp.value;
            renderWorld();
            if (searchQuery.trim()) {
                const q = searchQuery.trim().toLowerCase();
                const hit = graph?.nodes?.find(n => n.name.toLowerCase().includes(q) || (n.rawContent || '').toLowerCase().includes(q));
                if (hit) panToNode(hit.id);
            }
        });

        const dryBtn = mkBtn('Dry-Run', 'Read-only compiled prompt stack preview (0 API calls)', () => {
            if (!ui.dryPanel.hidden && /Dry-Run/i.test(ui.dryTitle.textContent || '')) ui.dryPanel.hidden = true;
            else openDryRunPreview(inspectedId);
        });
        const diffBtn = mkBtn('Diff', 'Compare current graph against baseline snapshot', () => {
            if (!ui.dryPanel.hidden && /Snapshot Diff/i.test(ui.dryTitle.textContent || '')) ui.dryPanel.hidden = true;
            else openDiffPanel();
        });
        const exportBtn = mkBtn('Export', 'Export node graph diagram as SVG or PNG', () => {
            if (!ui.dryPanel.hidden && /Export/i.test(ui.dryTitle.textContent || '')) ui.dryPanel.hidden = true;
            else openExportPanel();
        });
        const undoBtn = mkBtn('↶', 'Undo (Ctrl+Z)', doUndo);
        const redoBtn = mkBtn('↷', 'Redo (Ctrl+Y)', doRedo);
        const statsEl = el('span', 'stat-pill', '');
        const warnEl = el('button', 'stat-pill warn', '');
        warnEl.type = 'button';
        warnEl.hidden = true;
        warnEl.setAttribute('data-guide', 'ui-plus-studio-tool');
        warnEl.addEventListener('click', () => openContextHealth(null));
        const closeBtn = mkBtn('Close', 'Close Prompt Studio (Esc)', close);

        for (const b of [saveBtn, frameBtn, layFlowBtn, layVarsBtn, layCtxBtn, hideUnusedBtn, dryBtn, diffBtn, exportBtn, closeBtn]) b.classList.add('aside');
        topbar.append(
            brand, presetPill, saveBtn, el('span', 'sep'),
            addBtn, arrBtn, frameBtn, el('span', 'sep'),
            layFlowBtn, layVarsBtn, layCtxBtn, hideUnusedBtn, el('span', 'sep'),
            searchInp, dryBtn, diffBtn, exportBtn, undoBtn, redoBtn,
            el('span', 'spacer'), statsEl, warnEl, closeBtn
        );

        // Main Workspace
        const body = el('div', 'body');
        const canvasWrap = el('div', 'canvas-wrap');
        const world = el('div', 'world');
        const framesLayer = el('div', 'frames-layer');
        const wiresSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        wiresSvg.setAttribute('class', 'wires-svg');
        const nodesLayer = el('div', 'nodes-layer');
        const bubblesSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        bubblesSvg.setAttribute('class', 'bubbles-svg');
        const reroutesLayer = el('div', 'reroutes-layer');
        world.append(framesLayer, wiresSvg, nodesLayer, bubblesSvg, reroutesLayer);

        const boxSel = el('div', 'box-sel');
        boxSel.hidden = true;

        // Bottom-left HUD
        const hudBl = el('div', 'hud-bl');
        const zoomOutBtn = mkBtn('−', 'Zoom out', () => {
            studioState.viewport.zoom = Math.max(0.25, Math.round((studioState.viewport.zoom - 0.12) * 100) / 100);
            applyViewportTransform(); scheduleSaveLayout();
        });
        const zoomLbl = el('span', '', '90%');
        const zoomInBtn = mkBtn('+', 'Zoom in', () => {
            studioState.viewport.zoom = Math.min(2.0, Math.round((studioState.viewport.zoom + 0.12) * 100) / 100);
            applyViewportTransform(); scheduleSaveLayout();
        });
        const fitBtn = mkBtn('Fit', 'Fit all nodes (Home)', fitAll);
        const hint = el('span', 'hud-hint', 'Drag empty: pan · Wheel: zoom · Shift+Drag: box select · Shift+A: add · M: mute · Alt+Drag: cut · Shift+RMB: reroute');
        hudBl.append(zoomOutBtn, zoomLbl, zoomInBtn, fitBtn, hint);

        // Bottom-right Minimap
        const minimap = el('div', 'minimap');
        const miniCanvas = document.createElement('canvas');
        miniCanvas.width = 184;
        miniCanvas.height = 118;
        minimap.append(miniCanvas);
        minimap.addEventListener('pointerdown', e => {
            e.stopPropagation();
            const panFromMini = ev => {
                if (!ui.miniMeta) return;
                const r = minimap.getBoundingClientRect();
                const mx = ev.clientX - r.left;
                const my = ev.clientY - r.top;
                const wx = (mx - ui.miniMeta.ox) / ui.miniMeta.scale;
                const wy = (my - ui.miniMeta.oy) / ui.miniMeta.scale;
                const cr = canvasWrap.getBoundingClientRect();
                studioState.viewport.x = Math.round(cr.width / 2 - wx * studioState.viewport.zoom);
                studioState.viewport.y = Math.round(cr.height / 2 - wy * studioState.viewport.zoom);
                applyViewportTransform();
            };
            panFromMini(e);
            const mv = ev => panFromMini(ev);
            const up = () => {
                window.removeEventListener('pointermove', mv);
                window.removeEventListener('pointerup', up);
                scheduleSaveLayout();
            };
            window.addEventListener('pointermove', mv);
            window.addEventListener('pointerup', up);
        });

        canvasWrap.append(world, boxSel, hudBl, minimap);

        // Right-Hand Inspector Drawer (17G.4)
        const inspector = el('div', 'inspector');
        inspector.hidden = true;
        const insResizer = el('div', 'ins-resizer');
        insResizer.addEventListener('pointerdown', e => {
            e.stopPropagation();
            const startX = e.clientX;
            const startW = inspector.offsetWidth;
            const mv = ev => {
                const nw = Math.max(340, Math.min(window.innerWidth * 0.68, startW + (startX - ev.clientX)));
                inspector.style.width = `${nw}px`;
            };
            const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
            window.addEventListener('pointermove', mv);
            window.addEventListener('pointerup', up);
        });

        const insHdr = el('div', 'ins-hdr');
        const insTitle = el('span', 'ins-title', 'Inspector');
        const insActs = el('div', 'ins-acts');
        const insUpBtn = el('button', 'tbtn', '▲');
        insUpBtn.type = 'button'; insUpBtn.title = 'Move prompt earlier in order (Alt+↑)'; insUpBtn.setAttribute('data-guide', 'ui-plus-studio-ins');
        insUpBtn.addEventListener('click', () => { if (inspectedId) nudgePromptOrder(inspectedId, -1); });
        const insDnBtn = el('button', 'tbtn', '▼');
        insDnBtn.type = 'button'; insDnBtn.title = 'Move prompt later in order (Alt+↓)'; insDnBtn.setAttribute('data-guide', 'ui-plus-studio-ins');
        insDnBtn.addEventListener('click', () => { if (inspectedId) nudgePromptOrder(inspectedId, 1); });
        const insMuteBtn = el('button', 'tbtn', 'Active');
        insMuteBtn.type = 'button'; insMuteBtn.setAttribute('data-guide', 'ui-plus-studio-ins');
        insMuteBtn.addEventListener('click', () => { if (inspectedId) toggleMuteNodes([inspectedId]); });
        const insDupBtn = el('button', 'tbtn', 'Dup');
        insDupBtn.type = 'button'; insDupBtn.title = 'Duplicate node (Shift+D)'; insDupBtn.setAttribute('data-guide', 'ui-plus-studio-ins');
        insDupBtn.addEventListener('click', duplicateSelectedNodes);
        const insDelBtn = el('button', 'tbtn danger', 'Detach');
        insDelBtn.type = 'button'; insDelBtn.title = 'Detach from order (Ctrl+X)'; insDelBtn.setAttribute('data-guide', 'ui-plus-studio-ins');
        insDelBtn.addEventListener('click', dissolveSelectedNodes);
        const insDryBtn = el('button', 'tbtn', 'Stack');
        insDryBtn.type = 'button'; insDryBtn.title = 'Dry-Run stack preview up to this node'; insDryBtn.setAttribute('data-guide', 'ui-plus-studio-ins');
        insDryBtn.addEventListener('click', () => openDryRunPreview(inspectedId));
        const insClose = el('button', 'tbtn', '×');
        insClose.type = 'button'; insClose.setAttribute('data-guide', 'ui-plus-studio-ins');
        insClose.addEventListener('click', closeInspector);
        insActs.append(insUpBtn, insDnBtn, insMuteBtn, insDupBtn, insDelBtn, insDryBtn, insClose);
        insHdr.append(insTitle, insActs);

        const insMeta = el('div', 'ins-meta');
        const mkField = (lbl, ctrl) => {
            const f = el('div', 'ins-field');
            f.append(el('span', 'ins-lbl', lbl), ctrl);
            return f;
        };
        const insName = el('input', 'ins-inp');
        insName.type = 'text'; insName.setAttribute('data-guide', 'ui-plus-studio-ins');
        const insRole = el('select', 'ins-sel');
        insRole.setAttribute('data-guide', 'ui-plus-studio-ins');
        for (const r of ['system', 'user', 'assistant']) {
            const o = document.createElement('option'); o.value = r; o.textContent = r; insRole.append(o);
        }
        const insPos = el('select', 'ins-sel');
        insPos.setAttribute('data-guide', 'ui-plus-studio-ins');
        insPos.append(Object.assign(document.createElement('option'), { value: '0', textContent: 'Relative' }));
        insPos.append(Object.assign(document.createElement('option'), { value: '1', textContent: 'In-Chat @Depth' }));
        const insDepth = el('input', 'ins-inp'); insDepth.type = 'number'; insDepth.style.width = '64px'; insDepth.setAttribute('data-guide', 'ui-plus-studio-ins');
        const insOrder = el('input', 'ins-inp'); insOrder.type = 'number'; insOrder.style.width = '72px'; insOrder.setAttribute('data-guide', 'ui-plus-studio-ins');
        const insDepthWrap = el('div', 'ins-depth-row');
        insDepthWrap.append(el('span', 'ins-lbl', 'Depth'), insDepth, el('span', 'ins-lbl', 'Order'), insOrder);

        const onMetaChange = async () => {
            if (readOnly || !inspectedId) return;
            const pm = await getPM();
            const p = pm?.serviceSettings?.prompts?.find(x => x.identifier === inspectedId);
            if (!p) return;
            snapshotForUndo();
            p.name = insName.value.trim() || p.identifier;
            p.role = insRole.value;
            p.injection_position = Number(insPos.value) === 1 ? 1 : 0;
            p.injection_depth = Number(insDepth.value) || 0;
            p.injection_order = Number(insOrder.value) || 100;
            insDepthWrap.hidden = p.injection_position !== 1;
            const gNode = graph?.promptNodes?.find(x => x.id === inspectedId);
            insTitle.textContent = gNode ? `#${gNode.orderNum ?? (gNode.orderIndex + 1)} · ${p.name}` : p.name;
            dirty = true;
            await syncToSt(pm);
            await rebuildGraphAndRender({ keepViewport: true });
        };
        insName.addEventListener('change', onMetaChange);
        insRole.addEventListener('change', onMetaChange);
        insPos.addEventListener('change', onMetaChange);
        insDepth.addEventListener('change', onMetaChange);
        insOrder.addEventListener('change', onMetaChange);

        insMeta.append(mkField('Name', insName), mkField('Role', insRole), mkField('Position', insPos), insDepthWrap);

        const insIdeWrap = el('div', 'ins-ide-wrap');
        const insConns = el('div', 'ins-conns');
        inspector.append(insResizer, insHdr, insMeta, insIdeWrap, insConns);

        // Dry-Run Preview Panel
        const dryPanel = el('div', 'dry-panel');
        dryPanel.hidden = true;
        const dryHdr = el('div', 'ins-hdr');
        const dryTitle = el('span', 'ins-title', 'Dry-Run Preview');
        const dryClose = el('button', 'tbtn', '×');
        dryClose.type = 'button'; dryClose.setAttribute('data-guide', 'ui-plus-studio-tool');
        dryClose.addEventListener('click', () => { dryPanel.hidden = true; });
        dryHdr.append(dryTitle, dryClose);
        const dryBody = el('div', 'dry-body');
        dryPanel.append(dryHdr, dryBody);

        // Quick Add Menu
        const addMenu = el('div', 'add-menu');
        addMenu.hidden = true;

        // Mini Modal (Frame name)
        const miniBg = el('div', 'mini-modal-bg');
        miniBg.hidden = true;
        const miniModal = el('div', 'mini-modal');
        const miniTitle = el('div', 'ins-title', 'New Frame');
        const miniInp = el('input', 'ins-inp');
        miniInp.type = 'text';
        miniInp.setAttribute('data-guide', 'ui-plus-studio-frame');
        const miniActs = el('div', 'mini-modal-acts');
        const miniCancel = el('button', 'tbtn', 'Cancel');
        miniCancel.type = 'button'; miniCancel.setAttribute('data-guide', 'ui-plus-studio-frame');
        miniCancel.addEventListener('click', () => { miniBg.hidden = true; });
        const miniOk = el('button', 'tbtn primary', 'OK');
        miniOk.type = 'button'; miniOk.setAttribute('data-guide', 'ui-plus-studio-frame');
        miniOk.addEventListener('click', () => ui.miniOkCb?.());
        miniInp.addEventListener('keydown', e => {
            if (e.key === 'Enter') ui.miniOkCb?.();
            else if (e.key === 'Escape') miniBg.hidden = true;
        });
        miniActs.append(miniCancel, miniOk);
        miniModal.append(miniTitle, miniInp, miniActs);
        miniBg.append(miniModal);

        const toast = el('div', 'toast', '');
        toast.hidden = true;

        body.append(canvasWrap, inspector, dryPanel);
        studio.append(topbar, body, addMenu, miniBg, toast);
        root.append(st, studio);
        document.body.append(host);

        // Canvas Pointer Handlers (Pan, Box Select, Alt+Drag Cut, Shift+RMB Reroute, Wheel Zoom)
        canvasWrap.addEventListener('contextmenu', e => { if (e.shiftKey) e.preventDefault(); });
        canvasWrap.addEventListener('wheel', e => {
            e.preventDefault();
            const rect = canvasWrap.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const oldZ = studioState.viewport.zoom;
            const factor = e.deltaY < 0 ? 1.1 : 0.91;
            const newZ = Math.max(0.25, Math.min(2.0, Math.round(oldZ * factor * 1000) / 1000));
            const wx = (mx - studioState.viewport.x) / oldZ;
            const wy = (my - studioState.viewport.y) / oldZ;
            studioState.viewport = {
                x: Math.round(mx - wx * newZ),
                y: Math.round(my - wy * newZ),
                zoom: newZ,
            };
            applyViewportTransform();
            scheduleSaveLayout();
        }, { passive: false });

        canvasWrap.addEventListener('pointerdown', e => {
            addMenu.hidden = true;

            // Alt+LMB drag = Wire Slice; Shift+RMB drag = Reroute Insert
            if ((e.altKey && e.button === 0) || (e.shiftKey && e.button === 2)) {
                e.preventDefault();
                const isReroute = e.button === 2;
                const pStart = screenToWorld(e.clientX, e.clientY);
                let pEnd = { ...pStart };
                canvasWrap.classList.add('cutting');
                const mv = ev => {
                    pEnd = screenToWorld(ev.clientX, ev.clientY);
                    redrawWires(null, { x1: pStart.x, y1: pStart.y, x2: pEnd.x, y2: pEnd.y, color: isReroute ? '#f59e0b' : '#ef4444' });
                };
                const up = async () => {
                    window.removeEventListener('pointermove', mv);
                    window.removeEventListener('pointerup', up);
                    canvasWrap.classList.remove('cutting');
                    redrawWires();
                    if (isReroute) insertRerouteAlong(pStart.x, pStart.y, pEnd.x, pEnd.y);
                    else await sliceWiresAlong(pStart.x, pStart.y, pEnd.x, pEnd.y);
                };
                window.addEventListener('pointermove', mv);
                window.addEventListener('pointerup', up);
                return;
            }

            // Shift+LMB drag = Box Select
            if (e.shiftKey && e.button === 0) {
                const rect = canvasWrap.getBoundingClientRect();
                const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
                boxSel.hidden = false;
                boxSel.style.left = `${sx}px`; boxSel.style.top = `${sy}px`;
                boxSel.style.width = '0px'; boxSel.style.height = '0px';
                const mv = ev => {
                    const cx = ev.clientX - rect.left, cy = ev.clientY - rect.top;
                    const x1 = Math.min(sx, cx), y1 = Math.min(sy, cy);
                    const w = Math.abs(cx - sx), h = Math.abs(cy - sy);
                    boxSel.style.left = `${x1}px`; boxSel.style.top = `${y1}px`;
                    boxSel.style.width = `${w}px`; boxSel.style.height = `${h}px`;
                };
                const up = ev => {
                    window.removeEventListener('pointermove', mv);
                    window.removeEventListener('pointerup', up);
                    boxSel.hidden = true;
                    const w1 = screenToWorld(Math.min(e.clientX, ev.clientX), Math.min(e.clientY, ev.clientY));
                    const w2 = screenToWorld(Math.max(e.clientX, ev.clientX), Math.max(e.clientY, ev.clientY));
                    const hits = new Set();
                    for (const n of (graph?.nodes || [])) {
                        const p = studioState.positions[n.id];
                        if (!p) continue;
                        if (p.x + 248 >= w1.x && p.x <= w2.x && p.y + 120 >= w1.y && p.y <= w2.y) hits.add(n.id);
                    }
                    selectedIds = hits;
                    syncSelectionClasses();
                    updateToolbarState();
                };
                window.addEventListener('pointermove', mv);
                window.addEventListener('pointerup', up);
                return;
            }

            // Pan (MMB, Space+LMB, or LMB on empty canvas)
            if (e.button === 1 || e.button === 0) {
                const sx = e.clientX, sy = e.clientY;
                const ox = studioState.viewport.x, oy = studioState.viewport.y;
                let moved = false;
                canvasWrap.classList.add('panning');
                const mv = ev => {
                    const dx = ev.clientX - sx, dy = ev.clientY - sy;
                    if (!moved && Math.hypot(dx, dy) < 4) return;
                    moved = true;
                    studioState.viewport.x = Math.round(ox + dx);
                    studioState.viewport.y = Math.round(oy + dy);
                    applyViewportTransform();
                };
                const up = () => {
                    window.removeEventListener('pointermove', mv);
                    window.removeEventListener('pointerup', up);
                    canvasWrap.classList.remove('panning');
                    if (moved) scheduleSaveLayout();
                    else {
                        selectedIds.clear();
                        syncSelectionClasses();
                        updateToolbarState();
                    }
                };
                window.addEventListener('pointermove', mv);
                window.addEventListener('pointerup', up);
            }
        });

        ui = {
            studio, presetIco, presetName, dirtyDot, saveBtn, frameBtn, layFlowBtn, layVarsBtn, layCtxBtn,
            hideUnusedBtn, searchInp, undoBtn, redoBtn, statsEl, warnEl,
            canvasWrap, world, framesLayer, wiresSvg, nodesLayer, bubblesSvg, reroutesLayer,
            zoomLbl, miniCanvas, miniMeta: null,
            inspector, insTitle, insMuteBtn, insName, insRole, insPos, insDepth, insOrder, insDepthWrap, insIdeWrap, insConns,
            dryPanel, dryTitle, dryBody, addMenu, miniBg, miniTitle, miniInp, miniOkCb: null, toast,
        };
    }

    // ---- Keyboard Shortcuts (Scoped strictly while Studio is Open) ----
    function isTypingInStudio(e) {
        const path = e.composedPath ? e.composedPath() : [e.target];
        for (const n of path) {
            if (!n || !n.tagName) continue;
            const tag = n.tagName.toUpperCase();
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable) return true;
        }
        return false;
    }

    function attachKeyHandlers() {
        if (keyOff) return;
        const onDown = e => {
            if (!on || !isOpen) return;
            if (e.code === 'Space' && !isTypingInStudio(e)) { spaceHeld = true; return; }

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && !isTypingInStudio(e)) {
                e.preventDefault();
                e.stopPropagation();
                ui?.searchInp?.focus();
                ui?.searchInp?.select();
                return;
            }

            if (isTypingInStudio(e)) return;

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
                e.preventDefault(); doUndo(); return;
            }
            if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
                e.preventDefault(); doRedo(); return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
                e.preventDefault(); promptCreateFrame(); return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
                e.preventDefault();
                studioState.hideUnusedSockets = !studioState.hideUnusedSockets;
                renderWorld(); updateToolbarState(); scheduleSaveLayout();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
                e.preventDefault(); dissolveSelectedNodes(); return;
            }
            if (e.shiftKey && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                openAddMenu(window.innerWidth / 2 - 110, window.innerHeight / 2 - 140);
                return;
            }
            if (e.shiftKey && e.key.toLowerCase() === 'd') {
                e.preventDefault(); duplicateSelectedNodes(); return;
            }
            if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                toggleMuteNodes([...selectedIds].filter(id => !id.startsWith('__')));
                return;
            }
            if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                const target = inspectedId || [...selectedIds].find(id => !id.startsWith('__'));
                if (target) {
                    e.preventDefault();
                    nudgePromptOrder(target, e.key === 'ArrowUp' ? -1 : 1);
                    return;
                }
            }
            if (e.key === 'Home') { e.preventDefault(); fitAll(); return; }
            if (e.key === '.') {
                e.preventDefault();
                const sel = [...selectedIds];
                fitBounds(sel.length ? sel : null);
            }
        };
        const onShortcut = e => {
            if (!on || !isOpen) return;
            const action = e?.detail?.action;
            if (action === 'search') {
                ui?.searchInp?.focus();
                ui?.searchInp?.select();
            } else if (action === 'hideSockets' && !isTypingInStudio(e)) {
                studioState.hideUnusedSockets = !studioState.hideUnusedSockets;
                renderWorld(); updateToolbarState(); scheduleSaveLayout();
            }
        };
        const onUp = e => { if (e.code === 'Space') spaceHeld = false; };
        const onBlur = () => { spaceHeld = false; };
        window.addEventListener('keydown', onDown, true);
        window.addEventListener('keyup', onUp, true);
        window.addEventListener('blur', onBlur);
        window.addEventListener('stdesk:nodestudio-shortcut', onShortcut);
        kit.esc?.register('nodestudio', 80, () => {
            if (!on || !isOpen) return false;
            if (isSuggesting()) return false;
            if (ui && !ui.miniBg.hidden) { ui.miniBg.hidden = true; return true; }
            if (ui && !ui.addMenu.hidden) { ui.addMenu.hidden = true; return true; }
            if (ui && !ui.dryPanel.hidden) { ui.dryPanel.hidden = true; return true; }
            if (inspectedId) { closeInspector(); return true; }
            if (inside) return false; // (the prompt editor closes)
            close();
            return true;
        });
        keyOff = () => {
            spaceHeld = false;
            window.removeEventListener('keydown', onDown, true);
            window.removeEventListener('keyup', onUp, true);
            window.removeEventListener('blur', onBlur);
            window.removeEventListener('stdesk:nodestudio-shortcut', onShortcut);
            kit.esc?.unregister('nodestudio');
        };
    }

    // ---- External Preset-Switch Sync (prevents stale-graph cross-preset corruption) ----
    let presetEventsOff = null;
    function attachPresetSwitchEvents() {
        if (presetEventsOff) return;
        const onExternalSwitch = async () => {
            if (!on || !isOpen) return;
            const pm = await getPM();
            if (!pm || !pm.serviceSettings) return;
            const nextName = getActivePresetName(pm);
            if (!nextName || nextName === activePresetName) return;
            // Flush layout for the previous preset before switching context.
            if (activePresetName) {
                clearTimeout(saveLayoutTimer);
                callStudioStore('saveStudio', activePresetName, studioState).catch(() => {});
            }
            activePresetName = nextName;
            dirty = false;
            undoStack = [];
            redoStack = [];
            selectedIds.clear();
            closeInspector();
            const [stRes, pmRes] = await Promise.all([
                callStudioStore('loadStudio', activePresetName),
                callPromptMgrStore('loadGroups', activePresetName),
            ]);
            if (!on || !isOpen) return;
            const loaded = stRes?.state || {
                viewport: { x: 40, y: 40, zoom: 0.9 },
                positions: {}, collapsed: {}, frames: [], reroutes: [],
                layers: { flow: true, vars: true, context: true }, hideUnusedSockets: false,
            };
            if (pmRes?.state && Array.isArray(pmRes.state.sections)) {
                loaded.frames = framesFrom(pmRes.state.sections, loaded.frames);
            }
            studioState = loaded;
            const hadPositions = Object.keys(studioState.positions || {}).length > 0;
            await rebuildGraphAndRender({ keepViewport: hadPositions, autoArrange: !hadPositions });
            baselineSnapshot = await captureCurrentSnapshot();
            showToast(`Switched to "${activePresetName}"`);
        };
        const ctx = getCtx();
        const es = ctx?.eventSource;
        const et = ctx?.event_types;
        const evs = [et?.OAI_PRESET_CHANGED_AFTER, et?.PRESET_CHANGED].filter(Boolean);
        if (es && typeof es.on === 'function') {
            for (const ev of evs) es.on(ev, onExternalSwitch);
        }
        const onIcon = () => { if (on && isOpen) updateToolbarState(); };
        window.addEventListener('stdesk:preset-icon-changed', onIcon);
        presetEventsOff = () => {
            if (es && typeof es.removeListener === 'function') {
                for (const ev of evs) es.removeListener(ev, onExternalSwitch);
            }
            window.removeEventListener('stdesk:preset-icon-changed', onIcon);
        };
    }

    // ---- Public Lifecycle ----
    // inside: the box of the prompt editor to stand in (none: the whole page). find: a prompt to show.
    async function open({ inside: box = null, find = '' } = {}) {
        if (!on || !PG) return false;
        ensureHost();
        inside = !!box;
        const home = box ? box.getRootNode().host : document.body;
        if (host.parentNode !== home) home.append(host);
        if (box) { host.slot = box.dataset.slot; host.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:0'; } else { host.removeAttribute('slot'); host.style.cssText = ''; }
        ui.studio.classList.toggle('inside', inside);
        const pm = await getPM();
        if (!pm || !pm.serviceSettings) {
            showToast('Prompt Manager is not ready yet');
            return false;
        }
        activePresetName = getActivePresetName(pm);
        dirty = false;
        undoStack = [];
        redoStack = [];
        selectedIds.clear();
        closeInspector();

        // Load persisted Studio visual state + merge Batch 17E virtual sections 1:1
        const [stRes, pmRes] = await Promise.all([
            callStudioStore('loadStudio', activePresetName),
            callPromptMgrStore('loadGroups', activePresetName),
        ]);
        const loaded = stRes?.state || {
            viewport: { x: 40, y: 40, zoom: 0.9 },
            positions: {}, collapsed: {}, frames: [], reroutes: [],
            layers: { flow: true, vars: true, context: true }, hideUnusedSockets: false,
        };
        if (pmRes?.state && Array.isArray(pmRes.state.sections)) {
            loaded.frames = framesFrom(pmRes.state.sections, loaded.frames);
        }
        studioState = loaded;
        const hadPositions = Object.keys(studioState.positions || {}).length > 0;

        isOpen = true;
        ui.studio.hidden = false;
        ui.dryPanel.hidden = true;
        ui.addMenu.hidden = true;
        document.body.classList.add(BODY_OPEN_CLASS);
        attachKeyHandlers();
        attachPresetSwitchEvents();

        await rebuildGraphAndRender({ keepViewport: hadPositions, autoArrange: !hadPositions });
        baselineSnapshot = await captureCurrentSnapshot();
        if (find && graph?.nodes?.some(n => n.id === find)) { selectedIds.add(find); syncSelectionClasses(); if (hadPositions || studioState.viewport.zoom < 0.5) panToNode(find); /* (all of a large preset at once: nobody can read it) */ updateToolbarState(); }
        return true;
    }

    // The rest of the bar, for the menu of the prompt editor: [words, run, { small, on, off }]
    const tools = () => (!ui || !isOpen ? [] : [
        ['Frame the chosen ones', () => promptCreateFrame(), { small: 'Ctrl+J', off: ui.frameBtn.disabled }],
        ['Order lines', () => ui.layFlowBtn.click(), { on: !!studioState.layers.flow }],
        ['Setting lines', () => ui.layVarsBtn.click(), { on: !!studioState.layers.vars }],
        ['Source lines', () => ui.layCtxBtn.click(), { on: !!studioState.layers.context }],
        ['Hide unused dots', () => ui.hideUnusedBtn.click(), { on: !!studioState.hideUnusedSockets, small: 'Ctrl+H' }],
        ['Save as a picture…', () => openExportPanel()],
    ]);

    function close() {
        if (!isOpen) return;
        isOpen = false;
        inspectorJob++;
        closeInspector();
        if (ui) {
            ui.studio.hidden = true;
            ui.dryPanel.hidden = true;
            ui.addMenu.hidden = true;
            ui.miniBg.hidden = true;
        }
        document.body.classList.remove(BODY_OPEN_CLASS);
        if (keyOff) { keyOff(); keyOff = null; }
        if (presetEventsOff) { presetEventsOff(); presetEventsOff = null; }
        scheduleSaveLayout();
    }

    function enable(cfg) {
        if (!PG) return 'not possible: prompt graph helpers missing';
        readOnly = !!cfg?.readOnly;
        if (on) return 'on';
        on = true;
        // Zero startup cost: NO DOM created until first open()!
        return 'on';
    }

    function configure(cfg) {
        readOnly = !!cfg?.readOnly;
        if (ui && isOpen) updateToolbarState();
        return on ? 'on' : 'off';
    }

    function disable() {
        if (!on) return;
        on = false;
        close();
        clearTimeout(saveLayoutTimer);
        clearTimeout(toastTimer);
        inside = false;
        if (host) { host.remove(); host = null; root = null; ui = null; }
        nodeElMap.clear();
        frameElMap.clear();
        graph = null;
    }

    kit.parts.nodestudio = {
        enable,
        configure,
        disable,
        isOn: () => on,
        open,
        close,
        tools,
        isSuggesting,
        openInspector,
        closeInspector,
        openDryRunPreview,
        openContextHealth,
        openDiffPanel,
        openExportPanel,
        pinSnapshot,
        getDiff: getDiffFromBaseline,
        exportSvg: exportSvgString,
        addNewPromptNode,
        createFrameFromSelection,
        toggleMuteNodes,
        setMarkerEnabled,
        nudgePromptOrder,
        insertVarReference,
        reorderPromptAfter,
        doUndo,
        doRedo,
        getState: () => ({
            on,
            open: isOpen,
            domMounted: Boolean(host),
            preset: activePresetName,
            dirty,
            nodeCount: graph?.nodes?.length || 0,
            promptCount: graph?.promptNodes?.length || 0,
            edgeCount: graph?.edges?.length || 0,
            frameCount: studioState.frames.length,
            rerouteCount: studioState.reroutes.length,
            inspectedId,
            inspectorOpen: Boolean(inspectedId && ui && !ui.inspector.hidden),
            dryRunOpen: Boolean(ui && !ui.dryPanel.hidden),
            contextCoverage: graph?.contextCoverage || [],
            stats: graph?.stats || null,
            undoLen: undoStack.length,
            redoLen: redoStack.length,
        }),
    };
})();
