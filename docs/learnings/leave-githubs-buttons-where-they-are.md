# We moved GitHub's button, then put it back

**Problem.** To tidy the toolbar, we hid GitHub's **Review in codespace** button and offered it in our own **Review tools** menu. This was on by default. It needed a preference, code to find the button in each layout, and a rule to stop it flashing as the page loaded.

Two days later we removed the Review tools menu and put each action beside the thing it acts on. The codespace button went back to its usual place and that code was deleted. We then needed one more fix, because our buttons were drawn between it and GitHub's review button.

**Do this.** Leave GitHub's controls where people expect them and fit ours around them. Before adding a general menu, try putting each action next to what it changes.

**Commits.** `70249d8`, `228d293`, `a1010cd`
