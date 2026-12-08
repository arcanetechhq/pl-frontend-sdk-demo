import { createPlanClient } from "@arcanetech/privacy-sdk-automatization-client";
import { Box, Card, CardContent, Typography } from "@mui/material";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { standConfig } from "@shared/config";
import { parseAmount } from "@shared/lib";
import { Button, TextField } from "@shared/ui";
import { requestInitialSigning } from "../api/signing-job";
import { emptyDraft, withPlan, type EditorDraft } from "../model/draft";
import { signDepositAuthorization } from "../model/sign-deposit";
import { usePayoutTrustlines } from "../model/trustline";
import { EditorRows } from "./editor-rows";
import { PayoutForm } from "./payout-form";

const planClient = createPlanClient({ baseUrl: standConfig.apiBase });

export function EditorPage() {
  const state = useOutletContext<{
    account: string;
    setError(message: string): void;
  }>();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<EditorDraft>(emptyDraft);
  const [signing, setSigning] = useState(false);
  const signingRef = useRef(false);
  const plan = draft.plan;
  const payoutAccounts = useMemo(
    () =>
      plan === undefined
        ? []
        : plan.rows.flatMap((row) =>
            row.kind === "payout" ? [row.account] : [],
          ),
    [plan],
  );
  const trust = usePayoutTrustlines(payoutAccounts);
  const confirmBlocked =
    signing ||
    trust.pending ||
    trust.missing.size > 0 ||
    trust.error.length > 0;

  useEffect(() => {
    if (trust.error.length > 0) {
      state.setError(trust.error);
    }
  }, [state, trust.error]);

  async function run(
    action: () => Promise<EditorDraft | string>,
  ): Promise<void> {
    try {
      const next = await action();
      if (typeof next === "string") {
        navigate(`/plan/plans/${next}`);
        return;
      }
      setDraft(next);
      if (trust.error.length === 0) {
        state.setError("");
      }
    } catch (error) {
      state.setError(error instanceof Error ? error.message : "Request failed");
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4">
      <PayoutForm
        disabled={signing}
        onInvalid={state.setError}
        onAdd={(account, amount) => {
          void run(async () => {
            const recipients = [...draft.recipients, { account, amount }];
            return { recipients, plan: await planClient.compose(recipients) };
          });
        }}
      />
      {plan === undefined ? null : (
        <EditorRows
          plan={plan}
          locked={signing}
          missing={trust.missing}
          onInsert={(account) => {
            const rowIndex = plan.rows.findIndex(
              (row) => row.kind === "payout" && row.account === account,
            );
            void run(async () =>
              withPlan(draft, await planClient.insertDeposit(plan, rowIndex)),
            );
          }}
        />
      )}
      <Card variant="outlined" sx={{ borderColor: "#cac4d0" }}>
        <CardContent>
          <form
            className="flex flex-col gap-4"
            data-testid="move-form"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              if (plan === undefined || signing) {
                return;
              }
              const data = new FormData(event.currentTarget);
              void run(async () =>
                withPlan(
                  draft,
                  await planClient.moveDepositAmount(plan, {
                    fromRowIndex: Number(data.get("from")),
                    toRowIndex: Number(data.get("to")),
                    amount: parseAmount(String(data.get("amount") ?? "")),
                  }),
                ),
              );
            }}
          >
            <TextField
              label="From row"
              data-testid="move-from-row"
              name="from"
            />
            <TextField label="To row" data-testid="move-to-row" name="to" />
            <TextField label="Amount" data-testid="move-amount" name="amount" />
            <Button
              fullWidth
              type="submit"
              color="secondary"
              data-testid="move-deposit-amount"
              disabled={signing}
            >
              Move amount
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card variant="outlined" sx={{ borderColor: "#cac4d0" }}>
        <CardContent>
          <form
            className="flex flex-col gap-4"
            data-testid="interval-form"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              if (plan === undefined || signing) {
                return;
              }
              const interval = BigInt(
                String(
                  new FormData(event.currentTarget).get("interval") ?? "0",
                ),
              );
              void run(() => retimed(draft, interval));
            }}
          >
            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <Typography color="text.secondary">Standard interval</Typography>
              <Typography data-testid="standard-interval">
                {standConfig.standardInterval}
              </Typography>
            </Box>
            <TextField
              label="Other interval"
              data-testid="other-interval"
              name="interval"
              defaultValue="0"
            />
            <Button
              fullWidth
              type="submit"
              color="secondary"
              data-testid="set-other-intervals"
              disabled={signing}
            >
              Set other Step intervals
            </Button>
          </form>
        </CardContent>
      </Card>
      {plan === undefined ? null : (
        <Button
          fullWidth
          size="large"
          data-testid="confirm-plan"
          disabled={confirmBlocked}
          loading={signing}
          loadingPosition="start"
          onClick={() => {
            if (signingRef.current || confirmBlocked) {
              return;
            }
            signingRef.current = true;
            setSigning(true);
            void run(() => confirmDraft(draft, state.account)).finally(() => {
              signingRef.current = false;
              setSigning(false);
            });
          }}
        >
          Confirm
        </Button>
      )}
    </div>
  );
}

async function retimed(
  draft: EditorDraft,
  interval: bigint,
): Promise<EditorDraft> {
  if (draft.plan === undefined) {
    return draft;
  }
  let plan = draft.plan;
  for (const [rowIndex, row] of plan.rows.entries()) {
    if (row.kind === "deposit") {
      if (rowIndex === 0) {
        continue;
      }
      plan = await planClient.replaceStepInterval(
        plan,
        { rowIndex, role: "deposit" },
        interval,
      );
      continue;
    }
    if (row.transfer !== undefined) {
      plan = await planClient.replaceStepInterval(
        plan,
        { rowIndex, role: "transfer" },
        interval,
      );
    }
    plan = await planClient.replaceStepInterval(
      plan,
      { rowIndex, role: "withdrawal" },
      interval,
    );
  }
  return withPlan(draft, plan);
}

async function confirmDraft(
  draft: EditorDraft,
  account: string,
): Promise<string> {
  if (draft.plan === undefined) {
    throw new Error("Add a Payout before confirming");
  }
  const covered = await planClient.coverFees(draft.plan);
  const invocation = await requestInitialSigning(covered, account);
  const signature = await signDepositAuthorization(invocation, account);
  const saved = await planClient.confirm(covered, signature, account);
  return saved.id;
}
