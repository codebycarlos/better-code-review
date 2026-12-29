# Stopping a review left some of its processes running

**Problem.** The helper starts a command that can start others. Stop listed the child processes once, then signalled that list. It missed processes that started later and ones whose parent had already exited.

**What we tried.** Stop now looks again every tenth of a second. It follows process groups as well as parents, and remembers what it has seen. It checks each process's start time, because the system reuses process ids. After ten seconds it force-kills what is left.

**What worked.** That fixed Stop and timeouts, but a review that finished normally could still leave processes behind. The same cleanup now runs after a normal finish too. The installer uses the same start-time check, so a reused id no longer looks like a running review.

**Commits.** dc434be, d9b60ec
