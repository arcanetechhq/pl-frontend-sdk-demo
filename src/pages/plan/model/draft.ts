import type { Plan } from '@arcanetech/privacy-sdk-automatization-plan'

export interface DraftRecipient {
  readonly account: string
  readonly amount: bigint
}

export interface EditorDraft {
  readonly recipients: readonly DraftRecipient[]
  readonly plan: Plan | undefined
}

export function emptyDraft(): EditorDraft {
  return { recipients: [], plan: undefined }
}

export function withPlan(draft: EditorDraft, plan: Plan): EditorDraft {
  return { recipients: draft.recipients, plan }
}
