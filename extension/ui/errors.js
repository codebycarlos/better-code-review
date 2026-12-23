(function () {
  'use strict';
  const UI = (self.PRRUI = self.PRRUI || {});
  if (UI.errors) return;
  const ATTENTION = 'var(--fgColor-attention,#9a6700)';
  const CSS = [
    '.prr-error{display:flex;align-items:flex-start;gap:8px;margin:0 0 8px;font-size:12px;line-height:20px;color:' + ATTENTION + '}',
    '.prr-error[hidden]{display:none}',
    '.prr-error-icon{flex:none;display:inline-flex;align-items:center;height:20px;margin-top:2px}',
    '.prr-error-text{flex:1 1 auto;min-width:0;margin:2px 0 0;overflow-wrap:anywhere}',
    '.prr-error-dismiss{flex:none;appearance:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:24px;margin:0;padding:0;border:0;border-radius:6px;background:transparent;color:var(--fgColor-muted,#59636e);cursor:pointer}',
    '.prr-error-dismiss:hover{background:var(--control-transparent-bgColor-hover,#818b981a)}',
    '.prr-error-dismiss:active{background:var(--control-transparent-bgColor-active,#818b9833)}',
    '.prr-error-dismiss:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:-2px}',
    '.prr-icon{display:block;fill:currentColor}',
    '@media (forced-colors:active){.prr-error{color:CanvasText}.prr-error-dismiss{color:ButtonText;border:1px solid ButtonText}}'
  ].join('');

  const UNKNOWN = 'Could not do that. Reload the page and try again.';
  const RELOADED = 'Reload this page to finish the update.';
  const SWITCHED_OFF = 'Review pull requests is switched off. Switch it on from the toolbar icon.';
  const VERSIONS = 'The extension and its helper are different versions. Run ./install in the extension folder, then reload this extension on chrome://extensions.';
  const NO_CLONE = 'No local clone of this repository was found on this computer.';
  const HELPER_NO_CLONE = /^No local clone of \S+ was found on this computer\.$/;
  const CLONE_FIX = 'Clone it, or set your code folder in Preferences.';
  const WORDS = {
    'host-missing': 'The helper is not installed. Run ./install in the extension folder.',
    'host-error': 'The helper did not answer. Reload the page and try again.',
    'no-review': 'No saved review was found for this pull request. Reload the page.',
    'review-missing': 'That review is no longer saved. Reload the page to load the newest one.',
    'review-unreadable': 'The saved review could not be read. Run the review again.',
    'finding-missing': 'The saved review no longer has this finding. Reload the page.',
    'no-place': 'This finding names no file or line, so there is nothing to open. Read it in the review.',
    'refused': 'GitHub refused that. Check that the pull request is still open, then try again.',
    'head-moved': 'The pull request has new commits since the review. Run the review again.',
    'github': 'GitHub did not answer. Check your connection and try again.',
    'outside-checkout': 'That file is outside your local clone, so it was not opened. Open it by hand.',
    'no-file': 'That file is not in your local clone. Check out the pull request\'s branch and try again.',
    'editor-missing': 'Your editor could not start. Change Editor in Preferences.',
    'bad-message': UNKNOWN,
    'bad-op': UNKNOWN
  };
  const shared = self.PRR || {};
  const plain = (text, max) => String(text == null ? '' : text).slice(0, max).trim();
  const clean = shared.clean || plain;

  function words(reply) {
    const given = reply || {};
    const state = typeof given.state === 'string' ? given.state : '';
    const detail = clean(given.detail, 200);
    if (state === 'protocol') {
      const contract = shared.contract || {};
      return contract.protocolWords ? contract.protocolWords(given) : VERSIONS;
    }
    if (state === 'not-allowed') return /switched off/i.test(detail) ? SWITCHED_OFF : UNKNOWN;
    if (state === 'no-checkout') return (HELPER_NO_CLONE.test(detail) ? detail : NO_CLONE) + ' ' + CLONE_FIX;
    const reloaded = state === 'host-error' && /extension was reloaded/i.test(detail);
    if (reloaded) return RELOADED;
    const namesEditor = state === 'editor-missing' && detail !== '';
    if (namesEditor) return detail;
    return Object.prototype.hasOwnProperty.call(WORDS, state) ? WORDS[state] : UNKNOWN;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    alert: 'M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
    x: 'M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z'
  };
  function icon(name) {
    if (!ICONS[name]) return null;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'prr-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
  }

  function build(on) {
    const handlers = on || {};
    const canDismiss = typeof handlers.dismiss === 'function';
    const root = document.createElement('div');
    root.className = 'prr-error';
    root.hidden = true;
    const mark = document.createElement('span');
    mark.className = 'prr-error-icon';
    mark.appendChild(icon('alert'));
    const text = document.createElement('p');
    text.className = 'prr-error-text';
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'prr-error-dismiss';
    dismiss.setAttribute('aria-label', 'Dismiss message');
    dismiss.appendChild(icon('x'));
    dismiss.addEventListener('click', (e) => {
      const real = e.isTrusted && canDismiss;
      if (real) handlers.dismiss(e);
    });
    root.append(mark, text, dismiss);
    return {
      root,
      dismiss,
      text: () => text.textContent,
      show: (value) => { text.textContent = value; root.hidden = !value; },
      clear: () => { text.textContent = ''; root.hidden = true; }
    };
  }

  UI.errors = { css: CSS, UNKNOWN, words, icon, build };
})();
