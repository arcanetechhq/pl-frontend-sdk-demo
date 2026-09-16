import { env } from '@shared/config'
import { parseHorizonXlm } from '@shared/lib'
import { getPrivacyClient } from './bootstrap'
import {
  clearIncomingPrivateNotes,
  loadIncomingPrivateNotes,
} from './incomingNotes'

type HorizonBalance = {
  asset_type: string
  asset_code?: string
  balance: string
}

type HorizonAccount = {
  balances: HorizonBalance[]
}

export type XlmBalance = {
  amount: bigint
}

export async function fetchPublicXlmBalance(address: string): Promise<XlmBalance> {
  const response = await fetch(`${env.horizonUrl}/accounts/${address}`)
  if (response.status === 404) {
    return { amount: 0n }
  }
  if (!response.ok) {
    throw new Error('Could not load the public wallet balance from Horizon.')
  }
  const body = (await response.json()) as HorizonAccount
  const native = body.balances.find((item) => item.asset_type === 'native')
  return { amount: parseHorizonXlm(native?.balance ?? '0') }
}

async function readOwnerPrivateAddress(owner: string): Promise<string | undefined> {
  const client = getPrivacyClient()
  const nonce = await client.getWalletDefaultPrivateAddressNonce(owner)
  if (!nonce) {
    return undefined
  }
  const record = await client.getWalletPrivateAddressRecord({ owner, nonce })
  return record?.privateAddress
}

export async function syncIncomingPrivateNotes(owner: string) {
  const privateAddress = await readOwnerPrivateAddress(owner)
  if (!privateAddress) {
    return
  }
  const notes = loadIncomingPrivateNotes(privateAddress)
  if (notes.length === 0) {
    return
  }
  const client = getPrivacyClient()
  await client.upsertPrivateRecords(
    notes.map((note) => ({
      id: note.id,
      owner,
      asset: note.asset,
      amount: BigInt(note.amount),
      consumed: false,
      status: 'finalized' as const,
      privateAddress: note.privateAddress,
      ...(note.poolContract ? { poolContract: note.poolContract } : {}),
      ...(note.commitmentHex ? { commitmentHex: note.commitmentHex } : {}),
      ...(note.nullifierHex ? { nullifierHex: note.nullifierHex } : {}),
      ...(note.txHash ? { txHash: note.txHash } : {}),
      ...(note.depositScalarHex ? { depositScalarHex: note.depositScalarHex } : {}),
      ...(note.precommitementHex ? { precommitementHex: note.precommitementHex } : {}),
      ...(note.coinNote ? { coinNote: note.coinNote } : {}),
    })),
  )
  clearIncomingPrivateNotes(privateAddress)
}

export async function fetchPrivateBalance(owner: string): Promise<XlmBalance> {
  const client = getPrivacyClient()
  const privateAddress = await readOwnerPrivateAddress(owner)
  if (!privateAddress) {
    return { amount: 0n }
  }
  const records = await client.getAvailablePrivateRecords({
    owner,
    privateAddress,
    asset: env.assetId,
  })
  const amount = records.reduce((total, record) => total + record.amount, 0n)
  return { amount }
}
