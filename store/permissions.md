# Permission justifications

For the **Privacy practices** tab.

## sidePanel

```text
Shows the side panel that lists the user's unfinished reviews and their GitHub pull request inbox beside the page.
```

## storage

```text
Saves comment statuses, notes on what to change, unsent drafts, settings, AI check answers, the list of unfinished reviews and the user's consent in the browser.
```

## nativeMessaging (optional)

Not granted at install. The extension asks for it when the user presses **Allow the helper** in Preferences, or connects
an AI program.

```text
Optional. Lets the extension talk to programs the user installs on their own computer: a helper that reads pull requests, and changes comments when the user asks, including through an AI agent they connect, with the user's GitHub command line sign-in, and an AI program the user chooses. Requested only when the user presses a button.
```

## Host permission: https://github.com/*

The same match covers both content scripts.

```text
The extension adds review tools to GitHub pull request pages, so it reads and changes those pages. It presses GitHub's Resolve and Unresolve buttons only when the user chooses that status. It also reads the signed-in user's pull request inbox for the side panel, and checks whether a helper download exists. It runs on no other site.
```

## Remote code

Answer **No, I am not using remote code**. All scripts are in the package, and extension pages allow
no others. The helper is a separate program that the user installs. It sends the extension data, not code.
