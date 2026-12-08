import { useCallback, useState } from "react";
import { env } from "@shared/config";
import { Notice, OperationModal } from "@shared/ui";
import { WalletButton } from "@features/connect-wallet";
import { AccountPanel } from "@widgets/account-panel";
import { BalancesBoard } from "@widgets/balances-board";
import { EscrowLists } from "@widgets/escrow-lists";
import { Header } from "@widgets/header";
import { OperationsBar } from "@widgets/operations-bar";
import { PayoutPlanForm } from "./PayoutPlanForm";
import { useDashboard } from "../useDashboard";

const MODAL_COPY = {
  deposit: {
    title: "Deposit",
    description: "Move public XLM into your private XLM balance.",
    submitLabel: "Deposit",
    amountName: "amount-deposit",
  },
  transfer: {
    title: "Transfer",
    description: "Send private XLM to a G… or stpl1… address.",
    submitLabel: "Transfer",
    amountName: "amount-transfer",
  },
  withdraw: {
    title: "Withdraw",
    description: "Move private XLM back to the connected account.",
    submitLabel: "Withdraw",
    amountName: "amount-withdraw",
  },
} as const;

export function DashboardPage() {
  const session = useDashboard();
  const [disbursementOpen, setDisbursementOpen] = useState(false);
  const showDisbursement = disbursementOpen && Boolean(session.address);
  const overlayOpen = Boolean(session.modal) || showDisbursement;
  const closeDisbursement = useCallback(() => {
    setDisbursementOpen(false);
  }, []);

  return (
    <div
      className={[
        "app-shell",
        session.sessionLocked ? "is-session-locked" : "",
        overlayOpen ? "has-modal" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-busy={session.sessionLocked}
    >
      <Header
        walletButton={
          <WalletButton locked={session.sessionLocked || overlayOpen} />
        }
      />

      {!session.address ? (
        <section className="panel empty-state">
          <h2>Connect Freighter</h2>
          <p>
            Use the wallet button to connect Freighter on Stellar testnet. The
            kit only exposes Freighter for this app.
          </p>
        </section>
      ) : (
        <div
          className="dashboard-body"
          inert={session.sessionLocked || overlayOpen ? true : undefined}
        >
          <AccountPanel
            address={session.address}
            clientReady={session.clientReady}
            accountStatus={session.accountStatus}
            registration={session.registration}
            busy={session.sessionLocked}
            onRegister={() => void session.handleCreatePrivateAddress()}
          />

          <BalancesBoard
            publicAmount={session.publicAmount}
            privateAmount={session.privateAmount}
          />

          <EscrowLists
            incoming={session.incomingEscrow}
            outgoing={session.pendingEscrow}
            operationsEnabled={session.operationsEnabled}
            busyAction={session.busyAction}
            onAccept={(item) => void session.handleAcceptIncoming(item)}
          />

          {env.usingDemoAuditKey ? (
            <Notice tone="info">
              Using the SDK demo audit key. Live execute() on the Pay stand may
              fail until you set VITE_AUDIT_PUBLIC_KEY_HEX.
            </Notice>
          ) : null}
          {session.clientError ? (
            <Notice tone="error" onDismiss={() => session.setClientError(null)}>
              {session.clientError}
            </Notice>
          ) : null}
          {session.actionError ? (
            <Notice tone="error" onDismiss={() => session.setActionError(null)}>
              {session.actionError}
            </Notice>
          ) : null}

          <OperationsBar
            enabled={session.operationsEnabled}
            onSelect={session.openModal}
            onDisbursement={() => setDisbursementOpen(true)}
          />
        </div>
      )}

      {showDisbursement && session.address ? (
        <PayoutPlanForm owner={session.address} onClose={closeDisbursement} />
      ) : null}

      {session.modal ? (
        <OperationModal
          key={session.modal}
          title={MODAL_COPY[session.modal].title}
          description={MODAL_COPY[session.modal].description}
          submitLabel={MODAL_COPY[session.modal].submitLabel}
          amountName={MODAL_COPY[session.modal].amountName}
          busy={session.modalBusy}
          error={session.modalError}
          progress={session.progress}
          extraFields={
            session.modal === "transfer" ? (
              <>
                <label htmlFor="recipient">Recipient</label>
                <input
                  id="recipient"
                  name="recipient"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="G… or stpl1…"
                  value={session.recipient}
                  disabled={session.modalBusy}
                  onChange={(event) => session.setRecipient(event.target.value)}
                />
              </>
            ) : null
          }
          onClose={session.closeModal}
          onSubmit={(amount) => {
            if (session.modal) {
              void session.handleOperation(session.modal, amount);
            }
          }}
        />
      ) : null}
    </div>
  );
}
