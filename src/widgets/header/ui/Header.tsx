import type { ReactNode } from "react";

type HeaderProps = {
  walletButton: ReactNode;
};

export function Header({ walletButton }: HeaderProps) {
  return (
    <header className="topbar">
      <div>
        <p className="eyebrow">Arcane Privacy Layer</p>
        <h1>Demo Arcane Privacy Payments</h1>
      </div>
      {walletButton}
    </header>
  );
}
