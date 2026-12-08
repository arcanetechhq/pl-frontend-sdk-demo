/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RPC_URL?: string;
  readonly VITE_NETWORK_PASSPHRASE?: string;
  readonly VITE_HORIZON_URL?: string;
  readonly VITE_POOL_CONTRACT?: string;
  readonly VITE_REGISTRY_CONTRACT?: string;
  readonly VITE_APPLICATION_ID?: string;
  readonly VITE_KYT_API_BASE_URL?: string;
  readonly VITE_KYT_REGISTRY_CONTRACT?: string;
  readonly VITE_AUDIT_PUBLIC_KEY_HEX?: string;
  readonly VITE_RELAY_ORIGIN?: string;
  readonly VITE_PRIVATE_DATA_ORIGIN?: string;
  readonly VITE_ZK_CONFIG_NONCE?: string;
  readonly VITE_PRICE_XLM?: string;
  readonly VITE_STANDARD_INTERVAL?: string;
  readonly VITE_PLAN_API_ORIGIN?: string;
  readonly VITE_POOL_RPC_URL?: string;
  readonly VITE_PLAN_ASSET_CONTRACT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
