# Code shows through GitHub's toolbar until GitHub calls it stuck

**Problem:** On classic Files changed, code showed above, between and below the pinned rows.

**What we tried:** Pinning our row below the toolbar and trimming the toolbar's padding. GitHub leaves the toolbar see-through until it marks it stuck, which can come late, and never pins file headers higher than 60px. We had made the toolbar shorter than that, which left a gap.

**What worked:** Making our row the toolbar's second line, keeping that toolbar solid all the time, and pinning headers at its measured foot. A follow-up did the same when our row was absent.

Our test pages had hidden the bug: they used an invented opaque 60px toolbar. Copy GitHub's real sticky rules into fixtures.

**Commits:** abdec63, 786e824
