# Stellar Privacy SDK frontend demo

Reference Vite + React app that runs [`@arcanetech/privacy-sdk-stellar`](https://docs.arcane.finance/) in the browser. Freighter signs through [Stellar Wallets Kit](https://stellarwalletskit.dev/#getting-started). It creates or restores a private `stpl1` address, deposits native XLM into the privacy pool, then sends private transfers through Protocol Relay.

Browser wallet. All SDK calls happen in the client.

## What you need

- Node 20+
- [Freighter](https://www.freighter.app/) on Stellar **testnet**
- Live stand values: pool, registry, KYT inspect API, `VITE_APPLICATION_ID` as `association.audit_id` (decimal Fr, not a Compliance UUID), audit public key, `zkConfigNonce`
- `VITE_RELAY_ORIGIN` for private-sender transfers and unregistered recipients

Tutorial fixture contract IDs from the [public docs](https://docs.arcane.finance/) will not confirm on testnet. Use the same stand as your payment UI / backend demo.

Stand IDs and which fields rotate: [Data sources](https://docs.arcane.finance/products/privacy-layer/sdk/integration/data-sources). How to install and who issues the values: [Getting access](https://docs.arcane.finance/products/privacy-layer/sdk/integration/getting-access).

1. Connect Freighter
2. **Create private address** (or **Restore** if the wallet is already on-chain)
3. **Deposit** public XLM into Private XLM
4. **Transfer** to a `G…` or `stpl1…` address
5. **Withdraw** back to the connected account

## Local

```bash
cp .env.example .env
npm install
npm run dev
```

Defaults in `.env.example` target the Stellar Pay testnet stand. Override only if your deployment differs. `VITE_AUDIT_PUBLIC_KEY_HEX` must be the Compliance application key for that stand — the SDK bundled demo key lets bootstrap succeed, but live `execute()` may fail.

Use a normal Chrome/Firefox window with Freighter installed. The Cursor embedded browser cannot approve wallet popups.

## Env

| Variable | Role |
| --- | --- |
| `VITE_POOL_CONTRACT` | Privacy pool (`C…`) |
| `VITE_REGISTRY_CONTRACT` | Private-address registry (`C…`) |
| `VITE_APPLICATION_ID` | `association.audit_id` (decimal Fr) |
| `VITE_ZK_CONFIG_NONCE` | Must match on-chain pool `ZkConfig` (this stand: `7`) |
| `VITE_KYT_API_BASE_URL` / `VITE_KYT_REGISTRY_CONTRACT` | KYT inspect |
| `VITE_AUDIT_PUBLIC_KEY_HEX` | Application audit public key |
| `VITE_RELAY_ORIGIN` | Protocol Relay base URL |
| `VITE_RPC_URL` / `VITE_NETWORK_PASSPHRASE` / `VITE_HORIZON_URL` | Testnet defaults are public |

## Notes

- Deposit uses Direct Submission (`execute()`). Transfer, withdraw, and escrow send go through Protocol Relay via `@arcanetech/privacy-sdk-relay`.
- Transfer routing: `stpl1` or a registered `G…` stays private; an unregistered `G…` is an escrow send. The recipient accepts it after they register (**Incoming transfers** → **Accept**). Accept is Direct, not Relay.
- Incoming notes for another registered `stpl1` are remapped onto the recipient after each transfer (delivery step). That mailbox is this browser’s `localStorage` — another device or incognito window will not see them.
- SDK domain state is a Redux snapshot of the official adapter, persisted as `privacy-sdk-state:v1:<G-address>`. Refresh keeps notes and the spend scalar. Treat that store like a secret.
- If a live step cannot be done through the public SDK, stop and treat it as an SDK gap — do not add workarounds that hide missing APIs.
