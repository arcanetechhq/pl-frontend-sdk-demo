import {
  buildPrivateAddressSignMessage,
  getPrivacyPoolService,
  spendScalarHexFromStellarSignature,
} from '@arcanetech/privacy-sdk-stellar'
import { StellarWalletsKit } from '@entities/wallet'
import { env, PRIVATE_ADDRESS_NONCE } from '@shared/config'
import { signatureToSdkString } from '@shared/lib'
import { getPrivacyClient } from './bootstrap'

export type RegistrationUiStatus =
  | 'checking'
  | 'unregistered'
  | 'registered'
  | 'needs_restore'

export async function readRegistration(address: string) {
  const client = getPrivacyClient()
  const lookup = await client.checkRegistrationStatus({
    address,
    walletPublicKey: address,
  })
  const nonce =
    (await client.getWalletDefaultPrivateAddressNonce(address).catch(() => undefined)) ??
    PRIVATE_ADDRESS_NONCE
  const localRecord = await client
    .getWalletPrivateAddressRecord({
      owner: address,
      nonce,
    })
    .catch(() => undefined)
  const localScalar = await client
    .getWalletPrivateAddressScalar({
      owner: address,
      nonce,
    })
    .catch(() => undefined)
  const hasLocalKeys = Boolean(localRecord?.privateAddress && localScalar?.scalarHex)

  let status: RegistrationUiStatus = 'unregistered'
  if (lookup.status === 'registered' && hasLocalKeys) {
    status = 'registered'
  } else if (lookup.status === 'registered' && !hasLocalKeys) {
    status = 'needs_restore'
  }

  return {
    status,
    lookup,
    privateAddress: localRecord?.privateAddress ?? lookup.privateAddressStpl1,
    hasLocalKeys,
  }
}

export async function createOrRestorePrivateAddress(address: string) {
  const client = getPrivacyClient()
  const domain = {
    networkPassphrase: env.networkPassphrase,
    poolContract: env.poolContract,
    registryContract: env.registryContract,
  }
  const nonce = PRIVATE_ADDRESS_NONCE
  const message = buildPrivateAddressSignMessage(address, domain, nonce)
  const { signedMessage } = await StellarWalletsKit.signMessage(message, {
    networkPassphrase: env.networkPassphrase,
    address,
  })
  if (!signedMessage) {
    throw new Error('Freighter did not return a signature for private address setup.')
  }

  const signature = signatureToSdkString(signedMessage)
  const scalarHex = await spendScalarHexFromStellarSignature(signature, domain)
  const privateAddress = await getPrivacyPoolService().generatePrivateAddressFromStellarSignature(
    signature,
    domain,
  )

  await client.saveWalletPrivateAddressRecord({
    owner: address,
    nonce,
    privateAddress,
    createdAt: Date.now(),
  })
  await client.saveWalletPrivateAddressScalar({
    owner: address,
    nonce,
    scalarHex,
    updatedAt: new Date().toISOString(),
  })
  await client.setWalletDefaultPrivateAddressNonce({ owner: address, nonce })

  const lookup = await client.checkRegistrationStatus({
    address,
    walletPublicKey: address,
  })

  if (lookup.status === 'registered') {
    if (
      lookup.privateAddressStpl1 &&
      lookup.privateAddressStpl1 !== privateAddress
    ) {
      throw new Error(
        'Derived private address does not match the on-chain registry record.',
      )
    }
    await client.saveRegistryLookup({
      ...lookup,
      privateAddressStpl1: privateAddress,
      status: 'registered',
    })
    return { privateAddress, registered: true, txHash: undefined }
  }

  const registration = await client.registerPrivateAddress({
    owner: address,
    walletPublicKey: address,
    privateAddressStpl1: privateAddress,
  })
  if (registration.txHash) {
    await client.waitForTransactionConfirmation({
      txHash: registration.txHash,
    })
  }
  await client.saveRegistryLookup({
    owner: address,
    status: 'registered',
    privateAddressStpl1: privateAddress,
    cachedAt: new Date().toISOString(),
  })

  return { privateAddress, registered: true, txHash: registration.txHash }
}
