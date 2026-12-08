import { createPlanClient } from '@arcanetech/privacy-sdk-automatization-client'
import { StrKey } from '@stellar/stellar-sdk'
import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPrivacyClient } from '@shared/api/privacy'
import { standConfig } from '@shared/config'
import { parseAmount } from '@shared/lib'
import { payoutIntervals } from '@pages/plan/model/schedule'
import { savePreview } from '@pages/plan/model/preview-store'
import { usePayoutTrustlines } from '@pages/plan/model/trustline'

const planClient = createPlanClient({ baseUrl: standConfig.apiBase })

interface PayoutRow {
  readonly id: string
  account: string
  amount: string
  at: string
  delivery: 'public' | 'private'
  registration: 'idle' | 'registered' | 'unregistered'
  privateAddress: string
}

function emptyRow(): PayoutRow {
  return {
    id: crypto.randomUUID(),
    account: '',
    amount: '',
    at: '',
    delivery: 'public',
    registration: 'idle',
    privateAddress: '',
  }
}

export function PayoutPlanForm(props: { owner: string }) {
  const navigate = useNavigate()
  const [rows, setRows] = useState<PayoutRow[]>([emptyRow()])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const publicAccounts = useMemo(
    () =>
      rows
        .filter((row) => row.delivery === 'public' && StrKey.isValidEd25519PublicKey(row.account.trim()))
        .map((row) => row.account.trim()),
    [rows],
  )
  const trust = usePayoutTrustlines(publicAccounts)
  const trustBlocked = trust.pending || trust.missing.size > 0 || trust.error.length > 0

  function update(id: string, patch: Partial<PayoutRow>) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  async function lookup(row: PayoutRow, account: string) {
    if (!StrKey.isValidEd25519PublicKey(account)) {
      update(row.id, { registration: 'idle', privateAddress: '', delivery: 'public' })
      return
    }
    try {
      const status = await getPrivacyClient().checkRegistrationStatus({
        address: account,
        walletPublicKey: props.owner,
      })
      if (status.status === 'registered' && status.privateAddressStpl1) {
        update(row.id, { registration: 'registered', privateAddress: status.privateAddressStpl1 })
        return
      }
      update(row.id, { registration: 'unregistered', privateAddress: '', delivery: 'public' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not check registration')
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || trustBlocked) {
      return
    }
    setBusy(true)
    setError('')
    try {
      const prepared = rows.map((row) => {
        const account = row.account.trim()
        if (!StrKey.isValidEd25519PublicKey(account)) {
          throw new Error('Enter a Stellar G-address.')
        }
        const at = new Date(row.at).getTime()
        if (!Number.isFinite(at)) {
          throw new Error('Choose a payout time.')
        }
        if (row.delivery === 'private' && row.privateAddress.length === 0) {
          throw new Error('Private receipt needs a registered recipient.')
        }
        return {
          account,
          amount: parseAmount(row.amount),
          at,
          delivery: row.delivery,
          privateAddress: row.privateAddress,
        }
      })
      const ordered = [...prepared].sort((left, right) => left.at - right.at)
      const intervals = payoutIntervals(ordered, Date.now())
      let plan = await planClient.compose(
        ordered.map((row) => ({
          account: row.delivery === 'private' ? row.privateAddress : row.account,
          amount: row.amount,
          delivery: row.delivery,
        })),
      )
      let payoutIndex = 0
      for (const [rowIndex, row] of plan.rows.entries()) {
        if (row.kind !== 'payout') {
          continue
        }
        const interval = intervals[payoutIndex]
        payoutIndex += 1
        if (interval === undefined) {
          throw new Error('Choose a payout time.')
        }
        plan = await planClient.replaceStepInterval(plan, { rowIndex, role: 'withdrawal' }, interval)
      }
      savePreview({ plan: await planClient.coverFees(plan), payouts: ordered.map((row) => ({ at: row.at })) })
      void navigate('/plan')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the plan')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel payout-plan">
      <h2>Plan</h2>
      <p>Pay several recipients from one deposit. A registered recipient can take a private note or a public withdrawal.</p>
      <form onSubmit={(event) => void onSubmit(event)}>
        {rows.map((row, index) => (
          <fieldset key={row.id}>
            <legend>Recipient {index + 1}</legend>
            <label>
              G-address
              <input
                value={row.account}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  const account = event.target.value
                  update(row.id, { account, registration: 'idle', privateAddress: '' })
                }}
                onBlur={(event) => void lookup(row, event.target.value.trim())}
              />
            </label>
            <label>
              Amount
              <input value={row.amount} inputMode="decimal" onChange={(event) => update(row.id, { amount: event.target.value })} />
            </label>
            <label>
              Payout time
              <input type="datetime-local" value={row.at} onChange={(event) => update(row.id, { at: event.target.value })} />
            </label>
            <label>
              Receipt
              <select
                value={row.delivery}
                disabled={row.registration !== 'registered'}
                onChange={(event) =>
                  update(row.id, { delivery: event.target.value === 'private' ? 'private' : 'public' })
                }
              >
                <option value="public">Public withdrawal</option>
                <option value="private">Private note</option>
              </select>
            </label>
            {row.registration === 'unregistered' ? <p>Unregistered recipients can only receive a public withdrawal.</p> : null}
            {row.delivery === 'public' && trust.missing.has(row.account.trim()) ? (
              <p>This recipient needs a trustline before the plan can be created.</p>
            ) : null}
            <button type="button" className="button-secondary" onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>
              Remove
            </button>
          </fieldset>
        ))}
        {trust.error.length > 0 ? <p>{trust.error}</p> : null}
        {error.length > 0 ? <p>{error}</p> : null}
        <div className="modal-actions">
          <button type="button" className="button-secondary" onClick={() => setRows((current) => [...current, emptyRow()])}>
            Add recipient
          </button>
          <button type="submit" disabled={busy || trustBlocked || rows.length === 0}>
            {busy ? 'Creating plan…' : 'Review plan'}
          </button>
        </div>
      </form>
    </section>
  )
}
