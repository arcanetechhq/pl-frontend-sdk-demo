import { KitEventType } from "@creit-tech/stellar-wallets-kit/types";
import { initWalletKit, StellarWalletsKit } from "@entities/wallet";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchPublicXlmBalance } from "@shared/api/privacy";
import { PlanStateContext, type PlanState } from "../model/use-plan-state";

const FUNDED_KEY = "plan-funded-accounts";

export function PlanStateProvider(props: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState("");
  const [funded, setFunded] = useState(false);
  const [checkingBalance, setCheckingBalance] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    initWalletKit();
    let alive = true;
    let request = 0;
    const apply = (next: string) => {
      if (!alive) {
        return;
      }
      const ticket = ++request;
      setAccount(next);
      if (next.length === 0) {
        setFunded(false);
        setCheckingBalance(false);
        return;
      }
      const remembered = readFunded().includes(next);
      setFunded(remembered);
      setCheckingBalance(!remembered);
      void fetchPublicXlmBalance(next)
        .then((balance) => {
          if (!alive || ticket !== request) {
            return;
          }
          if (balance.amount > 0n) {
            rememberFunded(next);
            setFunded(true);
          }
        })
        .catch((caught: unknown) => {
          if (!alive || ticket !== request || remembered) {
            return;
          }
          setError(
            caught instanceof Error
              ? caught.message
              : "Could not check the XLM balance",
          );
        })
        .finally(() => {
          if (alive && ticket === request) {
            setCheckingBalance(false);
          }
        });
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
      checkingBalance,
      error,
      markFunded() {
        rememberFunded(account);
        setFunded(true);
      },
      setError,
    }),
    [ready, account, funded, checkingBalance, error],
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
