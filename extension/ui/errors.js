// The words for every failure the helper can answer with. ui/notice.js draws them.
(function () {
  'use strict';
  const UI = (self.PRRUI = self.PRRUI || {});
  if (UI.errors) return;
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

  UI.errors = { words };
})();
