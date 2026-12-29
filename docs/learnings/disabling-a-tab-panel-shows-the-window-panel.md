# Turning off a tab's side panel can reveal the window's panel

**Problem.** The side panel stayed open on the Preferences tab, where it isn't needed.

**What we tried.** The service worker called `sidePanel.setOptions({ tabId, enabled: false })` for that tab. This wasn't enough. When a tab's own panel is off, Chrome shows the window's panel instead.

**What worked.** We turned the panel off at window level by calling `setOptions({ enabled: false })` with no tab id. Every tab then needs its own panel, so the worker also sets one for tabs that are already open and for tabs Chrome replaces (`tabs.onReplaced`). The tour can still open a panel on Preferences, and it turns that panel off when it ends.

**Commits.** c4cb428, 92f050c
