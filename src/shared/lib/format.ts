import { env } from '@shared/config'
import { summarizeHostError } from './hostError'

export function shortenAddress(value: string | undefined): string {
  if (!value) {
    return '—'
  }
  if (value.length <= 16) {
    return value
  }
  return `${value.slice(0, 6)}…${value.slice(-6)}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function jsonPreview(value: unknown): string {
  try {
    const serialized = JSON.stringify(
      value,
      (_key, nested) => (typeof nested === 'bigint' ? nested.toString() : nested),
    )
    if (!serialized || serialized === '{}' || serialized === '[]') {
      return ''
    }
    return serialized.length > 1200 ? `${serialized.slice(0, 1200)}…` : serialized
  } catch {
    return ''
  }
}

function collectText(value: unknown, seen: Set<unknown>): string[] {
  if (value == null) {
    return []
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed && trimmed !== '[object Object]' ? [trimmed] : []
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return [String(value)]
  }
  if (typeof value === 'bigint') {
    return [value.toString()]
  }
  if (typeof value !== 'object') {
    const fallback = String(value)
    return fallback === '[object Object]' ? [] : [fallback]
  }
  if (seen.has(value)) {
    return []
  }
  seen.add(value)

  if (value instanceof Error) {
    const extra = value as Error & { cause?: unknown; errors?: unknown }
    return [
      ...collectText(value.message, seen),
      ...collectText(extra.cause, seen),
      ...collectText(extra.errors, seen),
    ]
  }

  if (Array.isArray(value)) {
    return value.flatMap((item) => collectText(item, seen))
  }

  if (!isRecord(value)) {
    return []
  }

  const parts = [
    ...collectText(value.message, seen),
    ...collectText(value.error, seen),
    ...collectText(value.reason, seen),
    ...collectText(value.publicReason, seen),
    ...collectText(value.detail, seen),
    ...collectText(value.title, seen),
    ...collectText(value.errors, seen),
    ...collectText(value.cause, seen),
    ...collectText(value.data, seen),
    ...collectText(value.body, seen),
    ...collectText(value.result, seen),
    ...collectText(value.response, seen),
    ...collectText(value.details, seen),
  ]

  if (typeof value.code === 'string' || typeof value.code === 'number') {
    parts.push(`code ${String(value.code)}`)
  }
  if (typeof value.stage === 'string' && value.stage) {
    parts.push(`stage ${value.stage}`)
  }

  if (parts.length === 0) {
    const preview = jsonPreview(value)
    return preview ? [preview] : []
  }
  return parts
}

export function errorMessage(error: unknown): string {
  const unique = [...new Set(collectText(error, new Set()))]
  const message = unique.join(' — ')
  if (message.includes('expected magic word') || message.includes('WebAssembly.Module')) {
    return 'Privacy SDK WASM failed to load. Restart the dev server and reload the page.'
  }
  if (message.includes('JSONPath does not resolve to an array: $.privateRecords')) {
    return 'The on-chain payment likely succeeded, but the private note was not saved. Reload, then check public XLM before depositing again.'
  }
  if (message.includes('JSONPath segment not found')) {
    return 'Local privacy state was missing wallet records. Reload the page to recreate it.'
  }
  if (message.includes('PrivacyPoolService is not configured')) {
    return 'Privacy SDK is not ready. Reload the page after the wallet connects.'
  }
  if (message.includes('Prepared operation is missing transact artifacts')) {
    return 'Withdraw and private transfer need a ZK proof before Protocol Relay. Reload and try again.'
  }
  if (message.includes('Application is not bound to this pool')) {
    return `KYT rejected application ${env.applicationId}: it is not bound to this privacy pool. Bind this application to VITE_POOL_CONTRACT, then restart the dev server.`
  }
  if (/failed to fetch/i.test(message) || message.includes('NetworkError')) {
    return 'Could not reach Arcane Pay (KYT/Relay) or Soroban RPC. Retry, disable blockers for this page, and restart npm run dev so the local API proxy is active.'
  }
  if (message.includes('HostError') || message.includes('non-existent contract function')) {
    return summarizeHostError(message)
  }
  if (message) {
    return message
  }
  return 'Something went wrong.'
}
