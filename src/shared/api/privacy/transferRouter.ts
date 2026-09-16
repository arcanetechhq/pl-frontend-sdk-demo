import { decodePrivateAddress } from '@arcanetech/privacy-sdk-stellar'
import { StrKey } from '@stellar/stellar-sdk'
import { getPrivacyClient } from './bootstrap'

export type TransferMode = 'private' | 'public'

export async function resolveTransferDestination(owner: string, rawRecipient: string) {
  const recipient = rawRecipient.trim()
  if (!recipient) {
    throw new Error('Enter a recipient address.')
  }

  if (recipient.startsWith('stpl1')) {
    try {
      decodePrivateAddress(recipient)
    } catch {
      throw new Error('Invalid recipient address.')
    }
    return { to: recipient, mode: 'private' as TransferMode }
  }

  if (!StrKey.isValidEd25519PublicKey(recipient)) {
    throw new Error('Recipient must be a valid Stellar G-address.')
  }

  const client = getPrivacyClient()
  const lookup = await client.checkRegistrationStatus({
    address: recipient,
    walletPublicKey: owner,
  })

  if (lookup.status === 'registered' && lookup.privateAddressStpl1) {
    return {
      to: lookup.privateAddressStpl1,
      mode: 'private' as TransferMode,
    }
  }

  return { to: recipient, mode: 'public' as TransferMode }
}
