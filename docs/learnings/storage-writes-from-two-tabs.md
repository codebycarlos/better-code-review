# Two tabs could overwrite each other's drafts

**Problem.** Notes and reply drafts live in `chrome.storage.local`, which every tab shares. The last tab to save won. Sending a reply in one tab could also delete a newer draft written in another.

**What we tried.** Each save now sends the text it started from. If the stored text is different, the save is refused and the newer text is returned. The draft box then joined both versions. That caused a new bug: merging again repeated paragraphs, and some saves gave a false "changed in another tab" warning.

**What worked.** The merge now compares both versions with the text they started from, paragraph by paragraph, and adds only what each side changed. The page also notes the stored draft when it leaves AI text in the box, so its own save isn't mistaken for another tab's.

**Commits.** bd1af56, 0240e58
