import { Buffer } from 'buffer'

export function decodeWalletSignature(signedMessage: string): Uint8Array {
  const trimmed = signedMessage.trim()
  const hex = trimmed.startsWith('0x') ? trimmed.slice(2) : trimmed
  if (/^[0-9a-fA-F]+$/.test(hex) && hex.length === 128) {
    return Uint8Array.from(Buffer.from(hex, 'hex'))
  }
  return Uint8Array.from(Buffer.from(trimmed, 'base64'))
}

export function signatureToSdkString(signedMessage: string): string {
  return signedMessage.trim()
}

export function messageToString(message: Uint8Array | string): string {
  if (typeof message === 'string') {
    return message
  }
  return new TextDecoder().decode(message)
}
