# Finished AI answers could vanish from session storage

**Problem.** The service worker kept AI answers in `chrome.storage.session` and deleted all but the newest ten. An answer could be deleted before any tab had read it. If the write failed, for example because storage was full, the copy in memory was deleted anyway. The person may have paid for that answer.

**What we tried.** We marked an answer as read once a tab had received it, and only read answers could be deleted. We also kept the copy in memory unless the write succeeded.

**What worked.** Those two changes, plus a limit on the other user of the same space. A cache of recent pull request reads had no limit, so it could fill the storage. It now keeps ten.

**Commits.** bd1af56, fedfc15
