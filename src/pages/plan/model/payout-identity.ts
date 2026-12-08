import {
  planProgress,
  readPinnedPresence,
  waitingDeposit,
  type PlanProgress,
  type PoolView,
  type PreparedDepositInvocation,
} from "@arcanetech/privacy-sdk-automatization-client";
import {
  planToJson,
  restorePlanValue,
  type Plan,
  type Row,
} from "@arcanetech/privacy-sdk-automatization-plan";
import { comparePayoutTime, payoutIntervals } from "./schedule.ts";

export const UNREGISTERED_RECEIPT =
  "An Unregistered recipient can receive only a Public receipt.";
export const MISMATCHED_RECIPIENT =
  "This account cannot receive a Private receipt.";
export const UNCHECKED_RECIPIENT = "Couldn't check this recipient.";
export const CONNECTED_RECEIPT =
  "This Private receipt goes to the connected account. Another wallet cannot spend it.";

export interface PayoutDraft {
  readonly account: string;
  readonly amount: bigint;
  readonly at?: number;
  readonly receipt: "public" | "private";
}

export interface PlanTransactionView {
  readonly id: string;
  readonly label?: string;
}

export interface PlanRowView {
  readonly heading: string;
  readonly amount: string;
  readonly notice?: string;
  readonly details: readonly string[];
  readonly status?: "Waiting" | "Pending" | "Done";
  readonly transactions: readonly PlanTransactionView[];
}

export interface PlanView {
  readonly rows: readonly PlanRowView[];
  readonly done?: number;
  readonly total?: number;
  readonly awaitingSignature: boolean;
}

export interface RegistryLookup {
  readonly status: string;
  readonly owner?: string;
  readonly privateAddress?: string;
}

