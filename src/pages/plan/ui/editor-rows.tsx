import Timeline from "@mui/lab/Timeline";
import TimelineConnector from "@mui/lab/TimelineConnector";
import TimelineContent from "@mui/lab/TimelineContent";
import TimelineDot from "@mui/lab/TimelineDot";
import TimelineItem from "@mui/lab/TimelineItem";
import TimelineSeparator from "@mui/lab/TimelineSeparator";
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import {
  underfundedSteps,
  type Plan,
  type Step,
} from "@arcanetech/privacy-sdk-automatization-plan";
import { formatAmount } from "@shared/lib";
import { Button } from "@shared/ui";
import type { PayoutAsset } from "../model/trustline";
import { TrustlineNote } from "./trustline-note";

const timelineSx = {
  m: 0,
  p: 0,
  "& .MuiTimelineItem-root:before": { flex: 0, p: 0 },
} as const;

export function EditorRows(props: {
  plan: Plan;
  locked: boolean;
  missing: ReadonlyMap<string, PayoutAsset>;
  onInsert(account: string): void;
}) {
  const short = new Set(underfundedSteps(props.plan));
  return (
    <Timeline id="plan" position="right" sx={timelineSx}>
      {props.plan.rows.map((row, index) =>
        row.kind === "deposit" ? (
          <TimelineItem key={index}>
            <Rail />
            <TimelineContent sx={{ py: "12px", px: 2 }}>
              <Card
                component="article"
                variant="outlined"
                data-testid="plan-row"
                data-kind="deposit"
                data-index={index}
                data-initial={index === 0 ? "true" : "false"}
                data-amount={row.amount.toString()}
                sx={{ borderColor: "#cac4d0" }}
              >
                <CardContent>
                  <Box
                    sx={{ display: "flex", justifyContent: "space-between" }}
                  >
                    <Typography variant="subtitle1">
                      {index === 0 ? "Initial Deposit" : "Deposit"}
                    </Typography>
                    <Typography variant="h5">
                      {formatAmount(row.amount)}
                    </Typography>
                  </Box>
                  <StepFields step={row.step} role="deposit" short={short} />
                </CardContent>
              </Card>
            </TimelineContent>
          </TimelineItem>
        ) : (
          <PayoutRow
            key={index}
            index={index}
            account={row.account}
            amount={row.amount}
            transfer={row.transfer}
            withdrawal={row.withdrawal}
            short={short}
            locked={props.locked}
            missing={props.missing.get(row.account)}
            onInsert={props.onInsert}
          />
        ),
      )}
    </Timeline>
  );
}

function PayoutRow(props: {
  index: number;
  account: string;
  amount: bigint;
  transfer: Step | undefined;
  withdrawal: Step;
  short: Set<Step>;
  locked: boolean;
  missing: PayoutAsset | undefined;
  onInsert(account: string): void;
}) {
  return (
    <TimelineItem>
      <Rail />
      <TimelineContent sx={{ py: "12px", px: 2 }}>
        <Card
          component="article"
          variant="outlined"
          data-testid="plan-row"
          data-kind="payout"
          data-index={props.index}
          data-account={props.account}
          data-amount={props.amount.toString()}
          sx={{ borderColor: "#cac4d0" }}
        >
          <CardContent>
            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <Typography variant="subtitle1">{props.account}</Typography>
              <Typography variant="h5">{formatAmount(props.amount)}</Typography>
            </Box>
            {props.transfer === undefined ? null : (
              <StepFields
                step={props.transfer}
                role="transfer"
                short={props.short}
              />
            )}
            <StepFields
              step={props.withdrawal}
              role="withdrawal"
              short={props.short}
            />
            {props.missing === undefined ? null : (
              <TrustlineNote asset={props.missing} />
            )}
            <Button
              variant="text"
              data-testid="insert-deposit-before"
              data-account={props.account}
              disabled={props.locked}
              onClick={() => props.onInsert(props.account)}
            >
              Insert Deposit before
            </Button>
          </CardContent>
        </Card>
      </TimelineContent>
    </TimelineItem>
  );
}

function Rail() {
  return (
    <TimelineSeparator>
      <TimelineDot sx={{ bgcolor: "#6750a4" }} />
      <TimelineConnector sx={{ bgcolor: "#cac4d0" }} />
    </TimelineSeparator>
  );
}

function StepFields(props: { step: Step; role: string; short: Set<Step> }) {
  const { step, role } = props;
  const underfunded = props.short.has(step);
  const pinned = pinnedOutputAmount(step);
  const title =
    role === "deposit"
      ? "Deposit"
      : role === "transfer"
        ? "Transfer"
        : "Withdrawal";
  return (
    <Stack divider={<Divider flexItem />} spacing={0.5} sx={{ mt: 1 }}>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          py: 0.5,
        }}
      >
        <Typography>{title}</Typography>
        <span
          data-testid="step-underfunded"
          data-role={role}
          data-underfunded={String(underfunded)}
          data-exits={exitAccounts(step)}
        >
          <Chip
            size="small"
            label={underfunded ? "Underfunded" : "Funded"}
            sx={
              underfunded
                ? { bgcolor: "#f9dedc", color: "#b3261e" }
                : { bgcolor: "#e8def8", color: "#1d1b20" }
            }
          />
        </span>
      </Box>
      <Receipt
        label="Remainder"
        testId="forwarded-amount"
        role={role}
        value={forwardedAmount(step)}
      />
      <Receipt
        label="Free tokens"
        testId="free-tokens"
        role={role}
        value={formatAmount(step.freeTokens)}
        base={step.freeTokens.toString()}
      />
      <Receipt
        label="Interval"
        testId="step-interval"
        role={role}
        value={step.interval.toString()}
      />
      <Receipt
        label="Pinned output"
        testId="pinned-output-amount"
        role={role}
        value={formatAmount(pinned)}
        base={pinned.toString()}
      />
    </Stack>
  );
}

function exitAccounts(step: Step): string {
  const accounts: string[] = [];
  for (const note of step.pinnedOutputs) {
    const exit = /^010:(.+):\d+$/.exec(note.plaintext.accumulator);
    if (exit?.[1] !== undefined) {
      accounts.push(exit[1]);
    }
  }
  return accounts.join(",");
}

function forwardedAmount(step: Step): string {
  let total = 0n;
  for (const note of step.pinnedOutputs) {
    if (note.plaintext.accumulator.startsWith("001:")) {
      total += note.plaintext.amount;
    }
  }
  return total.toString();
}

function Receipt(props: {
  label: string;
  testId: string;
  role: string;
  value: string;
  base?: string;
}) {
  return (
    <Box sx={{ display: "flex", justifyContent: "space-between" }}>
      <Typography color="text.secondary">{props.label}</Typography>
      <Typography
        data-testid={props.testId}
        data-role={props.role}
        data-base={props.base}
      >
        {props.value}
      </Typography>
    </Box>
  );
}

function pinnedOutputAmount(step: Step): bigint {
  let total = 0n;
  for (const note of step.pinnedOutputs) {
    total += note.plaintext.amount;
  }
  return total;
}
