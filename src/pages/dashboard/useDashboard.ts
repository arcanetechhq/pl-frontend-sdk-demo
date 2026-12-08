import { useCallback, useEffect, useRef, useState } from "react";
import { KitEventType } from "@creit-tech/stellar-wallets-kit/types";
import {
  toAccountStatus,
  type AccountStatus,
  type RegistrationUiStatus,
} from "@entities/account";
import { StellarWalletsKit } from "@entities/wallet";
import { initWalletKit } from "@features/connect-wallet";
import { createOrRestorePrivateAddress } from "@features/register-account";
import { runDeposit } from "@features/deposit-xlm";
import { runTransfer } from "@features/transfer-xlm";
import { runWithdraw } from "@features/withdraw-xlm";
import { runAcceptIncomingEscrow } from "@features/accept-escrow";
import {
  bootstrapPrivacyClient,
  fetchPrivateBalance,
  fetchPublicXlmBalance,
  hydratePrivacyStateForOwner,
  loadIncomingEscrowTransfers,
  loadPendingEscrowTransfers,
  readRegistration,
  subscribePrivacyPersistence,
  syncIncomingPrivateNotes,
  syncOwnedOutputNotes,
  syncPoolState,
  type IncomingEscrowTransfer,
  type PendingEscrowTransfer,
} from "@shared/api/privacy";
import { errorMessage, parseAmount } from "@shared/lib";
import type { OperationKind } from "@widgets/operations-bar";

type PendingWalletEvent =
  | { type: "disconnect" }
  | { type: "address"; address: string };

