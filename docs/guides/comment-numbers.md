# Comment numbers and links

There are two ways to tell your agent which comment you mean:

- **Say its number**, shown in the comment's header as **Comment #2**. Best when you have several to go through.
- **Paste its link.** Press the copy button on that label. Best for one comment, because the link also says which pull request it's on.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-number-dark.png">
  <img src="../images/comment-number-light.png" width="800" alt="A pending comment with a Comment #1 label and its copy button in the header.">
</picture>

You need the [helper](getting-started.md#install-the-helper) and an [agent connected to it](work-with-your-agent.md).

## Examples

Start with the pull request's link. After that, the numbers are enough, with or without the `#`. Use your own words.

### Go through a review you received

```text
Go through the comments on https://github.com/octocat/hello-world/pull/42

#1 - address
#2 - draft a reply saying we'll do this in a follow-up
#3 - explain what they mean, don't change anything
#5 - already done, mark it addressed
```

Drafted replies are saved as pending replies. They are sent when you submit your review.

### Tidy your own review before you submit it

```text
On https://github.com/octocat/hello-world/pull/42

#1 - edit, it sounds harsh
#2 - make it shorter and add an example
#4 - mark as ready
```

### Other things to ask

```text
Is this right? https://github.com/octocat/hello-world/pull/42#discussion_r1234567890
Do comments #2 and #6 ask for the same thing? If so, fix both in one commit.
Address every open comment except #4 and #7.
```

## How numbers work

- Comments are numbered oldest first, so #4 can be above #1 on the page. Later ones get the next number.
- Replies, pending comments and general comments get numbers too.
- A number never changes and is never reused, even if the comment is deleted.

## Limits

- **Numbers are private to your computer.** Don't use them in comments on GitHub, where `#2` links to issue or pull request 2. Send a colleague the comment's link instead. A link to a pending comment works for them only after you submit.
- Review summaries have no number. Neither do comments after the first 100 in one conversation.
- **Delete all data** in Preferences starts the numbers again.

## If something goes wrong

| What you see | What to do |
|---|---|
| No number on a comment | Check that the helper is [installed and up to date](getting-started.md#install-the-helper), then reload the page. A new comment gets its number the next time the helper reads the pull request |
| "Comment #2 is no longer on this pull request." | The comment was deleted |
| "There is no comment #9 on this pull request." | Check the number, and that your agent has the right pull request |
| "The comment in that link is not on this pull request. It may have been deleted." | Copy the link again |
| "That link is to a comment on another pull request" | Give your agent that pull request's link |
