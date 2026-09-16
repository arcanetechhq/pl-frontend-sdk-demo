import {
  fetchEscrowOutputNoteEvents,
  finalizeSpendOperationAtExecute,
  getPrivacyPoolService,
  prepareEscrowSweepOperation,
  reconstructEscrowNote,
  submitSorobanConfidentialTransfer,
} from '@arcanetech/privacy-sdk-stellar'
import { env } from '@shared/config'
import { ensurePrivateRecordsArray } from './store'
import { getPrivacyClient, getTransactEnvironment, syncPoolState } from './bootstrap'
import {
  markIncomingEscrowAccepted,
  type IncomingEscrowTransfer,
} from './pendingEscrow'

async function requirePrivateAddress(owner: string): Promise<string> {
  const client = getPrivacyClient()
  const nonce = await client.getWalletDefaultPrivateAddressNonce(owner)
  if (!nonce) {
    throw new Error('Create a private address before accepting incoming transfers.')
  }
  const record = await client.getWalletPrivateAddressRecord({ owner, nonce })
  if (!record?.privateAddress) {
    throw new Error('Create a private address before accepting incoming transfers.')
  }
  return record.privateAddress
}

export async function runAcceptIncomingEscrow(input: {
  owner: string
  incoming: IncomingEscrowTransfer
  onEvent?: (message: string) => void
}) {
  const client = getPrivacyClient()
  const privateAddress = await requirePrivateAddress(input.owner)
  const environment = getTransactEnvironment()

  input.onEvent?.('Loading escrow note from the pool…')
  const events = await fetchEscrowOutputNoteEvents({
    transactEnvironment: environment,
    txId: input.incoming.txHash,
    poolAddress: env.poolContract,
  })
  if (events.length === 0) {
    throw new Error('No escrow note was found for this transfer.')
  }

  let reconstructed
  let lastError: unknown
  for (const event of events) {
    try {
      reconstructed = await reconstructEscrowNote({
        claimantAddress: input.owner,
        nonceDecimal: input.incoming.nonceDecimal,
        seq: event.outputIndex,
        events,
      })
      break
    } catch (error) {
      lastError = error
    }
  }
  if (!reconstructed) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Could not decrypt the escrow note for this account.')
  }

  input.onEvent?.('Syncing pool state…')
  await syncPoolState(input.owner)

  let prepared = prepareEscrowSweepOperation({
    walletPublicKey: input.owner,
    claimantAddress: input.owner,
    registeredPrivateAddress: privateAddress,
    reconstructed,
    poolContract: env.poolContract,
    asset: env.assetId,
  })

  input.onEvent?.('Generating zero-knowledge proof…')
  prepared = await finalizeSpendOperationAtExecute(
    prepared,
    environment,
    getPrivacyPoolService(),
  )
  const artifacts = prepared.transactArtifacts
  if (!artifacts?.proofHex || !artifacts.publicHex || !artifacts.walletPublicKey) {
    throw new Error('Escrow accept is missing transact artifacts.')
  }

  input.onEvent?.('Submitting with the connected wallet…')
  const txHash = await submitSorobanConfidentialTransfer({
    contractId: env.poolContract,
    walletPublicKey: artifacts.walletPublicKey,
    proofHex: artifacts.proofHex,
    publicHex: artifacts.publicHex,
    ...artifacts.ciphertextHex ? { ciphertextHex: artifacts.ciphertextHex } : {},
    ...artifacts.outputNoteEphemeralScalars
      ? { outputNoteEphemeralScalars: artifacts.outputNoteEphemeralScalars }
      : {},
    ...artifacts.applicationIdsPlaintext
      ? { applicationIdsPlaintext: artifacts.applicationIdsPlaintext }
      : {},
    networkPassphrase: env.networkPassphrase,
    sorobanRpcUrl: env.rpcUrl,
    transactEnvironment: environment,
  })

  ensurePrivateRecordsArray()
  const ownOutputs = prepared.outputRecords.filter(
    (record) => record.privateAddress === privateAddress,
  )
  if (ownOutputs.length > 0) {
    await client.state.savePrivateRecords(
      ownOutputs.map((record) => ({
        ...record,
        txHash,
        status: 'finalized' as const,
      })),
    )
  }
  if (prepared.consumedRecords.length > 0) {
    await client.state.markPrivateRecordsUsed(prepared.consumedRecords)
  }

  markIncomingEscrowAccepted(input.owner, input.incoming.id)
}
