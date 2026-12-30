// Links to the issue forms on GitHub. A bug report carries the versions, and the names of the checks that failed. It never says which page.
declare var PRR_FEEDBACK: { idea(): string; bug(failed?: string[]): string };
(function () {
  'use strict';
  if (self.PRR_FEEDBACK) return;
  const NEW = 'https://github.com/codebycarlos/better-code-review/issues/new?template=';
  function details(failed?: string[]) {
    // a tab left behind by a reload of the extension can no longer ask
    let m: { version?: string } = {};
    try { m = chrome.runtime.getManifest(); } catch (e) { /* reported without the version */ }
    const agent = navigator.userAgent;
    const chromeVersion = (/Chrome\/(\d+)/.exec(agent) || [])[1] || 'unknown';
    const system = /Mac/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /CrOS/.test(agent) ? 'ChromeOS' : 'Linux';
    const lines = ['Better Code Review ' + m.version + ', Chrome ' + chromeVersion + ', ' + system];
    if (failed && failed.length) lines.push('Checks that failed: ' + failed.join(', '));
    return lines.join('\n');
  }
  self.PRR_FEEDBACK = {
    idea: () => NEW + 'feedback.yml',
    bug: (failed?: string[]) => NEW + 'bug.yml&details=' + encodeURIComponent(details(failed))
  };
  const bug = document.getElementById('report-bug') as HTMLAnchorElement | null;
  if (bug && location.protocol === 'chrome-extension:') bug.href = self.PRR_FEEDBACK.bug();
  // only a store install has update_url, and its id is the listing's id; others keep the store's front page
  const rate = document.getElementById('rate') as HTMLAnchorElement | null;
  if (rate && location.protocol === 'chrome-extension:' && 'update_url' in chrome.runtime.getManifest()) {
    rate.href = 'https://chromewebstore.google.com/detail/' + chrome.runtime.id + '/reviews';
  }
})();
