import { useEffect, useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import type { PoolView } from "@arcanetech/privacy-sdk-automatization-client";
import {
  showPlanProgress,
  signPlanDeposit,
  type PlanView,
} from "../model/payout-identity-live";
import {
  discardUnfinished,
  openLiveProgress,
  retryLiveConfirm,
} from "../model/unfinished-confirm-live";
import { PLAN_CREATION_FAILED } from "../model/unfinished-confirm";
import { PlanSequence } from "./plan-sequence";

type ProgressScreen =
  | { readonly page: "loading" }
  | { readonly page: "progress" }
  | { readonly page: "failed" }
  | { readonly page: "not-found" }
  | { readonly page: "error" };

export function ProgressPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const state = useOutletContext<{
    account: string;
    setError(message: string): void;
    poolViewFor(planId: string): PoolView;
  }>();
  const { account, setError, poolViewFor: viewFor } = state;
  const [screen, setScreen] = useState<ProgressScreen>({ page: "loading" });
  const [view, setView] = useState<PlanView | undefined>(undefined);
  const [signing, setSigning] = useState(false);
  const [resume, setResume] = useState(0);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    void openLiveProgress(id)
      .then((outcome) => {
        if (stopped) {
          return;
        }
        if (outcome.page === "failed") {
          setScreen({ page: "failed" });
          return;
        }
        if (outcome.page === "not-found") {
          setScreen({ page: "not-found" });
          return;
        }
        if (outcome.page === "error") {
          setError(outcome.error);
          setScreen({ page: "error" });
          return;
        }
        setScreen({ page: "progress" });
        const tick = () => {
          void showPlanProgress(id, account, viewFor(id))
            .then((next) => {
              if (!stopped) {
                setView(next);
              }
            })
            .catch((error: unknown) => {
              if (!stopped) {
                setError(
                  error instanceof Error ? error.message : "Request failed",
                );
              }
            });
        };
        tick();
        timer = window.setInterval(tick, 2000);
      })
      .catch((error: unknown) => {
        if (!stopped) {
          setError(error instanceof Error ? error.message : "Request failed");
          setScreen({ page: "error" });
        }
      });
    return () => {
      stopped = true;
      if (timer !== undefined) {
        window.clearInterval(timer);
      }
    };
  }, [account, id, resume, setError, viewFor]);

  async function retry() {
    if (signing) {
      return;
    }
    setSigning(true);
    setError("");
    try {
      const outcome = await retryLiveConfirm(account, id);
      if (outcome.page === "review") {
        setError(outcome.error);
        void navigate("/disbursements");
        return;
      }
      if (outcome.page === "failed") {
        setScreen({ page: "failed" });
        return;
      }
      setScreen({ page: "loading" });
      setView(undefined);
      setResume((current) => current + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Request failed");
      setScreen({ page: "failed" });
    } finally {
      setSigning(false);
    }
  }

  if (screen.page === "not-found") {
    return (
      <section className="panel">
        <h2>Disbursement not found</h2>
        <p>This Plan ID is not available.</p>
        <button type="button" onClick={() => void navigate("/")}>
          Back to dashboard
        </button>
      </section>
    );
  }

  if (screen.page === "failed") {
    return (
      <section className="panel">
        <h2>{PLAN_CREATION_FAILED}</h2>
        <div className="modal-actions">
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              discardUnfinished();
              void navigate("/");
            }}
          >
            Discard
          </button>
          <button
            type="button"
            disabled={signing}
            onClick={() => void retry()}
          >
            {signing ? "Signing…" : "Retry"}
          </button>
        </div>
      </section>
    );
  }

  if (screen.page === "error") {
    return (
      <section className="panel">
        <h2>Disbursement</h2>
        <p>Could not read this disbursement.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>Disbursement</h2>
      {screen.page !== "progress" || view === undefined ? (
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
