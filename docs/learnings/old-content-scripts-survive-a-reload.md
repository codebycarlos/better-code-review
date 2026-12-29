# Old content scripts keep running after the extension reloads

**Problem.** Reloading or updating the extension doesn't remove its content script from open tabs. The old copy keeps running, but its `chrome.*` calls fail. Our scripts called `chrome.runtime.sendMessage` directly in many files, and each file handled the failure its own way.

**What we tried.** Some calls caught the error and returned a general "helper error". That blamed the helper for something it hadn't done.

**What worked.** One shared `send` function now checks whether the extension is gone, using `chrome.runtime.id` and `getManifest()`. If it is, cleanup runs once and the call never returns, so nothing waiting on it shows a false error. Storage writes check first too. The page stays quiet and asks for a refresh only when someone uses a control.

**Commits.** e0a6d65
