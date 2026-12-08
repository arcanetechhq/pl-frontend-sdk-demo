import { createPlanClient } from "@arcanetech/privacy-sdk-automatization-client";
import { useEffect, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import {
  clearPreview,
  formatPayoutCountdown,
  formatPayoutTime,
  payoutHeading,
  readPreview,
  receiptNotice,
  sealPlan,
  type PlanPreview,
} from "@features/draft-plan";
import { standConfig } from "@shared/config";
import { formatAmount } from "@shared/lib";
import { signDepositAuthorization } from "../model/sign-deposit";

const planClient = createPlanClient({ baseUrl: standConfig.apiBase });

export function EditorPage() {
  const state = useOutletContext<{
    account: string;
    setError(message: string): void;
  }>();
  const navigate = useNavigate();
  const [preview, setPreview] = useState(readPreview);
  const [signing, setSigning] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (preview === undefined) {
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

  async function sign() {
    if (preview === undefined || signing) {
      return;
    }
    setSigning(true);
    state.setError("");
    try {
      const sealed = await sealPlan({
        preview,
        now: Date.now(),
        plans: planClient,
      });
      const invocation = await planClient.initialDepositInvocation(
        sealed,
        state.account,
      );
      const signature = await signDepositAuthorization(
        invocation,
        state.account,
      );
      const saved = await planClient.confirm(sealed, signature, state.account);
      clearPreview();
      setPreview(undefined);
      void navigate(`/disbursements/${saved.id}`);
    } catch (error) {
      state.setError(error instanceof Error ? error.message : "Request failed");
    } finally {
      setSigning(false);
    }
  }

  return (
    <section className="panel">
      <h2>Review disbursement</h2>
      <ReviewList preview={preview} now={now} wallet={state.account} />
      <div className="modal-actions">
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            clearPreview();
            setPreview(undefined);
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
