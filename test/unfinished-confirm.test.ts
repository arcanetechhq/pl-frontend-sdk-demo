import assert from "node:assert/strict";
import test from "node:test";
import {
  ConfirmValidationError,
  PlanNotFoundError,
  type PreparedDepositInvocation,
} from "@arcanetech/privacy-sdk-automatization-client";
import {
  planToJson,
  type Plan,
  type Step,
} from "@arcanetech/privacy-sdk-automatization-plan";
import {
  readPreview,
  type PlanPreview,
} from "../src/features/draft-plan/index.ts";
import type { PlanHost } from "../src/pages/plan/model/payout-identity.ts";
import {
  discardUnfinished,
  openProgress,
  openReview,
  readSealedPlan,
  retryConfirm,
  signPreview,
} from "../src/pages/plan/model/unfinished-confirm.ts";

const alice = "GCCF54SH7AJBAEX6GZLJSUNXJCGSY4YBO5IJRBXETXRG6SSGUX7OSTZD";
const wallet = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const now = 1_700_000_000_000;
const remainderCommitment = "commitment-remainder";
const remainderPlanId =
  "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4";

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

test("first Sign stores the sealed Plan after the wallet signs and before Confirm", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  const host = memoryHost();
  let sealedWhenConfirmStarted: Plan | undefined;
  let signed = 0;
  host.confirm = async (plan) => {
    sealedWhenConfirmStarted = readSealedPlan();
    host.saved.set(remainderPlanId, plan);
    return { id: remainderPlanId };
  };

  await signPreview({
    preview,
    now,
    wallet,
    plans: host,
    sign: async () => {
      signed += 1;
      assert.equal(readSealedPlan(), undefined);
      return "wallet-signature";
    },
  });

  assert.deepEqual(host.seals, []);
  assert.equal(signed, 1);
  assert.deepEqual(sealedWhenConfirmStarted, preview.plan);
  assert.equal(
    JSON.stringify([...memory.values()]).includes("wallet-signature"),
    false,
  );
});

test("wallet refusal does not store a sealed Plan", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  const host = memoryHost();

  await assert.rejects(
    signPreview({
      preview,
      now,
      wallet,
      plans: host,
      sign: async () => {
        throw new Error("Wallet did not sign");
      },
    }),
    new Error("Wallet did not sign"),
  );

  assert.equal(readSealedPlan(), undefined);
  assert.equal(host.saved.size, 0);
});

test("successful Confirm, including recovery, clears preview and sealed Plan and returns the Plan ID", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  const host = memoryHost();

  const outcome = await signPreview({
    preview,
    now,
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
  });

  assert.deepEqual(outcome, { page: "progress", id: remainderPlanId });
  assert.equal(readPreview(), undefined);
  assert.equal(readSealedPlan(), undefined);
});

test("Confirm validation clears only the sealed Plan and stays on review", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  const host = memoryHost();
  host.confirm = async () => {
    throw new ConfirmValidationError("Initial Deposit has no pinned outputs");
  };

  const outcome = await signPreview({
    preview,
    now,
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
  });

  assert.deepEqual(outcome, {
    page: "review",
    error: "Initial Deposit has no pinned outputs",
  });
  assert.equal(readSealedPlan(), undefined);
  assert.deepEqual(readPreview()?.plan, preview.plan);
});

test("other Confirm failure keeps the sealed Plan and opens the computed Plan ID", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  const host = memoryHost();
  host.confirm = async () => {
    throw new Error("Confirm did not return");
  };

  const outcome = await signPreview({
    preview,
    now,
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
  });

  assert.deepEqual(outcome, { page: "progress", id: remainderPlanId });
  assert.deepEqual(readSealedPlan(), preview.plan);
  assert.deepEqual(readPreview()?.plan, preview.plan);
});

test("opening review with a found sealed Plan clears session and shows progress", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();
  host.saved.set(remainderPlanId, preview.plan);

  const outcome = await openReview({ plans: host });

  assert.deepEqual(outcome, { page: "progress", id: remainderPlanId });
  assert.equal(readPreview(), undefined);
  assert.equal(readSealedPlan(), undefined);
});

test("opening review with a missing sealed Plan shows Plan creation failed", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();

  const outcome = await openReview({ plans: host });

  assert.deepEqual(outcome, {
    page: "failed",
    error: "Plan creation failed",
  });
  assert.deepEqual(readSealedPlan(), preview.plan);
  assert.deepEqual(readPreview()?.plan, preview.plan);
});

