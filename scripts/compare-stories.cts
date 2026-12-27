// Screenshots every story at a base ref and in the working tree, and writes one HTML sheet of the ones that changed.
// Usage: npm run compare [base ref, default main]. The sheet goes to the temporary folder, so it is never committed.
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const H = require('../tests/browser/harness.ts');

const ROOT = path.resolve(__dirname, '..');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

async function shots(dir: string, out: string, browser: any) {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: dir, stdio: 'pipe' });
  execFileSync(path.join(dir, 'node_modules', '.bin', 'storybook'), ['build', '--quiet', '-o', out], { cwd: dir, stdio: 'pipe' });
  const server = http.createServer((req: any, res: any) => {
    const file = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(out) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const ids = (Object.values(JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8')).entries) as { id: string; type: string }[])
    .filter((e) => e.type === 'story' && !e.id.startsWith('to-approve')).map((e) => e.id);
  const taken = new Map<string, Buffer>();
  const queue = [...ids];
  await Promise.all(Array.from({ length: 4 }, async () => {
    const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
    for (let id = queue.shift(); id; id = queue.shift()) {
      await page.goto('http://127.0.0.1:' + server.address().port + '/iframe.html?viewMode=story&id=' + id);
      await page.waitForFunction(() => document.getElementById('storybook-root')!.firstElementChild, undefined, { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(700);
      taken.set(id, await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' }));
    }
    await context.close();
  }));
  server.close();
  return taken;
}

// more than a few pixels, each more than faintly: the same page drawn twice differs a little in its smoothing
async function differs(page: any, a?: Buffer, b?: Buffer) {
  if (!a || !b) return true;
  if (a.equals(b)) return false;
  return page.evaluate(async (pair: string[]) => {
    const [x, y] = await Promise.all(pair.map(async (data) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      canvas.drawImage(image, 0, 0);
      return canvas.getImageData(0, 0, image.width, image.height);
    }));
    if (x!.width !== y!.width || x!.height !== y!.height) return true;
    let off = 0;
    for (let i = 0; i < x!.data.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(x!.data[i + c]! - y!.data[i + c]!) > 24)) off += 1;
    return off > 8;
  }, [a.toString('base64'), b.toString('base64')]);
}

async function main(base: string) {
  if (H.skip) throw new Error(H.skip);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'prr-compare-'));
  const old = path.join(work, 'base');
  fs.mkdirSync(old);
  execFileSync('git', ['archive', '-o', path.join(work, 'base.tar'), base], { cwd: ROOT });
  execFileSync('tar', ['-xf', path.join(work, 'base.tar'), '-C', old]);
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(old, 'node_modules'));
  const browser = await H.playwright.chromium.launch({ executablePath: H.chromePath, headless: true });
  const before = await shots(old, path.join(work, 'before'), browser);
  const after = await shots(ROOT, path.join(work, 'after'), browser);
  const judge = await browser.newPage();
  const changed: string[] = [];
  for (const id of [...new Set([...before.keys(), ...after.keys()])].sort()) if (await differs(judge, before.get(id), after.get(id))) changed.push(id);
  await browser.close();
  const image = (png?: Buffer) => (png ? '<img src="data:image/png;base64,' + png.toString('base64') + '">' : '<p>no such story</p>');
  const sheet = path.join(work, 'sheet.html');
  fs.writeFileSync(sheet, '<!doctype html><meta charset="utf-8"><title>Changed stories</title><style>body{font:14px sans-serif}div{display:flex;gap:16px;align-items:flex-start}img{width:49%;border:1px solid #888}</style>'
    + '<h1>' + changed.length + ' changed stories, before and after</h1>' + changed.map((id) => '<h2>' + id + '</h2><div>' + image(before.get(id)) + image(after.get(id)) + '</div>').join(''));
  console.log(changed.concat(changed.length + ' of ' + after.size + ' stories changed', sheet).join('\n'));
}

main(process.argv[2] || 'main').catch((e: Error) => { console.error(e.message); process.exit(1); });
