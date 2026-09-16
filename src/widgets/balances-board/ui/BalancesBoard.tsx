import { XLM_TOKEN } from '@entities/token'
import { amountToNumber, formatAmount, formatUsdFromXlm } from '@shared/lib'

type BalancesBoardProps = {
  publicAmount: bigint | null
  privateAmount: bigint | null
}

function TokenRow({ amount }: { amount: bigint | null }) {
  const display = amount == null ? '—' : formatAmount(amount)
  const fiat = amount == null ? '—' : formatUsdFromXlm(amountToNumber(amount))

  return (
    <div className="token-row">
      <img className="token-icon" src={XLM_TOKEN.icon} alt="" width={36} height={36} />
      <div className="token-meta">
        <strong className="token-ticker">{XLM_TOKEN.ticker}</strong>
        <span className="muted">{XLM_TOKEN.name}</span>
      </div>
      <div className="token-amounts">
        <strong>{display}</strong>
        <span className="token-fiat">{fiat}</span>
      </div>
    </div>
  )
}

export function BalancesBoard({ publicAmount, privateAmount }: BalancesBoardProps) {
  return (
    <section className="balances-board">
      <article className="panel balance-column">
        <h2>Public</h2>
        <TokenRow amount={publicAmount} />
      </article>
      <article className="panel balance-column">
        <h2>Private</h2>
        <TokenRow amount={privateAmount} />
      </article>
    </section>
  )
}
