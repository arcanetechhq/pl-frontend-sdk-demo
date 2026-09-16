type NoticeProps = {
  tone: 'info' | 'error'
  children: string
  onDismiss?: () => void
}

export function Notice({ tone, children, onDismiss }: NoticeProps) {
  return (
    <p className={tone === 'error' ? 'error-text notice' : 'banner notice'}>
      <span>{children}</span>
      {onDismiss ? (
        <button type="button" className="notice-dismiss" onClick={onDismiss}>
          Dismiss
        </button>
      ) : null}
    </p>
  )
}
