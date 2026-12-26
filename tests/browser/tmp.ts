'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const made: string[] = [];

// a temp folder that is removed when the test process ends, pass or fail
function mk(prefix: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function sweep() {
  for (const dir of made.splice(0)) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* Chrome may still hold a file: the check in tests/helper/test-ext-temp.py reports it */ }
  }
}

process.on('exit', sweep);
module.exports = { mk, sweep };
