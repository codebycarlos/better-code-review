# Overview's tab strip does not mean you are on Overview

**Problem:** The extension stopped working on Files changed for people who had GitHub's Overview preview turned on.

**What we tried:** Detecting the layout from the preview's tab strip. With the preview on, that strip shows on every tab, so Files changed was treated as Overview.

**What worked:** Checking the address too. `/pull/<n>/files` and `/pull/<n>/changes` are never the Overview layout, whatever tabs are above them.

GitHub's previews are per person and can be mixed. Decide which page you are on before deciding which design it uses, and test Files changed with the preview both on and off.

**Commit:** f4c68be
