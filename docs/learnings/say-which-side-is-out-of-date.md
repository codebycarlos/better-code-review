# The extension and the helper update at different times

**Problem.** The Chrome Web Store updates the extension by itself, but people update the local helper by hand. When their protocol versions differed, both sides told people to update the helper. That was wrong when the helper was newer.

**What we tried.** We compared the two numbers and named the side to update. For an old extension, the message said to turn on Developer mode and press Update. Later it became "Restart Chrome".

**What worked.** The extension also has an `oldest` version it still speaks. If the helper refuses a message and names a version in that range, the extension sends the message again in that version. A release that raises the version must leave `oldest` one behind. The helper also skips settings it doesn't know and names them instead of rejecting the whole write.

**Commits.** 059a44d, 878f78e
