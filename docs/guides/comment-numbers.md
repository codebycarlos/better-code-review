# Comment numbers and links

There are two ways to tell your agent which comment you mean:

- **Say its number.** Every comment on a pull request gets one, shown in its header as **Comment #2**. It's quickest when you have several comments to go through.
- **Paste its link.** Press the copy button on the **Comment #2** label to copy the comment's link in one click, then paste it into your AI chat. It's handy for one comment, because the link also says which pull request it's on.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-number-dark.png">
  <img src="../images/comment-number-light.png" width="800" alt="A pending comment whose header has a Comment #1 label.">
</picture>

You need [the helper](getting-started.md#install-the-helper) and an agent connected to it. See [Work with your agent](work-with-your-agent.md).

## Examples

To use numbers, start with the pull request's link, so your agent knows where to look. After that, the numbers are enough. You can leave out the `#`. The words are yours: your agent reads them as it would any other request.

### Go through a review you received

```text
Go through the comments on https://github.com/octocat/hello-world/pull/42

#1 - address
#2 - draft a reply saying we'll do this in a follow-up
#3 - explain what they mean, don't change anything
#5 - already done, mark it addressed
```

Your agent changes code only if it is running in your copy of the repository. It saves reply drafts for you to read and send.

### Tidy your own review before you submit it

```text
On https://github.com/octocat/hello-world/pull/42

#1 - reword, it sounds harsh
#2 - make it shorter and add an example
#4 - mark as ready
```

Your agent can only rewrite your own pending comments.

### Ask about one comment

```text
Is comment #3 on https://github.com/octocat/hello-world/pull/42 right? Check the code before you answer.
```

Or paste the comment's link:

```text
Is this right? https://github.com/octocat/hello-world/pull/42#discussion_r1234567890
```

### Compare or group comments

```text
Do comments #2 and #6 ask for the same thing? If so, fix both in one commit.
```

### Leave some out

```text
Address every open comment except #4 and #7.
```

## How numbers work

- The first time the helper reads a pull request, it numbers the comments from oldest to newest. Later comments get the next number.
- Numbers follow age, not place on the page, so comment #4 can be above comment #1.
- Replies, pending comments and general comments get numbers too.
- A number stays the same when you reload, edit the comment or submit your review.
- A deleted comment's number is never used again. If you delete comment #2, comment #3 is still comment #3.

## Limits

- **Numbers are private to your computer.** A colleague can see different ones, so don't use them in comments on GitHub. There, `#2` links to issue or pull request 2. To point a colleague at a comment, send its link. They can't open a link to a pending comment until you submit your review.
- Review summaries have no number. Neither do comments after the first 100 in one conversation.
- Deleting `~/.local/share/ai-pr-review/shared/` starts the numbers again.

## If something goes wrong

| What you see | What to do |
|---|---|
| No number on a comment | Check that the helper is [installed and up to date](getting-started.md#install-the-helper), then reload the page. A new comment gets its number the next time the helper reads the pull request |
| "Comment #2 is no longer on this pull request." | The comment was deleted. Use another number |
| "There is no comment #9 on this pull request." | Check the number, and that your agent has the right pull request |
| "The comment in that link is not on this pull request." | The comment was deleted, or the link was shortened. Copy it again |
| "The comment numbers of this pull request cannot be read." | The numbers file is damaged. Your agent can still find a comment if you describe it or quote it. To start the numbers again, delete the pull request's `.numbers.json` file in `~/.local/share/ai-pr-review/shared/` |
