import { AppBar, Box, Chip, Toolbar, Typography } from "@mui/material";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { Link, Outlet } from "react-router-dom";
import { poolViewFor } from "../model/pool-view";
import { usePlanState } from "../model/use-plan-state";
import { AccountGate } from "./account-gate";
import { PlanStateProvider } from "./plan-state";
import "./plan.css";

const theme = createTheme({
  palette: {
    primary: { main: "#6750a4" },
    secondary: { main: "#625b71" },
    background: { default: "#f7f2fa" },
    text: { primary: "#1d1b20", secondary: "#49454f" },
  },
  shape: { borderRadius: 12 },
  typography: {
    button: { textTransform: "none" },
  },
});

export function PlanShell() {
  return (
    <ThemeProvider theme={theme}>
      <PlanStateProvider>
        <PlanChrome />
      </PlanStateProvider>
    </ThemeProvider>
  );
}

function PlanChrome() {
  const state = usePlanState();
  const showPlan = state.ready && state.account.length > 0 && state.funded;
  return (
    <Box className="plan-app app-shell" sx={{ minHeight: "100vh" }}>
      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        sx={{ bgcolor: "transparent", color: "#f4f4f5", borderBottom: "1px solid #2a3040" }}
      >
        <Toolbar>
          <Typography
            variant="h6"
            component={Link}
            to="/"
            sx={{ flexGrow: 1, color: "#f4f4f5", textDecoration: "none" }}
          >
            Transfers
          </Typography>
          <span data-testid="connected-account" data-account={state.account}>
            {state.account.length === 0 ? null : (
              <Chip
                label={state.account}
                sx={{
                  ml: 1,
                  maxWidth: 240,
                  bgcolor: "#eaddff",
                  color: "#21005d",
                }}
              />
            )}
          </span>
        </Toolbar>
      </AppBar>
      <Box
        data-testid="plan-error"
        role="alert"
        sx={
          state.error.length > 0
            ? { bgcolor: "#f9dedc", color: "#b3261e", px: 2, py: 1 }
            : undefined
        }
      >
        {state.error}
      </Box>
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
          onError={state.setError}
          onFunded={() => {
            state.markFunded();
          }}
        />
      )}
    </Box>
  );
}
