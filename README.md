<div align="center">
<img src="https://raw.githubusercontent.com/safetrustcr/frontend-SafeTrust/develop/public/img/logo.png" alt="SafeTrust Logo" width="80" />

# dApp-SafeTrust
**Decentralized P2P Escrow · Stellar Blockchain · MVP Monorepo**

[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](https://opensource.org/licenses/MIT)
[![pnpm](https://img.shields.io/badge/pnpm-workspace-orange?logo=pnpm)](https://pnpm.io)
[![Turborepo](https://img.shields.io/badge/Turborepo-build_system-EF4444?logo=turborepo)](https://turbo.build)
[![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)](https://nextjs.org)
[![Hasura](https://img.shields.io/badge/Hasura-GraphQL-1EB4D4?logo=hasura)](https://hasura.io)
[![Stellar](https://img.shields.io/badge/Stellar-Blockchain-7B2BF9?logo=stellar)](https://stellar.org)
[![💧 Drips Wave](https://img.shields.io/badge/💧_Drips-Wave-7B2BF9)](https://www.drips.network/wave)
[![🦊 GrantFox](https://img.shields.io/badge/🦊_GrantFox-GrantFox-FF6B00)](https://grantfox.xyz/)
[![🔥 Firebase](https://img.shields.io/badge/🔥_Firebase-Firebase-FFCA28)](https://firebase.google.com/)
[![🔐 TrustlessWork](https://img.shields.io/badge/🔐_TrustlessWork-EaaS-00C2A8)](https://docs.trustlesswork.com/trustless-work)
</div>

---

## What is SafeTrust?

SafeTrust is a decentralized P2P escrow platform for rental transactions. Funds are held in tamper-proof smart contracts on the **Stellar network** via the **[TrustlessWork API](https://docs.trustlesswork.com)** — no intermediaries, full on-chain transparency.

**Use cases:** rental deposits, service agreements, P2P property rentals.

**Core flow:**

```
Tenant finds property → PAY → Freighter signs XDR → funds locked on-chain
→ released on fulfillment or returned on dispute
```

---

## Architecture
```
Stellar Blockchain (TrustlessWork API)
│ signed XDR
apps/api (Node + Express, port 3002)
│ SQL
infra/backend (Hasura GraphQL, port 8080)
│ GraphQL
apps/frontend (Next.js 14, port 3001)
```

---

## Quick Start

### Prerequisites

| Tool | Min version |
|---|---|
| Docker + Docker Compose | latest |
| Node.js | ≥ 18 |
| pnpm | ≥ 8 |
| Hasura CLI | latest |

```bash
npm install -g pnpm hasura-cli
```

### Makefile shortcuts

From the repo root, common workflows are also available via `make`:

```bash
make help                                      # list targets
make full TENANTS=safetrust                    # start Docker infra + api/web dev servers
make infra TENANTS=safetrust                   # start single tenant
make infra TENANTS=hotel_industry              # start single tenant
make infra TENANTS="safetrust hotel_industry"  # start both tenants (or TENANTS=safetrust,hotel_industry)
make dev                                       # start api + web
make test                                      # run tests
make lint                                      # lint all packages
make build                                     # build all packages
make stop                                      # stop Docker infra
```
> Note: Running `make infra` without `TENANTS` exits with code 2 and displays valid available tenants.

### 1. Clone and install

```bash
git clone https://github.com/safetrustcr/dApp-SafeTrust.git
cd dApp-SafeTrust
pnpm install
```

> ⚠️ Always run `pnpm install` from the **repo root** — `workspace:*` deps only resolve from there.

---

### 2. Set up environment variables

**Step 1 — Frontend:**
```bash
cp apps/frontend/.env.example apps/frontend/.env.local
```

**Step 2 — Hasura / Backend:**
```bash
cp infra/backend/.env.example infra/backend/.env.local
```

**Step 3 — API (escrows, Trustless Work, Stellar):**
```bash
cp apps/api/.env.example apps/api/.env
```

Fill in these files before continuing. See the sections below for how to obtain each value.

---

### 3. Firebase setup

SafeTrust uses Firebase for authentication.

1. Go to [console.firebase.google.com](https://console.firebase.google.com) → create a project.
2. **Authentication → Sign-in method** → enable **Email/Password**.
3. **Project Settings → Your apps** → register a Web app → copy the config values into `apps/frontend/.env.local`.
4. **Project Settings → Service Accounts** → Generate new private key → copy `project_id`, `client_email`, `private_key` into `infra/backend/.env.local`.
5. Put the same three values in `apps/api/.env` as `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY`. The API verifies sign-ins with its own Firebase Admin credentials, so with the placeholders from `.env.example` it can't verify anyone.

---

### 4. TrustlessWork API key

Required for escrow deploy, fund, and release flows.

1. Go to [dapp.trustlesswork.com](https://dapp.trustlesswork.com) → connect **Freighter wallet**.
2. **Settings → Profile** → fill in the use-case field (required).
3. **Settings → API Keys** → Request API Key → select **Testnet**.
4. Copy the key immediately — shown only once.

Add to `apps/api/.env` (only the API calls Trustless Work; never put the key in the frontend env):
```dotenv
TRUSTLESS_WORK_API_KEY=<your_testnet_key>
TRUSTLESS_WORK_API_URL=https://dev.api.trustlesswork.com
```

Full guide: [docs.trustlesswork.com → Request API Key](https://docs.trustlesswork.com/trustless-work/introduction/developer-resources/request-api-key)

---

### 4b. Testnet escrow setup (platform account)

To create escrows on Stellar testnet, the API needs a **platform account**: the
dispute resolver for every escrow, holding a USDC trustline. Without it, deploy
fails with `503 ESCROW_NOT_CONFIGURED`. Create one from `apps/api`:

```bash
cd apps/api
pnpm exec tsx scripts/create-platform-account.ts --write-env
cd ../..
```

The script funds a new testnet account with Friendbot, adds the USDC trustline,
and writes its **public** address to `apps/api/.env` as `PLATFORM_STELLAR_ADDRESS`.
It refuses to run against mainnet.

> The secret key is printed **once**, before the account is funded, and never
> saved. Keep it in a password manager, not in `.env`: an admin needs it to
> resolve disputes, with this wallet linked to their account.

Then, for a booking by hand:

1. **Host:** link a testnet wallet to the apartment owner's account, fund it, and add the USDC trustline.
2. **Guest:** follow the **Escrow Wallet Readiness** checklist on the booking page (link, fund, trustline, then test USDC from [faucet.circle.com](https://faucet.circle.com)).
3. **Deposit:** use an apartment with a small warranty deposit, such as 5 USDC. The faucet won't cover the seeded amounts.

Full walkthrough, the scripted alternative (`pnpm testnet:provision`) and
troubleshooting: [docs/testnet-booking.md](docs/testnet-booking.md).

---

### 5. Start the backend

```bash
cd infra/backend
bin/start
```

`bin/start` runs in order: starts Docker containers → waits for Hasura health → applies migrations → reloads metadata → applies seeds. Takes ~30 s on first run.

**Reset the database:**
```bash
docker compose down -v
bin/start
```


### 6. Run the frontend

From the **repo root** in a separate terminal:

```bash
pnpm run dev
```

Starts both `apps/frontend` (port 3001) and `apps/api` (port 3002) via Turborepo.

---

### 7. Generate GraphQL types (optional)

Requires Hasura running:

```bash
pnpm --filter @safetrust/web run codegen
```

Writes typed Apollo hooks to `packages/graphql/generated/index.ts`.

---

## TrustlessWork Escrow Flow

> Reference only — not an implementation step.

All TrustlessWork calls return an **unsigned XDR** that Freighter must sign before broadcast.

```bash
Deploy: POST /deployer/single-release → XDR → sign → POST /helper/send-transaction
Fund: POST /escrow/single-release/v2/fund → XDR → sign → POST /helper/send-transaction
Release: POST /escrow/single-release/v2/release-funds → XDR → sign → POST /helper/send-transaction
```

Full API reference: [docs.trustlesswork.com](https://docs.trustlesswork.com)

---

## Contributing

1. Run `pnpm run dev` — both apps must start without errors.
2. No `console.log` in production paths, no unexplained `any` or `@ts-ignore`.
3. Link the issue your PR closes.

**Branch naming:** `feat/<issue-number>-short-description` · `fix/<issue-number>-short-description`

- [Contributing Guide](https://github.com/safetrustcr/Frontend/issues/34)
- [Git Guidelines](https://github.com/safetrustcr/Frontend/issues/35)

### AI-native development (optional)

`mcp.json` at the repo root connects Cursor and Claude Code to:

- TrustlessWork docs and live escrow tools
- Stellar Raven — Stellar ecosystem docs + live data
- `safetrust` — SafeTrust's own MCP server ([`mcp/`](./mcp)): escrow tools, live Hasura
  queries and architecture context. Build it first with
  `pnpm --filter @safetrust/mcp build`, then restart the editor.

Cursor picks up `mcp.json` automatically.
For `stellar-raven`: run `/mcp` → Authenticate → sign in in browser.
No API keys required for any server.

---

## License

© 2026 SafeTrust. Released under the [MIT License](https://opensource.org/license/MIT).
