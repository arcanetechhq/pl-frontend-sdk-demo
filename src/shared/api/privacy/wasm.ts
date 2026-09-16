const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d] as const

export async function loadPrivacySdkWasm(): Promise<{ sdkWasm: ArrayBuffer }> {
  const response = await fetch('/client_sdk_wasm_bg.wasm')
  if (!response.ok) {
    throw new Error(`Privacy SDK WASM request failed (${response.status}).`)
  }

  const sdkWasm = await response.arrayBuffer()
  const header = new Uint8Array(sdkWasm, 0, 4)
  const isWasm = WASM_MAGIC.every((byte, index) => header[index] === byte)
  if (!isWasm) {
    throw new Error(
      'Privacy SDK WASM failed to load: the server returned a web page instead of the module.',
    )
  }

  return { sdkWasm }
}
