// The words for every failure the helper can answer with. ui/notice.js draws them.
interface PrrReply { state?: unknown; detail?: unknown }
interface PrrErrors {
  words(reply?: PrrReply | null): string;
  inPreferences(state?: unknown): boolean;
  section(state?: unknown): string;
  link(root: Element, text: string): void;
}
interface PrrUi { errors: PrrErrors }

(function () {
  'use strict';
  const UI = (self.PRRUI = self.PRRUI || {});
  if (UI.errors) return;
  const UNKNOWN = 'Could not do that. Reload the page and try again.';
  const GUIDE = 'https://github.com/codebycarlos/better-code-review/blob/main/docs/guides/getting-started.md';
  const RELOADED = 'Reload this page to finish the update.';
  const SWITCHED_OFF = 'Better Code Review is switched off. Switch it on from the toolbar icon.';
  const OTHER_COPY = 'The helper is set up for a different copy of this extension. Preferences, under Helper, has the steps.';
  const VERSIONS = 'This needs a newer helper. To update it, open Preferences, then Helper.';
  const WORDS: Record<string, string> = {
    'host-missing': 'This needs the helper, an optional extra. Preferences, under Helper, says how to set it up.',
    'host-error': 'The helper did not answer. Reload the page and try again.',
    'no-review': 'No saved review was found for this pull request. Reload the page.',
    'review-missing': 'That review is no longer saved. Reload the page to load the newest one.',
    'review-unreadable': 'The saved review could not be read. Run the review again.',
    'finding-missing': 'The saved review no longer has this AI comment. Reload the page.',
    'no-place': 'This AI comment names no file or line, so there is nothing to open. Read it in the review.',
    'refused': 'GitHub refused that. Check that the pull request is still open, then try again.',
    'head-moved': 'The pull request has new commits since the review. Run the review again.',
    'github': 'GitHub did not answer. Check your connection and try again.',
    'storage-full': 'Your drafts have used all the space the extension has. Remove some drafts, or delete your data in Preferences.',
    'storage': 'Your browser could not save that. Reload the page and try again.',
    'bad-message': UNKNOWN,
    'bad-op': UNKNOWN
  };
  // what only Preferences can put right
  const IN_PREFERENCES = ['none', 'no-clone', 'no-command', 'permission', 'missing', 'version', 'off', 'setup', 'unsupported'];
  const inPreferences = (state?: unknown) => IN_PREFERENCES.includes(String(state));
  // and the heading there that it is under
  const section = (state?: unknown) => (state === 'no-clone' ? 'h-folder' : state === 'host-missing' ? 'h-helper' : 'h-ai');
  // a connected AI's failure comes with its own sentence
  const PROVIDERS = ['none', 'permission', 'missing', 'version', 'off', 'setup', 'unsupported', 'failed', 'timeout', 'crash', 'form'];
  const shared = self.PRR || {};
  const plain = (text: unknown, max: number) => String(text == null ? '' : text).slice(0, max).trim();
  const clean = shared.clean || plain;

  function words(reply?: PrrReply | null): string {
    const given: PrrReply = reply || {};
    const state = typeof given.state === 'string' ? given.state : '';
    const detail = clean(given.detail, 200);
    if (state === 'protocol') {
      const contract = shared.contract || {};
      return contract.protocolWords ? (contract.protocolWords as (given: unknown) => string)(given) : VERSIONS;
    }
    if (detail && PROVIDERS.includes(state)) return detail;
    if (state === 'not-allowed') return /switched off/i.test(detail) ? SWITCHED_OFF : UNKNOWN;
    if (state === 'host-missing' && /forbidden/i.test(detail)) return OTHER_COPY;
    const reloaded = state === 'host-error' && /extension was reloaded/i.test(detail);
    if (reloaded) return RELOADED;
    return Object.prototype.hasOwnProperty.call(WORDS, state) ? WORDS[state] : UNKNOWN;
  }

  // gives a message that says to reload a button that does it, and links the setup guide where the words name it
  function link(root: Element, text: string) {
    const said = root.matches('p') ? root : root.querySelector('p');
    if (said && /\breload (the|this) page\b/i.test(text) && !root.querySelector('button:not(.prr-dismiss)')) {
      const reload = UI.kit.button('Reload page', null, 'small');
      reload.addEventListener('click', () => location.reload());
      if (said === root) said.append(' ', reload);
      else said.after(reload);
    }
    if (!/setup guide/i.test(text)) return;
    const at = root.matches('p') ? root : root.querySelector('p');
    if (at) at.append(' ', UI.kit.el('a', { href: GUIDE, target: '_blank', rel: 'noopener noreferrer' }, 'Open the setup guide'));
  }

  UI.errors = { words, inPreferences, section, link };
})();
