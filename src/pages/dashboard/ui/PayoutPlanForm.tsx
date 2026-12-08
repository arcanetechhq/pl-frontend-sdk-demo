import { StrKey } from "@stellar/stellar-sdk";
import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { parseAmount } from "@shared/lib";
import {
  inspectRecipient,
  openReview,
  receiptNotice,
  type PayoutDraft,
} from "@pages/plan/model/payout-identity-live";
import { usePayoutTrustlines } from "@pages/plan/model/trustline";
import { PayoutDateTimeField } from "./PayoutDateTimeField";
import { ReceiptSwitch } from "./ReceiptSwitch";

interface PayoutRow {
  readonly id: string;
  account: string;
  amount: string;
  at: string;
  receipt: "public" | "private";
  choice: "idle" | "open" | "closed";
  message: string;
}

function typedRecipient(form: HTMLFormElement, rowId: string): string {
  const field = form.querySelector(`[data-recipient="${CSS.escape(rowId)}"]`);
  return field instanceof HTMLInputElement ? field.value.trim() : "";
}

function emptyRow(): PayoutRow {
  return {
    id: crypto.randomUUID(),
    account: "",
    amount: "",
    at: "",
    receipt: "public",
    choice: "idle",
    message: "",
  };
}

export function PayoutPlanForm(props: { owner: string }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<PayoutRow[]>([emptyRow()]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const publicAccounts = useMemo(
    () =>
      rows
        .filter(
          (row) =>
            row.receipt === "public" &&
            StrKey.isValidEd25519PublicKey(row.account.trim()),
        )
        .map((row) => row.account.trim()),
    [rows],
  );
  const trust = usePayoutTrustlines(publicAccounts);
  const trustBlocked =
    trust.pending || trust.missing.size > 0 || trust.error.length > 0;

  function update(id: string, patch: Partial<PayoutRow>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  async function lookup(rowId: string, account: string) {
    if (!StrKey.isValidEd25519PublicKey(account)) {
      update(rowId, { choice: "idle", message: "", receipt: "public" });
      return;
    }
    const inspection = await inspectRecipient(account, props.owner);
    setRows((current) =>
      current.map((row) => {
        if (row.id !== rowId || row.account.trim() !== account) {
          return row;
        }
        if (inspection.privateReceipt) {
          return { ...row, choice: "open", message: "" };
        }
        return {
          ...row,
          choice: "closed",
          receipt: "public",
          message: inspection.message,
        };
      }),
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || trustBlocked) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const drafts: PayoutDraft[] = [];
      for (const row of rows) {
        const account = typedRecipient(event.currentTarget, row.id);
        if (!StrKey.isValidEd25519PublicKey(account)) {
          throw new Error("Enter a Stellar G-address.");
        }
        const at = row.at.length === 0 ? undefined : new Date(row.at).getTime();
        if (at !== undefined && !Number.isFinite(at)) {
          throw new Error("Choose a payout time.");
        }
        drafts.push({
          account,
          amount: parseAmount(row.amount),
          receipt: row.receipt,
          ...(at === undefined ? {} : { at }),
        });
      }
      const opened = await openReview(drafts, props.owner);
      if (!opened.ok) {
        setError(opened.message);
        if (opened.account !== undefined) {
          const refused = opened.account;
          setRows((current) =>
            current.map((row) =>
              row.account.trim() === refused
                ? {
                    ...row,
                    receipt: "public",
                    choice: "closed",
                    message: opened.message,
                  }
                : row,
            ),
          );
        }
        return;
      }
      void navigate("/plan");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not create the plan",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel payout-plan">
      <h2>Plan</h2>
      <p>
        Pay several recipients from one deposit. A Registered recipient can take
        a Private receipt or a Public receipt.
      </p>
      <form onSubmit={(event) => void onSubmit(event)}>
        {rows.map((row, index) => {
          const notice = receiptNotice(row.account.trim(), props.owner, row.receipt);
          return (
            <fieldset key={row.id}>
              <legend>Recipient {index + 1}</legend>
              <label>
                G-address
                <input
                  value={row.account}
                  data-recipient={row.id}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    update(row.id, {
                      account: event.target.value,
                      receipt: "public",
                      choice: "idle",
                      message: "",
                    });
                  }}
                  onBlur={(event) =>
                    void lookup(row.id, event.target.value.trim())
                  }
                />
              </label>
              <label>
                Amount
                <input
                  value={row.amount}
                  inputMode="decimal"
                  onChange={(event) =>
                    update(row.id, { amount: event.target.value })
                  }
                />
              </label>
              <PayoutDateTimeField
                value={row.at}
                onChange={(at) => update(row.id, { at })}
              />
              <ReceiptSwitch
                receipt={row.receipt}
                enabled={row.choice === "open"}
                onChange={(receipt) => update(row.id, { receipt })}
              />
              {notice === undefined ? null : <p>{notice}</p>}
              {row.message.length > 0 ? <p>{row.message}</p> : null}
              {row.receipt === "public" &&
              trust.missing.has(row.account.trim()) ? (
                <p>
                  This recipient needs a trustline before the plan can be created.
                </p>
              ) : null}
              <button
                type="button"
                className="button-secondary"
                onClick={() =>
                  setRows((current) =>
                    current.filter((item) => item.id !== row.id),
                  )
                }
              >
                Remove
              </button>
            </fieldset>
          );
        })}
        {trust.error.length > 0 ? <p>{trust.error}</p> : null}
        {error.length > 0 ? <p>{error}</p> : null}
        <div className="modal-actions">
          <button
            type="button"
            className="button-secondary"
            onClick={() => setRows((current) => [...current, emptyRow()])}
          >
            Add recipient
          </button>
          <button
            type="submit"
            disabled={busy || trustBlocked || rows.length === 0}
          >
            {busy ? "Creating plan…" : "Review plan"}
          </button>
        </div>
      </form>
    </section>
  );
}
