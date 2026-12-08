import { Buffer } from "buffer";
import { Client } from "../../../../node_modules/@arcanetech/privacy-sdk-stellar/generated/registry/dist/index.js";
import { decodeStealthAddress } from "@arcanetech/stellar-privacy-pool-zk-sdk";
import { env } from "@shared/config";

const owners = new Map<string, Promise<string | undefined>>();

export function ownerOfPrivateAddress(
  address: string,
  sourceAccount: string,
): Promise<string | undefined> {
  const key = address.trim();
  if (!key.startsWith("stpl1") || sourceAccount.trim().length === 0) {
    return Promise.resolve(undefined);
  }
  const cached = owners.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const pending = readOwner(key, sourceAccount.trim()).catch(() => {
    owners.delete(key);
    return undefined;
  });
  owners.set(key, pending);
  return pending;
}

async function readOwner(
  address: string,
  sourceAccount: string,
): Promise<string | undefined> {
  const decoded = decodeStealthAddress(address);
  const client = new Client({
    contractId: env.registryContract,
    networkPassphrase: env.networkPassphrase,
    rpcUrl: env.rpcUrl,
    publicKey: sourceAccount,
    allowHttp: true,
  });
  const read = await client.get_owner_by_public_key({
    public_key_x: Buffer.from(decoded.x, "hex"),
    public_key_y: Buffer.from(decoded.y, "hex"),
  });
  return ownerString(read.result);
}

function ownerString(result: unknown): string | undefined {
  if (typeof result === "string" && result.startsWith("G")) {
    return result;
  }
  if (result !== null && typeof result === "object" && "values" in result) {
    const values = result.values;
    const first = Array.isArray(values) ? values[0] : undefined;
    if (typeof first === "string" && first.startsWith("G")) {
      return first;
    }
  }
  return undefined;
}
