import { useEffect, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import {
  formatPayoutCountdown,
  formatPayoutTime,
  payoutHeading,
  readPreview,
  receiptNotice,
  type PlanPreview,
} from "@features/draft-plan";
import { formatAmount } from "@shared/lib";
import {
  discardUnfinished,
  openLiveReview,
  retryLiveConfirm,
  signLivePreview,
} from "../model/unfinished-confirm-live";
import { PLAN_CREATION_FAILED } from "../model/unfinished-confirm";

type ReviewScreen =
  | { readonly page: "loading" }
  | { readonly page: "empty" }
  | { readonly page: "review"; readonly preview: PlanPreview }
  | { readonly page: "failed" }
  | { readonly page: "error" };

export function EditorPage() {
  const state = useOutletContext<{
    account: string;
    setError(message: string): void;
  }>();
  const { account, setError } = state;
  const navigate = useNavigate();
  const [screen, setScreen] = useState<ReviewScreen>({ page: "loading" });
  const [signing, setSigning] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let stopped = false;
    void openLiveReview()
      .then((outcome) => {
        if (stopped) {
          return;
        }
        if (outcome.page === "progress") {
          void navigate(`/disbursements/${outcome.id}`);
          return;
        }
        if (outcome.page === "failed") {
          setScreen({ page: "failed" });
          return;
        }
        if (outcome.page === "error") {
          setError(outcome.error);
          setScreen({ page: "error" });
          return;
        }
        if (outcome.page === "empty") {
          setScreen({ page: "empty" });
          return;
        }
        setScreen({ page: "review", preview: outcome.preview });
      })
      .catch((error: unknown) => {
        if (!stopped) {
          setError(
            error instanceof Error ? error.message : "Request failed",
          );
          setScreen({ page: "error" });
        }
      });
    return () => {
      stopped = true;
    };
  }, [navigate, setError]);

  if (screen.page === "loading") {
    return (
      <section className="panel">
        <h2>Review disbursement</h2>
        <p>Loading disbursement…</p>
      </section>
    );
  }

  if (screen.page === "empty") {
    return (
      <section className="panel">
        <h2>No disbursement to sign</h2>
        <p>Create a disbursement from the dashboard.</p>
        <button type="button" onClick={() => void navigate("/")}>
          Back to dashboard
        </button>
      </section>
    );
  }

  if (screen.page === "error") {
    return (
      <section className="panel">
        <h2>Review disbursement</h2>
        <p>Could not read this disbursement.</p>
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
            onClick={() => {
              void retryFromReview();
            }}
          >
            {signing ? "Signing…" : "Retry"}
          </button>
        </div>
      </section>
    );
  }

  const preview = screen.preview;

  async function sign() {
    if (signing) {
      return;
    }
    setSigning(true);
    setError("");
    try {
      const outcome = await signLivePreview(preview, account);
      if (outcome.page === "review") {
        setError(outcome.error);
        setScreen({ page: "review", preview: readPreview() ?? preview });
        return;
      }
      void navigate(`/disbursements/${outcome.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Request failed");
    } finally {
      setSigning(false);
    }
  }

  async function retryFromReview() {
    if (signing) {
      return;
    }
    setSigning(true);
    setError("");
    try {
      const outcome = await retryLiveConfirm(account);
      if (outcome.page === "progress") {
        void navigate(`/disbursements/${outcome.id}`);
        return;
      }
      if (outcome.page === "review") {
        const next = readPreview();
        setError(outcome.error);
        setScreen(
          next === undefined
            ? { page: "empty" }
            : { page: "review", preview: next },
        );
        return;
      }
      setScreen({ page: "failed" });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Request failed");
    } finally {
      setSigning(false);
    }
  }

  return (
    <section className="panel">
      <h2>Review disbursement</h2>
      <ReviewList preview={preview} now={now} wallet={account} />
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
        <button type="button" disabled={signing} onClick={() => void sign()}>
          {signing ? "Signing…" : "Sign deposit"}
        </button>
      </div>
    </section>
  );
}

function reviewEntries(preview: PlanPreview) {
  const payouts = [...preview.payouts];
  return preview.plan.rows.map((row) => {
    if (row.kind !== "payout") {
      return { row, payout: undefined };
    }
    return { row, payout: payouts.shift() };
  });
}

function ReviewList(props: {
  preview: PlanPreview;
  now: number;
  wallet: string;
}) {
  return (
    <ol className="plan-sequence">
      {reviewEntries(props.preview).map((entry, index) => {
        const { row } = entry;
        if (row.kind === "deposit") {
          return (
            <li key={index}>
              <article>
                <strong>Initial deposit</strong>
                <span>{formatAmount(row.amount)}</span>
              </article>
            </li>
          );
        }
        const payout = entry.payout;
        const notice =
          payout === undefined
            ? undefined
            : receiptNotice(payout.account, props.wallet, payout.receipt);
        return (
          <li key={index}>
            <article>
              {payout === undefined ? null : (
                <strong>{payoutHeading(payout.account, payout.receipt)}</strong>
              )}
              <span>{formatAmount(row.amount)}</span>
              {notice === undefined ? null : <span>{notice}</span>}
              {row.transfer === undefined ? null : (
                <span>
                  Transfer waits {row.transfer.interval.toString()} ms
                </span>
              )}
              {payout === undefined || payout.at === undefined ? (
                <span>Pays as soon as possible</span>
              ) : (
                <>
                  <span>{formatPayoutTime(payout.at)}</span>
                  <span>{formatPayoutCountdown(payout.at - props.now)}</span>
                </>
              )}
            </article>
          </li>
        );
      })}
    </ol>
  );
}
