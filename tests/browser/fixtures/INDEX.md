# Fixtures

Only a `capture` row proves that a selector fits the page GitHub draws. `tests/browser/coverage.spec.ts` reads this table and runs the anchors against each page on the surfaces its row claims. The pages in the repo are reduced or synthetic, so a pass says the anchors read that markup, not that GitHub still draws it.

| Kind | What it is |
|---|---|
| `capture` | Written by `tests/browser/capture.ts` from the live page, signed in. The file starts with a header that names the tool, and `tests/browser/capture.spec.ts` fails when the body was edited afterwards. |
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
| `react-pending-real.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | page kind, file headers, comments in the diff, pending comments, pending labels, comment header, comment menu button, comment pending label, comment line, file header hash, page layout, first file |
| `react-menu-files.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | page kind, submit button, file headers, comments in the diff, comments in the panel, pending comments, pending labels, comment header, comment menu button, comment pending label, comment path, comment line, panel comment path, panel comment line, file header hash, page layout, actions place, first file |
| `react-files.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | page kind, tabs, submit button, file headers, hunks, tab links, selected tab, conversation tab, submit counter, unfinished total, file header path, file header hash, page layout, actions place, first file |
| `react-submit-dialog.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | submit dialog, submit summary box, page layout |
| `react-inline-reply.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | page kind, comments in the diff, pending comments, pending labels, comment header, comment menu button, comment pending label, page layout |
| `submit-dialog.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | - |
| `classic-files-pending.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | page kind, file headers, hunks, comments in the diff, pending comments, pending labels, comment header, comment menu button, comment pending label, comment path, comment line, file header path, file header hash, page layout, first file |
| `classic-files-thread.html` | synthetic | 27 Dec 2026 | `/owner/repo/pull/1/changes` | classic | page kind, comments in the diff, resolve button, page layout |
| `classic-files-header.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | page kind, submit button, file headers, submit counter, unfinished total, file header path, file header hash, checks head commit, files head commit, page layout, actions place, first file |
| `classic-menu-open.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | page kind, file headers, comments in the diff, pending comments, pending labels, comment header, comment menu button, comment pending label, comment path, comment line, file header path, file header hash, page layout, first file |
| `classic-submit-dialog.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/changes` | classic | submit button, submit counter, page layout, actions place |
| `classic-menu-conversation.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1` | classic | page kind, comments on the conversation, pending comments, comment header, comment menu button, comment pending label, comment path, comment line, page layout, actions place |
| `real-conversation.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1` | classic | tabs, description, reviewers, comments on the conversation, tab links, selected tab, conversation tab, reviewers form, page layout |
| `classic-checks.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/checks` | classic | tabs, checks list, checks pane, tab links, selected tab, conversation tab, checks rows, checks row template, page layout |
| `checks-page.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/checks` | classic | checks list, checks pane, checks rows, checks row template, page layout |
| `checks-jobs.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1/checks` | classic | checks list, checks pane, checks rows, checks jobs, page layout |
| `preview-conversation.html` | reduced | 20 Dec 2026 | `/owner/repo/pull/1` | preview | tabs, tab links, selected tab, conversation tab, page layout, actions place |
| `classic-conversation.html` | synthetic | 20 Dec 2026 | `/owner/repo/pull/1` | classic | tabs, submit button, description, reviewers, tab links, selected tab, conversation tab, submit counter, page layout |
| `react-changes.html` | synthetic | 20 Dec 2026 | `/owner/repo/pull/1/changes` | react | page kind, tabs, submit button, file headers, hunks, comments in the diff, pending comments, pending labels, comment header, comment pending label, tab links, selected tab, conversation tab, submit counter, file header path, file header hash, page layout |
| `described-conversation.html` | synthetic | 20 Dec 2026 | `/owner/repo/pull/1` | classic | tabs, submit button, description, reviewers, tab links, selected tab, conversation tab, submit counter, page layout |
| `files-host.py` | synthetic | 20 Dec 2026 | - | - | - |
| `overview-thread.html` | synthetic | 28 Dec 2026 | `/owner/repo/pull/1` | react | - |
| `real-page.css` | synthetic | 23 Dec 2026 | - | - | - |
| `classic-sticky.css` | reduced | 28 Dec 2026 | - | - | - |

## Add a capture

`tests/browser/LIVE-CHECK.md` gives the steps. Add the row here with the surfaces the page shows, then run `node --test tests/browser/coverage.spec.ts`.
