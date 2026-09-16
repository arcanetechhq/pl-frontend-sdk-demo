import { isPreparedOperation } from '@arcanetech/privacy-sdk-stellar'
import { env } from '@shared/config'
import { errorMessage } from '@shared/lib'
import { getPrivacyClient, syncPoolState } from './bootstrap'
import { submitPreparedOperation } from './relay'
import { resolveTransferDestination } from './transferRouter'

async function requirePrivateAddress(owner: string): Promise<string> {
  const client = getPrivacyClient()
  const nonce = await client.getWalletDefaultPrivateAddressNonce(owner)
  if (!nonce) {
    throw new Error('Create a private address before using private payments.')
  }
  const record = await client.getWalletPrivateAddressRecord({ owner, nonce })
  if (!record?.privateAddress) {
    throw new Error('Create a private address before using private payments.')
  }
  return record.privateAddress
}

export async function runDeposit(input: {
  owner: string
  amount: bigint
  onEvent?: (message: string) => void
}) {
  const client = getPrivacyClient()
  const privateAddress = await requirePrivateAddress(input.owner)
  input.onEvent?.('Syncing pool state…')
  await syncPoolState(input.owner)
  input.onEvent?.('Preparing deposit…')
  const operation = await client.deposit({
    from: input.owner,
    to: privateAddress,
    asset: env.assetId,
    amount: input.amount,
    disclosure: {
      senderAddress: 'public',
      recipientAddress: 'private',
      assetAddress: 'public',
      amount: 'public',
    },
  })
  if (!isPreparedOperation(operation)) {
    throw new Error(errorMessage(operation.errors) || 'Deposit prepare failed.')
  }
  await submitPreparedOperation({
    prepared: operation.prepared,
    kind: 'deposit',
    walletPublicKey: input.owner,
    counterparty: privateAddress,
    senderPrivateAddress: privateAddress,
    amount: input.amount,
    execute: (options) => operation.execute(options),
    onEvent: input.onEvent,
  })
}

export async function runWithdraw(input: {
  owner: string
  amount: bigint
  onEvent?: (message: string) => void
}) {
  const client = getPrivacyClient()
  const privateAddress = await requirePrivateAddress(input.owner)
  const to = input.owner
  input.onEvent?.('Syncing pool state…')
  await syncPoolState(input.owner)
  input.onEvent?.('Preparing withdraw…')
  const operation = await client.withdraw({
    from: privateAddress,
    to,
    asset: env.assetId,
    amount: input.amount,
    disclosure: {
      senderAddress: 'private',
      recipientAddress: 'public',
      assetAddress: 'public',
      amount: 'public',
    },
  })
  if (!isPreparedOperation(operation)) {
    throw new Error(errorMessage(operation.errors) || 'Withdraw prepare failed.')
  }
  await submitPreparedOperation({
    prepared: operation.prepared,
    kind: 'withdraw',
    walletPublicKey: input.owner,
    counterparty: to,
    senderPrivateAddress: privateAddress,
    amount: input.amount,
    execute: (options) => operation.execute(options),
    onEvent: input.onEvent,
  })
}

export async function runTransfer(input: {
  owner: string
  recipient: string
  amount: bigint
  onEvent?: (message: string) => void
}) {
  const client = getPrivacyClient()
  const privateAddress = await requirePrivateAddress(input.owner)
  input.onEvent?.('Resolving recipient…')
  const resolved = await resolveTransferDestination(input.owner, input.recipient)
  input.onEvent?.(
    resolved.mode === 'private'
      ? 'Sending to a registered account'
      : 'Sending to an unregistered account',
  )
  input.onEvent?.('Syncing pool state…')
  await syncPoolState(input.owner)
  input.onEvent?.('Preparing transfer…')
  const operation = await client.transfer({
    from: privateAddress,
    to: resolved.to,
    asset: env.assetId,
    amount: input.amount,
    disclosure: {
      senderAddress: 'private',
      recipientAddress: 'private',
      assetAddress: 'private',
      amount: 'private',
    },
  })
  if (!isPreparedOperation(operation)) {
    throw new Error(errorMessage(operation.errors) || 'Transfer prepare failed.')
  }
  await submitPreparedOperation({
    prepared: operation.prepared,
    kind: 'transfer',
    walletPublicKey: input.owner,
    counterparty: resolved.to,
    senderPrivateAddress: privateAddress,
    amount: input.amount,
    execute: (options) => operation.execute(options),
    onEvent: input.onEvent,
  })
}
