// The one redraw loop: one observer on the page, one debounce, the navigation events, the off switch and the layout check.
(function (PRR) {
  'use strict';
  if (PRR.loop) return;
  const A = PRR.anchors, html = document.documentElement, gate = PRR.gate;
  const loop = (PRR.loop = { passes: [] });
  const ORDER = ['addressed', 'checks', 'check-notes', 'reviewers', 'submit', 'understand', 'walkthrough', 'rows'];
  const EVENTS = ['turbo:load', 'turbo:render', 'soft-nav:react-done', 'pjax:end', 'popstate'];
  const QUIET = {
    preview: ['preview-layout', 'GitHub\'s preview layout, where the Conversation tab is named Overview: nothing is drawn here'],
    unknown: ['unknown-layout', 'nothing on this pull request page was recognised: nothing is drawn here']
  };
  const LEFT = '[class^="prr-"], [class*=" prr-"], [id^="prr-"]';
  const MARKS = ['understand', 'checks', 'check-note', 'chip', 'probe', 'switch', 'ui', 'confirm'].map((name) => '[data-prr-' + name + ']').join(', ');
  const OWN = (loop.OWN = LEFT + ', ' + MARKS);
  const COMES_BACK = '.prr-label, .prr-addr-row, .prr-wt-host, .prr-rr-host';
  const watchers = [];
  let timer = 0, waiting = 0, since = 0, started = false;

  const ours = (loop.ours = (node) => (node.nodeType === 1 ? node.matches(OWN) : true));
  const comesBack = (node) => (node.nodeType === 1 ? node.matches(COMES_BACK) : false);
  loop.own = function (m) {
    const removed = Array.from(m.removedNodes);
    if (removed.some(comesBack)) return false;
    const target = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    const inside = target ? target.closest(OWN) !== null : false;
    if (inside) return true;
    return Array.from(m.addedNodes).every(ours) ? removed.every(ours) : false;
  };

  const place = (pass) => { const at = ORDER.indexOf(pass.name); return at < 0 ? ORDER.length : at; };
  loop.register = function (name, run, options) {
    const given = options || {};
    const pass = { name, run, surfaces: given.surfaces || [name], stamp: given.stamp || '', failed: '' };
    const old = loop.passes.findIndex((p) => p.name === name);
    if (old < 0) loop.passes.push(pass); else loop.passes[old] = pass;
    loop.passes.sort((a, b) => place(a) - place(b));
    if (started) loop.schedule();
    return pass;
  };
  loop.watch = (fn) => { watchers.push(fn); };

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

  async function settle(pass) {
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
    clearTimeout(timer);
    since = since || Date.now();
    timer = setTimeout(loop.now, Math.max(0, Math.min(PRR.config.debounceMs, since + 1000 - Date.now())));
  };

  loop.start = function () {
    if (started) return;
    started = true;
    new MutationObserver((muts) => {
      watchers.forEach((fn) => { try { fn(muts); } catch (e) { PRR.setState('pass-failed', 'watcher: ' + String(e).slice(0, 200)); } });
      if (!muts.every(loop.own)) loop.schedule();
    }).observe(document.body, { childList: true, subtree: true });
    EVENTS.forEach((name) => document.addEventListener(name, loop.schedule, true));
    ['hashchange', 'popstate'].forEach((name) => window.addEventListener(name, loop.schedule));
    loop.now();
  };
})(self.PRR);
