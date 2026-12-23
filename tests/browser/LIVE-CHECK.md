# Live check

A passing spec proves the extension against saved pages. The live check proves it against the page GitHub draws today, in the author's own signed-in Chrome.

Three tools run in the tab, pasted through the Chrome JavaScript tool:

| Tool | Global | What it returns |
|---|---|---|
| `tests/live-check.js` | `PRR_LIVE` | What the installed extension drew, as JSON, and the rules that failed |
| `tests/canary.js` | `PRR_CANARY` | The differences between the live page's structure and the outline saved beside a capture |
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

To run the check on one pull request:

1. In `extension/`, start the local server that carries the tools into the tab. It listens on `127.0.0.1` only and stops by itself.

   ```sh
   node tests/browser/capture-cli.js serve --port 47613 --minutes 30 --live-out /path/to/live.json
   ```

2. In a new tab, open the server's address for the page. The server saves what the tab holds, loads the tools and the saved outlines into the tab, and sends it on to GitHub.

   ```text
   http://127.0.0.1:47613/go/<owner>/<repo>/pull/<number>/changes
   ```

   The last part is `changes`, `checks` or nothing for the Conversation tab.

3. Paste the loader alone. GitHub refuses it in a paste that also holds `await`.

   ```js
   new Function(JSON.parse(window.name).src)(); Object.keys(window).filter((k) => k.startsWith('PRR_'))
   ```

   It answers `PRR_CANARY`, `PRR_CAPTURE` and `PRR_LIVE`. A click on a pull request tab keeps them. A full page load loses them: open the server's address again.

4. Read the page. The argument names the page and its state, and is saved with the result.

   ```js
   const live = PRR_LIVE.run('files, panel closed'); ({ state: live.state, failed: live.failed })
   ```

5. Compare the page with a saved outline. The answer names the state the page must be in (`needs`), and it refuses an outline saved on another tab.

   ```js
   const c = PRR_CANARY.checkSaved('capture-react-files'); c.same ? 'same' : c.differences.slice(0, 5)
   ```

6. Repeat steps 4 and 5 on each surface: Files changed, the Comments side panel open, a three-dot menu open, the Submit review dialog open, Conversation, Checks.
7. To finish, open `http://127.0.0.1:47613/done`. The server writes every result to the `--live-out` file and empties the tab's notebook. Close the tab.

Return a few short fields with no `=`, `&` or `?` in them: the JavaScript tool blocks the rest. The whole result is in the `--live-out` file.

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

A capture replaces the fixture of the same name. To add or refresh one:

1. Put the page in the state to capture, then run the tool. `only` is optional: a list of selectors that limits the capture to those parts.

   ```js
   const t = await PRR_CAPTURE.take({ name: 'capture-react-files', state: 'Files changed, 13 pending comments, Comments side panel closed' }); ({ ok: t.ok, leaks: t.leaks, bytes: t.bytes })
   ```

   The tool refuses a capture that still holds an email, a token, an address with a query, a real commit, a script or the signed-in name.

2. Open `/done` or another `/go/` address. The server checks the capture again and writes `tests/fixtures/<name>.html` and `<name>.outline.json`.
3. Add or update the row in `tests/fixtures/INDEX.md`, then run `node tests/browser/capture-cli.js verify` and `node --test tests/browser/capture.spec.js tests/browser/coverage.spec.js`.

A tab gets the saved outlines when it passes through `/go/`. To check the page against an outline saved a moment ago, open the `/go/` address once more.

Restart the server after an edit to `tests/browser/capture-cli.js`. Edits to the three tools reach the tab at the next `/go/`.
