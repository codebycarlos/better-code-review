// The side panel: the pull request list
// It asks the helper only through the service worker, and review text reaches the page as text
(function () {
  'use strict';
  const C = self.PRR_CONTRACT;
  const PRR = self.PRR;
  const UI = (self.PRRUI = self.PRRUI || {});
  const PANEL_OP = 'panel.op';
  const WORDS = {
    'host-missing': 'The helper is not set up. Run ./install in the extension folder, then reload this extension on chrome://extensions.',
    'host-error': 'The helper did not answer. Reload the extension and try again.',
    'review-missing': 'The saved review is gone from the reviews folder.',
    github: 'GitHub could not be reached. Check that gh is signed in.',
    'not-allowed': 'The helper does not allow that from the side panel.'
  };
  const pinned = parseInt(new URLSearchParams(location.search).get('tab') || '', 10) || 0;
  const $ = (id) => document.getElementById(id);

  function words(reply) {
    const r = reply || {};
    return (r.state === 'protocol' ? C.protocolWords(r) : WORDS[r.state]) || PRR.clean(r.detail, 200) || 'Something went wrong. Try again.';
  }

  function send(message) {
    const failure = { v: C.version, ok: false, state: 'host-error', detail: 'The extension did not answer.' };
    return chrome.runtime.sendMessage(Object.assign({ v: C.version }, message)).then((r) => r || failure, () => failure);
  }

  // The tab this panel belongs to: the one the service worker named when it opened the panel, else the window's active tab
  async function currentTab() {
    try {
      if (pinned) return await chrome.tabs.get(pinned);
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0] || null;
    } catch (e) { return null; }
  }

  // Opens a pull request in the panel's tab, so the panel stays beside it
  async function open(url) {
    const tab = await currentTab();
    const id = tab ? tab.id : null;
    try {
      if (id != null) await chrome.tabs.update(id, { url, active: true });
      else await chrome.tabs.create({ url });
    } catch (e) { window.open(url, '_blank', 'noopener'); }
  }

  const currentUrl = async () => { const tab = await currentTab(); return (tab && tab.url) || ''; };
  // The card of the pull request in the tab says so, so the panel hears when the tab moves
  const onTab = (changed) => {
    if (!chrome.tabs || !chrome.tabs.onUpdated) return;
    chrome.tabs.onUpdated.addListener((_id, info) => { if (info.url) changed(); });
    chrome.tabs.onActivated.addListener(changed);
  };
  UI.reviews.mount($('reviews'), { words, open, currentUrl, onTab, call: (op, fields) => send({ type: PANEL_OP, op, fields }) });
})();
