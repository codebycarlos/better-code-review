# The flaky menu test had found a real bug

**Problem.** A test opened the Copy prompt menu and clicked an item. Sometimes the menu closed first, so the test was changed to keep reopening it until a click worked.

Users had the same problem. Each comment block was redrawn when its signature changed, and the signature included the pull request's latest commit. That arrived from the helper after the first draw, so every block was redrawn and any open menu closed.

**What worked.** The commit came out of the signature and the retry came out of the test. A new test delays the helper's answer by two seconds and checks that the menu is still open.

**Do this.** Before adding a retry, ask whether a person could hit the same thing. Delay the slow answer on purpose to make the failure happen every time.

**Commit.** `48751ec`
