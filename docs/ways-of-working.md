# Ways of working

## Design standards

Every UI change follows [Primer](https://primer.style), GitHub's design system, and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) at level AA. Do not mix in another design system.

- Use the Primer component that fits the job, and GitHub's colour, spacing and type tokens rather than fixed values.
- Put controls where GitHub puts controls of the same kind.
- Text contrast is at least 4.5:1, and 3:1 for large text, icons and control borders, in every theme.
- Everything works with a keyboard, with a visible focus ring and an accessible name.
- Targets are at least 24 by 24 CSS pixels.
- Nothing relies on colour alone, and buttons never touch.
- Dialogs use the browser's own modal dialog.

Check each UI change in light, dark, dark high contrast and a narrow window.

## Wording

Say "agent review" and "convention", and "agent" rather than "AI". Name an AI company only where the user chooses one. Keep text short and plain.

## GitHub actions

The extension never presses GitHub's save, send or submit buttons. The user does.
