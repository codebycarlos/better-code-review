# Learnings

## Drawing on GitHub

- [The background you see may belong to another element](background-colour-is-painted-elsewhere.md)
- [After every wait, check you are still on the same pull request](check-the-page-after-every-wait.md)
- [Find GitHub's whole button row, not the box round two buttons](find-the-whole-button-row.md)
- [Keep room for your UI while the page loads](keep-room-on-reload.md)
- [Move your injected UI before the browser paints](move-injected-ui-before-paint.md)
- [Use one sticky row, not two that swap](one-sticky-row-not-two.md)
- [Overview's tab strip does not mean you are on Overview](overview-tabs-do-not-mean-overview-page.md)
- [Code shows through GitHub's toolbar until GitHub calls it stuck](pinned-rows-let-code-show-through.md)
- [On Overview, the reply box is outside the thread](reply-box-is-outside-the-thread.md)
- [Small inefficiencies add up on large pull requests](small-inefficiencies-on-large-pages.md)
- [A sticky row stops where its parent ends](sticky-stops-at-its-parent.md)
- [Tooltips under sticky bars need the top layer](tooltips-need-the-top-layer.md)
- [We moved GitHub's button, then put it back](leave-githubs-buttons-where-they-are.md)

## Chrome, the helper and GitHub's data

- [We guessed an undocumented GitHub answer, and the stubs agreed](guessed-undocumented-github-answers.md)
- [Turning off a tab's side panel can reveal the window's panel](disabling-a-tab-panel-shows-the-window-panel.md)
- [The page waited up to 18 seconds for the helper](do-not-wait-for-the-helper-to-draw.md)
- [Old content scripts keep running after the extension reloads](old-content-scripts-survive-a-reload.md)
- [Rollback restored only half of the install](roll-back-the-extension-and-helper-together.md)
- [The extension and the helper update at different times](say-which-side-is-out-of-date.md)
- [Finished AI answers could vanish from session storage](session-storage-can-drop-paid-answers.md)
- [A message to "the side panel" can reach the wrong one](side-panel-requests-need-a-tab.md)
- [Stopping a review left some of its processes running](stopping-a-review-must-stop-its-children.md)
- [Two tabs could overwrite each other's drafts](storage-writes-from-two-tabs.md)
- [Removing a feature leaves its data behind](removing-a-feature-leaves-data-behind.md)

## Testing

- [A fake clock still needs real frames](fake-clock-still-needs-real-frames.md)
- [Our fixture was tidier than GitHub](fixtures-hid-a-see-through-toolbar.md)
- [The reaction row's label was longer on GitHub](fixture-label-was-shorter-than-githubs.md)
- [The flaky menu test had found a real bug](flaky-menu-test-was-a-real-bug.md)
- [With no browser installed, the tests passed](skipped-tests-looked-like-a-pass.md)
- [Wait for the thing you are about to check](wait-for-the-thing-you-check.md)
