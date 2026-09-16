import { useEffect, useRef } from 'react'
import { initWalletKit, StellarWalletsKit } from '@entities/wallet'

type WalletButtonProps = {
  className?: string
  locked?: boolean
}

export function WalletButton({ className = 'wallet-button', locked = false }: WalletButtonProps) {
  const buttonRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    initWalletKit()
    const node = buttonRef.current
    if (node && node.childElementCount === 0) {
      void StellarWalletsKit.createButton(node)
    }
  }, [])

  return (
    <div
      className={locked ? 'wallet-button-wrap is-locked' : 'wallet-button-wrap'}
      inert={locked || undefined}
    >
      <div ref={buttonRef} className={className} />
      {locked ? (
        <div
          className="wallet-button-lock"
          role="presentation"
          title="Wait until the current operation finishes"
        />
      ) : null}
    </div>
  )
}
