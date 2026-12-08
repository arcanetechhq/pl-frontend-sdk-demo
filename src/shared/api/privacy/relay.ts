import type { ExecuteOptions } from "@arcanetech/privacy-sdk-core";
import {
  createRelayApi,
  resolveRelayOrigin,
  serializeRelayPackage,
  submitAndAwaitPrivateOperation,
  throwIfRelayUnsuccessful,
  type DeliveryOutboxEntry,
  type NewPrivateOperation,
  type PendingPrivateOperation,
  type ProtocolRelayPorts,
} from "@arcanetech/privacy-sdk-relay";
import {
  finalizeSpendOperationAtExecute,
  getPrivacyPoolService,
  prepareRelayTransactPackageFromPrepared,
  requiredSubmissionMethod,
  type StellarPreparedOperation,
  type StellarPrivacyClient,
  type StellarPrivateRecord,
} from "@arcanetech/privacy-sdk-stellar";
import { env } from "@shared/config";
import { errorMessage } from "@shared/lib";
import { ensurePrivateRecordsArray } from "./store";
import { getPrivacyClient, getTransactEnvironment } from "./bootstrap";
import {
  saveIncomingPrivateNote,
  type IncomingPrivateNote,
} from "./incomingNotes";
import {
  readEscrowSendHint,
  saveIncomingEscrowTransfer,
  savePendingEscrowTransfer,
} from "./pendingEscrow";

const relayStore = new Map<string, PendingPrivateOperation>();

function storeKey(walletPublicKey: string, operationId: string) {
  return `${walletPublicKey}:${operationId}`;
}

function toDelivery(
  record: StellarPreparedOperation["outputRecords"][number],
): DeliveryOutboxEntry {
  return {
    recipientPrivateAddress: record.privateAddress ?? "",
    commitmentHex: record.commitmentHex ?? record.id,
    coinNote: (record.coinNote ?? {}) as Record<string, string>,
    depositScalarHex: record.depositScalarHex ?? "",
    precommitementHex: record.precommitementHex,
    assetId: record.asset,
    amountDisplay: record.amountDisplay ?? Number(record.amount),
  };
}

function createRelayPorts(
  client: StellarPrivacyClient,
  context: {
    prepared: StellarPreparedOperation;
    senderPrivateAddress: string;
    walletPublicKey: string;
    counterparty: string;
    amount: bigint;
  },
): ProtocolRelayPorts {
  const origin = resolveRelayOrigin(env.relayOrigin);
  return {
    store: {
      save: async (operation) => {
        relayStore.set(
          storeKey(operation.walletPublicKey, operation.id),
          operation,
        );
      },
      list: async (walletPublicKey) =>
        [...relayStore.values()].filter(
          (operation) => operation.walletPublicKey === walletPublicKey,
        ),
      read: async ({ walletPublicKey, operationId }) =>
        relayStore.get(storeKey(walletPublicKey, operationId)),
    },
    submitDirect: async () => {
      throw new Error(
        "This private operation must go through Protocol Relay and cannot be submitted from the wallet.",
      );
    },
    finalizeLocalState: async ({ txId }) => {
      await commitPreparedRecords({
        prepared: context.prepared,
        senderPrivateAddress: context.senderPrivateAddress,
        walletPublicKey: context.walletPublicKey,
        counterparty: context.counterparty,
        amount: context.amount,
        receipt: { operationId: txId, confirmed: true },
      });
    },
    drainDeliveries: async ({ txId }) => {
      await drainOwnDeliveries({
        prepared: context.prepared,
        senderPrivateAddress: context.senderPrivateAddress,
        txId,
      });
    },
    persistUserTransaction: ({ txId }) => {
      void client.setTransactionStatus({
        txHash: txId,
        status: "success",
        createdAt: new Date().toISOString(),
      });
    },
    ...(origin
      ? { relayConfig: { origin }, relayApi: createRelayApi({ origin }) }
      : {}),
  };
}

function storageCommitReceipt(error: unknown):
  | {
      operationId?: string;
      confirmed?: boolean;
    }
  | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const value = error as {
    stage?: string;
    details?: { receipt?: { operationId?: string; confirmed?: boolean } };
  };
  if (value.stage !== "storageCommit") {
    return undefined;
  }
  return value.details?.receipt ?? {};
}

function withReceiptFields(
  record: StellarPrivateRecord,
  receipt?: { operationId?: string; confirmed?: boolean },
): StellarPrivateRecord {
  const nextStatus = receipt?.confirmed ? "finalized" : record.status;
  return {
    ...record,
    ...(receipt?.operationId ? { txHash: receipt.operationId } : {}),
    ...(nextStatus === undefined ? {} : { status: nextStatus }),
  };
}

