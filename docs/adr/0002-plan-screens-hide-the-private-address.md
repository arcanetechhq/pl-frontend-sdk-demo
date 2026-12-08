# Plan screens hide the private address

A person on the Plan form, the review, or the progress never sees a private address and never reads those words. The screen shows the recipient's G-address and a Public receipt or a Private receipt. The private address stays in the code that composes the Plan, stores the composed Plan, and resolves the owner.

The page renders a view of the whole Plan. It does not hold the plan document, because a Private receipt keeps the private address on that document's account. The same code signs the Initial Deposit and polls progress. It may store the composed Plan so the review can be opened again. The transfer field and account setup still mention a private address until a separate decision.

## Considered Options

- Show the account on the plan row. Rejected: for a Private receipt that account is the private address.
- Let the page hold the plan document and skip rendering the account. Rejected: the page would still receive the private address.
- Store only the G-address and the receipt kind. Rejected: the review could not reopen the composed Plan, and signing needs that document.
