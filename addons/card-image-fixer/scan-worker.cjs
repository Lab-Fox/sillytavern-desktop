'use strict';

// Looks at the card pictures beside the app, not in it: decoding one takes up to
// half a second, and the app's main thread also moves the windows.

const { parentPort, workerData } = require('worker_threads');
const path = require('path');
const scanner = require('./scanner.cjs');

const { charsDir, files, placeholders } = workerData;
for (const { file, status } of files) parentPort.postMessage({ item: scanner.scanCardFile(path.join(charsDir, file), placeholders, { knownStatus: status || null }) });
parentPort.postMessage({ done: true });
