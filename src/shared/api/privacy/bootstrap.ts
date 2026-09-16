import {
  createDefaultTransactEngine,
  createStellarPolicyAdapterFromEnvironment,
  createStellarPrivacyClientFromResolvedConfig,
  resolveStellarPrivacyClientConfig,
  type StellarPrivacyClient,
  type StellarTransactEnvironment,
} from '@arcanetech/privacy-sdk-stellar'
import { env } from '@shared/config'
import { signXdr, stellarWalletAdapter } from '@entities/wallet'
import { privacySdkState } from './store'
import { rememberEscrowSendHint } from './pendingEscrow'
import { loadPrivacySdkWasm } from './wasm'

let privacyClient: StellarPrivacyClient | undefined
let bootstrapPromise: Promise<StellarPrivacyClient> | undefined
let liveTransactEnvironment: StellarTransactEnvironment | undefined

const transactEnvironment: StellarTransactEnvironment = {
  network: {
    id: env.networkId,
    rpcUrl: env.rpcUrl,
    networkPassphrase: env.networkPassphrase,
    poolContract: env.poolContract,
    registryContract: env.registryContract,
    applicationId: env.applicationId,
  },
  zkConfigNonce: env.zkConfigNonce,
  kyt: {
    apiBaseUrl: env.kytApiBaseUrl,
    kytPassageRegistryContract: env.kytRegistryContract,
  },
  signTransaction: signXdr,
  resolveTokenContractId: () => env.tokenContract,
  resolveWalletPublicKey: () => stellarWalletAdapter.getAddress(),
  resolveTransferRecipientAtExecute: async ({
    recipientStellarAddress,
    walletPublicKey,
  }) => {
    if (!privacyClient) {
      throw new Error('Privacy client is not ready.')
    }
    const resolved = await privacyClient.resolveTransferRecipient({
      recipientStellarAddress,
      walletPublicKey,
    })
    if (resolved.escrowSend) {
      rememberEscrowSendHint(resolved.escrowSend)
    }
    return resolved
  },
}

export function getPrivacyClient(): StellarPrivacyClient {
  if (!privacyClient) {
    throw new Error('Privacy client is not ready.')
  }
  return privacyClient
}

export function getTransactEnvironment(): StellarTransactEnvironment {
  if (!liveTransactEnvironment) {
    throw new Error('Privacy client is not ready.')
  }
  return liveTransactEnvironment
}

export async function bootstrapPrivacyClient(): Promise<StellarPrivacyClient> {
  if (privacyClient) {
    return privacyClient
  }
  if (bootstrapPromise) {
    return bootstrapPromise
  }

  bootstrapPromise = (async () => {
    const assets = await loadPrivacySdkWasm()
    const resolved = await resolveStellarPrivacyClientConfig(
      {
        network: transactEnvironment.network,
        wallet: stellarWalletAdapter,
        state: privacySdkState.adapter,
        assets,
        auditPublicKeyHex: env.auditPublicKeyHex,
        transactEnvironment,
        policy: createStellarPolicyAdapterFromEnvironment(transactEnvironment),
      },
      async (input) => {
        if (!input.transactEnvironment) {
          throw new Error('Transact environment is missing after client resolve.')
        }
        liveTransactEnvironment = input.transactEnvironment
        return createDefaultTransactEngine(input.assets, input.transactEnvironment)
      },
    )

    if (!resolved.ok) {
      const detail = resolved.result.errors.map((error) => error.message).join('; ')
      throw new Error(detail || 'Privacy client rejected during initialization.')
    }

    const created = createStellarPrivacyClientFromResolvedConfig(resolved.config)
    privacyClient = created
    await seedAssetCatalog(created)
    return created
  })()

  try {
    return await bootstrapPromise
  } catch (error) {
    bootstrapPromise = undefined
    liveTransactEnvironment = undefined
    throw error
  }
}

async function seedAssetCatalog(client: StellarPrivacyClient) {
  await client.upsertAssets([
    {
      id: 1,
      assetId: env.assetId,
      name: env.assetName,
      logoUrl: null,
      issuerAddress: null,
      clientContract: env.tokenContract || null,
      poolContracts: [env.poolContract],
      poolContract: env.poolContract,
      mintable: false,
      mintAmount: null,
      decimals: env.assetDecimals,
    },
  ])
}

export async function syncPoolState(walletPublicKey: string) {
  const client = getPrivacyClient()
  const merkle = await client.syncPoolMerkleState({
    poolContractId: env.poolContract,
    walletPublicKey,
  })
  await client.setPoolMerkleState({
    poolContract: env.poolContract,
    commitments: merkle.commitments,
    commitmentCount: merkle.commitmentCount,
    merkleRootHex: merkle.merkleRootHex,
    updatedAt: merkle.updatedAt,
  })
}
