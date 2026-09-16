import type { StellarSubmissionPayload } from '@arcanetech/privacy-sdk-stellar'
import { env } from '@shared/config'
import { decodeWalletSignature, messageToString } from '@shared/lib'
import { StellarWalletsKit } from './kit'

type StellarWalletAdapter = {
  getAddress(): Promise<string>
  authorizeMessage(message: Uint8Array | string): Promise<Uint8Array>
  signTransactionPayload(
    payload: StellarSubmissionPayload,
  ): Promise<StellarSubmissionPayload>
}

export async function getConnectedAddress(): Promise<string> {
  const { address } = await StellarWalletsKit.getAddress()
  if (!address) {
    throw new Error('Freighter did not return an address.')
  }
  return address
}

export async function signXdr(input: {
  xdr: string
  networkPassphrase: string
  address: string
}): Promise<{ signedTxXdr: string }> {
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(input.xdr, {
    networkPassphrase: input.networkPassphrase,
    address: input.address,
  })
  return { signedTxXdr }
}

export const stellarWalletAdapter: StellarWalletAdapter = {
  getAddress: getConnectedAddress,
  authorizeMessage: async (message) => {
    const address = await getConnectedAddress()
    const { signedMessage } = await StellarWalletsKit.signMessage(
      messageToString(message),
      {
        networkPassphrase: env.networkPassphrase,
        address,
      },
    )
    if (!signedMessage) {
      throw new Error('Freighter did not return a message signature.')
    }
    return decodeWalletSignature(signedMessage)
  },
  signTransactionPayload: async (payload) => ({ ...payload, signed: true }),
}
