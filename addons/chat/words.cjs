// The chat's texts in the launcher's language. English text is the key; lang/<id>.json maps it. {name}: filled in.
// What is written to a model stays English.
'use strict';
const fs = require('fs');
const path = require('path');
let dict = {};
const tr = (key, vars) => String(dict[key] || key).replace(/\{(\w+)\}/g, (all, k) => (vars && k in vars ? String(vars[k]) : all));
function use(lang) {
    dict = {};
    if (/^[a-z]{2}(-[A-Z]{2})?$/.test(String(lang)) && lang !== 'en') try { dict = JSON.parse(fs.readFileSync(path.join(__dirname, 'lang', `${lang}.json`), 'utf8')); } catch { /* English */ }
    return dict;
}
module.exports = { tr, use };
