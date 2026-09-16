import type { AccountStatus, RegistrationUiStatus } from '@entities/account'
import { CopyButton, StatusBadge } from '@shared/ui'

type AccountPanelProps = {
  address: string
  clientReady: boolean
  accountStatus: AccountStatus | null
  registration: RegistrationUiStatus
  busy: boolean
  onRegister: () => void
}

export function AccountPanel({
  address,
  clientReady,
  accountStatus,
  registration,
  busy,
  onRegister,
}: AccountPanelProps) {
  const showRestore = registration === 'needs_restore'
  const showCreate = registration === 'unregistered'
  const createLabel = showRestore ? 'Restore' : 'Create private address'

  return (
    <section className="panel account-panel">
      <div className="account-identity">
        <div>
          <span className="label">Connected account</span>
          <div className="address-row">
            <code title={address}>{address}</code>
            <CopyButton value={address} />
          </div>
        </div>
        <div className="account-status">
          <span className="label">Account status</span>
          {accountStatus ? <StatusBadge status={accountStatus} /> : null}
        </div>
      </div>

      {showCreate || showRestore ? (
        <div className="account-register">
          <p className="muted">
            {showRestore
              ? 'This wallet is registered on-chain. Sign once to restore local private keys.'
              : 'Create a private payment address for this Freighter account, then deposit, transfer, or withdraw.'}
          </p>
          <button type="button" disabled={!clientReady || busy} onClick={onRegister}>
            {busy ? 'Waiting for Freighter…' : createLabel}
          </button>
        </div>
      ) : null}
    </section>
  )
}
