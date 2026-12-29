# A message to "the side panel" can reach the wrong one

**Problem.** The first press of Replay tour in Preferences could do nothing. Chrome can have several side panels loaded at once. The button wrote `due` to `chrome.storage.local`, and a panel in another tab or window took it while the panel beside Preferences was still loading.

**What we tried.** We put the tab's id and a time in the request, so only that tab's panel answers. That left a gap: the service worker could still give the tab a new panel path and replace the panel during the tour.

**What worked.** The button also calls `sidePanel.setOptions` with the tab's own path just before `sidePanel.open`. It doesn't await `setOptions`, because Chrome opens a panel only while it is handling the press. Requests older than a minute are ignored, since Chrome reuses tab ids.

**Commits.** a9a873d, bddec59
