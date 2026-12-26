// The self-check stamp, and the `pending` self-check: GitHub draws Pending labels on the page and not one of them was read as a pending comment.
// Then the selectors in content/anchors/comments.js no longer fit the page. The loop switches the rows off and says so,
// where it would otherwise report "no-comments" and draw nothing.
interface PrrAnswered { surface: string; ok: boolean; status: string; reason: string }
interface PrrPass { count?: string }
interface Prr {
  pendingCheck?: () => PrrSelfCheck;
  selfcheck: { clear(): void; rows(kind: string): string[]; write(): void };
}
(function (PRR) {
  'use strict';
  if (PRR.pendingCheck) return;
  const C = PRR.anchors.comments;
  PRR.pendingCheck = function () {
    const labels = C.pendingLabels().length;
    // while a comment is edited, GitHub shows its text box in place of its text
    const pending = C.all().filter((c) => C.surface(c) !== 'panel' && (c.bodyEl || C.rawField(c)) && C.isPending(c)).length;
    return { surface: 'pending', ok: pending > 0 || labels === 0, checked: labels, labels, pending };
  };
  PRR.hooks.selfcheck.push(PRR.pendingCheck);

  // One answer for every surface, on <html data-prr-selfcheck> as JSON: ok, none-here or failed, with the reason in plain words.
  // ok says no surface failed. checked names the surfaces that found something to check, and verified is true only when one did and none failed.
  const html = document.documentElement;
  const FAILED = ['no-anchor', 'no-box', 'unverified', 'error'];
  const NONE = ['idle', 'loading', 'no-comments', 'empty', 'signed-out', 'no-review', 'no-coverage', 'none', 'none-skipped'];
  const THREW = /^\w*Error\b|"error"|is not loaded/;
  const OUTSIDE: PrrPass[] = [];
  let rows: { kind: string; surfaces: PrrAnswered[] } | null = null;

  const answer = (surface: string, status: string, reason: string): PrrAnswered => ({ surface, ok: status !== 'failed', status, reason });
  function statusOf(state: string, detail: string) {
    if (FAILED.includes(state)) return 'failed';
    if (['off', 'message'].includes(state)) return THREW.test(detail) ? 'failed' : 'none-here';
    return NONE.includes(state) ? 'none-here' : 'ok';
  }
  function fromStamp(pass: PrrPass) {
    const surface = pass.surfaces[0]!;
    if (pass.failed) return answer(surface, 'failed', 'its pass threw: ' + pass.failed);
    if (PRR.gate.closed) return answer(surface, 'none-here', PRR.gate.state ? PRR.gate.state : 'not started');
    const state = String(html.dataset[pass.stamp + 'State'] ?? '');
    const detail = String(html.dataset[pass.stamp + 'Detail'] ?? '');
    if (!state) return answer(surface, 'none-here', 'not on this page');
    const drawn = pass.count ? Number(html.dataset[pass.count]) : 1;
    const status = statusOf(state, detail);
    const nothing = status === 'ok' ? drawn === 0 : false;
    if (nothing) return answer(surface, 'none-here', state + ': none drawn on this page');
    return answer(surface, status, detail ? state + ': ' + detail.slice(0, 120) : state);
  }
  function fromHook(found: PrrSelfCheck): PrrAnswered {
    const status = found.ok ? (Number(found.checked) > 0 ? 'ok' : 'none-here') : 'failed';
    const counts = Object.keys(found).filter((key) => !['surface', 'ok'].includes(key)).map((key) => key + ' ' + found[key]).join(', ');
    return { ...found, status, reason: counts };
  }

  // The rows pass stamps no state of its own: its surfaces answer through the hooks. When it stopped before asking them (not a diff, no
  // review comment, still loading, the gate closed), each surface still gets its answer, none-here with the state the page is in, never ok.
  function unasked(pass: PrrPass) {
    const state = PRR.gate.closed ? (PRR.gate.state ? PRR.gate.state : 'not started') : String(html.dataset.prrState ?? '');
    const detail = PRR.gate.closed ? '' : String(html.dataset.prrDetail ?? '');
    const threw = pass.failed ? true : statusOf(state, detail) === 'failed';
    const reason = pass.failed ? 'its pass threw: ' + pass.failed : (detail && state ? state + ': ' + detail.slice(0, 120) : (state || 'not started'));
    return pass.surfaces.map((surface) => answer(surface, threw ? 'failed' : 'none-here', reason));
  }

  PRR.selfcheck = {
    clear() { rows = null; },
    // the surfaces the rows depend on: the names of those that failed switch the rows off
    rows(kind: string) {
      rows = { kind, surfaces: PRR.hooks.selfcheck.map((fn) => fromHook(fn())) };
      PRR.selfcheck.write();
      return rows.surfaces.filter((s) => !s.ok).map((s) => s.surface);
    },
    write() {
      const layout = PRR.gate.layout;
      const silent = [PRR.flag.on !== true, layout === 'none'].some(Boolean);
      if (silent) { delete html.dataset.prrSelfcheck; return; }
      const stamped = PRR.loop.passes.concat(OUTSIDE).filter((pass) => pass.stamp).map(fromStamp);
      const hooked = rows ? rows.surfaces : PRR.loop.passes.filter((pass) => !pass.stamp).flatMap(unasked);
      const surfaces = hooked.concat(stamped);
      const failed = surfaces.filter((s) => s.status === 'failed');
      const checked = surfaces.filter((s) => s.status === 'ok').map((s) => s.surface);
      const verified = failed.length ? false : checked.length > 0;
      html.dataset.prrSelfcheck = JSON.stringify({ ok: !failed.length, kind: rows ? rows.kind : PRR.anchors.pageKind(), layout, verified, checked, containers: C.all().length, surfaces });
    }
  };
})(self.PRR);
