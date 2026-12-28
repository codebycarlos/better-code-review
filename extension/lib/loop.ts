// The one redraw loop: one observer on the page, one debounce, the navigation events, the off switch and the layout check.
interface PrrPass { name: string; run: () => unknown; surfaces: string[]; stamp: string; failed: string }
interface PrrPassOptions { surfaces?: string[]; stamp?: string }
interface PrrLoop {
  passes: PrrPass[];
  OWN: string;
  ours(node: Node): boolean;
  own(m: MutationRecord): boolean;
  register(name: string, run: () => unknown, options?: PrrPassOptions): PrrPass;
  watch(fn: (muts: MutationRecord[]) => void): void;
  now(): Promise<void>;
  schedule(): void;
  start(): void;
}
interface Prr { loop: PrrLoop }
(function (PRR: Prr) {
  'use strict';
  if (PRR.loop) return;
  const A = PRR.anchors, html = document.documentElement, gate = PRR.gate;
  const loop = (PRR.loop = { passes: [] } as unknown as PrrLoop);
  const ORDER = ['addressed', 'checks', 'check-notes', 'reviewers', 'submit', 'understand', 'rows'];
  const EVENTS = ['turbo:load', 'turbo:render', 'soft-nav:react-done', 'pjax:end', 'popstate'];
  const QUIET: Record<string, [string, string] | undefined> = {
    unknown: ['unknown-layout', 'nothing on this pull request page was recognised: nothing is drawn here']
  };
  const LEFT = '[class^="prr-"], [class*=" prr-"], [id^="prr-"]';
  const MARKS = ['understand', 'checks', 'check-note', 'chip', 'probe', 'switch', 'ui', 'confirm'].map((name) => '[data-prr-' + name + ']').join(', ');
  const OWN = (loop.OWN = LEFT + ', ' + MARKS);
  const COMES_BACK = '.prr-label, .prr-rr-host';
  const watchers: ((muts: MutationRecord[]) => void)[] = [];
  let timer: number | ReturnType<typeof setTimeout> = 0, waiting: number | ReturnType<typeof setTimeout> = 0, since = 0, started = false;

  const ours = (loop.ours = (node: Node) => (node.nodeType === 1 ? (node as Element).matches(OWN) : true));
  const comesBack = (node: Node) => (node.nodeType === 1 ? (node as Element).matches(COMES_BACK) : false);
  // Whatever goes in the page's <head>, our own offsets among it, draws nothing of ours again
  loop.own = function (m: MutationRecord) {
    if (document.head && document.head.contains(m.target)) return true;
    const removed = Array.from(m.removedNodes);
    if (removed.some(comesBack)) return false;
    const target = m.target.nodeType === 1 ? m.target as Element : m.target.parentElement;
    const inside = target ? target.closest(OWN) !== null : false;
    if (inside) return true;
    return Array.from(m.addedNodes).every(ours) ? removed.every(ours) : false;
  };

  const place = (pass: PrrPass) => { const at = ORDER.indexOf(pass.name); return at < 0 ? ORDER.length : at; };
  loop.register = function (name: string, run: () => unknown, options?: PrrPassOptions) {
    const given: PrrPassOptions = options || {};
    const pass = { name, run, surfaces: given.surfaces || [name], stamp: given.stamp || '', failed: '' };
    const old = loop.passes.findIndex((p) => p.name === name);
    if (old < 0) loop.passes.push(pass); else loop.passes[old] = pass;
    loop.passes.sort((a, b) => place(a) - place(b));
    if (started) loop.schedule();
    return pass;
  };
  loop.watch = (fn: (muts: MutationRecord[]) => void) => { watchers.push(fn); };

  function read() {
    const was = gate.closed;
    const layout = A.layout.kind();
    const off = PRR.flag.on !== true;
    const quiet = QUIET[layout] || null;
    const said = quiet || ['', ''];
    gate.layout = layout;
    gate.closed = off ? true : quiet !== null;
    gate.state = off ? (PRR.flag.on === false ? 'off' : '') : said[0];
    gate.detail = off ? 'switched off from the toolbar icon' : said[1];
    return was !== gate.closed;
  }

  async function settle(pass: PrrPass) {
    try { await pass.run(); pass.failed = ''; } catch (e) { pass.failed = String(e).slice(0, 200); }
  }

  function finish() {
    if (gate.closed) {
      document.querySelectorAll(LEFT).forEach((node) => node.remove());
      ['prrDecorated', 'prrReview'].forEach((name) => { delete html.dataset[name]; });
      if (gate.state) PRR.setState(gate.state, gate.detail);
    }
    const failed = loop.passes.filter((p) => p.failed);
    if (failed.length) PRR.setState('pass-failed', failed.map((p) => p.name + ': ' + p.failed).join('; ').slice(0, 300));
    if (PRR.selfcheck) PRR.selfcheck.write();
  }

  loop.now = async function () {
    if (self.PRR_SWITCH?.gone()) return;
    clearTimeout(timer);
    timer = 0;
    since = 0;
    const moved = read();
    if (gate.layout === 'none') delete html.dataset.prrLayout; else html.dataset.prrLayout = gate.layout;
    clearTimeout(waiting);
    if (gate.layout === 'loading') waiting = setTimeout(loop.schedule, A.layout.left() + 50);
    const runs = loop.passes.map(settle);
    if (moved) PRR.wake();
    await Promise.all(runs);
    finish();
  };
  // the debounce never puts a change off for more than a second, so a page that keeps changing is still drawn
  loop.schedule = function () {
    if (self.PRR_SWITCH?.gone()) return;
    clearTimeout(timer);
    since = since || Date.now();
    timer = setTimeout(loop.now, Math.max(0, Math.min(PRR.config.debounceMs, since + 1000 - Date.now())));
  };

  loop.start = function () {
    if (started) return;
    started = true;
    const page = new MutationObserver((muts) => {
      if (self.PRR_SWITCH?.gone()) return;
      watchers.forEach((fn) => { try { fn(muts); } catch (e) { PRR.setState('pass-failed', 'watcher: ' + String(e).slice(0, 200)); } });
      if (!muts.every(loop.own)) loop.schedule();
    });
    // the root, not <body>: GitHub may put a new body in its place
    page.observe(html, { childList: true, subtree: true });
    // left behind by a reload of the extension: what is drawn stays, and nothing more is drawn or read
    self.PRR_SWITCH?.onGone(() => {
      page.disconnect();
      clearTimeout(timer);
      clearTimeout(waiting);
      EVENTS.forEach((name) => document.removeEventListener(name, loop.schedule, true));
      ['hashchange', 'popstate'].forEach((name) => window.removeEventListener(name, loop.schedule));
    });
    EVENTS.forEach((name) => document.addEventListener(name, loop.schedule, true));
    ['hashchange', 'popstate'].forEach((name) => window.addEventListener(name, loop.schedule));
    loop.now();
  };
})(self.PRR);
