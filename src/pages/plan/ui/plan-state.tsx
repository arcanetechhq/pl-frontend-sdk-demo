import { KitEventType } from "@creit-tech/stellar-wallets-kit/types";
import { initWalletKit, StellarWalletsKit } from "@entities/wallet";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PlanStateContext, type PlanState } from "../model/use-plan-state";

const FUNDED_KEY = "plan-funded-accounts";

export function PlanStateProvider(props: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState("");
  const [funded, setFunded] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    initWalletKit();
    let alive = true;
    const apply = (next: string) => {
      if (!alive) {
        return;
      }
      setAccount(next);
      setFunded(next.length > 0 && readFunded().includes(next));
    };
    const offState = StellarWalletsKit.on(
      KitEventType.STATE_UPDATED,
      (event) => {
        apply(event.payload.address ?? "");
      },
    );
    const offDisconnect = StellarWalletsKit.on(KitEventType.DISCONNECT, () => {
      apply("");
    });
    void StellarWalletsKit.getAddress()
      .then(({ address }) => {
        if (address) {
          apply(address);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) {
          setReady(true);
        }
      });
    return () => {
      alive = false;
      offState();
      offDisconnect();
    };
  }, []);

  const value = useMemo<PlanState>(
    () => ({
      ready,
      account,
      funded,
      error,
      markFunded() {
        rememberFunded(account);
        setFunded(true);
      },
      setError,
    }),
    [ready, account, funded, error],
  );

  return (
    <PlanStateContext.Provider value={value}>
      {props.children}
    </PlanStateContext.Provider>
  );
}

function readFunded(): string[] {
  const raw = localStorage.getItem(FUNDED_KEY);
  if (raw === null) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function rememberFunded(account: string): void {
  const funded = readFunded();
  if (account.length === 0 || funded.includes(account)) {
    return;
  }
  localStorage.setItem(FUNDED_KEY, JSON.stringify([...funded, account]));
}
