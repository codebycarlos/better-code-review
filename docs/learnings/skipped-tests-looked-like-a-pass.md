# With no browser installed, the tests passed

**Problem.** Browser tests skip themselves when Playwright or Chromium is missing. Node's test runner exits with 0 when tests are skipped, so a machine with no browser reported success without opening a page.

**What worked.** `tests/browser/run-all.ts` now reads the counts as well as the exit code. The run fails if nothing passed or if any test was skipped, and it prints the reason, such as "no Chromium found".

**Do this.** Keep that check if you change the test runner. To try it, set `PRR_CHROME` to a path that does not exist and run the browser tests. They should fail. If you add a test that is meant to be skipped, allow that one by name.

**Commit.** `9317d4c`
