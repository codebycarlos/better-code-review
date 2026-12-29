# After every wait, check you are still on the same pull request

**Problem:** GitHub changes page without a reload, so our script keeps running. A late answer could show one pull request's AI review on another, and bulk jobs carried on after you had left.

**What we tried:** Guarding the main read of comments. The slower jobs around it, such as loading reviews, drafting and deleting, had no guard.

**What worked:** Keeping the pull request a job started on, and comparing it with the open one after each `await` and before each batch. If they differ, the job stops and says nothing.

Do not reset too eagerly either. Commits and Checks belong to the same pull request, so keep the reader's choices when they visit those tabs.

**Commits:** 9dcb384, c27eb5e
