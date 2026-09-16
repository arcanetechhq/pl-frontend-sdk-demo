type StatusBadgeProps = {
  status: 'registered' | 'unregistered'
}

const LABELS: Record<StatusBadgeProps['status'], string> = {
  unregistered: 'Unregistered',
  registered: 'Registered',
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return <span className={`status-badge status-badge--${status}`}>{LABELS[status]}</span>
}
