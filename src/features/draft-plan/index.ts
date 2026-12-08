import {
  planToJson,
  restorePlanValue,
  type Plan,
} from "@arcanetech/privacy-sdk-automatization-plan";

const PREVIEW_KEY = "plan-preview-v2";
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const UNREGISTERED_RECEIPT =
  "An Unregistered recipient can receive only a Public receipt.";
export const MISMATCHED_RECIPIENT =
  "This account cannot receive a Private receipt.";
export const UNCHECKED_RECIPIENT = "Couldn't check this recipient.";
export const CONNECTED_RECEIPT =
  "This Private receipt goes to the connected account. Another wallet cannot spend it.";
export const PAST_PAYOUT_TIME = "Payout time must be in the future.";

export type ReceiptKind = "public" | "private";

export interface DraftPayout {
  readonly account: string;
  readonly amount: bigint;
  readonly at?: number;
  readonly receipt: ReceiptKind;
}

export interface RegistryLookup {
  readonly status: string;
  readonly owner?: string;
  readonly privateAddressStpl1?: string;
}

export interface RecipientLookup {
  (input: {
    readonly address: string;
    readonly walletPublicKey: string;
  }): Promise<RegistryLookup>;
}

export interface PlanDraftClient {
  compose(
    recipients: readonly {
      readonly account: string;
      readonly amount: bigint;
      readonly delivery?: ReceiptKind;
    }[],
  ): Promise<Plan>;
  replaceStepInterval(
    plan: Plan,
    place: {
      readonly rowIndex: number;
      readonly role: "deposit" | "transfer" | "withdrawal";
    },
    interval: bigint,
  ): Promise<Plan>;
  coverFees(plan: Plan): Promise<Plan>;
}

export interface PlanPayoutPreview {
  readonly account: string;
  readonly receipt: ReceiptKind;
  readonly at?: number;
}

export interface PlanPreview {
  readonly plan: Plan;
  readonly payouts: readonly PlanPayoutPreview[];
}

export type RecipientResolution =
  | { readonly status: "registered"; readonly privateAddress: string }
  | { readonly status: "unregistered" }
  | { readonly status: "mismatch" };

interface ResolvedPayout extends DraftPayout {
  readonly composeAccount: string;
}

let cacheWallet = "";
let registeredByAccount = new Map<string, string>();

export function payoutHeading(account: string, receipt: ReceiptKind): string {
  const name = receipt === "private" ? "Private receipt" : "Public receipt";
  return `${shorten(account)} ${name}`;
}

export function receiptNotice(
  account: string,
  wallet: string,
  receipt: ReceiptKind,
): string | undefined {
  if (receipt === "private" && account === wallet) {
    return CONNECTED_RECEIPT;
  }
  return undefined;
}

export function formatPayoutTime(at: number): string {
  const date = new Date(at);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatPayoutCountdown(remainingMs: number): string {
  const seconds = Math.floor(remainingMs / SECOND);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "0 seconds";
  }
  return [
    unit(Math.floor(seconds / (DAY / SECOND)), "day"),
    unit(Math.floor((seconds % (DAY / SECOND)) / (HOUR / SECOND)), "hour"),
    unit(Math.floor((seconds % (HOUR / SECOND)) / (MINUTE / SECOND)), "minute"),
    unit(seconds % (MINUTE / SECOND), "second"),
  ]
    .filter((part) => part.length > 0)
    .join(" ");
}

export async function resolveRecipient(input: {
  readonly wallet: string;
  readonly account: string;
  readonly lookup: RecipientLookup;
}): Promise<RecipientResolution> {
  const found = await loadRecipient(input.wallet, input.account, input.lookup);
  if (found.status === "registered") {
    return found;
  }
  if (found.status === "mismatch") {
    return { status: "mismatch" };
  }
  return { status: "unregistered" };
}

export async function preparePlan(input: {
  readonly wallet: string;
  readonly now: number;
  readonly payouts: readonly DraftPayout[];
  readonly lookup: RecipientLookup;
  readonly plans: PlanDraftClient;
}): Promise<PlanPreview> {
  const ordered = sortPayouts(await resolvePayouts(input));
  intervalsFor(ordered, input.now);
  const composed = await input.plans.compose(
    ordered.map((payout) => ({
      account: payout.composeAccount,
      amount: payout.amount,
      delivery: payout.receipt,
    })),
  );
  const covered = await input.plans.coverFees(composed);
  const preview: PlanPreview = {
    plan: covered,
    payouts: ordered.map((payout) => ({
      account: payout.account,
      receipt: payout.receipt,
      ...(payout.at === undefined ? {} : { at: payout.at }),
    })),
  };
  savePreview(preview);
  return preview;
}

export async function sealPlan(input: {
  readonly preview: PlanPreview;
  readonly now: number;
  readonly plans: PlanDraftClient;
}): Promise<Plan> {
  const intervals = intervalsFor(input.preview.payouts, input.now);
  let plan = input.preview.plan;
  let payoutIndex = 0;
  for (const [rowIndex, row] of plan.rows.entries()) {
    if (row.kind !== "payout") {
      continue;
    }
    const interval = intervals[payoutIndex];
    payoutIndex += 1;
    if (interval === undefined) {
      continue;
    }
    plan = await input.plans.replaceStepInterval(
      plan,
      { rowIndex, role: "withdrawal" },
      interval,
    );
  }
  return plan;
}

