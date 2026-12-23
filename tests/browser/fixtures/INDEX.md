# Fixtures

Only a `capture` row proves that a selector fits the page GitHub draws. `tests/browser/coverage.spec.js` reads this table and runs the anchors against each capture on the surfaces its row claims.

| Kind | What it is |
|---|---|
| `capture` | Written by `tests/browser/capture.js` from the live page, signed in. The file starts with a header that names the tool, and `tests/browser/capture.spec.js` fails when the body was edited afterwards. |
| `reduced` | Real markup, copied and shortened by hand. It never counts as coverage |
| `synthetic` | Written by hand. It never counts as coverage |

Each URL path has the repository and the pull request number replaced.

## Captures

None yet. Capture public pages only.

| File | Kind | Date | URL path | Layout | Surfaces claimed |
|---|---|---|---|---|---|

## Reduced and synthetic

| File | Kind | Date | URL path | Layout | Surfaces claimed |
|---|---|---|---|---|---|
| `react-pending-real.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `react-menu-files.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `react-files.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `react-submit-dialog.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `react-inline-reply.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `submit-dialog.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `classic-files-pending.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | - |
| `classic-files-header.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | - |
| `classic-menu-open.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | - |
| `classic-submit-dialog.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | - |
| `classic-menu-conversation.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1` | classic | - |
| `real-conversation.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1` | classic | - |
| `classic-checks.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/checks` | classic | - |
| `checks-page.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/checks` | classic | - |
| `checks-jobs.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/checks` | classic | - |
| `preview-conversation.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1` | preview | - |
| `classic-conversation.html` | synthetic | 20 Dec 2026 | `/owner/repo/pull/1` | classic | - |
| `react-changes.html` | synthetic | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `walkthrough-conversation.html` | synthetic | 20 Dec 2026 | `/owner/repo/pull/1` | classic | - |
| `files-host.py` | synthetic | 20 Dec 2026 | - | - | - |

## Add a capture

`tests/browser/LIVE-CHECK.md` gives the steps. Add the row here with the surfaces the page shows, then run `node --test tests/browser/coverage.spec.js`.
