# We guessed an undocumented GitHub answer, and the stubs agreed

**Problem:** The side panel's inbox reads a JSON address GitHub does not document. The first version guessed where the list and the author's name were, and most category names. The stubs used the same guesses, so the tests agreed with the code. One unknown category dropped the whole section.

**What we tried:** Matching a real signed-in answer: the rows are in `payload.pullsInboxSurfaceContentRoute.results`, the name in `author.displayLogin`, and unknown categories show without a label. Two category names were still guesses, and only the first page was read.

**What worked:** Taking the names from the scripts GitHub's page loads, such as `CI_FAILING`. The panel now reads up to four pages and records when rows are missing.

**Do this:** Read a real answer before writing the parser. Give stubs its structure, with invented values. Mark anything unseen as a guess. If the shape changes, say "could not read", never show an empty list.

**Commits:** 84f8734, 6acc44a, ca02ecc
