const DEMO_AUDIT_PUBLIC_KEY_HEX =
  "042fc449e2dd0c5349d06092adc126e213858984584e429842d87bcc705837c76529b060ee13f1da3bde25e0e11c23a145656ede61710ed78593d69b8bdbc1a581";

/** Testnet native XLM Stellar Asset Contract (SEP-41). */
export const TESTNET_NATIVE_XLM_SAC =
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

function read(name: keyof ImportMetaEnv, fallback: string): string {
  const value = import.meta.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

const PAY_STAND_API = "https://arcane-pay.testnet.arcane.finance/api";

function sameOriginPayApi(url: string): string {
  if (
    import.meta.env.DEV &&
    url.startsWith("https://arcane-pay.testnet.arcane.finance")
  ) {
    return "/arcane-pay";
  }
  return url;
}

export const env = {
  rpcUrl: read("VITE_RPC_URL", "https://soroban-testnet.stellar.org"),
  networkPassphrase: read(
    "VITE_NETWORK_PASSPHRASE",
    "Test SDF Network ; September 2015",
  ),
  horizonUrl: read("VITE_HORIZON_URL", "https://horizon-testnet.stellar.org"),
  poolContract: read(
    "VITE_POOL_CONTRACT",
    "CA5VMH2O7ZVBNBMAMRO3INM5NSTRQYLJEKOC352OKGFNBU45Y3O7CNQ4",
  ),
  registryContract: read(
    "VITE_REGISTRY_CONTRACT",
    "CCYTAXXIHB2PY2AY423LIE3YOGY5BJSDP2EGWF6SXV3KF52R4VJ5X7AV",
  ),
  applicationId: read("VITE_APPLICATION_ID", "3722412212248783"),
  zkConfigNonce: BigInt(read("VITE_ZK_CONFIG_NONCE", "7")),
  kytApiBaseUrl: sameOriginPayApi(read("VITE_KYT_API_BASE_URL", PAY_STAND_API)),
  kytRegistryContract: read(
    "VITE_KYT_REGISTRY_CONTRACT",
    "CCZSPXBKKQWYADKCULGLEXJGP7QFKFIULOPVDB7WFOQ76ESBON7LVVDU",
  ),
  auditPublicKeyHex: read(
    "VITE_AUDIT_PUBLIC_KEY_HEX",
    DEMO_AUDIT_PUBLIC_KEY_HEX,
  ),
  usingDemoAuditKey: !read("VITE_AUDIT_PUBLIC_KEY_HEX", ""),
  relayOrigin: sameOriginPayApi(read("VITE_RELAY_ORIGIN", "")),
  privateDataOrigin: read(
    "VITE_PRIVATE_DATA_ORIGIN",
    "https://audit-api.testnet.arcane.finance/api/private-data",
  ).replace(/\/$/, ""),
  xlmUsdPrice: Number(read("VITE_PRICE_XLM", "0.15")),
  tokenContract: TESTNET_NATIVE_XLM_SAC,
  assetId: "xlm",
  assetName: "XLM",
  assetDecimals: 7,
  networkId: "stellar-testnet",
};

export const PRIVATE_ADDRESS_NONCE = "main address";
