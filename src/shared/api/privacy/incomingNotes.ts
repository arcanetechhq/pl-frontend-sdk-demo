const INCOMING_NOTES_PREFIX = 'privacy-incoming-notes:v1'

export type IncomingPrivateNote = {
  id: string
  asset: string
  amount: string
  privateAddress: string
  poolContract?: string
  commitmentHex?: string
  nullifierHex?: string
  txHash?: string
  depositScalarHex?: string
  precommitementHex?: string
  coinNote?: {
    value: string
    nullifier: string
    secret: string
    commitment: string
    asset_hi: string
    asset_lo: string
    application_id?: string
  }
}

function notesKey(privateAddress: string) {
  return `${INCOMING_NOTES_PREFIX}:${privateAddress}`
}

function isIncomingPrivateNote(value: unknown): value is IncomingPrivateNote {
  if (!value || typeof value !== 'object') {
    return false
  }
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.asset === 'string' &&
    typeof item.amount === 'string' &&
    typeof item.privateAddress === 'string'
  )
}

function readNotes(privateAddress: string): IncomingPrivateNote[] {
  const raw = localStorage.getItem(notesKey(privateAddress))
  if (!raw) {
    return []
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(isIncomingPrivateNote)
  } catch {
    return []
  }
}

export function saveIncomingPrivateNote(note: IncomingPrivateNote) {
  const current = readNotes(note.privateAddress)
  const next = [note, ...current.filter((item) => item.id !== note.id)]
  localStorage.setItem(notesKey(note.privateAddress), JSON.stringify(next))
}

export function loadIncomingPrivateNotes(privateAddress: string): IncomingPrivateNote[] {
  return readNotes(privateAddress)
}

export function clearIncomingPrivateNotes(privateAddress: string) {
  localStorage.removeItem(notesKey(privateAddress))
}

export function takeIncomingPrivateNotes(privateAddress: string): IncomingPrivateNote[] {
  const notes = readNotes(privateAddress)
  if (notes.length > 0) {
    localStorage.removeItem(notesKey(privateAddress))
  }
  return notes
}
