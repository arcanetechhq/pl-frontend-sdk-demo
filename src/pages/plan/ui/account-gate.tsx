import { standConfig } from "@shared/config";

export function AccountGate(props: {
  account: string;
  ready: boolean;
  checkingBalance: boolean;
  onFunded(): void;
  onError(message: string): void;
}) {
  if (!props.ready) {
    return (
      <section className="panel">
        <h2>Connecting wallet</h2>
        <p>Checking the connected Freighter account.</p>
      </section>
    );
  }
  if (props.checkingBalance) {
    return (
      <section className="panel">
        <h2>Checking XLM</h2>
        <p>Looking up the public balance for {props.account}.</p>
      </section>
    );
  }
  if (props.account.length === 0) {
    return (
      <section className="panel empty-state">
        <h2>Connect Freighter</h2>
        <p>
          Use the wallet button to review and sign a disbursement on Stellar
          testnet.
        </p>
      </section>
    );
  }
  return (
    <section className="panel">
      <h2>Add XLM</h2>
      <p>Fund {props.account} with testnet XLM before signing a disbursement.</p>
      <button
        type="button"
        data-testid="fund-faucet"
        onClick={() => {
          void fetch(`${standConfig.apiBase}/plans/faucet`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ address: props.account }),
          })
            .then(async (response) => {
              if (!response.ok) {
                throw new Error(await response.text());
              }
              props.onFunded();
            })
            .catch((error: unknown) => {
              props.onError(
                error instanceof Error
                  ? error.message
                  : "Friendbot did not fund the wallet",
              );
            });
        }}
      >
        Faucet
      </button>
    </section>
  );
}
