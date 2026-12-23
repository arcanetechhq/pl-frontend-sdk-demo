import {
  ConfirmValidationError,
  PlanNotFoundError,
  type PreparedDepositInvocation,
} from "@arcanetech/privacy-sdk-automatization-client";
import {
  planId,
  planToJson,
  restorePlanValue,
  type Plan,
} from "@arcanetech/privacy-sdk-automatization-plan";
import {
  clearPreview,
  readPreview,
  sealPlan,
  type PlanDraftClient,
  type PlanPreview,
} from "../../../features/draft-plan/index.ts";
import type { PlanHost } from "./payout-identity.ts";

const SEALED_KEY = "plan-sealed-v1";
export const PLAN_CREATION_FAILED = "Plan creation failed";

export interface ConfirmPorts {
  readonly plans: PlanHost;
  readonly sign: (
    invocation: PreparedDepositInvocation,
    wallet: string,
  ) => Promise<string>;
}

export function readSealedPlan(): Plan | undefined {
  const raw = sessionStorage.getItem(SEALED_KEY);
  if (raw === null) {
    return undefined;
  }
  try {
    return restorePlanValue(JSON.parse(raw)) as Plan;
  } catch {
    sessionStorage.removeItem(SEALED_KEY);
    return undefined;
  }
}

export async function signPreview(input: {
  readonly preview: PlanPreview;
  readonly now: number;
  readonly wallet: string;
  readonly plans: PlanHost;
  readonly sign: ConfirmPorts["sign"];
}): Promise<ConfirmOutcome> {
  const sealed = await sealPlan({
    preview: input.preview,
    now: input.now,
    plans: draftClient(input.plans),
  });
  const invocation = await input.plans.initialDepositInvocation(
    sealed,
    input.wallet,
  );
  const signature = await input.sign(invocation, input.wallet);
  saveSealedPlan(sealed);
  return confirmSealed(input.plans, sealed, signature, input.wallet);
}

export type ConfirmOutcome =
  | { readonly page: "progress"; readonly id: string }
  | { readonly page: "review"; readonly error: string };

export type RetryOutcome =
  | { readonly page: "progress"; readonly id: string }
  | { readonly page: "review"; readonly error: string }
  | { readonly page: "failed"; readonly error: string };

export function discardUnfinished(): void {
  clearFinishedConfirm();
}

export async function retryConfirm(input: {
  readonly wallet: string;
  readonly plans: PlanHost;
  readonly sign: ConfirmPorts["sign"];
  readonly stayOnId?: string;
}): Promise<RetryOutcome> {
  const sealed = readSealedPlan();
  if (sealed === undefined) {
    throw new Error("No sealed Plan to retry");
  }
  try {
    const invocation = await input.plans.initialDepositInvocation(
      sealed,
      input.wallet,
    );
    const signature = await input.sign(invocation, input.wallet);
    const saved = await input.plans.confirm(sealed, signature, input.wallet);
    clearFinishedConfirm();
    return {
      page: "progress",
      id: input.stayOnId ?? saved.id,
    };
  } catch (error) {
    if (error instanceof ConfirmValidationError) {
      clearSealedPlan();
      return { page: "review", error: error.message };
    }
    return { page: "failed", error: PLAN_CREATION_FAILED };
  }
}

export type ReviewOutcome =
  | { readonly page: "empty" }
  | { readonly page: "review"; readonly preview: PlanPreview }
  | { readonly page: "progress"; readonly id: string }
  | { readonly page: "failed"; readonly error: string }
  | { readonly page: "error"; readonly error: string };

export type ProgressOutcome =
  | { readonly page: "progress"; readonly id: string; readonly plan: Plan }
  | { readonly page: "failed"; readonly error: string }
  | { readonly page: "not-found" }
  | { readonly page: "error"; readonly error: string };

export async function openProgress(input: {
  readonly id: string;
  readonly plans: PlanHost;
}): Promise<ProgressOutcome> {
  try {
    const plan = await input.plans.read(input.id);
    if (await shouldClearSessionForProgress(input.id)) {
      clearFinishedConfirm();
    }
    return { page: "progress", id: input.id, plan };
  } catch (error) {
    if (error instanceof PlanNotFoundError) {
      if (await sealedMatches(input.id)) {
        return { page: "failed", error: PLAN_CREATION_FAILED };
      }
      return { page: "not-found" };
    }
    return {
      page: "error",
      error: error instanceof Error ? error.message : "Request failed",
    };
  }
}

async function sealedMatches(id: string): Promise<boolean> {
  const sealed = readSealedPlan();
  if (sealed === undefined) {
    return false;
  }
  return (await planId(sealed)) === id;
}

async function shouldClearSessionForProgress(id: string): Promise<boolean> {
  const sealed = readSealedPlan();
  if (sealed === undefined) {
    return true;
  }
  return (await planId(sealed)) === id;
}

export async function openReview(input: {
  readonly plans: PlanHost;
}): Promise<ReviewOutcome> {
  const sealed = readSealedPlan();
  if (sealed !== undefined) {
    return readSealedOutcome(input.plans, sealed);
  }
  const preview = readPreview();
  if (preview === undefined) {
    return { page: "empty" };
  }
  return { page: "review", preview };
}

async function readSealedOutcome(
  plans: PlanHost,
  sealed: Plan,
): Promise<ReviewOutcome> {
  const id = await planId(sealed);
  try {
    await plans.read(id);
    clearFinishedConfirm();
    return { page: "progress", id };
  } catch (error) {
    if (error instanceof PlanNotFoundError) {
      return { page: "failed", error: PLAN_CREATION_FAILED };
    }
    return {
      page: "error",
      error: error instanceof Error ? error.message : "Request failed",
    };
  }
}

async function confirmSealed(
  plans: PlanHost,
  sealed: Plan,
  signature: string,
  wallet: string,
): Promise<ConfirmOutcome> {
  try {
    const saved = await plans.confirm(sealed, signature, wallet);
    clearFinishedConfirm();
    return { page: "progress", id: saved.id };
  } catch (error) {
    if (error instanceof ConfirmValidationError) {
      clearSealedPlan();
      return { page: "review", error: error.message };
    }
    return { page: "progress", id: await planId(sealed) };
  }
}

function saveSealedPlan(plan: Plan): void {
  sessionStorage.setItem(SEALED_KEY, JSON.stringify(planToJson(plan)));
}

function clearSealedPlan(): void {
  sessionStorage.removeItem(SEALED_KEY);
}

function clearFinishedConfirm(): void {
  clearPreview();
  clearSealedPlan();
}

function draftClient(plans: PlanHost): PlanDraftClient {
  return {
    compose: (recipients) => plans.compose(recipients),
    replaceStepInterval: (plan, place, interval) =>
      plans.replaceStepInterval(plan, place, interval),
    coverFees: (plan) => plans.coverFees(plan),
  };
}
