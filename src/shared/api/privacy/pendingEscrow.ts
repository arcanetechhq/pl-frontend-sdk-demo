const OUTGOING_PREFIX = 'privacy-pending-escrow:v1'
const INCOMING_PREFIX = 'privacy-incoming-escrow:v1'
const HINT_PREFIX = 'privacy-escrow-hint:v1'

export type PendingEscrowTransfer = {
  id: string
  txHash?: string
  recipient: string
  amount: string
  createdAt: string
  status: 'waiting_for_recipient' | 'accepted'
}

export type IncomingEscrowTransfer = {
  id: string
  txHash: string
  sender?: string
  amount: string
  nonceDecimal: string
  createdAt: string
  status: 'waiting_to_accept' | 'accepted'
}

export type EscrowSendHint = {
  nonceDecimal: string
  recipientHi: string
  recipientLo: string
  recipientStellarAddress: string
}

function outgoingKey(owner: string) {
  return `${OUTGOING_PREFIX}:${owner}`
}

function incomingKey(owner: string) {
  return `${INCOMING_PREFIX}:${owner}`
}

function hintKey(recipient: string) {
  return `${HINT_PREFIX}:${recipient}`
}

function readJson<T>(key: string, guard: (value: unknown) => value is T): T[] {
  const raw = localStorage.getItem(key)
  if (!raw) {
    return []
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(guard)
  } catch {
    return []
  }
}

export function rememberEscrowSendHint(hint: EscrowSendHint) {
  localStorage.setItem(hintKey(hint.recipientStellarAddress), JSON.stringify(hint))
}

export function readEscrowSendHint(recipient: string): EscrowSendHint | undefined {
  const raw = localStorage.getItem(hintKey(recipient))
  if (!raw) {
    return undefined
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!isEscrowSendHint(parsed)) {
      return undefined
    }
    return parsed
  } catch {
    return undefined
  }
}

export function loadPendingEscrowTransfers(owner: string): PendingEscrowTransfer[] {
  return readJson(outgoingKey(owner), isPendingEscrowTransfer).filter(
    (item) => item.status === 'waiting_for_recipient',
  )
}

export function savePendingEscrowTransfer(owner: string, item: PendingEscrowTransfer) {
  const current = readJson(outgoingKey(owner), isPendingEscrowTransfer)
  const next = [item, ...current.filter((entry) => entry.id !== item.id)]
  localStorage.setItem(outgoingKey(owner), JSON.stringify(next))
}

export function loadIncomingEscrowTransfers(owner: string): IncomingEscrowTransfer[] {
  return readJson(incomingKey(owner), isIncomingEscrowTransfer).filter(
    (item) => item.status === 'waiting_to_accept',
  )
}

export function saveIncomingEscrowTransfer(recipient: string, item: IncomingEscrowTransfer) {
  const current = readJson(incomingKey(recipient), isIncomingEscrowTransfer)
  const next = [item, ...current.filter((entry) => entry.id !== item.id)]
  localStorage.setItem(incomingKey(recipient), JSON.stringify(next))
}

export function markIncomingEscrowAccepted(recipient: string, id: string) {
  const current = readJson(incomingKey(recipient), isIncomingEscrowTransfer)
  localStorage.setItem(
    incomingKey(recipient),
    JSON.stringify(
      current.map((item) => (item.id === id ? { ...item, status: 'accepted' as const } : item)),
    ),
  )
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(`${OUTGOING_PREFIX}:`)) {
      continue
    }
    const outgoing = readJson(key, isPendingEscrowTransfer)
    const next = outgoing.map((item) =>
      item.id === id || item.txHash === id ? { ...item, status: 'accepted' as const } : item,
    )
    localStorage.setItem(key, JSON.stringify(next))
  }
}

function isEscrowSendHint(value: unknown): value is EscrowSendHint {
  if (!value || typeof value !== 'object') {
    return false
  }
  const item = value as Record<string, unknown>
  return (
    typeof item.nonceDecimal === 'string' &&
    typeof item.recipientHi === 'string' &&
    typeof item.recipientLo === 'string' &&
    typeof item.recipientStellarAddress === 'string'
  )
}

function isPendingEscrowTransfer(value: unknown): value is PendingEscrowTransfer {
  if (!value || typeof value !== 'object') {
    return false
  }
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.recipient === 'string' &&
    typeof item.amount === 'string' &&
    typeof item.createdAt === 'string' &&
    (item.status === 'waiting_for_recipient' || item.status === 'accepted')
  )
}

function isIncomingEscrowTransfer(value: unknown): value is IncomingEscrowTransfer {
  if (!value || typeof value !== 'object') {
    return false
  }
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.txHash === 'string' &&
    typeof item.amount === 'string' &&
    typeof item.nonceDecimal === 'string' &&
    typeof item.createdAt === 'string' &&
    (item.status === 'waiting_to_accept' || item.status === 'accepted')
  )
}
