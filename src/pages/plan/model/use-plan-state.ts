import { createContext, useContext } from "react";

export interface PlanState {
  readonly ready: boolean;
  readonly account: string;
  readonly funded: boolean;
  readonly checkingBalance: boolean;
  readonly error: string;
  markFunded(): void;
  setError(message: string): void;
}

export const PlanStateContext = createContext<PlanState | undefined>(undefined);

export function usePlanState(): PlanState {
  const value = useContext(PlanStateContext);
  if (value === undefined) {
    throw new Error("Plan state is missing");
  }
  return value;
}
