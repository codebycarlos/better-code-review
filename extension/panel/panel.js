// The side panel: the pull requests with something unfinished, read from this browser's storage.
(function () {
  'use strict';
  const UI = self.PRRUI;
  const pinned = parseInt(new URLSearchParams(location.search).get('tab') || '', 10) || 0;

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
  const SEEN = self.PRR_SEEN;
  UI.reviews.mount(document.getElementById('reviews'), {
    open, currentUrl, onTab,
    load: async () => SEEN.list(await chrome.storage.local.get(null)),
    remove: (card) => SEEN.remove(card),
    watch: (changed) => chrome.storage.onChanged.addListener((_changes, area) => { if (area === 'local') changed(); })
  });
})();
