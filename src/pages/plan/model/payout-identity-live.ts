import { createPlanClient } from "@arcanetech/privacy-sdk-automatization-client";
import type { PoolView } from "@arcanetech/privacy-sdk-automatization-client";
import { getPrivacyClient } from "@shared/api/privacy";
import { ownerOfPrivateAddress } from "@shared/api/privacy/registry-owner";
import { env, standConfig } from "@shared/config";
import { signDepositAuthorization } from "./sign-deposit";
import {
  discardReview,
  inspectRecipient as inspect,
  openReview as open,
  readReview as read,
  showProgress,
  signProgressDeposit,
  signReview as sign,
  type IdentityPorts,
  type PayoutDraft,
  type PlanView,
  type ProgressMemory,
  type ReviewResult,
} from "./payout-identity.ts";

const PREVIEW_KEY = "plan-preview-v1";
const planClient = createPlanClient({ baseUrl: standConfig.apiBase });
const memory: ProgressMemory = { id: "" };

function livePorts(): IdentityPorts {
  return {
    now: () => Date.now(),
    decimals: env.assetDecimals,
    lookup: async (account, wallet) => {
      const status = await getPrivacyClient().checkRegistrationStatus({
        address: account,
        walletPublicKey: wallet,
      });
      return {
        status: status.status,
        ...(status.owner === undefined ? {} : { owner: status.owner }),
        ...(status.privateAddressStpl1
          ? { privateAddress: status.privateAddressStpl1 }
          : {}),
      };
    },
    ownerOf: (address, wallet) => ownerOfPrivateAddress(address, wallet),
    plans: planClient,
    storage: {
      read: () => sessionStorage.getItem(PREVIEW_KEY),
      write: (value) => {
        sessionStorage.setItem(PREVIEW_KEY, value);
      },
      clear: () => {
        sessionStorage.removeItem(PREVIEW_KEY);
      },
    },
    sign: (invocation, wallet) => signDepositAuthorization(invocation, wallet),
    memory,
  };
}

export function inspectRecipient(
  account: string,
  wallet: string,
): ReturnType<typeof inspect> {
  return inspect(livePorts(), account, wallet);
}

export function openReview(
  drafts: readonly PayoutDraft[],
  wallet: string,
): Promise<ReviewResult> {
  return open(livePorts(), drafts, wallet);
}

export function readReview(wallet: string): PlanView | undefined {
  return read(livePorts(), wallet);
}

export function discardReviewSession(): void {
  discardReview(livePorts());
}

export function signReview(wallet: string): Promise<{ id: string }> {
  return sign(livePorts(), wallet);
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

export { receiptNotice } from "./payout-identity.ts";
export type { PayoutDraft, PlanView };