function isSenderOwnedRecord(
  record: { privateAddress?: string },
  senderPrivateAddress: string,
) {
  return record.privateAddress === senderPrivateAddress;
}

function toIncomingPrivateNote(
  record: StellarPrivateRecord,
  txHash?: string,
): IncomingPrivateNote | undefined {
  if (!record.privateAddress) {
    return undefined;
  }
  const coin = record.coinNote;
  const coinNote =
    coin &&
    typeof coin.value === "string" &&
    typeof coin.nullifier === "string" &&
    typeof coin.secret === "string" &&
    typeof coin.commitment === "string" &&
    typeof coin.asset_hi === "string" &&
    typeof coin.asset_lo === "string"
      ? {
          value: coin.value,
          nullifier: coin.nullifier,
          secret: coin.secret,
          commitment: coin.commitment,
          asset_hi: coin.asset_hi,
          asset_lo: coin.asset_lo,
          ...(coin.application_id
            ? { application_id: coin.application_id }
            : {}),
        }
      : undefined;
  return {
    id: record.id,
    asset: record.asset,
    amount: record.amount.toString(),
    privateAddress: record.privateAddress,
    ...(record.poolContract ? { poolContract: record.poolContract } : {}),
    ...(record.commitmentHex ? { commitmentHex: record.commitmentHex } : {}),
    ...(record.nullifierHex ? { nullifierHex: record.nullifierHex } : {}),
    ...(txHash || record.txHash ? { txHash: txHash || record.txHash } : {}),
    ...(record.depositScalarHex
      ? { depositScalarHex: record.depositScalarHex }
      : {}),
    ...(record.precommitementHex
      ? { precommitementHex: record.precommitementHex }
      : {}),
    ...(coinNote ? { coinNote } : {}),
  };
}

function mailboxRecipientOutputs(
  prepared: StellarPreparedOperation,
  senderPrivateAddress: string,
  txHash?: string,
) {
  if (prepared.transactArtifacts?.escrowSend) {
    return;
  }
  for (const record of prepared.outputRecords) {
    if (isSenderOwnedRecord(record, senderPrivateAddress)) {
      continue;
    }
    const note = toIncomingPrivateNote(record, txHash);
    if (note) {
      saveIncomingPrivateNote(note);
    }
  }
}

async function commitPreparedRecords(input: {
  prepared: StellarPreparedOperation;
  senderPrivateAddress: string;
  walletPublicKey: string;
  counterparty: string;
  amount: bigint;
  receipt?: { operationId?: string; confirmed?: boolean };
}) {
  ensurePrivateRecordsArray();
  const client = getPrivacyClient();
  const escrowSend = Boolean(input.prepared.transactArtifacts?.escrowSend);
  const ownOutputs = input.prepared.outputRecords.filter((record) =>
    isSenderOwnedRecord(record, input.senderPrivateAddress),
  );
  if (ownOutputs.length > 0) {
    await client.state.savePrivateRecords(
      ownOutputs.map((record) => withReceiptFields(record, input.receipt)),
    );
  }
  if (input.prepared.consumedRecords.length > 0) {
    await client.state.markPrivateRecordsUsed(input.prepared.consumedRecords);
  }
  mailboxRecipientOutputs(
    input.prepared,
    input.senderPrivateAddress,
    input.receipt?.operationId,
  );
  if (escrowSend) {
    const txHash =
      input.receipt?.operationId ||
      input.prepared.submissionPayload.operationId ||
      crypto.randomUUID();
    const hint = readEscrowSendHint(input.counterparty);
    savePendingEscrowTransfer(input.walletPublicKey, {
      id: txHash,
      ...(input.receipt?.operationId
        ? { txHash: input.receipt.operationId }
        : {}),
      recipient: input.counterparty,
      amount: input.amount.toString(),
      createdAt: new Date().toISOString(),
      status: "waiting_for_recipient",
    });
    if (hint && input.receipt?.operationId) {
      saveIncomingEscrowTransfer(input.counterparty, {
        id: txHash,
        txHash: input.receipt.operationId,
        sender: input.walletPublicKey,
        amount: input.amount.toString(),
        nonceDecimal: hint.nonceDecimal,
        createdAt: new Date().toISOString(),
        status: "waiting_to_accept",
      });
    }
  }
}