export function useDashboard() {
  const [address, setAddress] = useState<string>();
  const [clientReady, setClientReady] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [registration, setRegistration] =
    useState<RegistrationUiStatus>("checking");
  const [accountStatus, setAccountStatus] = useState<AccountStatus | null>(
    null,
  );
  const [publicAmount, setPublicAmount] = useState<bigint | null>(null);
  const [privateAmount, setPrivateAmount] = useState<bigint | null>(null);
  const [pendingEscrow, setPendingEscrow] = useState<PendingEscrowTransfer[]>(
    [],
  );
  const [incomingEscrow, setIncomingEscrow] = useState<
    IncomingEscrowTransfer[]
  >([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modal, setModal] = useState<OperationKind | null>(null);
  const [recipient, setRecipient] = useState("");
  const [progress, setProgress] = useState<string[]>([]);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const addressRef = useRef(address);
  const lockRef = useRef(false);
  const pendingWalletRef = useRef<PendingWalletEvent | null>(null);
  addressRef.current = address;
  const sessionLocked = modalBusy || Boolean(busyAction);

  const clearConnectedState = useCallback(() => {
    setClientReady(false);
    setClientError(null);
    setRegistration("checking");
    setAccountStatus(null);
    setPublicAmount(null);
    setPrivateAmount(null);
    setPendingEscrow([]);
    setIncomingEscrow([]);
    setBusyAction(null);
    setActionError(null);
    setModal(null);
    setRecipient("");
    setProgress([]);
    setModalError(null);
    setModalBusy(false);
  }, []);

  const applyDisconnect = useCallback(() => {
    setAddress(undefined);
    clearConnectedState();
  }, [clearConnectedState]);

  useEffect(() => {
    initWalletKit();
    const offState = StellarWalletsKit.on(
      KitEventType.STATE_UPDATED,
      (event) => {
        const nextAddress = event.payload.address;
        if (!nextAddress) {
          if (lockRef.current) {
            pendingWalletRef.current = { type: "disconnect" };
            return;
          }
          applyDisconnect();
          return;
        }
        if (lockRef.current) {
          pendingWalletRef.current = { type: "address", address: nextAddress };
          return;
        }
        setAddress(nextAddress);
      },
    );
    const offDisconnect = StellarWalletsKit.on(KitEventType.DISCONNECT, () => {
      if (lockRef.current) {
        pendingWalletRef.current = { type: "disconnect" };
        return;
      }
      applyDisconnect();
    });
    void StellarWalletsKit.getAddress()
      .then(({ address: connected }) => {
        if (!connected) {
          return;
        }
        if (lockRef.current) {
          pendingWalletRef.current = { type: "address", address: connected };
          return;
        }
        setAddress(connected);
      })
      .catch(() => undefined);
    return () => {
      offState();
      offDisconnect();
    };
  }, [applyDisconnect]);

  useEffect(() => {
    if (sessionLocked) {
      lockRef.current = true;
      return;
    }
    lockRef.current = false;
    const pending = pendingWalletRef.current;
    if (!pending) {
      return;
    }
    pendingWalletRef.current = null;
    if (pending.type === "disconnect") {
      applyDisconnect();
      return;
    }
    if (pending.address !== address) {
      setAddress(pending.address);
    }
  }, [address, applyDisconnect, sessionLocked]);

  useEffect(() => {
    if (!sessionLocked) {
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [sessionLocked]);

  const refresh = useCallback(async (owner: string) => {
    const stillOwner = () => addressRef.current === owner;
    const registrationState = await readRegistration(owner);
    if (!stillOwner()) {
      return;
    }
    setRegistration(registrationState.status);
    setAccountStatus(toAccountStatus(registrationState.status));
    if (registrationState.hasLocalKeys) {
      await syncIncomingPrivateNotes(owner);
      await syncOwnedOutputNotes(owner);
    }
    if (!stillOwner()) {
      return;
    }
    const [xlmResult, privateResult] = await Promise.allSettled([
      fetchPublicXlmBalance(owner),
      fetchPrivateBalance(owner),
    ]);
    if (!stillOwner()) {
      return;
    }
    if (xlmResult.status === "fulfilled") {
      setPublicAmount(xlmResult.value.amount);
    }
    if (privateResult.status === "fulfilled") {
      setPrivateAmount(privateResult.value.amount);
    }
    setPendingEscrow(loadPendingEscrowTransfers(owner));
    setIncomingEscrow(loadIncomingEscrowTransfers(owner));
    const refreshError =
      (xlmResult.status === "rejected" ? xlmResult.reason : undefined) ??
      (privateResult.status === "rejected" ? privateResult.reason : undefined);
    if (refreshError) {
      throw refreshError;
    }
  }, []);

  useEffect(() => {
    if (!address) {
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    setClientReady(false);
    setClientError(null);
    setRegistration("checking");
    setAccountStatus(null);
    setPublicAmount(null);
    setPrivateAmount(null);
    hydratePrivacyStateForOwner(address);
    unsubscribe = subscribePrivacyPersistence(address);
    void (async () => {
      try {
        await bootstrapPrivacyClient();
        await syncPoolState(address);
        if (cancelled) {
          return;
        }
        setClientReady(true);
        await refresh(address);
      } catch (error) {
        if (!cancelled) {
          setClientError(errorMessage(error));
        }
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [address, refresh]);

  function beginLock() {
    if (lockRef.current) {
      return false;
    }
    lockRef.current = true;
    return true;
  }

  async function handleCreatePrivateAddress() {
    if (!address || !beginLock()) {
      return;
    }
    setBusyAction("register");
    setActionError(null);
    try {
      await createOrRestorePrivateAddress(address);
      try {
        await refresh(address);
      } catch (error) {
        setActionError(errorMessage(error));
      }
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAcceptIncoming(item: IncomingEscrowTransfer) {
    if (!address || !beginLock()) {
      return;
    }
    setBusyAction(item.id);
    setActionError(null);
    try {
      await runAcceptIncomingEscrow({ owner: address, incoming: item });
      try {
        await refresh(address);
      } catch (error) {
        setIncomingEscrow(loadIncomingEscrowTransfers(address));
        setPendingEscrow(loadPendingEscrowTransfers(address));
        setActionError(errorMessage(error));
      }
    } catch (error) {
      console.error("Accept incoming escrow failed", error);
      setActionError(errorMessage(error));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleOperation(kind: OperationKind, amountRaw: string) {
    if (!address || !beginLock()) {
      return;
    }
    const owner = address;
    const recipientAddress = recipient;
    setModalBusy(true);
    setModalError(null);
    setProgress([]);
    const onEvent = (message: string) => {
      setProgress((current) => [...current, message]);
    };
    try {
      const amount = parseAmount(amountRaw);
      if (kind === "deposit") {
        await runDeposit({ owner, amount, onEvent });
      } else if (kind === "withdraw") {
        await runWithdraw({ owner, amount, onEvent });
      } else {
        await runTransfer({
          owner,
          recipient: recipientAddress,
          amount,
          onEvent,
        });
      }
      onEvent("Confirmed");
      try {
        await refresh(owner);
      } catch (error) {
        setActionError(errorMessage(error));
      }
      setModal(null);
      setRecipient("");
    } catch (error) {
      console.error("Private payment failed", error);
      setModalError(errorMessage(error));
    } finally {
      setModalBusy(false);
    }
  }

  function openModal(kind: OperationKind) {
    if (lockRef.current || sessionLocked || modal) {
      return;
    }
    setModal(kind);
    setModalError(null);
    setProgress([]);
    setRecipient("");
  }

  function closeModal() {
    if (!modalBusy && !lockRef.current) {
      setModal(null);
      setRecipient("");
    }
  }

  return {
    address,
    clientReady,
    clientError,
    setClientError,
    registration,
    accountStatus,
    publicAmount,
    privateAmount,
    pendingEscrow,
    incomingEscrow,
    busyAction,
    actionError,
    setActionError,
    modal,
    recipient,
    setRecipient,
    progress,
    modalError,
    modalBusy,
    sessionLocked,
    operationsEnabled:
      clientReady && registration === "registered" && !sessionLocked && !modal,
    handleCreatePrivateAddress,
    handleAcceptIncoming,
    handleOperation,
    openModal,
    closeModal,
  };
}
