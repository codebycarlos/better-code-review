# Buttons have a clear name

A button with only an icon has a label that says what it does.

Why: a screen reader has nothing else to read.

Right:

```ts
<button aria-label="Remove from basket"><TrashIcon /></button>
```

Wrong:

```ts
<button><TrashIcon /></button>
```

Does not apply to: buttons that already show words.
