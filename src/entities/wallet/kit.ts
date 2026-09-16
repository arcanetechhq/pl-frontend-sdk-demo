import { StellarWalletsKit } from '@creit-tech/stellar-wallets-kit/sdk'
import {
  FREIGHTER_ID,
  FreighterModule,
} from '@creit-tech/stellar-wallets-kit/modules/freighter'
import { Networks, SwkAppDarkTheme } from '@creit-tech/stellar-wallets-kit/types'
import { env } from '@shared/config'

let initialized = false

export function initWalletKit() {
  if (initialized) {
    return
  }
  StellarWalletsKit.init({
    modules: [new FreighterModule()],
    selectedWalletId: FREIGHTER_ID,
    network: Networks.TESTNET,
    theme: SwkAppDarkTheme,
  })
  if (env.networkPassphrase === Networks.TESTNET) {
    StellarWalletsKit.setNetwork(Networks.TESTNET)
  }
  initialized = true
}

export { StellarWalletsKit, FREIGHTER_ID }
