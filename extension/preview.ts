#!/usr/bin/env node
// Opens the extension and helper of this checkout in a browser of their own: npm run preview (in extension/) or node extension/preview.ts [url]
// The profile is kept, so GitHub asks for a sign-in only the first time. The installed extension is not touched.
// Saved reviews and comments are the real ones.
import type {} from 'node:os'; // makes this a module to tsc, so its names stay its own
const { spawn, execFileSync } = require('child_process') as typeof import('node:child_process');
const crypto = require('crypto') as typeof import('node:crypto');
const fs = require('fs') as typeof import('node:fs');
const os = require('os') as typeof import('node:os');
const path = require('path') as typeof import('node:path');

const HOST = 'com.better_code_review.helper';
const ROOT = path.join(__dirname, '..');
const PROFILE = path.join(os.homedir(), '.local', 'state', 'ai-pr-review', 'preview-profile');
const quote = (text: string) => "'" + text.replaceAll("'", "'\\''") + "'";

// Chrome itself ignores --load-extension, so this needs Chrome for Testing, which Playwright downloads.
function browser() {
  if (process.env.PRR_CHROME) return process.env.PRR_CHROME;
  const cache = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const builds = fs.existsSync(cache) ? fs.readdirSync(cache).filter((n) => /^chromium-\d+$/.test(n)) : [];
  builds.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const build of builds) {
    for (const cpu of ['chrome-mac-arm64', 'chrome-mac-x64', 'chrome-mac']) {
      for (const app of ['Google Chrome for Testing', 'Chromium']) {
        const file = path.join(cache, build, cpu, app + '.app', 'Contents', 'MacOS', app);
        if (fs.existsSync(file)) return file;
      }
    }
  }
  return null;
}

function extensionId() {
  const key = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8')).key;
  const hash = crypto.createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return hash.replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}

execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'build.mjs')], { stdio: 'inherit' }); // Chrome loads the built .js

const chrome = browser();
if (!chrome) {
  console.error('No Chrome for Testing was found. Install it with: npx playwright install chromium');
  process.exit(1);
}
const hosts = path.join(PROFILE, 'NativeMessagingHosts');
fs.mkdirSync(hosts, { recursive: true, mode: 0o700 });
// Chrome starts native hosts with a short PATH
const launcher = path.join(PROFILE, 'helper.sh');
fs.writeFileSync(launcher, '#!/bin/sh\nPATH=' + quote(process.env.PATH ?? '') + '\nexport PATH\nexec ' + quote(path.join(ROOT, 'node_modules', '.bin', 'bun')) + ' '
  + quote(path.join(ROOT, 'helper', 'main.ts')) + ' "$@"\n', { mode: 0o700 });
fs.writeFileSync(path.join(hosts, HOST + '.json'), JSON.stringify({
  name: HOST, description: 'Preview helper', path: launcher, type: 'stdio', allowed_origins: ['chrome-extension://' + extensionId() + '/']
}));
// Without --use-mock-keychain macOS asks for the keychain password and no page loads until it is answered. Cookies in this profile are not safely encrypted.
spawn(chrome, ['--user-data-dir=' + PROFILE, '--use-mock-keychain', '--no-first-run', '--disable-extensions-except=' + __dirname, '--load-extension=' + __dirname,
  process.argv[2] || 'https://github.com/pulls'], { detached: true, stdio: 'ignore' }).unref();
console.log('The preview is open. Close its window when you have finished.');
