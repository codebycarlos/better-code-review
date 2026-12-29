# Rollback restored only half of the install

**Problem.** `./install --rollback` put back the earlier extension but left the new helper in place. The two must speak the same protocol, so a rollback could leave them unable to talk. The installer also emptied the extension folder before copying into it, so a failed copy left it half written.

**What we tried.** The installer now keeps the old extension and its helper as a pair, and rollback restores the helper first. A retry after a failed install doesn't overwrite the saved pair. This missed one thing: AI agents connected to the helper weren't pointed back at the restored version.

**What worked.** Rollback now registers the agent tools again as well. Each copy is made beside the target and renamed into place, and the old folder goes back if the rename fails.

**Commits.** d9b60ec, 42e96c0
