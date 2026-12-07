import { initWalletKit, StellarWalletsKit } from '@entities/wallet'
import { standConfig } from '@shared/config'

export async function signDepositAuthorization(
  invocation: {
    root: string
    pinnedOutputCommitments: readonly string[]
    authEntries?: readonly string[]
  },
  address: string,
): Promise<string> {
  const entries = invocation.authEntries ?? []
  if (entries.length === 0) {
    throw new Error('This Deposit has no Soroban authorization to sign')
  }
  if (address.length === 0) {
    throw new Error('Wallet is not ready')
  }
  initWalletKit()
  const signed: string[] = []
  for (const entry of entries) {
    const { signedAuthEntry } = await StellarWalletsKit.signAuthEntry(entry, {
      address,
      networkPassphrase: standConfig.networkPassphrase,
    })
    if (!signedAuthEntry) {
      throw new Error('Wallet did not sign')
    }
    signed.push(signedAuthEntry)
  }
  return JSON.stringify(signed)
}
