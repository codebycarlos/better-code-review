// The tour's own tab: Done and Skip close it.
(function () {
  'use strict';
  const close = async () => {
    const tab = await chrome.tabs.getCurrent();
    if (tab && tab.id != null) await chrome.tabs.remove(tab.id);
  };
  self.PRRUI.tour.mount(document.getElementById('tour')!, { end: close });
})();
