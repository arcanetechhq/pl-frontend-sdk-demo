import Timeline from '@mui/lab/Timeline'
import TimelineConnector from '@mui/lab/TimelineConnector'
import TimelineContent from '@mui/lab/TimelineContent'
import TimelineDot from '@mui/lab/TimelineDot'
import TimelineItem from '@mui/lab/TimelineItem'
import TimelineSeparator from '@mui/lab/TimelineSeparator'
import { Box, Card, CardContent, Chip, Divider, Stack, Typography } from '@mui/material'
import {
  underfundedSteps,
  type Plan,
  type Step,
} from '@arcanetech/privacy-sdk-automatization-plan'
import { Button } from '@shared/ui'

const timelineSx = {
  m: 0,
  p: 0,
  '& .MuiTimelineItem-root:before': { flex: 0, p: 0 },
} as const

export function EditorRows(props: { plan: Plan; onInsert(account: string): void }) {
  const short = new Set(underfundedSteps(props.plan))
  return (
    <Timeline id="plan" position="right" sx={timelineSx}>
      {props.plan.rows.map((row, index) =>
        row.kind === 'deposit' ? (
          <TimelineItem key={index}>
            <Rail />
            <TimelineContent sx={{ py: '12px', px: 2 }}>
              <Card
                component="article"
                variant="outlined"
                data-testid="plan-row"
                data-kind="deposit"
                data-index={index}
                data-initial={index === 0 ? 'true' : 'false'}
                data-amount={row.amount.toString()}
                sx={{ borderColor: '#cac4d0' }}
              >
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="subtitle1">
                      {index === 0 ? 'Initial Deposit' : 'Deposit'}
                    </Typography>
                    <Typography variant="h5">{row.amount.toString()}</Typography>
                  </Box>
                  <StepFields step={row.step} role="deposit" short={short} />
                </CardContent>
              </Card>
            </TimelineContent>
          </TimelineItem>
        ) : (
          <TimelineItem key={index}>
            <Rail />
            <TimelineContent sx={{ py: '12px', px: 2 }}>
              <Card
                component="article"
                variant="outlined"
                data-testid="plan-row"
                data-kind="payout"
                data-index={index}
                data-account={row.account}
                data-amount={row.amount.toString()}
                sx={{ borderColor: '#cac4d0' }}
              >
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="subtitle1">{row.account}</Typography>
                    <Typography variant="h5">{row.amount.toString()}</Typography>
                  </Box>
                  {row.transfer === undefined ? null : (
                    <StepFields step={row.transfer} role="transfer" short={short} />
                  )}
                  <StepFields step={row.withdrawal} role="withdrawal" short={short} />
                  <Button
                    variant="text"
                    data-testid="insert-deposit-before"
                    data-account={row.account}
                    onClick={() => props.onInsert(row.account)}
                  >
                    Insert Deposit before
                  </Button>
                </CardContent>
              </Card>
            </TimelineContent>
          </TimelineItem>
        ),
      )}
    </Timeline>
  )
}

function Rail() {
  return (
    <TimelineSeparator>
      <TimelineDot sx={{ bgcolor: '#6750a4' }} />
      <TimelineConnector sx={{ bgcolor: '#cac4d0' }} />
    </TimelineSeparator>
  )
}

function StepFields(props: { step: Step; role: string; short: Set<Step> }) {
  const { step, role } = props
  const underfunded = props.short.has(step)
  const title = role === 'deposit' ? 'Deposit' : role === 'transfer' ? 'Transfer' : 'Withdrawal'
  return (
    <Stack divider={<Divider flexItem />} spacing={0.5} sx={{ mt: 1 }}>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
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
            label={underfunded ? 'Underfunded' : 'Funded'}
            sx={
              underfunded
                ? { bgcolor: '#f9dedc', color: '#b3261e' }
                : { bgcolor: '#e8def8', color: '#1d1b20' }
            }
          />
        </span>
      </Box>
      <Receipt label="Remainder" testId="forwarded-amount" role={role} value={forwardedAmount(step)} />
      <Receipt label="Free tokens" testId="free-tokens" role={role} value={step.freeTokens.toString()} />
      <Receipt label="Interval" testId="step-interval" role={role} value={step.interval.toString()} />
      <Receipt
        label="Pinned output"
        testId="pinned-output-amount"
        role={role}
        value={pinnedOutputAmount(step)}
      />
    </Stack>
  )
}

function exitAccounts(step: Step): string {
  const accounts: string[] = []
  for (const note of step.pinnedOutputs) {
    const exit = /^010:(.+):\d+$/.exec(note.plaintext.accumulator)
    if (exit?.[1] !== undefined) {
      accounts.push(exit[1])
    }
  }
  return accounts.join(',')
}

function forwardedAmount(step: Step): string {
  let total = 0n
  for (const note of step.pinnedOutputs) {
    if (note.plaintext.accumulator.startsWith('001:')) {
      total += note.plaintext.amount
    }
  }
  return total.toString()
}

function Receipt(props: { label: string; testId: string; role: string; value: string }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
      <Typography color="text.secondary">{props.label}</Typography>
      <Typography data-testid={props.testId} data-role={props.role}>
        {props.value}
      </Typography>
    </Box>
  )
}

function pinnedOutputAmount(step: Step): string {
  let total = 0n
  for (const note of step.pinnedOutputs) {
    total += note.plaintext.amount
  }
  return total.toString()
}
