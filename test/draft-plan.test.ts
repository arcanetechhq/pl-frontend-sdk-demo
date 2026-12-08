import assert from "node:assert/strict";
import test from "node:test";
import type { Step } from "@arcanetech/privacy-sdk-automatization-plan";
import {
  CONNECTED_RECEIPT,
  MISMATCHED_RECIPIENT,
  PAST_PAYOUT_TIME,
  UNCHECKED_RECIPIENT,
  UNREGISTERED_RECEIPT,
  clearPreview,
  formatPayoutCountdown,
  payoutHeading,
  preparePlan,
  readPreview,
  receiptNotice,
  resolveRecipient,
  sealPlan,
  type PlanDraftClient,
  type RecipientLookup,
  type RegistryLookup,
} from "../src/features/draft-plan/index.ts";

const alice = "GCCF54SH7AJBAEX6GZLJSUNXJCGSY4YBO5IJRBXETXRG6SSGUX7OSTZD";
const bob = "GAOD5HAJRIYZDQLPYOHPM4H54BLA3OAWKYIYPOBBBD6FSJLCRRNNSPG3";
const carol = "GBMFW6J2VYKud7J4Z2J4J4J4J4J4J4J4J4J4J4J4J4J4J4J4J4J4J4";
const privateAddress = "stpl1current";
const now = 1_700_000_000_000;

const memory = new Map<string, string>();
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
  },
});

test("countdown uses days, hours, minutes, and seconds", () => {
  assert.equal(
    formatPayoutCountdown(90_061_000),
    "1 day 1 hour 1 minute 1 second",
  );
  assert.equal(formatPayoutCountdown(90_000), "1 minute 30 seconds");
  assert.equal(formatPayoutCountdown(999), "0 seconds");
  assert.equal(formatPayoutCountdown(-1), "0 seconds");
  assert.equal(formatPayoutCountdown(2 * 86_400_000), "2 days");
});

test("a registered recipient is reused until the wallet changes", async () => {
  const first = lookupScript([registered(alice)]);
  const wallet = "wallet-registered";
  const again = await resolveRecipient({
    wallet,
    account: alice,
    lookup: first.lookup,
  });
  const second = await resolveRecipient({
    wallet,
    account: alice,
    lookup: first.lookup,
  });
  assert.equal(first.calls, 1);
  assert.deepEqual(again, second);
  assert.equal(again.status, "registered");

  const other = lookupScript([registered(alice), registered(alice)]);
  await resolveRecipient({
    wallet: "wallet-other",
    account: alice,
    lookup: other.lookup,
  });
  await resolveRecipient({
    wallet,
    account: alice,
    lookup: other.lookup,
  });
  assert.equal(other.calls, 2);
});

test("an unregistered answer is asked again", async () => {
  const script = lookupScript([
    { status: "unregistered" },
    { status: "unregistered" },
  ]);
  const input = {
    wallet: "wallet-unregistered",
    account: alice,
    lookup: script.lookup,
  };
  assert.deepEqual(await resolveRecipient(input), { status: "unregistered" });
  assert.deepEqual(await resolveRecipient(input), { status: "unregistered" });
  assert.equal(script.calls, 2);
});

test("prepare keeps a public G-address and does not stamp", async () => {
  const plans = fakePlans();
  const preview = await preparePlan({
    wallet: "wallet-public",
    now,
    payouts: [{ account: alice, amount: 10n, receipt: "public" }],
    lookup: async () => {
      throw new Error("lookup should not run");
    },
    plans: plans.client,
  });
  assert.deepEqual(plans.composed, [alice]);
  assert.equal(plans.covers, 1);
  assert.deepEqual(plans.stamps, []);
  assert.equal(preview.payouts[0]?.receipt, "public");
  assert.equal(preview.payouts[0]?.account, alice);
  assert.equal(readPreview()?.payouts[0]?.account, alice);
});

test("prepare sends a private address and remembers the G-address", async () => {
  const plans = fakePlans();
  const preview = await preparePlan({
    wallet: "wallet-private",
    now,
    payouts: [{ account: alice, amount: 10n, receipt: "private" }],
    lookup: async () => registered(alice),
    plans: plans.client,
  });
  assert.deepEqual(plans.composed, [privateAddress]);
  assert.equal(preview.payouts[0]?.account, alice);
  assert.equal(preview.payouts[0]?.receipt, "private");
  assert.equal(plans.covers, 1);
  assert.deepEqual(plans.stamps, []);
  assert.equal(receiptNotice(alice, alice, "private"), CONNECTED_RECEIPT);
  assert.equal(
    payoutHeading(alice, "private"),
    "GCCF54…7OSTZD Private receipt",
  );
});

test("a private receipt needs the registered owner", async () => {
  await assert.rejects(
    preparePlan({
      wallet: "wallet-missing",
      now,
      payouts: [{ account: alice, amount: 10n, receipt: "private" }],
      lookup: async () => ({ status: "unregistered" }),
      plans: fakePlans().client,
    }),
    new Error(UNREGISTERED_RECEIPT),
  );
  await assert.rejects(
    preparePlan({
      wallet: "wallet-mismatch",
      now,
      payouts: [{ account: alice, amount: 10n, receipt: "private" }],
      lookup: async () => ({
        status: "registered",
        owner: bob,
        privateAddressStpl1: privateAddress,
      }),
      plans: fakePlans().client,
    }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, MISMATCHED_RECIPIENT);
      assert.equal(error.message.includes(bob), false);
      assert.equal(error.message.includes(privateAddress), false);
      return true;
    },
  );
});

