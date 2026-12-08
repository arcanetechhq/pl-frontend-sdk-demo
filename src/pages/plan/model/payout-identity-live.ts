import { createPlanClient } from "@arcanetech/privacy-sdk-automatization-client";
import type { PoolView } from "@arcanetech/privacy-sdk-automatization-client";
import { ownerOfPrivateAddress } from "@shared/api/privacy/registry-owner";
import { env, standConfig } from "@shared/config";
import { signDepositAuthorization } from "./sign-deposit";
import {
  showProgress,
  signProgressDeposit,
  type IdentityPorts,
  type PlanView,
  type ProgressMemory,
} from "./payout-identity.ts";

const planClient = createPlanClient({ baseUrl: standConfig.apiBase });
const memory: ProgressMemory = { id: "" };

function livePorts(): IdentityPorts {
  return {
    decimals: env.assetDecimals,
    ownerOf: (address, wallet) => ownerOfPrivateAddress(address, wallet),
    plans: planClient,
    sign: (invocation, wallet) => signDepositAuthorization(invocation, wallet),
    memory,
  };
}

export function showPlanProgress(
  id: string,
  wallet: string,
  pool: PoolView,
): Promise<PlanView> {
  return showProgress(livePorts(), id, wallet, pool);
}

export function signPlanDeposit(id: string, wallet: string): Promise<void> {
  return signProgressDeposit(livePorts(), id, wallet);
}

export type { PlanView };
