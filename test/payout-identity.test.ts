import assert from "node:assert/strict";
import test from "node:test";
import type {
  Plan,
  Step,
} from "@arcanetech/privacy-sdk-automatization-plan";
import type { PoolView } from "@arcanetech/privacy-sdk-automatization-client";
import {
  CONNECTED_RECEIPT,
  MISMATCHED_RECIPIENT,
  UNCHECKED_RECIPIENT,
  UNREGISTERED_RECEIPT,
  discardReview,
  inspectRecipient,
  openReview,
  readReview,
  showProgress,
  signReview,
  type IdentityPorts,
  type PlanHost,
  type PlanView,
} from "../src/pages/plan/model/payout-identity.ts";

const alice = "GCCF54SH7AJBAEX6GZLJSUNXJCGSY4YBO5IJRBXETXRG6SSGUX7OSTZD";
const bob = "GAOD5HAJRIYZDQLPYOHPM4H54BLA3OAWKYIYPOBBBD6FSJLCRRNNSPG3";
const wallet = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const privateAddress = "stpl1secret";
const now = 1_700_000_000_000;

test("a public receipt shows the G-address and never a private address", async () => {
  const ports = portsFor(async () => {
    throw new Error("lookup should not run");
  });
  const opened = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "public" }],
    wallet,
  );
  assert.equal(opened.ok, true);
  if (!opened.ok) {
    return;
  }
  assert.deepEqual(headings(opened.view), [
    "Initial deposit",
    "GCCF54…7OSTZD Public receipt",
  ]);
  assert.equal(opened.view.rows[1]?.details[0], "Pays as soon as possible");
  assert.equal(opened.view.rows[0]?.amount, "1");
  assert.equal(mentionsPrivateAddress(opened.view), false);
});

test("a private receipt keeps the G-address on the review", async () => {
  const ports = portsFor(registered(alice));
  const opened = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    wallet,
  );
  assert.equal(opened.ok, true);
  if (!opened.ok) {
    return;
  }
  assert.equal(opened.view.rows[1]?.heading, "GCCF54…7OSTZD Private receipt");
  assert.equal(mentionsPrivateAddress(opened.view), false);
  assert.deepEqual(headings(readReview(ports, wallet) ?? emptyView()), headings(opened.view));
});

test("a private receipt for the connected account warns the sender", async () => {
  const ports = portsFor(registered(alice));
  const opened = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    alice,
  );
  assert.equal(opened.ok, true);
  if (!opened.ok) {
    return;
  }
  assert.equal(opened.view.rows[1]?.notice, CONNECTED_RECEIPT);
  assert.equal(mentionsPrivateAddress(opened.view), false);
});

test("payouts are ordered by payout time", async () => {
  const ports = portsFor(async () => {
    throw new Error("lookup should not run");
  });
  const opened = await openReview(
    ports,
    [
      { account: alice, amount: 10_000_000n, receipt: "public", at: now + 5_000 },
      { account: bob, amount: 10_000_000n, receipt: "public", at: now + 1_000 },
    ],
    wallet,
  );
  assert.equal(opened.ok, true);
  if (!opened.ok) {
    return;
  }
  assert.deepEqual(headings(opened.view), [
    "Initial deposit",
    "GAOD5H…NNSPG3 Public receipt",
    "GCCF54…7OSTZD Public receipt",
  ]);
  assert.equal(opened.view.rows[1]?.details.at(-1), "Pays after 1000 ms");
  assert.equal(opened.view.rows[2]?.details.at(-1), "Pays after 4000 ms");
});

test("an unregistered recipient cannot take a private receipt", async () => {
  const ports = portsFor(async () => ({ status: "unregistered" }));
  const opened = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    wallet,
  );
  assert.deepEqual(opened, {
    ok: false,
    message: UNREGISTERED_RECEIPT,
    account: alice,
  });
  assert.equal(readReview(ports, wallet), undefined);
  assert.deepEqual(await inspectRecipient(ports, alice, wallet), {
    privateReceipt: false,
    message: UNREGISTERED_RECEIPT,
  });
});

test("a registry owner who is not the typed account cannot take a private receipt", async () => {
  const ports = portsFor(async () => ({
    status: "registered",
    owner: bob,
    privateAddress,
  }));
  const opened = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    wallet,
  );
  assert.deepEqual(opened, {
    ok: false,
    message: MISMATCHED_RECIPIENT,
    account: alice,
  });
  assert.equal(JSON.stringify(opened).includes(bob), false);
  assert.equal(JSON.stringify(opened).includes(privateAddress), false);
});