export interface PlanHost {
  compose(
    recipients: readonly {
      readonly account: string;
      readonly amount: bigint;
      readonly delivery?: "public" | "private";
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
  confirm(
    plan: Plan,
    sorobanAuthorization: string,
    depositor?: string,
  ): Promise<{ id: string }>;
  read(id: string): Promise<Plan>;
  initialDepositInvocation(
    plan: Plan,
    depositor?: string,
  ): Promise<PreparedDepositInvocation>;
  depositToSign(
    id: string,
    depositor?: string,
  ): Promise<PreparedDepositInvocation | undefined>;
  authorizeDeposit(
    id: string,
    sorobanAuthorization: string,
    depositor?: string,
  ): Promise<void>;
}

export interface ProgressMemory {
  id: string;
  invocation?: PreparedDepositInvocation;
}

export interface IdentityPorts {
  readonly now: () => number;
  readonly decimals: number;
  readonly lookup: (account: string, wallet: string) => Promise<RegistryLookup>;
  readonly ownerOf: (
    privateAddress: string,
    wallet: string,
  ) => Promise<string | undefined>;
  readonly plans: PlanHost;
  readonly storage: {
    read(): string | null;
    write(value: string): void;
    clear(): void;
  };
  readonly sign: (
    invocation: PreparedDepositInvocation,
    wallet: string,
  ) => Promise<string>;
  readonly memory: ProgressMemory;
}

export type RecipientInspection =
  | { readonly privateReceipt: true }
  | { readonly privateReceipt: false; readonly message: string };

export type ReviewResult =
  | { readonly ok: true; readonly view: PlanView }
  | { readonly ok: false; readonly message: string; readonly account?: string };

interface StoredPayout {
  readonly account: string;
  readonly receipt: "public" | "private";
  readonly at?: number;
}

interface ResolvedDraft extends PayoutDraft {
  readonly composeAccount: string;
}

export function receiptNotice(
  account: string,
  wallet: string,
  receipt: "public" | "private",
): string | undefined {
  if (receipt === "private" && account === wallet) {
    return CONNECTED_RECEIPT;
  }
  return undefined;
}

export async function inspectRecipient(
  ports: IdentityPorts,
  account: string,
  wallet: string,
): Promise<RecipientInspection> {
  try {
    return inspectionFrom(await ports.lookup(account, wallet), account);
  } catch {
    return { privateReceipt: false, message: UNCHECKED_RECIPIENT };
  }
}

export async function openReview(
  ports: IdentityPorts,
  drafts: readonly PayoutDraft[],
  wallet: string,
): Promise<ReviewResult> {
  try {
    const ordered = await resolveDrafts(ports, drafts, wallet);
    if (!ordered.ok) {
      return ordered;
    }
    const intervals = payoutIntervals(ordered.drafts, ports.now());
    let plan = await ports.plans.compose(
      ordered.drafts.map((draft) => ({
        account: draft.composeAccount,
        amount: draft.amount,
        delivery: draft.receipt,
      })),
    );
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
      plan = await ports.plans.replaceStepInterval(
        plan,
        { rowIndex, role: "withdrawal" },
        interval,
      );
    }
    const covered = await ports.plans.coverFees(plan);
    const payouts = ordered.drafts.map((draft) => ({
      account: draft.account,
      receipt: draft.receipt,
      ...(draft.at === undefined ? {} : { at: draft.at }),
    }));
    writePreview(ports, { plan: covered, payouts });
    return {
      ok: true,
      view: viewOf(covered, payouts, new Map(), wallet, ports.decimals),
    };
  } catch (error) {
    return {
      ok: false,
      message: publicError(error, "Could not create the plan."),
    };
  }
}

export function readReview(
  ports: IdentityPorts,
  wallet: string,
): PlanView | undefined {
  const preview = readPreview(ports);
  if (preview === undefined) {
    return undefined;
  }
  return viewOf(
    preview.plan,
    preview.payouts,
    new Map(),
    wallet,
    ports.decimals,
  );
}

export function discardReview(ports: IdentityPorts): void {
  ports.storage.clear();
}

export async function signReview(
  ports: IdentityPorts,
  wallet: string,
): Promise<{ id: string }> {
  const preview = readPreview(ports);
  if (preview === undefined) {
    throw new Error("Create a plan from the dashboard.");
  }
  try {
    const invocation = await ports.plans.initialDepositInvocation(
      preview.plan,
      wallet,
    );
    const signature = await ports.sign(invocation, wallet);
    const saved = await ports.plans.confirm(preview.plan, signature, wallet);
    ports.storage.clear();
    return saved;
  } catch (error) {
    throw new Error(publicError(error, "Request failed."));
  }
}

export async function showProgress(
  ports: IdentityPorts,
  id: string,
  wallet: string,
  pool: PoolView,
): Promise<PlanView> {
  try {
    const plan = await ports.plans.read(id);
    const presence = await readPinnedPresence(plan, pool);
    const progress = planProgress(plan, presence);
    const invocation = await heldInvocation(ports, id, wallet, plan, progress);
    const owners = await ownersFor(plan, ports, wallet);
    const counts = executionCount(plan, progress);
    const view = viewOf(
      plan,
      undefined,
      owners,
      wallet,
      ports.decimals,
      progress,
      waitingDeposit(plan, progress, invocation),
    );
    return {
      ...view,
      done: counts.done,
      total: counts.total,
      awaitingSignature: invocation !== undefined,
    };
  } catch (error) {
    throw new Error(publicError(error, "Request failed."));
  }
}

export async function signProgressDeposit(
  ports: IdentityPorts,
  id: string,
  wallet: string,
): Promise<void> {
  const invocation = await ports.plans.depositToSign(id, wallet);
  if (invocation === undefined) {
    throw new Error("No Deposit is waiting for a signature");
  }
  try {
    const signature = await ports.sign(invocation, wallet);
    await ports.plans.authorizeDeposit(id, signature, wallet);
  } catch (error) {
    throw new Error(publicError(error, "Wallet did not sign"));
  }
}

function inspectionFrom(
  lookup: RegistryLookup,
  account: string,
): RecipientInspection {
  if (lookup.status !== "registered" || !lookup.privateAddress) {
    return { privateReceipt: false, message: UNREGISTERED_RECEIPT };
  }
  if (lookup.owner !== account) {
    return { privateReceipt: false, message: MISMATCHED_RECIPIENT };
  }
  return { privateReceipt: true };
}

async function resolveDrafts(
  ports: IdentityPorts,
  drafts: readonly PayoutDraft[],
  wallet: string,
): Promise<
  | { readonly ok: true; readonly drafts: ResolvedDraft[] }
  | { readonly ok: false; readonly message: string; readonly account: string }
> {
  const resolved: ResolvedDraft[] = [];
  for (const draft of drafts) {
    if (draft.receipt === "public") {
      resolved.push({ ...draft, composeAccount: draft.account });
      continue;
    }
    let lookup: RegistryLookup;
    try {
      lookup = await ports.lookup(draft.account, wallet);
    } catch {
      return {
        ok: false,
        message: UNCHECKED_RECIPIENT,
        account: draft.account,
      };
    }
    const inspection = inspectionFrom(lookup, draft.account);
    if (!inspection.privateReceipt || !lookup.privateAddress) {
      return {
        ok: false,
        message: inspection.privateReceipt
          ? UNREGISTERED_RECEIPT
          : inspection.message,
        account: draft.account,
      };
    }
    resolved.push({ ...draft, composeAccount: lookup.privateAddress });
  }
  resolved.sort(comparePayoutTime);
  return { ok: true, drafts: resolved };
}

function viewOf(
  plan: Plan,
  payouts: readonly StoredPayout[] | undefined,
  owners: ReadonlyMap<number, string | undefined>,
  wallet: string,
  decimals: number,
  progress?: PlanProgress,
  waitingRow?: number,
): PlanView {
  let payoutIndex = 0;
  const rows = plan.rows.map((row, index) => {
    if (row.kind === "deposit") {
      return depositRow(row, index, decimals, progress, waitingRow);
    }
    const known = payouts?.[payoutIndex];
    payoutIndex += 1;
    return payoutRow(
      row,
      known,
      owners.get(index),
      wallet,
      decimals,
      index,
      progress,
      waitingRow,
    );
  });
  return { rows, awaitingSignature: false };
}

function depositRow(
  row: Extract<Row, { kind: "deposit" }>,
  index: number,
  decimals: number,
  progress: PlanProgress | undefined,
  waitingRow: number | undefined,
): PlanRowView {
  return {
    heading: "Initial deposit",
    amount: formatPlanAmount(row.amount, decimals),
    details: [],
    transactions: bareTransactions(row.step.transactionId),
    ...statusFields(index, row, progress, waitingRow),
  };
}

function payoutRow(
  row: Extract<Row, { kind: "payout" }>,
  known: StoredPayout | undefined,
  owner: string | undefined,
  wallet: string,
  decimals: number,
  index: number,
  progress: PlanProgress | undefined,
  waitingRow: number | undefined,
): PlanRowView {
  const presented = presentation(row.account, known, owner);
  const notice = receiptNotice(presented.gAddress ?? "", wallet, presented.receipt);
  return {
    heading: heading(presented.gAddress, presented.receipt),
    amount: formatPlanAmount(row.amount, decimals),
    details: timingLines(row, known),
    transactions: payoutTransactions(row, presented.receipt),
    ...(notice === undefined ? {} : { notice }),
    ...statusFields(index, row, progress, waitingRow),
  };
}

function presentation(
  accountOnPlan: string,
  known: StoredPayout | undefined,
  owner: string | undefined,
): { readonly gAddress?: string; readonly receipt: "public" | "private" } {
  if (known !== undefined) {
    return {
      receipt: known.receipt,
      ...(known.account.startsWith("G") ? { gAddress: known.account } : {}),
    };
  }
  if (accountOnPlan.startsWith("stpl1")) {
    return owner !== undefined && owner.startsWith("G")
      ? { receipt: "private", gAddress: owner }
      : { receipt: "private" };
  }
  return {
    receipt: "public",
    ...(accountOnPlan.startsWith("G") ? { gAddress: accountOnPlan } : {}),
  };
}

function heading(
  gAddress: string | undefined,
  receipt: "public" | "private",
): string {
  const name = receipt === "private" ? "Private receipt" : "Public receipt";
  if (gAddress === undefined) {
    return name;
  }
  return `${shorten(gAddress)} ${name}`;
}

function timingLines(
  row: Extract<Row, { kind: "payout" }>,
  known: StoredPayout | undefined,
): string[] {
  const lines: string[] = [];
  if (row.transfer !== undefined) {
    lines.push(`Transfer waits ${row.transfer.interval.toString()} ms`);
  }
  const asSoonAsPossible =
    known !== undefined ? known.at === undefined : row.withdrawal.interval === 0n;
  lines.push(
    asSoonAsPossible
      ? "Pays as soon as possible"
      : `Pays after ${row.withdrawal.interval.toString()} ms`,
  );
  return lines;
}

function payoutTransactions(
  row: Extract<Row, { kind: "payout" }>,
  receipt: "public" | "private",
): PlanTransactionView[] {
  const transfer = row.transfer?.transactionId;
  const withdrawal = row.withdrawal.transactionId;
  const ids = [transfer, withdrawal].filter(
    (id): id is string => id !== undefined && id.length > 0,
  );
  if (ids.length < 2) {
    return ids.map((id) => ({ id }));
  }
  if (receipt === "private") {
    return [
      ...(transfer ? [{ id: transfer, label: "Remainder" }] : []),
      ...(withdrawal ? [{ id: withdrawal, label: "Private delivery" }] : []),
    ];
  }
  return [
    ...(transfer ? [{ id: transfer }] : []),
    ...(withdrawal ? [{ id: withdrawal, label: "Withdrawal" }] : []),
  ];
}

function bareTransactions(transactionId: string | undefined): PlanTransactionView[] {
  if (transactionId === undefined || transactionId.length === 0) {
    return [];
  }
  return [{ id: transactionId }];
}

function statusFields(
  index: number,
  row: Row,
  progress: PlanProgress | undefined,
  waitingRow: number | undefined,
): { status?: "Waiting" | "Pending" | "Done" } {
  if (progress === undefined) {
    return {};
  }
  if (index === waitingRow) {
    return { status: "Waiting" };
  }
  const shown = progress.rows[index];
  if (shown === undefined || !rowDone(row, shown)) {
    return { status: "Pending" };
  }
  return { status: "Done" };
}

function rowDone(
  planRow: Row,
  progress: PlanProgress["rows"][number],
): boolean {
  if (planRow.kind === "deposit" || progress.kind === "deposit") {
    return (
      planRow.kind === "deposit" &&
      progress.kind === "deposit" &&
      progress.step.executed &&
      recorded(planRow.step.transactionId)
    );
  }
  if (planRow.kind !== "payout" || progress.kind !== "payout") {
    return false;
  }
  const withdrawalDone =
    progress.withdrawal.executed && recorded(planRow.withdrawal.transactionId);
  if (planRow.transfer === undefined) {
    return withdrawalDone;
  }
  return (
    withdrawalDone &&
    (progress.transfer?.executed ?? false) &&
    recorded(planRow.transfer.transactionId)
  );
}

function recorded(transactionId: string | undefined): boolean {
  return transactionId !== undefined && transactionId.length > 0;
}

function executionCount(
  plan: Plan,
  progress: PlanProgress,
): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const [index, row] of plan.rows.entries()) {
    const shown = progress.rows[index];
    const steps =
      row.kind === "deposit"
        ? [{ recorded: recorded(row.step.transactionId), executed: shown?.kind === "deposit" && shown.step.executed }]
        : [
            ...(row.transfer === undefined
              ? []
              : [
                  {
                    recorded: recorded(row.transfer.transactionId),
                    executed: shown?.kind === "payout" && (shown.transfer?.executed ?? false),
                  },
                ]),
            {
              recorded: recorded(row.withdrawal.transactionId),
              executed: shown?.kind === "payout" && shown.withdrawal.executed,
            },
          ];
    for (const step of steps) {
      total += 1;
      if (step.recorded && step.executed) {
        done += 1;
      }
    }
  }
  return { done, total };
}

