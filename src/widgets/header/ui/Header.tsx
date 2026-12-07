import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type HeaderProps = {
  walletButton: ReactNode
}

export function Header({ walletButton }: HeaderProps) {
  return (
    <header className="topbar">
      <div>
        <p className="eyebrow">Arcane Privacy Layer</p>
        <h1>Demo Arcane Privacy Payments</h1>
      </div>
      <Link className="plan-nav" to="/plan">
        Plan
      </Link>
      {walletButton}
    </header>
  )
}