test("a silent registry leaves a public receipt available", async () => {
  const ports = portsFor(async () => {
    throw new Error("offline");
  });
  const inspected = await inspectRecipient(ports, alice, wallet);
  assert.deepEqual(inspected, {
    privateReceipt: false,
    message: UNCHECKED_RECIPIENT,
  });
  const opened = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "public" }],
    wallet,
  );
  assert.equal(opened.ok, true);
  const refused = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    wallet,
  );
  assert.deepEqual(refused, {
    ok: false,
    message: UNCHECKED_RECIPIENT,
    account: alice,
  });
});

test("signing clears the review", async () => {
  const ports = portsFor(registered(alice));
  const opened = await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    wallet,
  );
  assert.equal(opened.ok, true);
  const saved = await signReview(ports, wallet);
  assert.equal(saved.id, "plan-1");
  assert.equal(readReview(ports, wallet), undefined);
});

test("a saved private receipt shows the owner and hides the private address", async () => {
  const ports = portsFor(registered(alice));
  await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    wallet,
  );
  await signReview(ports, wallet);
  const view = await showProgress(ports, "plan-1", wallet, emptyPool);
  assert.equal(view.rows[1]?.heading, "GCCF54…7OSTZD Private receipt");
  assert.equal(mentionsPrivateAddress(view), false);
});

test("a saved private receipt with no owner shows only the receipt", async () => {
  const ports = portsFor(registered(alice), memoryHost(), async () => undefined);
  await openReview(
    ports,
    [{ account: alice, amount: 10_000_000n, receipt: "private" }],
    wallet,
  );
  await signReview(ports, wallet);
  const view = await showProgress(ports, "plan-1", wallet, emptyPool);
  assert.equal(view.rows[1]?.heading, "Private receipt");
  assert.equal(mentionsPrivateAddress(view), false);
});

test("two private transactions use remainder and private delivery", async () => {
  const host = memoryHost();
  host.saved.set("plan-1", payoutPlan(privateAddress, "transfer-tx", "withdraw-tx"));
  const ports = portsFor(registered(alice), host);
  const view = await showProgress(ports, "plan-1", wallet, emptyPool);
  assert.deepEqual(view.rows[1]?.transactions, [
    { id: "transfer-tx", label: "Remainder" },
    { id: "withdraw-tx", label: "Private delivery" },
  ]);
  assert.equal(mentionsPrivateAddress(view), false);
});

test("two public transactions label only the withdrawal", async () => {
  const host = memoryHost();
  host.saved.set("plan-1", payoutPlan(alice, "transfer-tx", "withdraw-tx"));
  const ports = portsFor(async () => {
    throw new Error("lookup should not run");
  }, host);
  const view = await showProgress(ports, "plan-1", wallet, emptyPool);
  assert.deepEqual(view.rows[1]?.transactions, [
    { id: "transfer-tx" },
    { id: "withdraw-tx", label: "Withdrawal" },
  ]);
});

test("one transaction stays a bare id", async () => {
  const host = memoryHost();
  host.saved.set("plan-1", payoutPlan(alice, undefined, "withdraw-tx"));
  const ports = portsFor(async () => {
    throw new Error("lookup should not run");
  }, host);
  const view = await showProgress(ports, "plan-1", wallet, emptyPool);
  assert.deepEqual(view.rows[1]?.transactions, [{ id: "withdraw-tx" }]);
});

test("a waiting initial deposit can be signed", async () => {
  const host = memoryHost();
  host.saved.set("plan-1", waitingPlan());
  const ports = portsFor(registered(alice), host);
  const view = await showProgress(ports, "plan-1", wallet, emptyPool);
  assert.equal(view.rows[0]?.status, "Waiting");
  assert.equal(view.awaitingSignature, true);
  assert.equal(view.done, 1);
  assert.equal(view.total, 2);
  discardReview(ports);
});

const emptyPool: PoolView = {
  async merkleRoot() {
    return "root";
  },
  async isNullifierConsumed() {
    return false;
  },
  async commitmentsInTree() {
    return [];
  },
};

function headings(view: PlanView): string[] {
  return view.rows.map((row) => row.heading);
}