test("opening progress reads the URL Plan ID and clears session when found", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();
  host.saved.set(remainderPlanId, preview.plan);

  const outcome = await openProgress({
    id: remainderPlanId,
    plans: host,
  });

  assert.equal(outcome.page, "progress");
  assert.equal(outcome.page === "progress" ? outcome.id : "", remainderPlanId);
  assert.equal(readPreview(), undefined);
  assert.equal(readSealedPlan(), undefined);
});

test("opening progress with a missing matching sealed Plan shows Plan creation failed", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();

  const outcome = await openProgress({
    id: remainderPlanId,
    plans: host,
  });

  assert.deepEqual(outcome, {
    page: "failed",
    error: "Plan creation failed",
  });
  assert.deepEqual(readSealedPlan(), preview.plan);
});

test("opening progress with a missing Plan and no matching sealed Plan is not found", async () => {
  memory.clear();
  const host = memoryHost();

  const outcome = await openProgress({
    id: remainderPlanId,
    plans: host,
  });

  assert.deepEqual(outcome, { page: "not-found" });
});

test("a sealed Plan matches progress only when its Plan ID equals the URL id", async () => {
  memory.clear();
  const preview = previewPlan();
  saveSealed(preview.plan);
  const host = memoryHost();

  const outcome = await openProgress({
    id: "other-plan-id",
    plans: host,
  });

  assert.deepEqual(outcome, { page: "not-found" });
  assert.deepEqual(readSealedPlan(), preview.plan);
});

test("opening progress for a found URL Plan leaves a sealed Plan with a different Plan ID", async () => {
  memory.clear();
  const preview = previewPlan();
  const other = otherPlan();
  savePreview(preview);
  saveSealed(other);
  const host = memoryHost();
  host.saved.set(remainderPlanId, preview.plan);

  const outcome = await openProgress({
    id: remainderPlanId,
    plans: host,
  });

  assert.equal(outcome.page, "progress");
  assert.equal(outcome.page === "progress" ? outcome.id : "", remainderPlanId);
  assert.deepEqual(readSealedPlan(), other);
  assert.deepEqual(readPreview()?.plan, preview.plan);
});

test("a progress read error that is not a missing Plan is shown without Retry", async () => {
  memory.clear();
  const preview = previewPlan();
  saveSealed(preview.plan);
  const host = memoryHost();
  host.read = async () => {
    throw new Error("Plan service unavailable");
  };

  const outcome = await openProgress({
    id: remainderPlanId,
    plans: host,
  });

  assert.deepEqual(outcome, {
    page: "error",
    error: "Plan service unavailable",
  });
  assert.deepEqual(readSealedPlan(), preview.plan);
});

test("a missing Plan is detected with PlanNotFoundError, not the service text", async () => {
  memory.clear();
  const preview = previewPlan();
  saveSealed(preview.plan);
  const host = memoryHost();
  host.read = async () => {
    throw new Error("Plan was not found");
  };

  const progress = await openProgress({
    id: remainderPlanId,
    plans: host,
  });
  const review = await openReview({ plans: host });

  assert.deepEqual(progress, {
    page: "error",
    error: "Plan was not found",
  });
  assert.deepEqual(review, {
    page: "error",
    error: "Plan was not found",
  });
});

test("opening review without a sealed Plan shows the preview", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  const host = memoryHost();

  const outcome = await openReview({ plans: host });

  assert.equal(outcome.page, "review");
  assert.deepEqual(
    outcome.page === "review" ? outcome.preview.plan : undefined,
    preview.plan,
  );
});

test("review Retry success opens progress for the Plan ID", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();

  const outcome = await retryConfirm({
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
  });

  assert.deepEqual(outcome, { page: "progress", id: remainderPlanId });
  assert.equal(readPreview(), undefined);
  assert.equal(readSealedPlan(), undefined);
});

test("Retry signs and Confirms the stored sealed Plan without sealing again", async () => {
  memory.clear();
  const preview = datedPreview();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();
  let confirmed: Plan | undefined;
  host.confirm = async (plan) => {
    confirmed = plan;
    host.saved.set(remainderPlanId, plan);
    return { id: remainderPlanId };
  };

  const outcome = await retryConfirm({
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
    stayOnId: remainderPlanId,
  });

  assert.deepEqual(host.seals, []);
  assert.deepEqual(confirmed, preview.plan);
  assert.deepEqual(outcome, { page: "progress", id: remainderPlanId });
  assert.equal(readPreview(), undefined);
  assert.equal(readSealedPlan(), undefined);
});

test("Retry validation returns to the review form with the error", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();
  host.confirm = async () => {
    throw new ConfirmValidationError("Plan ID does not match the initial Deposit");
  };

  const outcome = await retryConfirm({
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
  });

  assert.deepEqual(outcome, {
    page: "review",
    error: "Plan ID does not match the initial Deposit",
  });
  assert.equal(readSealedPlan(), undefined);
  assert.deepEqual(readPreview()?.plan, preview.plan);
});

