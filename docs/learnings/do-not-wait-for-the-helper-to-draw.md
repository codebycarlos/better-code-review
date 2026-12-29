# The page waited up to 18 seconds for the helper

**Problem.** Nothing appeared on a pull request until the helper had returned the comments and the saved review. The first draw took 5 to 18 seconds.

**What we tried.** We drew straight away from the last read, which the service worker keeps in `chrome.storage.session`, or from the comments already on the page. The real data fills in when it arrives, and the saved review no longer holds up the comments. Comments read from the page without GitHub's full id were left out, because a note saved on one could not be found again.

**What worked.** The early draw stayed, with a limit added later. The cache kept every pull request visited and took space that AI answers needed, so it now keeps the latest ten.

**Commits.** 2608fc0, fedfc15
