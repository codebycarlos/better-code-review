# Changelog

## Unreleased

- Nothing is read on GitHub until you agree on a page that opens after install. Connecting an AI asks first and says what is sent.
- The privacy page matches what the extension does.
- `python3 scripts/package.py` builds the zip for the Chrome Web Store.
- Statuses, private notes and unsent drafts are kept in the browser and need no helper. Data saved by the helper is not moved over.
- Open in editor is a link. Choose the editor and the folder of each repository.
- Export and import your data in Preferences.
- The helper no longer searches the disk for clones, and `ai-pr-review reply save` is gone.

## Reviewer contract, format 1

- First version.
- The page shows the newest finished review made at its commit. A running or failed review never replaces it.
- A bad review file is named, with the reason, on its pull request. The check command explains the rest.
- A file name must start with a letter, a digit or `_`.
- `message` is shown for any `state`.
- The count of added comments is `added` plus `not_added`, with the first `why` as written.
- Delete all AI comments finds a review by its `id`, and keeps a comment whose words changed.
- The `answer` command gets only the environment variables it needs to run and sign in. Give it no tools.
- The `answer` command gets `CLAUDE_CODE_DISABLE_ARTIFACT=1`, and the safe Claude line also turns off connected tools.
- The old archive and note requests are gone. The helper's `get_part` has two parts, `tab` and `conventions`.
