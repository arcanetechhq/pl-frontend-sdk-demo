import {
  createPlanClient,
  planProgress,
  readPinnedPresence,
  waitingDeposit,
  type DepositInvocation,
  type PlanProgress,
  type PoolView,
} from '@arcanetech/privacy-sdk-automatization-client'
import type { Plan } from '@arcanetech/privacy-sdk-automatization-plan'
import { standConfig } from '@shared/config'

const planClient = createPlanClient({ baseUrl: standConfig.apiBase })

export interface ShownPlan {
  readonly plan: Plan
  readonly progress: PlanProgress
  readonly waitingRow: number | undefined
  readonly invocation: DepositInvocation | undefined
}

export async function loadShownPlan(
  id: string,
  pool: PoolView,
  depositor = '',
): Promise<ShownPlan> {
  const plan = await planClient.read(id)
  const presence = await readPinnedPresence(plan, pool)
  const progress = planProgress(plan, presence)
  const invocation = await planClient.depositToSign(id, depositor)
  return {
    plan,
    progress,
    invocation,
    waitingRow:
      invocation === undefined
        ? waitingDeposit(plan, progress)
        : waitingDeposit(plan, progress, invocation),
  }
}
