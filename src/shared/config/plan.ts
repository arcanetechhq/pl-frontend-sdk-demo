import { TESTNET_NATIVE_XLM_SAC } from "./env";

function planApiBase(): string {
  const configured = import.meta.env.VITE_PLAN_API_ORIGIN?.trim() ?? "";
  const origin = configured.length > 0 ? configured : "http://127.0.0.1:5196";
  return origin.replace(/\/$/, "");
}

export const standConfig = {
  apiBase: planApiBase(),
  standardInterval: import.meta.env.VITE_STANDARD_INTERVAL ?? "7",
  networkPassphrase: "Test SDF Network ; September 2015",
  poolRpcUrl: import.meta.env.VITE_POOL_RPC_URL ?? "",
  poolContractId: import.meta.env.VITE_POOL_CONTRACT ?? "",
  assetContract:
    import.meta.env.VITE_PLAN_ASSET_CONTRACT?.trim() || TESTNET_NATIVE_XLM_SAC,
};
