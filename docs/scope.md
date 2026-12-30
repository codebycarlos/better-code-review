# Approach and scope

Better Code Review helps you track and act on review comments on GitHub.

## What Better Code Review helps you do:

- See what's left to do, with a status on every comment and annotations on your own.
- Turn a review's findings into ordinary comments and threads, on GitHub's own page.
- Stay in charge. You decide what your agent does with your review.
- Work with your own setup: your agent, your plugins, your conventions and your permissions.

We also keep a few small conveniences.

## Rules

- It works with any review tool, plugin or skill, not just one.
- GitHub and your agent do the work. We bring the controls into GitHub's review experience.

## Where things live
- Every prompt and setting lives in Preferences, and you can change every prompt.
- The extension works on its own. The helper does what a browser can't, such as running your agent or opening a file in your editor. It keeps no prompts or settings.
- How a review is done belongs to your agent's plugins and skills. We add no method of our own.

## What we leave to your agent

- How a review is done.
- Access to GitHub, your codebase and your ticket tracker. Give your agent these for better results.
- A long back-and-forth. Copy a prompt and carry on in your terminal.
- What happens after an action. You have a lot of leeway here: customise the skill or plugin you use for code reviews, and your agent handles each action your way. Submitting a review is outside our scope, so our prompts don't ask for it. If you want your agent to submit, set it up to.

## Examples of things we've steered away from

- Choosing models. A review may use several agents and models, so your plugin or skill decides.
- Giving your agent access to your code.
- Tracking cost or usage limits.
- Our own version of suggested changes. GitHub's still show.

## Before adding a feature

1. Does it help you act on a review inside GitHub?
2. Would it still work with whichever plugin or skill you use?
3. Does GitHub or your agent already do it?

If the answer to 1 or 2 is no, or to 3 is yes, we don't build it.
