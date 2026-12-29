# Wait for the thing you are about to check

**Problem.** Five tests depended on timing:

- Two waited for the page to be marked "decorated", then counted comment blocks. The blocks wait for the helper, so they can arrive later.
- One looked for "Drafting 3 replies" by its text. The screen reader announcer repeats those words a moment later, so the text matched twice.
- Two slept for half a second and hoped a script had set its signal handler.

**What worked.** Both counting tests now wait for the block itself, and the third looks for the paragraph. Each script writes a file when it is ready, and its test waits for that file.

**Do this.** Wait for the exact element or file the next line uses. Avoid fixed sleeps, and remember that announcers repeat visible text.

**Commits.** `c86b14d`, `5e9a7d1`, `693dd8f`, `0e06eaa`, `d14280d`
