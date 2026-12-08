import {
  createPlanClient,
  type PlanProgress,
  type PoolView,
} from "@arcanetech/privacy-sdk-automatization-client";
import { useEffect, useRef, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import { standConfig } from "@shared/config";
import { formatAmount } from "@shared/lib";
import { requestDepositSigning } from "../api/signing-job";
import { loadShownPlan, type ShownPlan } from "../model/progress";
import { signDepositAuthorization } from "../model/sign-deposit";

const planClient = createPlanClient({ baseUrl: standConfig.apiBase });

export function ProgressPage() {
  const { id = "" } = useParams();
  const state = useOutletContext<{
    account: string;
    setError(message: string): void;
    poolViewFor(planId: string): PoolView;
  }>();
  const { account, setError, poolViewFor: viewFor } = state;
  const [shown, setShown] = useState<ShownPlan | undefined>(undefined);
  const shownRef = useRef<ShownPlan | undefined>(undefined);

  useEffect(() => {
    let stopped = false;
    let running = false;
    shownRef.current = undefined;
    const tick = () => {
      if (running) {
        return;
      }
      running = true;
      void loadShownPlan(id, viewFor(id), account, shownRef.current)
        .then((next) => {
          if (!stopped) {
            shownRef.current = next;
            setShown(next);
          }
        })
        .catch((error: unknown) => {
          if (!stopped) {
            setError(error instanceof Error ? error.message : "Request failed");
          }
        })
        .finally(() => {
          running = false;
        });
    };
    tick();
    const timer = setInterval(tick, 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [account, id, setError, viewFor]);

  const counts =
    shown === undefined ? undefined : executionCount(shown.progress);
  return (
    <section className="panel">
      <h2>
        Plan <span data-testid="plan-id">{id}</span>
      </h2>
      {shown === undefined || counts === undefined ? (
        <p>Loading plan…</p>
      ) : (
        <>
          <p>
            {counts.done} of {counts.total}
          </p>
          <ol className="plan-sequence">
            {shown.progress.rows.map((row, index) => (
              <li key={index}>
                <article>
                  <strong>{row.kind === "deposit" ? "Deposit" : row.account}</strong>
                  <span>{formatAmount(row.amount)}</span>
                  <span>
                    {index === shown.waitingRow
                      ? "Waiting"
                      : row.kind === "deposit"
                        ? row.step.executed
                          ? "Done"
                          : "Pending"
                        : row.withdrawal.executed
                          ? "Done"
                          : "Pending"}
                  </span>
                </article>
              </li>
            ))}
          </ol>
        </>
      )}
      {shown?.invocation === undefined ? null : (
        <button
          type="button"
          data-testid="sign-deposit-authorization"
          onClick={() => {
            void requestDepositSigning(id, state.account)
              .then((invocation) => {
                if (invocation === undefined) {
                  throw new Error("No Deposit is waiting for a signature");
                }
                return signDepositAuthorization(invocation, state.account);
              })
              .then((signature) => planClient.authorizeDeposit(id, signature, state.account))
              .catch((error: unknown) => {
                state.setError(error instanceof Error ? error.message : "Wallet did not sign");
              });
          }}
        >
          Sign Deposit authorization
        </button>
      )}
    </section>
  );
}

function executionCount(progress: PlanProgress): {
  done: number;
  total: number;
} {
  let done = 0;
  let total = 0;
  for (const row of progress.rows) {
    const steps =
      row.kind === "deposit"
        ? [row.step]
        : row.transfer === undefined
          ? [row.withdrawal]
          : [row.transfer, row.withdrawal];
    for (const step of steps) {
      total += 1;
      if (step.executed) {
        done += 1;
      }
    }
  }
  return { done, total };
}
