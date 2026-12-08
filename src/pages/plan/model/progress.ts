import {
  createPlanClient,
  planProgress,
  readPinnedPresence,
  waitingDeposit,
  type DepositInvocation,
  type PlanProgress,
  type PoolView,
} from "@arcanetech/privacy-sdk-automatization-client";
import type { Plan } from "@arcanetech/privacy-sdk-automatization-plan";
import { standConfig } from "@shared/config";
import { requestDepositSigning } from "../api/signing-job";

const planClient = createPlanClient({ baseUrl: standConfig.apiBase });

async function depositInvocation(
  id: string,
  depositor: string,
  plan: Plan,
  progress: PlanProgress,
  current: ShownPlan | undefined,
): Promise<DepositInvocation | undefined> {
  if (!unsignedDeposit(plan, progress)) {
    return undefined;
  }
  const held = current?.invocation;
  if (
    held !== undefined &&
    waitingDeposit(plan, progress, held) !== undefined
  ) {
    return held;
  }
  return requestDepositSigning(id, depositor);
}

function unsignedDeposit(plan: Plan, progress: PlanProgress): boolean {
  return plan.rows.some((row, index) => {
    const shown = progress.rows[index];
    return (
      row.kind === "deposit" &&
      shown?.kind === "deposit" &&
      !shown.step.executed &&
      row.step.transactionId === undefined
    );
  });
}

export interface ShownPlan {
  readonly plan: Plan;
  readonly progress: PlanProgress;
  readonly waitingRow: number | undefined;
  readonly invocation: DepositInvocation | undefined;
}

export async function loadShownPlan(
  id: string,
  pool: PoolView,
  depositor = "",
  current?: ShownPlan,
): Promise<ShownPlan> {
  const plan = await planClient.read(id);
  const presence = await readPinnedPresence(plan, pool);
  const progress = planProgress(plan, presence);
  const invocation = await depositInvocation(
    id,
    depositor,
    plan,
    progress,
    current,
  );
  return {
    plan,
    progress,
    invocation,
    waitingRow: waitingDeposit(plan, progress, invocation),
  };
}
