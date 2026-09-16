const POOL_HOST_ERRORS: Record<string, string> = {
  '1': 'Nullifier already used',
  '2': 'Insufficient XLM balance for this deposit',
  '3': 'ZK proof verification failed',
  '7': 'Invalid public signals',
  '8': 'Invalid token amount',
  '9': 'Merkle root is unknown or stale — sync pool state and retry',
  '12': 'KYT registry is missing on the pool',
  '15': 'ZK config nonce is not registered on the pool',
  '16': 'ZK config nonce is deprecated',
}

export function summarizeHostError(message: string): string {
  const missingFn = message.match(
    /trying to invoke non-existent contract function[^\w]+([A-Za-z0-9_]+)/,
  )?.[1]
  if (missingFn) {
    return `VITE_POOL_CONTRACT is not a privacy pool (missing ${missingFn}). Use the pool contract that exports transact / get_zk_config, not a confidential token C-address.`
  }
  const contractCode = message.match(/Error\(Contract, #(\d+)\)/)?.[1]
  if (contractCode && POOL_HOST_ERRORS[contractCode]) {
    return `${POOL_HOST_ERRORS[contractCode]} (contract error #${contractCode}).`
  }
  const wasm = message.match(/Error\(WasmVm, ([^)]+)\)/)?.[1]
  if (wasm) {
    return `Soroban HostError: WasmVm ${wasm}. The pool rejected the simulated call.`
  }
  return message
}
