import type { StellarPrivateRecord } from "@arcanetech/privacy-sdk-stellar";
import { decryptOutputNoteEvent } from "@arcanetech/stellar-privacy-pool-zk-sdk";
import { rpc, xdr } from "@stellar/stellar-sdk";
import { env } from "@shared/config";
import { getPrivacyClient } from "./bootstrap";

const LIMB_HEX_LENGTH = 64;
const TAG_HEX_LENGTH = 64;
const EVENT_LOOKBACK_LEDGERS = 50_000;

type OutputNoteRecord = {
  encryptedData: string;
  ephemeralX: string;
  ephemeralY: string;
  commitment: string;
};

type OpenedNote = {
  value: string;
  nullifier: string;
  secret: string;
  assetHi: string;
  assetLo: string;
  applicationId: string;
};

function isOutputNoteRecord(value: unknown): value is OutputNoteRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.encryptedData === "string" &&
    typeof record.ephemeralX === "string" &&
    typeof record.ephemeralY === "string" &&
    typeof record.commitment === "string"
  );
}

function ciphertextLimbs(encryptedData: string): string[] {
  const hex = encryptedData.trim().toLowerCase().replace(/^0x/u, "");
  if (hex.length === 0 || hex.length % LIMB_HEX_LENGTH !== 0) {
    throw new Error("Output note ciphertext is not limb-aligned.");
  }
  const limbs: string[] = [];
  for (let offset = 0; offset < hex.length; offset += LIMB_HEX_LENGTH) {
    limbs.push(hex.slice(offset, offset + LIMB_HEX_LENGTH));
  }
  return limbs;
}

function commitmentDecimal(commitmentHex: string): string {
  return BigInt(`0x${commitmentHex}`).toString();
}

function bytesOf(value: xdr.ScVal | undefined): Uint8Array | undefined {
  if (value && value.switch().name === "scvBytes") {
    return value.bytes();
  }
  return undefined;
}

function hexOf(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function bytesFromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function tagFromEvent(value: xdr.ScVal): string | undefined {
  if (value.switch().name !== "scvMap") {
    return undefined;
  }
  for (const entry of value.map() ?? []) {
    const key = entry.key();
    if (key.switch().name !== "scvSymbol" || key.sym().toString() !== "tag") {
      continue;
    }
    const bytes = bytesOf(entry.val());
    return bytes ? hexOf(bytes).padStart(TAG_HEX_LENGTH, "0") : undefined;
  }
  return undefined;
}

async function outputNoteTag(
  commitmentHex: string,
): Promise<string | undefined> {
  const server = new rpc.Server(env.rpcUrl, { allowHttp: true });
  const latest = await server.getLatestLedger();
  const found = await server.getEvents({
    startLedger: Math.max(1, latest.sequence - EVENT_LOOKBACK_LEDGERS),
    filters: [
      {
        type: "contract",
        contractIds: [env.poolContract],
        topics: [
          [
            xdr.ScVal.scvSymbol("audit").toXDR("base64"),
            xdr.ScVal.scvSymbol("output_note").toXDR("base64"),
            xdr.ScVal.scvBytes(bytesFromHex(commitmentHex)).toXDR("base64"),
          ],
        ],
      },
    ],
  });
  const event = found.events[0];
  return event ? tagFromEvent(event.value) : undefined;
}

async function listOutputNotes(
  privateAddress: string,
): Promise<OutputNoteRecord[]> {
  const response = await fetch(`${env.privateDataOrigin}/records`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      dataType: "stellar.output-note",
      attributes: {
        privateAddress,
        asset: env.tokenContract,
      },
    }),
  });
  if (!response.ok) {
    throw new Error("Could not load private notes.");
  }
  const body = (await response.json()) as unknown;
  return Array.isArray(body) ? body.filter(isOutputNoteRecord) : [];
}

async function openOutputNote(
  record: OutputNoteRecord,
  scalarHex: string,
): Promise<OpenedNote | undefined> {
  try {
    let tag: string | undefined;
    try {
      tag = await outputNoteTag(record.commitment);
    } catch {
      tag = undefined;
    }
    const opened = await decryptOutputNoteEvent({
      recipientScalarHex: scalarHex,
      createdEphemeralKey: [record.ephemeralX, record.ephemeralY],
      ciphertext: ciphertextLimbs(record.encryptedData),
      ...(tag === undefined ? {} : { tag }),
    });
    if (opened.value === "0") {
      return undefined;
    }
    return opened;
  } catch {
    return undefined;
  }
}

function commitmentKey(record: StellarPrivateRecord): string {
  return (record.commitmentHex ?? record.id).toLowerCase();
}

async function retireSpentNotes(
  owner: string,
  privateAddress: string,
  scalarHex: string,
): Promise<void> {
  const client = getPrivacyClient();
  const available = await client.getAvailablePrivateRecords({
    owner,
    privateAddress,
    asset: env.assetId,
  });
  const spent = [];
  for (const record of available) {
    const nullifier = record.coinNote?.nullifier;
    if (!nullifier) {
      continue;
    }
    const status = await client.checkPrivateRecordSpendStatus({
      poolContractId: record.poolContract ?? env.poolContract,
      nullifier,
      walletPublicKey: owner,
      privKeyScalarHex: scalarHex,
    });
    if (status.spent) {
      spent.push(record);
    }
  }
  if (spent.length > 0) {
    await client.state.markPrivateRecordsUsed(spent);
  }
}

export async function syncOwnedOutputNotes(owner: string) {
  const client = getPrivacyClient();
  const nonce = await client.getWalletDefaultPrivateAddressNonce(owner);
  if (!nonce) {
    return;
  }
  const [wallet, scalar] = await Promise.all([
    client.getWalletPrivateAddressRecord({ owner, nonce }),
    client.getWalletPrivateAddressScalar({ owner, nonce }),
  ]);
  const privateAddress = wallet?.privateAddress;
  const scalarHex = scalar?.scalarHex;
  if (!privateAddress || !scalarHex) {
    return;
  }
  const notes = await listOutputNotes(privateAddress);
  if (notes.length === 0) {
    return;
  }
  const known = await client.getPrivateRecords();
  const seen = new Set(
    known
      .filter((record) => record.privateAddress === privateAddress)
      .map((record) => commitmentKey(record)),
  );
  const imported = [];
  for (const note of notes) {
    const commitmentHex = note.commitment.toLowerCase();
    if (seen.has(commitmentHex)) {
      continue;
    }
    const opened = await openOutputNote(note, scalarHex);
    if (!opened) {
      continue;
    }
    imported.push({
      id: commitmentHex,
      owner,
      asset: env.assetId,
      amount: BigInt(opened.value),
      consumed: false,
      status: "finalized" as const,
      privateAddress,
      poolContract: env.poolContract,
      commitmentHex,
      coinNote: {
        value: opened.value,
        nullifier: opened.nullifier,
        secret: opened.secret,
        commitment: commitmentDecimal(commitmentHex),
        asset_hi: opened.assetHi,
        asset_lo: opened.assetLo,
        ...(opened.applicationId
          ? { application_id: opened.applicationId }
          : {}),
      },
    });
  }
  if (imported.length > 0) {
    await client.upsertPrivateRecords(imported);
  }
  await retireSpentNotes(owner, privateAddress, scalarHex);
}
