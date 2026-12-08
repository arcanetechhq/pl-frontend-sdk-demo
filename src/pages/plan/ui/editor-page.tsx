import { createPlanClient } from '@arcanetech/privacy-sdk-automatization-client'
import type { Plan } from '@arcanetech/privacy-sdk-automatization-plan'
import { useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { standConfig } from '@shared/config'
import { formatAmount } from '@shared/lib'
import { requestInitialSigning } from '../api/signing-job'
import { payoutIntervals } from '../model/schedule'
import { clearPreview, readPreview } from '../model/preview-store'
import { signDepositAuthorization } from '../model/sign-deposit'

const planClient = createPlanClient({ baseUrl: standConfig.apiBase })

export function EditorPage() {
  const state = useOutletContext<{ account: string; setError(message: string): void }>()
  const navigate = useNavigate()
  const [preview, setPreview] = useState(readPreview)
  const [signing, setSigning] = useState(false)

  if (preview === undefined) {
    return (
      <section className="panel">
        <h2>No plan to sign</h2>
        <p>Create a plan from the dashboard.</p>
        <button type="button" onClick={() => void navigate('/')}>
          Back to dashboard
        </button>
      </section>
    )
  }

  async function sign() {
    if (preview === undefined || signing) {
      return
    }
    setSigning(true)
    state.setError('')
    try {
      const intervals = payoutIntervals(preview.payouts, Date.now())
      let plan = preview.plan
      let payoutIndex = 0
      for (const [rowIndex, row] of plan.rows.entries()) {
        if (row.kind !== 'payout') {
          continue
        }
        const interval = intervals[payoutIndex]
        payoutIndex += 1
        if (interval === undefined) {
          throw new Error('Payout time must be in the future.')
        }
        plan = await planClient.replaceStepInterval(plan, { rowIndex, role: 'withdrawal' }, interval)
      }
      const covered = await planClient.coverFees(plan)
      const invocation = await requestInitialSigning(covered, state.account)
      const signature = await signDepositAuthorization(invocation, state.account)
      const saved = await planClient.confirm(covered, signature, state.account)
      clearPreview()
      void navigate(`/plan/plans/${saved.id}`)
    } catch (error) {
      state.setError(error instanceof Error ? error.message : 'Request failed')
    } finally {
      setSigning(false)
    }
  }

  return (
    <section className="panel">
      <h2>Review plan</h2>
      <ol className="plan-sequence">
        {preview.plan.rows.map((row, index) => (
          <li key={index}>
            <PlanStep row={row} />
          </li>
        ))}
      </ol>
      <div className="modal-actions">
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            clearPreview()
            setPreview(undefined)
            void navigate('/')
          }}
        >
          Discard
        </button>
        <button type="button" disabled={signing} onClick={() => void sign()}>
          {signing ? 'Signing…' : 'Sign deposit'}
        </button>
      </div>
    </section>
  )
}

function PlanStep(props: { row: Plan['rows'][number] }) {
  const { row } = props
  if (row.kind === 'deposit') {
    return (
      <article>
        <strong>Initial deposit</strong>
        <span>{formatAmount(row.amount)}</span>
      </article>
    )
  }
  const privateReceipt = row.withdrawal.pinnedOutputs.some((note) => note.plaintext.accumulator === '')
  return (
    <article>
      <strong>{privateReceipt ? 'Private note' : 'Withdrawal'}</strong>
      <span>{row.account}</span>
      <span>{formatAmount(row.amount)}</span>
      {row.transfer === undefined ? null : <span>Transfer waits {row.transfer.interval.toString()} ms</span>}
      <span>Pays after {row.withdrawal.interval.toString()} ms</span>
    </article>
  )
}
