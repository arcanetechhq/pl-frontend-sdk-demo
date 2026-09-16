import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { sanitizeAmountInput } from '@shared/lib'

type OperationModalProps = {
  title: string
  description: string
  submitLabel: string
  amountName: string
  busy: boolean
  error: string | null
  progress: string[]
  extraFields?: ReactNode
  onClose: () => void
  onSubmit: (amount: string) => void
}

export function OperationModal({
  title,
  description,
  submitLabel,
  amountName,
  busy,
  error,
  progress,
  extraFields,
  onClose,
  onSubmit,
}: OperationModalProps) {
  const amountId = useId()
  const [amount, setAmount] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) {
      return
    }
    onSubmit(amount)
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) {
          onClose()
        }
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="operation-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="operation-title">{title}</h2>
        <p className="muted">{description}</p>
        <form autoComplete="off" onSubmit={handleSubmit}>
          {extraFields}
          <label htmlFor={amountId}>Amount (XLM)</label>
          <input
            id={amountId}
            name={amountName}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="0.00"
            value={amount}
            disabled={busy}
            onChange={(event) => setAmount(sanitizeAmountInput(event.target.value))}
          />
          {error ? <p className="error-text">{error}</p> : null}
          {progress.length > 0 ? (
            <ol className="progress-log">
              {progress.map((item, index) => (
                <li key={`${item}-${index}`}>{item}</li>
              ))}
            </ol>
          ) : null}
          <div className="modal-actions">
            <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={busy}>
              {busy ? 'Working…' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
