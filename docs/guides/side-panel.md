# Side panel

The side panel lists pull requests that have an AI review, or an AI review run, on this computer. It shows the newest 50, from every repository.

Open it from the popup with **Open side panel**, or press Alt+Shift+R.

<img src="../images/side-panel.png" width="360" alt="The side panel with pull requests grouped under Your turn, Waiting and Done.">

## The three groups

| Group | What is in it |
|---|---|
| Your turn | You have something to do, such as pending comments to submit or comments to answer |
| Waiting | Somebody else has to act first |
| Done | Merged, closed, and pull requests you approved. It starts closed |

Each pull request has one card. The bold line is a fact, such as "Author pushed 3 commits", not an AI's opinion.

A pull request that you have never run an AI review on is not listed.

## Open a pull request

Select a card. Or paste a link in the box at the bottom and press **Open**.

## Messages

| Message | What to do |
|---|---|
| Checking GitHub | Wait a moment |
| Nothing needs you. | Nothing |
| Could not reach GitHub. | Check your connection, then press the refresh button. The old cards stay |
| gh is signed out. | Run `gh auth login` in a terminal, then press the refresh button |
| gh is not installed. | Install the GitHub CLI, run `gh auth login`, then press the refresh button |
| That is not a pull request link. | Paste a full link |
