import type { PreparedDepositInvocation } from "@arcanetech/privacy-sdk-automatization-client";
import {
  planToJson,
  type Plan,
} from "@arcanetech/privacy-sdk-automatization-plan";
import { standConfig } from "@shared/config";

const POLL_INTERVAL_MS = 1000;
const POLL_ATTEMPTS = 180;

export function requestInitialSigning(
  plan: Plan,
  depositor: string,
): Promise<PreparedDepositInvocation> {
  return requiredInvocation(
    waitForJob(
      postJson("/plans/drafts/initial-signing", {
        plan,
        ...(depositor.length === 0 ? {} : { depositor }),
      }),
    ),
  );
}

export function requestDepositSigning(
  id: string,
  depositor: string,
): Promise<PreparedDepositInvocation | undefined> {
  return waitForJob(
    postJson(`/plans/${encodeURIComponent(id)}/deposit-signing`, {
      ...(depositor.length === 0 ? {} : { depositor }),
    }),
  );
}

async function requiredInvocation(
  pending: Promise<PreparedDepositInvocation | undefined>,
): Promise<PreparedDepositInvocation> {
  const invocation = await pending;
  if (invocation === undefined) {
    throw new Error("Missing deposit invocation");
  }
  return invocation;
}

async function waitForJob(
  started: Promise<unknown>,
): Promise<PreparedDepositInvocation | undefined> {
  const id = jobId(await started);
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
    const view = jobView(await getJson(`/plans/signing-jobs/${encodeURIComponent(id)}`));
    if (view.kind === "pending") {
      await delay(POLL_INTERVAL_MS);
      continue;
    }
    if (view.kind === "empty") {
      return undefined;
    }
    if (view.kind === "failed") {
      throw new Error(view.reason);
    }
    return view.invocation;
  }
  throw new Error("Proof generation timed out");
}

function jobId(body: unknown): string {
  const id = record(body).id;
  if (typeof id !== "string" || id.length === 0) {
    throw new TypeError("Missing signing job");
  }
  return id;
}

function jobView(body: unknown):
  | { readonly kind: "pending" }
  | { readonly kind: "empty" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "ready"; readonly invocation: PreparedDepositInvocation } {
  const status = record(body).status;
  if (status === "pending") {
    return { kind: "pending" };
  }
  if (status === "empty") {
    return { kind: "empty" };
  }
  if (status === "failed") {
    const reason = record(body).reason;
    return {
      kind: "failed",
      reason: typeof reason === "string" && reason.length > 0 ? reason : "Proof failed",
    };
  }
  if (status === "ready") {
    return { kind: "ready", invocation: invocationOf(body) };
  }
  throw new TypeError("Missing signing job");
}

function invocationOf(body: unknown): PreparedDepositInvocation {
  const source = record(body);
  if (typeof source.root !== "string" || !Array.isArray(source.pinnedOutputCommitments)) {
    throw new TypeError("Missing deposit invocation");
  }
  const authEntries = Array.isArray(source.authEntries)
    ? source.authEntries.filter((entry): entry is string => typeof entry === "string")
    : [];
  return {
    root: source.root,
    pinnedOutputCommitments: source.pinnedOutputCommitments.map(String),
    ...(authEntries.length > 0 ? { authEntries } : {}),
  };
}

function record(body: unknown): Record<string, unknown> {
  if (body === null || typeof body !== "object") {
    throw new TypeError("Missing signing job");
  }
  return body as Record<string, unknown>;
}

async function postJson(path: string, body: unknown): Promise<unknown> {
  const response = await fetch(`${standConfig.apiBase}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(planToJson(body)),
  });
  return readJson(response);
}

async function getJson(path: string): Promise<unknown> {
  return readJson(await fetch(`${standConfig.apiBase}${path}`));
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json() as Promise<unknown>;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}
