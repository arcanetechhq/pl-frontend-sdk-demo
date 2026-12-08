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

const PRESENCE_TTL_MS = 1000;
const presenceReports = new Map<
  string,
  { at: number; report: Promise<PresenceReport> }
>();

function loadPresence(planId: string): Promise<PresenceReport> {
  const current = presenceReports.get(planId);
  if (current !== undefined && Date.now() - current.at < PRESENCE_TTL_MS) {
    return current.report;
  }
  const report = fetch(
    `${standConfig.apiBase}/plans/${encodeURIComponent(planId)}/presence`,
  ).then(async (response) => {
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return response.json() as Promise<PresenceReport>;
  });
  presenceReports.set(planId, { at: Date.now(), report });
  void report.catch(() => {
    if (presenceReports.get(planId)?.report === report) {
      presenceReports.delete(planId);
    }
  });
  return report;
}

function standPoolView(planId: string): PoolView {
  const load = () => loadPresence(planId);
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
