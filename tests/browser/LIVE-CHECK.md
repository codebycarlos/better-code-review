# Live check

A passing spec proves the extension against saved pages. The live check proves it against the page GitHub draws today, in the author's own signed-in Chrome.

Three tools run in the tab, pasted through the Chrome JavaScript tool:

| Tool | Global | What it returns |
|---|---|---|
| `tests/browser/live-check.js` | `PRR_LIVE` | What the installed extension drew, as JSON, and the rules that failed |
| `tests/browser/canary.js` | `PRR_CANARY` | The differences between the live page's structure and the outline saved beside a capture |
| `tests/browser/capture.js` | `PRR_CAPTURE` | A sanitised copy of the page, saved as a fixture |

## Never click

The tab is signed in as the author, so a click can post under their name. Click only these:

- A pull request tab: **Conversation**, **Checks**, **Files changed**.
- The toggle of the Comments side panel.
- The three-dot button of a comment, to open its menu. Close it with Escape.
- The **Submit review** button in the toolbar, to open the dialog. Close it with Escape.
- **Load more** on the Conversation tab.

Never click anything else. In particular:

- **Submit review** inside the dialog, **Comment**, **Approve**, **Request changes** or any review choice.
- **Resolve conversation**, **Reply**, **Edit**, **Delete**, **Update comment**, **Viewed**, a reaction or a suggestion.
- Any item of an open menu, GitHub's or the extension's.
- Any button the extension draws: **Try again** (after a failed add), **Remove comments not found again**, **Start**, **Cancel**, **Insert Claude's summary**.
- The account's settings and the feature preview switch.
- Any text box: type nothing into the page.

Capture a screenshot before each click and send the click in a later message, so the click hits what the screenshot showed.

## Run it

The local server that used to carry the tools into the tab and save what they made (`capture-cli.js`) is not in this repository. So nothing is saved to disk: saved outlines (`PRR_CANARY.checkSaved`) and new captures wait for that tool.

To run the check on one pull request:

1. Open the page in the tab.
2. Paste the whole of `tests/browser/canary.js`, then `capture.js`, then `live-check.js`, each in a paste of its own. A full page load loses them.
3. Check they are there. It answers `PRR_CANARY`, `PRR_CAPTURE` and `PRR_LIVE`.

   ```js
   Object.keys(window).filter((k) => k.startsWith('PRR_'))
   ```

4. Read the page. The argument names the page and its state, and is saved with the result.

   ```js
   const live = PRR_LIVE.run('files, panel closed'); ({ state: live.state, failed: live.failed })
   ```

5. Repeat step 4 on each surface: Files changed, the Comments side panel open, a three-dot menu open, the Submit review dialog open, Conversation, Checks.

Return a few short fields with no `=`, `&` or `?` in them: the JavaScript tool blocks the rest.

## What the rules check

`PRR_LIVE.run` returns `failed`, the names of the rules the page breaks, and `rules`, each with its detail. Three rules say all they check in their name: rows equal pending comments (on the diff, the side panel and the Conversation tab), one row for a comment, and no row away from its comment. The rest:

| Rule | It fails when |
|---|---|
| the page names its build | `<html>` has no `data-prr-build`, so nobody can say which build drew the page |
| unmatched findings are counted | `data-prr-decorated` gives no count of findings and matched comments |
| no submit help outside the Submit dialog | A `.prr-submit-help` node sits outside the dialog |
| the Checks list holds the review entry | On the Checks tab the list holds no node of the extension. The entry needs up to 15 seconds after a tab click |
| nothing drawn on the preview layout | The page is GitHub's preview layout and holds a `prr-` node |
| nothing drawn when switched off | The switch is off and the page holds a `prr-` node |
| the self-check reads ok | `data-prr-selfcheck` does not say `ok` |
| same nodes on coming back | The tab shows a view it showed before with a different number of `prr-` nodes |

The result also holds `data-prr-state`, `data-prr-detail`, every other `data-prr-*state` stamp, and the counts of Pending labels, Claude review labels and `prr-` nodes.

## Capture a page

The saved pages are in `tests/browser/fixtures`, listed in its `INDEX.md`. `PRR_CAPTURE.take` makes a sanitised copy of a page, but writing it to a file needs the missing tool. After any change to a fixture, run `node --test tests/browser/capture.spec.js tests/browser/coverage.spec.js`.
