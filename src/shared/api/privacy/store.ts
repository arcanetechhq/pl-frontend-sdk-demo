import {
  bindReduxStateAdapter,
  createReduxStateAdapter,
  hydrateReduxPrivacySdkState,
} from '@arcanetech/privacy-sdk-state-redux'
import { configureStore } from '@reduxjs/toolkit'

export const privacySdkState = createReduxStateAdapter({
  reducerPath: 'privacySdkState',
})

export const EMPTY_PRIVACY_STATE = {
  privateRecords: [] as Record<string, unknown>[],
  registry: {
    privateAddresses: {},
    registeredAddresses: {},
    lookups: {},
  },
  assets: {
    byId: {},
    listOrder: [],
  },
  balances: {
    publicByOwnerAsset: {},
  },
  pools: {
    byContract: {},
    leafEphemeralByContractAndIndex: {},
  },
  deliveries: {
    incomingById: {},
    syncByPrivateAddressAsset: {},
  },
  transactions: {
    byHash: {},
  },
  wallet: {
    privateAddressScalars: {},
    privateAddressRecords: {},
    defaultPrivateAddressNonce: {},
  },
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function deepMerge(
  base: Record<string, unknown>,
  overlay?: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = structuredClone(base)
  if (!overlay) {
    return merged
  }
  for (const [key, value] of Object.entries(overlay)) {
    const current = merged[key]
    if (isPlainObject(current) && isPlainObject(value)) {
      merged[key] = deepMerge(current, value)
    } else {
      merged[key] = value
    }
  }
  return merged
}

export const store = configureStore({
  reducer: {
    [privacySdkState.reducerPath]: privacySdkState.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({ serializableCheck: false }).concat(
      privacySdkState.middleware,
    ),
})

bindReduxStateAdapter(privacySdkState, store)
store.dispatch(hydrateReduxPrivacySdkState(structuredClone(EMPTY_PRIVACY_STATE)))

const STORAGE_PREFIX = 'privacy-sdk-state:v1'

function coercePrivacyBranch(branch: Record<string, unknown>): Record<string, unknown> {
  const privateRecords = branch.privateRecords
  if (Array.isArray(privateRecords)) {
    return branch
  }
  if (isPlainObject(privateRecords)) {
    return {
      ...branch,
      privateRecords: Object.values(privateRecords).filter((item) => isPlainObject(item)),
    }
  }
  return { ...branch, privateRecords: [] }
}

export function loadSavedPrivacyBranch(owner: string): Record<string, unknown> | undefined {
  const raw = localStorage.getItem(`${STORAGE_PREFIX}:${owner}`)
  if (!raw) {
    return undefined
  }
  try {
    return coercePrivacyBranch(JSON.parse(raw) as Record<string, unknown>)
  } catch {
    return undefined
  }
}

export function persistPrivacyBranch(owner: string, branch: Record<string, unknown>) {
  localStorage.setItem(
    `${STORAGE_PREFIX}:${owner}`,
    JSON.stringify(coercePrivacyBranch(branch)),
  )
}

export function ensurePrivateRecordsArray() {
  const branch = store.getState().privacySdkState as Record<string, unknown>
  if (Array.isArray(branch.privateRecords)) {
    return
  }
  store.dispatch(hydrateReduxPrivacySdkState(coercePrivacyBranch(branch)))
}

export function hydratePrivacyStateForOwner(owner: string) {
  const saved = loadSavedPrivacyBranch(owner)
  const next = coercePrivacyBranch(deepMerge(EMPTY_PRIVACY_STATE, saved))
  store.dispatch(hydrateReduxPrivacySdkState(next))
  persistPrivacyBranch(owner, next)
}

export function subscribePrivacyPersistence(owner: string): () => void {
  let previous = store.getState().privacySdkState
  return store.subscribe(() => {
    const branch = store.getState().privacySdkState
    if (branch === previous) {
      return
    }
    previous = branch
    persistPrivacyBranch(owner, branch as Record<string, unknown>)
  })
}
