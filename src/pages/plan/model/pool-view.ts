import {
  createSorobanPoolView,
  type PoolView,
} from "@arcanetech/privacy-sdk-automatization-client";
import { standConfig } from "@shared/config";

export function poolViewFor(planId: string): PoolView {
  if (standConfig.poolRpcUrl.length > 0) {
    return createSorobanPoolView({
      rpcUrl: standConfig.poolRpcUrl,
      contractId: standConfig.poolContractId,
    });
  }
  return standPoolView(planId);
}

const presenceRequests = new Map<string, Promise<PresenceReport>>();

function standPoolView(planId: string): PoolView {
  const load = () => {
    const current = presenceRequests.get(planId);
    if (current !== undefined) {
      return current;
    }
    const request = fetch(
      `${standConfig.apiBase}/plans/${encodeURIComponent(planId)}/presence`,
    ).then((response) => response.json() as Promise<PresenceReport>);
    presenceRequests.set(planId, request);
    void request.finally(() => {
      if (presenceRequests.get(planId) === request) {
        presenceRequests.delete(planId);
      }
    });
    return request;
  };
  return {
    async merkleRoot() {
      return "";
    },
    async isNullifierConsumed(nullifierHash) {
      return (await load()).consumedNullifierHashes.includes(nullifierHash);
    },
    async commitmentsInTree() {
      return (await load()).outputCommitmentsInPoolTree;
    },
  };
}

interface PresenceReport {
  consumedNullifierHashes: string[];
  outputCommitmentsInPoolTree: string[];
}
