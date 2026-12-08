import { useEffect, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import type { PoolView } from "@arcanetech/privacy-sdk-automatization-client";
import {
  showPlanProgress,
  signPlanDeposit,
  type PlanView,
} from "../model/payout-identity-live";
import { PlanSequence } from "./plan-sequence";

export function ProgressPage() {
  const { id = "" } = useParams();
  const state = useOutletContext<{
    account: string;
    setError(message: string): void;
    poolViewFor(planId: string): PoolView;
  }>();
  const { account, setError, poolViewFor: viewFor } = state;
  const [view, setView] = useState<PlanView | undefined>(undefined);

  useEffect(() => {
    let stopped = false;
    let running = false;
    const tick = () => {
      if (running) {
        return;
      }
      running = true;
      void showPlanProgress(id, account, viewFor(id))
        .then((next) => {
          if (!stopped) {
            setView(next);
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

  return (
    <section className="panel">
      <h2>
        Disbursement <span data-testid="plan-id">{id}</span>
      </h2>
      {view === undefined ? (
        <p>Loading disbursement…</p>
      ) : (
        <>
          <p>
            {view.done} of {view.total}
          </p>
          <PlanSequence view={view} />
        </>
      )}
      {view?.awaitingSignature !== true ? null : (
        <button
          type="button"
          data-testid="sign-deposit-authorization"
          onClick={() => {
            void signPlanDeposit(id, state.account).catch((error: unknown) => {
              state.setError(
                error instanceof Error ? error.message : "Wallet did not sign",
              );
            });
          }}
        >
          Sign Deposit authorization
        </button>
      )}
    </section>
  );
}
