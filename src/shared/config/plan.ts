export const standConfig = {
  apiBase: '',
  standardInterval: import.meta.env.VITE_STANDARD_INTERVAL ?? '7',
  networkPassphrase: 'Test SDF Network ; September 2015',
  poolRpcUrl: import.meta.env.VITE_POOL_RPC_URL ?? '',
  poolContractId: import.meta.env.VITE_POOL_CONTRACT ?? '',
}
