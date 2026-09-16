import { formatXlm, shortenAddress } from '@shared/lib'
import type {
  IncomingEscrowTransfer,
  PendingEscrowTransfer,
} from '@shared/api/privacy'

type EscrowListsProps = {
  incoming: IncomingEscrowTransfer[]
  outgoing: PendingEscrowTransfer[]
  operationsEnabled: boolean
  busyAction: string | null
  onAccept: (item: IncomingEscrowTransfer) => void
}

export function EscrowLists({
  incoming,
  outgoing,
  operationsEnabled,
  busyAction,
  onAccept,
}: EscrowListsProps) {
  return (
    <>
      {incoming.length > 0 ? (
        <section className="panel pending-escrow">
          <h2>Incoming transfers</h2>
          <p className="muted">
            These arrived before you registered. They are not Private XLM until you accept
            them into your private address.
          </p>
          <ul className="pending-list">
            {incoming.map((item) => (
              <li key={item.id}>
                <strong>{formatXlm(BigInt(item.amount))}</strong>
                {item.sender ? (
                  <span title={item.sender}>From {shortenAddress(item.sender)}</span>
                ) : null}
                <span className="muted">Waiting for you to accept</span>
                <button
                  type="button"
                  disabled={!operationsEnabled || Boolean(busyAction)}
                  onClick={() => onAccept(item)}
                >
                  {busyAction === item.id ? 'Accepting…' : 'Accept'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {outgoing.length > 0 ? (
        <section className="panel pending-escrow">
          <h2>Waiting for recipient</h2>
          <p className="muted">
            These transfers were sent to an unregistered address. They are not spendable
            Private XLM. The recipient can accept them after they register.
          </p>
          <ul className="pending-list">
            {outgoing.map((item) => (
              <li key={item.id}>
                <strong>{formatXlm(BigInt(item.amount))}</strong>
                <span title={item.recipient}>{shortenAddress(item.recipient)}</span>
                <span className="muted">Waiting for the recipient to register and accept</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}
