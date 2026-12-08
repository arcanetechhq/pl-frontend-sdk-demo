import { Outlet } from "react-router-dom";
import { WalletButton } from "@features/connect-wallet";
import { Header } from "@widgets/header";
import { poolViewFor } from "../model/pool-view";
import { usePlanState } from "../model/use-plan-state";
import { AccountGate } from "./account-gate";
import { PlanStateProvider } from "./plan-state";

export function PlanShell() {
  return (
    <PlanStateProvider>
      <PlanChrome />
    </PlanStateProvider>
  );
}

function PlanChrome() {
  const state = usePlanState();
  const showPlan = state.ready && state.account.length > 0 && state.funded;
  return (
    <div className="app-shell">
      <Header walletButton={<WalletButton />} />
      <span
        data-testid="connected-account"
        data-account={state.account}
        hidden
      />
      {state.error.length > 0 ? (
        <p className="error-text" role="alert" data-testid="plan-error">
          {state.error}
        </p>
      ) : (
        <p data-testid="plan-error" hidden>
          {state.error}
        </p>
      )}
      {showPlan ? (
        <Outlet
          context={{
            account: state.account,
            setError: state.setError,
            poolViewFor,
          }}
        />
      ) : (
        <AccountGate
          account={state.account}
          ready={state.ready}
          checkingBalance={state.checkingBalance}
          onError={state.setError}
          onFunded={() => {
            state.markFunded();
          }}
        />
      )}
    </div>
  );
}
