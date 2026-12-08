import assert from "node:assert/strict";
import test from "node:test";
import type { Plan, Step } from "@arcanetech/privacy-sdk-automatization-plan";
import type { PoolView } from "@arcanetech/privacy-sdk-automatization-client";
import {
  showProgress,
  type IdentityPorts,
  type PlanHost,
  type PlanView,
} from "../src/pages/plan/model/payout-identity.ts";

const alice = "GCCF54SH7AJBAEX6GZLJSUNXJCGSY4YBO5IJRBXETXRG6SSGUX7OSTZD";
const wallet = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const privateAddress = "stpl1secret";

test("a saved private receipt shows the owner and hides the private address", async () => {
  const host = memoryHost();
  host.saved.set(
    "plan-1",
    payoutPlan(privateAddress, undefined, "withdraw-tx"),
  );
  const view = await showProgress(portsFor(host), "plan-1", wallet, emptyPool);
  assert.equal(view.rows[1]?.heading, "GCCF54…7OSTZD Private receipt");
  assert.equal(mentionsPrivateAddress(view), false);
});

test("a saved private receipt with no owner shows only the receipt", async () => {
  const host = memoryHost();
  host.saved.set(
    "plan-1",
    payoutPlan(privateAddress, undefined, "withdraw-tx"),
  );
  const view = await showProgress(
    portsFor(host, async () => undefined),
    "plan-1",
    wallet,
    emptyPool,
  );
  assert.equal(view.rows[1]?.heading, "Private receipt");
  assert.equal(mentionsPrivateAddress(view), false);
});

test("two private transactions use remainder and private delivery", async () => {
  const host = memoryHost();
  host.saved.set(
    "plan-1",
    payoutPlan(privateAddress, "transfer-tx", "withdraw-tx"),
  );
  const view = await showProgress(portsFor(host), "plan-1", wallet, emptyPool);
  assert.deepEqual(view.rows[1]?.transactions, [
    { id: "transfer-tx", label: "Remainder" },
    { id: "withdraw-tx", label: "Private delivery" },
  ]);
  assert.equal(mentionsPrivateAddress(view), false);
});

test("two public transactions label only the withdrawal", async () => {
  const host = memoryHost();
  host.saved.set("plan-1", payoutPlan(alice, "transfer-tx", "withdraw-tx"));
  const view = await showProgress(portsFor(host), "plan-1", wallet, emptyPool);
  assert.deepEqual(view.rows[1]?.transactions, [
    { id: "transfer-tx" },
    { id: "withdraw-tx", label: "Withdrawal" },
  ]);
});

test("one transaction stays a bare id", async () => {
  const host = memoryHost();
  host.saved.set("plan-1", payoutPlan(alice, undefined, "withdraw-tx"));
  const view = await showProgress(portsFor(host), "plan-1", wallet, emptyPool);
  assert.deepEqual(view.rows[1]?.transactions, [{ id: "withdraw-tx" }]);
});

test("a waiting initial deposit can be signed", async () => {
  const host = memoryHost();
  host.saved.set("plan-1", waitingPlan());
  const view = await showProgress(portsFor(host), "plan-1", wallet, emptyPool);
  assert.equal(view.rows[0]?.status, "Waiting");
  assert.equal(view.awaitingSignature, true);
  assert.equal(view.done, 1);
  assert.equal(view.total, 2);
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

function mentionsPrivateAddress(view: PlanView): boolean {
  return /private address|stpl1/i.test(JSON.stringify(view));
}

function portsFor(
  plans: ReturnType<typeof memoryHost> = memoryHost(),
  ownerOf: IdentityPorts["ownerOf"] = async (address) =>
    address === privateAddress ? alice : undefined,
): IdentityPorts {
  return {
    decimals: 7,
    ownerOf,
    plans,
    sign: async () => "signed",
    memory: { id: "" },
  };
}

function memoryHost(): PlanHost & { saved: Map<string, Plan> } {
  const saved = new Map<string, Plan>();
  return {
    saved,
    async compose(recipients) {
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
    async replaceStepInterval(plan) {
      return plan;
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
      return {
        root: "root",
        pinnedOutputCommitments: [],
        authEntries: ["auth"],
      };
    },
    async depositToSign(id) {
      const plan = saved.get(id);
      const deposit = plan?.rows.find((row) => row.kind === "deposit");
      if (deposit === undefined || deposit.kind !== "deposit") {
        return undefined;
      }
      return {
        root: "root",
        pinnedOutputCommitments: deposit.step.pinnedOutputs.map(
          (note) => note.commitment,
        ),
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
