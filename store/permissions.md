# Permission justifications

For the **Privacy practices** tab. One box for each permission in `extension/manifest.json`.

## sidePanel

```text
Shows the side panel that lists the user's unfinished reviews and their GitHub pull request inbox beside the page.
```

## storage

```text
Saves comment statuses, private notes, unsent drafts, settings, the list of unfinished reviews and the user's consent in the browser.
```

## nativeMessaging (optional)

Not granted at install. The extension asks for it when the user presses **Allow the helper** in Preferences, or connects
an AI program.

```text
Optional. Lets the extension talk to programs the user installs on their own computer: a helper that reads pull request data with the user's GitHub command line sign-in, and an AI program the user chooses. Requested only when the user presses a button to allow it.
```

## Host permission: https://github.com/*

The same match covers both content scripts.

```text
The extension adds review tools to GitHub pull request pages, so it reads and changes those pages. It presses GitHub's Resolve and Unresolve buttons only when the user chooses that status. It also reads the signed-in user's pull request inbox from github.com for the side panel. It runs on no other site.
```

## Remote code

Answer **No, I am not using remote code**. All scripts are in the package. The
extension pages allow scripts from the package only. The helper is a separate program that the user installs, and it
sends data to the extension, not code for it to run.
