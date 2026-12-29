# Our fixture was tidier than GitHub

**Problem.** Code showed through the pinned rows on classic Files changed, while the sticky tests passed. The test CSS gave GitHub's toolbar a solid background and a fixed 60px height. On GitHub the toolbar has no background until it gets the class `is-stuck`, and its height changes.

**What worked.** We copied the sticky rules from GitHub's public stylesheets, faults included, and imitated the script that adds `is-stuck`. A new test painted every code line magenta and looked for magenta pixels in the pinned area. The next fix covered a page with no comments, which that test had missed.

**Do this.** Copy GitHub's CSS for whatever you are testing. If you write any by hand, say so in the fixture. Test the empty page too.

**Commits.** `abdec63`, `786e824`. The core-tests cleanup, `178c5d9`, later deleted these tests.