async function ownersFor(
  plan: Plan,
  ports: IdentityPorts,
  wallet: string,
): Promise<Map<number, string | undefined>> {
  const owners = new Map<number, string | undefined>();
  for (const [index, row] of plan.rows.entries()) {
    if (row.kind !== "payout" || !row.account.startsWith("stpl1")) {
      continue;
    }
    try {
      owners.set(index, await ports.ownerOf(row.account, wallet));
    } catch {
      owners.set(index, undefined);
    }
  }
  return owners;
}

async function heldInvocation(
  ports: IdentityPorts,
  id: string,
  wallet: string,
  plan: Plan,
  progress: PlanProgress,
): Promise<PreparedDepositInvocation | undefined> {
  if (!unsignedDeposit(plan, progress)) {
    ports.memory.id = id;
    ports.memory.invocation = undefined;
    return undefined;
  }
  const held = ports.memory.id === id ? ports.memory.invocation : undefined;
  if (held !== undefined && waitingDeposit(plan, progress, held) !== undefined) {
    return held;
  }
  const next = await ports.plans.depositToSign(id, wallet);
  ports.memory.id = id;
  ports.memory.invocation = next;
  return next;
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

function writePreview(
  ports: IdentityPorts,
  preview: { plan: Plan; payouts: readonly StoredPayout[] },
): void {
  ports.storage.write(
    JSON.stringify({
      plan: planToJson(preview.plan),
      payouts: preview.payouts,
    }),
  );
}

function readPreview(
  ports: IdentityPorts,
): { plan: Plan; payouts: readonly StoredPayout[] } | undefined {
  const raw = ports.storage.read();
  if (raw === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return undefined;
    }
    const body = parsed as { plan?: unknown; payouts?: unknown };
    if (!Array.isArray(body.payouts)) {
      return undefined;
    }
    return {
      plan: restorePlanValue(body.plan) as Plan,
      payouts: body.payouts.filter(isStoredPayout),
    };
  } catch {
    return undefined;
  }
}

function isStoredPayout(value: unknown): value is StoredPayout {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as {
    account?: unknown;
    receipt?: unknown;
    at?: unknown;
  };
  return (
    typeof record.account === "string" &&
    (record.receipt === "public" || record.receipt === "private") &&
    (record.at === undefined || typeof record.at === "number")
  );
}

function publicError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : fallback;
  if (/private address|stpl1/i.test(message)) {
    return fallback;
  }
  return message;
}

function shorten(value: string): string {
  if (value.length <= 16) {
    return value;
  }
  return `${value.slice(0, 6)}…${value.slice(-6)}`;
}

function formatPlanAmount(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const fraction = (abs % base)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");
  const rendered =
    fraction.length > 0 ? `${whole.toString()}.${fraction}` : whole.toString();
  return negative ? `-${rendered}` : rendered;
}
