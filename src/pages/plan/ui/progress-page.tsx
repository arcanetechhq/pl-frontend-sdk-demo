import {
  createPlanClient,
  type PlanProgress,
  type PoolView,
} from "@arcanetech/privacy-sdk-automatization-client";
import { Box, LinearProgress, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import { standConfig } from "@shared/config";
import { Button } from "@shared/ui";
import { requestDepositSigning } from "../api/signing-job";
import { loadShownPlan, type ShownPlan } from "../model/progress";
import { signDepositAuthorization } from "../model/sign-deposit";
import { ProgressRows } from "./progress-rows";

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
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-4 pb-24">
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
        }}
      >
        <Typography color="text.secondary">Plan</Typography>
        <Typography data-testid="plan-id">{id}</Typography>
      </Box>
      {shown === undefined || counts === undefined ? null : (
        <>
          <Typography variant="body2">
            {counts.done} of {counts.total}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={counts.total === 0 ? 0 : (counts.done / counts.total) * 100}
            sx={{
              bgcolor: "#e8def8",
              "& .MuiLinearProgress-bar": { bgcolor: "#6750a4" },
            }}
          />
          <ProgressRows
            plan={shown.plan}
            progress={shown.progress}
            waitingRow={shown.waitingRow}
          />
        </>
      )}
      {shown?.invocation === undefined ? null : (
        <Box
          sx={{
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            bgcolor: "#ffffff",
            borderTop: "1px solid #cac4d0",
            py: 2,
            zIndex: 10,
          }}
        >
          <div className="mx-auto max-w-3xl px-4">
            <Button
              size="large"
              fullWidth
              data-testid="sign-deposit-authorization"
              onClick={() => {
                void requestDepositSigning(id, state.account)
                  .then((invocation) => {
                    if (invocation === undefined) {
                      throw new Error("No Deposit is waiting for a signature");
                    }
                    return signDepositAuthorization(invocation, state.account);
                  })
                  .then((signature) =>
                    planClient.authorizeDeposit(id, signature, state.account),
                  )
                  .catch((error: unknown) => {
                    state.setError(
                      error instanceof Error
                        ? error.message
                        : "Wallet did not sign",
                    );
                  });
              }}
            >
              Sign Deposit authorization
            </Button>
          </div>
        </Box>
      )}
    </div>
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
