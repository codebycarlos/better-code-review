# Removing a feature leaves its data behind

**Problem.** Private notes were removed because the AI buttons covered the same need. Saved notes stayed in browser storage, hidden, and the changelog told people they were still in their exports. Minutes later another commit removed export. Anyone with old notes can no longer see or save them, only delete everything.

The walkthrough left saved data in the same way. Less than two hours before it went, we were still changing its settings. The commit does not say why, so nobody can learn from the decision.

**Do this.** Decide what happens to saved data in the commit that removes the feature: show it once, export it or delete it. Check that later removals don't break that promise. Write the reason in the commit message.

**Commits.** `cca2137`, `8b1ad35`, `648bb99`, `ae13682`