function emptyView(): PlanView {
  return { rows: [], awaitingSignature: false };
}

function mentionsPrivateAddress(view: PlanView): boolean {
  return /private address|stpl1/i.test(JSON.stringify(view));
}

function registered(owner: string): IdentityPorts["lookup"] {
  return async (account) => ({
    status: "registered",
    owner: account === owner ? account : owner,
    privateAddress,
  });
}

function portsFor(
  lookup: IdentityPorts["lookup"],
  plans: ReturnType<typeof memoryHost> = memoryHost(),
  ownerOf: IdentityPorts["ownerOf"] = async (address) =>
    address === privateAddress ? alice : undefined,
): IdentityPorts {
  let stored: string | null = null;
  return {
    now: () => now,
    decimals: 7,
    lookup,
    ownerOf,
    plans,
    storage: {
      read: () => stored,
      write: (value) => {
        stored = value;
      },
      clear: () => {
        stored = null;
      },
    },
    sign: async () => "signed",
    memory: { id: "" },
  };
}

function memoryHost(): PlanHost & { saved: Map<string, Plan> } {
  const saved = new Map<string, Plan>();
  return {
    saved,
    async compose(recipients) {
      for (const recipient of recipients) {
        if (
          recipient.delivery === "private" &&
          !recipient.account.startsWith("stpl1")
        ) {
          throw new Error("Could not create the plan.");
        }
      }
      const amount = recipients.reduce((sum, recipient) => sum + recipient.amount, 0n);
      return {
        noteRandom: "ab",
        rows: [
          { kind: "deposit", amount, step: blankStep() },
          ...recipients.map((recipient) => ({
            kind: "payout" as const,
            account: recipient.account,
            amount: recipient.amount,
            withdrawal: blankStep(),
          })),
        ],
      };
    },
    async replaceStepInterval(plan, place, interval) {
      return {
        ...plan,
        rows: plan.rows.map((row, index) => {
          if (index !== place.rowIndex || row.kind !== "payout" || place.role !== "withdrawal") {
            return row;
          }
          return { ...row, withdrawal: { ...row.withdrawal, interval } };
        }),
      };
    },
    async coverFees(plan) {
      return plan;
    },
    async confirm(plan) {
      saved.set("plan-1", plan);
      return { id: "plan-1" };
    },
    async read(id) {
      const plan = saved.get(id);
      if (plan === undefined) {
        throw new Error("Missing plan.");
      }
      return plan;
    },
    async initialDepositInvocation() {
      return { root: "root", pinnedOutputCommitments: [], authEntries: ["auth"] };
    },
    async depositToSign(id) {
      const plan = saved.get(id);
      const deposit = plan?.rows.find((row) => row.kind === "deposit");
      if (deposit === undefined || deposit.kind !== "deposit") {
        return undefined;
      }
      return {
        root: "root",
        pinnedOutputCommitments: deposit.step.pinnedOutputs.map((note) => note.commitment),
        authEntries: ["auth"],
      };
    },
    async authorizeDeposit() {
      return undefined;
    },
  };
}

function blankStep(interval = 0n): Step {
  return {
    freeTokens: 0n,
    interval,
    pinnedInputs: [],
    pinnedOutputs: [],
  };
}

function payoutPlan(
  account: string,
  transfer: string | undefined,
  withdrawal: string,
): Plan {
  return {
    noteRandom: "ab",
    rows: [
      { kind: "deposit", amount: 10_000_000n, step: blankStep() },
      {
        kind: "payout",
        account,
        amount: 10_000_000n,
        withdrawal: { ...blankStep(), transactionId: withdrawal },
        ...(transfer === undefined
          ? {}
          : { transfer: { ...blankStep(), transactionId: transfer } }),
      },
    ],
  };
}

function waitingPlan(): Plan {
  return {
    noteRandom: "ab",
    rows: [
      {
        kind: "deposit",
        amount: 10_000_000n,
        step: {
          ...blankStep(),
          pinnedOutputs: [
            {
              plaintext: { amount: 10_000_000n, accumulator: "acc" },
              commitment: "commitment-1",
              nullifierHash: "nullifier-1",
            },
          ],
        },
      },
      {
        kind: "payout",
        account: alice,
        amount: 10_000_000n,
        withdrawal: { ...blankStep(), transactionId: "withdraw-tx" },
      },
    ],
  };
}
