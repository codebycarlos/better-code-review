# How to set up conventions

Conventions are your team's written conventions for code. They are optional: AI reviews work without them.

The browser extension never reads them. Your AI reviewer does, so put them where your reviewer looks.
Most reviewers read a file in the repository, such as `AGENTS.md` or `CLAUDE.md`.

1. Write each convention as one short, checkable sentence. For example: "A name that holds a duration says its unit."
2. Save them in the repository your reviewer works in, or wherever your reviewer's own guide says.
3. Start an AI review. Preferences then shows what the review said about them.

A reviewer reports this in the `conventions` field of its review file: `used`, `none` or `not_loaded`.
