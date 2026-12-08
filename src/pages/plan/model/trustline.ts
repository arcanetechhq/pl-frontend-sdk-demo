import { Buffer } from "buffer";
import { rpc, scValToNative, StrKey } from "@stellar/stellar-sdk";
import { useEffect, useState } from "react";
import { env, standConfig } from "@shared/config";

export interface PayoutAsset {
  readonly assetId: string;
  readonly issuer: string;
}

let loadedAsset: Promise<PayoutAsset | undefined> | undefined;

export function usePayoutTrustlines(accounts: readonly string[]): {
  readonly pending: boolean;
  readonly error: string;
  readonly missing: ReadonlyMap<string, PayoutAsset>;
} {
  const key = accounts.join("\n");
  const [checkedKey, setCheckedKey] = useState("");
  const [error, setError] = useState("");
  const [missing, setMissing] = useState<ReadonlyMap<string, PayoutAsset>>(
    new Map(),
  );

  useEffect(() => {
    if (key.length === 0) {
      return;
    }
    let stale = false;
    void missingTrustlines(key.split("\n"))
      .then((next) => {
        if (stale) {
          return;
        }
        setMissing(next);
        setError("");
        setCheckedKey(key);
      })
      .catch((caught: unknown) => {
        if (stale) {
          return;
        }
        setMissing(new Map());
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not check trustlines",
        );
        setCheckedKey(key);
      });
    return () => {
      stale = true;
    };
  }, [key]);

  return {
    pending: key.length > 0 && checkedKey !== key,
    error,
    missing,
  };
}

async function missingTrustlines(
  accounts: readonly string[],
): Promise<Map<string, PayoutAsset>> {
  const asset = await loadPayoutAsset();
  const missing = new Map<string, PayoutAsset>();
  if (asset === undefined) {
    return missing;
  }
  await Promise.all(
    accounts.map(async (account) => {
      if (!(await hasTrustline(account, asset))) {
        missing.set(account, asset);
      }
    }),
  );
  return missing;
}

function loadPayoutAsset(): Promise<PayoutAsset | undefined> {
  loadedAsset ??= readPayoutAsset().catch((error: unknown) => {
    loadedAsset = undefined;
    throw error;
  });
  return loadedAsset;
}

async function readPayoutAsset(): Promise<PayoutAsset | undefined> {
  const server = new rpc.Server(env.rpcUrl, {
    allowHttp: env.rpcUrl.startsWith("http:"),
  });
  const instance = await server.getContractInstance(standConfig.assetContract);
  return assetFromInstance(instance);
}

function assetFromInstance(
  instance: Awaited<ReturnType<rpc.Server["getContractInstance"]>>,
): PayoutAsset | undefined {
  for (const entry of instance.storage() ?? []) {
    const key = scValToNative(entry.key()) as unknown;
    if (!Array.isArray(key) || key[0] !== "AssetInfo") {
      continue;
    }
    return payoutAsset(scValToNative(entry.val()));
  }
  throw new Error("Pool asset is missing");
}

function payoutAsset(value: unknown): PayoutAsset | undefined {
  if (!Array.isArray(value) || typeof value[0] !== "string") {
    throw new Error("Pool asset is missing");
  }
  if (value[0] === "Native") {
    return undefined;
  }
  if (typeof value[1] !== "object" || value[1] === null) {
    throw new Error("Pool asset is missing");
  }
  const body = value[1] as { asset_code?: unknown; issuer?: unknown };
  return {
    assetId: assetCode(body.asset_code),
    issuer: issuerAddress(body.issuer),
  };
}

function assetCode(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("Asset id is missing");
  }
  const code = value.replaceAll("\0", "").trim();
  if (code.length === 0) {
    throw new Error("Asset id is missing");
  }
  return code;
}

function issuerAddress(value: unknown): string {
  if (typeof value === "string" && value.startsWith("G")) {
    return value;
  }
  return StrKey.encodeEd25519PublicKey(Buffer.from(byteList(value)));
}

function byteList(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) {
    return value;
  }
  if (typeof value === "object" && value !== null && "data" in value) {
    const data = value.data;
    if (data instanceof Uint8Array) {
      return data;
    }
    if (Array.isArray(data) && data.every((item) => typeof item === "number")) {
      return Uint8Array.from(data);
    }
  }
  throw new Error("Asset issuer is missing");
}

async function hasTrustline(
  account: string,
  asset: PayoutAsset,
): Promise<boolean> {
  const response = await fetch(`${env.horizonUrl}/accounts/${account}`);
  if (response.status === 404) {
    return false;
  }
  if (!response.ok) {
    throw new Error("Could not check the recipient trustline");
  }
  const body = (await response.json()) as { balances?: unknown };
  return (
    Array.isArray(body.balances) &&
    body.balances.some((balance) => holdsAsset(balance, asset))
  );
}

function holdsAsset(balance: unknown, asset: PayoutAsset): boolean {
  if (typeof balance !== "object" || balance === null) {
    return false;
  }
  const row = balance as { asset_code?: unknown; asset_issuer?: unknown };
  return row.asset_code === asset.assetId && row.asset_issuer === asset.issuer;
}
