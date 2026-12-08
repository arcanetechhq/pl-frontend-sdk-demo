import { Card, CardContent, Typography } from "@mui/material";
import type { FormEvent } from "react";
import { Button, TextField } from "@shared/ui";

export function PayoutForm(props: {
  disabled: boolean;
  onAdd(account: string, amount: string): void;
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
            props.onAdd(
              String(data.get("account") ?? "").trim(),
              String(data.get("amount") ?? "").trim(),
            );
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
