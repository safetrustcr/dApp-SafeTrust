# Real testnet booking: runbook

This runbook takes a new contributor through a real SafeTrust booking on
Stellar testnet, through the Trustless Work testnet API
(`https://dev.api.trustlesswork.com`): once by hand, then with the automated
specs.

- **Happy path:** deploy → fund → mark completed → approve → release
- **Dispute path:** deploy → fund → open dispute → admin resolves 50/50

The automated versions are `apps/frontend/e2e/golden-path.spec.ts` and
`apps/frontend/e2e/dispute-path.spec.ts`.

> Testnet only. Never use a mainnet key, a mainnet wallet or real funds.
> `pnpm testnet:provision` refuses to run against anything but testnet.

## Roles

| Role | User | Wallet | Escrow role (single-release) |
|---|---|---|---|
| Guest | `guest@safetrust.local` | `E2E_GUEST_SECRET` | approver + release signer; pays the deposit |
| Host | `host@safetrust.local` | `E2E_HOST_SECRET` | service provider + receiver |
| Platform | `admin@safetrust.local` (admin role) | `E2E_PLATFORM_SECRET` = `PLATFORM_STELLAR_ADDRESS` | dispute resolver |

The roles come from `apps/api/src/services/escrow-authz.ts`; the API sets them
when it deploys the escrow, and the browser can't change them.

## 1. Start a fresh stack

```bash
make infra-reset TENANTS=safetrust   # drops volumes, restarts Postgres + Hasura, applies metadata
make metadata-check                  # must report consistent metadata
```

## 2. Configure the API

Copy `apps/api/.env.example` to `apps/api/.env` and set:

```env
TRUSTLESS_WORK_API_URL=https://dev.api.trustlesswork.com
TRUSTLESS_WORK_API_KEY=<your Trustless Work testnet API key>
USDC_TRUSTLINE_ADDRESS=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
PLATFORM_STELLAR_ADDRESS=<platform public key, step 3 (either option)>
RECONCILIATION_SECRET=<same value as RECONCILIATION_SECRET in infra/backend/.env>
STELLAR_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
HASURA_GRAPHQL_URL=http://localhost:8080/v1/graphql
HASURA_ADMIN_SECRET=<infra/backend/.env value>
FIREBASE_PROJECT_ID=...           # or FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
FIREBASE_CLIENT_EMAIL=...
FIREBASE_PRIVATE_KEY=...
```

