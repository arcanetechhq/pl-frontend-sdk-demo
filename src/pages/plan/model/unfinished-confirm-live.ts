import { createPlanClient } from "@arcanetech/privacy-sdk-automatization-client";
import type { PlanPreview } from "@features/draft-plan";
import { standConfig } from "@shared/config";
import { signDepositAuthorization } from "./sign-deposit";
import {
  discardUnfinished,
  openProgress,
  openReview,
  retryConfirm,
  signPreview,
  type ConfirmPorts,
} from "./unfinished-confirm.ts";

const planClient = createPlanClient({ baseUrl: standConfig.apiBase });

function livePorts(): ConfirmPorts {
  return {
    plans: planClient,
    sign: (invocation, wallet) => signDepositAuthorization(invocation, wallet),
  };
}

export function openLiveReview() {
  return openReview({ plans: planClient });
}

export function openLiveProgress(id: string) {
  return openProgress({ id, plans: planClient });
}

export function signLivePreview(preview: PlanPreview, wallet: string) {
  const ports = livePorts();
  return signPreview({
    preview,
    now: Date.now(),
    wallet,
    plans: ports.plans,
    sign: ports.sign,
  });
}

export function retryLiveConfirm(wallet: string, stayOnId?: string) {
  const ports = livePorts();
  return retryConfirm({
    wallet,
    plans: ports.plans,
    sign: ports.sign,
    ...(stayOnId === undefined ? {} : { stayOnId }),
  });
}

export { discardUnfinished };
