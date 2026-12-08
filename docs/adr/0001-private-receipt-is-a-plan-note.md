# Private receipt is a plan note

A Plan can pay a registered recipient with a Private receipt. The amount travels as a Remainder, and Private delivery creates one note with an empty accumulator at that recipient's private address. The Plan does not spend the note, so the recipient can spend it from the dashboard. A public Payout stays a Withdrawal to the recipient's G-address. Payout time still applies only to that final step.

The plan service owns this because a 010 lock can only withdraw to a G-address. Building the recipient note in the demo would fork composition from the SDK.

## Considered Options

- Public Withdrawals only. Rejected: one schedule could not leave a spendable note at a private address.
- Build the recipient note in the demo. Rejected: compose would still lock the amount to a G-address.