test("other Retry failure keeps the sealed Plan and shows Plan creation failed", async () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);
  const host = memoryHost();
  host.confirm = async () => {
    throw new Error("Confirm did not return");
  };

  const outcome = await retryConfirm({
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
    stayOnId: remainderPlanId,
  });

  assert.deepEqual(outcome, {
    page: "failed",
    error: "Plan creation failed",
  });
  assert.deepEqual(readSealedPlan(), preview.plan);
});

test("Discard clears preview and sealed Plan", () => {
  memory.clear();
  const preview = previewPlan();
  savePreview(preview);
  saveSealed(preview.plan);

  discardUnfinished();

  assert.equal(readPreview(), undefined);
  assert.equal(readSealedPlan(), undefined);
});

test("first Sign stamps dated payouts from now before asking the wallet", async () => {
  memory.clear();
  const preview = datedPreview();
  savePreview(preview);
  const host = memoryHost();

  await signPreview({
    preview,
    now,
    wallet,
    plans: host,
    sign: async () => "wallet-signature",
  });

  assert.deepEqual(host.seals, [
    { rowIndex: 1, role: "withdrawal", interval: 5_000n },
  ]);
});

test("a review read error that is not a missing Plan is shown without Retry", async () => {
  memory.clear();
  const preview = previewPlan();
  saveSealed(preview.plan);
  const host = memoryHost();
  host.read = async () => {
    throw new Error("Plan service unavailable");
  };

  const outcome = await openReview({ plans: host });

  assert.deepEqual(outcome, {
    page: "error",
    error: "Plan service unavailable",
  });
});

function saveSealed(plan: Plan): void {
  sessionStorage.setItem("plan-sealed-v1", JSON.stringify(planToJson(plan)));
}

function savePreview(preview: PlanPreview): void {
  sessionStorage.setItem(
    "plan-preview-v2",
    JSON.stringify({
      plan: planToJson(preview.plan),
      payouts: preview.payouts,
    }),
  );
}

function previewPlan(): PlanPreview {
  return {
    plan: remainderPlan(),
    payouts: [{ account: alice, receipt: "public" }],
  };
}

function datedPreview(): PlanPreview {
  return {
    plan: remainderPlan(),
    payouts: [{ account: alice, receipt: "public", at: now + 5_000 }],
  };
}

function remainderPlan(): Plan {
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
              commitment: remainderCommitment,
              nullifierHash: "nullifier-remainder",
            },
          ],
        },
      },
      {
        kind: "payout",
        account: alice,
        amount: 10_000_000n,
        withdrawal: blankStep(),
      },
    ],
  };
}

function otherPlan(): Plan {
  return {
    noteRandom: "cd",
    rows: [
      {
        kind: "deposit",
        amount: 10_000_000n,
        step: {
          ...blankStep(),
          pinnedOutputs: [
            {
              plaintext: { amount: 10_000_000n, accumulator: "acc" },
              commitment: "commitment-other",
              nullifierHash: "nullifier-other",
            },
          ],
        },
      },
      {
        kind: "payout",
        account: alice,
        amount: 10_000_000n,
        withdrawal: blankStep(),
      },
    ],
  };
}

function memoryHost(): PlanHost & {
  saved: Map<string, Plan>;
  seals: { rowIndex: number; role: string; interval: bigint }[];
} {
  const saved = new Map<string, Plan>();
  const host: PlanHost & {
    saved: Map<string, Plan>;
    seals: { rowIndex: number; role: string; interval: bigint }[];
  } = {
    saved,
    seals: [],
    async compose() {
      throw new Error("compose should not run");
    },
    async replaceStepInterval(plan, place, interval) {
      host.seals.push({
        rowIndex: place.rowIndex,
        role: place.role,
        interval,
      });
      return plan;
    },
    async coverFees(plan) {
      return plan;
    },
    async confirm(plan) {
      saved.set(remainderPlanId, plan);
      return { id: remainderPlanId };
    },
    async read(id) {
      const plan = saved.get(id);
      if (plan === undefined) {
        throw new PlanNotFoundError();
      }
      return plan;
    },
    async initialDepositInvocation() {
      return invocation();
    },
    async depositToSign() {
      return invocation();
    },
    async authorizeDeposit() {
      return undefined;
    },
  };
  return host;
}

function invocation(): PreparedDepositInvocation {
  return {
    root: "root",
    pinnedOutputCommitments: [remainderCommitment],
    authEntries: ["auth"],
  };
}

function blankStep(): Step {
  return {
    freeTokens: 0n,
    interval: 0n,
    pinnedInputs: [],
    pinnedOutputs: [],
  };
}
