import {
  planToJson,
  restorePlanValue,
  type Plan,
} from '@arcanetech/privacy-sdk-automatization-plan'

const PREVIEW_KEY = 'plan-preview-v1'

export interface StoredPayout {
  readonly at: number
}

export interface StoredPreview {
  readonly plan: Plan
  readonly payouts: readonly StoredPayout[]
}

export function savePreview(preview: StoredPreview): void {
  sessionStorage.setItem(
    PREVIEW_KEY,
    JSON.stringify({
      plan: planToJson(preview.plan),
      payouts: preview.payouts,
    }),
  )
}

export function readPreview(): StoredPreview | undefined {
  const raw = sessionStorage.getItem(PREVIEW_KEY)
  if (raw === null) {
    return undefined
  }
  const parsed: unknown = JSON.parse(raw)
  if (typeof parsed !== 'object' || parsed === null) {
    return undefined
  }
  const body = parsed as { plan?: unknown; payouts?: unknown }
  if (!Array.isArray(body.payouts)) {
    return undefined
  }
  return {
    plan: restorePlanValue(body.plan) as Plan,
    payouts: body.payouts.filter(isStoredPayout),
  }
}

export function clearPreview(): void {
  sessionStorage.removeItem(PREVIEW_KEY)
}

function isStoredPayout(value: unknown): value is StoredPayout {
  return typeof value === 'object' && value !== null && typeof (value as StoredPayout).at === 'number'
}
