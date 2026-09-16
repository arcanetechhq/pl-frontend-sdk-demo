export type RegistrationUiStatus =
  | 'checking'
  | 'unregistered'
  | 'registered'
  | 'needs_restore'

export type AccountStatus = 'registered' | 'unregistered'

export function toAccountStatus(status: RegistrationUiStatus): AccountStatus | null {
  if (status === 'checking') {
    return null
  }
  return status === 'unregistered' ? 'unregistered' : 'registered'
}