async function drainOwnDeliveries(input: {
  prepared: StellarPreparedOperation;
  senderPrivateAddress: string;
  txId: string;
}) {
  mailboxRecipientOutputs(
    input.prepared,
    input.senderPrivateAddress,
    input.txId,
  );
  const ownOutputs = input.prepared.outputRecords.filter((record) =>
    isSenderOwnedRecord(record, input.senderPrivateAddress),
  );
  if (ownOutputs.length === 0) {
    return;
  }
  const client = getPrivacyClient();
  await client.upsertPrivateRecords(
    ownOutputs.map((record) =>
      withReceiptFields(record, { operationId: input.txId, confirmed: true }),
    ),
  );
}

async function finalizePreparedOperation(
  prepared: StellarPreparedOperation,
  onEvent?: (message: string) => void,
): Promise<StellarPreparedOperation> {
  if (prepared.transactArtifacts?.proofHex) {
    return prepared;
  }
  onEvent?.("Generating zero-knowledge proof…");
  const finalized = await finalizeSpendOperationAtExecute(
    prepared,
    getTransactEnvironment(),
    getPrivacyPoolService(),
  );
  prepared.transactArtifacts = finalized.transactArtifacts;
  prepared.outputRecords = finalized.outputRecords;
  prepared.consumedRecords = finalized.consumedRecords;
  return prepared;
}

export async function submitPreparedOperation(input: {
  prepared: StellarPreparedOperation;
  kind: "deposit" | "transfer" | "withdraw";
  walletPublicKey: string;
  counterparty: string;
  senderPrivateAddress: string;
  amount: bigint;
  execute: (options?: ExecuteOptions) => Promise<unknown>;
  onEvent?: (message: string) => void;
}) {
  ensurePrivateRecordsArray();
  const prepared = await finalizePreparedOperation(
    input.prepared,
    input.onEvent,
  );
  const method = requiredSubmissionMethod(prepared, env.zkConfigNonce);
  if (method === "direct") {
    input.onEvent?.("Submitting with the connected wallet…");
    try {
      await input.execute({
        onEvent: (event) => {
          if (event.status === "begin") {
            input.onEvent?.(`${event.stage} started`);
          }
          if (event.status === "error") {
            input.onEvent?.(
              errorMessage(
                event.error ?? event.message ?? `${event.stage} failed`,
              ),
            );
          }
        },
      });
    } catch (error) {
      const receipt = storageCommitReceipt(error);
      if (!receipt) {
        throw error;
      }
      input.onEvent?.("Saving private notes…");
      await commitPreparedRecords({
        prepared,
        senderPrivateAddress: input.senderPrivateAddress,
        walletPublicKey: input.walletPublicKey,
        counterparty: input.counterparty,
        amount: input.amount,
        receipt,
      });
    }
    return;
  }

  if (!resolveRelayOrigin(env.relayOrigin)) {
    throw new Error(
      "This transfer needs Protocol Relay (private sender or unregistered recipient). Set VITE_RELAY_ORIGIN.",
    );
  }

  const client = getPrivacyClient();
  const relayPrepared = prepareRelayTransactPackageFromPrepared({
    prepared,
    poolSelector: env.poolContract,
    zkConfigNonce: env.zkConfigNonce,
  });
  const relayPackage = serializeRelayPackage(relayPrepared);
  const operation: NewPrivateOperation = {
    id: prepared.submissionPayload.operationId || crypto.randomUUID(),
    walletPublicKey: input.walletPublicKey,
    submissionPath: "relay",
    display: {
      kind: input.kind,
      assetId: env.assetId,
      amountDisplay: Number(input.amount) / 10 ** env.assetDecimals,
      counterparty: input.counterparty,
      senderPrivateAddress: input.senderPrivateAddress,
    },
    snapshot: {
      consumedRecordIds: prepared.consumedRecords.map((record) => record.id),
      outputRecords: prepared.outputRecords.map(toDelivery),
    },
    deliveryOutbox: prepared.outputRecords.map(toDelivery),
    relayPackage,
    escrowSend: Boolean(prepared.transactArtifacts?.escrowSend),
  };

  input.onEvent?.("Submitting through Protocol Relay…");
  const result = await submitAndAwaitPrivateOperation({
    ports: createRelayPorts(client, {
      prepared,
      senderPrivateAddress: input.senderPrivateAddress,
      walletPublicKey: input.walletPublicKey,
      counterparty: input.counterparty,
      amount: input.amount,
    }),
    operation,
  });
  throwIfRelayUnsuccessful(result);
}