- `USDC_TRUSTLINE_ADDRESS` is Circle's testnet USDC issuer. Check it against
  [Circle's USDC addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses).
- `RECONCILIATION_SECRET` must match on both sides. Hasura's cron calls
  `POST /reconciliation/sync-escrows` every 2 minutes with it, and that job
  confirms submitted transactions on Horizon (`apps/api/src/services/escrow-reconcile.ts`).
  If the secrets differ, every cron call returns 401.

### Configure the web app

Copy `apps/frontend/.env.example` to `apps/frontend/.env.local`. Each variable
there says which code reads it. For a testnet booking check:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=...            # and the other NEXT_PUBLIC_FIREBASE_* values
NEXT_PUBLIC_HASURA_GRAPHQL_URL=http://localhost:8080/v1/graphql
HASURA_ADMIN_SECRET=<infra/backend/.env value>
NEXT_PUBLIC_BACKEND_URL=http://localhost:3002
STELLAR_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"   # same as apps/api
NEXT_PUBLIC_E2E_WALLET=false
```

- The web app never calls Trustless Work: `TRUSTLESS_WORK_API_*` stay in `apps/api/.env`.
- `STELLAR_NETWORK_PASSPHRASE` is the only network setting on both sides.
- `NEXT_PUBLIC_E2E_WALLET=true` belongs only in `apps/frontend/.env.e2e.local`.

## 3. Provision the testnet accounts

There are two ways to set up the accounts. Pick one:

| | Option A: own wallets | Option B: `pnpm testnet:provision` |
|---|---|---|
| Use it when | you book **by hand** with your own browser wallet | you run the **automated specs**, or want everything scripted |
| Creates | the **platform** account only | guest, host and platform accounts, Firebase users, a demo apartment |
| Guest and host | your own wallets, linked in the app | test keypairs in `.env.testnet.local` |

### Option A: platform account only, with your own wallets

The platform account is every escrow's dispute resolver and receives the
platform fee. The API won't deploy an escrow without it
(`503 ESCROW_NOT_CONFIGURED`). Run the script from `apps/api` (it reads
`apps/api/.env` from step 2), then go back to the repo root:

```bash
cd apps/api
pnpm exec tsx scripts/create-platform-account.ts --write-env
cd ../..
```

The script (`apps/api/scripts/create-platform-account.ts`):

1. Creates a new keypair, prints it, and funds it with Friendbot.
2. Adds a USDC trustline for `USDC_TRUSTLINE_ADDRESS`, then checks it on Horizon.
3. With `--write-env`, writes the **public** address to `apps/api/.env` as
   `PLATFORM_STELLAR_ADDRESS`. Without the flag it only prints the line.

It refuses to run against mainnet, and won't replace a real address already
in `.env` unless you add `--force`.

> **The secret key is printed once and never saved.** It's shown before the
> account is funded, so you keep it even if a later step fails. Store it in a
> password manager. Don't put it in `.env` or commit it. You need it to
> **resolve disputes**: the admin signs the resolution with this wallet (step 7).

Start the apps now so you can set up the wallets in the web app. From the
repo root run `pnpm dev` (step 5). If the API is already running, restart it
so it reads the new address.

Then set up the three wallets in the web app (Freighter, or a compatible
wallet, set to **Testnet**):

- **Host:** sign in as the apartment's owner, connect a wallet and link it.
  Fund it with Friendbot and add the USDC trustline. Until the host has a
  linked wallet, the booking page shows *Owner wallet not available* and the
  readiness checklist fails *Host can receive*.
- **Guest:** sign in as a guest and open the apartment. The **Escrow Wallet
  Readiness** checklist walks through each step: *Link this wallet*,
  *Fund with Friendbot*, *Add USDC trustline*, then *Get test USDC*
  (step 4). Use a different wallet from the host's.
- **Admin (platform wallet):** import the platform secret into a testnet
  wallet, sign in as a user with the `admin` role and link that wallet.
  Resolving a dispute needs both the role and this wallet, or step 7 returns
  `403`. The seeded `admin@safetrust.local` already has the role. To give it to
  another user, add a row in the Hasura console (the `admin` role is
  `role_id` 3 in the seed data):

  ```graphql
  mutation { insert_user_roles_one(object: { user_id: "<firebase uid>", role_id: 3 }) { user_id } }
  ```

Then lower the apartment's deposit (step 4) and continue at step 5.

### Option B: everything scripted

```bash
pnpm testnet:provision --generate   # first time: creates the three keypairs
```

`--generate` writes `E2E_GUEST_SECRET`, `E2E_HOST_SECRET` and
`E2E_PLATFORM_SECRET` to `.env.testnet.local` at the repo root (git-ignored).
Later runs use `pnpm testnet:provision` without the flag.

The script:

1. Funds the guest, host and platform accounts with Friendbot (testnet XLM).
2. Adds a USDC trustline for `USDC_TRUSTLINE_ADDRESS` to **all three** accounts.
3. Checks the guest holds testnet USDC. **On a fresh guest it stops here**:
   do step 4, then run `pnpm testnet:provision` again.
4. Creates the Firebase users `guest@`, `host@` and `admin@safetrust.local`
   (password `E2E_TEST_PASSWORD`, default `Password123!`), gives them their
   roles and links their wallets: guest and host as primary wallets, the
   platform wallet to the admin.
5. Creates a "Testnet Demo Apartment" owned by the host and prints its id.

Put the platform public key into `PLATFORM_STELLAR_ADDRESS` (step 2). To print
the public keys:

```bash
set -a; . ./.env.testnet.local; set +a
node -e "const {Keypair}=require('@stellar/stellar-sdk'); for (const k of ['E2E_GUEST_SECRET','E2E_HOST_SECRET','E2E_PLATFORM_SECRET']) console.log(k, Keypair.fromSecret(process.env[k]).publicKey())"
```

## 4. Get testnet USDC for the guest

Open [faucet.circle.com](https://faucet.circle.com/), choose **Stellar** and
**Testnet**, and paste the guest's public key. The trustline from step 3 must
exist first, or the transfer fails.

Each automated spec escrows `E2E_DEPOSIT_USDC` (default `2`).

**Lower the deposit before a booking by hand.** The escrow amount is the
apartment's `warranty_deposit`, exactly as stored. The demo apartment from
option B has 300 USDC and the seeded apartments have up to 2,400 USDC, both
more than the faucet gives. Pick one:

- Create a test apartment under **New Apartment** with a small warranty
  deposit, such as `5`. Its owner is the host whose wallet the escrow pays.
- Or lower an existing one in the Hasura console (the edit form has no
  deposit field). Re-seeding the database resets it.

```graphql
mutation { update_apartments(where: { name: { _eq: "Testnet Demo Apartment" } }, _set: { warranty_deposit: 2 }) { affected_rows } }
```

**Option B only:** confirm everything.

```bash
pnpm testnet:provision --check      # exits 0 when accounts, trustlines and wallet links are ready
```

With option A, skip this: the check needs the `E2E_*_SECRET` keys from option B
and exits early without them. Your setup is already checked: the platform
trustline on Horizon by the script (step 3), and the guest and host wallets by
the **Escrow Wallet Readiness** checklist.

## 5. Start the apps

From the repo root (already running if you followed option A):

```bash
pnpm dev                            # api on :3002, web on :3001
curl -s http://localhost:3002/health
```

For a booking by hand, use Freighter (set to **Testnet**) with the guest's
secret in one browser profile and the host's secret in another.

## 6. Happy path by hand

Sign in at `http://localhost:3001/login` as `guest@safetrust.local`, open
`/apartment/<apartment id>` and choose **Create escrow**. Sign each
transaction in Freighter when asked. Do each step only after the previous one
shows up on the explorer.

| # | Who | Action in the UI | API call | SafeTrust `escrows.status` | `check_in` milestone | Trustless Work (on chain) |
|---|---|---|---|---|---|---|
| 1 | Guest | **Create escrow** | `POST /api/escrow/deploy` → `send-transaction` | `pending_signature` → `created` | `pending` | contract exists, `balance` 0, no flags set |
| 2 | Guest | **Fund Escrow** | `POST /api/escrow/fund` | `funded` | `pending` | `balance` = deposit |
| 3 | Host | **Mark Completed** | `POST /api/escrow/milestone-status` | `funded` (unchanged) | `completed` | `milestones[0].status` = `completed`, not approved |
| 4 | Guest | **Approve Milestone** | `POST /api/escrow/approve-milestone` | `milestone_approved` | `approved` | `milestones[0].approved` = true |
| – | Host | (direct API call) | `POST /api/escrow/release-funds` | unchanged | unchanged | **403**: only the release signer can release |
| 5 | Guest | **Release Funds** | `POST /api/escrow/release-funds` | `completed` | `released` | `flags.released` = true, `balance` 0; host received the deposit |

The UI submits every signed XDR to `POST /api/escrow/send-transaction`.
Sending the same signed XDR again returns `200` with `replay: true`, and
Trustless Work isn't called a second time.

## 7. Dispute path by hand

Use a **new apartment**. SafeTrust allows one escrow per apartment per guest
(engagement id `rental:<apartmentId>:<guestUid>`), so a second deploy on the
same apartment returns the existing escrow. Copy the demo apartment in the
Hasura console, or let the automated spec create one.

| # | Who | Action | SafeTrust `escrows.status` | Trustless Work (on chain) |
|---|---|---|---|---|
| 1 | Guest | **Create escrow** | `created` | contract exists, `balance` 0 |
| 2 | Guest | **Fund Escrow** | `funded` | `balance` = deposit |
| 3 | Guest | **Open Dispute** | `disputed` | `flags.disputed` = true |
| – | Host | `POST /api/escrow/resolve-dispute` | unchanged | **403**: admin role required |
| 4 | Admin (platform wallet in Freighter) | **Resolve Dispute**, 50 % approver / 50 % service provider | `resolved` | `flags.resolved` = true, `balance` 0 |

Then check both USDC balances on the explorer. Compared with just before the
dispute was resolved, the guest and the host each gained half the deposit.
Trustless Work may keep a small protocol fee from each payout, and the specs
allow up to 1 % (`E2E_PAYOUT_FEE_TOLERANCE`). The platform fee is 0.

The resolve call takes roles, not addresses:

```json
{ "engagementId": "rental:…", "distributions": [
  { "role": "approver", "amount": 1 },
  { "role": "serviceProvider", "amount": 1 } ] }
```

The amounts must add up to the escrow amount. The API looks up the recipient
addresses from the escrow roles.

## 8. Checking a step yourself

**SafeTrust** (Hasura console, `http://localhost:8080`):

```graphql
query ($e: String!) {
  escrows(where: { engagement_id: { _eq: $e } }) { status contract_id amount }
  escrow_pending_actions(where: { engagement_id: { _eq: $e } }, order_by: { created_at: asc }) { action status tx_hash }
}
```

**Trustless Work**, read from the ledger:

```bash
curl -s -H "x-api-key: $TRUSTLESS_WORK_API_KEY" \
  "https://dev.api.trustlesswork.com/helper/get-escrow-by-contract-ids?contractIds[]=$CONTRACT_ID&validateOnChain=true"
```

**Explorer:**

- Transaction: `https://stellar.expert/explorer/testnet/tx/<hash>`
- Contract: `https://stellar.expert/explorer/testnet/contract/<C…>`
- Account balances: `https://stellar.expert/explorer/testnet/account/<G…>`

## Agent booking scenario

The agent booking scenario (issue #657) runs an autonomous agent from
`safetrustcr/backend-SafeTrust` (`x402/agent`) against `apps/api`, then has
the guest approve the deposit on `apps/frontend`.

### Provisioning

Add `--agent` to include the agent wallet; without it, the script ignores
`E2E_AGENT_SECRET`:

```bash
pnpm testnet:provision --generate --agent   # first time: also creates E2E_AGENT_SECRET
pnpm testnet:provision --agent              # later runs
```

It funds the wallet with testnet XLM, adds the USDC trustline and links it to
the guest in `agent_wallet_links`, as `POST /api/agent/wallets` does (see
[docs/agent/README.md](agent/README.md)). It isn't added to `user_wallets`: a
person's own wallet can't act as an agent. The script stops until the agent
holds at least 1 USDC from [faucet.circle.com](https://faucet.circle.com/); the
run spends 0.12.

To sign in, the agent needs the three `SEP10_*` settings in `apps/api/.env`.
`apps/api/.env.example` explains them.

### Running locally

1. Provision the guest, host, platform and agent wallets as above.
2. Start the stack: `pnpm dev` (api on :3002, web on :3001).
3. Clone `safetrustcr/backend-SafeTrust` next to this repo (or set
   `AGENT_BACKEND_DIR`).
4. Run the spec:

   ```bash
   pnpm --filter @safetrust/web test:e2e -- agent-booking
   ```

   Set `AGENT_COMMAND` to override how the agent is started, and
   `AGENT_BACKEND_DIR` to point at the backend checkout.

### CI

`.github/workflows/agent-e2e.yml` runs the scenario on `workflow_dispatch`
only, with secrets for the testnet keys. It checks out both repos.

## 9. Automated run

```bash
pnpm --filter @safetrust/web exec playwright install chromium   # once
pnpm --filter @safetrust/web test:e2e
```

The specs sign in through Firebase, create a fresh apartment owned by the
host, and drive the booking through `apps/api` exactly as the web app does:
build, sign with the role's test secret, then `send-transaction`. After each
step they wait for the transaction on Horizon, then assert:

- the SafeTrust escrow row (and the `check_in` milestone) in Hasura, and
- the contract state from `GET /helper/get-escrow-by-contract-ids?validateOnChain=true`.

Settings the specs read come from the shell, `apps/frontend/.env.e2e.local`,
`.env.testnet.local` or `apps/api/.env`, in that order (see
`apps/frontend/.env.example`). Besides the API values above, they need
`NEXT_PUBLIC_FIREBASE_API_KEY` (or `FIREBASE_AUTH_EMULATOR_HOST`) to sign in.

**Rate limit.** Trustless Work allows 50 requests per 60 s per API key. The
specs run one at a time (`workers: 1`) and count every request they cause,
whether a build or submit through the API or a direct lookup. When a request
would go over `E2E_TW_RATE_BUDGET` (default 40) in the last 60 s, they wait.
One happy path costs about 16 requests and one dispute path about 12.

**Retries are off.** A retry would book again and spend more faucet USDC.

**Tx hashes for the PR.** Each spec prints a table of its transactions with
explorer links and attaches it to the HTML report as
`testnet-transactions.md` (`apps/frontend/playwright-report`). Paste one
happy-path table and one dispute-path table into the PR.

### GitHub secrets

`.github/workflows/e2e.yml` runs these specs every night. It needs the
repository secrets below (**Settings → Secrets and variables → Actions**), and
its first step names any that are missing.

| Secret | Value |
|---|---|
| `E2E_HASURA_GRAPHQL_URL` *, `E2E_HASURA_ADMIN_SECRET` * | a Hasura that GitHub can reach, not `localhost` |
| `E2E_FIREBASE_PROJECT_ID` *, `E2E_FIREBASE_CLIENT_EMAIL` *, `E2E_FIREBASE_PRIVATE_KEY` * | the `FIREBASE_*` values from `apps/api/.env` |
| `E2E_FIREBASE_WEB_API_KEY` | `NEXT_PUBLIC_FIREBASE_API_KEY` |
| `TRUSTLESS_WORK_API_KEY` | a testnet key |
| `E2E_PLATFORM_STELLAR_ADDRESS`, `E2E_PLATFORM_SECRET` | the platform wallet's public and secret keys |
| `E2E_GUEST_SECRET`, `E2E_HOST_SECRET` | the keys in `.env.testnet.local` |
| `E2E_RECONCILIATION_SECRET` | the value that Hasura's cron sends |
| `E2E_TEST_PASSWORD` | optional; only if you changed the default password |

\* Also used by the nightly read-only smoke test in `.github/workflows/mcp-ci.yml`.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `503 ESCROW_NOT_CONFIGURED` on deploy | `PLATFORM_STELLAR_ADDRESS` or `USDC_TRUSTLINE_ADDRESS` missing in `apps/api/.env`: run step 3, option A |
| *Owner wallet not available. Deployment is disabled.* | the apartment's owner has no linked wallet: set up the host (step 3, option A) |
| Checklist: *Host can receive* fails | the host wallet has no USDC trustline, or isn't linked |
| Checklist: *USDC balance* fails | the deposit is more than the guest holds: lower it (step 4) or use the faucet again |
| `403 WALLET_NOT_REGISTERED` on deploy | the guest wallet isn't linked: rerun `pnpm testnet:provision` |
| `409 HOST_WALLET_MISSING` | the host has no primary wallet: rerun `pnpm testnet:provision` |
| `404 UNKNOWN_TRANSACTION` on send-transaction | `escrow_pending_actions` isn't tracked in Hasura: `make metadata-check` |
| `403` from resolve-dispute as admin | `PLATFORM_STELLAR_ADDRESS` isn't the admin's linked wallet: link the platform wallet to the admin (step 3), or check `E2E_PLATFORM_SECRET` (option B) |
| Fund fails on chain | the guest has too little USDC, or no trustline |
| `502` from Trustless Work with a 429 in the log | rate limit: wait 60 s; lower `E2E_TW_RATE_BUDGET` if other tools share the key |
| Cron reconciliation returns 401 | `RECONCILIATION_SECRET` differs between `apps/api/.env` and `infra/backend/.env` |
