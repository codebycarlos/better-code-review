# Ways of working

## Design standards

Every UI change follows two standards:

- [Primer](https://primer.style), GitHub's design system. The extension has to feel like part of GitHub.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) at level AA.

Do not mix in another design system.

In practice:

- Use the Primer component that fits the job, and GitHub's colour, spacing and type tokens rather than fixed values.
- Put controls where GitHub puts controls of the same kind.
- Text contrast is at least 4.5:1, and 3:1 for large text, icons and control borders, in every theme, including high contrast.
- Everything works with a keyboard, with a visible focus ring and an accessible name.
- Targets are at least 24 by 24 CSS pixels.
- Nothing relies on colour alone, and buttons never touch.
- Dialogs use the browser's own modal dialog.

Before a UI change is done, check it in light, dark, dark high contrast and a narrow window, and update its stories.

## Wording

Say "AI review" and "convention". Name an AI company only where the user chooses one. Keep text short and plain.

## GitHub actions

The extension never presses GitHub's save, send or submit buttons. The user does.
