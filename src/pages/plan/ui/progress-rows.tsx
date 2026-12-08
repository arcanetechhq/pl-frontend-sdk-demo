import Timeline from "@mui/lab/Timeline";
import TimelineConnector from "@mui/lab/TimelineConnector";
import TimelineContent from "@mui/lab/TimelineContent";
import TimelineDot from "@mui/lab/TimelineDot";
import TimelineItem from "@mui/lab/TimelineItem";
import TimelineSeparator from "@mui/lab/TimelineSeparator";
import { Box, Card, CardContent, Chip, Typography } from "@mui/material";
import type { PlanProgress } from "@arcanetech/privacy-sdk-automatization-client";
import type { Plan } from "@arcanetech/privacy-sdk-automatization-plan";
import { formatAmount } from "@shared/lib";

const timelineSx = {
  m: 0,
  p: 0,
  "& .MuiTimelineItem-root:before": { flex: 0, p: 0 },
} as const;

export function ProgressRows(props: {
  plan: Plan;
  progress: PlanProgress;
  waitingRow: number | undefined;
}) {
  const articles = [];
  for (const [index, row] of props.plan.rows.entries()) {
    const shown = props.progress.rows[index];
    if (row.kind === "deposit" && shown?.kind === "deposit") {
      articles.push(
        stepArticle({
          key: `${index}-deposit`,
          name: index === 0 ? "initial-deposit" : "later-deposit",
          executed: shown.step.executed,
          waiting: props.waitingRow === index,
          transactionId: row.step.transactionId,
          amount: row.amount,
          freeTokens: shown.step.freeTokens,
        }),
      );
      continue;
    }
    if (row.kind === "payout" && shown?.kind === "payout") {
      if (row.transfer !== undefined && shown.transfer !== undefined) {
        articles.push(
          stepArticle({
            key: `${index}-transfer`,
            name: `transfer:${row.account}`,
            executed: shown.transfer.executed,
            waiting: false,
            transactionId: row.transfer.transactionId,
            amount: row.amount,
            account: row.account,
            freeTokens: shown.transfer.freeTokens,
          }),
        );
      }
      articles.push(
        stepArticle({
          key: `${index}-withdrawal`,
          name: `withdrawal:${row.account}:${formatAmount(row.amount)}`,
          executed: shown.withdrawal.executed,
          waiting: false,
          transactionId: row.withdrawal.transactionId,
          amount: row.amount,
          account: row.account,
          freeTokens: shown.withdrawal.freeTokens,
        }),
      );
    }
  }
  return (
    <Timeline id="plan" position="right" sx={timelineSx}>
      {articles}
    </Timeline>
  );
}

function stepArticle(step: {
  key: string;
  name: string;
  executed: boolean;
  waiting: boolean;
  transactionId?: string;
  amount: bigint;
  account?: string;
  freeTokens: bigint;
}) {
  const status = step.executed ? "Done" : step.waiting ? "Waiting" : "Pending";
  return (
    <TimelineItem key={step.key}>
      <TimelineSeparator>
        <TimelineDot
          sx={
            step.executed
              ? { bgcolor: "#6750a4" }
              : step.waiting
                ? { bgcolor: "#7d5260" }
                : { bgcolor: "#ffffff", border: "2px solid #79747e" }
          }
        />
        <TimelineConnector sx={{ bgcolor: "#cac4d0" }} />
      </TimelineSeparator>
      <TimelineContent sx={{ py: "12px", px: 2 }}>
        <Card
          component="article"
          variant="outlined"
          data-testid="plan-step"
          data-name={step.name}
          data-executed={String(step.executed)}
          data-waiting={String(step.waiting)}
          data-transaction-id={step.transactionId ?? ""}
          data-amount={step.amount.toString()}
          data-account={step.account ?? ""}
          sx={{ borderColor: "#cac4d0" }}
        >
          <CardContent>
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <Typography variant="subtitle1">
                  {stepTitle(step.name)}
                </Typography>
                {step.account === undefined ? null : (
                  <Typography variant="body2" color="text.secondary">
                    {step.account}
                  </Typography>
                )}
              </div>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography>{formatAmount(step.amount)}</Typography>
                <Chip size="small" label={status} sx={chipSx(step)} />
              </Box>
            </Box>
            <Box
              sx={{ display: "flex", justifyContent: "space-between", mt: 1 }}
            >
              <Typography color="text.secondary">Free tokens</Typography>
              <Typography
                data-testid="free-tokens"
                data-base={step.freeTokens.toString()}
              >
                {formatAmount(step.freeTokens)}
              </Typography>
            </Box>
            {step.transactionId === undefined ? null : (
              <Typography data-testid="transaction-id" sx={{ mt: 1 }}>
                {step.transactionId}
              </Typography>
            )}
          </CardContent>
        </Card>
      </TimelineContent>
    </TimelineItem>
  );
}

function stepTitle(name: string): string {
  if (name === "initial-deposit") {
    return "Initial Deposit";
  }
  if (name === "later-deposit") {
    return "Deposit";
  }
  if (name.startsWith("transfer:")) {
    return "Transfer";
  }
  return "Withdrawal";
}

function chipSx(step: { executed: boolean; waiting: boolean }) {
  if (step.executed) {
    return { bgcolor: "#eaddff", color: "#21005d" };
  }
  if (step.waiting) {
    return { bgcolor: "#ffd8e4", color: "#31111d" };
  }
  return {
    bgcolor: "transparent",
    color: "#49454f",
    border: "1px solid #79747e",
  };
}
