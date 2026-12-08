# Plan payouts

A Plan is a schedule that pays one pool asset from a single initial deposit. The sender confirms it once, then the service runs each step in order.

## Language

**Plan**:
The ordered schedule of one Initial Deposit and one Payout per recipient.
_Avoid_: Draft, batch, campaign

**Initial Deposit**:
The tokens the sender moves from their Stellar account into the pool at the start of the Plan. It funds every Payout.
_Avoid_: Top-up, extra deposit

**Payout**:
One recipient's amount in the Plan, delivered once at that recipient's payout time.
_Avoid_: Transfer, payment row

**Registered recipient**:
A Stellar account that has a private address.
_Avoid_: Unregistered recipient

**Unregistered recipient**:
A Stellar account with no private address. It can receive only a Public receipt.
_Avoid_: Registered recipient, escrow

**Public receipt**:
A Payout paid to the recipient's Stellar G-address. A non-native asset requires a trustline. Native XLM does not.
_Avoid_: Private note, escrow

**Private receipt**:
A note with an empty accumulator at a registered recipient's private address. The recipient can spend it from the dashboard.
_Avoid_: Escrow note, Withdrawal, locked payout

**Withdrawal**:
The final step of a Public receipt. Its time does not change any earlier step.
_Avoid_: Transfer step, intermediate transaction, Private delivery

**Remainder**:
Value a step passes to the next step. A Private receipt travels as a Remainder until Private delivery.
_Avoid_: Withdrawal, locked payout

**Private delivery**:
The final step of a Private receipt. Earlier steps do not lock the amount to a G-address. This step creates the note, and the Plan does not spend it. Its time does not change any earlier step.
_Avoid_: Withdrawal, Escrow note

**Payout time**:
The earliest moment the service may run that Payout's final step, measured from the previous step.
_Avoid_: Datetime of the whole Plan, transfer time, Withdrawal time
