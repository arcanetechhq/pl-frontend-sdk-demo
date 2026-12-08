export type OperationKind = 'deposit' | 'transfer' | 'withdraw'

type OperationsBarProps = {
  enabled: boolean
  onSelect: (kind: OperationKind) => void
  onDisbursement: () => void
}

export function OperationsBar({ enabled, onSelect, onDisbursement }: OperationsBarProps) {
  return (
    <section className="actions">
      <button type="button" disabled={!enabled} onClick={() => onSelect('deposit')}>
        Deposit
      </button>
      <button type="button" disabled={!enabled} onClick={() => onSelect('transfer')}>
        Transfer
      </button>
      <button type="button" disabled={!enabled} onClick={() => onSelect('withdraw')}>
        Withdraw
      </button>
      <button type="button" disabled={!enabled} onClick={onDisbursement}>
        Disbursement
      </button>
    </section>
  )
}
