import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import {
  discardReviewSession,
  readReview,
  signReview,
} from "../model/payout-identity-live";
import { PlanSequence } from "./plan-sequence";

export function EditorPage() {
  const state = useOutletContext<{
    account: string;
    setError(message: string): void;
  }>();
  const navigate = useNavigate();
  const [view, setView] = useState(() => readReview(state.account));
  const [signing, setSigning] = useState(false);

  if (view === undefined) {
    return (
      <section className="panel">
        <h2>No plan to sign</h2>
        <p>Create a plan from the dashboard.</p>
        <button type="button" onClick={() => void navigate("/")}>
          Back to dashboard
        </button>
      </section>
    );
  }

  async function sign() {
    if (view === undefined || signing) {
      return;
    }
    setSigning(true);
    state.setError("");
    try {
      const saved = await signReview(state.account);
      setView(undefined);
      void navigate(`/plan/plans/${saved.id}`);
    } catch (error) {
      state.setError(error instanceof Error ? error.message : "Request failed");
    } finally {
      setSigning(false);
    }
  }

  return (
    <section className="panel">
      <h2>Review plan</h2>
      <PlanSequence view={view} />
      <div className="modal-actions">
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            discardReviewSession();
            setView(undefined);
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
