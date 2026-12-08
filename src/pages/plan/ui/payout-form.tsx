import { Card, CardContent, Typography } from "@mui/material";
import type { FormEvent } from "react";
import { parseAmount } from "@shared/lib";
import { Button, TextField } from "@shared/ui";

export function PayoutForm(props: {
  disabled: boolean;
  onInvalid(message: string): void;
  onAdd(account: string, amount: bigint): void;
}) {
  return (
    <Card variant="outlined" sx={{ borderColor: "#cac4d0" }}>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          data-testid="payout-form"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            if (props.disabled) {
              return;
            }
            const data = new FormData(event.currentTarget);
            let amount: bigint;
            try {
              amount = parseAmount(String(data.get("amount") ?? ""));
            } catch (error) {
              props.onInvalid(
                error instanceof Error ? error.message : "Enter an amount.",
              );
              return;
            }
            props.onAdd(String(data.get("account") ?? "").trim(), amount);
            event.currentTarget.reset();
          }}
        >
          <Typography variant="subtitle1">Add a payout</Typography>
          <TextField
            label="Account"
            data-testid="payout-account"
            name="account"
          />
          <TextField label="Amount" data-testid="payout-amount" name="amount" />
          <Button
            fullWidth
            type="submit"
            data-testid="add-payout"
            disabled={props.disabled}
          >
            Add Payout
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