export function readPreview(): PlanPreview | undefined {
  const raw = sessionStorage.getItem(PREVIEW_KEY);
  if (raw === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const preview = previewFrom(parsed);
    if (preview === undefined) {
      sessionStorage.removeItem(PREVIEW_KEY);
    }
    return preview;
  } catch {
    sessionStorage.removeItem(PREVIEW_KEY);
    return undefined;
  }
}

export function clearPreview(): void {
  sessionStorage.removeItem(PREVIEW_KEY);
}

function savePreview(preview: PlanPreview): void {
  sessionStorage.setItem(
    PREVIEW_KEY,
    JSON.stringify({
      plan: planToJson(preview.plan),
      payouts: preview.payouts,
    }),
  );
}

async function resolvePayouts(input: {
  readonly wallet: string;
  readonly payouts: readonly DraftPayout[];
  readonly lookup: RecipientLookup;
}): Promise<ResolvedPayout[]> {
  const resolved: ResolvedPayout[] = [];
  for (const payout of input.payouts) {
    if (payout.receipt === "public") {
      resolved.push({ ...payout, composeAccount: payout.account });
      continue;
    }
    let found: LoadedRecipient;
    try {
      found = await loadRecipient(input.wallet, payout.account, input.lookup);
    } catch {
      throw new Error(UNCHECKED_RECIPIENT);
    }
    if (found.status === "mismatch") {
      throw new Error(MISMATCHED_RECIPIENT);
    }
    if (found.status !== "registered") {
      throw new Error(UNREGISTERED_RECEIPT);
    }
    resolved.push({ ...payout, composeAccount: found.privateAddress });
  }
  return resolved;
}

type LoadedRecipient =
  | { readonly status: "registered"; readonly privateAddress: string }
  | { readonly status: "unregistered" }
  | { readonly status: "mismatch" };

async function loadRecipient(
  wallet: string,
  account: string,
  lookup: RecipientLookup,
): Promise<LoadedRecipient> {
  const cache = cacheFor(wallet);
  const cached = cache.get(account);
  if (cached !== undefined) {
    return { status: "registered", privateAddress: cached };
  }
  const found = await lookup({ address: account, walletPublicKey: wallet });
  const privateAddress = found.privateAddressStpl1;
  if (found.status !== "registered" || privateAddress === undefined) {
    return { status: "unregistered" };
  }
  if (found.owner !== account) {
    return { status: "mismatch" };
  }
  cache.set(account, privateAddress);
  return { status: "registered", privateAddress };
}

function cacheFor(wallet: string): Map<string, string> {
  if (wallet !== cacheWallet) {
    cacheWallet = wallet;
    registeredByAccount = new Map();
  }
  return registeredByAccount;
}

function sortPayouts(payouts: readonly ResolvedPayout[]): ResolvedPayout[] {
  return [...payouts].sort((left, right) => {
    if (left.at === undefined && right.at === undefined) {
      return 0;
    }
    if (left.at === undefined) {
      return -1;
    }
    if (right.at === undefined) {
      return 1;
    }
    return left.at - right.at;
  });
}

function intervalsFor(
  payouts: readonly { readonly at?: number }[],
  now: number,
): (bigint | undefined)[] {
  let previous = now;
  return payouts.map((payout) => {
    if (payout.at === undefined) {
      return undefined;
    }
    if (payout.at < previous) {
      throw new Error(PAST_PAYOUT_TIME);
    }
    const interval = BigInt(payout.at - previous);
    previous = payout.at;
    return interval;
  });
}

function previewFrom(parsed: unknown): PlanPreview | undefined {
  if (typeof parsed !== "object" || parsed === null) {
    return undefined;
  }
  const body = parsed as { plan?: unknown; payouts?: unknown };
  if (!Array.isArray(body.payouts)) {
    return undefined;
  }
  const payouts: PlanPayoutPreview[] = [];
  for (const value of body.payouts) {
    const payout = payoutFrom(value);
    if (payout === undefined) {
      return undefined;
    }
    payouts.push(payout);
  }
  return {
    plan: restorePlanValue(body.plan) as Plan,
    payouts,
  };
}

function payoutFrom(value: unknown): PlanPayoutPreview | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as {
    account?: unknown;
    receipt?: unknown;
    at?: unknown;
  };
  if (typeof record.account !== "string") {
    return undefined;
  }
  if (record.receipt !== "public" && record.receipt !== "private") {
    return undefined;
  }
  if (record.at !== undefined && typeof record.at !== "number") {
    return undefined;
  }
  return {
    account: record.account,
    receipt: record.receipt,
    ...(record.at === undefined ? {} : { at: record.at }),
  };
}

function unit(count: number, name: string): string {
  if (count === 0) {
    return "";
  }
  return `${count.toString()} ${name}${count === 1 ? "" : "s"}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function shorten(value: string): string {
  if (value.length <= 16) {
    return value;
  }
  return `${value.slice(0, 6)}…${value.slice(-6)}`;
}
