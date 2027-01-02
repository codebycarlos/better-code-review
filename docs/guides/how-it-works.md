# How it works

<p class="lead" align="center">Start with the extension. Add an agent when you want one.</p>

<table class="cards parts" role="presentation">
<tr>
<td align="center" valign="top" width="33%">
<img src="../images/art-extension.svg" alt="" width="120" height="120">
<h2>Extension</h2>
<p>Statuses and annotations on your GitHub comments</p>
<p><span class="tag on"><em>All you need</em></span></p>
</td>
<td align="center" valign="top" width="33%">
<img src="../images/art-helper.svg" alt="" width="120" height="120">
<h2>Helper</h2>
<p>Links Chrome to tools on your computer</p>
<p><span class="tag"><em>Optional</em></span></p>
</td>
<td align="center" valign="top" width="33%">
<img src="../images/art-agent.svg" alt="" width="120" height="120">
<h2>Your agent</h2>
<p>Reviews, explains and drafts for you</p>
<p><span class="tag"><em>Optional, with an adapter</em></span></p>
</td>
</tr>
</table>

## Using an agent button

First [add the helper](#add-the-helper), then [connect your agent](#connect-your-agent).

<ol class="steps">
<li>
<h3>Pick what you want</h3>
<p>Open the sparkle menu under a comment.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/agent-menu-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/agent-menu-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/agent-menu-dark.png">
<img src="../images/agent-menu-light.png" alt="The agent menu open under a colleague’s comment: Explain, Address, Check changes and Draft reply" width="640">
</picture>
</li>
<li>
<h3>Your agent gets to work</h3>
<p>The comment shows what your agent is doing.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/drafting-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/drafting-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/drafting-dark.png">
<img src="../images/drafting-light.png" alt="A comment with a line under it: Your agent is drafting a reply, with a Stop button" width="640">
</picture>
</li>
<li>
<h3>You decide what happens next</h3>
<p>Edited comments and drafted replies stay pending until you submit. Explain and Check changes give an answer only you see. Address is different: by default it commits and pushes.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/drafted-reply-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/drafted-reply-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/drafted-reply-dark.png">
<img src="../images/drafted-reply-light.png" alt="The drafted reply under the comment, marked Pending" width="640">
</picture>
</li>
</ol>

<blockquote class="ask">
<p><strong>You are asked first</strong> when you connect an adapter, and before every agent review. Other agent buttons start as soon as you press them.</p>
</blockquote>

## What you pay for

<table class="cards two" role="presentation">
<tr>
<td align="center" valign="top" width="50%">
<img src="../images/art-free.svg" alt="" width="120" height="120">
<h3>Free</h3>
<p>The extension, the helper, statuses, annotations and copying prompts</p>
</td>
<td align="center" valign="top" width="50%">
<img src="../images/art-paid.svg" alt="" width="120" height="120">
<h3>Your agent account</h3>
<p>Agent buttons use it, and so may your agent when it reads or changes your comments by itself. You may pay extra. Check your plan.</p>
</td>
</tr>
</table>

Running a copied prompt in your agent may be charged too.

## With the extension alone

<ol class="steps">
<li>
<h3>Know where each comment stands</h3>
<p>Before you submit, mark your comments Draft, Needs editing or Ready. Afterwards, use To address, Addressed or To reply. Resolved also resolves the conversation on GitHub, where everyone can see it.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/status-menu-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/status-menu-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/status-menu-dark.png">
<img src="../images/status-menu-light.png" alt="The status menu on a pending comment: Draft, Needs editing and Ready" width="640">
</picture>
</li>
<li>
<h3>Say what should change</h3>
<p>Select words in your pending comment and add an annotation.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/annotate-alone-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/annotate-alone-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/annotate-alone-dark.png">
<img src="../images/annotate-alone-light.png" alt="A pending comment with some of its words highlighted by an annotation" width="640">
</picture>
</li>
<li>
<h3>Take it to your agent</h3>
<p>Press the copy button under the comment (<strong>Copy prompt</strong>) and paste it wherever you work with your agent.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/comment-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/comment-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/comment-dark.png">
<img src="../images/comment-light.png" alt="A pending comment with a Copy prompt button under it and its status set to Ready" width="640">
</picture>
</li>
<li>
<h3>Submit your review</h3>
<p>You are warned if some comments are not marked Ready. You can still submit.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/submit-check-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/submit-check-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/submit-check-dark.png">
<img src="../images/submit-check-light.png" alt="The Finish your review box, warning that two of three pending comments are not marked Ready" width="640">
</picture>
</li>
</ol>

## More on the pull request

<h3>Move through files and comments</h3>
<p>The progress bar on Files changed takes you to the next unviewed file or comment.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/files-viewed-bar-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/files-viewed-bar-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/files-viewed-bar-dark.png">
<img src="../images/files-viewed-bar-light.png" alt="The progress bar showing how many files are viewed, with arrows to move between them" width="640">
</picture>

<h3>See what changed since your review</h3>
<p>Open only what is new since you last reviewed.</p>
<picture>
<source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="../images/changes-since-narrow-dark.png">
<source media="(max-width: 600px)" srcset="../images/changes-since-narrow-light.png">
<source media="(prefers-color-scheme: dark)" srcset="../images/changes-since-dark.png">
<img src="../images/changes-since-light.png" alt="A link on a past review: View changes since my review" width="640">
</picture>

## What each agent button does

| Button | What you get | Who sees it |
|---|---|---|
| **Edit** | Your pending comment, rewritten, with **Undo** | Only you, until you submit |
| **Draft reply** | A pending reply to read and change | Only you, until you submit |
| **Explain** | The comment explained | Only you |
| **Check changes** | Whether the comment has been addressed, and which commit it looked at | Only you |
| **Address** | Code changes, committed and pushed by default | Others, once pushed |
| **Run agent review** | Its findings as pending comments | Only you, until you submit |

Which buttons work depends on your adapter.

<h3>Ask for an agent review</h3>
<p>Press <strong>Run agent review</strong> under Reviewers and confirm. You can stop it while it runs.</p>
<p class="pair">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="../images/review-running-dark.png">
<img src="../images/review-running-light.png" alt="An agent review running, with a Stop button" width="340">
</picture>
<picture>
<source media="(prefers-color-scheme: dark)" srcset="../images/review-row-dark.png">
<img src="../images/review-row-light.png" alt="A finished agent review with a link to its two pending comments" width="340">
</picture>
</p>

## Add the helper

<p align="center">
<img src="../images/art-helper.svg" alt="" width="120" height="120">
</p>

The helper is optional. It adds **Open in editor** and a count of comments left to address. The progress bar then shows every file, and your submitted comments too. You also need it to connect an agent. It runs on Mac and Linux, and needs the [GitHub CLI](https://cli.github.com), signed in with `gh auth login`.

<ol class="steps">
<li>
<h3>Allow the helper</h3>
<p>In Preferences, under Helper, press <strong>Allow the helper</strong> and allow what Chrome asks.</p>
</li>
<li>
<h3>Copy the command</h3>
<p>Press <strong>Copy command</strong>.</p>
</li>
<li>
<h3>Run it in a terminal</h3>
<p>It downloads, checks and installs the helper. Preferences notices when it is done.</p>
</li>
</ol>

> **Your agent and your comments:** installing also connects a supported agent, if you have it. It can then read and change comments, including resolving conversations, without a press in the extension, and may send what it reads to the company behind it. Other people wrote some of what it reads, so check that you may share it.

## Connect your agent

An adapter is the small program that lets the helper run your agent. Add the helper first.

Do this in Preferences, under **Your agent adapter**, with your agent signed in.

<table class="cards two" role="presentation">
<tr>
<td align="center" valign="top" width="50%">
<img src="../images/art-agent.svg" alt="" width="120" height="120">
<h3>Your agent is listed</h3>
<p>Choose it, press <strong>Connect</strong>, then <strong>Agree and connect</strong>.</p>
</td>
<td align="center" valign="top" width="50%">
<img src="../images/art-computer.svg" alt="" width="120" height="120">
<h3>Another agent</h3>
<p>Choose <strong>Other</strong>, press <strong>Copy prompt</strong> and paste it into your agent, which writes an adapter. Read the code, because it runs on your computer. Type the adapter’s name, press <strong>Connect</strong>, then <strong>Agree and connect</strong>.</p>
</td>
</tr>
</table>

## Where your data goes

We have no server and do not receive your data.

<table class="cards three" role="presentation">
<tr>
<td align="center" valign="top" width="33%">
<img src="../images/art-browser.svg" alt="" width="120" height="120">
<h3>In Chrome</h3>
<p>Statuses, annotations, settings, prompts and what you agreed to.</p>
</td>
<td align="center" valign="top" width="33%">
<img src="../images/art-computer.svg" alt="" width="120" height="120">
<h3>On your computer</h3>
<p>With the helper: its saved data, logs and reviews.</p>
</td>
<td align="center" valign="top" width="33%">
<img src="../images/art-send.svg" alt="" width="120" height="120">
<h3>To your agent</h3>
<p>Agent buttons send nothing until you connect an adapter and press one.</p>
</td>
</tr>
</table>

- **When you press an agent button:** your prompt and the pull request’s address. A button on a comment also sends the comment, its thread, usernames, file, lines, nearby changes and your annotations.
- **When you open a pull request:** a connected adapter that runs agent reviews gets its address.
- **As your agent works:** it may read more, and may send what it reads to the company behind it.
- **With the helper:** a supported agent can read your comments, statuses and annotations without an adapter or a press, and may send them to the company behind it.

Your comments and replies go to GitHub as usual. [Privacy](privacy.md) has the full list.

## Update, turn off or remove

<table class="cards two" role="presentation">
<tr>
<td align="center" valign="top" width="50%">
<img src="../images/art-update.svg" alt="" width="120" height="120">
<h3>Update</h3>
<p>Chrome updates the extension. When Preferences says the helper needs an update, run the command it shows.</p>
</td>
<td align="center" valign="top" width="50%">
<img src="../images/art-disconnect.svg" alt="" width="120" height="120">
<h3>Disconnect your agent</h3>
<p>Press <strong>Disconnect</strong> under Your agent adapter. The agent buttons stop. Your agent can still read and change comments until you remove the helper.</p>
</td>
</tr>
</table>

<table class="cards two" role="presentation">
<tr>
<td align="center" valign="top" width="50%">
<img src="../images/art-off.svg" alt="" width="120" height="120">
<h3>Turn off the extension</h3>
<p>In Chrome, open Extensions, then Manage extensions, and switch it off.</p>
</td>
<td align="center" valign="top" width="50%">
<img src="../images/art-remove.svg" alt="" width="120" height="120">
<h3>Remove everything</h3>
<p>Follow these three steps in order.</p>
</td>
</tr>
</table>

1. In Preferences, press **Delete all data**. A reviews folder you chose yourself is left alone.
2. If you added the helper, [remove it](helper.md#remove-the-helper).
3. Open `chrome://extensions` and remove the extension.

## If something goes wrong

<table class="cards three" role="presentation">
<tr>
<td align="center" valign="top" width="33%">
<img src="../images/art-retry.svg" alt="" width="120" height="120">
<h3>Try again</h3>
<p>Press <strong>Try again</strong> or <strong>Reload page</strong> where you see it. With the helper, if comments still do not load, run <code>gh auth login</code>.</p>
</td>
<td align="center" valign="top" width="33%">
<img src="../images/art-log.svg" alt="" width="120" height="120">
<h3>Open the logs</h3>
<p>With the helper, press <strong>Open logs</strong> in Preferences. The helper does not add comment text, prompts or code to them.</p>
</td>
<td align="center" valign="top" width="33%">
<img src="../images/art-bug.svg" alt="" width="120" height="120">
<h3>Report a bug</h3>
<p>The link is at the bottom of the side panel and Preferences. Nothing is posted until you submit.</p>
</td>
</tr>
</table>

## More detail

- [Getting started](getting-started.md)
- [Agent review](ai-review.md)
- [The helper](helper.md)
- [Adapters](../../helper/adapters/README.md)
- [Privacy](privacy.md)
- [Troubleshooting](troubleshooting.md)