test("a failed registry check does not block a public receipt", async () => {
  const plans = fakePlans();
  const preview = await preparePlan({
    wallet: "wallet-offline-public",
    now,
    payouts: [{ account: alice, amount: 10n, receipt: "public" }],
    lookup: async () => {
      throw new Error("offline");
    },
    plans: plans.client,
  });
  assert.equal(preview.payouts[0]?.receipt, "public");
  await assert.rejects(
    preparePlan({
      wallet: "wallet-offline-private",
      now,
      payouts: [{ account: alice, amount: 10n, receipt: "private" }],
      lookup: async () => {
        throw new Error("offline");
      },
      plans: fakePlans().client,
    }),
    new Error(UNCHECKED_RECIPIENT),
  );
});

test("undated payouts stay first and only dated payouts are stamped", async () => {
  const plans = fakePlans();
  const preview = await preparePlan({
    wallet: "wallet-order",
    now,
    payouts: [
      { account: alice, amount: 10n, receipt: "public", at: now + 5_000 },
      { account: carol, amount: 10n, receipt: "public" },
      { account: bob, amount: 10n, receipt: "public", at: now + 1_000 },
    ],
    lookup: async () => {
      throw new Error("lookup should not run");
    },
    plans: plans.client,
  });
  assert.deepEqual(plans.composed, [carol, bob, alice]);
  assert.deepEqual(plans.stamps, []);
  const sealed = fakePlans();
  await sealPlan({ preview, now, plans: sealed.client });
  assert.equal(sealed.covers, 0);
  assert.deepEqual(sealed.stamps, [
    { rowIndex: 2, role: "withdrawal", interval: 1_000n },
    { rowIndex: 3, role: "withdrawal", interval: 4_000n },
  ]);
});

test("a payout time that has passed is rejected before compose and before stamping", async () => {
  const plans = fakePlans();
  await assert.rejects(
    preparePlan({
      wallet: "wallet-past",
      now,
      payouts: [
        { account: alice, amount: 10n, receipt: "public", at: now - 1 },
      ],
      lookup: async () => {
        throw new Error("lookup should not run");
      },
      plans: plans.client,
    }),
    new Error(PAST_PAYOUT_TIME),
  );
  assert.equal(plans.composed.length, 0);
  const preview = await preparePlan({
    wallet: "wallet-past-seal",
    now,
    payouts: [
      { account: alice, amount: 10n, receipt: "public", at: now + 1_000 },
    ],
    lookup: async () => {
      throw new Error("lookup should not run");
    },
    plans: fakePlans().client,
  });
  const sealing = fakePlans();
  await assert.rejects(
    sealPlan({ preview, now: now + 1_001, plans: sealing.client }),
    new Error(PAST_PAYOUT_TIME),
  );
  assert.deepEqual(sealing.stamps, []);
});

test("a preview without a receipt kind is discarded", () => {
  clearPreview();
  const key = "plan-preview-v2";
  memory.set(
    key,
    JSON.stringify({
      plan: { noteRandom: "ab", rows: [] },
      payouts: [{ account: alice, at: now }],
    }),
  );
  assert.equal(readPreview(), undefined);
  assert.equal(memory.has(key), false);
});

function lookupScript(steps: readonly RegistryLookup[]): {
  calls: number;
  lookup: RecipientLookup;
} {
  const pending = [...steps];
  const script: { calls: number; lookup: RecipientLookup } = {
    calls: 0,
    lookup: () => {
      script.calls += 1;
      const next = pending.shift();
      if (next === undefined) {
        throw new Error("unexpected lookup");
      }
      return Promise.resolve(next);
    },
  };
  return script;
}

function registered(owner: string): RegistryLookup {
  return {
    status: "registered",
    owner,
    privateAddressStpl1: privateAddress,
  };
}

function fakePlans(): {
  client: PlanDraftClient;
  composed: string[];
  covers: number;
  stamps: { rowIndex: number; role: string; interval: bigint }[];
} {
  const state: {
    client: PlanDraftClient;
    composed: string[];
    covers: number;
    stamps: { rowIndex: number; role: string; interval: bigint }[];
  } = {
    composed: [],
    covers: 0,
    stamps: [],
    client: {
      async compose(recipients) {
        state.composed = recipients.map((recipient) => recipient.account);
        const amount = recipients.reduce(
          (sum, recipient) => sum + recipient.amount,
          0n,
        );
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
      async coverFees(plan) {
        state.covers += 1;
        return plan;
      },
      async replaceStepInterval(plan, place, interval) {
        state.stamps.push({
          rowIndex: place.rowIndex,
          role: place.role,
          interval,
        });
        return plan;
      },
    },
  };
  return state;
}

function blankStep(): Step {
  return {
    freeTokens: 0n,
    interval: 0n,
    pinnedInputs: [],
    pinnedOutputs: [],
  };
}
