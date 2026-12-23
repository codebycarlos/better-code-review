# Errors tell the shopper what to do

An error message says what happened and what the shopper can do next.

Why: a shopper cannot act on a code.

Right:

```ts
showError('Your card was declined. Try another card.')
```

Wrong:

```ts
showError('Error 402')
```

Does not apply to: messages in logs, which shoppers do not see.
