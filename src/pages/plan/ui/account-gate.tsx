import { Dialog, DialogContent, DialogTitle, Typography } from "@mui/material";
import { initWalletKit, StellarWalletsKit } from "@entities/wallet";
import { standConfig } from "@shared/config";
import { Button } from "@shared/ui";

export function AccountGate(props: {
  account: string;
  ready: boolean;
  onFunded(): void;
  onError(message: string): void;
}) {
  if (!props.ready) {
    return null;
  }
  if (props.account.length > 0) {
    return (
      <FundDialog
        account={props.account}
        onFunded={props.onFunded}
        onError={props.onError}
      />
    );
  }
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-8">
      <Typography>Connect a wallet to build a Plan.</Typography>
      <Button
        data-testid="connect-wallet"
        onClick={() => {
          initWalletKit();
          void StellarWalletsKit.authModal().catch((error: unknown) => {
            props.onError(
              error instanceof Error ? error.message : "Wallet did not connect",
            );
          });
        }}
      >
        Connect wallet
      </Button>
    </div>
  );
}

function FundDialog(props: {
  account: string;
  onFunded(): void;
  onError(message: string): void;
}) {
  return (
    <Dialog open>
      <DialogTitle>Add XLM</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          Fund {props.account} with XLM before creating a Plan.
        </Typography>
        <Button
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
        </Button>
      </DialogContent>
    </Dialog>
  );
}
