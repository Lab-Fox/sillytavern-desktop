// tools/build-cm6.mjs — builds the lightweight lazy-loaded CodeMirror 6 bundle
// (page/vendor/cm6.js) from MIT-licensed @codemirror/* devDependencies ONLY.
// Zero runtime node_modules shipped; loaded on demand the first time an IDE opens.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_FILE = path.join(ROOT, 'page', 'vendor', 'cm6.js');

const ENTRY = `
import { EditorState, StateEffect, StateField, Compartment, RangeSetBuilder } from '@codemirror/state';
import {
    EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter,
    drawSelection, Decoration, ViewPlugin,
} from '@codemirror/view';
import {
    StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching,
    foldGutter, foldService, indentOnInput,
} from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { autocompletion, snippetCompletion } from '@codemirror/autocomplete';
import { linter, lintGutter, setDiagnostics } from '@codemirror/lint';
import { tags } from '@lezer/highlight';

window.__stDesktopCM6 = {
    EditorState, StateEffect, StateField, Compartment, RangeSetBuilder,
    EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter,
    drawSelection, Decoration, ViewPlugin,
    StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching,
    foldGutter, foldService, indentOnInput,
    defaultKeymap, history, historyKeymap, indentWithTab,
    autocompletion, snippetCompletion,
    linter, lintGutter, setDiagnostics,
    tags,
};
`;

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
await esbuild.build({
    stdin: {
        contents: ENTRY,
        resolveDir: ROOT,
        loader: 'js',
    },
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['chrome130'],
    outfile: OUT_FILE,
    legalComments: 'none',
    banner: {
        js: '/* CodeMirror 6 & Lezer bundle (MIT License) — built by tools/build-cm6.mjs */',
    },
});

const sizeKB = Math.round((fs.statSync(OUT_FILE).size / 1024) * 10) / 10;
console.log(`Built ${path.relative(ROOT, OUT_FILE)} (${sizeKB} KB)`);
